import * as THREE from 'three';
import {
  createPaintedWallTexture,
  createTileFloorTexture,
} from '../interiorTextures.js';
import { createRoomBuilder, disposeObject3D } from '../roomBuilder.js';
import {
  createChair,
  createComputerDesk,
  createJailCellFront,
  createNoticeBoard,
  createPottedPlant,
  createReceptionDesk,
  createTrashBin,
  createWaitingBench,
  createWallClock,
  placeProp,
} from '../propLibrary.js';
import { createInteriorNpc } from '../interiorNpcFactory.js';

const POLICE_INCIDENTS = [
  'PARTE 08:30 · Tráfico fluido en los accesos desde la A-5. Se recuerda respetar la zona peatonal de la Plaza de Segovia.',
  'PARTE 11:15 · Vecino reporta un coche aparcado en doble fila junto a la panadería por "dos minutitos de nada". Aviso resuelto.',
  'PARTE 14:00 · Dispositivo especial de vigilancia tranquila en parques y centros escolares a la hora de salida.',
  'PARTE 18:45 · Aviso divertido: un conductor ha intentado hacer un derrape en la rotonda creyendo que esto era GTA. ¡Moderen la velocidad!',
];

export function createPoliceStationInterior(options = {}) {
  const group = new THREE.Group();
  group.name = 'Interior_PoliceStation';
  const colliders = [];
  const builder = createRoomBuilder({ group, colliders });

  const width = 18;
  const depth = 16;
  const height = 3.6;

  // Suelo institucional gris-azulado y paredes oficiales con banda azul policía
  const floorTex = createTileFloorTexture({
    baseColor: '#d5dbe3',
    altColor: '#c7d0dc',
    groutColor: '#94a3b8',
    grid: 4,
    speckle: true,
    repeatX: 9,
    repeatY: 8,
  });
  const wallTex = createPaintedWallTexture({
    topColor: '#eef2f6',
    bottomColor: '#cbd5e1',
    stripeColor: '#1d4ed8',
    baseboardColor: '#0f172a',
    wainscotRatio: 0.34,
    repeatX: 4,
    repeatY: 1,
  });

  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.55 });
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.8 });

  builder.addFloor({ x: 0, z: 0, width, depth, material: floorMat });
  builder.addCeiling({ x: 0, z: 0, width, depth, height });

  builder.addOuterWalls({
    width,
    depth,
    height,
    material: wallMat,
    exitDoor: { side: 'south', offset: 0, width: 2.4 },
  });
  builder.addExitPortal({ x: 0, z: 8, width: 2.4, label: 'SALIDA' });

  // Muro entre hall de atención ciudadana (z > 1.8) y zona interna (z < 1.8)
  builder.addWall({
    x1: -9,
    z1: 1.8,
    x2: 9,
    z2: 1.8,
    height,
    material: wallMat,
    doors: [
      { offset: 7.4, width: 2.0, height: 2.4, frameColor: '#1e3a8a' }, // Acceso a despachos en x = -1.6
      { offset: 14.5, width: 1.8, height: 2.4, frameColor: '#334155' }, // Acceso a calabozos en x = +5.5
    ],
  });

  // Tabique separador entre despachos (x < 2.4) y zona de celdas (x > 2.4)
  builder.addWall({
    x1: 2.4,
    z1: -8,
    x2: 2.4,
    z2: 1.8,
    height,
    material: wallMat,
  });

  // Tabique interior entre Celda 1 y Celda 2 (al fondo de x: 2.4..9, z: -8..-4.2)
  builder.addWall({
    x1: 5.7,
    z1: -8,
    x2: 5.7,
    z2: -4.2,
    height,
    material: wallMat,
  });

  // Iluminación institucional neutra/fría
  builder.addLighting({
    ambientColor: '#f1f5f9',
    ambientIntensity: 0.58,
    hemiSky: '#f8fafc',
    hemiGround: '#64748b',
    hemiIntensity: 0.52,
    points: [
      { x: 0, y: 3.3, z: 5.0, color: '#f0f9ff', intensity: 1.45, distance: 12 },
      { x: -3.5, y: 3.3, z: -3.0, color: '#ffffff', intensity: 1.5, distance: 13 },
      { x: 5.7, y: 3.3, z: -1.5, color: '#e2e8f0', intensity: 1.3, distance: 11 },
      { x: 5.7, y: 3.3, z: -6.2, color: '#cbd5e1', intensity: 1.0, distance: 9 },
    ],
  });

  for (const [fx, fz] of [
    [0, 5.0], [-3.5, -3.0], [5.7, -1.6], [5.7, -6.0],
  ]) {
    builder.addCeilingFixture({ x: fx, z: fz, y: height - 0.04, width: 1.5, depth: 0.36 });
  }

  // Carteles oficiales
  builder.addWallSign({
    x: -4.2,
    y: 2.65,
    z: 1.96,
    title: 'POLICÍA LOCAL · NAVALCARNERO',
    subtitle: 'ATENCIÓN CIUDADANA 24H · EMERGENCIAS 112',
    width: 3.8,
    height: 0.72,
    bgColor: '#1e3a8a',
    accentColor: '#38bdf8',
  });
  builder.addWallSign({
    x: 5.7,
    y: 2.7,
    z: 1.96,
    title: 'ÁREA DE CUSTODIA',
    subtitle: 'SOLO PERSONAL AUTORIZADO',
    width: 2.4,
    height: 0.55,
    bgColor: '#334155',
    accentColor: '#f59e0b',
  });

  // --- HALL DE ATENCIÓN CIUDADANA ---
  placeProp(
    createReceptionDesk({ width: 3.2, color: '#1e293b', topColor: '#334155', screenTheme: 'police' }),
    { x: -4.6, z: 4.5, rotationY: 0, group, colliders }
  );
  placeProp(createWaitingBench({ seats: 3, color: '#1e3a8a' }), {
    x: 5.2,
    z: 5.2,
    rotationY: Math.PI,
    group,
    colliders,
  });
  placeProp(createPottedPlant({ height: 1.2, potColor: '#334155' }), { x: -8.1, z: 7.0, group, colliders });
  placeProp(createTrashBin({ color: '#1e293b' }), { x: 8.1, z: 7.0, group, colliders });

  // --- SALA DE DESPACHOS (Izquierda: x = -9..2.4, z = -8..1.8) ---
  const officeDesks = [
    { x: -6.2, z: -5.6, header: 'CENTRALITA 01' },
    { x: -1.4, z: -5.6, header: 'PATRULLAS GPS' },
    { x: -1.4, z: -2.2, header: 'ATESTADOS' },
  ];
  for (const d of officeDesks) {
    placeProp(
      createComputerDesk({ screenTheme: 'police', header: d.header, woodColor: '#475569' }),
      { x: d.x, z: d.z, rotationY: 0, group, colliders }
    );
    placeProp(createChair({ color: '#0f172a' }), {
      x: d.x,
      z: d.z + 0.68,
      rotationY: 0,
      group,
      collide: false,
    });
  }

  // Tablón de incidencias de Navalcarnero en pared oeste
  placeProp(
    createNoticeBoard({
      title: 'INCIDENCIAS NAVALCARNERO',
      notes: ['Control A-5', 'Plaza Segovia', 'Ronda Nocturna', 'Mercadillo', 'Tráfico Centro', 'Objetos Perdidos'],
      width: 2.4,
      height: 1.25,
    }),
    { x: -8.84, y: 1.78, z: -2.5, rotationY: Math.PI / 2, group, collide: false }
  );

  const wallClock = createWallClock();
  placeProp(wallClock, { x: -3.5, y: 2.6, z: -7.84, rotationY: 0, group, collide: false });

  // --- ZONA DE CELDAS (Derecha: x = 2.4..9, z = -8..1.8) ---
  // Dos frontales de barrotes cerrando las celdas
  placeProp(createJailCellFront({ width: 3.1, height: 3.2 }), {
    x: 4.05,
    z: -4.2,
    rotationY: 0,
    group,
    colliders,
  });
  placeProp(createJailCellFront({ width: 3.1, height: 3.2 }), {
    x: 7.35,
    z: -4.2,
    rotationY: 0,
    group,
    colliders,
  });

  // Bancos metálicos dentro de cada celda
  placeProp(createWaitingBench({ seats: 2, color: '#64748b' }), {
    x: 4.05,
    z: -7.1,
    rotationY: 0,
    group,
    colliders,
  });
  placeProp(createWaitingBench({ seats: 2, color: '#64748b' }), {
    x: 7.35,
    z: -7.1,
    rotationY: 0,
    group,
    colliders,
  });

  // --- NPCs ---
  const npcs = [
    createInteriorNpc({
      id: 'police_reception',
      name: 'Agente Carlos',
      role: 'police',
      position: { x: -4.6, y: 0, z: 3.65 },
      rotationY: 0,
      dialogues: [
        'Buenas, Policía Local de Navalcarnero. ¿En qué podemos ayudarle hoy?',
        'Si conduce por el centro histórico, recuerde respetar a los peatones.',
      ],
      seed: 2,
    }),
    createInteriorNpc({
      id: 'police_officer_board',
      name: 'Oficial Marta',
      role: 'police',
      position: { x: -7.2, y: 0, z: -2.4 },
      rotationY: Math.PI / 2,
      dialogues: [
        'Estoy revisando el parte de incidencias de Navalcarnero. Por suerte hoy reina la calma en el municipio.',
      ],
      seed: 6,
    }),
    createInteriorNpc({
      id: 'police_patrol',
      name: 'Agente Rubén',
      role: 'police',
      position: { x: 5.5, y: 0, z: -1.8 },
      patrolWaypoints: [
        { x: 4.0, z: -2.4 },
        { x: 7.2, z: -2.4 },
      ],
      walkSpeed: 0.85,
      dialogues: ['Zona de custodia vacía y sin novedades. Mejor que siga así.'],
      seed: 9,
    }),
  ];

  for (const npc of npcs) {
    group.add(npc.mesh);
  }

  // --- INTERACTUABLES ---
  let incidentIdx = 0;

  const interactables = [
    {
      id: 'police_incident_board',
      label: 'Revisar tablón de incidencias',
      position: { x: -7.9, y: 1.5, z: -2.5 },
      radius: 2.1,
      type: 'inspect',
      onInteract() {
        const report = POLICE_INCIDENTS[incidentIdx % POLICE_INCIDENTS.length];
        incidentIdx++;
        return {
          title: 'Tablón de Incidencias · Navalcarnero',
          message: report,
          action: 'incident_read',
        };
      },
    },
    {
      id: 'police_talk_guard',
      label: 'Hablar con el Agente Carlos',
      position: { x: -4.6, y: 1.3, z: 5.3 },
      radius: 2.2,
      type: 'npc',
      onInteract() {
        return {
          title: 'Agente Carlos (Guardia)',
          message: '"Todo en orden en Navalcarnero. Si ves algún coche mal aparcado o necesitas indicaciones hacia la Plaza de Segovia, cuenta con nosotros."',
        };
      },
    },
    {
      id: 'police_inspect_cells',
      label: 'Inspeccionar las celdas',
      position: { x: 5.7, y: 1.3, z: -3.4 },
      radius: 2.3,
      type: 'inspect',
      onInteract() {
        return {
          title: 'Celdas de Custodia',
          message: 'Ambas celdas están impecables y completamente vacías. Mejor quedarse de este lado de los barrotes y conducir con prudencia por la villa.',
          action: 'cells_inspected',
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
    id: 'police_station',
    title: options.title || 'Comisaría de Policía Local',
    group,
    spawnPoint: { x: 0, y: 0, z: 6.4, rotationY: 0 },
    exitZone: { x: 0, z: 7.4, radius: 1.7, label: 'Salir a la calle' },
    colliders,
    npcs,
    interactables,
    backgroundColor: 0x1e293b,
    update,
    dispose,
  };
}
