import { cleanPolygon, getBoundingBox, latLonToLocal, MAP_RADIUS_METERS } from './geo.js';

const LOCAL_STORAGE_KEY = 'gta_navalcarnero_osm_v1';

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
];

/**
 * Construye la consulta Overpass QL para el casco urbano de Navalcarnero.
 */
export function buildOverpassQuery(radiusMeters = MAP_RADIUS_METERS) {
  const { south, west, north, east } = getBoundingBox(radiusMeters);
  const bbox = `${south},${west},${north},${east}`;
  return `
[out:json][timeout:40];
(
  way["building"](${bbox});
  way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|service|pedestrian|footway|track|path|cycleway)$"](${bbox});
  way["leisure"~"^(park|garden|playground|pitch|recreation_ground)$"](${bbox});
  way["landuse"~"^(grass|meadow|recreation_ground|village_green|forest|orchard)$"](${bbox});
  way["place"="square"](${bbox});
  way["highway"="pedestrian"]["area"="yes"](${bbox});
);
out body;
>;
out skel qt;
`.trim();
}

/**
 * Parsea la altura real de un edificio desde las etiquetas OSM.
 */
function parseBuildingHeightInfo(tags, seedId) {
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

  // Alturas realistas por defecto según el tipo de edificio en Navalcarnero
  const bType = tags.building || 'yes';
  const hash = Math.abs(Math.sin(seedId * 12.9898) * 43758.5453) % 1;
  let height = 6.4 + hash * 4.5;
  if (bType === 'church' || bType === 'cathedral') height = 18 + hash * 6;
  else if (bType === 'apartments' || bType === 'residential') height = 9.6 + hash * 4.8;
  else if (bType === 'house' || bType === 'detached' || bType === 'semidetached_house' || bType === 'terrace') {
    height = 6.2 + hash * 2.8;
  } else if (bType === 'garage' || bType === 'shed' || bType === 'roof') {
    height = 3.2 + hash * 1.2;
  } else if (bType === 'industrial' || bType === 'warehouse' || bType === 'commercial' || bType === 'retail') {
    height = 6.5 + hash * 4.0;
  }

  return {
    height: Number(height.toFixed(2)),
    levels: Math.max(1, Math.round(height / 3.2)),
    heightSource: 'default',
  };
}

/**
 * Devuelve el ancho de vía en metros según el tipo OSM `highway`.
 */
export function getRoadWidth(highway, tags = {}) {
  if (tags.width) {
    const w = parseFloat(String(tags.width).replace(',', '.'));
    if (Number.isFinite(w) && w >= 2 && w <= 30) return w;
  }
  switch (highway) {
    case 'motorway':
    case 'trunk':
      return 12.5;
    case 'primary':
      return 10.5;
    case 'secondary':
      return 9.0;
    case 'tertiary':
      return 8.0;
    case 'residential':
    case 'unclassified':
      return 6.8;
    case 'living_street':
      return 6.0;
    case 'pedestrian':
      return 5.5;
    case 'service':
      return 4.6;
    case 'cycleway':
      return 2.6;
    case 'footway':
    case 'path':
    case 'track':
      return 2.8;
    default:
      return 5.5;
  }
}

/**
 * Convierte el JSON crudo de Overpass al formato optimizado local (en metros).
 */
