import * as THREE from 'three';
import { createInteriorScene, normalizeInteriorType } from '../interiors/interiorRegistry.js';

/**
 * Sistema modular de interiores con máquina de estados ('exterior' <-> 'interior').
 *
 * - Usa una escena Three.js independiente para el interior (pausando y ocultando la ciudad exterior).
 * - Transición rápida de fundido a negro (#transition-fade) sin recargar la página ni perder
 *   la posición del coche o del jugador en el exterior.
 * - Incluye 3 plantillas escalables:
 *    1. "ayuntamiento" (recepción municipal con suelo de baldosa, mostrador, bancos y escudo)
 *    2. "taberna" (bodega/taberna tradicional con barra, barriles, mesas de madera y luz cálida tenue)
 *    3. "generic" (interior genérico de respaldo para futuros locales)
 */

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function createCheckeredTileTexture(c1, c2, repeatX = 7, repeatY = 6) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = c1;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = c2;
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillRect(64, 64, 64, 64);
  ctx.strokeStyle = 'rgba(0,0,0,0.08)';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, 64, 64);
  ctx.strokeRect(64, 64, 64, 64);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWoodPlankTexture(baseColor, grainColor, repeatX = 5, repeatY = 5) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = grainColor;
  ctx.lineWidth = 2;
  for (let y = 0; y < 256; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(0,0,0,0.06)';
  for (let i = 0; i < 18; i++) {
    ctx.fillRect(Math.random() * 220, Math.random() * 240, 36, 4);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCrestTexture(title = 'VILLA REAL DE NAVALCARNERO') {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');

  // Fondo burdeos real
  ctx.fillStyle = '#4a1220';
  ctx.fillRect(0, 0, 256, 320);

  // Marco dorado
  ctx.strokeStyle = '#d4a137';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 236, 300);

  // Escudo central
  ctx.fillStyle = '#b91c1c';
  ctx.beginPath();
  ctx.moveTo(76, 86);
  ctx.lineTo(180, 86);
  ctx.lineTo(180, 178);
  ctx.quadraticCurveTo(128, 224, 76, 178);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#f5c542';
  ctx.lineWidth = 5;
  ctx.stroke();

  // Corona estilizada
  ctx.fillStyle = '#f5c542';
  ctx.fillRect(92, 62, 72, 18);
  ctx.beginPath();
  ctx.moveTo(92, 62);
  ctx.lineTo(106, 42);
  ctx.lineTo(128, 58);
  ctx.lineTo(150, 42);
  ctx.lineTo(164, 62);
  ctx.fill();

  // Cruz / detalle heráldico
  ctx.fillStyle = '#fef3c7';
  ctx.fillRect(120, 106, 16, 68);
  ctx.fillRect(96, 132, 64, 16);

  // Leyenda
  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 128, 266);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Construye la caja básica de una habitación (suelo, paredes, techo y puerta de salida).
 */
function buildRoomShell(group, { width, depth, height, floorMat, wallMat, ceilingMat, doorColor = '#5b3a24' }) {
  const halfW = width / 2;
  const halfD = depth / 2;

  // Suelo
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  // Techo
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), ceilingMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = height;
  group.add(ceiling);

  // Paredes (Norte -Z, Sur +Z, Oeste -X, Este +X)
  const wallNorth = new THREE.Mesh(new THREE.PlaneGeometry(width, height), wallMat);
  wallNorth.position.set(0, height / 2, -halfD);
  wallNorth.receiveShadow = true;
  group.add(wallNorth);

  const wallSouth = new THREE.Mesh(new THREE.PlaneGeometry(width, height), wallMat);
  wallSouth.rotation.y = Math.PI;
  wallSouth.position.set(0, height / 2, halfD);
  group.add(wallSouth);

  const wallWest = new THREE.Mesh(new THREE.PlaneGeometry(depth, height), wallMat);
  wallWest.rotation.y = Math.PI / 2;
  wallWest.position.set(-halfW, height / 2, 0);
  wallWest.receiveShadow = true;
  group.add(wallWest);

  const wallEast = new THREE.Mesh(new THREE.PlaneGeometry(depth, height), wallMat);
  wallEast.rotation.y = -Math.PI / 2;
  wallEast.position.set(halfW, height / 2, 0);
  wallEast.receiveShadow = true;
  group.add(wallEast);

  // Puerta de salida en la pared Sur (+Z)
  const doorFrameMat = new THREE.MeshStandardMaterial({ color: '#3b2416', roughness: 0.7 });
  const doorMat = new THREE.MeshStandardMaterial({ color: doorColor, roughness: 0.65 });
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.55, 0.14), doorFrameMat);
  doorFrame.position.set(0, 1.275, halfD - 0.05);
  group.add(doorFrame);

  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(1.78, 2.38, 0.18), doorMat);
  doorPanel.position.set(0, 1.19, halfD - 0.05);
  group.add(doorPanel);

  // Cartel luminoso "SALIDA" sobre la puerta
  const signMat = new THREE.MeshStandardMaterial({
    color: '#22c55e',
    emissive: new THREE.Color('#22c55e'),
    emissiveIntensity: 0.9,
    roughness: 0.3,
  });
  const exitSign = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.24, 0.08), signMat);
  exitSign.position.set(0, 2.75, halfD - 0.06);
  group.add(exitSign);

  // Marcador en el suelo frente a la puerta de salida
  const exitZ = halfD - 1.35;
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const exitRing = new THREE.Mesh(new THREE.RingGeometry(0.68, 0.88, 28), ringMat);
  exitRing.rotation.x = -Math.PI / 2;
  exitRing.position.set(0, 0.04, exitZ);
  group.add(exitRing);

  return {
    bounds: {
      minX: -halfW + 0.65,
      maxX: halfW - 0.65,
      minZ: -halfD + 0.65,
      maxZ: halfD - 0.65,
    },
    exitPoint: { x: 0, z: exitZ, radius: 1.85 },
    spawnPoint: { x: 0, z: exitZ - 1.2, heading: 0 },
    exitRing,
  };
}

