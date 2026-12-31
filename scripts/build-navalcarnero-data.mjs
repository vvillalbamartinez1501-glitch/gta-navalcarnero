/**
 * Script de ingesta exhaustiva (coste 0 €) para Navalcarnero (Madrid):
 *  1. Cubre todo el término urbano y barrios/polígonos colindantes (4.8 km x 4.8 km):
 *     Centro histórico, La Dehesa, El Pinar, San Andrés, Arroyo de los Combos,
 *     polígonos industriales (Alparrache / Los Llanos) y accesos A-5.
 *  2. Descarga por rejilla densa de teselas con caché en `.cache/map-tiles/` y reintentos:
 *     - INSPIRE WFS del Catastro español (`bu:Building` y `bu:BuildingPart`), extrayendo
 *       todos los polígonos (`MultiPolygon`, `PolygonPatch`, `Polygon`), patios/huecos
 *       interiores (`gml:interior`) y alturas reales (`numberOfFloorsAboveGround`).
 *     - OpenStreetMap (Overpass) descargando `way` y `relation` de edificios, TODAS las vías
 *       `highway` sin filtros restrictivos, plazas/parques y nodos semánticos/direcciones.
 *  3. Fusiona Catastro + OSM conservando atributos semánticos (`name`, `addr:street`,
 *     `addr:housenumber`, `building`, `amenity`, `shop`, `leisure`, `public_transport`,
 *     `historic`) y asigna a cada edificio su categoría de uso y su calle real más cercana.
 *  4. Cuantiza coordenadas a 2 decimales (1 cm), elimina claves vacías y guarda
 *     `public/navalcarnero.json`.
 *
 * Uso: node scripts/build-navalcarnero-data.mjs [--force]
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  cleanPolygon,
  latLonToLocal,
  localToLatLon,
  MAP_CENTER,
  pointInPolygon,
  signedAreaXZ,
} from '../src/map/geo.js';
import { getRoadWidth } from '../src/map/osmLoader.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const CACHE_DIR = path.resolve(ROOT_DIR, '.cache/map-tiles');
const OUT_FILE = path.resolve(ROOT_DIR, 'public/navalcarnero.json');

const FORCE_REFRESH = process.argv.includes('--force');

// Cobertura total del casco urbano + La Dehesa, El Pinar, San Andrés, Arroyo de los Combos y polígonos
const MAP_RADIUS = 2560; // 5.12 km x 5.12 km centrado en 40.2877, -4.0135
const CATASTRO_TILE_SIZE = 320; // 16 x 16 = 256 teselas (reutiliza caché interior 10x10 de [-1600, 1600])
const CATASTRO_CONCURRENCY = 4;
const CATASTRO_PAUSE_MS = 120;

const CATASTRO_WFS_URL =
  'http://ovc.catastro.meh.es/INSPIRE/wfsBU.aspx?service=wfs&version=2&request=GetFeature&SRSname=EPSG::4326';

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Normaliza nombres de lugares de OSM y corrige erratas conocidas en Navalcarnero.
 */
function normalizePlaceName(rawName) {
  if (!rawName) return null;
  let s = String(rawName).trim().replace(/\s+/g, ' ');
  if (!s) return null;
  if (/^hermita\s+(de\s+)?san\s+roque$/i.test(s)) {
    return 'Ermita de San Roque';
  }
  s = s.replace(/^hermita\b/i, 'Ermita');
  return s;
}

const IGNORED_AMENITIES = new Set([
  'bench',
  'waste_basket',
  'waste_disposal',
  'recycling',
  'parking',
  'parking_space',
  'parking_entrance',
  'bicycle_parking',
  'motorcycle_parking',
  'drinking_water',
  'toilets',
  'vending_machine',
  'post_box',
  'telephone',
  'atm',
  'charging_station',
  'grit_bin',
  'dog_toilet',
  'water_point',
  'fountain',
  'bbq',
  'picnic_table',
  'shelter',
  'clock',
  'hunting_stand',
  'taxi',
  'give_box',
  'lounger',
]);

function isRelevantPoiTags(tags) {
  if (!tags) return false;
  if (tags.highway === 'bus_stop' || tags.highway === 'crossing' || tags.highway === 'street_lamp') {
    return false;
  }
  if (tags.amenity && IGNORED_AMENITIES.has(tags.amenity) && !tags.shop && !tags.healthcare && !tags.office && !tags.tourism && !tags.historic) {
    return false;
  }
  return Boolean(
    (tags.amenity && !IGNORED_AMENITIES.has(tags.amenity)) ||
      tags.shop ||
      tags.office ||
      tags.healthcare ||
      tags.tourism ||
      tags.historic ||
      tags.leisure === 'sports_centre' ||
      tags.leisure === 'stadium' ||
      tags.leisure === 'fitness_centre' ||
      tags.leisure === 'swimming_pool' ||
      tags.leisure === 'dance' ||
      tags.public_transport === 'station'
  );
}

async function readCache(filename) {
  if (FORCE_REFRESH) return null;
  try {
    return await fs.readFile(path.join(CACHE_DIR, filename), 'utf-8');
  } catch {
    return null;
  }
}

async function writeCache(filename, content) {
  await fs.mkdir(CACHE_DIR, { recursive: true });
  await fs.writeFile(path.join(CACHE_DIR, filename), content, 'utf-8');
}

// ============================================================================
// UTILIDADES GEOMÉTRICAS
// ============================================================================

function computePolyStats(poly) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let cx = 0;
  let cz = 0;
  for (const p of poly) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
    cx += p.x;
    cz += p.z;
  }
  const area = Math.abs(signedAreaXZ(poly));
  return {
    cx: cx / poly.length,
    cz: cz / poly.length,
    minX,
    maxX,
    minZ,
    maxZ,
    area,
  };
}

function roundPoly(poly) {
  const rounded = poly.map((p) => ({ x: round2(p.x), z: round2(p.z) }));
  return cleanPolygon(rounded);
}

function bboxesOverlap(a, b, pad = 0) {
  return !(
    a.maxX + pad < b.minX ||
    a.minX - pad > b.maxX ||
    a.maxZ + pad < b.minZ ||
    a.minZ - pad > b.maxZ
  );
}

function distSqPointToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-8) {
    const ex = px - ax;
    const ez = pz - az;
    return ex * ex + ez * ez;
  }
  let t = ((px - ax) * dx + (pz - az) * dz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const projX = ax + t * dx;
  const projZ = az + t * dz;
  const ex = px - projX;
  const ez = pz - projZ;
  return ex * ex + ez * ez;
}

function buildSpatialIndex(items, cellSize = 40) {
  const grid = new Map();
  for (const item of items) {
    const s = item.stats || item;
    const x0 = Math.floor(s.minX / cellSize);
    const x1 = Math.floor(s.maxX / cellSize);
    const z0 = Math.floor(s.minZ / cellSize);
    const z1 = Math.floor(s.maxZ / cellSize);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const key = `${cx},${cz}`;
        let arr = grid.get(key);
        if (!arr) {
          arr = [];
          grid.set(key, arr);
        }
        arr.push(item);
      }
    }
  }
  return {
    query(minX, maxX, minZ, maxZ, pad = 5) {
      const out = [];
      const seen = new Set();
      const x0 = Math.floor((minX - pad) / cellSize);
      const x1 = Math.floor((maxX + pad) / cellSize);
      const z0 = Math.floor((minZ - pad) / cellSize);
      const z1 = Math.floor((maxZ + pad) / cellSize);
      for (let cx = x0; cx <= x1; cx++) {
        for (let cz = z0; cz <= z1; cz++) {
          const arr = grid.get(`${cx},${cz}`);
          if (!arr) continue;
          for (const it of arr) {
            if (!seen.has(it)) {
              seen.add(it);
              out.push(it);
            }
          }
        }
      }
      return out;
    },
  };
}

/**
 * Índice espacial de segmentos de calles con nombre para encontrar la calle exacta más cercana a (x, z).
 */
function buildNamedRoadSegmentIndex(roads, cellSize = 80) {
  const segments = [];
  for (const r of roads) {
    if (!r.name || !r.points || r.points.length < 2) continue;
    for (let i = 0; i < r.points.length - 1; i++) {
      const a = r.points[i];
      const b = r.points[i + 1];
      segments.push({
        ax: a.x,
        az: a.z,
        bx: b.x,
        bz: b.z,
        name: r.name,
        highway: r.highway,
        minX: Math.min(a.x, b.x),
        maxX: Math.max(a.x, b.x),
        minZ: Math.min(a.z, b.z),
        maxZ: Math.max(a.z, b.z),
      });
    }
  }
  const idx = buildSpatialIndex(segments, cellSize);

  return {
    findNearest(x, z, maxDist = 260) {
      for (const pad of [55, 130, maxDist]) {
        const cands = idx.query(x, x, z, z, pad);
        if (cands.length === 0) continue;
        let bestDistSq = maxDist * maxDist;
        let bestName = null;
        for (const seg of cands) {
          const dSq = distSqPointToSegment(x, z, seg.ax, seg.az, seg.bx, seg.bz);
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestName = seg.name;
          }
        }
        if (bestName && bestDistSq <= pad * pad) {
          return bestName;
        }
      }
      // Fallback global si está a más de maxDist pero dentro de un rango razonable (400m)
      let bestDistSq = 400 * 400;
      let bestName = null;
      for (const seg of segments) {
        const dSq = distSqPointToSegment(x, z, seg.ax, seg.az, seg.bx, seg.bz);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestName = seg.name;
        }
      }
      return bestName;
    },
  };
}

// ============================================================================
// 1. DESCARGA Y PARSEO DE CATASTRO INSPIRE WFS
// ============================================================================

function parsePosListToLocal(posListText) {
  const nums = posListText.trim().split(/\s+/).map(Number);
  const pts = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const lat = nums[i];
    const lon = nums[i + 1];
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const p = latLonToLocal(lat, lon);
    pts.push({ x: round2(p.x), z: round2(p.z) });
  }
  return cleanPolygon(pts);
}

/**
 * Extrae todos los polígonos (exterior + interiores/huecos) de un bloque GML de Catastro.
 * Soporta `gml:PolygonPatch` (dentro de `gml:Surface`), `gml:Polygon` y `gml:MultiSurface`.
 */
