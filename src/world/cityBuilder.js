import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { signedAreaXZ } from '../map/geo.js';
import { buildLandmarks } from './landmarks.js';

/**
 * Paleta limpia y mate por categoría semántica de edificio (sin texturas realistas pesadas).
 * Permite leer Navalcarnero de un vistazo a 60 FPS incluso con todo el término urbano cargado.
 */
export const CATEGORY_STYLES = {
  residential: {
    walls: ['#e8e0d2', '#ded6c8', '#d5d1c9'], // tonos neutros/crema y gris cálido
    roof: '#bfb7a8',
  },
  public: {
    walls: ['#6aa7c9'], // azul/cian suave institucional
    roof: '#4f88a8',
  },
  commercial: {
    walls: ['#dfa054'], // ámbar/naranja suave comercial
    roof: '#bd813a',
  },
  industrial: {
    walls: ['#7d8b99'], // gris pizarra/azulado industrial
    roof: '#606e7c',
  },
  religious: {
    walls: ['#c9724a'], // terracota/ocre destacado religioso/histórico/cultural
    roof: '#a65734',
  },
};

/**
 * Hash determinista para IDs numéricos o cadenas (p. ej. referencias catastrales).
 */
function hashId(id) {
  if (typeof id === 'number' && Number.isFinite(id)) return Math.abs(Math.trunc(id));
  const str = String(id ?? '0');
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Resuelve la categoría visual del edificio (compatible con datos nuevos y antiguos).
 */
function resolveCategory(b) {
  if (b.category && CATEGORY_STYLES[b.category]) {
    return b.category;
  }
  const t = String(b.type || '').toLowerCase();
  if (t === 'church' || t === 'cathedral' || t === 'chapel' || t === 'historic' || t === 'religious') {
    return 'religious';
  }
  if (t === 'public' || t === 'civic' || t === 'school' || t === 'hospital' || t === 'stadium' || t === 'sports') {
    return 'public';
  }
  if (t === 'commercial' || t === 'retail' || t === 'supermarket' || t === 'office' || t === 'hotel') {
    return 'commercial';
  }
  if (t === 'industrial' || t === 'warehouse' || t === 'garage' || t === 'shed' || t === 'factory') {
    return 'industrial';
  }
  return 'residential';
}

/**
 * Extrae una sub-geometría no indexada de los rangos de vértices que pertenecen a un materialIndex.
 */
function extractGroupGeometry(geo, targetMaterialIndex) {
  const matching = geo.groups.filter((g) => g.materialIndex === targetMaterialIndex);
  if (matching.length === 0) return null;

  let totalVerts = 0;
  for (const g of matching) totalVerts += g.count;
  if (totalVerts === 0) return null;

  const posSrc = geo.attributes.position.array;
  const normSrc = geo.attributes.normal.array;

  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);

  let offset3 = 0;
  for (const g of matching) {
    const start3 = g.start * 3;
    const len3 = g.count * 3;
    pos.set(posSrc.subarray(start3, start3 + len3), offset3);
    norm.set(normSrc.subarray(start3, start3 + len3), offset3);
    offset3 += len3;
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  return out;
}

/**
 * Crea un THREE.Shape en el plano (x, -z) asegurando orientación antihoraria (CCW)
 * para el contorno exterior y horaria (CW) para los huecos/patios interiores.
 */
function polygonToShape(poly, holes = []) {
  const pts = signedAreaXZ(poly) < 0 ? [...poly].reverse() : poly;
  const shape = new THREE.Shape();
  shape.moveTo(pts[0].x, -pts[0].z);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i].x, -pts[i].z);
  }
  shape.closePath();

  let holesAdded = 0;
  if (Array.isArray(holes) && holes.length > 0) {
    for (const hole of holes) {
      if (!Array.isArray(hole) || hole.length < 3) continue;
      const hArea = signedAreaXZ(hole);
      if (Math.abs(hArea) < 0.1) continue;
      // En THREE.Shape los agujeros deben ir en sentido horario (signedAreaXZ < 0)
      const hPts = hArea > 0 ? [...hole].reverse() : hole;
      const holePath = new THREE.Path();
      holePath.moveTo(hPts[0].x, -hPts[0].z);
      for (let i = 1; i < hPts.length; i++) {
        holePath.lineTo(hPts[i].x, -hPts[i].z);
      }
      holePath.closePath();
      shape.holes.push(holePath);
      holesAdded++;
    }
  }

  return { shape, holesAdded };
}

