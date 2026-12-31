import * as THREE from 'three';
import {
  createBookshelfTexture,
  createChalkboardTexture,
  createMonitorScreenTexture,
  createNoticeBoardTexture,
  createQueueScreenTexture,
  createShelfProductsTexture,
  createSignTexture,
} from './interiorTextures.js';
import { computeRotatedAABB } from './roomBuilder.js';

function mat(color, roughness = 0.7, metalness = 0.05, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

function addBox(parent, w, h, d, material, x = 0, y = 0, z = 0, cast = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/**
 * Coloca un prop en el grupo destino y registra opcionalmente su colisión 2D AABB.
 */
export function placeProp(
  prop,
  { x = 0, y = 0, z = 0, rotationY = 0, group, colliders, collide = true, padding = 0.04 } = {}
) {
  prop.mesh.position.set(x, y, z);
  prop.mesh.rotation.y = rotationY;
  if (group) {
    group.add(prop.mesh);
  }
  let aabb = null;
  if (collide && prop.collider && colliders) {
    aabb = computeRotatedAABB(x, z, prop.collider.halfX, prop.collider.halfZ, rotationY, padding);
    colliders.push(aabb);
  }
  return { ...prop, aabb };
}

// ============================================================================
// MOBILIARIO EDUCATIVO
// ============================================================================

export function createSchoolDesk() {
  const mesh = new THREE.Group();
  const wood = mat('#c89d66', 0.65);
  const metal = mat('#475569', 0.4, 0.6);

  // Tablero y bandeja
  addBox(mesh, 1.15, 0.06, 0.65, wood, 0, 0.74, 0);
  addBox(mesh, 0.98, 0.04, 0.5, metal, 0, 0.58, 0);

  // 4 patas
  for (const sx of [-0.5, 0.5]) {
    for (const sz of [-0.26, 0.26]) {
      addBox(mesh, 0.05, 0.72, 0.05, metal, sx, 0.36, sz);
    }
  }
  return { mesh, size: { x: 1.15, y: 0.77, z: 0.65 }, collider: { halfX: 0.58, halfZ: 0.34 } };
}

export function createChair({ color = '#2563eb', frameColor = '#334155', wood = false } = {}) {
  const mesh = new THREE.Group();
  const seatMat = wood ? mat('#9a6b3e', 0.68) : mat(color, 0.62);
  const frameMat = wood ? mat('#784c27', 0.7) : mat(frameColor, 0.4, 0.55);

  addBox(mesh, 0.44, 0.05, 0.44, seatMat, 0, 0.45, 0);
  addBox(mesh, 0.44, 0.38, 0.05, seatMat, 0, 0.68, 0.19);
  for (const sx of [-0.18, 0.18]) {
    for (const sz of [-0.18, 0.18]) {
      addBox(mesh, 0.04, 0.44, 0.04, frameMat, sx, 0.22, sz);
    }
  }
  return { mesh, size: { x: 0.46, y: 0.88, z: 0.46 }, collider: { halfX: 0.24, halfZ: 0.24 } };
}

export function createTeacherDesk() {
  const mesh = new THREE.Group();
  const wood = mat('#8d5b34', 0.65);
  const darkWood = mat('#664024', 0.72);
  const paper = mat('#f8fafc', 0.85);
  const mug = mat('#dc2626', 0.35);

  addBox(mesh, 1.75, 0.08, 0.85, wood, 0, 0.76, 0);
  addBox(mesh, 1.65, 0.62, 0.06, darkWood, 0, 0.42, -0.36);
  // Cajonera derecha
  addBox(mesh, 0.48, 0.72, 0.76, darkWood, 0.58, 0.36, 0);
  // Pata izquierda
  addBox(mesh, 0.08, 0.72, 0.76, darkWood, -0.78, 0.36, 0);

  // Libros y taza encima
  addBox(mesh, 0.32, 0.05, 0.24, mat('#1d4ed8', 0.7), -0.38, 0.825, 0.06);
  addBox(mesh, 0.28, 0.03, 0.22, paper, -0.02, 0.815, 0.08);
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.1, 10), mug);
  cup.position.set(0.45, 0.85, -0.1);
  mesh.add(cup);

  return { mesh, size: { x: 1.75, y: 0.9, z: 0.85 }, collider: { halfX: 0.88, halfZ: 0.44 } };
}