export function parseOverpassData(raw) {
  const nodes = new Map();
  for (const el of raw.elements || []) {
    if (el.type === 'node') {
      nodes.set(el.id, latLonToLocal(el.lat, el.lon));
    }
  }

  const buildings = [];
  const roads = [];
  const areas = [];

  for (const el of raw.elements || []) {
    if (el.type !== 'way' || !el.nodes || el.nodes.length < 2) continue;
    const tags = el.tags || {};
    const pts = [];
    for (const nid of el.nodes) {
      const p = nodes.get(nid);
      if (p) pts.push({ x: Number(p.x.toFixed(2)), z: Number(p.z.toFixed(2)) });
    }
    if (pts.length < 2) continue;

    // 1. Edificios
    if (tags.building) {
      const poly = cleanPolygon(pts);
      if (poly.length >= 3) {
        const hInfo = parseBuildingHeightInfo(tags, el.id);
        buildings.push({
          id: el.id,
          polygon: poly,
          height: hInfo.height,
          levels: hInfo.levels,
          heightSource: hInfo.heightSource,
          type: tags.building,
          name: tags.name || null,
          color: tags['building:colour'] || null,
        });
      }
      continue;
    }

    // 2. Plazas y zonas verdes
    const isSquare =
      tags.place === 'square' ||
      (tags.highway === 'pedestrian' && tags.area === 'yes');
    const isGreen =
      Boolean(tags.leisure) || Boolean(tags.landuse);

    if ((isSquare || isGreen) && pts.length >= 3) {
      const poly = cleanPolygon(pts);
      if (poly.length >= 3) {
        areas.push({
          id: el.id,
          polygon: poly,
          kind: isSquare ? 'square' : 'park',
          name: tags.name || null,
        });
      }
      // Si es plaza peatonal no la duplicamos como carretera lineal
      if (isSquare) continue;
    }

    // 3. Calles y carreteras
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

  return {
    meta: {
      city: 'Navalcarnero',
      center: { lat: 40.2877, lon: -4.0135 },
      radius: MAP_RADIUS_METERS,
      generatedAt: new Date().toISOString(),
    },
    buildings,
    roads,
    areas,
  };
}

/**
 * Descarga datos en vivo desde Overpass API probando varios servidores espejo.
 */
async function fetchFromOverpass(onProgress) {
  const query = buildOverpassQuery(MAP_RADIUS_METERS);
  let lastError = null;

  for (let i = 0; i < OVERPASS_ENDPOINTS.length; i++) {
    const url = OVERPASS_ENDPOINTS[i];
    try {
      onProgress?.(`Consultando OpenStreetMap (servidor ${i + 1}/${OVERPASS_ENDPOINTS.length})...`, 20 + i * 10);
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: 'data=' + encodeURIComponent(query),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const raw = await res.json();
      onProgress?.('Procesando geometría real de Navalcarnero...', 55);
      return parseOverpassData(raw);
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error('No se pudo conectar con Overpass API');
}

/**
 * Carga el mapa de Navalcarnero siguiendo este orden de prioridad:
 *  1. Archivo estático predescargado `./navalcarnero.json` (instantáneo en GitHub Pages)
 *  2. Caché en `localStorage`
 *  3. Descarga en directo desde Overpass API (y guarda en `localStorage`)
 */
export async function loadNavalcarneroMap(onProgress) {
  // 1. Intentar cargar el JSON estático pre-descargado en public/navalcarnero.json (con cache-busting por deploy)
  try {
    onProgress?.('Cargando mapa real de Navalcarnero...', 15);
    const buildVer = typeof __BUILD_VERSION__ !== 'undefined' ? __BUILD_VERSION__ : 'dev';
    const res = await fetch(`./navalcarnero.json?v=${encodeURIComponent(buildVer)}`, {
      cache: 'no-cache',
    });
    if (res.ok) {
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('json') || contentType.includes('text/plain') || contentType === '') {
        const data = await res.json();
        if (data && Array.isArray(data.buildings) && data.buildings.length > 0) {
          onProgress?.('Mapa local cargado correctamente.', 55);
          return data;
        }
      }
    }
  } catch {
    // Continuar con caché o Overpass
  }

  // 2. Intentar leer desde localStorage
  try {
    const cached = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed && Array.isArray(parsed.buildings) && parsed.buildings.length > 0) {
        onProgress?.('Mapa recuperado de la caché local.', 55);
        return parsed;
      }
    }
  } catch {
    // Ignorar errores de cuota o parseo
  }

  // 3. Descargar desde Overpass API en tiempo real
  const liveData = await fetchFromOverpass(onProgress);

  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(liveData));
  } catch {
    // Si supera el límite de localStorage (~5MB), simplemente continuamos sin persistir
  }

  return liveData;
}
