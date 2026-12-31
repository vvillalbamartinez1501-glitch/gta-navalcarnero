/**
 * Script de diagnóstico y auditoría de `public/navalcarnero.json` y `cityBuilder.js`.
 *
 * Inspecciona:
 *  - Features de entrada (edificios, calles, plazas/parques, monumentos)
 *  - Validación geométrica (vértices, área, huecos/patios, orientación, dimensiones)
 *  - Resultado real de `buildNavalcarneroCity(scene, mapData)` en Three.js:
 *    edificios extruidos, sustituidos por monumentos, descartados, y registrados en collisionWorld
 *  - Distribución espacial por zonas (Centro Plaza de Segovia, Ensanche, Bordes) y rejilla
 *
 * Guarda el resumen en `reports/map-audit.json`.
 *
 * Uso: node scripts/audit-map.mjs
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';

// Mock mínimo de DOM/Canvas para poder ejecutar `cityBuilder.js` (y `textures.js`) en Node.js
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

  if (area < 1.0) {
    return { valid: false, reason: 'tiny_area', area, width, depth, cx: sx / poly.length, cz: sz / poly.length, signed };
  }
  if (width < 1.0 && depth < 1.0) {
    return { valid: false, reason: 'tiny_bbox', area, width, depth, cx: sx / poly.length, cz: sz / poly.length, signed };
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
  if (distToPlaza <= 850) return 'ensanche';
  return 'bordes';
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
    tiny_bbox: 0,
    invalid_holes: 0,
    extrusion_error: 0,
  };

  let validInput = 0;
  let withHoles = 0;
  let totalHoles = 0;
  let clockwiseCount = 0;
  let ccwCount = 0;

  const heightSources = {};
  const dataSources = {};
  const zones = {
    centro_plaza_segovia: { label: 'Centro (<= 350m Plaza de Segovia)', input: 0, valid: 0, withHoles: 0, totalAreaM2: 0 },
    ensanche: { label: 'Ensanche (350m - 850m)', input: 0, valid: 0, withHoles: 0, totalAreaM2: 0 },
    bordes: { label: 'Bordes (> 850m)', input: 0, valid: 0, withHoles: 0, totalAreaM2: 0 },
  };

  // Rejilla de densidad 500x500m para detectar vacíos por cuadrante
  const gridCells = new Map();
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;

  for (const b of buildings) {
    const src = b.source || 'osm';
    dataSources[src] = (dataSources[src] || 0) + 1;
    const hSrc = b.heightSource || 'unknown';
    heightSources[hSrc] = (heightSources[hSrc] || 0) + 1;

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

  // Redondear áreas de zonas
  for (const z of Object.values(zones)) {
    z.totalAreaM2 = Math.round(z.totalAreaM2);
  }

  const colliderIds = new Set((cityResult.collisionWorld?.colliders || []).map((c) => c.id));
  const extraColliders = (cityResult.collisionWorld?.colliders || []).filter(
    (c) => typeof c.id === 'number' && c.id < 0
  ).length;
  const buildingColliders = (cityResult.collisionWorld?.colliders || []).length - extraColliders;

  // Si cityBuilder expone `audit` detallado, usarlo; si no, estimarlo desde los stats actuales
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

  // Calles y áreas
  const namedStreets = new Set(roads.filter((r) => r.name).map((r) => r.name)).size;
  const squares = areas.filter((a) => a.kind === 'square').length;
  const parks = areas.filter((a) => a.kind !== 'square').length;

  const report = {
    auditedAt: new Date().toISOString(),
    file: {
      path: 'public/navalcarnero.json',
      sizeBytes: fileStat.size,
      sizeMB: Number((fileStat.size / (1024 * 1024)).toFixed(2)),
    },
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
      roads: roads.length,
      namedStreets,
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

  // Imprimir informe legible por consola
  console.log('\n======================================================');
  console.log('       AUDITORÍA DEL MAPA DE NAVALCARNERO');
  console.log('======================================================');
  console.log(`Archivo: public/navalcarnero.json (${report.file.sizeMB} MB)`);
  if (report.extentMeters) {
    console.log(
      `Extensión edificada: X [${report.extentMeters.minX}, ${report.extentMeters.maxX}]m, Z [${report.extentMeters.minZ}, ${report.extentMeters.maxZ}]m (${report.extentMeters.width}m x ${report.extentMeters.depth}m)`
    );
  }
  console.log('\n--- Features de entrada ---');
  console.log(`  Edificios totales:       ${report.summary.inputBuildings}`);
  console.log(`  Edificios válidos:       ${report.summary.validInputBuildings}`);
  console.log(`  Descartados (entrada):   ${report.summary.discardedInputBuildings}`);
  console.log(`  Con huecos/patios:       ${report.summary.buildingsWithHoles} (${report.summary.totalHoles} huecos)`);
  console.log(`  Fuentes geometría:       ${JSON.stringify(report.summary.dataSources)}`);
  console.log(`  Fuentes altura:          ${JSON.stringify(report.summary.heightSources)}`);
  console.log(`  Motivos descarte:        ${JSON.stringify(report.summary.discardReasons)}`);
  console.log(`  Tramos de calle:         ${report.summary.roads} (${report.summary.namedStreets} calles con nombre)`);
  console.log(`  Plazas / Zonas verdes:   ${report.summary.areas} (${report.summary.squares} plazas, ${report.summary.parks} parques/zonas verdes)`);

  console.log('\n--- Resultado de cityBuilder.js (Three.js) ---');
  console.log(`  Tiempo construcción:     ${report.cityBuilder.buildTimeMs} ms`);
  console.log(`  Extruidos en Three.js:   ${report.cityBuilder.extrudedInThree}`);
  console.log(`  Sustituidos (hitos 3D):  ${report.cityBuilder.replacedByLandmarks}`);
  console.log(`  Descartados en render:   ${report.cityBuilder.discardedGeometry}`);
  console.log(`  Huecos procesados:       ${report.cityBuilder.holesProcessed ?? 0}`);
  console.log(`  Colisiones registradas:  ${report.cityBuilder.registeredColliders} (${report.cityBuilder.buildingColliders} edificios + ${report.cityBuilder.extraLandmarkColliders} hitos)`);
  console.log(`  Meshes / Triángulos:     ${report.cityBuilder.meshCount} meshes · ${report.cityBuilder.triangleCount.toLocaleString()} tris`);

  console.log('\n--- Distribución por zonas ---');
  for (const z of Object.values(report.zones)) {
    console.log(
      `  ${z.label.padEnd(38)} entrada=${String(z.input).padStart(5)} | válidos=${String(z.valid).padStart(5)} | patios=${String(z.withHoles).padStart(4)} | huella=${z.totalAreaM2.toLocaleString()} m²`
    );
  }

  console.log('\n--- Monumentos detectados ---');
  for (const lm of report.summary.landmarks) {
    console.log(`  - ${lm.name} (${lm.id}) en (${lm.x}, ${lm.z})`);
  }

  console.log(`\nResumen guardado en: reports/map-audit.json\n`);
}

main().catch((err) => {
  console.error('Error en audit-map:', err);
  process.exit(1);
});