export function createChalkboard({ title, lines, width = 3.2, height = 1.3 } = {}) {
  const mesh = new THREE.Group();
  const boardTex = createChalkboardTexture({ title, lines });
  const frameMat = mat('#7c4d28', 0.65);

  // Marco
  addBox(mesh, width + 0.16, height + 0.16, 0.06, frameMat, 0, 0, 0, false);
  // Superficie de pizarra
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({ map: boardTex.texture, roughness: 0.82 })
  );
  board.position.set(0, 0, 0.035);
  mesh.add(board);

  // Repisa inferior con tiza y borrador
  addBox(mesh, width + 0.12, 0.05, 0.14, frameMat, 0, -height / 2 - 0.06, 0.06, false);
  addBox(mesh, 0.16, 0.05, 0.07, mat('#f59e0b', 0.75), -0.5, -height / 2 - 0.01, 0.07, false);
  addBox(mesh, 0.12, 0.02, 0.02, mat('#ffffff', 0.9), -0.2, -height / 2 - 0.025, 0.08, false);

  return {
    mesh,
    size: { x: width + 0.16, y: height + 0.2, z: 0.16 },
    collider: null,
    redraw: boardTex.redraw,
  };
}

export function createLockerBank({ count = 5, color = '#3b82f6' } = {}) {
  const mesh = new THREE.Group();
  const lockerW = 0.56;
  const totalW = count * lockerW;
  const bodyMat = mat(color, 0.45, 0.45);
  const trimMat = mat('#1e3a5f', 0.4, 0.5);
  const handleMat = mat('#cbd5e1', 0.3, 0.8);

  addBox(mesh, totalW, 1.92, 0.52, bodyMat, 0, 0.96, 0);

  for (let i = 0; i < count; i++) {
    const lx = -totalW / 2 + lockerW * (i + 0.5);
    // Ranura separadora
    addBox(mesh, 0.02, 1.88, 0.03, trimMat, lx - lockerW / 2 + 0.01, 0.96, 0.26, false);
    // Rejillas superiores
    addBox(mesh, 0.32, 0.03, 0.02, trimMat, lx, 1.68, 0.265, false);
    addBox(mesh, 0.32, 0.03, 0.02, trimMat, lx, 1.61, 0.265, false);
    // Tirador
    addBox(mesh, 0.04, 0.14, 0.04, handleMat, lx + 0.17, 1.05, 0.27, false);
  }

  return {
    mesh,
    size: { x: totalW, y: 1.92, z: 0.54 },
    collider: { halfX: totalW / 2, halfZ: 0.28 },
  };
}

export function createWallClock() {
  const mesh = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.06, 20), mat('#1e293b', 0.4, 0.4));
  rim.rotation.x = Math.PI / 2;
  const face = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.07, 20), mat('#f8fafc', 0.6));
  face.rotation.x = Math.PI / 2;

  const hourHand = new THREE.Group();
  hourHand.position.z = 0.04;
  addBox(hourHand, 0.022, 0.11, 0.012, mat('#0f172a', 0.4), 0, 0.045, 0, false);

  const minHand = new THREE.Group();
  minHand.position.z = 0.045;
  addBox(minHand, 0.016, 0.16, 0.012, mat('#dc2626', 0.4), 0, 0.065, 0, false);

  mesh.add(rim, face, hourHand, minHand);

  let elapsed = 0;
  function update(dt) {
    elapsed += dt;
    minHand.rotation.z = -elapsed * 0.25;
    hourHand.rotation.z = -elapsed * 0.02 - 1.1;
  }

  return { mesh, size: { x: 0.48, y: 0.48, z: 0.08 }, collider: null, update };
}

