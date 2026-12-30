/**
 * Script Node.js para enriquecer las alturas de los edificios de `public/navalcarnero.json`
 * combinando OpenStreetMap (prioridad 1), el servicio gratuito INSPIRE WFS del Catastro
 * español (prioridad 2) y una heurística urbana realista de Navalcarnero (fallback).
 *
 * Además, registra los monumentos emblemáticos (landmarks) detectados en la cartografía.
 *
 * Uso: npm run enrich-heights
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { latLonToLocal, localToLatLon, pointInPolygon } from '../src/map/geo.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MAP_FILE = path.resolve(__dirname, '../public/navalcarnero.json');

const CATASTRO_WFS_BASE =
  'http://ovc.catastro.meh.es/INSPIRE/wfsBU.aspx?service=wfs&version=2&request=GetFeature&Typenames=bu:BuildingPart&SRSname=EPSG::4326&BBOX=';

function computeCentroidAndArea(poly) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let cx = 0;
  let cz = 0;
  let area2 = 0;

  for (let i = 0, n = poly.length; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    if (a.x < minX) minX = a.x;
    if (a.x > maxX) maxX = a.x;
    if (a.z < minZ) minZ = a.z;
    if (a.z > maxZ) maxZ = a.z;
    cx += a.x;
    cz += a.z;
    area2 += a.x * b.z - b.x * a.z;
  }

  return {
    cx: cx / poly.length,
    cz: cz / poly.length,
    minX,
    maxX,
    minZ,
    maxZ,
    area: Math.abs(area2) * 0.5,
  };
}

/**
 * Parsea las features `bu-ext2d:BuildingPart` del GML del Catastro INSPIRE.
 */
function parseCatastroGML(xml) {
  const parts = [];
  const memberRegex = /<gml:featureMember>([\s\S]*?)<\/gml:featureMember>/g;
  let match;

  while ((match = memberRegex.exec(xml)) !== null) {
    const block = match[1];
    const floorsMatch = block.match(/numberOfFloorsAboveGround[^>]*>(\d+)<\//);
    if (!floorsMatch) continue;
    const floors = parseInt(floorsMatch[1], 10);
    if (!Number.isFinite(floors) || floors <= 0 || floors > 25) continue;

    const posMatch = block.match(/<gml:posList[^>]*>([\s\S]*?)<\/gml:posList>/);
    if (!posMatch) continue;

    const nums = posMatch[1].trim().split(/\s+/).map(Number);
    if (nums.length < 6) continue;

    const poly = [];
    for (let i = 0; i + 1 < nums.length; i += 2) {
      const lat = nums[i];
      const lon = nums[i + 1];
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      poly.push(latLonToLocal(lat, lon));
    }
    if (poly.length < 3) continue;

    const info = computeCentroidAndArea(poly);
    parts.push({
      floors,
      poly,
      ...info,
    });
  }

  return parts;
}

/**
 * Consulta una celda del WFS del Catastro con reintentos suaves.
 */
async function fetchCatastroCell(south, west, north, east, retries = 2) {
  const bbox = `${south.toFixed(6)},${west.toFixed(6)},${north.toFixed(6)},${east.toFixed(6)}`;
  const url = CATASTRO_WFS_BASE + bbox;

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'GTA-Navalcarnero-Enricher/1.0' },
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const xml = await res.text();
      if (xml.includes('<ExceptionReport')) {
        throw new Error('WFS ExceptionReport');
      }
      return parseCatastroGML(xml);
    } catch (err) {
      if (attempt === retries) {
        return null;
      }
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
  return null;
}

/**
 * Heurística realista para Navalcarnero si falta OSM y Catastro.
 */
