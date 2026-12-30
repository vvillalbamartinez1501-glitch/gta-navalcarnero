/**
 * Script Node.js para descargar los datos reales de OpenStreetMap (Overpass API)
 * de Navalcarnero (centrado en Plaza de Segovia, radio ~1.2 km) y guardarlos
 * en formato compacto en `public/navalcarnero.json` para GitHub Pages.
 *
 * Uso: npm run fetch-map
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildOverpassQuery, parseOverpassData } from '../src/map/osmLoader.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_FILE = path.resolve(__dirname, '../public/navalcarnero.json');

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://lz4.overpass-api.de/api/interpreter',
];

async function main() {
  const query = buildOverpassQuery(1200);
  console.log('Descargando datos reales de OpenStreetMap para Navalcarnero (radio 1.2 km)...');

  let raw = null;
  let lastErr = null;

  for (const endpoint of ENDPOINTS) {
    try {
      console.log(` -> Consultando ${endpoint}`);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          'User-Agent': 'GTA-Navalcarnero-Builder/1.0',
        },
        body: 'data=' + encodeURIComponent(query),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      raw = await res.json();
      break;
    } catch (err) {
      console.warn(`    Falló ${endpoint}: ${err.message}`);
      lastErr = err;
    }
  }

  if (!raw) {
    throw lastErr || new Error('No se pudo obtener respuesta de Overpass API');
  }

  const parsed = parseOverpassData(raw);
  await fs.mkdir(path.dirname(OUT_FILE), { recursive: true });
  await fs.writeFile(OUT_FILE, JSON.stringify(parsed), 'utf-8');

  const stat = await fs.stat(OUT_FILE);
  const mb = (stat.size / (1024 * 1024)).toFixed(2);
  console.log(`¡Listo! Guardado en public/navalcarnero.json (${mb} MB)`);
  console.log(
    `Resumen: ${parsed.buildings.length} edificios, ${parsed.roads.length} tramos de calle, ${parsed.areas.length} plazas/parques.`
  );
}

main().catch((err) => {
  console.error('Error descargando el mapa:', err);
  process.exit(1);
});
