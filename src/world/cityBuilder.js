import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { signedAreaXZ } from '../map/geo.js';
import {
  FACADE_PALETTES,
  createFacadeMaterial,
  createFlatRoofMaterial,
  createGroundMaterial,
  createIndustrialFacadeMaterial,
  createParkMaterial,
  createPlazaMaterial,
  createRoadMaterial,
  createRoofMaterial,
} from './textures.js';
import { buildLandmarks } from './landmarks.js';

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
  const uvSrc = geo.attributes.uv.array;

  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);

  let offset3 = 0;
  let offset2 = 0;
  for (const g of matching) {
    const start3 = g.start * 3;
    const len3 = g.count * 3;
    pos.set(posSrc.subarray(start3, start3 + len3), offset3);
    norm.set(normSrc.subarray(start3, start3 + len3), offset3);
    offset3 += len3;

    const start2 = g.start * 2;
    const len2 = g.count * 2;
    uv.set(uvSrc.subarray(start2, start2 + len2), offset2);
    offset2 += len2;
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

/**
 * Crea un THREE.Shape en el plano (x, -z) asegurando orientación antihoraria.
 */
function polygonToShape(poly) {
  const pts = signedAreaXZ(poly) < 0 ? [...poly].reverse() : poly;
  const shape = new THREE.Shape();
  shape.moveTo(pts[0].x, -pts[0].z);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i].x, -pts[i].z);
  }
  shape.closePath();
  return shape;
}

/**
 * Construye una cinta plana 3D para un tramo de carretera con juntas redondeadas para evitar huecos.
 */
function buildRoadRibbon(points, width, yElevation) {
  if (points.length < 2) return null;
  const halfW = width * 0.5;
  const positions = [];
  const normals = [];
  const uvs = [];

  let distAccum = 0;

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;

    // Perpendicular en el plano XZ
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

    const v0 = distAccum / 14;
    const v1 = (distAccum + len) / 14;
    distAccum += len;

    // Dos triángulos con normal +Y (antihorario visto desde +Y: aL -> bL -> bR, aL -> bR -> aR)
    positions.push(
      axL, yElevation, azL,
      bxL, yElevation, bzL,
      bxR, yElevation, bzR,

      axL, yElevation, azL,
      bxR, yElevation, bzR,
      axR, yElevation, azR
    );
    for (let k = 0; k < 6; k++) normals.push(0, 1, 0);
    uvs.push(
      0, v0,
      0, v1,
      1, v1,

      0, v0,
      1, v1,
      1, v0
    );

    // Junta octogonal pequeña en los vértices intermedios para cubrir esquinas cerradas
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
        uvs.push(0.5, v1, 0.5, v1, 0.5, v1);
      }
    }
  }

  if (positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geo;
}

/**
 * Construye el grid espacial 2D para colisiones rápidas O(1) contra edificios.
 */
