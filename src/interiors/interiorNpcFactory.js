import * as THREE from 'three';

const ROLE_PALETTES = {
  teacher: { top: '#6b4f3a', accent: '#f1f5f9', pants: '#334155', shoes: '#1e293b', hair: '#3b2c26', glasses: true },
  student: { top: '#2563eb', accent: '#93c5fd', pants: '#1e3a5f', shoes: '#f8fafc', hair: '#2a201b', backpack: '#f59e0b' },
  janitor: { top: '#1d4ed8', accent: '#60a5fa', pants: '#1e40af', shoes: '#111827', hair: '#64748b', cap: '#1e3a8a' },
  cashier: { top: '#15803d', accent: '#bbf7d0', pants: '#1f2937', shoes: '#0f172a', hair: '#3f2a1d', apron: '#166534' },
  stocker: { top: '#f97316', accent: '#ffedd5', pants: '#334155', shoes: '#1e293b', hair: '#271e1a' },
  doctor: { top: '#f8fafc', accent: '#38bdf8', pants: '#0f766e', shoes: '#e2e8f0', hair: '#475569', stethoscope: true },
  receptionist: { top: '#0284c7', accent: '#e0f2fe', pants: '#1e293b', shoes: '#0f172a', hair: '#2c1e18' },
  librarian: { top: '#7c2d12', accent: '#fef3c7', pants: '#44403c', shoes: '#292524', hair: '#57534e', glasses: true },
  police: { top: '#1e3a8a', accent: '#38bdf8', pants: '#0f172a', shoes: '#09090b', hair: '#1c1917', cap: '#1e3a8a', badge: true },
  citizen: { top: '#64748b', accent: '#e2e8f0', pants: '#334155', shoes: '#1e293b', hair: '#2b211c' },
};

const SKIN_TONES = ['#f0c8a8', '#e5b592', '#d79e78', '#c68a63', '#f4d5bc'];