function extractGmlPolygons(block) {
  const polygons = [];
  const patchRegex = /<gml:(?:PolygonPatch|Polygon)[^>]*>([\s\S]*?)<\/gml:(?:PolygonPatch|Polygon)>/g;
  let pm;
  while ((pm = patchRegex.exec(block)) !== null) {
    const patch = pm[1];
    const extMatch = patch.match(/<gml:exterior>[\s\S]*?<gml:posList[^>]*>([\s\S]*?)<\/gml:posList>[\s\S]*?<\/gml:exterior>/);
    if (!extMatch) continue;
    const outer = parsePosListToLocal(extMatch[1]);
    if (outer.length < 3 || Math.abs(signedAreaXZ(outer)) < 0.25) continue;

    const holes = [];
    const intRegex = /<gml:interior>[\s\S]*?<gml:posList[^>]*>([\s\S]*?)<\/gml:posList>[\s\S]*?<\/gml:interior>/g;
    let im;
    while ((im = intRegex.exec(patch)) !== null) {
      const hole = parsePosListToLocal(im[1]);
      if (hole.length >= 3 && Math.abs(signedAreaXZ(hole)) >= 0.25) {
        holes.push(hole);
      }
    }

    polygons.push({ outer, holes });
  }
  return polygons;
}

function parseCatastroFeatures(xml, kind) {
  const results = [];
  const memberRegex = /<gml:featureMember>([\s\S]*?)<\/gml:featureMember>/g;
  let match;

  while ((match = memberRegex.exec(xml)) !== null) {
    const block = match[1];

    const idMatch = block.match(/gml:id="([^"]+)"/);
    const localIdMatch = block.match(/<base:localId>([^<]+)<\/base:localId>/);
    const gmlId = idMatch ? idMatch[1] : localIdMatch ? `ES.SDGC.BU.${localIdMatch[1]}` : null;
    if (!gmlId) continue;

    const localId = localIdMatch ? localIdMatch[1] : gmlId.replace(/^ES\.SDGC\.BU\./, '');
    const refcat = localId.split('_')[0];

    const floorsAboveMatch = block.match(/numberOfFloorsAboveGround[^>]*>(\d+)<\//);
    const floorsBelowMatch = block.match(/numberOfFloorsBelowGround[^>]*>(\d+)<\//);
    const currentUseMatch = block.match(/currentUse[^>]*>([^<]+)<\//);
    const condMatch = block.match(/conditionOfConstruction[^>]*>([^<]+)<\//);
    const heightMatch = block.match(/<bu-core2d:value[^>]*>([\d.]+)<\/bu-core2d:value>/);

    const floorsAbove = floorsAboveMatch ? parseInt(floorsAboveMatch[1], 10) : null;
    const floorsBelow = floorsBelowMatch ? parseInt(floorsBelowMatch[1], 10) : 0;
    const currentUse = currentUseMatch ? currentUseMatch[1].trim() : null;
    const condition = condMatch ? condMatch[1].trim() : null;
    const officialHeight = heightMatch ? parseFloat(heightMatch[1]) : null;

    const polygons = extractGmlPolygons(block);
    if (polygons.length === 0) continue;

    results.push({
      gmlId,
      localId,
      refcat,
      kind,
      floorsAbove,
      floorsBelow,
      currentUse,
      condition,
      officialHeight,
      polygons,
    });
  }

  return results;
}

async function fetchCatastroTileXml(typeName, minX, maxX, minZ, maxZ, cacheKey, maxRetries = 2, legacyCacheKey = null) {
  const cached = await readCache(cacheKey);
  if (cached !== null) {
    return { xml: cached, fromCache: true };
  }
  if (legacyCacheKey) {
    const legacyCached = await readCache(legacyCacheKey);
    if (legacyCached !== null) {
      return { xml: legacyCached, fromCache: true };
    }
  }

  // +Z = Sur, -Z = Norte
  const sw = localToLatLon(minX, maxZ);
  const ne = localToLatLon(maxX, minZ);
  const bbox = `${sw.lat.toFixed(6)},${sw.lon.toFixed(6)},${ne.lat.toFixed(6)},${ne.lon.toFixed(6)}`;
  const url = `${CATASTRO_WFS_URL}&Typenames=${typeName}&BBOX=${bbox}`;

  let lastErr = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'GTA-Navalcarnero-Builder/3.0 (Educational)' },
        signal: AbortSignal.timeout(22000),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      const xml = await res.text();
      if (xml.includes('<ExceptionReport') || xml.includes('<ows:Exception')) {
        const msg = xml.match(/ExceptionText[^>]*>([\s\S]*?)<\/[^>]+>/)?.[1]?.trim() || 'WFS ExceptionReport';
        throw new Error(`WFS Exception: ${msg}`);
      }
      if (!xml.includes('FeatureCollection')) {
        throw new Error('Respuesta no es un FeatureCollection GML válido');
      }
      await writeCache(cacheKey, xml);
      return { xml, fromCache: false };
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries) {
        const backoff = 600 * Math.pow(2, attempt) + Math.random() * 200;
        await sleep(backoff);
      }
    }
  }
  throw lastErr;
}

async function downloadCatastroLayer(typeName, shortName) {
  const tiles = [];
  const half = MAP_RADIUS;
  const nCols = Math.ceil((half * 2) / CATASTRO_TILE_SIZE);
  const nRows = Math.ceil((half * 2) / CATASTRO_TILE_SIZE);

  for (let gx = 0; gx < nCols; gx++) {
    for (let gz = 0; gz < nRows; gz++) {
      const minX = -half + gx * CATASTRO_TILE_SIZE;
      const maxX = Math.min(half, minX + CATASTRO_TILE_SIZE);
      const minZ = -half + gz * CATASTRO_TILE_SIZE;
      const maxZ = Math.min(half, minZ + CATASTRO_TILE_SIZE);
      // Compatibilidad exacta con la caché 10x10 de [-1600, 1600] (offset de 3 teselas)
      const legacyGx = gx - 3;
      const legacyGz = gz - 3;
      const legacyLabel =
        legacyGx >= 0 && legacyGx < 10 && legacyGz >= 0 && legacyGz < 10
          ? `${legacyGx}_${legacyGz}`
          : null;
      tiles.push({
        gx,
        gz,
        minX,
        maxX,
        minZ,
        maxZ,
        depth: 0,
        label: `${minX}_${minZ}_${maxX}_${maxZ}`,
        legacyLabel,
      });
    }
  }

  console.log(`\n[Catastro WFS] Descargando ${typeName} en ${tiles.length} teselas (${CATASTRO_TILE_SIZE}m x ${CATASTRO_TILE_SIZE}m, radio ${MAP_RADIUS}m)...`);

  const dedup = new Map();
  let okCount = 0;
  let cacheHits = 0;
  let failedTiles = [];
  let cursor = 0;

  async function processTile(tile) {
    const cacheKey = `catastro_v3_${shortName}_${tile.label}.xml`;
    const legacyCacheKey = tile.legacyLabel ? `catastro_${shortName}_${tile.legacyLabel}.xml` : null;

    // Si la caché legacy ya fue subdividida en 4 sub-teselas (_nw/_ne/_sw/_se), leerlas directamente
    if (tile.legacyLabel && tile.depth === 0) {
      const nwLegacy = await readCache(`catastro_${shortName}_${tile.legacyLabel}_nw.xml`);
      if (nwLegacy !== null) {
        const midX = (tile.minX + tile.maxX) * 0.5;
        const midZ = (tile.minZ + tile.maxZ) * 0.5;
        const subs = [
          { minX: tile.minX, maxX: midX, minZ: tile.minZ, maxZ: midZ, label: `${tile.label}_nw`, legacyLabel: `${tile.legacyLabel}_nw` },
          { minX: midX, maxX: tile.maxX, minZ: tile.minZ, maxZ: midZ, label: `${tile.label}_ne`, legacyLabel: `${tile.legacyLabel}_ne` },
          { minX: tile.minX, maxX: midX, minZ: midZ, maxZ: tile.maxZ, label: `${tile.label}_sw`, legacyLabel: `${tile.legacyLabel}_sw` },
          { minX: midX, maxX: tile.maxX, minZ: midZ, maxZ: tile.maxZ, label: `${tile.label}_se`, legacyLabel: `${tile.legacyLabel}_se` },
        ];
        for (const s of subs) {
          await processTile({ ...s, depth: tile.depth + 1 });
        }
        return;
      }
    }

    try {
      const { xml, fromCache } = await fetchCatastroTileXml(
        typeName,
        tile.minX,
        tile.maxX,
        tile.minZ,
        tile.maxZ,
        cacheKey,
        2,
        legacyCacheKey
      );
      if (fromCache) cacheHits++;
      else await sleep(CATASTRO_PAUSE_MS);

      const feats = parseCatastroFeatures(xml, shortName);

      // Si una tesela devuelve >= 2000 features, subdividir 2x2 para evitar truncado silencioso del WFS
      if (feats.length >= 2000 && tile.depth < 2) {
        const midX = (tile.minX + tile.maxX) * 0.5;
        const midZ = (tile.minZ + tile.maxZ) * 0.5;
        const subs = [
          { minX: tile.minX, maxX: midX, minZ: tile.minZ, maxZ: midZ, label: `${tile.label}_nw`, legacyLabel: tile.legacyLabel ? `${tile.legacyLabel}_nw` : null },
          { minX: midX, maxX: tile.maxX, minZ: tile.minZ, maxZ: midZ, label: `${tile.label}_ne`, legacyLabel: tile.legacyLabel ? `${tile.legacyLabel}_ne` : null },
          { minX: tile.minX, maxX: midX, minZ: midZ, maxZ: tile.maxZ, label: `${tile.label}_sw`, legacyLabel: tile.legacyLabel ? `${tile.legacyLabel}_sw` : null },
          { minX: midX, maxX: tile.maxX, minZ: midZ, maxZ: tile.maxZ, label: `${tile.label}_se`, legacyLabel: tile.legacyLabel ? `${tile.legacyLabel}_se` : null },
        ];
        for (const s of subs) {
          await processTile({ ...s, depth: tile.depth + 1 });
        }
        return;
      }

      for (const f of feats) {
        if (!dedup.has(f.gmlId)) {
          dedup.set(f.gmlId, f);
        }
      }
      okCount++;
    } catch (err) {
      if (tile.depth < 1) {
        const midX = (tile.minX + tile.maxX) * 0.5;
        const midZ = (tile.minZ + tile.maxZ) * 0.5;
        const subs = [
          { minX: tile.minX, maxX: midX, minZ: tile.minZ, maxZ: midZ, label: `${tile.label}_nw`, legacyLabel: tile.legacyLabel ? `${tile.legacyLabel}_nw` : null },
          { minX: midX, maxX: tile.maxX, minZ: tile.minZ, maxZ: midZ, label: `${tile.label}_ne`, legacyLabel: tile.legacyLabel ? `${tile.legacyLabel}_ne` : null },
          { minX: tile.minX, maxX: midX, minZ: midZ, maxZ: tile.maxZ, label: `${tile.label}_sw`, legacyLabel: tile.legacyLabel ? `${tile.legacyLabel}_sw` : null },
          { minX: midX, maxX: tile.maxX, minZ: midZ, maxZ: tile.maxZ, label: `${tile.label}_se`, legacyLabel: tile.legacyLabel ? `${tile.legacyLabel}_se` : null },
        ];
        for (const s of subs) {
          await processTile({ ...s, depth: tile.depth + 1 });
        }
      } else {
        failedTiles.push({ tile: tile.label, error: err.message });
      }
    }
  }

  async function worker() {
    while (cursor < tiles.length) {
      const idx = cursor++;
      await processTile(tiles[idx]);
      const done = idx + 1;
      if (done % 24 === 0 || done === tiles.length) {
        console.log(
          `  [${shortName}] Progreso: ${done}/${tiles.length} teselas | únicas=${dedup.size} | caché=${cacheHits} | fallos=${failedTiles.length}`
        );
      }
    }
  }

  await Promise.all(Array.from({ length: CATASTRO_CONCURRENCY }, () => worker()));
  console.log(
    `[Catastro WFS] ${shortName} terminado: ${dedup.size} features únicas (${okCount} OK, ${cacheHits} caché, ${failedTiles.length} fallidas).`
  );
  if (failedTiles.length > 0) {
    console.warn(`  Teselas fallidas (${shortName}):`, failedTiles.slice(0, 10));
  }

  return { features: Array.from(dedup.values()), failedTiles };
}