export function createSchoolBell() {
  const mesh = new THREE.Group();
  const bellMat = mat('#dc2626', 0.3, 0.65);
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.08, 16), bellMat);
  bell.rotation.x = Math.PI / 2;
  const striker = addBox(mesh, 0.03, 0.12, 0.03, mat('#e2e8f0', 0.3, 0.7), 0, -0.14, 0.03, false);
  const haloMat = new THREE.MeshBasicMaterial({
    color: '#fde047',
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
  });
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.15, 0.28, 20), haloMat);
  halo.position.z = 0.05;
  mesh.add(bell, halo);

  let ringTimer = 0;
  function triggerRing() {
    ringTimer = 1.6;
  }
  function update(dt) {
    if (ringTimer > 0) {
      ringTimer = Math.max(0, ringTimer - dt);
      striker.rotation.z = Math.sin(ringTimer * 48) * 0.45;
      halo.scale.setScalar(1 + (1.6 - ringTimer) * 0.8);
      haloMat.opacity = Math.min(0.85, ringTimer * 0.7);
    } else {
      striker.rotation.z = 0;
      haloMat.opacity = 0;
    }
  }

  return { mesh, size: { x: 0.3, y: 0.3, z: 0.12 }, collider: null, triggerRing, update };
}

// ============================================================================
// MOBILIARIO COMERCIAL
// ============================================================================

export function createSupermarketGondola({ length = 3.6, height = 1.85, theme = 'grocery', seed = 1 } = {}) {
  const mesh = new THREE.Group();
  const metalMat = mat('#e2e8f0', 0.45, 0.3);
  const accentMat = mat('#16a34a', 0.55);
  const prodTex = createShelfProductsTexture({ theme, seed });
  const prodMat = new THREE.MeshStandardMaterial({ map: prodTex, roughness: 0.6 });

  // Estructura central
  addBox(mesh, length, height, 0.86, metalMat, 0, height / 2, 0);
  // Paneles de productos en ambos lados
  const sideGeo = new THREE.PlaneGeometry(length - 0.1, height - 0.22);
  const frontSide = new THREE.Mesh(sideGeo, prodMat);
  frontSide.position.set(0, height / 2 + 0.02, 0.435);
  const backSide = new THREE.Mesh(sideGeo, prodMat);
  backSide.position.set(0, height / 2 + 0.02, -0.435);
  backSide.rotation.y = Math.PI;
  mesh.add(frontSide, backSide);

  // Cabecera superior verde
  addBox(mesh, length + 0.06, 0.12, 0.92, accentMat, 0, height + 0.06, 0);

  return {
    mesh,
    size: { x: length, y: height + 0.12, z: 0.92 },
    collider: { halfX: length / 2, halfZ: 0.46 },
  };
}

export function createIlluminatedFridge({ width = 2.4, theme = 'drinks' } = {}) {
  const mesh = new THREE.Group();
  const bodyMat = mat('#f1f5f9', 0.35, 0.25);
  const trimMat = mat('#0284c7', 0.4, 0.3);
  const prodTex = createShelfProductsTexture({ theme, seed: 7 });
  const innerMat = new THREE.MeshStandardMaterial({
    map: prodTex,
    emissive: new THREE.Color('#bae6fd'),
    emissiveIntensity: 0.35,
    roughness: 0.4,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#e0f2fe',
    transparent: true,
    opacity: 0.26,
    roughness: 0.1,
    metalness: 0.3,
  });

  addBox(mesh, width, 2.25, 0.85, bodyMat, 0, 1.125, 0);
  addBox(mesh, width + 0.04, 0.18, 0.88, trimMat, 0, 2.28, 0);

  const inner = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.18, 1.72), innerMat);
  inner.position.set(0, 1.2, 0.43);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.12, 1.76), glassMat);
  glass.position.set(0, 1.2, 0.445);
  mesh.add(inner, glass);

  // Tiradores verticales
  const handleMat = mat('#64748b', 0.3, 0.7);
  addBox(mesh, 0.04, 0.55, 0.05, handleMat, -0.06, 1.15, 0.46, false);
  addBox(mesh, 0.04, 0.55, 0.05, handleMat, 0.06, 1.15, 0.46, false);

  return {
    mesh,
    size: { x: width, y: 2.36, z: 0.9 },
    collider: { halfX: width / 2, halfZ: 0.45 },
  };
}

