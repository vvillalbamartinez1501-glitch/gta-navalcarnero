/**
 * Proyección geográfica local centrada en la Plaza de Segovia de Navalcarnero (Madrid).
 * Convierte lat/lon (WGS84) a coordenadas cartesianas locales (x, z) en metros:
 *   +X = Este
 *   -Z = Norte (+Z = Sur)
 *   +Y = Altura
 */

export const MAP_CENTER = {
  lat: 40.2877,
  lon: -4.0135,
  name: 'Plaza de Segovia, Navalcarnero',
};

export const MAP_RADIUS_METERS = 1200;

const EARTH_RADIUS = 6378137;
const DEG2RAD = Math.PI / 180;
const COS_ORIGIN_LAT = Math.cos(MAP_CENTER.lat * DEG2RAD);

export function latLonToLocal(lat, lon) {
  const x = (lon - MAP_CENTER.lon) * DEG2RAD * EARTH_RADIUS * COS_ORIGIN_LAT;
  const z = -(lat - MAP_CENTER.lat) * DEG2RAD * EARTH_RADIUS;
  return { x, z };
}

export function localToLatLon(x, z) {
  const lat = MAP_CENTER.lat - z / (DEG2RAD * EARTH_RADIUS);
  const lon = MAP_CENTER.lon + x / (DEG2RAD * EARTH_RADIUS * COS_ORIGIN_LAT);
  return { lat, lon };
}

/**
 * Calcula el bounding box en lat/lon para un radio dado en metros.
 */
export function getBoundingBox(radiusMeters = MAP_RADIUS_METERS) {
  const dLat = radiusMeters / (DEG2RAD * EARTH_RADIUS);
  const dLon = radiusMeters / (DEG2RAD * EARTH_RADIUS * COS_ORIGIN_LAT);
  return {
    south: Number((MAP_CENTER.lat - dLat).toFixed(6)),
    west: Number((MAP_CENTER.lon - dLon).toFixed(6)),
    north: Number((MAP_CENTER.lat + dLat).toFixed(6)),
    east: Number((MAP_CENTER.lon + dLon).toFixed(6)),
  };
}

/**
 * Calcula el área con signo de un polígono 2D en el plano (x, -z) (para THREE.Shape).
 */
export function signedAreaXZ(points) {
  let area = 0;
  for (let i = 0, n = points.length; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    // En el plano Shape (sx = x, sy = -z)
    area += a.x * -b.z - b.x * -a.z;
  }
  return area * 0.5;
}

/**
 * Elimina vértices duplicados consecutivos y el punto de cierre repetido.
 */
export function cleanPolygon(points) {
  if (!points || points.length < 3) return [];
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.z - prev.z) > 0.15) {
      out.push(p);
    }
  }
  if (out.length > 2) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first.x - last.x, first.z - last.z) < 0.15) {
      out.pop();
    }
  }
  return out.length >= 3 ? out : [];
}

/**
 * Comprueba si un punto 2D (px, pz) está dentro de un polígono (ray-casting).
 */
export function pointInPolygon(px, pz, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const zi = poly[i].z;
    const xj = poly[j].x;
    const zj = poly[j].z;
    const intersect =
      zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}