function shortestAngleDiff(current, target) {
  let diff = (target - current + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

/**
 * Crea un NPC de interior ligero con uniforme por rol, postura (de pie o sentado),
 * respiración sutil, mirada al jugador y patrulla opcional por waypoints.
 *
 * El modelo mira hacia +Z cuando rotation.y = 0.
 */
export function createInteriorNpc({
  id,
  name = 'Vecino',
  role = 'citizen',
  position = { x: 0, y: 0, z: 0 },
  rotationY = 0,
  radius = 0.55,
  pose = 'standing', // 'standing' | 'sitting'
  dialogues = ['¡Hola! Bienvenido a Navalcarnero.'],
  patrolWaypoints = null, // [{ x, z }, ...]
  walkSpeed = 1.15,
  lookAtPlayer = true,
  customColors = null,
  seed = 1,
} = {}) {
  const palette = { ...(ROLE_PALETTES[role] || ROLE_PALETTES.citizen), ...(customColors || {}) };
  const skinColor = SKIN_TONES[Math.abs(Math.floor(seed * 7)) % SKIN_TONES.length];

  const root = new THREE.Group();
  root.name = `InteriorNPC_${id || name}`;
  root.position.set(position.x ?? 0, position.y ?? 0, position.z ?? 0);
  root.rotation.y = rotationY;

  const skinMat = new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.72 });
  const hairMat = new THREE.MeshStandardMaterial({ color: palette.hair, roughness: 0.85 });
  const topMat = new THREE.MeshStandardMaterial({ color: palette.top, roughness: 0.68 });
  const accentMat = new THREE.MeshStandardMaterial({ color: palette.accent, roughness: 0.65 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: palette.pants, roughness: 0.82 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: palette.shoes, roughness: 0.6 });

  const bodyRig = new THREE.Group();
  root.add(bodyRig);

  // Torso
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, pose === 'sitting' ? 0.52 : 0.84, 0);
  bodyRig.add(torsoGroup);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.54, 0.23), topMat);
  torso.position.y = 0.27;
  torso.castShadow = true;
  torso.receiveShadow = true;
  torsoGroup.add(torso);

  // Detalle frontal (camisa / corbata / banda reflectante)
  const chestDetail = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.36, 0.02), accentMat);
  chestDetail.position.set(0, 0.29, 0.12);
  torsoGroup.add(chestDetail);

  // Accesorios según uniforme
  if (palette.apron) {
    const apron = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.44, 0.03),
      new THREE.MeshStandardMaterial({ color: palette.apron, roughness: 0.75 })
    );
    apron.position.set(0, 0.16, 0.125);
    torsoGroup.add(apron);
  }
  if (palette.badge) {
    const badge = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.07, 0.02),
      new THREE.MeshStandardMaterial({ color: '#facc15', roughness: 0.25, metalness: 0.8 })
    );
    badge.position.set(0.11, 0.38, 0.125);
    torsoGroup.add(badge);
  }
  if (palette.stethoscope) {
    const steth = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.015, 6, 12, Math.PI),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4, metalness: 0.5 })
    );
    steth.position.set(0, 0.48, 0.11);
    steth.rotation.z = Math.PI;
    torsoGroup.add(steth);
  }
  if (palette.backpack) {
    const pack = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.38, 0.14),
      new THREE.MeshStandardMaterial({ color: palette.backpack, roughness: 0.75 })
    );
    pack.position.set(0, 0.28, -0.17);
    torsoGroup.add(pack);
  }

  // Cabeza
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.58, 0);
  torsoGroup.add(headGroup);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 0.24), skinMat);
  head.position.y = 0.14;
  head.castShadow = true;
  headGroup.add(head);

  const hair = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.09, 0.26), hairMat);
  hair.position.set(0, 0.26, -0.01);
  headGroup.add(hair);

  // Ojos simples
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#111827' });
  for (const sx of [-0.055, 0.055]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.028, 0.015), eyeMat);
    eye.position.set(sx, 0.16, 0.122);
    headGroup.add(eye);
  }

  if (palette.glasses) {
    const glasses = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.045, 0.025),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.2, metalness: 0.6 })
    );
    glasses.position.set(0, 0.16, 0.128);
    headGroup.add(glasses);
  }
  if (palette.cap) {
    const capMat = new THREE.MeshStandardMaterial({ color: palette.cap, roughness: 0.55 });
    const capTop = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.07, 0.27), capMat);
    capTop.position.set(0, 0.29, 0);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, 0.12), capMat);
    visor.position.set(0, 0.26, 0.16);
    headGroup.add(capTop, visor);
  }

  // Brazos
  function makeArm(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.28, 0.49, 0);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 0.13), topMat);
    sleeve.position.y = -0.14;
    sleeve.castShadow = true;
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.22, 0.1), skinMat);
    hand.position.y = -0.37;
    pivot.add(sleeve, hand);
    if (pose === 'sitting') {
      pivot.rotation.x = -0.55;
    }
    return pivot;
  }
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  torsoGroup.add(leftArm, rightArm);

  // Piernas
  function makeLeg(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.11, pose === 'sitting' ? 0.52 : 0.84, 0);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 0.15), pantsMat);
    leg.position.y = -0.21;
    leg.castShadow = true;

    const lowerPivot = new THREE.Group();
    lowerPivot.position.y = -0.42;
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.36, 0.14), pantsMat);
    shin.position.y = -0.18;
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.22), shoeMat);
    shoe.position.set(0, -0.38, 0.04);
    lowerPivot.add(shin, shoe);
    pivot.add(leg, lowerPivot);

    if (pose === 'sitting') {
      pivot.rotation.x = -Math.PI / 2 + 0.08;
      lowerPivot.rotation.x = Math.PI / 2 - 0.08;
    }
    return pivot;
  }
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  bodyRig.add(leftLeg, rightLeg);

  // Estado de animación y patrulla
  let time = seed * 3.1;
  let wpIndex = 0;
  let pauseTimer = 0;
  const baseRotationY = rotationY;
  const livePos = { x: root.position.x, y: root.position.y, z: root.position.z };

  function update(dt, playerPos) {
    const safeDt = Math.min(dt || 0, 0.1);
    time += safeDt;

    // Respiración sutil
    const breath = Math.sin(time * 2.2) * 0.015;
    torsoGroup.scale.y = 1 + breath;

    // Patrulla por waypoints (solo de pie)
    if (pose !== 'sitting' && Array.isArray(patrolWaypoints) && patrolWaypoints.length >= 2) {
      if (pauseTimer > 0) {
        pauseTimer -= safeDt;
        leftLeg.rotation.x *= 0.85;
        rightLeg.rotation.x *= 0.85;
        leftArm.rotation.x *= 0.85;
        rightArm.rotation.x *= 0.85;
      } else {
        const target = patrolWaypoints[wpIndex];
        const dx = target.x - root.position.x;
        const dz = target.z - root.position.z;
        const dist = Math.hypot(dx, dz);

        if (dist < 0.18) {
          wpIndex = (wpIndex + 1) % patrolWaypoints.length;
          pauseTimer = 0.8 + (seed % 1.2);
        } else {
          const step = Math.min(dist, walkSpeed * safeDt);
          root.position.x += (dx / dist) * step;
          root.position.z += (dz / dist) * step;

          const targetAngle = Math.atan2(dx, dz);
          root.rotation.y += shortestAngleDiff(root.rotation.y, targetAngle) * Math.min(1, safeDt * 6);

          const swing = Math.sin(time * 7.2) * 0.45;
          leftLeg.rotation.x = swing;
          rightLeg.rotation.x = -swing;
          leftArm.rotation.x = -swing * 0.7;
          rightArm.rotation.x = swing * 0.7;
        }
      }
      livePos.x = root.position.x;
      livePos.y = root.position.y;
      livePos.z = root.position.z;
      return;
    }

    // Mirar suavemente al jugador cuando está cerca
    if (lookAtPlayer && playerPos) {
      const dx = playerPos.x - root.position.x;
      const dz = playerPos.z - root.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 5.5 && dist > 0.25) {
        const targetAngle = Math.atan2(dx, dz);
        const rel = shortestAngleDiff(root.rotation.y, targetAngle);
        if (pose === 'sitting') {
          headGroup.rotation.y += (Math.max(-0.75, Math.min(0.75, rel)) - headGroup.rotation.y) * Math.min(1, safeDt * 5);
        } else {
          root.rotation.y += shortestAngleDiff(root.rotation.y, targetAngle) * Math.min(1, safeDt * 4);
          headGroup.rotation.y *= 0.9;
        }
      } else {
        if (pose !== 'sitting') {
          root.rotation.y += shortestAngleDiff(root.rotation.y, baseRotationY) * Math.min(1, safeDt * 2.5);
        }
        headGroup.rotation.y *= 0.92;
      }
    }
  }

  return {
    id: id || `npc_${role}_${Math.round(position.x)}_${Math.round(position.z)}`,
    name,
    role,
    mesh: root,
    position: livePos,
    radius,
    dialogues,
    update,
  };
}