export function createCheckoutCounter() {
  const mesh = new THREE.Group();
  const baseMat = mat('#1e293b', 0.55, 0.2);
  const accentMat = mat('#16a34a', 0.5);
  const beltMat = mat('#111827', 0.85);
  const metalMat = mat('#cbd5e1', 0.3, 0.65);

  // Cuerpo de caja
  addBox(mesh, 2.35, 0.86, 0.88, baseMat, 0, 0.43, 0);
  addBox(mesh, 2.38, 0.1, 0.9, accentMat, 0, 0.12, 0);
  // Cinta transportadora
  addBox(mesh, 1.35, 0.04, 0.52, beltMat, -0.42, 0.88, 0);
  // Bandeja metálica salida
  addBox(mesh, 0.75, 0.04, 0.68, metalMat, 0.72, 0.88, 0);
  // Caja registradora y monitor
  addBox(mesh, 0.36, 0.14, 0.34, mat('#334155', 0.4, 0.3), 0.28, 0.94, 0.18);
  addBox(mesh, 0.34, 0.26, 0.04, mat('#0f172a', 0.3), 0.28, 1.24, 0.2);
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.3, 0.2),
    new THREE.MeshStandardMaterial({
      color: '#22c55e',
      emissive: new THREE.Color('#22c55e'),
      emissiveIntensity: 0.5,
    })
  );
  screen.position.set(0.28, 1.24, 0.175);
  screen.rotation.y = Math.PI;
  mesh.add(screen);

  return {
    mesh,
    size: { x: 2.38, y: 1.4, z: 0.9 },
    collider: { halfX: 1.19, halfZ: 0.45 },
  };
}

export function createProduceCounter({ width = 2.6, type = 'produce' } = {}) {
  const mesh = new THREE.Group();
  const woodMat = mat('#8b5a2b', 0.7);
  const crateMat = mat('#5c3a21', 0.8);

  addBox(mesh, width, 0.82, 0.95, woodMat, 0, 0.41, 0);

  const colors =
    type === 'bakery'
      ? ['#d97706', '#f59e0b', '#b45309', '#eab308']
      : ['#ef4444', '#22c55e', '#f97316', '#eab308'];

  const crates = 4;
  const cw = (width - 0.3) / crates;
  for (let i = 0; i < crates; i++) {
    const cx = -width / 2 + 0.15 + cw * (i + 0.5);
    const crate = new THREE.Group();
    crate.position.set(cx, 0.9, 0);
    crate.rotation.x = 0.22;
    addBox(crate, cw - 0.08, 0.12, 0.72, crateMat, 0, 0, 0);
    // Frutas o panes
    const itemMat = mat(colors[i % colors.length], 0.6);
    for (let r = 0; r < 3; r++) {
      const item = new THREE.Mesh(
        type === 'bakery'
          ? new THREE.BoxGeometry(cw - 0.22, 0.1, 0.16)
          : new THREE.SphereGeometry(0.09, 8, 8),
        itemMat
      );
      item.position.set(0, 0.09, -0.22 + r * 0.22);
      crate.add(item);
    }
    mesh.add(crate);
  }

  return {
    mesh,
    size: { x: width, y: 1.12, z: 0.98 },
    collider: { halfX: width / 2, halfZ: 0.49 },
  };
}

export function createShoppingCart() {
  const mesh = new THREE.Group();
  const chrome = mat('#cbd5e1', 0.25, 0.8);
  const red = mat('#dc2626', 0.45);
  const wheelMat = mat('#1e293b', 0.8);

  // Cesta
  addBox(mesh, 0.54, 0.38, 0.78, chrome, 0, 0.68, 0);
  // Asa roja
  addBox(mesh, 0.58, 0.06, 0.06, red, 0, 0.92, 0.42);
  // Base inferior
  addBox(mesh, 0.48, 0.05, 0.72, chrome, 0, 0.2, 0);
  // Soportes
  addBox(mesh, 0.04, 0.55, 0.04, chrome, -0.24, 0.52, 0.35);
  addBox(mesh, 0.04, 0.55, 0.04, chrome, 0.24, 0.52, 0.35);

  // Ruedas
  for (const sx of [-0.2, 0.2]) {
    for (const sz of [-0.28, 0.28]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 10), wheelMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(sx, 0.06, sz);
      mesh.add(w);
    }
  }

  return { mesh, size: { x: 0.58, y: 0.96, z: 0.84 }, collider: { halfX: 0.3, halfZ: 0.42 } };
}

