/**
 * Configuración centralizada y escalable de ubicaciones interactivas,
 * NPCs con diálogo y parámetros de peatones para Navalcarnero.
 *
 * Para añadir un nuevo edificio interactivo o NPC en el futuro, basta con
 * añadir una entrada a INTERACTIVE_LOCATIONS o NAMED_NPCS.
 *
 * Cada entrada puede referenciar un `landmarkId` existente (para adaptarse
 * automáticamente si cambian las coordenadas del mapa) y define además un
 * `fallback` { x, z } + `offset` { x, z } para funcionar de forma independiente.
 */

export const PEDESTRIAN_CONFIG = {
  count: 32,
  walkSpeedMin: 1.15,
  walkSpeedMax: 1.95,
  carAvoidRadius: 7.5,
  playerReactRadius: 2.8,
  plazaWanderRatio: 0.5, // Proporción que pasea por Plaza de Segovia y parques
  palettes: [
    { jacket: '#3b82f6', pants: '#1e293b', hair: '#2b1d14', skin: '#e8be9e' },
    { jacket: '#dc2626', pants: '#27303f', hair: '#1c1917', skin: '#f1c7a8' },
    { jacket: '#16a34a', pants: '#334155', hair: '#4a3222', skin: '#d8a57d' },
    { jacket: '#d97706', pants: '#1f2937', hair: '#5c4033', skin: '#e8be9e' },
    { jacket: '#7c3aed', pants: '#1e293b', hair: '#18181b', skin: '#ecc3a4' },
    { jacket: '#0d9488', pants: '#374151', hair: '#78350f', skin: '#f0c8a8' },
    { jacket: '#e11d48', pants: '#27272a', hair: '#292524', skin: '#d9a47c' },
    { jacket: '#475569', pants: '#0f172a', hair: '#9ca3af', skin: '#e5ba9a' },
    { jacket: '#ca8a04', pants: '#1e3a5f', hair: '#3f2a1d', skin: '#e8be9e' },
    { jacket: '#f8fafc', pants: '#334155', hair: '#1f2937', skin: '#e2b28e' },
  ],
};

/**
 * Zonas interactivas del mundo exterior.
 * Tipos soportados:
 *  - "interior": permite entrar a una escena 3D interior (`interiorType`: "ayuntamiento" | "taberna" | "generic")
 *  - "info": muestra un cuadro de diálogo / placa informativa
 *  - "npc": registrado automáticamente desde NAMED_NPCS (también puede declararse manualmente)
 */
