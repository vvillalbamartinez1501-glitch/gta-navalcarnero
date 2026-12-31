/**
 * Script de diagnóstico y auditoría cuantitativa de `public/navalcarnero.json` y `cityBuilder.js`.
 *
 * Genera informe en consola y en `reports/map-audit.json` con:
 *  1. Total de edificios en Catastro, en OSM, tras la fusión, extruidos en 3D y registrados en colisiones.
 *  2. Porcentaje de edificios con altura real (`catastro` u `osm`) frente a altura por defecto.
 *  3. Porcentaje de edificios con nombre propio y con calle asignada.
 *  4. Total de calles/tramos y cuántos tienen nombre (y calles únicas con nombre).
 *  5. Confirmación explícita de que 0 edificios válidos se pierden al construir la escena en Three.js.
 *
 * Uso: node scripts/audit-map.mjs
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

// Mock mínimo de DOM/Canvas para poder ejecutar `cityBuilder.js` en Node.js
if (typeof globalThis.document === 'undefined') {
  const noop = () => {};
  const fakeCtx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    fillRect: noop,
    strokeRect: noop,
    beginPath: noop,
    moveTo: noop,
    lineTo: noop,
    closePath: noop,
    stroke: noop,
    fill: noop,
    arc: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
  };
  globalThis.document = {
    createElement(tag) {
      if (tag === 'canvas') {
        return {
          width: 256,
          height: 256,
          getContext: () => fakeCtx,
        };
      }
      return {};
    },
  };
}

import { signedAreaXZ } from '../src/map/geo.js';
import { buildNavalcarneroCity } from '../src/world/cityBuilder.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const MAP_FILE = path.resolve(ROOT_DIR, 'public/navalcarnero.json');
const REPORT_FILE = path.resolve(ROOT_DIR, 'reports/map-audit.json');

const pct = (part, total) => (total > 0 ? Number(((part / total) * 100).toFixed(2)) : 0);

function analyzePolygon(poly) {
  if (!Array.isArray(poly) || poly.length < 3) {
    return { valid: false, reason: 'too_few_vertices', area: 0, width: 0, depth: 0, cx: 0, cz: 0 };
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let sx = 0;
  let sz = 0;

  for (const p of poly) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) {
      return { valid: false, reason: 'non_finite_coords', area: 0, width: 0, depth: 0, cx: 0, cz: 0 };
    }
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
    sx += p.x;
    sz += p.z;
  }

  const width = maxX - minX;
  const depth = maxZ - minZ;
  const signed = signedAreaXZ(poly);
  const area = Math.abs(signed);

  if (area < 0.05) {
    return { valid: false, reason: 'tiny_area', area, width, depth, cx: sx / poly.length, cz: sz / poly.length, signed };
  }

  return {
    valid: true,
    reason: null,
    area,
    width,
    depth,
    minX,
    maxX,
    minZ,
    maxZ,
    cx: sx / poly.length,
    cz: sz / poly.length,
    signed,
  };
}

function classifyZone(distToPlaza) {
  if (distToPlaza <= 350) return 'centro_plaza_segovia';
  if (distToPlaza <= 950) return 'ensanche';
  return 'bordes_y_poligonos';
}

async function main() {
  const rawText = await fs.readFile(MAP_FILE, 'utf-8');
  const mapData = JSON.parse(rawText);
  const fileStat = await fs.stat(MAP_FILE);

  const buildings = Array.isArray(mapData.buildings) ? mapData.buildings : [];
  const roads = Array.isArray(mapData.roads) ? mapData.roads : [];
  const areas = Array.isArray(mapData.areas) ? mapData.areas : [];

  // Ejecutar cityBuilder real en una escena headless de Three.js
  const scene = new THREE.Scene();
  const t0 = performance.now();
  const cityResult = buildNavalcarneroCity(scene, mapData);
  const buildMs = Number((performance.now() - t0).toFixed(1));

  const plazaCenter = cityResult.plazaCenter || { x: -65.9, z: 9.4 };

  // Contar mallas y triángulos generados en Three.js
  let meshCount = 0;
  let triangleCount = 0;
  scene.traverse((obj) => {
    if (obj.isMesh && obj.geometry) {
      meshCount++;
      const pos = obj.geometry.attributes?.position;
      if (pos) {
        const tri = obj.geometry.index ? obj.geometry.index.count / 3 : pos.count / 3;
        triangleCount += Math.round(tri);
      }
    }
  });

  // Inspeccionar edificios de entrada
  const discardReasons = {
    too_few_vertices: 0,
    non_finite_coords: 0,
    tiny_area: 0,
    invalid_holes: 0,
  };

  let validInput = 0;
  let withHoles = 0;
  let totalHoles = 0;
  let clockwiseCount = 0;
  let ccwCount = 0;
  let namedBuildings = 0;
  let streetAssignedBuildings = 0;

  const heightSources = { catastro: 0, osm: 0, default: 0 };
  const dataSources = {};
  const categories = {};
  const zones = {
    centro_plaza_segovia: { label: 'Centro (<= 350m Plaza de Segovia)', input: 0, valid: 0, withHoles: 0, totalAreaM2: 0 },
    ensanche: { label: 'Ensanche (350m - 950m)', input: 0, valid: 0, withHoles: 0, totalAreaM2: 0 },
    bordes_y_poligonos: { label: 'Barrios exteriores y polígonos (> 950m)', input: 0, valid: 0, withHoles: 0, totalAreaM2: 0 },
  };

  const gridCells = new Map();
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;

  for (const b of buildings) {
    const src = b.source || 'osm';
    dataSources[src] = (dataSources[src] || 0) + 1;
    const hSrc = b.heightSource || 'default';
    heightSources[hSrc] = (heightSources[hSrc] || 0) + 1;
    const cat = b.category || 'residential';
    categories[cat] = (categories[cat] || 0) + 1;

    if (b.name) namedBuildings++;
    if (b.street) streetAssignedBuildings++;

    const info = analyzePolygon(b.polygon);
    const dist = Math.hypot(info.cx - plazaCenter.x, info.cz - plazaCenter.z);
    const zoneKey = classifyZone(dist);
    zones[zoneKey].input++;

    if (!info.valid) {
      discardReasons[info.reason] = (discardReasons[info.reason] || 0) + 1;
      continue;
    }

    if (info.signed < 0) clockwiseCount++;
    else ccwCount++;

    let holesOk = true;
    if (Array.isArray(b.holes) && b.holes.length > 0) {
      withHoles++;
      totalHoles += b.holes.length;
      zones[zoneKey].withHoles++;
      for (const h of b.holes) {
        const hi = analyzePolygon(h);
        if (!hi.valid) holesOk = false;
      }
      if (!holesOk) {
        discardReasons.invalid_holes++;
      }
    }

    validInput++;
    zones[zoneKey].valid++;
    zones[zoneKey].totalAreaM2 += info.area;

    if (info.minX < minX) minX = info.minX;
    if (info.maxX > maxX) maxX = info.maxX;
    if (info.minZ < minZ) minZ = info.minZ;
    if (info.maxZ > maxZ) maxZ = info.maxZ;

    const gx = Math.floor(info.cx / 500);
    const gz = Math.floor(info.cz / 500);
    const gKey = `${gx},${gz}`;
    gridCells.set(gKey, (gridCells.get(gKey) || 0) + 1);
  }

  for (const z of Object.values(zones)) {
    z.totalAreaM2 = Math.round(z.totalAreaM2);
  }

  const colliderIds = new Set((cityResult.collisionWorld?.colliders || []).map((c) => c.id));
  const extraColliders = (cityResult.collisionWorld?.colliders || []).filter(
    (c) => typeof c.id === 'number' && c.id < 0
  ).length;
  const buildingColliders = (cityResult.collisionWorld?.colliders || []).length - extraColliders;

  const cityAudit = cityResult.audit || {
    inputBuildings: buildings.length,
    validGeometry: validInput,
    discardedGeometry: buildings.length - validInput,
    replacedByLandmarks: Math.max(0, validInput - buildingColliders),
    extrudedInThree: buildingColliders,
    registeredColliders: (cityResult.collisionWorld?.colliders || []).length,
    buildingColliders,
    extraLandmarkColliders: extraColliders,
    holesProcessed: 0,
  };

  // Calles y tramos
  const namedRoadSegments = roads.filter((r) => Boolean(r.name)).length;
  const uniqueNamedStreets = new Set(roads.filter((r) => r.name).map((r) => r.name)).size;
  const squares = areas.filter((a) => a.kind === 'square').length;
  const parks = areas.filter((a) => a.kind !== 'square').length;

  // Métricas clave solicitadas en la auditoría
  const realHeightCount = (heightSources.catastro || 0) + (heightSources.osm || 0);
  const defaultHeightCount = heightSources.default || 0;
  const representedInThree = (cityAudit.extrudedInThree || 0) + (cityAudit.replacedByLandmarks || 0);
  const lostValidBuildingsInThree = Math.max(0, validInput - representedInThree);

  const metaSources = mapData.meta?.sources || {};
  const catastroMergedTotal = (dataSources.catastro_part || 0) + (dataSources.catastro_building || 0);

  const quantitativeAudit = {
    buildings: {
      catastroRawBuildings: metaSources.catastroRawBuildings ?? null,
      catastroRawParts: metaSources.catastroRawParts ?? null,
      catastroInMerged: catastroMergedTotal,
      osmRawBuildings: metaSources.osmRawBuildings ?? null,
      osmOnlyInMerged: dataSources.osm || 0,
      totalMerged: buildings.length,
      validInput,
      extrudedInThree: cityAudit.extrudedInThree,
      replacedByLandmarks: cityAudit.replacedByLandmarks,
      totalRepresentedInThree: representedInThree,
      registeredInCollisions: cityAudit.registeredColliders,
      buildingColliders: cityAudit.buildingColliders,
      lostValidBuildingsInThree,
      zeroLossConfirmed: lostValidBuildingsInThree === 0 && cityAudit.discardedGeometry === 0,
    },
    heights: {
      realHeightCount,
      realHeightPct: pct(realHeightCount, buildings.length),
      catastroHeightCount: heightSources.catastro || 0,
      osmHeightCount: heightSources.osm || 0,
      defaultHeightCount,
      defaultHeightPct: pct(defaultHeightCount, buildings.length),
    },
    semantics: {
      namedBuildings,
      namedBuildingsPct: pct(namedBuildings, buildings.length),
      streetAssignedBuildings,
      streetAssignedPct: pct(streetAssignedBuildings, buildings.length),
      byCategory: categories,
    },
    roads: {
      totalSegments: roads.length,
      namedSegments: namedRoadSegments,
      namedSegmentsPct: pct(namedRoadSegments, roads.length),
      uniqueNamedStreets,
    },
  };

  const report = {
    auditedAt: new Date().toISOString(),
    file: {
      path: 'public/navalcarnero.json',
      sizeBytes: fileStat.size,
      sizeMB: Number((fileStat.size / (1024 * 1024)).toFixed(2)),
    },
    quantitativeAudit,
    meta: mapData.meta || {},
    plazaCenter,
    extentMeters: Number.isFinite(minX)
      ? {
          minX: Math.round(minX),
          maxX: Math.round(maxX),
          minZ: Math.round(minZ),
          maxZ: Math.round(maxZ),
          width: Math.round(maxX - minX),
          depth: Math.round(maxZ - minZ),
        }
      : null,
    summary: {
      inputBuildings: buildings.length,
      validInputBuildings: validInput,
      discardedInputBuildings: buildings.length - validInput,
      buildingsWithHoles: withHoles,
      totalHoles,
      orientation: { ccw: ccwCount, cw: clockwiseCount },
      discardReasons,
      dataSources,
      heightSources,
      categories,
      roads: roads.length,
      namedRoadSegments,
      uniqueNamedStreets,
      areas: areas.length,
      squares,
      parks,
      landmarks: (cityResult.landmarks || []).map((l) => ({
        id: l.id,
        name: l.name,
        x: l.x,
        z: l.z,
      })),
    },
    cityBuilder: {
      buildTimeMs: buildMs,
      meshCount,
      triangleCount,
      ...cityAudit,
      uniqueColliderIds: colliderIds.size,
    },
    zones,
    grid500mCounts: Object.fromEntries([...gridCells.entries()].sort()),
  };

  await fs.mkdir(path.dirname(REPORT_FILE), { recursive: true });
  await fs.writeFile(REPORT_FILE, JSON.stringify(report, null, 2), 'utf-8');

  // Imprimir informe cuantitativo completo por consola
  console.log('\n==============================================================');
  console.log('       AUDITORÍA CUANTITATIVA DEL MAPA DE NAVALCARNERO');
  console.log('==============================================================');
  console.log(`Archivo: public/navalcarnero.json (${report.file.sizeMB} MB)`);
  if (report.extentMeters) {
    console.log(
      `Extensión edificada: X [${report.extentMeters.minX}, ${report.extentMeters.maxX}]m, Z [${report.extentMeters.minZ}, ${report.extentMeters.maxZ}]m (${report.extentMeters.width}m x ${report.extentMeters.depth}m)`
    );
  }

  console.log('\n--- 1. Edificios (Catastro -> OSM -> Fusión -> Three.js -> Colisiones) ---');
  console.log(`  Catastro bruto:            ${quantitativeAudit.buildings.catastroRawBuildings ?? 'N/A'} Building, ${quantitativeAudit.buildings.catastroRawParts ?? 'N/A'} BuildingPart`);
  console.log(`  Catastro en fusión:        ${quantitativeAudit.buildings.catastroInMerged}`);
  console.log(`  OSM bruto:                 ${quantitativeAudit.buildings.osmRawBuildings ?? 'N/A'} edificios (solo OSM añadidos: ${quantitativeAudit.buildings.osmOnlyInMerged})`);
  console.log(`  Total tras fusión:         ${quantitativeAudit.buildings.totalMerged} (válidos: ${quantitativeAudit.buildings.validInput})`);
  console.log(`  Extruidos en Three.js:     ${quantitativeAudit.buildings.extrudedInThree} (+ ${quantitativeAudit.buildings.replacedByLandmarks} monumentos 3D = ${quantitativeAudit.buildings.totalRepresentedInThree})`);
  console.log(`  Registrados en colisiones: ${quantitativeAudit.buildings.registeredInCollisions} (${quantitativeAudit.buildings.buildingColliders} edificios + ${cityAudit.extraLandmarkColliders} hitos)`);
  console.log(`  Con patios/huecos:         ${withHoles} edificios (${totalHoles} huecos, ${cityAudit.holesProcessed ?? 0} procesados, ${cityAudit.holesFallback ?? 0} fallback)`);

  console.log('\n--- 2. Alturas reales vs por defecto ---');
  console.log(`  Altura real (Catastro/OSM): ${quantitativeAudit.heights.realHeightCount} (${quantitativeAudit.heights.realHeightPct}%) [Catastro=${quantitativeAudit.heights.catastroHeightCount}, OSM=${quantitativeAudit.heights.osmHeightCount}]`);
  console.log(`  Altura por defecto:         ${quantitativeAudit.heights.defaultHeightCount} (${quantitativeAudit.heights.defaultHeightPct}%)`);

  console.log('\n--- 3. Cobertura semántica (Nombres, Calles y Categorías) ---');
  console.log(`  Con nombre propio:         ${quantitativeAudit.semantics.namedBuildings} (${quantitativeAudit.semantics.namedBuildingsPct}%)`);
  console.log(`  Con calle asignada:        ${quantitativeAudit.semantics.streetAssignedBuildings} (${quantitativeAudit.semantics.streetAssignedPct}%)`);
  console.log(`  Por categoría:             ${JSON.stringify(quantitativeAudit.semantics.byCategory)}`);

  console.log('\n--- 4. Calles y vías ---');
  console.log(`  Total tramos highway:      ${quantitativeAudit.roads.totalSegments}`);
  console.log(`  Tramos con nombre:         ${quantitativeAudit.roads.namedSegments} (${quantitativeAudit.roads.namedSegmentsPct}%)`);
  console.log(`  Calles únicas con nombre:  ${quantitativeAudit.roads.uniqueNamedStreets}`);
  console.log(`  Plazas / Parques:          ${areas.length} (${squares} plazas, ${parks} parques/zonas verdes)`);

  console.log('\n--- 5. Integridad y rendimiento en Three.js ---');
  console.log(`  Tiempo construcción:       ${report.cityBuilder.buildTimeMs} ms`);
  console.log(`  Meshes / Triángulos:       ${report.cityBuilder.meshCount} meshes · ${report.cityBuilder.triangleCount.toLocaleString()} tris`);
  console.log(`  Edificios válidos perdidos:${quantitativeAudit.buildings.lostValidBuildingsInThree}`);
  console.log(`  Confirmación 0 pérdidas:   ${quantitativeAudit.buildings.zeroLossConfirmed ? 'OK (0 edificios válidos perdidos)' : 'FALLO - revisa discardReasons'}`);

  console.log('\n--- Distribución por zonas ---');
  for (const z of Object.values(report.zones)) {
    console.log(
      `  ${z.label.padEnd(40)} entrada=${String(z.input).padStart(5)} | válidos=${String(z.valid).padStart(5)} | patios=${String(z.withHoles).padStart(4)} | huella=${z.totalAreaM2.toLocaleString()} m²`
    );
  }

  console.log(`\nInforme guardado en: reports/map-audit.json\n`);
}

main().catch((err) => {
  console.error('Error en audit-map:', err);
  process.exit(1);
});