/**
 * 1. Interior del Ayuntamiento de Navalcarnero (sala / recepción municipal).
 */
function buildAyuntamientoInterior(scene) {
  scene.background = new THREE.Color('#161820');
  const group = new THREE.Group();
  scene.add(group);

  // Iluminación clara e institucional
  const hemi = new THREE.HemisphereLight('#fff8eb', '#6e6459', 0.95);
  group.add(hemi);

  const mainLight = new THREE.PointLight('#fff4df', 26, 22, 1.4);
  mainLight.position.set(0, 3.6, -0.5);
  mainLight.castShadow = true;
  group.add(mainLight);

  const backLight = new THREE.PointLight('#fde68a', 14, 16, 1.5);
  backLight.position.set(0, 3.3, -4.5);
  group.add(backLight);

  const floorTex = createCheckeredTileTexture('#e7e1d5', '#c8bfb0', 7, 6);
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.42, metalness: 0.06 });
  const wallMat = new THREE.MeshStandardMaterial({ color: '#ece5d8', roughness: 0.85 });
  const ceilingMat = new THREE.MeshStandardMaterial({ color: '#f5f2eb', roughness: 0.9 });

  const shell = buildRoomShell(group, {
    width: 14,
    depth: 12,
    height: 4.2,
    floorMat,
    wallMat,
    ceilingMat,
    doorColor: '#5c341d',
  });

  const obstacles = [];
  const woodMat = new THREE.MeshStandardMaterial({ color: '#5c3821', roughness: 0.6 });
  const marbleMat = new THREE.MeshStandardMaterial({ color: '#f1ede6', roughness: 0.3 });
  const fabricMat = new THREE.MeshStandardMaterial({ color: '#7f1d1d', roughness: 0.8 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#d4a137', roughness: 0.3, metalness: 0.7 });

  // Zócalo de madera perimetral
  const wainscotN = new THREE.Mesh(new THREE.BoxGeometry(14, 1.05, 0.08), woodMat);
  wainscotN.position.set(0, 0.525, -5.96);
  group.add(wainscotN);

  // Alfombra roja institucional desde la puerta hacia el mostrador
  const carpet = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 7.6), fabricMat);
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.set(0, 0.02, 0.8);
  group.add(carpet);

  // Mostrador de recepción
  const counterBase = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.05, 1.15), woodMat);
  counterBase.position.set(0, 0.525, -3.1);
  counterBase.castShadow = true;
  counterBase.receiveShadow = true;
  group.add(counterBase);

  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(5.4, 0.1, 1.3), marbleMat);
  counterTop.position.set(0, 1.1, -3.1);
  group.add(counterTop);

  // Pantalla / ordenador y lámpara de escritorio en el mostrador
  const monitor = new THREE.Mesh(
    new THREE.BoxGeometry(0.65, 0.42, 0.06),
    new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.3 })
  );
  monitor.position.set(-1.1, 1.42, -3.05);
  group.add(monitor);

  const lampShade = new THREE.Mesh(
    new THREE.ConeGeometry(0.18, 0.16, 12),
    new THREE.MeshStandardMaterial({ color: '#15803d', emissive: '#14532d', emissiveIntensity: 0.4 })
  );
  lampShade.position.set(1.4, 1.55, -3.05);
  group.add(lampShade);
  const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.4, 8), brassMat);
  lampStem.position.set(1.4, 1.34, -3.05);
  group.add(lampStem);

  obstacles.push({ minX: -2.8, maxX: 2.8, minZ: -3.8, maxZ: -2.4 });

  // Escudo / cuadro institucional en la pared norte
  const crestMat = new THREE.MeshStandardMaterial({
    map: createCrestTexture('AYUNTAMIENTO DE NAVALCARNERO'),
    roughness: 0.45,
  });
  const crestFrame = new THREE.Mesh(new THREE.BoxGeometry(1.85, 2.25, 0.08), woodMat);
  crestFrame.position.set(0, 2.45, -5.92);
  group.add(crestFrame);
  const crestCanvas = new THREE.Mesh(new THREE.PlaneGeometry(1.65, 2.05), crestMat);
  crestCanvas.position.set(0, 2.45, -5.87);
  group.add(crestCanvas);

  // Dos mástiles con banderas junto al escudo
  const flagConfigs = [
    { x: -2.2, color: '#dc2626' },
    { x: 2.2, color: '#b91c1c' },
  ];
  for (const fc of flagConfigs) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 2.8, 8), brassMat);
    pole.position.set(fc.x, 1.4, -5.3);
    group.add(pole);
    const cloth = new THREE.Mesh(
      new THREE.BoxGeometry(0.45, 0.95, 0.14),
      new THREE.MeshStandardMaterial({ color: fc.color, roughness: 0.8 })
    );
    cloth.position.set(fc.x + (fc.x < 0 ? 0.16 : -0.16), 2.15, -5.25);
    group.add(cloth);
  }

  // Bancos de espera a izquierda y derecha
  const benchPositions = [
    { x: -5.3, z: -0.6 },
    { x: -5.3, z: 2.2 },
    { x: 5.3, z: -0.6 },
    { x: 5.3, z: 2.2 },
  ];
  for (const bp of benchPositions) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.12, 2.0), woodMat);
    seat.position.set(bp.x, 0.48, bp.z);
    seat.castShadow = true;
    group.add(seat);

    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.07, 1.88), fabricMat);
    cushion.position.set(bp.x, 0.56, bp.z);
    group.add(cushion);

    const leg1 = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.45, 0.1), woodMat);
    leg1.position.set(bp.x, 0.225, bp.z - 0.8);
    const leg2 = leg1.clone();
    leg2.position.z = bp.z + 0.8;
    group.add(leg1, leg2);

    obstacles.push({
      minX: bp.x - 0.48,
      maxX: bp.x + 0.48,
      minZ: bp.z - 1.1,
      maxZ: bp.z + 1.1,
    });
  }

  // Lámpara colgante central
  const chandelier = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.72, 0.26, 16), brassMat);
  chandelier.position.set(0, 3.75, -0.5);
  group.add(chandelier);

  return {
    ...shell,
    obstacles,
  };
}

