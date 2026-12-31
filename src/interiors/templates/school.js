import * as THREE from 'three';
import {
  createPaintedWallTexture,
  createTileFloorTexture,
} from '../interiorTextures.js';
import { createRoomBuilder, disposeObject3D } from '../roomBuilder.js';
import {
  createChair,
  createChalkboard,
  createComputerDesk,
  createLockerBank,
  createNoticeBoard,
  createPottedPlant,
  createReceptionDesk,
  createSchoolBell,
  createSchoolDesk,
  createTeacherDesk,
  createTrashBin,
  createWallClock,
  placeProp,
} from '../propLibrary.js';
import { createInteriorNpc } from '../interiorNpcFactory.js';

const CHALKBOARD_STATES = [
  {
    title: 'HISTORIA DE NAVALCARNERO',
    lines: ['1499 · Fundación de la Villa Real', '1649 · Bodas de Felipe IV y Mariana', 'Tema 4: Patrimonio y Plaza de Segovia'],
  },
  {
    title: 'MATEMÁTICAS · 4º ESO',
    lines: ['f(x) = x² - 5x + 6 = (x-2)(x-3)', 'Examen el viernes a 2ª hora', '¡No olvidéis la calculadora!'],
  },
  {
    title: '¡MENSAJE DEL VISITANTE!',
    lines: ['"Estuve aquí explorando Navalcarnero"', 'Recreo extendido +10 minutos (ojalá)', 'Firmado: Un vecino ilustre'],
  },
];