// ============================================================================
// 2. DESCARGA Y PARSEO DE OVERPASS (OSM COMPLETO: WAY + RELATION + POIs + CALLES)
// ============================================================================

function buildTileOverpassQuery(south, west, north, east) {
  const bbox = `${south.toFixed(6)},${west.toFixed(6)},${north.toFixed(6)},${east.toFixed(6)}`;
  return `
[out:json][timeout:65];
(
  way["building"](${bbox});
  relation["building"](${bbox});
  way["highway"](${bbox});
  way["leisure"~"^(park|garden|playground|pitch|recreation_ground|stadium|sports_centre)$"](${bbox});
  relation["leisure"~"^(park|garden|playground|pitch|recreation_ground|stadium|sports_centre)$"](${bbox});
  way["landuse"~"^(grass|meadow|recreation_ground|village_green|forest|orchard|cemetery)$"](${bbox});
  relation["landuse"~"^(grass|meadow|recreation_ground|village_green|forest|orchard|cemetery)$"](${bbox});
  way["place"="square"](${bbox});
  relation["place"="square"](${bbox});
  node["name"](${bbox});
  node["addr:street"](${bbox});
);
out body;
>;
out skel qt;
`.trim();
}

async function fetchOverpassTile(south, west, north, east, cacheKey, maxRetries = 4) {
  const cached = await readCache(cacheKey);
  if (cached !== null) {
    return { data: JSON.parse(cached), fromCache: true };
  }

  const query = buildTileOverpassQuery(south, west, north, east);
  let lastErr = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const endpoint = OVERPASS_ENDPOINTS[attempt % OVERPASS_ENDPOINTS.length];
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          'User-Agent': 'GTA-Navalcarnero-Builder/3.0',
        },
        body: 'data=' + encodeURIComponent(query),
        signal: AbortSignal.timeout(70000),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} (${endpoint})`);
      }
      const text = await res.text();
      if (!text.trim().startsWith('{')) {
        throw new Error(`Respuesta no JSON de ${endpoint}`);
      }
      const data = JSON.parse(text);
      await writeCache(cacheKey, text);
      return { data, fromCache: false };
    } catch (err) {
      lastErr = err;
      console.warn(`    [Overpass] Intento ${attempt + 1} falló en ${endpoint}: ${err.message}`);
      if (attempt < maxRetries) {
        await sleep(1600 * Math.pow(2, attempt));
      }
    }
  }
  throw lastErr;
}

/**
 * Une segmentos de ways (abiertos o cerrados) de una relación multipolygon OSM en anillos cerrados.
 */
function stitchWaySegments(wayNodeLists) {
  const rings = [];
  const openChains = [];

  for (const list of wayNodeLists) {
    if (!list || list.length < 2) continue;
    if (list.length >= 4 && list[0] === list[list.length - 1]) {
      rings.push(list);
    } else {
      openChains.push([...list]);
    }
  }

  let progress = true;
  while (openChains.length > 0 && progress) {
    progress = false;
    const current = openChains.shift();

    let extended = true;
    while (extended) {
      extended = false;
      const head = current[0];
      const tail = current[current.length - 1];
      if (head === tail && current.length >= 4) {
        rings.push(current);
        progress = true;
        break;
      }

      for (let i = 0; i < openChains.length; i++) {
        const cand = openChains[i];
        const cHead = cand[0];
        const cTail = cand[cand.length - 1];

        if (tail === cHead) {
          current.push(...cand.slice(1));
          openChains.splice(i, 1);
          extended = true;
          progress = true;
          break;
        } else if (tail === cTail) {
          current.push(...cand.slice(0, -1).reverse());
          openChains.splice(i, 1);
          extended = true;
          progress = true;
          break;
        } else if (head === cTail) {
          current.unshift(...cand.slice(0, -1));
          openChains.splice(i, 1);
          extended = true;
          progress = true;
          break;
        } else if (head === cHead) {
          current.unshift(...cand.slice(1).reverse());
          openChains.splice(i, 1);
          extended = true;
          progress = true;
          break;
        }
      }
    }

    if (current.length >= 4 && current[0] === current[current.length - 1]) {
      rings.push(current);
    }
  }

  return rings;
}

function parseOsmBuildingHeight(tags) {
  if (tags.height) {
    const num = parseFloat(String(tags.height).replace(',', '.'));
    if (Number.isFinite(num) && num >= 2.5 && num <= 80) {
      return {
        height: Number(num.toFixed(2)),
        levels: Math.max(1, Math.round(num / 3.2)),
        heightSource: 'osm',
      };
    }
  }
  if (tags['building:levels']) {
    const levels = parseFloat(String(tags['building:levels']).replace(',', '.'));
    if (Number.isFinite(levels) && levels >= 1 && levels <= 25) {
      return {
        height: Number((levels * 3.2).toFixed(2)),
        levels: Math.round(levels),
        heightSource: 'osm',
      };
    }
  }
  return null;
}

function extractSemanticTags(tags = {}) {
  return {
    name: normalizePlaceName(tags.name || tags.brand || null),
    street: tags['addr:street'] || null,
    housenumber: tags['addr:housenumber'] || null,
    building: tags.building || null,
    amenity: tags.amenity || null,
    shop: tags.shop || null,
    leisure: tags.leisure || null,
    publicTransport: tags.public_transport || null,
    historic: tags.historic || null,
    tourism: tags.tourism || null,
    healthcare: tags.healthcare || null,
    office: tags.office || null,
    religion: tags.religion || null,
  };
}

function buildSemanticOverpassQuery(south, west, north, east) {
  const bbox = `${south.toFixed(6)},${west.toFixed(6)},${north.toFixed(6)},${east.toFixed(6)}`;
  return `
[out:json][timeout:65];
(
  nwr["amenity"](${bbox});
  nwr["shop"](${bbox});
  nwr["office"](${bbox});
  nwr["healthcare"](${bbox});
  nwr["tourism"](${bbox});
  nwr["historic"](${bbox});
  nwr["leisure"~"^(sports_centre|stadium|fitness_centre|swimming_pool|dance)$"](${bbox});
);
out body;
>;
out skel qt;
`.trim();
}

async function fetchSemanticOverpassData(south, west, north, east, cacheKey, maxRetries = 4) {
  const cached = await readCache(cacheKey);
  if (cached !== null) {
    return { data: JSON.parse(cached), fromCache: true };
  }

  const query = buildSemanticOverpassQuery(south, west, north, east);
  let lastErr = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const endpoint = OVERPASS_ENDPOINTS[attempt % OVERPASS_ENDPOINTS.length];
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          'User-Agent': 'GTA-Navalcarnero-Builder/3.0',
        },
        body: 'data=' + encodeURIComponent(query),
        signal: AbortSignal.timeout(70000),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} (${endpoint})`);
      }
      const text = await res.text();
      if (!text.trim().startsWith('{')) {
        throw new Error(`Respuesta no JSON de ${endpoint}`);
      }
      const data = JSON.parse(text);
      await writeCache(cacheKey, text);
      return { data, fromCache: false };
    } catch (err) {
      lastErr = err;
      console.warn(`    [Overpass POIs] Intento ${attempt + 1} falló en ${endpoint}: ${err.message}`);
      if (attempt < maxRetries) {
        await sleep(1600 * Math.pow(2, attempt));
      }
    }
  }
  throw lastErr;
}