/**
 * 2. Interior de una taberna / bodega típica de Navalcarnero.
 */
function buildTabernaInterior(scene) {
  scene.background = new THREE.Color('#140d09');
  const group = new THREE.Group();
  scene.add(group);

  // Iluminación cálida y tenue estilo bodega tradicional
  const hemi = new THREE.HemisphereLight('#ffb86c', '#2d1a10', 0.58);
  group.add(hemi);

  const warmLight1 = new THREE.PointLight('#ff9f43', 20, 16, 1.6);
  warmLight1.position.set(-2.2, 3.1, -1.5);
  warmLight1.castShadow = true;
  group.add(warmLight1);

  const warmLight2 = new THREE.PointLight('#ff8a3d', 18, 16, 1.6);
  warmLight2.position.set(2.8, 3.0, 1.2);
  group.add(warmLight2);

  const barLight = new THREE.PointLight('#fbbf24', 14, 12, 1.5);
  barLight.position.set(-3.2, 2.5, -3.5);
  group.add(barLight);

  const floorTex = createCheckeredTileTexture('#7c4a32', '#693c27', 8, 7);
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.78 });
  const wallMat = new THREE.MeshStandardMaterial({ color: '#c49a6c', roughness: 0.92 });
  const ceilingMat = new THREE.MeshStandardMaterial({ color: '#3b2416', roughness: 0.92 });

  const shell = buildRoomShell(group, {
    width: 13,
    depth: 11,
    height: 3.8,
    floorMat,
    wallMat,
    ceilingMat,
    doorColor: '#4a2511',
  });

  const obstacles = [];
  const darkWood = new THREE.MeshStandardMaterial({ color: '#4a2b18', roughness: 0.75 });
  const oakWood = new THREE.MeshStandardMaterial({ color: '#6f4222', roughness: 0.72 });
  const ironMat = new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.5, metalness: 0.7 });
  const bottleGreen = new THREE.MeshStandardMaterial({ color: '#14532d', roughness: 0.2, metalness: 0.1 });
  const bottleRed = new THREE.MeshStandardMaterial({ color: '#7f1d1d', roughness: 0.22, metalness: 0.1 });

  // Vigas de madera en el techo
  for (let z = -4; z <= 4; z += 2.6) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(13, 0.24, 0.26), darkWood);
    beam.position.set(0, 3.68, z);
    group.add(beam);
  }

  // Barra de la taberna (zona noroeste)
  const barFront = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.08, 0.9), darkWood);
  barFront.position.set(-2.6, 0.54, -2.9);
  barFront.castShadow = true;
  group.add(barFront);

  const barTop = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.1, 1.1), oakWood);
  barTop.position.set(-2.6, 1.12, -2.9);
  group.add(barTop);

  // Botellas sobre la barra y estantería trasera
  const backShelf = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.7, 0.36), darkWood);
  backShelf.position.set(-2.6, 1.6, -5.25);
  group.add(backShelf);

  const bottleGeo = new THREE.CylinderGeometry(0.045, 0.055, 0.32, 8);
  for (let i = 0; i < 12; i++) {
    const b = new THREE.Mesh(bottleGeo, i % 2 === 0 ? bottleGreen : bottleRed);
    b.position.set(-4.7 + i * 0.38, 1.32, -2.95 + (i % 3) * 0.08);
    group.add(b);
  }

  obstacles.push({ minX: -5.6, maxX: 0.4, minZ: -3.6, maxZ: -2.2 });

  // Taburetes frente a la barra
  const stoolTopGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.08, 12);
  const stoolLegGeo = new THREE.CylinderGeometry(0.05, 0.09, 0.7, 8);
  for (let i = 0; i < 4; i++) {
    const sx = -4.6 + i * 1.3;
    const sz = -1.75;
    const top = new THREE.Mesh(stoolTopGeo, oakWood);
    top.position.set(sx, 0.74, sz);
    const leg = new THREE.Mesh(stoolLegGeo, ironMat);
    leg.position.set(sx, 0.35, sz);
    group.add(top, leg);
  }

  // Barriles de vino de roble (clásico de bodega de Navalcarnero)
  const barrelGeo = new THREE.CylinderGeometry(0.42, 0.42, 1.05, 14);
  const hoopGeo = new THREE.CylinderGeometry(0.435, 0.435, 0.06, 14);
  const barrelCoords = [
    { x: 4.8, z: -4.4 },
    { x: 3.7, z: -4.4 },
    { x: 2.6, z: -4.4 },
    { x: 5.4, z: -3.0 },
    { x: -5.5, z: 2.8 },
    { x: -5.5, z: 1.6 },
  ];
  for (const bc of barrelCoords) {
    const barrel = new THREE.Mesh(barrelGeo, oakWood);
    barrel.position.set(bc.x, 0.525, bc.z);
    barrel.castShadow = true;
    group.add(barrel);

    const hoop1 = new THREE.Mesh(hoopGeo, ironMat);
    hoop1.position.set(bc.x, 0.26, bc.z);
    const hoop2 = new THREE.Mesh(hoopGeo, ironMat);
    hoop2.position.set(bc.x, 0.8, bc.z);
    group.add(hoop1, hoop2);

    obstacles.push({
      minX: bc.x - 0.52,
      maxX: bc.x + 0.52,
      minZ: bc.z - 0.52,
      maxZ: bc.z + 0.52,
    });
  }

  // Mesas de madera rústicas con bancos
  const tableCoords = [
    { x: 3.0, z: 0.4 },
    { x: 3.0, z: 3.1 },
    { x: -2.8, z: 1.8 },
  ];
  for (const tc of tableCoords) {
    const tableTop = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 1.05), oakWood);
    tableTop.position.set(tc.x, 0.78, tc.z);
    tableTop.castShadow = true;
    group.add(tableTop);

    const legA = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.76, 0.85), darkWood);
    legA.position.set(tc.x - 0.65, 0.38, tc.z);
    const legB = legA.clone();
    legB.position.x = tc.x + 0.65;
    group.add(legA, legB);

    // Botella y vela sobre cada mesa
    const tblBottle = new THREE.Mesh(bottleGeo, bottleRed);
    tblBottle.position.set(tc.x - 0.2, 0.98, tc.z);
    const candle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.04, 0.04, 0.14, 8),
      new THREE.MeshStandardMaterial({ color: '#fef3c7', emissive: '#f59e0b', emissiveIntensity: 1.2 })
    );
    candle.position.set(tc.x + 0.2, 0.9, tc.z + 0.1);
    group.add(tblBottle, candle);

    obstacles.push({
      minX: tc.x - 0.95,
      maxX: tc.x + 0.95,
      minZ: tc.z - 0.65,
      maxZ: tc.z + 0.65,
    });
  }

  return {
    ...shell,
    obstacles,
  };
}