/**
 * Calcula la altura real del edificio con límites sensatos (`levels * 3.2` o altura explícita).
 */
function resolveBuildingHeight(b) {
  if (Number.isFinite(b.height) && b.height >= 2.2 && b.height <= 65) {
    return b.height;
  }
  if (Number.isFinite(b.levels) && b.levels >= 1) {
    return Math.max(3.2, Math.min(58, b.levels * 3.2));
  }
  return 6.4;
}

/**
 * Construye una cinta plana 3D para un tramo de carretera con juntas redondeadas para evitar huecos.
 */
function buildRoadRibbon(points, width, yElevation) {
  if (points.length < 2) return null;
  const halfW = width * 0.5;
  const positions = [];
  const normals = [];

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;

    const nx = -dz / len;
    const nz = dx / len;

    const axL = a.x + nx * halfW;
    const azL = a.z + nz * halfW;
    const axR = a.x - nx * halfW;
    const azR = a.z - nz * halfW;

    const bxL = b.x + nx * halfW;
    const bzL = b.z + nz * halfW;
    const bxR = b.x - nx * halfW;
    const bzR = b.z - nz * halfW;

    positions.push(
      axL, yElevation, azL,
      bxL, yElevation, bzL,
      bxR, yElevation, bzR,

      axL, yElevation, azL,
      bxR, yElevation, bzR,
      axR, yElevation, azR
    );
    for (let k = 0; k < 6; k++) normals.push(0, 1, 0);

    if (i < points.length - 2) {
      const segs = 6;
      for (let s = 0; s < segs; s++) {
        const ang0 = (s / segs) * Math.PI * 2;
        const ang1 = ((s + 1) / segs) * Math.PI * 2;
        positions.push(
          b.x, yElevation - 0.002, b.z,
          b.x + Math.cos(ang1) * halfW, yElevation - 0.002, b.z + Math.sin(ang1) * halfW,
          b.x + Math.cos(ang0) * halfW, yElevation - 0.002, b.z + Math.sin(ang0) * halfW
        );
        for (let k = 0; k < 3; k++) normals.push(0, 1, 0);
      }
    }
  }

  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

/**
 * Construye el grid espacial 2D para colisiones rápidas O(1) contra edificios.
 */
function buildCollisionGrid(colliders, cellSize = 40, mapRadius = 2400) {
  const grid = new Map();

  for (const col of colliders) {
    const x0 = Math.floor(col.minX / cellSize);
    const x1 = Math.floor(col.maxX / cellSize);
    const z0 = Math.floor(col.minZ / cellSize);
    const z1 = Math.floor(col.maxZ / cellSize);

    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const key = `${cx},${cz}`;
        let bucket = grid.get(key);
        if (!bucket) {
          bucket = [];
          grid.set(key, bucket);
        }
        bucket.push(col);
      }
    }
  }

  return {
    cellSize,
    mapRadius,
    colliders,
    query(x, z, radius) {
      const results = [];
      const seen = new Set();
      const x0 = Math.floor((x - radius) / cellSize);
      const x1 = Math.floor((x + radius) / cellSize);
      const z0 = Math.floor((z - radius) / cellSize);
      const z1 = Math.floor((z + radius) / cellSize);

      for (let cx = x0; cx <= x1; cx++) {
        for (let cz = z0; cz <= z1; cz++) {
          const bucket = grid.get(`${cx},${cz}`);
          if (!bucket) continue;
          for (const col of bucket) {
            if (!seen.has(col.id)) {
              seen.add(col.id);
              results.push(col);
            }
          }
        }
      }
      return results;
    },
  };
}