async function downloadOsmData() {
  // Rejilla 3x3 de teselas de 1600m x 1600m cubriendo [-2400, 2400] en X y Z
  const half = MAP_RADIUS;
  const gridN = 3;
  const step = (half * 2) / gridN;
  const osmTiles = [];

  for (let gx = 0; gx < gridN; gx++) {
    for (let gz = 0; gz < gridN; gz++) {
      const minX = Math.round(-half + gx * step);
      const maxX = Math.round(-half + (gx + 1) * step);
      const minZ = Math.round(-half + gz * step);
      const maxZ = Math.round(-half + (gz + 1) * step);
      osmTiles.push({
        label: `${gx}_${gz}_${minX}_${minZ}_${maxX}_${maxZ}`,
        minX,
        maxX,
        minZ,
        maxZ,
      });
    }
  }

  console.log(`\n[Overpass OSM] Descargando calles, plazas, edificios y POIs en ${osmTiles.length} teselas (3x3)...`);

  const nodes = new Map();
  const ways = new Map();
  const relations = new Map();
  const poiNodes = new Map();
  const addrNodes = new Map();
  const failedTiles = [];

  for (const t of osmTiles) {
    const sw = localToLatLon(t.minX, t.maxZ);
    const ne = localToLatLon(t.maxX, t.minZ);
    const cacheKey = `osm_v3_${t.label}.json`;
    try {
      const { data, fromCache } = await fetchOverpassTile(sw.lat, sw.lon, ne.lat, ne.lon, cacheKey);
      console.log(
        `  [OSM ${t.label}] ${data.elements?.length || 0} elementos (${fromCache ? 'caché' : 'red'})`
      );
      for (const el of data.elements || []) {
        if (el.type === 'node') {
          const loc = latLonToLocal(el.lat, el.lon);
          const pt = { x: round2(loc.x), z: round2(loc.z) };
          nodes.set(el.id, pt);
          if (el.tags) {
            if (
              el.tags.name &&
              (el.tags.amenity ||
                el.tags.shop ||
                el.tags.leisure ||
                el.tags.public_transport ||
                el.tags.historic ||
                el.tags.tourism ||
                el.tags.healthcare ||
                el.tags.office ||
                el.tags.building ||
                el.tags.place)
            ) {
              poiNodes.set(el.id, { id: el.id, x: pt.x, z: pt.z, tags: el.tags });
            }
            if (el.tags['addr:street']) {
              addrNodes.set(el.id, {
                id: el.id,
                x: pt.x,
                z: pt.z,
                street: el.tags['addr:street'],
                housenumber: el.tags['addr:housenumber'] || null,
              });
            }
          }
        } else if (el.type === 'way') {
          if (!ways.has(el.id) || (el.tags && !ways.get(el.id).tags)) {
            ways.set(el.id, el);
          }
        } else if (el.type === 'relation') {
          relations.set(el.id, el);
        }
      }
      if (!fromCache) await sleep(1300);
    } catch (err) {
      console.error(`  [OSM ${t.label}] FALLO: ${err.message}`);
      failedTiles.push({ tile: t.label, error: err.message });
    }
  }

  // 1b. Descargar capa semántica completa de POIs y recintos (amenity, shop, office, healthcare, tourism, historic)
  const semanticPolygons = [];
  try {
    const swAll = localToLatLon(-half, half);
    const neAll = localToLatLon(half, -half);
    const semCacheKey = `osm_semantic_v1_${half}.json`;
    const { data: semData, fromCache: semFromCache } = await fetchSemanticOverpassData(
      swAll.lat,
      swAll.lon,
      neAll.lat,
      neAll.lon,
      semCacheKey
    );
    console.log(
      `  [OSM POIs/Semántica] ${semData.elements?.length || 0} elementos (${semFromCache ? 'caché' : 'red'})`
    );

    const semNodes = new Map();
    const semWays = new Map();
    const semRels = new Map();
    for (const el of semData.elements || []) {
      if (el.type === 'node') {
        const loc = latLonToLocal(el.lat, el.lon);
        const pt = { x: round2(loc.x), z: round2(loc.z) };
        semNodes.set(el.id, pt);
        if (!nodes.has(el.id)) nodes.set(el.id, pt);
        if (el.tags && isRelevantPoiTags(el.tags)) {
          poiNodes.set(el.id, { id: el.id, x: pt.x, z: pt.z, tags: el.tags });
        }
        if (el.tags?.['addr:street'] && !addrNodes.has(el.id)) {
          addrNodes.set(el.id, {
            id: el.id,
            x: pt.x,
            z: pt.z,
            street: el.tags['addr:street'],
            housenumber: el.tags['addr:housenumber'] || null,
          });
        }
      } else if (el.type === 'way') {
        semWays.set(el.id, el);
        if (!ways.has(el.id) || (el.tags && !ways.get(el.id).tags)) {
          ways.set(el.id, el);
        }
      } else if (el.type === 'relation') {
        semRels.set(el.id, el);
      }
    }

    for (const w of semWays.values()) {
      if (!w.tags || !isRelevantPoiTags(w.tags) || !w.nodes || w.nodes.length < 3) continue;
      const pts = w.nodes.map((id) => semNodes.get(id) || nodes.get(id)).filter(Boolean);
      const poly = cleanPolygon(pts);
      if (poly.length >= 3 && Math.abs(signedAreaXZ(poly)) >= 1.0) {
        const stats = computePolyStats(poly);
        semanticPolygons.push({
          id: `sem_w${w.id}`,
          polygon: poly,
          stats,
          tags: w.tags,
        });
        // Si no tiene building, también exponer su centroide como POI candidato
        if (!w.tags.building && (w.tags.name || w.tags.brand)) {
          poiNodes.set(`w${w.id}`, {
            id: `w${w.id}`,
            x: round2(stats.cx),
            z: round2(stats.cz),
            tags: w.tags,
            fromWay: true,
          });
        }
      }
    }

    for (const rel of semRels.values()) {
      if (!rel.tags || !isRelevantPoiTags(rel.tags) || !rel.members) continue;
      const outerWays = [];
      for (const m of rel.members) {
        if (m.type !== 'way' || m.role === 'inner') continue;
        const w = semWays.get(m.ref) || ways.get(m.ref);
        if (w?.nodes) outerWays.push(w.nodes);
      }
      const rings = stitchWaySegments(outerWays)
        .map((nids) => cleanPolygon(nids.map((id) => semNodes.get(id) || nodes.get(id)).filter(Boolean)))
        .filter((p) => p.length >= 3 && Math.abs(signedAreaXZ(p)) >= 1.0);
      for (let i = 0; i < rings.length; i++) {
        const poly = rings[i];
        const stats = computePolyStats(poly);
        semanticPolygons.push({
          id: `sem_r${rel.id}_${i}`,
          polygon: poly,
          stats,
          tags: rel.tags,
        });
        if (!rel.tags.building && (rel.tags.name || rel.tags.brand)) {
          poiNodes.set(`r${rel.id}_${i}`, {
            id: `r${rel.id}_${i}`,
            x: round2(stats.cx),
            z: round2(stats.cz),
            tags: rel.tags,
            fromWay: true,
          });
        }
      }
    }
  } catch (err) {
    console.warn(`  [OSM POIs/Semántica] Aviso: no se pudo descargar capa semántica extra: ${err.message}`);
  }

  const osmBuildings = [];
  const roads = [];
  const areas = [];
  const relationMemberWayIds = new Set();

  // 1. Procesar relaciones (multipolygons de edificios, plazas y parques)
  for (const rel of relations.values()) {
    const tags = rel.tags || {};
    if (!rel.members) continue;

    const outerWays = [];
    const innerWays = [];
    for (const m of rel.members) {
      if (m.type !== 'way') continue;
      const w = ways.get(m.ref);
      if (!w || !w.nodes) continue;
      if (m.role === 'inner') innerWays.push(w.nodes);
      else outerWays.push(w.nodes);
      if (tags.building) relationMemberWayIds.add(m.ref);
    }

    const outerRings = stitchWaySegments(outerWays)
      .map((nids) => cleanPolygon(nids.map((id) => nodes.get(id)).filter(Boolean)))
      .filter((p) => p.length >= 3 && Math.abs(signedAreaXZ(p)) >= 0.5);

    const innerRings = stitchWaySegments(innerWays)
      .map((nids) => cleanPolygon(nids.map((id) => nodes.get(id)).filter(Boolean)))
      .filter((p) => p.length >= 3 && Math.abs(signedAreaXZ(p)) >= 0.25);

    if (outerRings.length === 0) continue;

    if (tags.building) {
      const hInfo = parseOsmBuildingHeight(tags);
      const sem = extractSemanticTags(tags);
      for (let idx = 0; idx < outerRings.length; idx++) {
        const outer = outerRings[idx];
        const holes = innerRings.filter((hr) => pointInPolygon(hr[0].x, hr[0].z, outer));
        osmBuildings.push({
          id: outerRings.length === 1 ? `osm_r${rel.id}` : `osm_r${rel.id}_${idx}`,
          polygon: outer,
          holes,
          stats: computePolyStats(outer),
          height: hInfo ? hInfo.height : null,
          levels: hInfo ? hInfo.levels : null,
          heightSource: hInfo ? 'osm' : null,
          type: tags.building,
          ...sem,
        });
      }
      continue;
    }

    const isSquare =
      tags.place === 'square' || (tags.highway === 'pedestrian' && tags.area === 'yes');
    const isGreen = Boolean(tags.leisure) || Boolean(tags.landuse);
    if (isSquare || isGreen) {
      for (let idx = 0; idx < outerRings.length; idx++) {
        const outer = outerRings[idx];
        const holes = innerRings.filter((hr) => pointInPolygon(hr[0].x, hr[0].z, outer));
        const areaObj = {
          id: outerRings.length === 1 ? `r${rel.id}` : `r${rel.id}_${idx}`,
          polygon: outer,
          kind: isSquare ? 'square' : 'park',
        };
        if (holes.length > 0) areaObj.holes = holes;
        if (tags.name) areaObj.name = tags.name;
        areas.push(areaObj);
      }
    }
  }

  // 2. Procesar ways (edificios, plazas/parques, TODAS las calles)
  for (const el of ways.values()) {
    const tags = el.tags || {};
    if (!el.nodes || el.nodes.length < 2) continue;
    const pts = [];
    for (const nid of el.nodes) {
      const p = nodes.get(nid);
      if (p) pts.push(p);
    }
    if (pts.length < 2) continue;

    if (tags.building && !relationMemberWayIds.has(el.id)) {
      const poly = cleanPolygon(pts);
      if (poly.length >= 3 && Math.abs(signedAreaXZ(poly)) >= 0.5) {
        const hInfo = parseOsmBuildingHeight(tags);
        const sem = extractSemanticTags(tags);
        osmBuildings.push({
          id: `osm_w${el.id}`,
          polygon: poly,
          holes: [],
          stats: computePolyStats(poly),
          height: hInfo ? hInfo.height : null,
          levels: hInfo ? hInfo.levels : null,
          heightSource: hInfo ? 'osm' : null,
          type: tags.building,
          ...sem,
        });
      }
      continue;
    }

    const isSquare =
      tags.place === 'square' || (tags.highway === 'pedestrian' && tags.area === 'yes');
    const isGreen = Boolean(tags.leisure) || Boolean(tags.landuse);
    if ((isSquare || isGreen) && pts.length >= 3) {
      const poly = cleanPolygon(pts);
      if (poly.length >= 3 && Math.abs(signedAreaXZ(poly)) >= 1.5) {
        const areaObj = {
          id: el.id,
          polygon: poly,
          kind: isSquare ? 'square' : 'park',
        };
        if (tags.name) areaObj.name = tags.name;
        areas.push(areaObj);
      }
      if (isSquare && !tags.highway) continue;
    }

    if (tags.highway) {
      const roadObj = {
        id: el.id,
        points: pts,
        highway: tags.highway,
        width: getRoadWidth(tags.highway, tags),
      };
      if (tags.name) roadObj.name = tags.name;
      if (tags.oneway === 'yes') roadObj.oneway = true;
      if (tags.junction === 'roundabout') roadObj.roundabout = true;
      roads.push(roadObj);
    }
  }

  console.log(
    `[Overpass OSM] Procesado: ${osmBuildings.length} edificios OSM (ways+relations), ${roads.length} tramos de calle, ${areas.length} plazas/parques, ${poiNodes.size} POIs, ${semanticPolygons.length} recintos semánticos, ${addrNodes.size} direcciones.`
  );

  return {
    osmBuildings,
    roads,
    areas,
    pois: Array.from(poiNodes.values()),
    semanticPolygons,
    addrNodes: Array.from(addrNodes.values()),
    failedTiles,
  };
}

