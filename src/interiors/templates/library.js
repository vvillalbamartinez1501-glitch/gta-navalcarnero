import * as THREE from 'three';
import {
  createPaintedWallTexture,
  createWoodParquetTexture,
} from '../interiorTextures.js';
import { createRoomBuilder, disposeObject3D } from '../roomBuilder.js';
import {
  createChair,
  createComputerDesk,
  createLibraryTable,
  createPottedPlant,
  createReceptionDesk,
  createTallBookshelf,
  createTrashBin,
  createWallClock,
  placeProp,
} from '../propLibrary.js';
import { createInteriorNpc } from '../interiorNpcFactory.js';

const NAVALCARNERO_FACTS = [
  '1499 · Fundación de Navalcarnero: El 10 de octubre de 1499, el Concejo de Segovia fundó la villa para defender sus tierras en la frontera con el reino de Toledo.',
  '1649 · Bodas Reales: El 7 de octubre de 1649 se celebraron en Navalcarnero las bodas del rey Felipe IV con Mariana de Austria, motivo por el que obtuvo el título de "Villa Real".',
  'Plaza de Segovia: Es el corazón histórico del municipio, rodeada de soportales castellanos tradicionales y presidida por la Iglesia de Nuestra Señora de la Asunción (s. XVI).',
  'Vinos y Cuevas: Navalcarnero es una de las subzonas históricas de la D.O. Vinos de Madrid, famosa por sus cuevas subterráneas centenarias donde se criaba el vino.',
  'Casa de la Cultura y Patrimonio: Además de su casco antiguo, Navalcarnero destaca por sus murales trampantojos, museos del vino y sus tradicionales fiestas patronales en septiembre.',
];

const BOOK_RECOMMENDATIONS = [
  'Te recomiendo "Crónica de la Villa Real de Navalcarnero": perfecto para descubrir secretos de la Plaza de Segovia.',
  '¿Te apetece novela histórica? Prueba "Las Bodas del Rey en 1649", un relato apasionante sobre el paso de la corte por el pueblo.',
  'Si te gustan los mapas y la arquitectura, tenemos el volumen "Soportales y Cuevas de Castilla", recién catalogado.',
];