/**
 * Construye toda la ciudad 3D de Navalcarnero en la escena de Three.js.
 * Prioriza precisión geométrica (0 edificios válidos descartados), claridad visual
 * por categoría/uso y rendimiento sostenido a 60 FPS mediante batching por material.
 */
export function buildNavalcarneroCity(scene, mapData) {
  const cityGroup = new THREE.Group();
  cityGroup.name = 'NavalcarneroCity';

  const mapRadius = Math.max(1200, Number(mapData?.meta?.radius) || 2400);

  // 1. Suelo base limpio adaptado al radio total del mapa
  const groundSize = mapRadius * 2 + 1800;
  const groundGeo = new THREE.PlaneGeometry(groundSize, groundSize);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshStandardMaterial({
    color: '#cbc4b6',
    roughness: 0.96,
    metalness: 0.0,
  });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.receiveShadow = true;
  cityGroup.add(groundMesh);

  // 2. Parques, zonas verdes y plazas (con soporte de huecos)
  const parkGeos = [];
  const plazaGeos = [];

  for (const area of mapData.areas || []) {
    if (!area.polygon || area.polygon.length < 3) continue;
    try {
      const { shape } = polygonToShape(area.polygon, area.holes || []);
      const geo = new THREE.ShapeGeometry(shape);
      geo.rotateX(-Math.PI / 2);
      const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
      if (geo.index) geo.dispose();

      if (area.kind === 'square') {
        nonIndexed.translate(0, 0.048, 0);
        plazaGeos.push(nonIndexed);
      } else {
        nonIndexed.translate(0, 0.032, 0);
        parkGeos.push(nonIndexed);
      }
    } catch {
      // Omitir polígonos de áreas degenerados
    }
  }

  // Asegurar pavimento cálido en el centro de la Plaza de Segovia
  const plazaSegoviaBase = new THREE.CircleGeometry(28, 32);
  plazaSegoviaBase.rotateX(-Math.PI / 2);
  const plazaBaseNI = plazaSegoviaBase.toNonIndexed();
  plazaSegoviaBase.dispose();
  plazaBaseNI.translate(0, 0.044, 0);
  plazaGeos.push(plazaBaseNI);

  if (parkGeos.length > 0) {
    const mergedParks = mergeGeometries(parkGeos, false);
    parkGeos.forEach((g) => g.dispose());
    const parkMat = new THREE.MeshStandardMaterial({
      color: '#7da168',
      roughness: 0.95,
      metalness: 0.0,
    });
    const parkMesh = new THREE.Mesh(mergedParks, parkMat);
    parkMesh.receiveShadow = true;
    cityGroup.add(parkMesh);
  }

  if (plazaGeos.length > 0) {
    const mergedPlazas = mergeGeometries(plazaGeos, false);
    plazaGeos.forEach((g) => g.dispose());
    const plazaMat = new THREE.MeshStandardMaterial({
      color: '#d4c3a3',
      roughness: 0.9,
      metalness: 0.02,
    });
    const plazaMesh = new THREE.Mesh(mergedPlazas, plazaMat);
    plazaMesh.receiveShadow = true;
    cityGroup.add(plazaMesh);
  }

  // 3. Carreteras y calles elevadas ligeramente según jerarquía (cero z-fighting)
  const mainRoadGeos = [];
  const localRoadGeos = [];
  const pedestrianGeos = [];
  const lampPositions = [];

  for (const road of mapData.roads || []) {
    const hw = road.highway;
    const isMain =
      hw === 'motorway' ||
      hw === 'motorway_link' ||
      hw === 'trunk' ||
      hw === 'trunk_link' ||
      hw === 'primary' ||
      hw === 'primary_link' ||
      hw === 'secondary' ||
      hw === 'secondary_link' ||
      hw === 'tertiary' ||
      hw === 'tertiary_link';
    const isPed =
      hw === 'pedestrian' ||
      hw === 'footway' ||
      hw === 'path' ||
      hw === 'cycleway' ||
      hw === 'steps' ||
      hw === 'living_street';

    const yLevel = isMain ? 0.11 : isPed ? 0.062 : 0.086;
    const geo = buildRoadRibbon(road.points, road.width, yLevel);
    if (!geo) continue;

    if (isMain) {
      mainRoadGeos.push(geo);
    } else if (isPed) {
      pedestrianGeos.push(geo);
    } else {
      localRoadGeos.push(geo);
    }

    if ((isMain || hw === 'residential') && road.points.length >= 2) {
      for (let i = 0; i < road.points.length - 1; i += 2) {
        const a = road.points[i];
        const b = road.points[i + 1];
        const distFromCenter = Math.hypot(a.x, a.z);
        if (distFromCenter > 950) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const segLen = Math.hypot(dx, dz);
        if (segLen < 12) continue;
        const nx = -dz / segLen;
        const nz = dx / segLen;
        const offset = road.width * 0.5 + 0.9;
        lampPositions.push({
          x: a.x + dx * 0.5 + nx * offset,
          z: a.z + dz * 0.5 + nz * offset,
        });
      }
    }
  }

  if (mainRoadGeos.length > 0) {
    const merged = mergeGeometries(mainRoadGeos, false);
    mainRoadGeos.forEach((g) => g.dispose());
    const mainRoadMat = new THREE.MeshStandardMaterial({
      color: '#464d59',
      roughness: 0.9,
      metalness: 0.04,
    });
    const mesh = new THREE.Mesh(merged, mainRoadMat);
    mesh.receiveShadow = true;
    cityGroup.add(mesh);
  }
  if (localRoadGeos.length > 0) {
    const merged = mergeGeometries(localRoadGeos, false);
    localRoadGeos.forEach((g) => g.dispose());
    const localRoadMat = new THREE.MeshStandardMaterial({
      color: '#5a616e',
      roughness: 0.92,
      metalness: 0.02,
    });
    const mesh = new THREE.Mesh(merged, localRoadMat);
    mesh.receiveShadow = true;
    cityGroup.add(mesh);
  }
  if (pedestrianGeos.length > 0) {
    const merged = mergeGeometries(pedestrianGeos, false);
    pedestrianGeos.forEach((g) => g.dispose());
    const pedMat = new THREE.MeshStandardMaterial({
      color: '#c7b89c',
      roughness: 0.92,
      metalness: 0.02,
    });
    const mesh = new THREE.Mesh(merged, pedMat);
    mesh.receiveShadow = true;
    cityGroup.add(mesh);
  }

  // 4. Monumentos emblemáticos de Navalcarnero
  const landmarkRoofMaterial = new THREE.MeshStandardMaterial({
    color: '#b45c3a',
    roughness: 0.88,
    metalness: 0.02,
  });
  const landmarkData = buildLandmarks(scene, mapData, landmarkRoofMaterial);

  // 5. Edificios 3D agrupados por categoría/uso con materiales planos mate rápidos
  const categoryMaterials = {};
  const wallBuckets = {};
  const roofBuckets = {};

  for (const [cat, style] of Object.entries(CATEGORY_STYLES)) {
    categoryMaterials[cat] = {
      walls: style.walls.map(
        (hex) =>
          new THREE.MeshStandardMaterial({
            color: hex,
            roughness: 0.88,
            metalness: 0.03,
            flatShading: false,
          })
      ),
      roof: new THREE.MeshStandardMaterial({
        color: style.roof,
        roughness: 0.92,
        metalness: 0.02,
      }),
    };
    wallBuckets[cat] = style.walls.map(() => []);
    roofBuckets[cat] = [];
  }

  const colliders = [];
  const plazaCenter = landmarkData.plazaCenter || { x: -65.9, z: 9.4 };

  const audit = {
    inputBuildings: (mapData.buildings || []).length,
    validGeometry: 0,
    discardedGeometry: 0,
    discardReasons: {
      tooFewVertices: 0,
      nonFiniteCoords: 0,
      tinyArea: 0,
      extrusionError: 0,
    },
    replacedByLandmarks: 0,
    extrudedInThree: 0,
    holesProcessed: 0,
    holesFallback: 0,
    byCategory: {
      residential: 0,
      public: 0,
      commercial: 0,
      industrial: 0,
      religious: 0,
    },
    registeredColliders: 0,
    buildingColliders: 0,
    extraLandmarkColliders: 0,
  };

  for (const b of mapData.buildings || []) {
    if (!Array.isArray(b.polygon) || b.polygon.length < 3) {
      audit.discardedGeometry++;
      audit.discardReasons.tooFewVertices++;
      continue;
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let hasInvalidCoord = false;

    for (const p of b.polygon) {
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) {
        hasInvalidCoord = true;
        break;
      }
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }

    if (hasInvalidCoord) {
      audit.discardedGeometry++;
      audit.discardReasons.nonFiniteCoords++;
      continue;
    }

    const area = Math.abs(signedAreaXZ(b.polygon));
    // Solo descartar geometría estrictamente degenerada (área ~ 0), nunca construcciones reales
    if (area < 0.05) {
      audit.discardedGeometry++;
      audit.discardReasons.tinyArea++;
      continue;
    }

    audit.validGeometry++;

    // Registrar colisión 2D para todo edificio válido
    if (!landmarkData.skipColliderBuildingIds.has(b.id)) {
      const colObj = {
        id: b.id,
        minX,
        maxX,
        minZ,
        maxZ,
        polygon: b.polygon,
      };
      if (Array.isArray(b.holes) && b.holes.length > 0) {
        colObj.holes = b.holes;
      }
      colliders.push(colObj);
      audit.buildingColliders++;
    }

    // Si el edificio fue sustituido por un monumento detallado 3D, no duplicar volumen genérico
    if (landmarkData.replacedBuildingIds.has(b.id)) {
      audit.replacedByLandmarks++;
      continue;
    }

    const height = resolveBuildingHeight(b);
    const hasHoles = Array.isArray(b.holes) && b.holes.length > 0;
    const category = resolveCategory(b);

    let extrudeGeo = null;
    let holesUsed = 0;

    try {
      const { shape, holesAdded } = polygonToShape(b.polygon, b.holes || []);
      holesUsed = holesAdded;
      extrudeGeo = new THREE.ExtrudeGeometry(shape, {
        depth: height,
        bevelEnabled: false,
        steps: 1,
      });
    } catch {
      // Si un hueco degenerado hace fallar la triangulación, reintentar sin huecos para no perder el edificio
      if (hasHoles) {
        try {
          const { shape } = polygonToShape(b.polygon, []);
          extrudeGeo = new THREE.ExtrudeGeometry(shape, {
            depth: height,
            bevelEnabled: false,
            steps: 1,
          });
          holesUsed = 0;
          audit.holesFallback++;
        } catch {
          extrudeGeo = null;
        }
      }
    }

    if (!extrudeGeo) {
      audit.discardedGeometry++;
      audit.discardReasons.extrusionError++;
      continue;
    }

    extrudeGeo.rotateX(-Math.PI / 2);
    const capGeo = extractGroupGeometry(extrudeGeo, 0);
    const sideGeo = extractGroupGeometry(extrudeGeo, 1);
    extrudeGeo.dispose();

    audit.extrudedInThree++;
    audit.holesProcessed += holesUsed;
    audit.byCategory[category] = (audit.byCategory[category] || 0) + 1;

    const wallVariants = wallBuckets[category];
    const variantIdx = wallVariants.length > 1 ? hashId(b.id) % wallVariants.length : 0;
    if (sideGeo) wallVariants[variantIdx].push(sideGeo);
    if (capGeo) roofBuckets[category].push(capGeo);
  }

  // Añadir colisiones personalizadas de los monumentos
  for (const extraCol of landmarkData.extraColliders) {
    colliders.push(extraCol);
    audit.extraLandmarkColliders++;
  }
  audit.registeredColliders = colliders.length;

  // Fusionar todas las geometrías por categoría/material para minimizar draw calls
  for (const cat of Object.keys(CATEGORY_STYLES)) {
    const wallList = wallBuckets[cat];
    for (let i = 0; i < wallList.length; i++) {
      const bucket = wallList[i];
      if (bucket.length === 0) continue;
      const mergedWalls = mergeGeometries(bucket, false);
      bucket.forEach((g) => g.dispose());
      const mesh = new THREE.Mesh(mergedWalls, categoryMaterials[cat].walls[i]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      cityGroup.add(mesh);
    }

    const rBucket = roofBuckets[cat];
    if (rBucket.length > 0) {
      const mergedRoofs = mergeGeometries(rBucket, false);
      rBucket.forEach((g) => g.dispose());
      const roofMesh = new THREE.Mesh(mergedRoofs, categoryMaterials[cat].roof);
      roofMesh.castShadow = true;
      roofMesh.receiveShadow = true;
      cityGroup.add(roofMesh);
    }
  }

  // 6. Farolas instanciadas
  const filteredLamps = [];
  const lampCellSeen = new Set();
  for (const pos of lampPositions) {
    const key = `${Math.round(pos.x / 28)},${Math.round(pos.z / 28)}`;
    if (lampCellSeen.has(key)) continue;
    lampCellSeen.add(key);
    filteredLamps.push(pos);
    if (filteredLamps.length >= 340) break;
  }

  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    filteredLamps.push({
      x: plazaCenter.x + Math.cos(ang) * 19,
      z: plazaCenter.z + Math.sin(ang) * 19,
    });
  }

  const poleGeo = new THREE.CylinderGeometry(0.09, 0.14, 5.4, 6);
  const poleMat = new THREE.MeshStandardMaterial({ color: '#2b2f36', roughness: 0.7, metalness: 0.5 });
  const poleInstanced = new THREE.InstancedMesh(poleGeo, poleMat, filteredLamps.length);

  const bulbGeo = new THREE.SphereGeometry(0.28, 8, 8);
  const bulbMat = new THREE.MeshStandardMaterial({
    color: '#fff4d6',
    emissive: new THREE.Color('#ffbe55'),
    emissiveIntensity: 0.1,
    roughness: 0.3,
  });
  const bulbInstanced = new THREE.InstancedMesh(bulbGeo, bulbMat, filteredLamps.length);

  const dummy = new THREE.Object3D();
  for (let i = 0; i < filteredLamps.length; i++) {
    const lp = filteredLamps[i];
    dummy.position.set(lp.x, 2.7, lp.z);
    dummy.updateMatrix();
    poleInstanced.setMatrixAt(i, dummy.matrix);

    dummy.position.set(lp.x, 5.45, lp.z);
    dummy.updateMatrix();
    bulbInstanced.setMatrixAt(i, dummy.matrix);
  }
  poleInstanced.instanceMatrix.needsUpdate = true;
  bulbInstanced.instanceMatrix.needsUpdate = true;
  cityGroup.add(poleInstanced);
  cityGroup.add(bulbInstanced);

  scene.add(cityGroup);

  const collisionWorld = buildCollisionGrid(colliders, 40, mapRadius);

  const allFacadeEmissive = [...landmarkData.emissiveTargets.windows];
  const allLampEmissive = [bulbMat, ...landmarkData.emissiveTargets.lamps];

  return {
    cityGroup,
    facadeMaterials: allFacadeEmissive,
    lampBulbMaterials: allLampEmissive,
    lampBulbMaterial: bulbMat,
    collisionWorld,
    landmarks: landmarkData.landmarks,
    plazaCenter,
    audit,
    stats: {
      buildings: audit.extrudedInThree + audit.replacedByLandmarks,
      roads: (mapData.roads || []).length,
      areas: (mapData.areas || []).length,
      lamps: filteredLamps.length,
      landmarks: landmarkData.landmarks.length,
    },
  };
}