// ============================================================================
// 3. CLASIFICACIÓN SEMÁNTICA, FUSIÓN CATASTRO + OSM Y ALTURAS
// ============================================================================

function mapCatastroUseToType(currentUse) {
  if (!currentUse) return 'yes';
  const u = currentUse.toLowerCase();
  if (u.includes('industrial')) return 'industrial';
  if (u.includes('retail')) return 'retail';
  if (u.includes('office')) return 'commercial';
  if (u.includes('public')) return 'public';
  if (u.includes('agricult')) return 'warehouse';
  if (u.includes('residential')) return 'residential';
  return 'yes';
}

function mapPoiToBuildingType(tags) {
  if (!tags) return null;
  if (tags.amenity === 'place_of_worship' || tags.religion) return 'church';
  if (tags.historic || tags.tourism === 'museum') return 'historic';
  if (tags.amenity === 'townhall') return 'public';
  if (tags.amenity === 'school' || tags.amenity === 'college' || tags.amenity === 'kindergarten') return 'school';
  if (tags.amenity === 'hospital' || tags.amenity === 'clinic' || tags.amenity === 'doctors' || tags.healthcare) return 'hospital';
  if (tags.amenity === 'police' || tags.amenity === 'fire_station' || tags.amenity === 'library' || tags.amenity === 'community_centre' || tags.amenity === 'post_office' || tags.amenity === 'theatre' || tags.amenity === 'cinema' || tags.public_transport) return 'public';
  if (tags.shop || tags.amenity === 'restaurant' || tags.amenity === 'cafe' || tags.amenity === 'bar' || tags.amenity === 'bank' || tags.amenity === 'pharmacy' || tags.amenity === 'fuel' || tags.office) return 'commercial';
  if (tags.leisure === 'stadium' || tags.leisure === 'sports_centre') return 'sports';
  return null;
}

/**
 * Clasifica cada edificio en una de las 5 categorías visuales limpias:
 *  - 'religious': religiosos / históricos / culturales
 *  - 'public': públicos / institucionales / deportivos / transporte
 *  - 'commercial': comerciales / supermercados / tiendas / hostelería / oficinas
 *  - 'industrial': industriales / naves / almacenes / garajes
 *  - 'residential': residencial / viviendas (por defecto)
 */
function classifyCategory({ type, amenity, shop, leisure, historic, tourism, healthcare, publicTransport, office, religion, name }) {
  const t = String(type || '').toLowerCase();
  const nm = String(name || '').toLowerCase();

  if (
    t === 'church' ||
    t === 'cathedral' ||
    t === 'chapel' ||
    t === 'religious' ||
    t === 'historic' ||
    amenity === 'place_of_worship' ||
    Boolean(religion) ||
    Boolean(historic) ||
    tourism === 'museum' ||
    /iglesia|ermita|parroquia|museo|teatro|centro cultural|plaza de toros/i.test(nm)
  ) {
    return 'religious';
  }

  if (
    t === 'public' ||
    t === 'civic' ||
    t === 'school' ||
    t === 'university' ||
    t === 'kindergarten' ||
    t === 'hospital' ||
    t === 'government' ||
    t === 'stadium' ||
    t === 'sports' ||
    t === 'train_station' ||
    t === 'transportation' ||
    amenity === 'townhall' ||
    amenity === 'school' ||
    amenity === 'college' ||
    amenity === 'kindergarten' ||
    amenity === 'hospital' ||
    amenity === 'clinic' ||
    amenity === 'doctors' ||
    amenity === 'police' ||
    amenity === 'fire_station' ||
    amenity === 'library' ||
    amenity === 'community_centre' ||
    amenity === 'public_building' ||
    amenity === 'post_office' ||
    amenity === 'courthouse' ||
    amenity === 'social_facility' ||
    (Boolean(healthcare) && healthcare !== 'pharmacy') ||
    Boolean(publicTransport) ||
    leisure === 'sports_centre' ||
    leisure === 'stadium' ||
    /ayuntamiento|colegio|ceip|ies |instituto|escuela|guarder|centro de salud|hospital|biblioteca|polic[ií]a|guardia civil|polideportivo|pabell[oó]n|estaci[oó]n|juzgado/i.test(nm)
  ) {
    return 'public';
  }

  if (
    t === 'commercial' ||
    t === 'retail' ||
    t === 'supermarket' ||
    t === 'shop' ||
    t === 'office' ||
    t === 'hotel' ||
    Boolean(shop) ||
    Boolean(office) ||
    healthcare === 'pharmacy' ||
    amenity === 'restaurant' ||
    amenity === 'cafe' ||
    amenity === 'bar' ||
    amenity === 'pub' ||
    amenity === 'fast_food' ||
    amenity === 'bank' ||
    amenity === 'pharmacy' ||
    amenity === 'fuel' ||
    amenity === 'marketplace' ||
    amenity === 'veterinary' ||
    amenity === 'dentist' ||
    tourism === 'hotel' ||
    tourism === 'hostel' ||
    tourism === 'guest_house' ||
    /mercadona|lidl|aldi|carrefour|dia |ahorramas|supermercado|farmacia|restaurante|hotel|centro comercial|banco|caixa|santander|bbva/i.test(nm)
  ) {
    return 'commercial';
  }

  if (
    t === 'industrial' ||
    t === 'warehouse' ||
    t === 'factory' ||
    t === 'manufacture' ||
    t === 'storage_tank' ||
    t === 'service' ||
    t === 'garage' ||
    t === 'garages' ||
    t === 'shed' ||
    t === 'barn' ||
    t === 'farm_auxiliary'
  ) {
    return 'industrial';
  }

  return 'residential';
}

function resolveUseLabel(sem, category) {
  if (sem.amenity === 'place_of_worship' || sem.type === 'church') return 'Iglesia / Culto';
  if (sem.historic) return 'Edificio histórico';
  if (sem.tourism === 'museum') return 'Museo';
  if (sem.amenity === 'townhall') return 'Ayuntamiento';
  if (sem.amenity === 'school' || sem.type === 'school') return 'Colegio / Instituto';
  if (sem.amenity === 'college' || sem.amenity === 'university') return 'Centro educativo';
  if (sem.amenity === 'kindergarten') return 'Escuela infantil';
  if (sem.amenity === 'pharmacy' || sem.healthcare === 'pharmacy') return 'Farmacia';
  if (sem.amenity === 'dentist' || sem.healthcare === 'dentist') return 'Clínica dental';
  if (sem.amenity === 'veterinary') return 'Veterinario';
  if (sem.amenity === 'hospital' || sem.amenity === 'clinic' || sem.amenity === 'doctors' || sem.healthcare) return 'Centro de salud';
  if (sem.amenity === 'police') return 'Policía';
  if (sem.amenity === 'fire_station') return 'Bomberos';
  if (sem.amenity === 'library') return 'Biblioteca';
  if (sem.amenity === 'courthouse') return 'Juzgado';
  if (sem.amenity === 'post_office') return 'Correos';
  if (sem.amenity === 'community_centre' || sem.amenity === 'arts_centre') return 'Centro cultural';
  if (sem.amenity === 'social_facility') return 'Centro social';
  if (sem.amenity === 'theatre' || sem.amenity === 'cinema') return 'Teatro / Cine';
  if (sem.amenity === 'restaurant') return 'Restaurante';
  if (sem.amenity === 'bar' || sem.amenity === 'pub') return 'Bar';
  if (sem.amenity === 'cafe') return 'Cafetería';
  if (sem.amenity === 'fast_food') return 'Comida rápida';
  if (sem.amenity === 'bank') return 'Banco';
  if (sem.amenity === 'fuel') return 'Gasolinera';
  if (sem.amenity === 'marketplace') return 'Mercado';
  if (sem.shop === 'supermarket') return 'Supermercado';
  if (sem.shop === 'convenience' || sem.shop === 'greengrocer') return 'Alimentación';
  if (sem.shop === 'bakery') return 'Panadería';
  if (sem.shop === 'butcher') return 'Carnicería';
  if (sem.shop === 'clothes' || sem.shop === 'shoes') return 'Moda / Calzado';
  if (sem.shop === 'hairdresser' || sem.shop === 'beauty') return 'Peluquería / Estética';
  if (sem.shop === 'hardware' || sem.shop === 'doityourself') return 'Ferretería';
  if (sem.shop === 'books' || sem.shop === 'stationery') return 'Librería / Papelería';
  if (sem.shop === 'optician') return 'Óptica';
  if (sem.shop === 'florist') return 'Floristería';
  if (sem.shop === 'car' || sem.shop === 'car_repair') return 'Motor / Taller';
  if (sem.shop) return 'Comercio';
  if (sem.office) return 'Oficina';
  if (sem.tourism === 'hotel' || sem.tourism === 'hostel' || sem.tourism === 'guest_house') return 'Hotel / Alojamiento';
  if (sem.leisure === 'sports_centre' || sem.leisure === 'stadium' || sem.leisure === 'fitness_centre') return 'Instalación deportiva';
  if (sem.publicTransport) return 'Transporte público';

  switch (category) {
    case 'public':
      return 'Institución pública';
    case 'commercial':
      return 'Comercio';
    case 'industrial':
      return 'Industrial / Nave';
    case 'religious':
      return 'Histórico / Cultural';
    default:
      return 'Residencial';
  }
}