export const INTERACTIVE_LOCATIONS = [
  {
    id: 'ayuntamiento-entrada',
    type: 'interior',
    interiorType: 'ayuntamiento',
    landmarkId: 'ayuntamiento',
    offset: { x: 0, z: 16 },
    fallback: { x: -125, z: -22 },
    radius: 3.8,
    label: 'Entrar en Ayuntamiento',
    title: 'Ayuntamiento de Navalcarnero',
    subtitle: 'Casa Consistorial · Recepción municipal',
    exitHeading: 0,
  },
  {
    id: 'taberna-bodega-entrada',
    type: 'interior',
    interiorType: 'taberna',
    landmarkId: 'plaza-segovia',
    offset: { x: 22, z: -12 },
    fallback: { x: -44, z: -3 },
    radius: 3.6,
    label: 'Entrar en Bodega del Mercado',
    title: 'Bodega del Mercado',
    subtitle: 'Taberna tradicional · Vinos de Navalcarnero',
    exitHeading: Math.PI * 0.5,
  },
  {
    id: 'oficina-turismo-entrada',
    type: 'interior',
    interiorType: 'generic',
    landmarkId: 'plaza-segovia',
    offset: { x: -20, z: 16 },
    fallback: { x: -86, z: 25 },
    radius: 3.5,
    label: 'Entrar en Oficina de Turismo',
    title: 'Oficina de Turismo',
    subtitle: 'Información local de Navalcarnero',
    exitHeading: 0,
  },
  {
    id: 'colegio-entrada',
    type: 'interior',
    interiorType: 'school',
    buildingMatch: /colegio|ceip|ies |instituto|escuela/i,
    fallback: { x: -160, z: 120 },
    radius: 4.2,
    label: 'Entrar en Colegio / Instituto',
    title: 'Colegio / Instituto de Navalcarnero',
    subtitle: 'Aulas, pasillo de taquillas y conserjería',
    exitHeading: 0,
  },
  {
    id: 'supermercado-entrada',
    type: 'interior',
    interiorType: 'supermarket',
    buildingMatch: /mercadona|lidl|aldi|carrefour|ahorramas|supermercado|dia\b/i,
    fallback: { x: 85, z: -45 },
    radius: 4.2,
    label: 'Entrar en Supermercado',
    title: 'Supermercado de Navalcarnero',
    subtitle: 'Pasillos, frutería, panadería y cajas',
    exitHeading: 0,
  },
  {
    id: 'centro-salud-entrada',
    type: 'interior',
    interiorType: 'health_center',
    buildingMatch: /centro de salud|ambulatorio|consultorio|cl[ií]nica|sanitario/i,
    fallback: { x: 140, z: 95 },
    radius: 4.2,
    label: 'Entrar en Centro de Salud',
    title: 'Centro de Salud de Navalcarnero',
    subtitle: 'Recepción, sala de espera y consultas',
    exitHeading: 0,
  },
  {
    id: 'biblioteca-entrada',
    type: 'interior',
    interiorType: 'library',
    buildingMatch: /biblioteca|casa de la cultura|centro cultural|museo del vino/i,
    fallback: { x: -110, z: -140 },
    radius: 4.2,
    label: 'Entrar en Biblioteca / Cultura',
    title: 'Biblioteca / Casa de la Cultura',
    subtitle: 'Sala de lectura e historia de Navalcarnero',
    exitHeading: 0,
  },
  {
    id: 'policia-entrada',
    type: 'interior',
    interiorType: 'police_station',
    buildingMatch: /polic[ií]a|guardia civil|comisar[ií]a/i,
    landmarkId: 'ayuntamiento',
    offset: { x: 22, z: 14 },
    fallback: { x: -102, z: -340 },
    radius: 4.2,
    label: 'Entrar en Policía Local',
    title: 'Policía Local de Navalcarnero',
    subtitle: 'Atención ciudadana, centralita y custodia',
    exitHeading: 0,
  },
  {
    id: 'placa-plaza-segovia',
    type: 'info',
    landmarkId: 'plaza-segovia',
    offset: { x: 0, z: 7.5 },
    fallback: { x: -66, z: 17 },
    radius: 3.4,
    label: 'Leer placa histórica',
    title: 'Placa de la Plaza de Segovia',
    role: 'Patrimonio Histórico',
    dialogue: [
      'Plaza de Segovia — Corazón de la Villa Real de Navalcarnero, trazada en el siglo XVI con soportales castellanos tradicionales.',
      'El 7 de octubre de 1649 se celebraron aquí las Bodas Reales del rey Felipe IV y Mariana de Austria, motivo por el cual la villa recibió el título de Villa Real.',
    ],
  },
  {
    id: 'placa-iglesia-asuncion',
    type: 'info',
    landmarkId: 'iglesia-asuncion',
    offset: { x: 0, z: 18 },
    fallback: { x: -25, z: -18 },
    radius: 3.8,
    label: 'Leer placa de la Iglesia',
    title: 'Iglesia de Ntra. Sra. de la Asunción',
    role: 'Monumento · Siglo XVI',
    dialogue: [
      'Construida a partir del siglo XVI y declarada Monumento Histórico-Artístico, destaca por su esbelta torre campanario rematada con chapitel de pizarra.',
      'En su interior se bendijo el matrimonio real de Felipe IV y Mariana de Austria en 1649.',
    ],
  },
];

/**
 * NPCs con nombre propio y diálogo local de Navalcarnero.
 * Se colocan en puntos clave con fallback seguro para no depender de cambios en landmarks.js.
 */
