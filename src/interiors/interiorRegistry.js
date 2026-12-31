import { createSchoolInterior } from './templates/school.js';
import { createSupermarketInterior } from './templates/supermarket.js';
import { createHealthCenterInterior } from './templates/healthCenter.js';
import { createLibraryInterior } from './templates/library.js';
import { createPoliceStationInterior } from './templates/policeStation.js';

/**
 * Catálogo unificado de interiores procedurales visitables para Navalcarnero.
 */
export const INTERIOR_CATALOG = [
  {
    id: 'school',
    name: 'Colegio / Instituto',
    category: 'educacion',
    suggestedBuildingTags: ['school', 'college', 'university', 'kindergarten', 'colegio', 'instituto', 'ies'],
    description:
      'Vestíbulo con conserjería, pasillo de taquillas metálicas, aula general con pizarra interactiva y aula de informática.',
  },
  {
    id: 'supermarket',
    name: 'Supermercado',
    category: 'comercio',
    suggestedBuildingTags: ['supermarket', 'convenience', 'shop', 'grocery', 'market', 'supermercado', 'tienda'],
    description:
      'Entrada con carritos y máquina expendedora, pasillos de góndolas con productos, neveras iluminadas, frutería, panadería y cajas registradoras.',
  },
  {
    id: 'health_center',
    name: 'Centro de Salud / Ambulatorio',
    category: 'sanidad',
    suggestedBuildingTags: ['clinic', 'hospital', 'doctors', 'pharmacy', 'health', 'centro_de_salud', 'ambulatorio'],
    description:
      'Recepción, sala de espera con dispensador y pantalla LED de turnos dinámica, consulta de medicina general y enfermería.',
  },
  {
    id: 'library',
    name: 'Biblioteca / Casa de la Cultura',
    category: 'cultura',
    suggestedBuildingTags: ['library', 'community_centre', 'arts_centre', 'museum', 'biblioteca', 'cultura'],
    description:
      'Mostrador de préstamo, sala de lectura con mesas y lámparas verdes, estanterías de historia local de Navalcarnero y ordenadores públicos.',
  },
  {
    id: 'police_station',
    name: 'Policía Local / Comisaría',
    category: 'institucional',
    suggestedBuildingTags: ['police', 'townhall', 'public_building', 'policia', 'comisaria'],
    description:
      'Hall de atención ciudadana, sala de despachos con centralita y tablón de incidencias de Navalcarnero, y zona de custodia con dos celdas.',
  },
];

const FACTORY_MAP = {
  school: createSchoolInterior,
  supermarket: createSupermarketInterior,
  health_center: createHealthCenterInterior,
  library: createLibraryInterior,
  police_station: createPoliceStationInterior,
};

const TYPE_ALIASES = {
  school: 'school',
  colegio: 'school',
  instituto: 'school',
  supermarket: 'supermarket',
  supermercado: 'supermarket',
  shop: 'supermarket',
  health_center: 'health_center',
  healthCenter: 'health_center',
  health: 'health_center',
  clinic: 'health_center',
  ambulatorio: 'health_center',
  library: 'library',
  biblioteca: 'library',
  culture: 'library',
  police_station: 'police_station',
  policeStation: 'police_station',
  police: 'police_station',
  comisaria: 'police_station',
};

/**
 * Normaliza un identificador o alias de interior al id canónico del catálogo.
 */
export function normalizeInteriorType(type) {
  if (!type || typeof type !== 'string') return null;
  const trimmed = type.trim();
  return TYPE_ALIASES[trimmed] || TYPE_ALIASES[trimmed.toLowerCase()] || null;
}

/**
 * Devuelve los metadatos del catálogo para un tipo de interior.
 */
export function getInteriorMetadata(type) {
  const canonical = normalizeInteriorType(type);
  if (!canonical) return null;
  return INTERIOR_CATALOG.find((entry) => entry.id === canonical) || null;
}

/**
 * Sugiere un tipo de interior a partir de etiquetas OSM o categoría de edificio.
 */
export function resolveInteriorTypeFromTags(tags = []) {
  const normalized = (Array.isArray(tags) ? tags : [tags])
    .filter(Boolean)
    .map((t) => String(t).toLowerCase());

  for (const entry of INTERIOR_CATALOG) {
    if (entry.suggestedBuildingTags.some((tag) => normalized.includes(tag))) {
      return entry.id;
    }
  }
  return null;
}

/**
 * Crea una instancia completa de escena interior cumpliendo el contrato estándar:
 * {
 *   id, title, group, spawnPoint, exitZone, colliders, npcs,
 *   interactables, backgroundColor, update(dt, playerPos), dispose()
 * }
 */
export function createInteriorScene(type, options = {}) {
  const canonical = normalizeInteriorType(type);
  const factory = canonical ? FACTORY_MAP[canonical] : null;

  if (!factory) {
    const valid = Object.keys(FACTORY_MAP).join(', ');
    throw new Error(`[interiorRegistry] Tipo de interior desconocido: "${type}". Disponibles: ${valid}`);
  }

  return factory(options);
}