function computeHeightFromLevels(levels, bType, officialHeight) {
  if (Number.isFinite(officialHeight) && officialHeight >= 2.6 && officialHeight <= 60) {
    return {
      height: Number(officialHeight.toFixed(2)),
      levels: levels || Math.max(1, Math.round(officialHeight / 3.2)),
    };
  }
  const clampedLevels = Math.max(1, Math.min(18, Math.round(levels)));
  if (bType === 'industrial' || bType === 'warehouse') {
    const h = clampedLevels === 1 ? 5.6 : clampedLevels * 3.8;
    return { height: Number(Math.min(28, h).toFixed(2)), levels: clampedLevels };
  }
  const h = Math.max(3.4, Math.min(58, clampedLevels * 3.2));
  return { height: Number(h.toFixed(2)), levels: clampedLevels };
}

function fallbackHeight(seedNum, bType, area, distToPlaza) {
  const hash = Math.abs(Math.sin(seedNum * 12.9898) * 43758.5453) % 1;
  if (bType === 'church' || bType === 'cathedral') {
    return { levels: 5, height: 16.5 };
  }
  if (bType === 'industrial' || bType === 'warehouse' || bType === 'retail' || bType === 'garage' || bType === 'shed') {
    return { levels: 1, height: Number((4.5 + hash * 1.8).toFixed(2)) };
  }
  if (distToPlaza < 350) {
    const levels = hash > 0.45 ? 3 : 2;
    return { levels, height: Number((levels * 3.2).toFixed(2)) };
  }
  if (area > 380) {
    const levels = 3 + Math.floor(hash * 3);
    return { levels, height: Number((levels * 3.2).toFixed(2)) };
  }
  const levels = hash > 0.55 ? 3 : 2;
  return { levels, height: Number((levels * 3.2).toFixed(2)) };
}

