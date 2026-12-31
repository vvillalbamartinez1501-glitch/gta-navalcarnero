import * as THREE from 'three';
import {
  createMarbleFloorTexture,
  createPaintedWallTexture,
} from '../interiorTextures.js';
import { createRoomBuilder, disposeObject3D } from '../roomBuilder.js';
import {
  createChair,
  createComputerDesk,
  createMedicalExamTable,
  createMedicineCabinet,
  createPottedPlant,
  createQueueDisplay,
  createReceptionDesk,
  createTicketDispenser,
  createTrashBin,
  createWaitingBench,
  createWallClock,
  placeProp,
} from '../propLibrary.js';
import { createInteriorNpc } from '../interiorNpcFactory.js';

const HEALTH_TIPS = [
  'CAMPAÑA DE SALUD NAVALCARNERO: Camina al menos 30 minutos al día por el Parque Histórico o las calles peatonales del centro.',
  'HIDRATACIÓN Y DESCANSO: Bebe agua con frecuencia, especialmente en los veranos calurosos del sur de Madrid.',
  'PREVENCIÓN: Recuerda revisar tu calendario de vacunación y acudir a tu revisión periódica de enfermería.',
];

export function createHealthCenterInterior(options = {}) {
  const group = new THREE.Group();
  group.name = 'Interior_HealthCenter';
  const colliders = [];
  const builder = createRoomBuilder({ group, colliders });

  const width = 18;
  const depth = 16;
  const height = 3.5;

  // Suelo limpio de terrazo/mármol sanitario y paredes blanco-azuladas
  const floorTex = createMarbleFloorTexture({
    baseColor: '#edf3f7',
    veinColor: '#c3d5e2',
    groutColor: '#cbd5e1',
    repeatX: 9,
    repeatY: 8,
  });
  const wallTex = createPaintedWallTexture({
    topColor: '#f8fafc',
    bottomColor: '#bae6fd',
    stripeColor: '#0284c7',
    baseboardColor: '#334155',
    wainscotRatio: 0.32,
    repeatX: 4,
    repeatY: 1,
  });

  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.42 });
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.8 });

  builder.addFloor({ x: 0, z: 0, width, depth, material: floorMat });
  builder.addCeiling({ x: 0, z: 0, width, depth, height });

  // Perímetro con salida al sur (z = +8)
  builder.addOuterWalls({
    width,
    depth,
    height,
    material: wallMat,
    exitDoor: { side: 'south', offset: 0, width: 2.4 },
  });
  builder.addExitPortal({ x: 0, z: 8, width: 2.4, label: 'SALIDA' });

  // Muro entre sala de espera (z > 0.4) y pasillo de consultas (z < 0.4) con paso amplio central
  builder.addWall({
    x1: -9,
    z1: 0.4,
    x2: 9,
    z2: 0.4,
    height,
    material: wallMat,
    doors: [{ offset: 9, width: 2.6, height: 2.45, frameColor: '#0369a1' }],
  });

  // Muro de acceso a las 2 consultas médicas (z = -2.0)
  builder.addWall({
    x1: -9,
    z1: -2.0,
    x2: 9,
    z2: -2.0,
    height,
    material: wallMat,
    doors: [
      { offset: 4.5, width: 1.7, height: 2.35, frameColor: '#0369a1' }, // Consulta 1 en x = -4.5
      { offset: 13.5, width: 1.7, height: 2.35, frameColor: '#0369a1' }, // Consulta 2 en x = +4.5
    ],
  });

  // Tabique divisor entre Consulta 1 y Consulta 2
  builder.addWall({
    x1: 0,
    z1: -8,
    x2: 0,
    z2: -2.0,
    height,
    material: wallMat,
  });

  // Iluminación sanitaria clara y serena
  builder.addLighting({
    ambientColor: '#f8fafc',
    ambientIntensity: 0.65,
    hemiSky: '#ffffff',
    hemiGround: '#cbd5e1',
    hemiIntensity: 0.55,
    points: [
      { x: -4.2, y: 3.2, z: 4.6, color: '#f0f9ff', intensity: 1.4, distance: 12 },
      { x: 4.2, y: 3.2, z: 4.6, color: '#f0f9ff', intensity: 1.4, distance: 12 },
      { x: 0, y: 3.2, z: -0.8, color: '#e0f2fe', intensity: 1.2, distance: 10 },
      { x: -4.5, y: 3.2, z: -5.0, color: '#ffffff', intensity: 1.5, distance: 12 },
      { x: 4.5, y: 3.2, z: -5.0, color: '#ffffff', intensity: 1.5, distance: 12 },
    ],
  });

  for (const [fx, fz] of [
    [-4.2, 4.5], [4.2, 4.5], [0, -0.8], [-4.5, -5.0], [4.5, -5.0],
  ]) {
    builder.addCeilingFixture({ x: fx, z: fz, y: height - 0.04, width: 1.5, depth: 0.36 });
  }

  // --- RECEPCIÓN Y SALA DE ESPERA ---
  placeProp(
    createReceptionDesk({ width: 3.2, color: '#f1f5f9', topColor: '#0284c7', screenTheme: 'medical' }),
    { x: -5.4, z: 4.2, rotationY: 0, group, colliders }
  );

  // Máquina de turnos y pantalla LED dinámica
  let currentTicketNum = 14;
  placeProp(createTicketDispenser(), { x: -2.3, z: 6.2, rotationY: 0.35, group, colliders });
  const queueDisplay = createQueueDisplay({ ticketCode: 'A-014', roomLabel: 'CONSULTA 1' });
  placeProp(queueDisplay, { x: 4.6, y: 2.35, z: 0.58, rotationY: 0, group, collide: false });

  // Bancos de sala de espera
  placeProp(createWaitingBench({ seats: 4, color: '#0284c7' }), {
    x: 4.6,
    z: 3.0,
    rotationY: 0,
    group,
    colliders,
  });
  placeProp(createWaitingBench({ seats: 4, color: '#0284c7' }), {
    x: 4.6,
    z: 5.4,
    rotationY: Math.PI,
    group,
    colliders,
  });

  // Cartel de salud en pared este
  builder.addWallSign({
    x: 8.84,
    y: 1.85,
    z: 4.2,
    rotationY: -Math.PI / 2,
    title: 'CONSEJOS DE SALUD',
    subtitle: 'PREVENCIÓN · HIDRATACIÓN · VIDA ACTIVA',
    width: 2.3,
    height: 1.05,
    bgColor: '#0369a1',
    accentColor: '#22c55e',
  });

  builder.addWallSign({
    x: -4.5,
    y: 2.75,
    z: -1.84,
    title: 'CONSULTA 1 · MEDICINA GENERAL',
    width: 2.4,
    height: 0.45,
    bgColor: '#0f172a',
    accentColor: '#38bdf8',
  });
  builder.addWallSign({
    x: 4.5,
    y: 2.75,
    z: -1.84,
    title: 'CONSULTA 2 · ENFERMERÍA',
    width: 2.4,
    height: 0.45,
    bgColor: '#0f172a',
    accentColor: '#10b981',
  });

  placeProp(createPottedPlant({ height: 1.2 }), { x: -8.1, z: 7.0, group, colliders });
  placeProp(createPottedPlant({ height: 1.2 }), { x: 8.1, z: 7.0, group, colliders });
  placeProp(createTrashBin({ color: '#0284c7' }), { x: -1.6, z: 7.2, group, colliders });

  // --- CONSULTA 1: MEDICINA GENERAL (Izquierda: x = -9..0, z = -8..-2) ---
  placeProp(createMedicalExamTable(), { x: -7.2, z: -6.4, rotationY: 0, group, colliders });
  placeProp(createMedicineCabinet(), { x: -8.4, z: -3.5, rotationY: Math.PI / 2, group, colliders });
  placeProp(
    createComputerDesk({ screenTheme: 'medical', header: 'HISTORIAL CLÍNICO', woodColor: '#e2e8f0' }),
    { x: -2.6, z: -5.4, rotationY: -Math.PI / 2, group, colliders }
  );
  placeProp(createChair({ color: '#0369a1' }), { x: -1.9, z: -5.4, rotationY: -Math.PI / 2, group, colliders });
  placeProp(createChair({ color: '#475569' }), { x: -3.5, z: -5.4, rotationY: Math.PI / 2, group, colliders });

  // --- CONSULTA 2: ENFERMERÍA (Derecha: x = 0..9, z = -8..-2) ---
  placeProp(createMedicalExamTable(), { x: 6.8, z: -6.4, rotationY: 0, group, colliders });
  placeProp(createMedicineCabinet(), { x: 8.35, z: -3.6, rotationY: -Math.PI / 2, group, colliders });
  placeProp(
    createComputerDesk({ screenTheme: 'medical', header: 'ENFERMERÍA', woodColor: '#e2e8f0' }),
    { x: 2.5, z: -5.4, rotationY: Math.PI / 2, group, colliders }
  );
  placeProp(createTrashBin({ color: '#ef4444' }), { x: 8.2, z: -7.2, group, colliders });

  const wallClock = createWallClock();
  placeProp(wallClock, { x: -4.5, y: 2.55, z: -7.84, rotationY: 0, group, collide: false });

  // --- NPCs ---
  const npcs = [
    createInteriorNpc({
      id: 'health_receptionist',
      name: 'Clara (Recepción)',
      role: 'receptionist',
      position: { x: -5.4, y: 0, z: 3.35 },
      rotationY: 0,
      dialogues: [
        'Buenos días, bienvenido al Centro de Salud de Navalcarnero. Saca tu ticket en la máquina azul y espera tu turno.',
        'La Consulta 1 es de Medicina General y la Consulta 2 de Enfermería.',
      ],
      seed: 2,
    }),
    createInteriorNpc({
      id: 'health_doctor',
      name: 'Dr. Álvaro',
      role: 'doctor',
      position: { x: -4.5, y: 0, z: -5.2 },
      rotationY: 0,
      dialogues: [
        '¡Adelante! Pasa a la consulta. Si quieres te hago un chequeo rápido para comprobar que estás al 100%.',
      ],
      seed: 5,
    }),
    createInteriorNpc({
      id: 'health_nurse',
      name: 'Laura (Enfermera)',
      role: 'doctor',
      position: { x: 3.8, y: 0, z: -5.2 },
      rotationY: 0,
      customColors: { top: '#0d9488', accent: '#ccfbf1', pants: '#115e59' },
      dialogues: ['Hola, en enfermería hacemos curas, tensión y vacunaciones. ¡Todo en orden por hoy!'],
      seed: 7,
    }),
    createInteriorNpc({
      id: 'health_patient_1',
      name: 'Antonio (Paciente)',
      role: 'citizen',
      position: { x: 3.7, y: 0, z: 3.05 },
      rotationY: 0,
      pose: 'sitting',
      customColors: { top: '#475569', pants: '#1e293b' },
      dialogues: ['Llevo el turno A-013, ya me toca enseguida. Aquí atienden muy bien.'],
      seed: 11,
    }),
    createInteriorNpc({
      id: 'health_patient_2',
      name: 'Rosa (Paciente)',
      role: 'citizen',
      position: { x: 5.2, y: 0, z: 5.35 },
      rotationY: Math.PI,
      pose: 'sitting',
      customColors: { top: '#9333ea', pants: '#334155' },
      dialogues: ['Vengo a recoger los resultados de la analítica. ¡Qué moderna la pantalla de turnos!'],
      seed: 13,
    }),
  ];

  for (const npc of npcs) {
    group.add(npc.mesh);
  }

  // --- INTERACTUABLES ---
  let tipIndex = 0;

  const interactables = [
    {
      id: 'health_ticket_machine',
      label: 'Sacar ticket de turno',
      position: { x: -2.3, y: 1.1, z: 6.2 },
      radius: 1.9,
      type: 'machine',
      onInteract() {
        currentTicketNum++;
        const code = `A-${String(currentTicketNum).padStart(3, '0')}`;
        const room = currentTicketNum % 2 === 0 ? 'CONSULTA 1' : 'CONSULTA 2';
        queueDisplay.updateScreen(code, room, 'SU TURNO');
        return {
          title: `Ticket ${code}`,
          message: `La máquina imprime tu turno: ${code} (${room}). La pantalla de la sala de espera se actualiza al instante.`,
          action: 'ticket_issued',
        };
      },
    },
    {
      id: 'health_doctor_checkup',
      label: 'Hablar con el Dr. Álvaro (Chequeo)',
      position: { x: -4.5, y: 1.3, z: -5.2 },
      radius: 2.2,
      type: 'npc',
      onInteract() {
        return {
          title: 'Chequeo Completo · Dr. Álvaro',
          message: 'El Dr. Álvaro te toma la tensión y te ausculta: "¡Pulsaciones perfectas y energía al 100%! Estás como un roble para seguir recorriendo Navalcarnero."',
          action: 'full_checkup',
        };
      },
    },
    {
      id: 'health_poster',
      label: 'Leer cartel de salud',
      position: { x: 8.1, y: 1.6, z: 4.2 },
      radius: 2.0,
      type: 'inspect',
      onInteract() {
        const msg = HEALTH_TIPS[tipIndex % HEALTH_TIPS.length];
        tipIndex++;
        return {
          title: 'Cartel Informativo de Salud',
          message: msg,
        };
      },
    },
    {
      id: 'health_reception',
      label: 'Consultar en recepción',
      position: { x: -5.4, y: 1.2, z: 5.0 },
      radius: 2.1,
      type: 'npc',
      onInteract() {
        return {
          title: 'Clara (Recepción)',
          message: 'Recuerda sacar tu número en el dispensador de turnos y pasar al fondo para ver al Dr. Álvaro en la Consulta 1.',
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
    id: 'health_center',
    title: options.title || 'Centro de Salud de Navalcarnero',
    group,
    spawnPoint: { x: 0, y: 0, z: 6.4, rotationY: 0 },
    exitZone: { x: 0, z: 7.4, radius: 1.7, label: 'Salir a la calle' },
    colliders,
    npcs,
    interactables,
    backgroundColor: 0xe0f2fe,
    update,
    dispose,
  };
}