function fallbackHeightHeuristic(building, info, plazaCenter) {
  const bType = building.type || 'yes';
  const distToPlaza = Math.hypot(info.cx - plazaCenter.x, info.cz - plazaCenter.z);
  const hash = Math.abs(Math.sin(building.id * 12.9898) * 43758.5453) % 1;

  if (bType === 'church' || bType === 'cathedral') {
    return { levels: 6, height: Number((18.5 + hash * 4).toFixed(2)) };
  }
  if (
    bType === 'garage' ||
    bType === 'shed' ||
    bType === 'roof' ||
    bType === 'industrial' ||
    bType === 'warehouse' ||
    bType === 'retail'
  ) {
    const levels = bType === 'industrial' || bType === 'warehouse' ? 1 : 1;
    const h = bType === 'industrial' || bType === 'warehouse' ? 5.2 + hash * 2.2 : 3.4 + hash * 1.2;
    return { levels, height: Number(h.toFixed(2)) };
  }
  if (bType === 'house' || bType === 'detached' || bType === 'semidetached_house' || bType === 'terrace') {
    const levels = hash > 0.65 ? 3 : 2;
    return { levels, height: Number((levels * 3.1 + 0.5).toFixed(2)) };
  }

  // Casco histórico (entorno de Plaza de Segovia): 2-3 plantas tradicionales
  if (distToPlaza < 340) {
    const levels = hash > 0.45 ? 3 : 2;
    return { levels, height: Number((levels * 3.15 + 0.4).toFixed(2)) };
  }

  // Ensanche / bloques más grandes: 3-5 plantas
  if (info.area > 360 || bType === 'apartments') {
    const levels = 3 + Math.floor(hash * 3); // 3, 4 o 5 plantas
    return { levels, height: Number((levels * 3.15 + 0.6).toFixed(2)) };
  }

  const levels = hash > 0.5 ? 3 : 2;
  return { levels, height: Number((levels * 3.1 + 0.4).toFixed(2)) };
}

/**
 * Construye un grid espacial de partes del Catastro para emparejamiento rápido.
 */
function buildCatastroIndex(parts, cellSize = 30) {
  const grid = new Map();
  for (const p of parts) {
    const x0 = Math.floor(p.minX / cellSize);
    const x1 = Math.floor(p.maxX / cellSize);
    const z0 = Math.floor(p.minZ / cellSize);
    const z1 = Math.floor(p.maxZ / cellSize);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const key = `${cx},${cz}`;
        let arr = grid.get(key);
        if (!arr) {
          arr = [];
          grid.set(key, arr);
        }
        arr.push(p);
      }
    }
  }
  return {
    query(minX, maxX, minZ, maxZ) {
      const out = [];
      const seen = new Set();
      const x0 = Math.floor((minX - 10) / cellSize);
      const x1 = Math.floor((maxX + 10) / cellSize);
      const z0 = Math.floor((minZ - 10) / cellSize);
      const z1 = Math.floor((maxZ + 10) / cellSize);
      for (let cx = x0; cx <= x1; cx++) {
        for (let cz = z0; cz <= z1; cz++) {
          const arr = grid.get(`${cx},${cz}`);
          if (!arr) continue;
          for (const item of arr) {
            if (!seen.has(item)) {
              seen.add(item);
              out.push(item);
            }
          }
        }
      }
      return out;
    },
  };
}

/**
 * Identifica los 4 monumentos emblemáticos reales en el JSON de Navalcarnero.
 */