/**
 * 3. Interior genérico de respaldo ("generic") para cualquier otro local futuro.
 */
function buildGenericInterior(scene) {
  scene.background = new THREE.Color('#131822');
  const group = new THREE.Group();
  scene.add(group);

  const hemi = new THREE.HemisphereLight('#f8fafc', '#64748b', 0.92);
  group.add(hemi);

  const mainLight = new THREE.PointLight('#fffbeb', 22, 20, 1.4);
  mainLight.position.set(0, 3.2, -0.5);
  group.add(mainLight);

  const floorTex = createWoodPlankTexture('#b58b61', '#8f6944', 5, 5);
  const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.62 });
  const wallMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.85 });
  const ceilingMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.9 });

  const shell = buildRoomShell(group, {
    width: 11,
    depth: 10,
    height: 3.6,
    floorMat,
    wallMat,
    ceilingMat,
    doorColor: '#334155',
  });

  const obstacles = [];
  const deskMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.55 });
  const topMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.35 });

  // Mostrador sencillo de atención
  const desk = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.0, 0.9), deskMat);
  desk.position.set(0, 0.5, -2.5);
  group.add(desk);
  const deskTop = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.08, 1.05), topMat);
  deskTop.position.set(0, 1.04, -2.5);
  group.add(deskTop);
  obstacles.push({ minX: -1.9, maxX: 1.9, minZ: -3.1, maxZ: -1.9 });

  // Planta decorativa en esquina
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.2, 0.45, 10),
    new THREE.MeshStandardMaterial({ color: '#b45309', roughness: 0.8 })
  );
  pot.position.set(-4.2, 0.225, -3.8);
  const leaves = new THREE.Mesh(
    new THREE.DodecahedronGeometry(0.52, 0),
    new THREE.MeshStandardMaterial({ color: '#15803d', roughness: 0.8 })
  );
  leaves.position.set(-4.2, 0.9, -3.8);
  group.add(pot, leaves);
  obstacles.push({ minX: -4.7, maxX: -3.7, minZ: -4.3, maxZ: -3.3 });

  // Tablón informativo en la pared
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(2.6, 1.3, 0.08),
    new THREE.MeshStandardMaterial({ color: '#92400e', roughness: 0.85 })
  );
  board.position.set(0, 2.0, -4.94);
  group.add(board);

  return {
    ...shell,
    obstacles,
  };
}