export function createVendingMachine({ color = '#b91c1c' } = {}) {
  const mesh = new THREE.Group();
  const bodyMat = mat(color, 0.42, 0.25);
  const darkMat = mat('#111827', 0.5, 0.3);
  const prodTex = createShelfProductsTexture({ theme: 'drinks', seed: 11 });
  const frontMat = new THREE.MeshStandardMaterial({
    map: prodTex,
    emissive: new THREE.Color('#fef3c7'),
    emissiveIntensity: 0.28,
    roughness: 0.35,
  });

  addBox(mesh, 1.05, 1.98, 0.8, bodyMat, 0, 0.99, 0);
  const win = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 1.24), frontMat);
  win.position.set(-0.1, 1.22, 0.405);
  mesh.add(win);

  // Panel de botones y bandeja inferior
  addBox(mesh, 0.22, 0.55, 0.04, darkMat, 0.36, 1.18, 0.4, false);
  addBox(mesh, 0.72, 0.26, 0.06, darkMat, -0.08, 0.32, 0.39, false);

  return { mesh, size: { x: 1.05, y: 1.98, z: 0.82 }, collider: { halfX: 0.54, halfZ: 0.42 } };
}

// ============================================================================
// MOBILIARIO INSTITUCIONAL / SANITARIO / BIBLIOTECA / COMISARÍA
// ============================================================================

export function createReceptionDesk({ width = 3.0, color = '#e2e8f0', topColor = '#475569', screenTheme = 'office' } = {}) {
  const mesh = new THREE.Group();
  const bodyMat = mat(color, 0.55);
  const topMat = mat(topColor, 0.45);

  addBox(mesh, width, 1.05, 0.85, bodyMat, 0, 0.525, 0);
  addBox(mesh, width + 0.08, 0.08, 0.94, topMat, 0, 1.08, 0);
  // Alzado frontal de atención
  addBox(mesh, width * 0.72, 0.24, 0.26, topMat, 0, 1.22, 0.32);

  // Monitor de recepción
  const monTex = createMonitorScreenTexture({ theme: screenTheme, header: 'RECEPCIÓN' });
  addBox(mesh, 0.46, 0.3, 0.04, mat('#0f172a', 0.4), -0.4, 1.32, -0.15);
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.25),
    new THREE.MeshStandardMaterial({ map: monTex, emissive: new THREE.Color('#38bdf8'), emissiveIntensity: 0.25 })
  );
  screen.position.set(-0.4, 1.32, -0.175);
  screen.rotation.y = Math.PI;
  mesh.add(screen);

  return {
    mesh,
    size: { x: width + 0.08, y: 1.48, z: 0.94 },
    collider: { halfX: width / 2 + 0.04, halfZ: 0.48 },
  };
}

export function createWaitingBench({ seats = 3, color = '#0284c7' } = {}) {
  const mesh = new THREE.Group();
  const totalW = seats * 0.62 + 0.16;
  const frameMat = mat('#334155', 0.4, 0.6);
  const seatMat = mat(color, 0.55);

  // Barra inferior y patas
  addBox(mesh, totalW, 0.06, 0.14, frameMat, 0, 0.36, 0);
  addBox(mesh, 0.08, 0.36, 0.52, frameMat, -totalW / 2 + 0.12, 0.18, 0);
  addBox(mesh, 0.08, 0.36, 0.52, frameMat, totalW / 2 - 0.12, 0.18, 0);

  for (let i = 0; i < seats; i++) {
    const sx = -totalW / 2 + 0.08 + 0.62 * (i + 0.5);
    addBox(mesh, 0.54, 0.07, 0.48, seatMat, sx, 0.44, 0.02);
    addBox(mesh, 0.54, 0.42, 0.06, seatMat, sx, 0.68, -0.2);
  }

  return {
    mesh,
    size: { x: totalW, y: 0.9, z: 0.56 },
    collider: { halfX: totalW / 2, halfZ: 0.28 },
  };
}