export function createLibraryInterior(options = {}) {
  const group = new THREE.Group();
  group.name = 'Interior_Library';
  const colliders = [];
  const builder = createRoomBuilder({ group, colliders });

  const width = 20;
  const depth = 18;
  const height = 4.0;

  // Parquet cálido y paredes en crema con zócalo de madera
  const floorTex = createWoodParquetTexture({
    baseColor: '#8d6038',
    plankAlt: '#7c522f',
    grainColor: '#56361c',
    repeatX: 10,
    repeatY: 9,
  });
  const wallTex = createPaintedWallTexture({
    topColor: '#f5efe2',
    bottomColor: '#8b5e34',
    stripeColor: '#5c3a21',
    baseboardColor: '#3f2614',
    wainscotRatio: 0.3,
    repeatX: 5,
    repeatY: 1,
  });

  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.65 });
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.85 });

  builder.addFloor({ x: 0, z: 0, width, depth, material: floorMat });
  builder.addCeiling({
    x: 0,
    z: 0,
    width,
    depth,
    height,
    material: new THREE.MeshStandardMaterial({ color: '#ede4d3', roughness: 0.9 }),
  });

  builder.addOuterWalls({
    width,
    depth,
    height,
    material: wallMat,
    exitDoor: { side: 'south', offset: 0, width: 2.4 },
  });
  builder.addExitPortal({ x: 0, z: 9, width: 2.4, label: 'SALIDA' });

  // Iluminación cálida y acogedora de sala de lectura
  builder.addLighting({
    ambientColor: '#fff7ed',
    ambientIntensity: 0.56,
    hemiSky: '#fef3c7',
    hemiGround: '#78502d',
    hemiIntensity: 0.52,
    points: [
      { x: 0, y: 3.6, z: 5.5, color: '#ffedd5', intensity: 1.45, distance: 14 },
      { x: 0, y: 3.6, z: 0, color: '#fef3c7', intensity: 1.6, distance: 15 },
      { x: -6.5, y: 3.6, z: -2.0, color: '#fde68a', intensity: 1.35, distance: 13 },
      { x: 6.5, y: 3.6, z: -2.0, color: '#fde68a', intensity: 1.35, distance: 13 },
      { x: 0, y: 3.6, z: -6.8, color: '#ffedd5', intensity: 1.45, distance: 13 },
    ],
  });

  for (const [fx, fz] of [
    [0, 5.5], [0, 0], [-6.2, -2.5], [6.2, -2.5], [0, -6.5],
  ]) {
    builder.addCeilingFixture({ x: fx, z: fz, y: height - 0.04, width: 1.4, depth: 0.42, warm: true });
  }

  // Carteles de secciones
  builder.addWallSign({
    x: 0,
    y: 3.1,
    z: -8.84,
    title: 'HISTORIA LOCAL DE NAVALCARNERO',
    subtitle: 'ARCHIVO HISTÓRICO · PATRIMONIO · FONDO ANTIGUO',
    width: 4.2,
    height: 0.72,
    bgColor: '#451a03',
    accentColor: '#d97706',
  });
  builder.addWallSign({
    x: 9.84,
    y: 2.6,
    z: 4.2,
    rotationY: -Math.PI / 2,
    title: 'ORDENADORES PÚBLICOS',
    subtitle: 'CATÁLOGO DIGITAL Y CONSULTA',
    width: 2.6,
    height: 0.58,
    bgColor: '#14532d',
    accentColor: '#4ade80',
  });

  // --- MOSTRADOR DE PRÉSTAMO ---
  placeProp(
    createReceptionDesk({ width: 3.2, color: '#6b4226', topColor: '#3f2614', screenTheme: 'library' }),
    { x: -5.4, z: 6.0, rotationY: 0, group, colliders }
  );
  placeProp(createPottedPlant({ height: 1.35, potColor: '#78350f' }), { x: -8.8, z: 7.8, group, colliders });
  placeProp(createPottedPlant({ height: 1.35, potColor: '#78350f' }), { x: 8.8, z: 7.8, group, colliders });
  placeProp(createTrashBin({ color: '#78716c' }), { x: -2.4, z: 7.8, group, colliders });

  // --- GRAN SALA DE LECTURA CON MESAS Y LÁMPARAS VERDES ---
  const tableZs = [-1.4, 2.2];
  for (const tz of tableZs) {
    placeProp(createLibraryTable({ length: 3.6, withLamps: true }), {
      x: 0,
      z: tz,
      rotationY: 0,
      group,
      colliders,
    });
    for (const cx of [-1.0, 1.0]) {
      placeProp(createChair({ wood: true }), { x: cx, z: tz - 0.92, rotationY: Math.PI, group, collide: false });
      placeProp(createChair({ wood: true }), { x: cx, z: tz + 0.92, rotationY: 0, group, collide: false });
    }
  }

  // --- ESTANTERÍAS ALTAS DE LIBROS ---
  // Pared norte (sección Historia Local)
  placeProp(createTallBookshelf({ width: 2.6, height: 2.6, seed: 1 }), { x: -3.4, z: -8.55, group, colliders });
  placeProp(createTallBookshelf({ width: 2.8, height: 2.6, seed: 2 }), { x: 0, z: -8.55, group, colliders });
  placeProp(createTallBookshelf({ width: 2.6, height: 2.6, seed: 3 }), { x: 3.4, z: -8.55, group, colliders });

  // Pasillos laterales de estanterías doble cara (izquierda y derecha trasera)
  placeProp(createTallBookshelf({ width: 3.4, height: 2.4, seed: 5, doubleSided: true }), {
    x: -6.8,
    z: -4.2,
    rotationY: 0,
    group,
    colliders,
  });
  placeProp(createTallBookshelf({ width: 3.4, height: 2.4, seed: 7, doubleSided: true }), {
    x: -6.8,
    z: -0.6,
    rotationY: 0,
    group,
    colliders,
  });
  placeProp(createTallBookshelf({ width: 3.4, height: 2.4, seed: 9, doubleSided: true }), {
    x: 6.8,
    z: -4.2,
    rotationY: 0,
    group,
    colliders,
  });
  placeProp(createTallBookshelf({ width: 3.4, height: 2.4, seed: 11, doubleSided: true }), {
    x: 6.8,
    z: -0.6,
    rotationY: 0,
    group,
    colliders,
  });

  // --- RINCÓN DE ORDENADORES PÚBLICOS (Derecha frontal) ---
  const pcZs = [2.4, 4.4, 6.4];
  pcZs.forEach((pz, idx) => {
    placeProp(
      createComputerDesk({ screenTheme: 'library', header: `CATÁLOGO 0${idx + 1}`, woodColor: '#8d5b34' }),
      { x: 8.6, z: pz, rotationY: -Math.PI / 2, group, colliders }
    );
    placeProp(createChair({ color: '#14532d' }), {
      x: 7.75,
      z: pz,
      rotationY: -Math.PI / 2,
      group,
      collide: false,
    });
  });

  const wallClock = createWallClock();
  placeProp(wallClock, { x: -9.84, y: 2.8, z: 2.0, rotationY: Math.PI / 2, group, collide: false });

  // --- NPCs ---
  const npcs = [
    createInteriorNpc({
      id: 'library_librarian',
      name: 'Isabel (Bibliotecaria)',
      role: 'librarian',
      position: { x: -5.4, y: 0, z: 5.15 },
      rotationY: 0,
      dialogues: [
        '¡Hola! Bienvenido a la Biblioteca y Casa de la Cultura. Si buscas libros sobre Navalcarnero, están al fondo en la pared norte.',
        'Recuerda mantener un tono suave en la sala de lectura.',
      ],
      seed: 3,
    }),
    createInteriorNpc({
      id: 'library_reader_1',
      name: 'Diego (Lector)',
      role: 'citizen',
      position: { x: -1.0, y: 0, z: 3.08 },
      rotationY: Math.PI,
      pose: 'sitting',
      customColors: { top: '#1e40af', pants: '#334155' },
      dialogues: ['Estoy leyendo sobre la fundación de la villa en 1499. ¡Es fascinante!'],
      seed: 6,
    }),
    createInteriorNpc({
      id: 'library_reader_2',
      name: 'Nuria (Estudiante)',
      role: 'student',
      position: { x: 1.0, y: 0, z: -2.28 },
      rotationY: 0,
      pose: 'sitting',
      customColors: { top: '#047857', backpack: '#78350f' },
      dialogues: ['Con estas lámparas verdes y el silencio que hay aquí se estudia de maravilla.'],
      seed: 9,
    }),
    createInteriorNpc({
      id: 'library_reader_3',
      name: 'Manuel (Investigador)',
      role: 'citizen',
      position: { x: -1.0, y: 0, z: -0.52 },
      rotationY: Math.PI,
      pose: 'sitting',
      customColors: { top: '#78350f', pants: '#1c1917', glasses: true },
      dialogues: ['Consultando planos antiguos de las cuevas de vino de Navalcarnero.'],
      seed: 12,
    }),
  ];

  for (const npc of npcs) {
    group.add(npc.mesh);
  }

  // --- INTERACTUABLES ---
  let factIdx = 0;
  let recIdx = 0;
  let pcSearchIdx = 0;

  const pcSearches = [
    'Buscas "Navalcarnero" en el catálogo: 42 libros disponibles, 6 mapas históricos y el archivo fotográfico de la Plaza de Segovia.',
    'Consultas la agenda cultural: Exposición de pintura castellana este fin de semana y club de lectura el jueves a las 18:30.',
    'Abres la hemeroteca digital: encuentras una crónica de las fiestas patronales de septiembre con gran ambiente en las calles.',
  ];

  const interactables = [
    {
      id: 'library_local_history',
      label: 'Consultar estantería de Historia Local',
      position: { x: 0, y: 1.4, z: -7.5 },
      radius: 2.3,
      type: 'inspect',
      onInteract() {
        const fact = NAVALCARNERO_FACTS[factIdx % NAVALCARNERO_FACTS.length];
        factIdx++;
        return {
          title: 'Archivo Histórico de Navalcarnero',
          message: fact,
          action: 'history_fact_read',
        };
      },
    },
    {
      id: 'library_public_pc',
      label: 'Usar ordenador público',
      position: { x: 7.4, y: 1.1, z: 4.4 },
      radius: 2.1,
      type: 'computer',
      onInteract() {
        const res = pcSearches[pcSearchIdx % pcSearches.length];
        pcSearchIdx++;
        return {
          title: 'Ordenador Público · Catálogo',
          message: res,
          action: 'pc_used',
        };
      },
    },
    {
      id: 'library_ask_librarian',
      label: 'Pedir recomendación a Isabel',
      position: { x: -5.4, y: 1.3, z: 6.9 },
      radius: 2.2,
      type: 'npc',
      onInteract() {
        const rec = BOOK_RECOMMENDATIONS[recIdx % BOOK_RECOMMENDATIONS.length];
        recIdx++;
        return {
          title: 'Isabel (Bibliotecaria)',
          message: rec,
        };
      },
    },
  ];

  function update(dt, playerPos) {
    wallClock.update(dt);
    for (const npc of npcs) {
      npc.update(dt, playerPos);
    }
  }

  function dispose() {
    disposeObject3D(group);
  }

  return {
    id: 'library',
    title: options.title || 'Biblioteca / Casa de la Cultura',
    group,
    spawnPoint: { x: 0, y: 0, z: 7.4, rotationY: 0 },
    exitZone: { x: 0, z: 8.4, radius: 1.7, label: 'Salir a la calle' },
    colliders,
    npcs,
    interactables,
    backgroundColor: 0x2b1d12,
    update,
    dispose,
  };
}