const INTERIOR_BUILDERS = {
  ayuntamiento: buildAyuntamientoInterior,
  taberna: buildTabernaInterior,
  generic: buildGenericInterior,
};

function disposeSceneChildren(scene) {
  while (scene.children.length > 0) {
    const child = scene.children[0];
    scene.remove(child);
    child.traverse?.((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m.map) m.map.dispose();
          m.dispose?.();
        }
      }
    });
  }
}

export function createInteriorManager({
  exteriorScene,
  character,
  fadeElement = document.getElementById('transition-fade'),
  onStateChange,
}) {
  const interiorScene = new THREE.Scene();

  let state = 'exterior'; // 'exterior' | 'transitioning' | 'interior'
  let currentLocation = null;
  let currentRoom = null;
  let exteriorSnapshot = null;
  let exitPromptActive = false;
  let activeInteractable = null;
  let elapsed = 0;

  // Estado del jugador dentro del interior (misma interfaz que playerController.state)
  const interiorPlayerState = {
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    heading: 0,
    speed: 0,
    speedKmh: 0,
    running: false,
    grounded: true,
    active: false,
  };

  function runFadeTransition(midpointCallback) {
    return new Promise((resolve) => {
      if (!fadeElement) {
        midpointCallback();
        resolve();
        return;
      }
      fadeElement.classList.add('active');
      setTimeout(() => {
        midpointCallback();
        requestAnimationFrame(() => {
          fadeElement.classList.remove('active');
          setTimeout(resolve, 260);
        });
      }, 220);
    });
  }

  async function enter(location, { playerState, followCamera }) {
    if (state !== 'exterior') return false;
    state = 'transitioning';

    // Guardar posición exterior exacta para volver a la puerta al salir
    exteriorSnapshot = {
      x: playerState.x,
      z: playerState.z,
      heading: playerState.heading,
      location,
    };

    await runFadeTransition(() => {
      if (currentRoom?.dispose) {
        currentRoom.dispose();
      }
      disposeSceneChildren(interiorScene);

      const registryType = normalizeInteriorType(location.interiorType);
      if (registryType) {
        const template = createInteriorScene(registryType, { title: location.title });
        interiorScene.background = new THREE.Color(template.backgroundColor ?? '#161820');
        interiorScene.add(template.group);
        currentRoom = {
          bounds: null,
          obstacles: template.colliders || [],
          exitPoint: {
            x: template.exitZone?.x ?? 0,
            z: template.exitZone?.z ?? 7,
            radius: template.exitZone?.radius ?? 1.85,
            label: template.exitZone?.label || 'Salir al exterior',
          },
          spawnPoint: {
            x: template.spawnPoint?.x ?? 0,
            z: template.spawnPoint?.z ?? 5.5,
            heading: template.spawnPoint?.rotationY ?? 0,
          },
          interactables: template.interactables || [],
          updateTemplate: template.update || null,
          dispose: template.dispose || null,
          exitRing: null,
        };
      } else {
        const builder = INTERIOR_BUILDERS[location.interiorType] || INTERIOR_BUILDERS.generic;
        currentRoom = builder(interiorScene);
      }
      currentLocation = location;

      // Re-parentar el personaje del jugador a la escena interior
      exteriorScene.remove(character.mesh);
      interiorScene.add(character.mesh);
      character.setVisible(true);

      interiorPlayerState.x = currentRoom.spawnPoint.x;
      interiorPlayerState.y = 0;
      interiorPlayerState.z = currentRoom.spawnPoint.z;
      interiorPlayerState.vx = 0;
      interiorPlayerState.vz = 0;
      interiorPlayerState.heading = currentRoom.spawnPoint.heading || 0;
      interiorPlayerState.speed = 0;
      interiorPlayerState.speedKmh = 0;
      interiorPlayerState.running = false;
      interiorPlayerState.grounded = true;
      interiorPlayerState.active = true;

      character.updateVisuals(interiorPlayerState, 0.016);
      followCamera.setMode('foot', interiorPlayerState);
      followCamera.snapTo(interiorPlayerState);

      state = 'interior';
      exitPromptActive = false;
      activeInteractable = null;
      onStateChange?.('interior', currentLocation);
    });

    return true;
  }

  async function exit({ playerController, followCamera, immediate = false }) {
    if (state !== 'interior') return false;
    state = 'transitioning';

    const finishExit = () => {
      interiorScene.remove(character.mesh);
      exteriorScene.add(character.mesh);
      if (currentRoom?.dispose) {
        currentRoom.dispose();
      }
      disposeSceneChildren(interiorScene);

      if (exteriorSnapshot && playerController) {
        const exitHeading =
          exteriorSnapshot.location?.exitHeading ?? normalizeAngle(exteriorSnapshot.heading + Math.PI);
        playerController.teleportTo(exteriorSnapshot.x, exteriorSnapshot.z, exitHeading);
        character.setVisible(true);
        character.updateVisuals(playerController.state, 0.016);
        followCamera.setMode('foot', playerController.state);
        followCamera.snapTo(playerController.state);
      }

      currentRoom = null;
      currentLocation = null;
      exitPromptActive = false;
      activeInteractable = null;
      interiorPlayerState.active = false;
      state = 'exterior';
      onStateChange?.('exterior', null);
    };

    if (immediate) {
      finishExit();
      return true;
    }

    await runFadeTransition(finishExit);
    return true;
  }

  function update(input, followCamera, dt) {
    if (state !== 'interior' || !currentRoom) return;
    const step = Math.min(dt, 0.05);
    elapsed += step;

    const cameraYaw = followCamera.getYaw(interiorPlayerState);
    const moveForward = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
    const moveRight = (input.right ? 1 : 0) - (input.left ? 1 : 0);

    const camFwdX = -Math.sin(cameraYaw);
    const camFwdZ = -Math.cos(cameraYaw);
    const camRightX = Math.cos(cameraYaw);
    const camRightZ = -Math.sin(cameraYaw);

    let dirX = camFwdX * moveForward + camRightX * moveRight;
    let dirZ = camFwdZ * moveForward + camRightZ * moveRight;
    const len = Math.hypot(dirX, dirZ);

    const maxSpeed = input.sprint ? 5.6 : 3.5;

    if (len > 0.01) {
      dirX /= len;
      dirZ /= len;
      const rate = 1 - Math.exp(-24 * step);
      interiorPlayerState.vx += (dirX * maxSpeed - interiorPlayerState.vx) * rate;
      interiorPlayerState.vz += (dirZ * maxSpeed - interiorPlayerState.vz) * rate;

      const targetHeading = Math.atan2(-dirX, -dirZ);
      const diff = normalizeAngle(targetHeading - interiorPlayerState.heading);
      interiorPlayerState.heading = normalizeAngle(
        interiorPlayerState.heading + diff * Math.min(1, step * 12)
      );
      interiorPlayerState.running = Boolean(input.sprint);
    } else {
      const rate = Math.exp(-20 * step);
      interiorPlayerState.vx *= rate;
      interiorPlayerState.vz *= rate;
      if (Math.hypot(interiorPlayerState.vx, interiorPlayerState.vz) < 0.04) {
        interiorPlayerState.vx = 0;
        interiorPlayerState.vz = 0;
      }
      interiorPlayerState.running = false;
    }

    interiorPlayerState.x += interiorPlayerState.vx * step;
    interiorPlayerState.z += interiorPlayerState.vz * step;

    // Colisión con las paredes de la habitación (si usa límites simples)
    if (currentRoom.bounds) {
      const b = currentRoom.bounds;
      interiorPlayerState.x = THREE.MathUtils.clamp(interiorPlayerState.x, b.minX, b.maxX);
      interiorPlayerState.z = THREE.MathUtils.clamp(interiorPlayerState.z, b.minZ, b.maxZ);
    }

    // Colisión AABB sencilla con muros y muebles/obstáculos interiores
    const r = 0.36;
    for (const obs of currentRoom.obstacles) {
      const cx = THREE.MathUtils.clamp(interiorPlayerState.x, obs.minX, obs.maxX);
      const cz = THREE.MathUtils.clamp(interiorPlayerState.z, obs.minZ, obs.maxZ);
      const dx = interiorPlayerState.x - cx;
      const dz = interiorPlayerState.z - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq < r * r) {
        if (dSq > 1e-6) {
          const d = Math.sqrt(dSq);
          const push = r - d;
          interiorPlayerState.x += (dx / d) * push;
          interiorPlayerState.z += (dz / d) * push;
        } else {
          // Empuje mínimo hacia el borde más cercano
          const dl = Math.abs(interiorPlayerState.x - obs.minX);
          const dr = Math.abs(obs.maxX - interiorPlayerState.x);
          const dtz = Math.abs(interiorPlayerState.z - obs.minZ);
          const dbz = Math.abs(obs.maxZ - interiorPlayerState.z);
          const m = Math.min(dl, dr, dtz, dbz);
          if (m === dl) interiorPlayerState.x = obs.minX - r;
          else if (m === dr) interiorPlayerState.x = obs.maxX + r;
          else if (m === dtz) interiorPlayerState.z = obs.minZ - r;
          else interiorPlayerState.z = obs.maxZ + r;
        }
      }
    }

    interiorPlayerState.speed = Math.hypot(interiorPlayerState.vx, interiorPlayerState.vz);
    interiorPlayerState.speedKmh = Math.round(interiorPlayerState.speed * 3.6);

    character.updateVisuals(interiorPlayerState, step);
    followCamera.update(interiorPlayerState, step);

    // Actualizar animaciones, relojes, pantallas y NPCs de plantillas avanzadas
    if (currentRoom.updateTemplate) {
      currentRoom.updateTemplate(step, {
        x: interiorPlayerState.x,
        y: interiorPlayerState.y,
        z: interiorPlayerState.z,
      });
    }

    // Animar anillo de salida y comprobar proximidad a la puerta
    const ep = currentRoom.exitPoint;
    const distExit = Math.hypot(interiorPlayerState.x - ep.x, interiorPlayerState.z - ep.z);
    exitPromptActive = distExit <= ep.radius;

    // Comprobar interactuables interiores cercanos (NPCs, pizarra, timbre, mostradores...)
    activeInteractable = null;
    if (!exitPromptActive && Array.isArray(currentRoom.interactables)) {
      let bestDist = Infinity;
      for (const item of currentRoom.interactables) {
        const pos = item.position;
        if (!pos) continue;
        const d = Math.hypot(interiorPlayerState.x - pos.x, interiorPlayerState.z - pos.z);
        const rad = item.radius || 2.0;
        if (d <= rad && d < bestDist) {
          bestDist = d;
          activeInteractable = item;
        }
      }
    }

    if (currentRoom.exitRing) {
      const pulse = 1 + Math.sin(elapsed * 3.5) * 0.08;
      currentRoom.exitRing.scale.setScalar(pulse * (exitPromptActive ? 1.15 : 1.0));
    }
  }

  return {
    scene: interiorScene,
    enter,
    exit,
    update,
    isInside: () => state === 'interior',
    isTransitioning: () => state === 'transitioning',
    getState: () => state,
    getCurrentLocation: () => currentLocation,
    getPlayerState: () => interiorPlayerState,
    isNearExit: () => exitPromptActive,
    getExitLabel: () => currentRoom?.exitPoint?.label || 'Salir al exterior',
    getActiveInteractable: () => activeInteractable,
  };
}