export function createMedicalExamTable() {
  const mesh = new THREE.Group();
  const frameMat = mat('#e2e8f0', 0.35, 0.45);
  const padMat = mat('#0ea5e9', 0.55);
  const paperMat = mat('#ffffff', 0.85);

  addBox(mesh, 1.92, 0.14, 0.76, padMat, 0, 0.78, 0);
  // Almohada inclinada
  const pillow = addBox(mesh, 0.42, 0.12, 0.66, padMat, -0.68, 0.88, 0);
  pillow.rotation.z = -0.22;
  // Papel higiénico de camilla
  addBox(mesh, 1.25, 0.015, 0.62, paperMat, 0.18, 0.855, 0, false);

  for (const sx of [-0.8, 0.8]) {
    for (const sz of [-0.3, 0.3]) {
      addBox(mesh, 0.06, 0.72, 0.06, frameMat, sx, 0.36, sz);
    }
  }
  return { mesh, size: { x: 1.94, y: 0.96, z: 0.78 }, collider: { halfX: 0.97, halfZ: 0.39 } };
}

export function createMedicineCabinet() {
  const mesh = new THREE.Group();
  const whiteMat = mat('#f8fafc', 0.45);
  const redMat = mat('#dc2626', 0.5);
  const shelfTex = createShelfProductsTexture({ theme: 'pharmacy', seed: 3 });

  addBox(mesh, 1.05, 1.85, 0.48, whiteMat, 0, 0.925, 0);
  const upper = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9, 0.85),
    new THREE.MeshStandardMaterial({ map: shelfTex, roughness: 0.4 })
  );
  upper.position.set(0, 1.32, 0.245);
  mesh.add(upper);

  // Cruz sanitaria roja en la puerta inferior
  addBox(mesh, 0.22, 0.06, 0.02, redMat, 0, 0.48, 0.245, false);
  addBox(mesh, 0.06, 0.22, 0.02, redMat, 0, 0.48, 0.245, false);

  return { mesh, size: { x: 1.05, y: 1.85, z: 0.5 }, collider: { halfX: 0.53, halfZ: 0.26 } };
}

export function createLibraryTable({ length = 3.2, withLamps = true } = {}) {
  const mesh = new THREE.Group();
  const woodMat = mat('#7c4d27', 0.6);
  const darkWood = mat('#523218', 0.7);
  const brass = mat('#ca8a04', 0.3, 0.75);
  const greenShade = new THREE.MeshStandardMaterial({
    color: '#15803d',
    emissive: new THREE.Color('#22c55e'),
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });

  addBox(mesh, length, 0.08, 1.25, woodMat, 0, 0.76, 0);
  for (const sx of [-length / 2 + 0.16, length / 2 - 0.16]) {
    for (const sz of [-0.5, 0.5]) {
      addBox(mesh, 0.09, 0.74, 0.09, darkWood, sx, 0.37, sz);
    }
  }

  if (withLamps) {
    const lampOffsets = [-length * 0.28, length * 0.28];
    for (const lx of lampOffsets) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.04, 12), brass);
      base.position.set(lx, 0.82, 0);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.34, 8), brass);
      stem.position.set(lx, 0.99, 0);
      const shade = addBox(mesh, 0.24, 0.1, 0.16, greenShade, lx, 1.15, 0, false);
      mesh.add(base, stem, shade);
    }
  }

  return {
    mesh,
    size: { x: length, y: 1.22, z: 1.25 },
    collider: { halfX: length / 2, halfZ: 0.63 },
  };
}

export function createTallBookshelf({ width = 2.0, height = 2.4, seed = 1, doubleSided = false } = {}) {
  const mesh = new THREE.Group();
  const woodMat = mat('#5c3a21', 0.72);
  const bookTex = createBookshelfTexture({ seed });
  const bookMat = new THREE.MeshStandardMaterial({ map: bookTex, roughness: 0.75 });
  const depth = doubleSided ? 0.68 : 0.44;

  addBox(mesh, width, height, depth, woodMat, 0, height / 2, 0);
  const faceGeo = new THREE.PlaneGeometry(width - 0.12, height - 0.16);
  const front = new THREE.Mesh(faceGeo, bookMat);
  front.position.set(0, height / 2, depth / 2 + 0.005);
  mesh.add(front);

  if (doubleSided) {
    const back = new THREE.Mesh(faceGeo, bookMat);
    back.position.set(0, height / 2, -depth / 2 - 0.005);
    back.rotation.y = Math.PI;
    mesh.add(back);
  }

  return {
    mesh,
    size: { x: width, y: height, z: depth },
    collider: { halfX: width / 2, halfZ: depth / 2 },
  };
}