function detectLandmarks(mapData) {
  const landmarks = [];

  // 1. Plaza de Segovia
  const plazaArea = (mapData.areas || []).find(
    (a) => a.name && /plaza de segovia/i.test(a.name)
  );
  const plazaCenter = plazaArea
    ? (() => {
        const i = computeCentroidAndArea(plazaArea.polygon);
        return { x: Number(i.cx.toFixed(1)), z: Number(i.cz.toFixed(1)) };
      })()
    : { x: 0, z: 0 };

  landmarks.push({
    id: 'plaza-segovia',
    name: 'Plaza de Segovia',
    subtitle: 'Corazón histórico de Navalcarnero',
    x: plazaCenter.x,
    z: plazaCenter.z,
    radius: 42,
    areaId: plazaArea ? plazaArea.id : null,
    buildingId: null,
  });

  // 2. Iglesia de Nuestra Señora de la Asunción (iglesia más cercana a la Plaza de Segovia)
  let churchBuilding = null;
  let bestChurchDist = Infinity;
  for (const b of mapData.buildings || []) {
    if (b.type === 'church' || (b.name && /asunci[oó]n/i.test(b.name))) {
      const info = computeCentroidAndArea(b.polygon);
      const d = Math.hypot(info.cx - plazaCenter.x, info.cz - plazaCenter.z);
      if (d < bestChurchDist) {
        bestChurchDist = d;
        churchBuilding = { b, info };
      }
    }
  }
  if (churchBuilding) {
    landmarks.push({
      id: 'iglesia-asuncion',
      name: 'Iglesia de Ntra. Sra. de la Asunción',
      subtitle: 'Torre campanario y nave del s. XVI',
      x: Number(churchBuilding.info.cx.toFixed(1)),
      z: Number(churchBuilding.info.cz.toFixed(1)),
      radius: 45,
      buildingId: churchBuilding.b.id,
    });
  }

  // 3. Ayuntamiento de Navalcarnero (Casa Consistorial)
  const aytoBuilding = (mapData.buildings || []).find(
    (b) => b.name && /ayuntamiento/i.test(b.name)
  );
  if (aytoBuilding) {
    const info = computeCentroidAndArea(aytoBuilding.polygon);
    landmarks.push({
      id: 'ayuntamiento',
      name: 'Ayuntamiento de Navalcarnero',
      subtitle: 'Casa Consistorial',
      x: Number(info.cx.toFixed(1)),
      z: Number(info.cz.toFixed(1)),
      radius: 46,
      buildingId: aytoBuilding.id,
    });
  }

  // 4. Plaza de Toros Félix Colomo
  const bullring = (mapData.buildings || []).find(
    (b) =>
      b.type === 'stadium' ||
      (b.name && /f[eé]lix colomo|plaza de tor/i.test(b.name))
  );
  if (bullring) {
    const info = computeCentroidAndArea(bullring.polygon);
    landmarks.push({
      id: 'plaza-toros',
      name: 'Plaza de Toros Félix Colomo',
      subtitle: 'Coso taurino de Navalcarnero',
      x: Number(info.cx.toFixed(1)),
      z: Number(info.cz.toFixed(1)),
      radius: 68,
      buildingId: bullring.id,
    });
  }

  return { landmarks, plazaCenter };
}