export function createSchoolInterior(options = {}) {
  const group = new THREE.Group();
  group.name = 'Interior_School';
  const colliders = [];
  const builder = createRoomBuilder({ group, colliders });

  const width = 20;
  const depth = 16;
  const height = 3.6;

  // Materiales de suelo y paredes
  const floorTex = createTileFloorTexture({
    baseColor: '#dfd9cc',
    altColor: '#d4cebf',
    groutColor: '#a6a093',
    grid: 4,
    speckle: true,
    repeatX: 10,
    repeatY: 8,
  });
  const wallTex = createPaintedWallTexture({
    topColor: '#f5f1e6',
    bottomColor: '#b8d4c8',
    stripeColor: '#6fa08f',
    baseboardColor: '#4b5563',
    repeatX: 4,
    repeatY: 1,
  });

  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.78 });
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.85 });

  builder.addFloor({ x: 0, z: 0, width, depth, material: floorMat });
  builder.addCeiling({ x: 0, z: 0, width, depth, height });

  // Muros exteriores con puerta de salida al sur (z = +8)
  builder.addOuterWalls({
    width,
    depth,
    height,
    material: wallMat,
    exitDoor: { side: 'south', offset: 0, width: 2.4 },
  });
  builder.addExitPortal({ x: 0, z: 8, width: 2.4, label: 'SALIDA PATIO' });

  // Muro separador entre pasillo (z > -0.5) y las 2 aulas (z < -0.5), con 2 puertas
  builder.addWall({
    x1: -10,
    z1: -0.5,
    x2: 10,
    z2: -0.5,
    height,
    material: wallMat,
    doors: [
      { offset: 7.4, width: 1.9, height: 2.35, frameColor: '#7c4d27' }, // Aula 1 en x = -2.6
      { offset: 12.6, width: 1.9, height: 2.35, frameColor: '#7c4d27' }, // Aula 2 en x = +2.6
    ],
  });

  // Tabique central entre Aula 1 (izquierda) y Aula 2 (derecha)
  builder.addWall({
    x1: 0,
    z1: -8,
    x2: 0,
    z2: -0.5,
    height,
    material: wallMat,
  });

  // Tabiques cortos que enmarcan el vestíbulo de entrada
  builder.addWall({
    x1: -10,
    z1: 3.2,
    x2: -4.2,
    z2: 3.2,
    height,
    material: wallMat,
  });
  builder.addWall({
    x1: 4.2,
    z1: 3.2,
    x2: 10,
    z2: 3.2,
    height,
    material: wallMat,
  });

  // Iluminación escolar brillante y limpia
  builder.addLighting({
    ambientColor: '#fffbeb',
    ambientIntensity: 0.62,
    hemiSky: '#f8fafc',
    hemiGround: '#cbd5e1',
    hemiIntensity: 0.55,
    points: [
      { x: 0, y: 3.3, z: 5.5, color: '#fff7ed', intensity: 1.4, distance: 12 },
      { x: -5, y: 3.3, z: 1.4, color: '#f0f9ff', intensity: 1.25, distance: 12 },
      { x: 5, y: 3.3, z: 1.4, color: '#f0f9ff', intensity: 1.25, distance: 12 },
      { x: -5, y: 3.3, z: -4.2, color: '#f8fafc', intensity: 1.6, distance: 13 },
      { x: 5, y: 3.3, z: -4.2, color: '#e0f2fe', intensity: 1.6, distance: 13 },
    ],
  });

  // Luminarias de techo
  for (const [fx, fz] of [
    [0, 5.4], [-5.2, 1.4], [5.2, 1.4],
    [-5.2, -4.4], [5.2, -4.4],
  ]) {
    builder.addCeilingFixture({ x: fx, z: fz, y: height - 0.04, width: 1.6, depth: 0.38 });
  }

  // Carteles de orientación
  builder.addWallSign({
    x: 0,
    y: 2.85,
    z: -0.34,
    title: options.title || 'COLEGIO / INSTITUTO NAVALCARNERO',
    subtitle: 'AULA 1: GENERAL  ←   |   →  AULA 2: INFORMÁTICA',
    width: 3.6,
    height: 0.72,
    bgColor: '#1e3a5f',
    accentColor: '#f59e0b',
  });

  // --- VESTÍBULO Y CONSERJERÍA ---
  placeProp(
    createReceptionDesk({ width: 2.6, color: '#e7e5e4', topColor: '#7c4d27', screenTheme: 'school' }),
    { x: -2.4, z: 5.5, rotationY: Math.PI * 0.5, group, colliders }
  );
  placeProp(createPottedPlant({ height: 1.25 }), { x: 3.4, z: 6.8, group, colliders });
  placeProp(createTrashBin({ color: '#3b82f6' }), { x: 3.4, z: 4.4, group, colliders });

  // Timbre escolar en pared este del vestíbulo
  const schoolBell = createSchoolBell();
  placeProp(schoolBell, { x: 2.6, y: 2.05, z: 7.82, rotationY: Math.PI, group, collide: false });

  // --- PASILLO CON TAQUILLAS ---
  placeProp(createLockerBank({ count: 6, color: '#2563eb' }), {
    x: -7.1,
    z: 2.82,
    rotationY: Math.PI,
    group,
    colliders,
  });
  placeProp(createLockerBank({ count: 6, color: '#2563eb' }), {
    x: 7.1,
    z: 2.82,
    rotationY: Math.PI,
    group,
    colliders,
  });
  placeProp(
    createNoticeBoard({
      title: 'TABLÓN ESCOLAR',
      notes: ['Excursión Segovia', 'Club Ajedrez', 'Menú Comedor', 'Horarios ESO', 'Biblioteca 16h', 'Torneo Fútbol'],
      width: 2.1,
      height: 1.15,
    }),
    { x: -9.82, y: 1.75, z: 1.35, rotationY: Math.PI / 2, group, collide: false }
  );

  // --- AULA 1: CLASE GENERAL (Izquierda: x = -10..0, z = -8..-0.5) ---
  let chalkStateIdx = 0;
  const chalkboard = createChalkboard(CHALKBOARD_STATES[0]);
  placeProp(chalkboard, { x: -5.2, y: 1.75, z: -7.84, rotationY: 0, group, collide: false });

  const wallClock = createWallClock();
  placeProp(wallClock, { x: -1.6, y: 2.55, z: -7.84, rotationY: 0, group, collide: false });

  placeProp(createTeacherDesk(), { x: -7.4, z: -6.3, rotationY: 0, group, colliders });
  placeProp(createChair({ color: '#1e293b' }), { x: -7.4, z: -7.05, rotationY: Math.PI, group, colliders });
  placeProp(createTrashBin(), { x: -9.3, z: -7.2, group, colliders });

  // 6 pupitres con sillas (2 filas x 3 columnas)
  const deskCols = [-7.8, -5.4, -3.0];
  const deskRows = [-4.3, -2.5];
  for (const dz of deskRows) {
    for (const dx of deskCols) {
      placeProp(createSchoolDesk(), { x: dx, z: dz, rotationY: 0, group, colliders });
      placeProp(createChair({ color: '#2563eb' }), { x: dx, z: dz + 0.62, rotationY: 0, group, collide: false });
    }
  }

  // --- AULA 2: LABORATORIO / INFORMÁTICA (Derecha: x = 0..10, z = -8..-0.5) ---
  const labBoard = createChalkboard({
    title: 'AULA DE INFORMÁTICA',
    lines: ['Práctica 3: Robótica y Web 3D', 'Guardar cambios antes de apagar', 'Normas: Prohibido comer junto al PC'],
    width: 2.8,
    height: 1.2,
  });
  placeProp(labBoard, { x: 5.2, y: 1.75, z: -7.84, rotationY: 0, group, collide: false });

  const pcPositions = [
    { x: 2.8, z: -5.2 },
    { x: 6.4, z: -5.2 },
    { x: 2.8, z: -2.8 },
    { x: 6.4, z: -2.8 },
  ];
  pcPositions.forEach((pos, idx) => {
    placeProp(
      createComputerDesk({ screenTheme: 'school', header: `LAB PC-0${idx + 1}`, woodColor: '#cbd5e1' }),
      { x: pos.x, z: pos.z, rotationY: 0, group, colliders }
    );
    placeProp(createChair({ color: '#0f172a' }), {
      x: pos.x,
      z: pos.z + 0.68,
      rotationY: 0,
      group,
      collide: false,
    });
  });
  placeProp(createPottedPlant({ height: 1.0 }), { x: 9.1, z: -7.1, group, colliders });

  // --- NPCs ---
  const npcs = [
    createInteriorNpc({
      id: 'school_janitor',
      name: 'Paco (Conserje)',
      role: 'janitor',
      position: { x: -3.2, y: 0, z: 5.5 },
      rotationY: Math.PI / 2,
      dialogues: [
        '¡Buenas! Soy Paco, el conserje. Si necesitas una fotocopia o las llaves del gimnasio, aquí estoy.',
        'Recuerda no tocar el timbre antes de hora... ¡que los chavales salen corriendo en estampida!',
      ],
      seed: 2,
    }),
    createInteriorNpc({
      id: 'school_teacher',
      name: 'Prof. Elena',
      role: 'teacher',
      position: { x: -5.2, y: 0, z: -6.5 },
      rotationY: 0,
      dialogues: [
        '¡Bienvenido a clase! Hoy estamos repasando la historia de Navalcarnero y sus bodas reales de 1649.',
        'Si te apetece, puedes acercarte a la pizarra para repasar las notas o escribir algo.',
      ],
      seed: 4,
    }),
    createInteriorNpc({
      id: 'school_student_1',
      name: 'Lucía (Alumna)',
      role: 'student',
      position: { x: -5.4, y: 0, z: -3.72 },
      rotationY: Math.PI,
      pose: 'sitting',
      customColors: { top: '#e11d48', backpack: '#facc15' },
      dialogues: ['Shhh, ¡que nos entra este tema en el examen del viernes!'],
      seed: 5,
    }),
    createInteriorNpc({
      id: 'school_student_2',
      name: 'Mateo (Alumno)',
      role: 'student',
      position: { x: -3.0, y: 0, z: -1.92 },
      rotationY: Math.PI,
      pose: 'sitting',
      customColors: { top: '#059669', backpack: '#38bdf8' },
      dialogues: ['¿Has visto el aula de informática? ¡Estamos probando gráficos 3D en el navegador!'],
      seed: 8,
    }),
    createInteriorNpc({
      id: 'school_student_lab',
      name: 'Sofía (Informática)',
      role: 'student',
      position: { x: 6.4, y: 0, z: -4.55 },
      rotationY: Math.PI,
      pose: 'sitting',
      customColors: { top: '#7c3aed', backpack: '#f97316' },
      dialogues: ['Estoy depurando un proyecto de mapas de Navalcarnero. ¡60 FPS constantes!'],
      seed: 9,
    }),
    createInteriorNpc({
      id: 'school_student_hall',
      name: 'Hugo (Pasillo)',
      role: 'student',
      position: { x: -4.5, y: 0, z: 1.2 },
      patrolWaypoints: [
        { x: -6.5, z: 1.2 },
        { x: 6.5, z: 1.2 },
      ],
      walkSpeed: 1.25,
      customColors: { top: '#ea580c', backpack: '#1e293b' },
      dialogues: ['Voy a buscar el libro de matemáticas a mi taquilla antes de que suene el timbre.'],
      seed: 11,
    }),
  ];

  for (const npc of npcs) {
    group.add(npc.mesh);
  }

  // --- INTERACTUABLES ---
  let lockerChecks = 0;
  const lockerFindings = [
    'Abres la taquilla nº 14: hay un bocadillo de tortilla envuelto en aluminio, un balón desinflado y apuntes de Historia.',
    'En la taquilla nº 15 encuentras una calculadora científica con la frase "Suerte en el examen" y cromos antiguos.',
    'La taquilla nº 16 está impecablemente ordenada con libros de la biblioteca municipal de Navalcarnero.',
  ];

  const interactables = [
    {
      id: 'school_chalkboard',
      label: 'Leer / escribir en la pizarra',
      position: { x: -5.2, y: 1.5, z: -7.1 },
      radius: 2.2,
      type: 'object',
      onInteract() {
        chalkStateIdx = (chalkStateIdx + 1) % CHALKBOARD_STATES.length;
        const next = CHALKBOARD_STATES[chalkStateIdx];
        chalkboard.redraw(next.title, next.lines);
        return {
          title: 'Pizarra del Aula 1',
          message: `Actualizas la pizarra: "${next.title}". ${next.lines[0]}.`,
          action: 'chalkboard_updated',
        };
      },
    },
    {
      id: 'school_lockers',
      label: 'Inspeccionar taquillas',
      position: { x: -7.1, y: 1.2, z: 2.2 },
      radius: 2.0,
      type: 'inspect',
      onInteract() {
        const msg = lockerFindings[lockerChecks % lockerFindings.length];
        lockerChecks++;
        return {
          title: 'Taquillas del Pasillo',
          message: msg,
        };
      },
    },
    {
      id: 'school_bell',
      label: 'Tocar el timbre escolar',
      position: { x: 2.6, y: 1.6, z: 7.2 },
      radius: 1.9,
      type: 'trigger',
      onInteract() {
        schoolBell.triggerRing();
        return {
          title: '¡RRRIING! Timbre Escolar',
          message: 'El timbre retumba por todo el pasillo. Paco el conserje te mira arqueando una ceja: "¡Eh, que todavía faltan diez minutos para el recreo!"',
          action: 'school_bell_rung',
        };
      },
    },
    {
      id: 'school_talk_teacher',
      label: 'Hablar con la Prof. Elena',
      position: { x: -5.2, y: 1.4, z: -6.5 },
      radius: 2.0,
      type: 'npc',
      onInteract() {
        return {
          title: 'Prof. Elena',
          message: '¡Qué alegría recibir visitas! En Navalcarnero valoramos mucho la cultura. Pásate por el aula de informática si quieres ver lo que programan los alumnos.',
        };
      },
    },
    {
      id: 'school_talk_janitor',
      label: 'Hablar con Paco (Conserje)',
      position: { x: -2.0, y: 1.4, z: 5.5 },
      radius: 2.1,
      type: 'npc',
      onInteract() {
        return {
          title: 'Paco (Conserje)',
          message: 'Todo tranquilo por el centro hoy. Si ves alguna taquilla abierta o tocas el timbre, avísame antes de que salga dirección.',
        };
      },
    },
  ];

  function update(dt, playerPos) {
    wallClock.update(dt);
    schoolBell.update(dt);
    for (const npc of npcs) {
      npc.update(dt, playerPos);
    }
  }

  function dispose() {
    disposeObject3D(group);
  }

  return {
    id: 'school',
    title: options.title || 'Colegio / Instituto de Navalcarnero',
    group,
    spawnPoint: { x: 0, y: 0, z: 6.4, rotationY: 0 },
    exitZone: { x: 0, z: 7.5, radius: 1.7, label: 'Salir a la calle' },
    colliders,
    npcs,
    interactables,
    backgroundColor: 0xdbeafe,
    update,
    dispose,
  };
}