export function createComputerDesk({ screenTheme = 'office', header = 'PC PÚBLICO', woodColor = '#a07850' } = {}) {
  const mesh = new THREE.Group();
  const woodMat = mat(woodColor, 0.65);
  const darkMat = mat('#1e293b', 0.45, 0.35);
  const monTex = createMonitorScreenTexture({ theme: screenTheme, header });

  addBox(mesh, 1.35, 0.06, 0.75, woodMat, 0, 0.75, 0);
  for (const sx of [-0.6, 0.6]) {
    for (const sz of [-0.32, 0.32]) {
      addBox(mesh, 0.05, 0.74, 0.05, darkMat, sx, 0.37, sz);
    }
  }

  // Torre PC
  addBox(mesh, 0.2, 0.44, 0.42, darkMat, 0.46, 0.24, -0.05);
  // Monitor
  addBox(mesh, 0.08, 0.14, 0.08, darkMat, 0, 0.84, -0.18, false);
  addBox(mesh, 0.56, 0.36, 0.04, darkMat, 0, 1.06, -0.18);
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.51, 0.31),
    new THREE.MeshStandardMaterial({ map: monTex, emissive: new THREE.Color('#60a5fa'), emissiveIntensity: 0.22 })
  );
  screen.position.set(0, 1.06, -0.155);
  mesh.add(screen);

  // Teclado y ratón
  addBox(mesh, 0.42, 0.025, 0.15, darkMat, -0.04, 0.79, 0.14, false);
  addBox(mesh, 0.08, 0.025, 0.11, darkMat, 0.28, 0.79, 0.14, false);

  return { mesh, size: { x: 1.35, y: 1.24, z: 0.76 }, collider: { halfX: 0.68, halfZ: 0.38 } };
}

export function createNoticeBoard({ title, notes, width = 2.0, height = 1.15 } = {}) {
  const mesh = new THREE.Group();
  const frameMat = mat('#784c27', 0.68);
  const tex = createNoticeBoardTexture({ title, notes });

  addBox(mesh, width + 0.12, height + 0.12, 0.06, frameMat, 0, 0, 0, false);
  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82 })
  );
  board.position.z = 0.035;
  mesh.add(board);

  return { mesh, size: { x: width + 0.12, y: height + 0.12, z: 0.08 }, collider: null };
}

export function createJailCellFront({ width = 3.2, height = 3.2 } = {}) {
  const mesh = new THREE.Group();
  const steelMat = mat('#475569', 0.35, 0.75);
  const darkSteel = mat('#1e293b', 0.4, 0.7);

  // Marco superior, inferior y laterales
  addBox(mesh, width, 0.12, 0.14, darkSteel, 0, height - 0.06, 0);
  addBox(mesh, width, 0.1, 0.14, darkSteel, 0, 0.05, 0);
  addBox(mesh, 0.14, height, 0.14, darkSteel, -width / 2 + 0.07, height / 2, 0);
  addBox(mesh, 0.14, height, 0.14, darkSteel, width / 2 - 0.07, height / 2, 0);
  // Travesaño medio
  addBox(mesh, width, 0.07, 0.09, darkSteel, 0, 1.35, 0);

  // Barrotes verticales
  const barCount = Math.max(6, Math.floor(width / 0.22));
  const barGeo = new THREE.CylinderGeometry(0.024, 0.024, height - 0.16, 8);
  for (let i = 1; i < barCount; i++) {
    const bx = -width / 2 + (width * i) / barCount;
    const bar = new THREE.Mesh(barGeo, steelMat);
    bar.position.set(bx, height / 2, 0);
    bar.castShadow = true;
    mesh.add(bar);
  }

  // Cerradura reforzada
  addBox(mesh, 0.22, 0.32, 0.12, darkSteel, 0.35, 1.15, 0.02);

  return {
    mesh,
    size: { x: width, y: height, z: 0.16 },
    collider: { halfX: width / 2, halfZ: 0.12 },
  };
}