function buildCollisionGrid(colliders, cellSize = 40) {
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
 */
export function buildNavalcarneroCity(scene, mapData) {
  const cityGroup = new THREE.Group();
  cityGroup.name = 'NavalcarneroCity';

  // 1. Suelo base
  const groundGeo = new THREE.PlaneGeometry(3800, 3800);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = createGroundMaterial();
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.receiveShadow = true;
  cityGroup.add(groundMesh);

  // 2. Parques, zonas verdes y plazas (incluyendo Plaza de Segovia)
  const parkGeos = [];
  const plazaGeos = [];

  for (const area of mapData.areas || []) {
    if (!area.polygon || area.polygon.length < 3) continue;
    try {
      const shape = polygonToShape(area.polygon);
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
      // Omitir polígonos degenerados
    }
  }

  // Asegurar que la Plaza de Segovia central (0,0) tenga un pavimento cálido emblemático
  const plazaSegoviaBase = new THREE.CircleGeometry(28, 32);
  plazaSegoviaBase.rotateX(-Math.PI / 2);
  const plazaBaseNI = plazaSegoviaBase.toNonIndexed();
  plazaSegoviaBase.dispose();
  plazaBaseNI.translate(0, 0.044, 0);
  plazaGeos.push(plazaBaseNI);

  if (parkGeos.length > 0) {
    const mergedParks = mergeGeometries(parkGeos, false);
    parkGeos.forEach((g) => g.dispose());
    const parkMesh = new THREE.Mesh(mergedParks, createParkMaterial());
    parkMesh.receiveShadow = true;
    cityGroup.add(parkMesh);
  }

  if (plazaGeos.length > 0) {
    const mergedPlazas = mergeGeometries(plazaGeos, false);
    plazaGeos.forEach((g) => g.dispose());
    const plazaMesh = new THREE.Mesh(mergedPlazas, createPlazaMaterial());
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
    const isMain = hw === 'motorway' || hw === 'trunk' || hw === 'primary' || hw === 'secondary' || hw === 'tertiary';
    const isPed = hw === 'pedestrian' || hw === 'footway' || hw === 'path' || hw === 'cycleway';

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

    // Colocar farolas periódicamente en carreteras principales y residenciales cercanas al centro
    if ((isMain || hw === 'residential') && road.points.length >= 2) {
      for (let i = 0; i < road.points.length - 1; i += 2) {
        const a = road.points[i];
        const b = road.points[i + 1];
        const distFromCenter = Math.hypot(a.x, a.z);
        if (distFromCenter > 650) continue;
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
    const mesh = new THREE.Mesh(merged, createRoadMaterial(true));
    mesh.receiveShadow = true;
    cityGroup.add(mesh);
  }
  if (localRoadGeos.length > 0) {
    const merged = mergeGeometries(localRoadGeos, false);
    localRoadGeos.forEach((g) => g.dispose());
    const mesh = new THREE.Mesh(merged, createRoadMaterial(false));
    mesh.receiveShadow = true;
    cityGroup.add(mesh);
  }
  if (pedestrianGeos.length > 0) {
    const merged = mergeGeometries(pedestrianGeos, false);
    pedestrianGeos.forEach((g) => g.dispose());
    const mesh = new THREE.Mesh(merged, createPlazaMaterial());
    mesh.receiveShadow = true;
    cityGroup.add(mesh);
  }

  // 4. Monumentos emblemáticos de Navalcarnero (se construyen primero para conocer qué IDs sustituyen)
  const roofMaterial = createRoofMaterial();
  const flatRoofMaterial = createFlatRoofMaterial();
  const industrialFacadeMaterial = createIndustrialFacadeMaterial();
  const landmarkData = buildLandmarks(scene, mapData, roofMaterial);

  // 5. Edificios 3D con THREE.ExtrudeGeometry agrupados por tipo/paleta + tejados a cuatro aguas en casco histórico
  const facadeMaterials = FACADE_PALETTES.map((pal, idx) => createFacadeMaterial(pal, idx + 1));

  const wallBuckets = FACADE_PALETTES.map(() => []);
  const industrialWallGeos = [];
  const roofGeos = [];
  const flatRoofGeos = [];
  const colliders = [];

  const plazaCenter = landmarkData.plazaCenter || { x: -65.9, z: 9.4 };

  /**
   * Construye un tejado inclinado a cuatro aguas con alero sobresaliente (0.3m) para edificios históricos/residenciales.
   */
  function buildPitchedRoofGeometry(polygon, baseHeight, peakHeight, cx, cz) {
    const pts = signedAreaXZ(polygon) < 0 ? [...polygon].reverse() : polygon;
    const n = pts.length;
    if (n < 3 || n > 14) return null;

    const positions = [];
    const normals = [];
    const uvs = [];
    const eaveOverhang = 0.32;

    const expanded = pts.map((p) => {
      const dx = p.x - cx;
      const dz = p.z - cz;
      const d = Math.hypot(dx, dz) || 1;
      return {
        x: p.x + (dx / d) * eaveOverhang,
        z: p.z + (dz / d) * eaveOverhang,
      };
    });

    const vA = new THREE.Vector3();
    const vB = new THREE.Vector3();
    const vC = new THREE.Vector3();
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const norm = new THREE.Vector3();

    for (let i = 0; i < n; i++) {
      const a = expanded[i];
      const b = expanded[(i + 1) % n];

      // Triángulo con normal hacia arriba/afuera
      vA.set(a.x, baseHeight, a.z);
      vB.set(b.x, baseHeight, b.z);
      vC.set(cx, baseHeight + peakHeight, cz);

      e1.subVectors(vB, vA);
      e2.subVectors(vC, vA);
      norm.crossVectors(e1, e2).normalize();
      if (norm.y < 0) {
        // Invertir orden para asegurar normal hacia afuera/arriba
        norm.negate();
        positions.push(vA.x, vA.y, vA.z, vC.x, vC.y, vC.z, vB.x, vB.y, vB.z);
      } else {
        positions.push(vA.x, vA.y, vA.z, vB.x, vB.y, vB.z, vC.x, vC.y, vC.z);
      }

      for (let k = 0; k < 3; k++) normals.push(norm.x, norm.y, norm.z);
      const edgeLen = Math.hypot(b.x - a.x, b.z - a.z);
      const slopeLen = Math.hypot(peakHeight, Math.hypot((a.x + b.x) * 0.5 - cx, (a.z + b.z) * 0.5 - cz));
      uvs.push(0, 0, edgeLen, 0, edgeLen * 0.5, slopeLen);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    return geo;
  }

  for (const b of mapData.buildings || []) {
    if (!b.polygon || b.polygon.length < 3) continue;

    // Calcular AABB y centroide
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let sumX = 0;
    let sumZ = 0;
    for (const p of b.polygon) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
      sumX += p.x;
      sumZ += p.z;
    }

    if (maxX - minX < 1.0 && maxZ - minZ < 1.0) continue;

    // Registrar colisión salvo que el monumento use colisiones personalizadas (ej. Plaza de Toros)
    if (!landmarkData.skipColliderBuildingIds.has(b.id)) {
      colliders.push({
        id: b.id,
        minX,
        maxX,
        minZ,
        maxZ,
        polygon: b.polygon,
      });
    }

    // Si el edificio fue sustituido por un monumento detallado 3D, no extruir caja genérica
    if (landmarkData.replacedBuildingIds.has(b.id)) continue;

    const cx = sumX / b.polygon.length;
    const cz = sumZ / b.polygon.length;
    const bw = maxX - minX;
    const bd = maxZ - minZ;
    const bType = b.type || 'yes';
    const isIndustrial =
      bType === 'industrial' ||
      bType === 'warehouse' ||
      bType === 'retail' ||
      bType === 'commercial' ||
      bType === 'garage' ||
      bType === 'shed' ||
      bType === 'school' ||
      bType === 'roof';

    const distToPlaza = Math.hypot(cx - plazaCenter.x, cz - plazaCenter.z);
    const usePitchedRoof =
      !isIndustrial &&
      b.polygon.length <= 12 &&
      Math.max(bw, bd) < 34 &&
      (distToPlaza < 600 || bType === 'house' || bType === 'detached' || bType === 'terrace' || (b.levels || 2) <= 3);

    try {
      const shape = polygonToShape(b.polygon);
      const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
        depth: b.height,
        bevelEnabled: false,
        steps: 1,
      });
      extrudeGeo.rotateX(-Math.PI / 2);

      // Grupo 0 = tapas superior/inferior, Grupo 1 = paredes laterales
      const capGeo = extractGroupGeometry(extrudeGeo, 0);
      const sideGeo = extractGroupGeometry(extrudeGeo, 1);
      extrudeGeo.dispose();

      if (isIndustrial) {
        if (sideGeo) industrialWallGeos.push(sideGeo);
        if (capGeo) flatRoofGeos.push(capGeo);
      } else {
        const paletteIndex = Math.abs(b.id) % facadeMaterials.length;
        if (sideGeo) wallBuckets[paletteIndex].push(sideGeo);

        if (usePitchedRoof) {
          const peakH = Math.min(3.2, Math.max(1.3, Math.min(bw, bd) * 0.2));
          const pitched = buildPitchedRoofGeometry(b.polygon, b.height, peakH, cx, cz);
          if (pitched) {
            roofGeos.push(pitched);
            if (capGeo) capGeo.dispose();
          } else if (capGeo) {
            roofGeos.push(capGeo);
          }
        } else if (capGeo) {
          // Bloques modernos más altos: cubierta plana con cornisa sutil o teja
          if ((b.levels || 3) >= 4) {
            flatRoofGeos.push(capGeo);
          } else {
            roofGeos.push(capGeo);
          }
        }
      }
    } catch {
      // Ignorar geometrías inválidas de OSM
    }
  }

  // Añadir colisiones personalizadas de los monumentos (pedestal Plaza de Segovia, anillo Plaza de Toros)
  for (const extraCol of landmarkData.extraColliders) {
    colliders.push(extraCol);
  }

  for (let i = 0; i < wallBuckets.length; i++) {
    const bucket = wallBuckets[i];
    if (bucket.length === 0) continue;
    const mergedWalls = mergeGeometries(bucket, false);
    bucket.forEach((g) => g.dispose());
    const mesh = new THREE.Mesh(mergedWalls, facadeMaterials[i]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    cityGroup.add(mesh);
  }

  if (industrialWallGeos.length > 0) {
    const mergedInd = mergeGeometries(industrialWallGeos, false);
    industrialWallGeos.forEach((g) => g.dispose());
    const indMesh = new THREE.Mesh(mergedInd, industrialFacadeMaterial);
    indMesh.castShadow = true;
    indMesh.receiveShadow = true;
    cityGroup.add(indMesh);
  }

  if (roofGeos.length > 0) {
    const mergedRoofs = mergeGeometries(roofGeos, false);
    roofGeos.forEach((g) => g.dispose());
    const roofMesh = new THREE.Mesh(mergedRoofs, roofMaterial);
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    cityGroup.add(roofMesh);
  }

  if (flatRoofGeos.length > 0) {
    const mergedFlat = mergeGeometries(flatRoofGeos, false);
    flatRoofGeos.forEach((g) => g.dispose());
    const flatMesh = new THREE.Mesh(mergedFlat, flatRoofMaterial);
    flatMesh.castShadow = true;
    flatMesh.receiveShadow = true;
    cityGroup.add(flatMesh);
  }

  // 5. Farolas instanciadas (se iluminan al atardecer y de noche)
  const filteredLamps = [];
  const lampCellSeen = new Set();
  for (const pos of lampPositions) {
    // Espaciar al menos 28 metros entre farolas para rendimiento y estética
    const key = `${Math.round(pos.x / 28)},${Math.round(pos.z / 28)}`;
    if (lampCellSeen.has(key)) continue;
    lampCellSeen.add(key);
    filteredLamps.push(pos);
    if (filteredLamps.length >= 260) break;
  }

  // Añadir 8 farolas decorativas alrededor de la Plaza de Segovia
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    filteredLamps.push({
      x: Math.cos(ang) * 20,
      z: Math.sin(ang) * 20,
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

  const collisionWorld = buildCollisionGrid(colliders, 40);

  const allFacadeEmissive = [...facadeMaterials, ...landmarkData.emissiveTargets.windows];
  const allLampEmissive = [bulbMat, ...landmarkData.emissiveTargets.lamps];

  return {
    cityGroup,
    facadeMaterials: allFacadeEmissive,
    lampBulbMaterials: allLampEmissive,
    lampBulbMaterial: bulbMat,
    collisionWorld,
    landmarks: landmarkData.landmarks,
    plazaCenter,
    stats: {
      buildings: colliders.length,
      roads: (mapData.roads || []).length,
      areas: (mapData.areas || []).length,
      lamps: filteredLamps.length,
      landmarks: landmarkData.landmarks.length,
    },
  };
}