function hashStringToInt(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function detectLandmarks(buildings, areas, pois) {
  const landmarks = [];

  // 1. Plaza de Segovia
  const plazaArea = areas.find((a) => a.name && /plaza de segovia/i.test(a.name));
  const plazaCenter = plazaArea
    ? (() => {
        const s = computePolyStats(plazaArea.polygon);
        return { x: round2(s.cx), z: round2(s.cz) };
      })()
    : { x: -65.9, z: 9.4 };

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

  // 2. Iglesia de Nuestra Señora de la Asunción
  let church = null;
  let bestChurchDist = Infinity;
  for (const b of buildings) {
    if (b.type === 'church' || (b.name && /asunci[oó]n/i.test(b.name))) {
      const s = computePolyStats(b.polygon);
      const d = Math.hypot(s.cx - plazaCenter.x, s.cz - plazaCenter.z);
      if (d < bestChurchDist && d < 250) {
        bestChurchDist = d;
        church = { b, s };
      }
    }
  }
  if (church) {
    landmarks.push({
      id: 'iglesia-asuncion',
      name: 'Iglesia de Ntra. Sra. de la Asunción',
      subtitle: 'Torre campanario y nave del s. XVI',
      x: round2(church.s.cx),
      z: round2(church.s.cz),
      radius: 45,
      buildingId: church.b.id,
    });
  } else {
    landmarks.push({
      id: 'iglesia-asuncion',
      name: 'Iglesia de Ntra. Sra. de la Asunción',
      subtitle: 'Torre campanario y nave del s. XVI',
      x: -86.2,
      z: -81.7,
      radius: 45,
      buildingId: null,
    });
  }

  // 3. Ayuntamiento de Navalcarnero
  const ayto = buildings.find((b) => b.name && /ayuntamiento/i.test(b.name));
  if (ayto) {
    const s = computePolyStats(ayto.polygon);
    landmarks.push({
      id: 'ayuntamiento',
      name: 'Ayuntamiento de Navalcarnero',
      subtitle: 'Casa Consistorial',
      x: round2(s.cx),
      z: round2(s.cz),
      radius: 46,
      buildingId: ayto.id,
    });
  } else {
    landmarks.push({
      id: 'ayuntamiento',
      name: 'Ayuntamiento de Navalcarnero',
      subtitle: 'Casa Consistorial',
      x: -138.3,
      z: -352.9,
      radius: 46,
      buildingId: null,
    });
  }

  // 4. Plaza de Toros Félix Colomo
  const bullring = buildings.find(
    (b) =>
      b.type === 'stadium' ||
      (b.name && /f[eé]lix colomo|plaza de tor/i.test(b.name))
  );
  if (bullring) {
    const s = computePolyStats(bullring.polygon);
    landmarks.push({
      id: 'plaza-toros',
      name: 'Plaza de Toros Félix Colomo',
      subtitle: 'Coso taurino de Navalcarnero',
      x: round2(s.cx),
      z: round2(s.cz),
      radius: 68,
      buildingId: bullring.id,
    });
  } else {
    landmarks.push({
      id: 'plaza-toros',
      name: 'Plaza de Toros Félix Colomo',
      subtitle: 'Coso taurino de Navalcarnero',
      x: 590.5,
      z: -222.4,
      radius: 68,
      buildingId: null,
    });
  }

  // 5. Otros hitos relevantes detectados en OSM
  const extraPatterns = [
    { id: 'museo-vino', re: /museo del vino/i, subtitle: 'Museo del Vino de Navalcarnero' },
    { id: 'teatro-centro', re: /teatro.*centro|centro.*cultur/i, subtitle: 'Teatro y Centro Cultural' },
    { id: 'ermita-san-roque', re: /ermita.*san roque/i, subtitle: 'Ermita histórica' },
    { id: 'ermita-vera-cruz', re: /ermita.*vera cruz/i, subtitle: 'Ermita histórica' },
  ];

  for (const pat of extraPatterns) {
    const bMatch = buildings.find((b) => b.name && pat.re.test(b.name));
    if (bMatch) {
      const s = computePolyStats(bMatch.polygon);
      landmarks.push({
        id: pat.id,
        name: bMatch.name,
        subtitle: pat.subtitle,
        x: round2(s.cx),
        z: round2(s.cz),
        radius: 35,
        buildingId: bMatch.id,
      });
      continue;
    }
    const poiMatch = pois.find((p) => p.tags?.name && pat.re.test(p.tags.name));
    if (poiMatch) {
      landmarks.push({
        id: pat.id,
        name: poiMatch.tags.name,
        subtitle: pat.subtitle,
        x: round2(poiMatch.x),
        z: round2(poiMatch.z),
        radius: 35,
        buildingId: null,
      });
    }
  }

  return { landmarks, plazaCenter };
}

async function main() {
  const tStart = performance.now();
  await fs.mkdir(CACHE_DIR, { recursive: true });

  console.log('======================================================');
  console.log('  CONSTRUCTOR DE MAPA EXHAUSTIVO: NAVALCARNERO');
  console.log(`  Centro: ${MAP_CENTER.lat}, ${MAP_CENTER.lon} | Radio: ${MAP_RADIUS}m (${((MAP_RADIUS * 2) / 1000).toFixed(2)}km x ${((MAP_RADIUS * 2) / 1000).toFixed(2)}km)`);
  console.log('======================================================');

  // 1. Descargar Catastro WFS (Building + BuildingPart)
  const catBuildingsRes = await downloadCatastroLayer('bu:Building', 'building');
  const catPartsRes = await downloadCatastroLayer('bu:BuildingPart', 'part');

  // 2. Descargar Overpass OSM (calles completas, plazas, edificios, POIs, direcciones)
  const osmRes = await downloadOsmData();

  // Mapear metadatos de bu:Building por refcat
  const buildingMetaByRefcat = new Map();
  for (const b of catBuildingsRes.features) {
    buildingMetaByRefcat.set(b.refcat, b);
  }

  // Detectar plazaCenter preliminar
  const plazaArea = osmRes.areas.find((a) => a.name && /plaza de segovia/i.test(a.name));
  const plazaCenter = plazaArea
    ? (() => {
        const s = computePolyStats(plazaArea.polygon);
        return { x: s.cx, z: s.cz };
      })()
    : { x: -65.9, z: 9.4 };

  // Índices espaciales para fusión semántica y asignación de calles
  const osmBuildingIndex = buildSpatialIndex(osmRes.osmBuildings, 45);
  const matchedOsmIds = new Set();

  const relevantPois = osmRes.pois.filter(
    (p) =>
      Math.abs(p.x) <= MAP_RADIUS + 100 &&
      Math.abs(p.z) <= MAP_RADIUS + 100 &&
      isRelevantPoiTags(p.tags)
  );

  const poiIndex = buildSpatialIndex(
    relevantPois.map((p) => ({
      ...p,
      stats: { minX: p.x - 1, maxX: p.x + 1, minZ: p.z - 1, maxZ: p.z + 1 },
    })),
    40
  );

  const semanticPolyIndex = buildSpatialIndex(osmRes.semanticPolygons || [], 60);

  const addrIndex = buildSpatialIndex(
    osmRes.addrNodes.map((a) => ({
      ...a,
      stats: { minX: a.x - 1, maxX: a.x + 1, minZ: a.z - 1, maxZ: a.z + 1 },
    })),
    40
  );

  const namedRoadIndex = buildNamedRoadSegmentIndex(osmRes.roads, 80);

  function buildBuildingEntry({
    id,
    poly,
    holes,
    stats,
    height,
    levels,
    heightSource,
    source,
    baseType,
    matchedOsm,
    poiTags,
    addrMatch,
  }) {
    const poiType = mapPoiToBuildingType(poiTags);
    const bType =
      (matchedOsm?.type && matchedOsm.type !== 'yes' ? matchedOsm.type : null) ||
      poiType ||
      baseType ||
      'yes';

    const sem = {
      type: bType,
      name: normalizePlaceName(matchedOsm?.name || poiTags?.name || poiTags?.brand || null),
      amenity: matchedOsm?.amenity || poiTags?.amenity || null,
      shop: matchedOsm?.shop || poiTags?.shop || null,
      leisure: matchedOsm?.leisure || poiTags?.leisure || null,
      historic: matchedOsm?.historic || poiTags?.historic || null,
      tourism: matchedOsm?.tourism || poiTags?.tourism || null,
      healthcare: matchedOsm?.healthcare || poiTags?.healthcare || null,
      publicTransport: matchedOsm?.publicTransport || poiTags?.public_transport || null,
      office: matchedOsm?.office || poiTags?.office || null,
      religion: matchedOsm?.religion || poiTags?.religion || null,
    };

    const category = classifyCategory(sem);
    const useLabel = resolveUseLabel(sem, category);

    // Asignar dirección/calle real: primero addr:street de OSM, si no el tramo highway con nombre más próximo
    let street = matchedOsm?.street || poiTags?.['addr:street'] || addrMatch?.street || null;
    let housenumber =
      matchedOsm?.housenumber || poiTags?.['addr:housenumber'] || addrMatch?.housenumber || null;

    if (!street) {
      street = namedRoadIndex.findNearest(stats.cx, stats.cz, 260);
    }

    const entry = {
      id,
      polygon: poly,
      height,
      levels,
      heightSource,
      source,
      category,
    };
    if (bType && bType !== 'yes') entry.type = bType;
    if (useLabel && useLabel !== 'Residencial') entry.use = useLabel;
    if (holes.length > 0) entry.holes = holes;
    if (sem.name) entry.name = sem.name;
    if (street) entry.street = housenumber ? `${street}, ${housenumber}` : street;

    return entry;
  }

  const usedPoiIds = new Set();

  function distToBbox(px, pz, s) {
    const dx = px < s.minX ? s.minX - px : px > s.maxX ? px - s.maxX : 0;
    const dz = pz < s.minZ ? s.minZ - pz : pz > s.maxZ ? pz - s.maxZ : 0;
    return Math.hypot(dx, dz);
  }

  function findPoiAndAddrMatches(poly, stats, matchedOsm = null) {
    let poiTags = null;
    const poiCands = poiIndex.query(stats.minX, stats.maxX, stats.minZ, stats.maxZ, 6);
    // 1. Priorizar POI estrictamente contenido dentro de la huella del edificio
    for (const poi of poiCands) {
      if (poi.fromWay) continue;
      if (pointInPolygon(poi.x, poi.z, poly)) {
        poiTags = poi.tags;
        usedPoiIds.add(poi.id);
        break;
      }
    }
    // 2. Comprobar recintos semánticos OSM (p. ej. parcela de colegio, centro de salud, policía, supermercado)
    if (!poiTags) {
      const semCands = semanticPolyIndex.query(stats.minX, stats.maxX, stats.minZ, stats.maxZ, 2);
      let bestArea = Infinity;
      for (const sp of semCands) {
        if (!bboxesOverlap(stats, sp.stats, 0)) continue;
        if (pointInPolygon(stats.cx, stats.cz, sp.polygon)) {
          // Preferir el recinto más específico (menor área)
          if (sp.stats.area < bestArea) {
            bestArea = sp.stats.area;
            poiTags = sp.tags;
          }
        }
      }
    }
    // 3. Si no hay POI dentro ni nombre OSM, comprobar POI pegado a la fachada/puerta (<= 5m)
    if (!poiTags && !matchedOsm?.name) {
      let bestPoi = null;
      let bestD = 5.0;
      for (const poi of poiCands) {
        if (poi.fromWay || usedPoiIds.has(poi.id)) continue;
        if (poi.tags?.place || poi.tags?.highway === 'bus_stop') continue;
        const d = distToBbox(poi.x, poi.z, stats);
        if (d < bestD) {
          bestD = d;
          bestPoi = poi;
        }
      }
      if (bestPoi) {
        poiTags = bestPoi.tags;
        usedPoiIds.add(bestPoi.id);
      }
    }

    let addrMatch = null;
    if (!matchedOsm?.street && !poiTags?.['addr:street']) {
      const addrCands = addrIndex.query(stats.minX, stats.maxX, stats.minZ, stats.maxZ, 3);
      for (const an of addrCands) {
        if (pointInPolygon(an.x, an.z, poly)) {
          addrMatch = an;
          break;
        }
      }
    }

    return { poiTags, addrMatch };
  }

  function findOsmAndPoiMatches(poly, stats) {
    const osmCands = osmBuildingIndex.query(stats.minX, stats.maxX, stats.minZ, stats.maxZ, 2);
    let matchedOsm = null;
    for (const ob of osmCands) {
      if (!bboxesOverlap(stats, ob.stats, 0)) continue;
      if (
        pointInPolygon(stats.cx, stats.cz, ob.polygon) ||
        pointInPolygon(ob.stats.cx, ob.stats.cz, poly)
      ) {
        matchedOsm = ob;
        matchedOsmIds.add(ob.id);
        if (ob.name) break;
      }
    }

    const { poiTags, addrMatch } = findPoiAndAddrMatches(poly, stats, matchedOsm);
    return { matchedOsm, poiTags, addrMatch };
  }

  // 3. Convertir Catastro BuildingPart (con floorsAbove >= 1) en edificios 3D
  const finalBuildings = [];
  const refcatsWithParts = new Set();
  let catastroPartCount = 0;
  let catastroFallbackBuildingCount = 0;
  let osmOnlyBuildingCount = 0;
  let skippedUndergroundParts = 0;

  for (const part of catPartsRes.features) {
    if (part.floorsAbove !== null && part.floorsAbove <= 0) {
      skippedUndergroundParts++;
      continue;
    }

    const parentMeta = buildingMetaByRefcat.get(part.refcat);
    const baseType = mapCatastroUseToType(parentMeta?.currentUse || part.currentUse);
    refcatsWithParts.add(part.refcat);

    for (let pIdx = 0; pIdx < part.polygons.length; pIdx++) {
      const { outer, holes } = part.polygons[pIdx];
      const poly = roundPoly(outer);
      if (poly.length < 3) continue;
      const stats = computePolyStats(poly);
      if (stats.area < 0.5) continue;

      if (Math.abs(stats.cx) > MAP_RADIUS + 100 || Math.abs(stats.cz) > MAP_RADIUS + 100) continue;

      const cleanHoles = holes
        .map((h) => roundPoly(h))
        .filter((h) => h.length >= 3 && Math.abs(signedAreaXZ(h)) >= 0.4);

      const { matchedOsm, poiTags, addrMatch } = findOsmAndPoiMatches(poly, stats);
      const bType =
        (matchedOsm?.type && matchedOsm.type !== 'yes' ? matchedOsm.type : null) ||
        mapPoiToBuildingType(poiTags) ||
        baseType;

      let height, levels, heightSource;
      if (part.floorsAbove && part.floorsAbove >= 1) {
        const h = computeHeightFromLevels(part.floorsAbove, bType, part.officialHeight);
        height = h.height;
        levels = h.levels;
        heightSource = 'catastro';
      } else if (matchedOsm?.heightSource === 'osm' && matchedOsm.height) {
        height = matchedOsm.height;
        levels = matchedOsm.levels || Math.max(1, Math.round(height / 3.2));
        heightSource = 'osm';
      } else {
        const dist = Math.hypot(stats.cx - plazaCenter.x, stats.cz - plazaCenter.z);
        const fb = fallbackHeight(hashStringToInt(part.localId), bType, stats.area, dist);
        height = fb.height;
        levels = fb.levels;
        heightSource = 'default';
      }

      const id =
        part.polygons.length === 1
          ? `cat_${part.localId}`
          : `cat_${part.localId}_p${pIdx}`;

      finalBuildings.push(
        buildBuildingEntry({
          id,
          poly,
          holes: cleanHoles,
          stats,
          height,
          levels,
          heightSource,
          source: 'catastro_part',
          baseType,
          matchedOsm,
          poiTags,
          addrMatch,
        })
      );
      catastroPartCount++;
    }
  }

  // 4. Añadir bu:Building que NO tuvieron ninguna BuildingPart sobre rasante
  for (const b of catBuildingsRes.features) {
    if (refcatsWithParts.has(b.refcat)) continue;
    if (b.condition && /ruin|declined/i.test(b.condition)) continue;

    const baseType = mapCatastroUseToType(b.currentUse);
    for (let pIdx = 0; pIdx < b.polygons.length; pIdx++) {
      const { outer, holes } = b.polygons[pIdx];
      const poly = roundPoly(outer);
      if (poly.length < 3) continue;
      const stats = computePolyStats(poly);
      if (stats.area < 0.5) continue;
      if (Math.abs(stats.cx) > MAP_RADIUS + 100 || Math.abs(stats.cz) > MAP_RADIUS + 100) continue;

      const cleanHoles = holes
        .map((h) => roundPoly(h))
        .filter((h) => h.length >= 3 && Math.abs(signedAreaXZ(h)) >= 0.4);

      const { matchedOsm, poiTags, addrMatch } = findOsmAndPoiMatches(poly, stats);
      const bType =
        (matchedOsm?.type && matchedOsm.type !== 'yes' ? matchedOsm.type : null) ||
        mapPoiToBuildingType(poiTags) ||
        baseType;

      const dist = Math.hypot(stats.cx - plazaCenter.x, stats.cz - plazaCenter.z);
      let height, levels, heightSource;
      if (b.floorsAbove && b.floorsAbove >= 1) {
        const h = computeHeightFromLevels(b.floorsAbove, bType, b.officialHeight);
        height = h.height;
        levels = h.levels;
        heightSource = 'catastro';
      } else if (matchedOsm?.heightSource === 'osm' && matchedOsm.height) {
        height = matchedOsm.height;
        levels = matchedOsm.levels || Math.max(1, Math.round(height / 3.2));
        heightSource = 'osm';
      } else {
        const fb = fallbackHeight(hashStringToInt(b.localId), bType, stats.area, dist);
        height = fb.height;
        levels = fb.levels;
        heightSource = 'default';
      }

      const id = b.polygons.length === 1 ? `catb_${b.localId}` : `catb_${b.localId}_p${pIdx}`;
      finalBuildings.push(
        buildBuildingEntry({
          id,
          poly,
          holes: cleanHoles,
          stats,
          height,
          levels,
          heightSource,
          source: 'catastro_building',
          baseType,
          matchedOsm,
          poiTags,
          addrMatch,
        })
      );
      catastroFallbackBuildingCount++;
    }
  }

  // 5. Añadir edificios de OSM que NO solaparon con ningún edificio de Catastro
  const catastroIndex = buildSpatialIndex(
    finalBuildings.map((fb) => ({ ...fb, stats: computePolyStats(fb.polygon) })),
    45
  );

  for (const ob of osmRes.osmBuildings) {
    if (matchedOsmIds.has(ob.id)) continue;
    if (Math.abs(ob.stats.cx) > MAP_RADIUS + 100 || Math.abs(ob.stats.cz) > MAP_RADIUS + 100) continue;

    const near = catastroIndex.query(ob.stats.minX, ob.stats.maxX, ob.stats.minZ, ob.stats.maxZ, 0);
    let overlaps = false;
    for (const cb of near) {
      if (
        pointInPolygon(ob.stats.cx, ob.stats.cz, cb.polygon) ||
        pointInPolygon(cb.stats.cx, cb.stats.cz, ob.polygon)
      ) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;

    const poly = roundPoly(ob.polygon);
    if (poly.length < 3) continue;
    const stats = computePolyStats(poly);
    if (stats.area < 0.5) continue;

    const cleanHoles = (ob.holes || [])
      .map((h) => roundPoly(h))
      .filter((h) => h.length >= 3 && Math.abs(signedAreaXZ(h)) >= 0.4);

    const dist = Math.hypot(stats.cx - plazaCenter.x, stats.cz - plazaCenter.z);
    let height = ob.height;
    let levels = ob.levels;
    let heightSource = ob.heightSource || 'default';
    if (!height) {
      const fb = fallbackHeight(hashStringToInt(ob.id), ob.type, stats.area, dist);
      height = fb.height;
      levels = fb.levels;
      heightSource = 'default';
    }

    const { poiTags, addrMatch } = findPoiAndAddrMatches(poly, stats, ob);

    finalBuildings.push(
      buildBuildingEntry({
        id: ob.id,
        poly,
        holes: cleanHoles,
        stats,
        height,
        levels,
        heightSource,
        source: 'osm',
        baseType: ob.type || 'yes',
        matchedOsm: ob,
        poiTags,
        addrMatch,
      })
    );
    osmOnlyBuildingCount++;
  }

  // 6. Construir array estructurado de POIs (comercios, escuelas, centros de salud, farmacias, bibliotecas, policía, bares/restaurantes...)
  const exportedPois = [];
  const seenPoiKeys = new Set();
  for (const poi of relevantPois) {
    const tags = poi.tags || {};
    const sem = {
      type: mapPoiToBuildingType(tags) || 'yes',
      name: normalizePlaceName(tags.name || tags.brand || null),
      amenity: tags.amenity || null,
      shop: tags.shop || null,
      leisure: tags.leisure || null,
      historic: tags.historic || null,
      tourism: tags.tourism || null,
      healthcare: tags.healthcare || null,
      publicTransport: tags.public_transport || null,
      office: tags.office || null,
      religion: tags.religion || null,
    };

    const category = classifyCategory(sem);
    const useLabel = resolveUseLabel(sem, category);
    // Para POIs sin nombre, solo conservar si tienen un uso concreto relevante (p.ej. Farmacia, Supermercado, Colegio, Policía, Biblioteca)
    const finalName =
      sem.name ||
      ([
        'Farmacia',
        'Supermercado',
        'Colegio / Instituto',
        'Escuela infantil',
        'Centro de salud',
        'Biblioteca',
        'Policía',
        'Ayuntamiento',
        'Correos',
        'Gasolinera',
      ].includes(useLabel)
        ? useLabel
        : null);

    if (!finalName) continue;

    // Deduplicar POIs muy cercanos con el mismo nombre (p. ej. nodo + way del mismo sitio)
    const dedupKey = `${finalName.toLowerCase()}_${Math.round(poi.x / 25)}_${Math.round(poi.z / 25)}`;
    if (seenPoiKeys.has(dedupKey)) continue;
    seenPoiKeys.add(dedupKey);

    let street = tags['addr:street'] || null;
    const housenumber = tags['addr:housenumber'] || null;
    if (!street) {
      street = namedRoadIndex.findNearest(poi.x, poi.z, 220);
    }

    const poiEntry = {
      id: `poi_${poi.id}`,
      name: finalName,
      category,
      use: useLabel,
      x: round2(poi.x),
      z: round2(poi.z),
    };
    if (street) poiEntry.street = housenumber ? `${street}, ${housenumber}` : street;
    exportedPois.push(poiEntry);
  }

  // 7. Detectar monumentos emblemáticos
  const { landmarks } = detectLandmarks(finalBuildings, osmRes.areas, osmRes.pois);

  const heightStats = { catastro: 0, osm: 0, default: 0 };
  const categoryStats = {};
  const poiCategoryStats = {};
  let namedBuildings = 0;
  let streetAssignedBuildings = 0;

  for (const b of finalBuildings) {
    heightStats[b.heightSource] = (heightStats[b.heightSource] || 0) + 1;
    categoryStats[b.category] = (categoryStats[b.category] || 0) + 1;
    if (b.name) namedBuildings++;
    if (b.street) streetAssignedBuildings++;
  }
  for (const p of exportedPois) {
    poiCategoryStats[p.category] = (poiCategoryStats[p.category] || 0) + 1;
  }

  const output = {
    meta: {
      city: 'Navalcarnero',
      center: { lat: MAP_CENTER.lat, lon: MAP_CENTER.lon },
      radius: MAP_RADIUS,
      generatedAt: new Date().toISOString(),
      sources: {
        catastroRawBuildings: catBuildingsRes.features.length,
        catastroRawParts: catPartsRes.features.length,
        osmRawBuildings: osmRes.osmBuildings.length,
        catastroParts: catastroPartCount,
        catastroBuildingsFallback: catastroFallbackBuildingCount,
        osmOnly: osmOnlyBuildingCount,
        skippedUndergroundParts,
        catastroFailedTiles: catBuildingsRes.failedTiles.length + catPartsRes.failedTiles.length,
        osmFailedTiles: osmRes.failedTiles.length,
      },
      heightStats,
      categoryStats,
      semanticStats: {
        namedBuildings,
        streetAssignedBuildings,
        totalPois: exportedPois.length,
        poiCategoryStats,
      },
    },
    landmarks,
    pois: exportedPois,
    buildings: finalBuildings,
    roads: osmRes.roads,
    areas: osmRes.areas,
  };

  await fs.mkdir(path.dirname(OUT_FILE), { recursive: true });
  await fs.writeFile(OUT_FILE, JSON.stringify(output), 'utf-8');
  const stat = await fs.stat(OUT_FILE);
  const mb = (stat.size / (1024 * 1024)).toFixed(2);
  const elapsedSec = ((performance.now() - tStart) / 1000).toFixed(1);

  console.log('\n======================================================');
  console.log('  INGESTA COMPLETADA');
  console.log('======================================================');
  console.log(`  Tiempo total:              ${elapsedSec} s`);
  console.log(`  Archivo generado:          public/navalcarnero.json (${mb} MB)`);
  console.log(`  Catastro bruto:            ${catBuildingsRes.features.length} Building, ${catPartsRes.features.length} BuildingPart`);
  console.log(`  OSM bruto:                 ${osmRes.osmBuildings.length} edificios`);
  console.log(`  Total edificios fusionados:${finalBuildings.length}`);
  console.log(`    - Catastro BuildingPart: ${catastroPartCount}`);
  console.log(`    - Catastro Building fb:  ${catastroFallbackBuildingCount}`);
  console.log(`    - Solo OSM:              ${osmOnlyBuildingCount}`);
  console.log(`    - Bajo rasante omitidas: ${skippedUndergroundParts}`);
  console.log(`  Alturas:                   ${JSON.stringify(heightStats)}`);
  console.log(`  Categorías:                ${JSON.stringify(categoryStats)}`);
  console.log(`  POIs exportados:           ${exportedPois.length} (${JSON.stringify(poiCategoryStats)})`);
  console.log(`  Con nombre propio:         ${namedBuildings} (${((namedBuildings / Math.max(1, finalBuildings.length)) * 100).toFixed(1)}%)`);
  console.log(`  Con calle asignada:        ${streetAssignedBuildings} (${((streetAssignedBuildings / Math.max(1, finalBuildings.length)) * 100).toFixed(1)}%)`);
  console.log(`  Tramos de calle:           ${osmRes.roads.length}`);
  console.log(`  Plazas / Parques:          ${osmRes.areas.length}`);
  console.log(`  Monumentos registrados:    ${landmarks.map((l) => l.name).join(', ')}`);
  console.log(`  Teselas fallidas WFS/OSM:  WFS=${catBuildingsRes.failedTiles.length + catPartsRes.failedTiles.length}, OSM=${osmRes.failedTiles.length}`);
}

main().catch((err) => {
  console.error('Error construyendo datos de Navalcarnero:', err);
  process.exit(1);
});