export const NAMED_NPCS = [
  {
    id: 'npc-don-mariano',
    name: 'Don Mariano',
    role: 'Cronista de la Villa',
    landmarkId: 'plaza-segovia',
    offset: { x: -9, z: 6 },
    fallback: { x: -75, z: 15 },
    heading: -0.6,
    radius: 3.2,
    palette: {
      jacket: '#6b4226',
      pants: '#292524',
      hair: '#d1d5db',
      skin: '#e5ba9a',
      accent: '#f59e0b',
    },
    dialogue: [
      '¡Buenas! Bienvenido a la Plaza de Segovia. Si miras alrededor verás los soportales castellanos de toda la vida.',
      '¿Sabías que aquí se casó Felipe IV con Mariana de Austria en 1649? Desde entonces Navalcarnero presume con orgullo de ser Villa Real.',
      'Date una vuelta a pie por la plaza y lee la placa junto a la fuente si quieres saber más.',
    ],
  },
  {
    id: 'npc-carmen-bodeguera',
    name: 'Carmen',
    role: 'Tabernera de la Bodega',
    landmarkId: 'plaza-segovia',
    offset: { x: 18, z: -9 },
    fallback: { x: -48, z: 0 },
    heading: 1.2,
    radius: 3.2,
    palette: {
      jacket: '#881337',
      pants: '#1f2937',
      hair: '#3b2314',
      skin: '#ecc3a4',
      accent: '#fb7185',
    },
    dialogue: [
      '¡Pasa, pasa! Aquí al lado tenemos la Bodega del Mercado con los mejores caldos de la subzona de Navalcarnero.',
      'Nuestras cuevas y barricas llevan generaciones curando garnacha madrileña. Acércate a la puerta dorada y pulsa [E] para entrar a ver la bodega.',
    ],
  },
  {
    id: 'npc-agente-raul',
    name: 'Agente Raúl',
    role: 'Policía Local',
    landmarkId: 'ayuntamiento',
    offset: { x: 5.5, z: 17 },
    fallback: { x: -119, z: -21 },
    heading: 0.2,
    radius: 3.4,
    palette: {
      jacket: '#1d4ed8',
      pants: '#0f172a',
      hair: '#1f2937',
      skin: '#e8be9e',
      accent: '#38bdf8',
    },
    dialogue: [
      '¡Hola vecino! Estás frente a la Casa Consistorial de Navalcarnero. Puedes entrar a la recepción municipal por la puerta señalizada.',
      'Por cierto, si vas con el coche por el casco histórico, ojo con los peatones en la Plaza de Segovia y los callejones estrechos.',
    ],
  },
];

/**
 * Resuelve la posición final (x, z) de una entrada usando el edificio real del mapa,
 * el landmark correspondiente o sus coordenadas fallback, y la ajusta a un punto libre de colisiones.
 */
export function resolveLocationPosition(entry, landmarks = [], findSafePoint = null, buildings = []) {
  let baseX = entry.fallback?.x ?? 0;
  let baseZ = entry.fallback?.z ?? 0;
  let matchedBuildingName = null;

  if (entry.buildingMatch && Array.isArray(buildings) && buildings.length > 0) {
    let bestB = null;
    let bestDist = Infinity;
    for (const b of buildings) {
      if (!b.polygon || b.polygon.length < 3) continue;
      const text = `${b.name || ''} ${b.use || ''} ${b.type || ''}`;
      if (!entry.buildingMatch.test(text)) continue;
      let sx = 0, sz = 0, maxZ = -Infinity;
      for (const p of b.polygon) {
        sx += p.x;
        sz += p.z;
        if (p.z > maxZ) maxZ = p.z;
      }
      const cx = sx / b.polygon.length;
      const cz = sz / b.polygon.length;
      // Priorizar edificios con nombre propio más cercanos al centro de Navalcarnero
      const dist = Math.hypot(cx + 66, cz - 9) - (b.name ? 400 : 0);
      if (dist < bestDist) {
        bestDist = dist;
        bestB = { cx, cz, maxZ, name: b.name };
      }
    }
    if (bestB) {
      baseX = bestB.cx;
      baseZ = bestB.maxZ + 3.2;
      matchedBuildingName = bestB.name || null;
    }
  }

  if (!matchedBuildingName && entry.landmarkId && Array.isArray(landmarks)) {
    const lm = landmarks.find((item) => item.id === entry.landmarkId);
    if (lm && Number.isFinite(lm.x) && Number.isFinite(lm.z)) {
      baseX = lm.x + (entry.offset?.x ?? 0);
      baseZ = lm.z + (entry.offset?.z ?? 0);
    }
  } else if (!matchedBuildingName && Number.isFinite(entry.x) && Number.isFinite(entry.z)) {
    baseX = entry.x;
    baseZ = entry.z;
  }

  const pos = typeof findSafePoint === 'function' ? findSafePoint(baseX, baseZ, 0.9) : { x: baseX, z: baseZ };
  return { ...pos, matchedBuildingName };
}