export function createPottedPlant({ height = 1.15, potColor = '#b45309' } = {}) {
  const mesh = new THREE.Group();
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.16, 0.38, 12), mat(potColor, 0.78));
  pot.position.y = 0.19;
  pot.castShadow = true;

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, height * 0.5, 8), mat('#5c3a21', 0.85));
  trunk.position.y = 0.36 + height * 0.2;

  const leafMat = mat('#15803d', 0.75);
  const foliage1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), leafMat);
  foliage1.position.set(0, height * 0.78, 0);
  foliage1.castShadow = true;
  const foliage2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.2, 0), mat('#16a34a', 0.75));
  foliage2.position.set(0.12, height * 0.9, 0.08);

  mesh.add(pot, trunk, foliage1, foliage2);
  return { mesh, size: { x: 0.52, y: height, z: 0.52 }, collider: { halfX: 0.26, halfZ: 0.26 } };
}

export function createTrashBin({ color = '#64748b' } = {}) {
  const mesh = new THREE.Group();
  const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.14, 0.48, 12), mat(color, 0.45, 0.45));
  bin.position.y = 0.24;
  bin.castShadow = true;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.018, 8, 16), mat('#1e293b', 0.4, 0.5));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.48;
  mesh.add(bin, rim);
  return { mesh, size: { x: 0.38, y: 0.5, z: 0.38 }, collider: { halfX: 0.2, halfZ: 0.2 } };
}

export function createTicketDispenser() {
  const mesh = new THREE.Group();
  const standMat = mat('#e2e8f0', 0.4, 0.3);
  const accentMat = mat('#0284c7', 0.45);

  addBox(mesh, 0.42, 1.32, 0.36, standMat, 0, 0.66, 0);
  addBox(mesh, 0.44, 0.24, 0.38, accentMat, 0, 1.36, 0);

  // Botón táctil luminoso
  const btnMat = new THREE.MeshStandardMaterial({
    color: '#22c55e',
    emissive: new THREE.Color('#22c55e'),
    emissiveIntensity: 0.6,
    roughness: 0.3,
  });
  addBox(mesh, 0.24, 0.16, 0.04, btnMat, 0, 1.05, 0.18, false);

  // Ranura de ticket
  addBox(mesh, 0.16, 0.04, 0.03, mat('#0f172a', 0.5), 0, 0.82, 0.18, false);

  const signTex = createSignTexture({
    title: 'TURNOS',
    subtitle: 'PULSE AQUÍ',
    bgColor: '#0369a1',
    accentColor: '#38bdf8',
    width: 256,
    height: 128,
  });
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.38, 0.18),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4 })
  );
  sign.position.set(0, 1.36, 0.195);
  mesh.add(sign);

  return { mesh, size: { x: 0.46, y: 1.48, z: 0.4 }, collider: { halfX: 0.24, halfZ: 0.22 } };
}

export function createQueueDisplay({ ticketCode = 'A-014', roomLabel = 'CONSULTA 1' } = {}) {
  const mesh = new THREE.Group();
  const screenObj = createQueueScreenTexture({ ticketCode, roomLabel });
  addBox(mesh, 1.68, 0.88, 0.08, mat('#0f172a', 0.4, 0.4), 0, 0, 0, false);
  const display = new THREE.Mesh(
    new THREE.PlaneGeometry(1.56, 0.78),
    new THREE.MeshStandardMaterial({
      map: screenObj.texture,
      emissive: new THREE.Color('#38bdf8'),
      emissiveIntensity: 0.25,
      roughness: 0.3,
    })
  );
  display.position.z = 0.045;
  mesh.add(display);

  return {
    mesh,
    size: { x: 1.68, y: 0.88, z: 0.1 },
    collider: null,
    updateScreen: screenObj.update,
  };
}