async function main() {
  const rawText = await fs.readFile(MAP_FILE, 'utf-8');
  const mapData = JSON.parse(rawText);
  const buildings = mapData.buildings || [];

  console.log(`Cargados ${buildings.length} edificios de public/navalcarnero.json.`);

  const { landmarks, plazaCenter } = detectLandmarks(mapData);

  // Calcular bounding box total de los edificios en metros y dividir en celdas de ~380m
  const bInfos = buildings.map((b) => computeCentroidAndArea(b.polygon));
  const cellSpan = 380;
  const occupiedCells = new Map();

  for (const info of bInfos) {
    const gx = Math.floor(info.cx / cellSpan);
    const gz = Math.floor(info.cz / cellSpan);
    const key = `${gx},${gz}`;
    if (!occupiedCells.has(key)) {
      occupiedCells.set(key, {
        minX: gx * cellSpan - 15,
        maxX: (gx + 1) * cellSpan + 15,
        minZ: gz * cellSpan - 15,
        maxZ: (gz + 1) * cellSpan + 15,
      });
    }
  }

  const cells = Array.from(occupiedCells.values());
  console.log(`Consultando INSPIRE WFS del Catastro español en ${cells.length} celdas...`);

  const allCatastroParts = [];
  let cellsOk = 0;
  let cellsFailed = 0;

  // Ejecutar con concurrencia controlada de 4 peticiones simultáneas
  const CONCURRENCY = 4;
  let cursor = 0;

  async function worker() {
    while (cursor < cells.length) {
      const idx = cursor++;
      const c = cells[idx];
      // Nota: +Z es Sur, -Z es Norte
      const sw = localToLatLon(c.minX, c.maxZ);
      const ne = localToLatLon(c.maxX, c.minZ);
      const parts = await fetchCatastroCell(sw.lat, sw.lon, ne.lat, ne.lon);
      if (parts) {
        cellsOk++;
        allCatastroParts.push(...parts);
      } else {
        cellsFailed++;
      }
      if ((cellsOk + cellsFailed) % 8 === 0 || cellsOk + cellsFailed === cells.length) {
        console.log(
          `  Progreso Catastro: ${cellsOk + cellsFailed}/${cells.length} celdas (${allCatastroParts.length} partes de edificio)`
        );
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  console.log(
    `Catastro WFS completado: ${cellsOk} celdas OK, ${cellsFailed} fallidas, ${allCatastroParts.length} partes recibidas.`
  );

  const catastroIndex = buildCatastroIndex(allCatastroParts, 30);

  let countOSM = 0;
  let countCatastro = 0;
  let countDefault = 0;

  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const info = bInfos[i];

    // Prioridad 1: Altura explícita de OpenStreetMap
    if (b.heightSource === 'osm' && Number.isFinite(b.height) && b.height >= 2.5) {
      b.levels = b.levels || Math.max(1, Math.round(b.height / 3.2));
      countOSM++;
      continue;
    }

    // Prioridad 2: Catastro español (INSPIRE WFS)
    const candidates = catastroIndex.query(info.minX, info.maxX, info.minZ, info.maxZ);
    let matchedFloors = 0;

    // 2a. Comprobar contención mutua (centroide OSM dentro de parte Catastro o centroide Catastro dentro de OSM)
    for (const part of candidates) {
      if (
        pointInPolygon(info.cx, info.cz, part.poly) ||
        pointInPolygon(part.cx, part.cz, b.polygon)
      ) {
        if (part.floors > matchedFloors) matchedFloors = part.floors;
      }
    }

    // 2b. Si no hubo contención exacta, buscar la parte de Catastro más cercana (< 12 m)
    if (matchedFloors === 0 && candidates.length > 0) {
      let bestDist = 12;
      for (const part of candidates) {
        const d = Math.hypot(part.cx - info.cx, part.cz - info.cz);
        if (d < bestDist) {
          bestDist = d;
          matchedFloors = part.floors;
        }
      }
    }

    if (matchedFloors > 0) {
      b.levels = matchedFloors;
      // Altura realista española: planta baja ligeramente más alta (~3.3m) + 3.05m por planta adicional
      const realH = matchedFloors === 1 ? 3.8 : 3.4 + (matchedFloors - 1) * 3.05;
      b.height = Number(realH.toFixed(2));
      b.heightSource = 'catastro';
      countCatastro++;
      continue;
    }

    // Prioridad 3: Heurística realista para Navalcarnero
    const fb = fallbackHeightHeuristic(b, info, plazaCenter);
    b.levels = fb.levels;
    b.height = fb.height;
    b.heightSource = 'default';
    countDefault++;
  }

  mapData.landmarks = landmarks;
  mapData.meta = {
    ...(mapData.meta || {}),
    enrichedAt: new Date().toISOString(),
    heightStats: {
      osm: countOSM,
      catastro: countCatastro,
      default: countDefault,
    },
  };

  await fs.writeFile(MAP_FILE, JSON.stringify(mapData), 'utf-8');
  const stat = await fs.stat(MAP_FILE);
  const mb = (stat.size / (1024 * 1024)).toFixed(2);

  console.log('\n=== Resumen de enriquecimiento de alturas ===');
  console.log(`  OpenStreetMap (explícito): ${countOSM}`);
  console.log(`  Catastro INSPIRE WFS:      ${countCatastro}`);
  console.log(`  Fallback heurístico:       ${countDefault}`);
  console.log(`  Monumentos registrados:    ${landmarks.map((l) => l.name).join(', ')}`);
  console.log(`  Archivo actualizado:       public/navalcarnero.json (${mb} MB)`);
}

main().catch((err) => {
  console.error('Error enriqueciendo alturas:', err);
  process.exit(1);
});
