/**
 * Script de ingesta exhaustiva (coste 0 €) para Navalcarnero (Madrid):
 *  1. Descarga por teselas desde INSPIRE WFS del Catastro español:
 *     - `bu:Building` (uso catastral, referencias, huellas fallback y MultiPolygon)
 *     - `bu:BuildingPart` (geometrías 2.5D exactas con patios/huecos `gml:interior` y `numberOfFloorsAboveGround`)
 *  2. Descarga por teselas desde Overpass API (OpenStreetMap):
 *     - `way` y `relation` para calles (`highway`), plazas/parques (`leisure`, `landuse`, `place=square`)
 *     - `way` y `relation` de `building` + nodos POI (`name`, `amenity`, `historic`, `tourism`, `building`)
 *  3. Caché en disco en `.cache/map-tiles/` con reintentos exponenciales, subdivisión automática
 *     si una tesela excede límites y pausas entre peticiones.
 *  4. Fusión espacial: conserva todas las huellas válidas del Catastro, enriquece nombres/tipos/alturas
 *     desde OSM por solape/proximidad, y añade edificios de OSM no presentes en Catastro.
 *  5. Detecta los monumentos emblemáticos de Navalcarnero y guarda `public/navalcarnero.json`.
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

// Radio ampliado para cubrir todo el núcleo urbano de Navalcarnero, ensanches y zonas colindantes
const MAP_RADIUS = 1600; // 3.2 km x 3.2 km centrado en 40.2877, -4.0135
const CATASTRO_TILE_SIZE = 320; // 10 x 10 = 100 teselas de 320m x 320m
const CATASTRO_CONCURRENCY = 3;
const CATASTRO_PAUSE_MS = 180;

const CATASTRO_WFS_URL =
  'http://ovc.catastro.meh.es/INSPIRE/wfsBU.aspx?service=wfs&version=2&request=GetFeature&SRSname=EPSG::4326';

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round1 = (n) => Math.round(n * 10) / 10;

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
  const rounded = poly.map((p) => ({ x: round1(p.x), z: round1(p.z) }));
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
    pts.push({ x: round1(p.x), z: round1(p.z) });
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
    if (outer.length < 3 || Math.abs(signedAreaXZ(outer)) < 1.0) continue;

    const holes = [];
    const intRegex = /<gml:interior>[\s\S]*?<gml:posList[^>]*>([\s\S]*?)<\/gml:posList>[\s\S]*?<\/gml:interior>/g;
    let im;
    while ((im = intRegex.exec(patch)) !== null) {
      const hole = parsePosListToLocal(im[1]);
      if (hole.length >= 3 && Math.abs(signedAreaXZ(hole)) >= 0.8) {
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

async function fetchCatastroTileXml(typeName, minX, maxX, minZ, maxZ, cacheKey, maxRetries = 4) {
  const cached = await readCache(cacheKey);
  if (cached !== null) {
    return { xml: cached, fromCache: true };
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
        headers: { 'User-Agent': 'GTA-Navalcarnero-Builder/2.0 (Educational)' },
        signal: AbortSignal.timeout(30000),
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
        const backoff = 700 * Math.pow(2, attempt) + Math.random() * 300;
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
      tiles.push({ gx, gz, minX, maxX, minZ, maxZ, depth: 0, label: `${gx}_${gz}` });
    }
  }

  console.log(`\n[Catastro WFS] Descargando ${typeName} en ${tiles.length} teselas (${CATASTRO_TILE_SIZE}m x ${CATASTRO_TILE_SIZE}m)...`);

  const dedup = new Map();
  let okCount = 0;
  let cacheHits = 0;
  let failedTiles = [];
  let cursor = 0;

  async function processTile(tile) {
    const cacheKey = `catastro_${shortName}_${tile.label}.xml`;
    try {
      const { xml, fromCache } = await fetchCatastroTileXml(
        typeName,
        tile.minX,
        tile.maxX,
        tile.minZ,
        tile.maxZ,
        cacheKey
      );
      if (fromCache) cacheHits++;
      else await sleep(CATASTRO_PAUSE_MS);

      const feats = parseCatastroFeatures(xml, shortName);

      // Si una tesela devuelve >= 2200 features, subdividir 2x2 para evitar truncado silencioso del WFS
      if (feats.length >= 2200 && tile.depth < 2) {
        const midX = (tile.minX + tile.maxX) * 0.5;
        const midZ = (tile.minZ + tile.maxZ) * 0.5;
        const subs = [
          { minX: tile.minX, maxX: midX, minZ: tile.minZ, maxZ: midZ, label: `${tile.label}_nw` },
          { minX: midX, maxX: tile.maxX, minZ: tile.minZ, maxZ: midZ, label: `${tile.label}_ne` },
          { minX: tile.minX, maxX: midX, minZ: midZ, maxZ: tile.maxZ, label: `${tile.label}_sw` },
          { minX: midX, maxX: tile.maxX, minZ: midZ, maxZ: tile.maxZ, label: `${tile.label}_se` },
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
      // Si falla una tesela grande, intentar subdividir en 4 sub-teselas antes de darla por perdida
      if (tile.depth < 1) {
        const midX = (tile.minX + tile.maxX) * 0.5;
        const midZ = (tile.minZ + tile.maxZ) * 0.5;
        const subs = [
          { minX: tile.minX, maxX: midX, minZ: tile.minZ, maxZ: midZ, label: `${tile.label}_nw` },
          { minX: midX, maxX: tile.maxX, minZ: tile.minZ, maxZ: midZ, label: `${tile.label}_ne` },
          { minX: tile.minX, maxX: midX, minZ: midZ, maxZ: tile.maxZ, label: `${tile.label}_sw` },
          { minX: midX, maxX: tile.maxX, minZ: midZ, maxZ: tile.maxZ, label: `${tile.label}_se` },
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
      if (done % 15 === 0 || done === tiles.length) {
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
// 2. DESCARGA Y PARSEO DE OVERPASS (OSM COMPLETO: WAY + RELATION + POIs)
// ============================================================================

function buildTileOverpassQuery(south, west, north, east) {
  const bbox = `${south.toFixed(6)},${west.toFixed(6)},${north.toFixed(6)},${east.toFixed(6)}`;
  return `
[out:json][timeout:60];
(
  way["building"](${bbox});
  relation["building"](${bbox});
  way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|pedestrian|footway|track|path|cycleway)$"](${bbox});
  way["leisure"~"^(park|garden|playground|pitch|recreation_ground|stadium)$"](${bbox});
  relation["leisure"~"^(park|garden|playground|pitch|recreation_ground|stadium)$"](${bbox});
  way["landuse"~"^(grass|meadow|recreation_ground|village_green|forest|orchard|cemetery)$"](${bbox});
  relation["landuse"~"^(grass|meadow|recreation_ground|village_green|forest|orchard|cemetery)$"](${bbox});
  way["place"="square"](${bbox});
  relation["place"="square"](${bbox});
  way["highway"="pedestrian"]["area"="yes"](${bbox});
  node["name"]["amenity"](${bbox});
  node["name"]["historic"](${bbox});
  node["name"]["tourism"](${bbox});
  node["name"]["leisure"](${bbox});
  node["name"]["place"](${bbox});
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
          'User-Agent': 'GTA-Navalcarnero-Builder/2.0',
        },
        body: 'data=' + encodeURIComponent(query),
        signal: AbortSignal.timeout(65000),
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
        await sleep(1500 * Math.pow(2, attempt));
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

async function downloadOsmData() {
  // Dividir en cuadrícula 2x2 de 1600m x 1600m para evitar timeouts de Overpass
  const half = MAP_RADIUS;
  const osmTiles = [
    { label: 'nw', minX: -half, maxX: 0, minZ: -half, maxZ: 0 },
    { label: 'ne', minX: 0, maxX: half, minZ: -half, maxZ: 0 },
    { label: 'sw', minX: -half, maxX: 0, minZ: 0, maxZ: half },
    { label: 'se', minX: 0, maxX: half, minZ: 0, maxZ: half },
  ];

  console.log(`\n[Overpass OSM] Descargando calles, plazas, edificios y POIs en ${osmTiles.length} cuadrantes...`);

  const nodes = new Map();
  const ways = new Map();
  const relations = new Map();
  const poiNodes = new Map();
  const failedTiles = [];

  for (const t of osmTiles) {
    const sw = localToLatLon(t.minX, t.maxZ);
    const ne = localToLatLon(t.maxX, t.minZ);
    const cacheKey = `osm_v2_${t.label}.json`;
    try {
      const { data, fromCache } = await fetchOverpassTile(sw.lat, sw.lon, ne.lat, ne.lon, cacheKey);
      console.log(
        `  [OSM ${t.label}] ${data.elements?.length || 0} elementos (${fromCache ? 'caché' : 'red'})`
      );
      for (const el of data.elements || []) {
        if (el.type === 'node') {
          const loc = latLonToLocal(el.lat, el.lon);
          const pt = { x: round1(loc.x), z: round1(loc.z) };
          nodes.set(el.id, pt);
          if (el.tags && el.tags.name) {
            poiNodes.set(el.id, { id: el.id, x: pt.x, z: pt.z, tags: el.tags });
          }
        } else if (el.type === 'way') {
          if (!ways.has(el.id) || (el.tags && !ways.get(el.id).tags)) {
            ways.set(el.id, el);
          }
        } else if (el.type === 'relation') {
          relations.set(el.id, el);
        }
      }
      if (!fromCache) await sleep(1200);
    } catch (err) {
      console.error(`  [OSM ${t.label}] FALLO: ${err.message}`);
      failedTiles.push({ tile: t.label, error: err.message });
    }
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
      .filter((p) => p.length >= 3 && Math.abs(signedAreaXZ(p)) >= 1.5);

    const innerRings = stitchWaySegments(innerWays)
      .map((nids) => cleanPolygon(nids.map((id) => nodes.get(id)).filter(Boolean)))
      .filter((p) => p.length >= 3 && Math.abs(signedAreaXZ(p)) >= 0.8);

    if (outerRings.length === 0) continue;

    if (tags.building) {
      const hInfo = parseOsmBuildingHeight(tags);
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
          name: tags.name || null,
          amenity: tags.amenity || null,
          historic: tags.historic || null,
          color: tags['building:colour'] || null,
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
        areas.push({
          id: outerRings.length === 1 ? `r${rel.id}` : `r${rel.id}_${idx}`,
          polygon: outer,
          ...(holes.length > 0 ? { holes } : {}),
          kind: isSquare ? 'square' : 'park',
          name: tags.name || null,
        });
      }
    }
  }

  // 2. Procesar ways (edificios, plazas/parques, calles)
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
      if (poly.length >= 3 && Math.abs(signedAreaXZ(poly)) >= 1.5) {
        const hInfo = parseOsmBuildingHeight(tags);
        osmBuildings.push({
          id: `osm_w${el.id}`,
          polygon: poly,
          holes: [],
          stats: computePolyStats(poly),
          height: hInfo ? hInfo.height : null,
          levels: hInfo ? hInfo.levels : null,
          heightSource: hInfo ? 'osm' : null,
          type: tags.building,
          name: tags.name || null,
          amenity: tags.amenity || null,
          historic: tags.historic || null,
          color: tags['building:colour'] || null,
        });
      }
      continue;
    }

    const isSquare =
      tags.place === 'square' || (tags.highway === 'pedestrian' && tags.area === 'yes');
    const isGreen = Boolean(tags.leisure) || Boolean(tags.landuse);
    if ((isSquare || isGreen) && pts.length >= 3) {
      const poly = cleanPolygon(pts);
      if (poly.length >= 3 && Math.abs(signedAreaXZ(poly)) >= 2.0) {
        areas.push({
          id: el.id,
          polygon: poly,
          kind: isSquare ? 'square' : 'park',
          name: tags.name || null,
        });
      }
      if (isSquare) continue;
    }

    if (tags.highway) {
      roads.push({
        id: el.id,
        points: pts,
        highway: tags.highway,
        width: getRoadWidth(tags.highway, tags),
        name: tags.name || null,
        oneway: tags.oneway === 'yes',
      });
    }
  }

  console.log(
    `[Overpass OSM] Procesado: ${osmBuildings.length} edificios OSM (ways+relations), ${roads.length} tramos de calle, ${areas.length} plazas/parques, ${poiNodes.size} POIs.`
  );

  return {
    osmBuildings,
    roads,
    areas,
    pois: Array.from(poiNodes.values()),
    failedTiles,
  };
}

// ============================================================================
// 3. FUSIÓN CATASTRO + OSM Y CÁLCULO DE ALTURAS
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
  if (tags.amenity === 'place_of_worship') return 'church';
  if (tags.amenity === 'townhall') return 'public';
  if (tags.amenity === 'school' || tags.amenity === 'college' || tags.amenity === 'kindergarten') return 'school';
  if (tags.amenity === 'theatre' || tags.amenity === 'cinema' || tags.tourism === 'museum') return 'public';
  if (tags.leisure === 'stadium' || tags.leisure === 'sports_centre') return 'stadium';
  return null;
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
  // Escala realista española: levels * 3.2 con límites sensatos (3.4m mínimo para 1 planta)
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
        return { x: round1(s.cx), z: round1(s.cz) };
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
      x: round1(church.s.cx),
      z: round1(church.s.cz),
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
      x: round1(s.cx),
      z: round1(s.cz),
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
      x: round1(s.cx),
      z: round1(s.cz),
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

  // 5. Otros hitos relevantes detectados en OSM (Museos, Teatro, Ermitas, Polideportivos)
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
        x: round1(s.cx),
        z: round1(s.cz),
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
        x: round1(poiMatch.x),
        z: round1(poiMatch.z),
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
  console.log(`  Centro: ${MAP_CENTER.lat}, ${MAP_CENTER.lon} | Radio: ${MAP_RADIUS}m`);
  console.log('======================================================');

  // 1. Descargar Catastro WFS (Building + BuildingPart)
  const catBuildingsRes = await downloadCatastroLayer('bu:Building', 'building');
  const catPartsRes = await downloadCatastroLayer('bu:BuildingPart', 'part');

  // 2. Descargar Overpass OSM (calles, plazas, edificios, POIs)
  const osmRes = await downloadOsmData();

  // Mapear metadatos de bu:Building por refcat
  const buildingMetaByRefcat = new Map();
  for (const b of catBuildingsRes.features) {
    buildingMetaByRefcat.set(b.refcat, b);
  }

  // Detectar plazaCenter preliminar para heurísticas
  const plazaArea = osmRes.areas.find((a) => a.name && /plaza de segovia/i.test(a.name));
  const plazaCenter = plazaArea
    ? (() => {
        const s = computePolyStats(plazaArea.polygon);
        return { x: s.cx, z: s.cz };
      })()
    : { x: -65.9, z: 9.4 };

  // Construir índice espacial de edificios OSM y POIs para enriquecer Catastro
  const osmBuildingIndex = buildSpatialIndex(osmRes.osmBuildings, 45);
  const matchedOsmIds = new Set();

  // Índice espacial de POIs
  const poiIndex = buildSpatialIndex(
    osmRes.pois.map((p) => ({
      ...p,
      stats: { minX: p.x - 1, maxX: p.x + 1, minZ: p.z - 1, maxZ: p.z + 1 },
    })),
    40
  );

  // 3. Convertir Catastro BuildingPart (con floorsAbove >= 1) en edificios 3D
  const finalBuildings = [];
  const refcatsWithParts = new Set();
  let catastroPartCount = 0;
  let catastroFallbackBuildingCount = 0;
  let osmOnlyBuildingCount = 0;
  let skippedUndergroundParts = 0;

  for (const part of catPartsRes.features) {
    // Saltar partes estrictamente bajo rasante (0 plantas sobre rasante)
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
      if (stats.area < 1.5) continue;

      // Comprobar que esté dentro del área del mapa (+ margen)
      if (Math.abs(stats.cx) > MAP_RADIUS + 80 || Math.abs(stats.cz) > MAP_RADIUS + 80) continue;

      const cleanHoles = holes
        .map((h) => roundPoly(h))
        .filter((h) => h.length >= 3 && Math.abs(signedAreaXZ(h)) >= 0.8);

      // Enriquecer con OSM si hay solape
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
          if (ob.name) break; // priorizar OSM con nombre
        }
      }

      // Enriquecer con POIs contenidos
      let poiName = null;
      let poiType = null;
      if (!matchedOsm?.name) {
        const poiCands = poiIndex.query(stats.minX, stats.maxX, stats.minZ, stats.maxZ, 1);
        for (const poi of poiCands) {
          if (pointInPolygon(poi.x, poi.z, poly)) {
            poiName = poi.tags.name;
            poiType = mapPoiToBuildingType(poi.tags);
            break;
          }
        }
      }

      const bType =
        (matchedOsm?.type && matchedOsm.type !== 'yes' ? matchedOsm.type : null) ||
        poiType ||
        baseType;

      const name = matchedOsm?.name || poiName || null;
      const color = matchedOsm?.color || null;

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

      const entry = {
        id,
        polygon: poly,
        height,
        levels,
        heightSource,
        source: 'catastro_part',
        type: bType,
      };
      if (cleanHoles.length > 0) entry.holes = cleanHoles;
      if (name) entry.name = name;
      if (color) entry.color = color;

      finalBuildings.push(entry);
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
      if (stats.area < 2.0) continue;
      if (Math.abs(stats.cx) > MAP_RADIUS + 80 || Math.abs(stats.cz) > MAP_RADIUS + 80) continue;

      const cleanHoles = holes
        .map((h) => roundPoly(h))
        .filter((h) => h.length >= 3 && Math.abs(signedAreaXZ(h)) >= 0.8);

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

      const bType =
        (matchedOsm?.type && matchedOsm.type !== 'yes' ? matchedOsm.type : null) || baseType;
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

      const entry = {
        id: b.polygons.length === 1 ? `catb_${b.localId}` : `catb_${b.localId}_p${pIdx}`,
        polygon: poly,
        height,
        levels,
        heightSource,
        source: 'catastro_building',
        type: bType,
      };
      if (cleanHoles.length > 0) entry.holes = cleanHoles;
      if (matchedOsm?.name) entry.name = matchedOsm.name;
      if (matchedOsm?.color) entry.color = matchedOsm.color;

      finalBuildings.push(entry);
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
    if (Math.abs(ob.stats.cx) > MAP_RADIUS + 80 || Math.abs(ob.stats.cz) > MAP_RADIUS + 80) continue;

    // Doble comprobación de solape espacial contra Catastro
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

    const dist = Math.hypot(ob.stats.cx - plazaCenter.x, ob.stats.cz - plazaCenter.z);
    let height = ob.height;
    let levels = ob.levels;
    let heightSource = ob.heightSource || 'default';
    if (!height) {
      const fb = fallbackHeight(hashStringToInt(ob.id), ob.type, ob.stats.area, dist);
      height = fb.height;
      levels = fb.levels;
      heightSource = 'default';
    }

    const entry = {
      id: ob.id,
      polygon: roundPoly(ob.polygon),
      height,
      levels,
      heightSource,
      source: 'osm',
      type: ob.type || 'yes',
    };
    if (ob.holes && ob.holes.length > 0) {
      const cleanH = ob.holes.map((h) => roundPoly(h)).filter((h) => h.length >= 3);
      if (cleanH.length > 0) entry.holes = cleanH;
    }
    if (ob.name) entry.name = ob.name;
    if (ob.color) entry.color = ob.color;

    finalBuildings.push(entry);
    osmOnlyBuildingCount++;
  }

  // 6. Detectar monumentos emblemáticos
  const { landmarks } = detectLandmarks(finalBuildings, osmRes.areas, osmRes.pois);

  const heightStats = { catastro: 0, osm: 0, default: 0 };
  for (const b of finalBuildings) {
    heightStats[b.heightSource] = (heightStats[b.heightSource] || 0) + 1;
  }

  const output = {
    meta: {
      city: 'Navalcarnero',
      center: { lat: MAP_CENTER.lat, lon: MAP_CENTER.lon },
      radius: MAP_RADIUS,
      generatedAt: new Date().toISOString(),
      sources: {
        catastroParts: catastroPartCount,
        catastroBuildingsFallback: catastroFallbackBuildingCount,
        osmOnly: osmOnlyBuildingCount,
        skippedUndergroundParts,
        catastroFailedTiles: catBuildingsRes.failedTiles.length + catPartsRes.failedTiles.length,
        osmFailedTiles: osmRes.failedTiles.length,
      },
      heightStats,
    },
    landmarks,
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
  console.log(`  Total edificios:           ${finalBuildings.length}`);
  console.log(`    - Catastro BuildingPart: ${catastroPartCount}`);
  console.log(`    - Catastro Building fb:  ${catastroFallbackBuildingCount}`);
  console.log(`    - Solo OSM:              ${osmOnlyBuildingCount}`);
  console.log(`    - Bajo rasante omitidas: ${skippedUndergroundParts}`);
  console.log(`  Alturas:                   ${JSON.stringify(heightStats)}`);
  console.log(`  Tramos de calle:           ${osmRes.roads.length}`);
  console.log(`  Plazas / Parques:          ${osmRes.areas.length}`);
  console.log(`  Monumentos registrados:    ${landmarks.map((l) => l.name).join(', ')}`);
  console.log(`  Teselas fallidas WFS/OSM:  WFS=${catBuildingsRes.failedTiles.length + catPartsRes.failedTiles.length}, OSM=${osmRes.failedTiles.length}`);
}

main().catch((err) => {
  console.error('Error construyendo datos de Navalcarnero:', err);
  process.exit(1);
});
