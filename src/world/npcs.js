import * as THREE from 'three';
import { resolveCircleVsBuilding } from '../vehicle/physics.js';
import {
  NAMED_NPCS,
  PEDESTRIAN_CONFIG,
  resolveLocationPosition,
} from './locationsConfig.js';

/**
 * Sistema ligero de peatones y NPCs con diálogo para Navalcarnero.
 *
 * Optimizado para 60 FPS:
 *  - Geometrías compartidas entre todos los peatones y NPCs.
 *  - Materiales compartidos por paleta de ropa.
 *  - Sombra de contacto ligera (CircleGeometry) en lugar de castShadow por peatón.
 *  - Colisiones 2D reutilizando el grid espacial `collisionWorld` existente.
 *  - Reacción básica ante la cercanía del coche o del jugador a pie.
 */

const NPC_RADIUS = 0.38;
const MAX_ACTIVE_DIST_SQ = 185 * 185; // Pausa animación detallada si están muy lejos

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function createSharedGeometries() {
  return {
    torso: new THREE.BoxGeometry(0.42, 0.52, 0.23),
    head: new THREE.BoxGeometry(0.24, 0.26, 0.24),
    hair: new THREE.BoxGeometry(0.26, 0.09, 0.26),
    arm: new THREE.BoxGeometry(0.115, 0.48, 0.12),
    leg: new THREE.BoxGeometry(0.145, 0.72, 0.155),
    shadow: new THREE.CircleGeometry(0.32, 12),
    badge: new THREE.OctahedronGeometry(0.14, 0),
  };
}

function buildStylizedHuman(geos, mats, { isNamed = false, accentColor = '#38bdf8' } = {}) {
  const root = new THREE.Group();

  const bodyRig = new THREE.Group();
  root.add(bodyRig);

  // Torso
  const torso = new THREE.Mesh(geos.torso, mats.jacket);
  torso.position.set(0, 1.06, 0);
  bodyRig.add(torso);

  // Cabeza + pelo
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.46, 0);
  bodyRig.add(headGroup);

  const head = new THREE.Mesh(geos.head, mats.skin);
  headGroup.add(head);

  const hair = new THREE.Mesh(geos.hair, mats.hair);
  hair.position.set(0, 0.12, 0.01);
  headGroup.add(hair);

  // Brazos
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.27, 1.28, 0);
  const leftArm = new THREE.Mesh(geos.arm, mats.jacket);
  leftArm.position.set(0, -0.22, 0);
  leftArmPivot.add(leftArm);
  bodyRig.add(leftArmPivot);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.27, 1.28, 0);
  const rightArm = new THREE.Mesh(geos.arm, mats.jacket);
  rightArm.position.set(0, -0.22, 0);
  rightArmPivot.add(rightArm);
  bodyRig.add(rightArmPivot);

  // Piernas
  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.11, 0.78, 0);
  const leftLeg = new THREE.Mesh(geos.leg, mats.pants);
  leftLeg.position.set(0, -0.36, 0);
  leftLegPivot.add(leftLeg);
  bodyRig.add(leftLegPivot);

  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.11, 0.78, 0);
  const rightLeg = new THREE.Mesh(geos.leg, mats.pants);
  rightLeg.position.set(0, -0.36, 0);
  rightLegPivot.add(rightLeg);
  bodyRig.add(rightLegPivot);

  // Sombra de contacto
  const shadow = new THREE.Mesh(geos.shadow, mats.shadow);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  root.add(shadow);

  // Indicador flotante sutil para NPCs con diálogo
  let markerMesh = null;
  if (isNamed) {
    const markerMat = new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: new THREE.Color(accentColor),
      emissiveIntensity: 0.85,
      roughness: 0.25,
    });
    markerMesh = new THREE.Mesh(geos.badge, markerMat);
    markerMesh.position.set(0, 2.05, 0);
    root.add(markerMesh);
  }

  return {
    root,
    bodyRig,
    leftArmPivot,
    rightArmPivot,
    leftLegPivot,
    rightLegPivot,
    markerMesh,
  };
}

export function createNPCSystem({
  scene,
  mapData,
  collisionWorld,
  landmarks,
  plazaCenter,
  findSafePoint,
  interactionSystem,
  onStartDialogue,
  count = PEDESTRIAN_CONFIG.count,
}) {
  const npcGroup = new THREE.Group();
  npcGroup.name = 'NavalcarneroNPCs';
  scene.add(npcGroup);

  const geos = createSharedGeometries();
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });

  // Pool de materiales por paleta para evitar duplicados
  const paletteMats = PEDESTRIAN_CONFIG.palettes.map((p) => ({
    jacket: new THREE.MeshStandardMaterial({ color: p.jacket, roughness: 0.72 }),
    pants: new THREE.MeshStandardMaterial({ color: p.pants, roughness: 0.84 }),
    hair: new THREE.MeshStandardMaterial({ color: p.hair, roughness: 0.88 }),
    skin: new THREE.MeshStandardMaterial({ color: p.skin, roughness: 0.74 }),
    shadow: shadowMat,
  }));

  function isClear(x, z, radius = NPC_RADIUS + 0.12) {
    const nearby = collisionWorld.query(x, z, radius + 1.5);
    for (const b of nearby) {
      if (resolveCircleVsBuilding(x, z, radius, b)) return false;
    }
    return true;
  }

  // Recopilar puntos de paseo en plazas/parques y aceras cercanas al centro
  const plazaAnchor = plazaCenter || { x: -66, z: 9 };
  const areaAnchors = [
    { x: plazaAnchor.x, z: plazaAnchor.z, radius: 22 },
  ];

  for (const area of mapData?.areas || []) {
    if (!area.polygon || area.polygon.length < 3) continue;
    let cx = 0;
    let cz = 0;
    for (const p of area.polygon) {
      cx += p.x;
      cz += p.z;
    }
    cx /= area.polygon.length;
    cz /= area.polygon.length;
    // Priorizar plazas y parques a menos de 380 m de la Plaza de Segovia
    if (Math.hypot(cx - plazaAnchor.x, cz - plazaAnchor.z) < 380) {
      areaAnchors.push({ x: cx, z: cz, radius: 16 });
    }
  }

  // Recopilar tramos de calles caminables (aceras aproximadas con desplazamiento lateral)
  const streetPaths = [];
  for (const road of mapData?.roads || []) {
    if (!road.points || road.points.length < 2) continue;
    const mid = road.points[Math.floor(road.points.length / 2)];
    if (Math.hypot(mid.x - plazaAnchor.x, mid.z - plazaAnchor.z) > 420) continue;
    // Evitar autopistas/carreteras rápidas si existen
    if (road.type === 'motorway' || road.type === 'trunk') continue;
    streetPaths.push(road.points);
  }

  function pickAreaWaypoint(anchor) {
    for (let attempt = 0; attempt < 8; attempt++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = 3 + Math.random() * anchor.radius;
      const x = anchor.x + Math.cos(ang) * dist;
      const z = anchor.z + Math.sin(ang) * dist;
      if (isClear(x, z)) return { x, z };
    }
    return findSafePoint ? findSafePoint(anchor.x, anchor.z, 0.7) : { x: anchor.x, z: anchor.z };
  }

  function getSidewalkPoint(points, idx, side) {
    const p = points[idx];
    const next = points[Math.min(points.length - 1, idx + 1)];
    const prev = points[Math.max(0, idx - 1)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    // Desplazamiento lateral suave hacia la acera (~2.6 m)
    const nx = (-dz / len) * 2.6 * side;
    const nz = (dx / len) * 2.6 * side;
    return { x: p.x + nx, z: p.z + nz };
  }

  // 1. Spawnear peatones errantes
  const pedestrians = [];
  const totalPeds = Math.max(8, Math.min(60, count));

  for (let i = 0; i < totalPeds; i++) {
    const mats = paletteMats[i % paletteMats.length];
    const rig = buildStylizedHuman(geos, mats, { isNamed: false });
    const scale = 0.92 + Math.random() * 0.14;
    rig.root.scale.setScalar(scale);

    const isPlazaWalker = i < totalPeds * PEDESTRIAN_CONFIG.plazaWanderRatio || streetPaths.length === 0;

    let x = plazaAnchor.x;
    let z = plazaAnchor.z;
    let mode = 'area';
    let anchor = areaAnchors[0];
    let target = { x, z };
    let path = null;
    let pathIndex = 0;
    let pathDir = 1;
    let sidewalkSide = Math.random() < 0.5 ? 1 : -1;

    if (isPlazaWalker) {
      // Más concentración en la Plaza de Segovia para que se sienta viva desde el primer segundo
      anchor = i < totalPeds * 0.3 ? areaAnchors[0] : areaAnchors[i % areaAnchors.length];
      const spawn = pickAreaWaypoint(anchor);
      x = spawn.x;
      z = spawn.z;
      target = pickAreaWaypoint(anchor);
    } else {
      mode = 'street';
      path = streetPaths[i % streetPaths.length];
      pathIndex = Math.floor(Math.random() * path.length);
      pathDir = Math.random() < 0.5 ? 1 : -1;
      const rawSpawn = getSidewalkPoint(path, pathIndex, sidewalkSide);
      const safeSpawn = isClear(rawSpawn.x, rawSpawn.z)
        ? rawSpawn
        : findSafePoint
          ? findSafePoint(rawSpawn.x, rawSpawn.z, 0.7)
          : rawSpawn;
      x = safeSpawn.x;
      z = safeSpawn.z;

      const nextIdx = Math.max(0, Math.min(path.length - 1, pathIndex + pathDir));
      target = getSidewalkPoint(path, nextIdx, sidewalkSide);
    }

    const heading = Math.atan2(-(target.x - x), -(target.z - z));
    rig.root.position.set(x, 0, z);
    rig.root.rotation.y = heading;
    npcGroup.add(rig.root);

    pedestrians.push({
      rig,
      x,
      z,
      heading,
      speed:
        PEDESTRIAN_CONFIG.walkSpeedMin +
        Math.random() * (PEDESTRIAN_CONFIG.walkSpeedMax - PEDESTRIAN_CONFIG.walkSpeedMin),
      walkPhase: Math.random() * Math.PI * 2,
      pauseTimer: Math.random() * 1.5,
      stuckTimer: 0,
      mode,
      anchor,
      target,
      path,
      pathIndex,
      pathDir,
      sidewalkSide,
    });
  }

  // 2. Spawnear NPCs con nombre y diálogo
  const namedNpcs = [];
  for (const cfg of NAMED_NPCS) {
    const pos = resolveLocationPosition(cfg, landmarks, findSafePoint);
    const mats = {
      jacket: new THREE.MeshStandardMaterial({ color: cfg.palette.jacket, roughness: 0.68 }),
      pants: new THREE.MeshStandardMaterial({ color: cfg.palette.pants, roughness: 0.82 }),
      hair: new THREE.MeshStandardMaterial({ color: cfg.palette.hair, roughness: 0.85 }),
      skin: new THREE.MeshStandardMaterial({ color: cfg.palette.skin, roughness: 0.72 }),
      shadow: shadowMat,
    };
    const rig = buildStylizedHuman(geos, mats, {
      isNamed: true,
      accentColor: cfg.palette.accent || '#38bdf8',
    });

    rig.root.position.set(pos.x, 0, pos.z);
    rig.root.rotation.y = cfg.heading || 0;
    npcGroup.add(rig.root);

    const npcObj = {
      id: cfg.id,
      name: cfg.name,
      role: cfg.role,
      dialogue: cfg.dialogue,
      x: pos.x,
      z: pos.z,
      baseHeading: cfg.heading || 0,
      heading: cfg.heading || 0,
      rig,
      idlePhase: Math.random() * Math.PI * 2,
    };
    namedNpcs.push(npcObj);

    // Registrar zona interactiva en el sistema de interacciones
    if (interactionSystem) {
      interactionSystem.registerZone({
        id: cfg.id,
        type: 'npc',
        x: pos.x,
        z: pos.z,
        radius: cfg.radius || 3.2,
        label: `Hablar con ${cfg.name}`,
        data: npcObj,
        onInteract: () => {
          onStartDialogue?.({
            speaker: cfg.name,
            role: cfg.role,
            lines: cfg.dialogue,
          });
        },
      });
    }
  }

  function advanceWaypoint(ped) {
    if (ped.mode === 'street' && ped.path && ped.path.length >= 2) {
      let nextIdx = ped.pathIndex + ped.pathDir;
      if (nextIdx >= ped.path.length || nextIdx < 0) {
        ped.pathDir *= -1;
        nextIdx = Math.max(0, Math.min(ped.path.length - 1, ped.pathIndex + ped.pathDir));
      }
      ped.pathIndex = nextIdx;
      ped.target = getSidewalkPoint(ped.path, nextIdx, ped.sidewalkSide);
    } else {
      ped.target = pickAreaWaypoint(ped.anchor);
      ped.pauseTimer = 0.6 + Math.random() * 2.2;
    }
  }

  function setVisible(visible) {
    npcGroup.visible = visible;
  }

  let globalTime = 0;

  function update(dt, playerState, carState, isOnFoot) {
    if (!npcGroup.visible) return;
    const step = Math.min(dt, 0.05);
    globalTime += step;

    const refX = playerState?.x ?? 0;
    const refZ = playerState?.z ?? 0;

    // --- Actualizar peatones errantes ---
    for (const ped of pedestrians) {
      const distPlayerSq = (ped.x - refX) ** 2 + (ped.z - refZ) ** 2;
      if (distPlayerSq > MAX_ACTIVE_DIST_SQ) {
        ped.rig.root.visible = false;
        continue;
      }
      ped.rig.root.visible = true;

      // Comprobar reacción ante coche cercano
      let reacting = false;
      let moveVx = 0;
      let moveVz = 0;
      let desiredHeading = ped.heading;

      if (carState) {
        const dxCar = ped.x - carState.x;
        const dzCar = ped.z - carState.z;
        const distCar = Math.hypot(dxCar, dzCar);

        if (distCar < PEDESTRIAN_CONFIG.carAvoidRadius) {
          reacting = true;
          // Mirar hacia el coche y apartarse suavemente si está muy cerca
          desiredHeading = Math.atan2(dxCar, dzCar);
          if (distCar < 4.5 && distCar > 0.05) {
            const awayX = dxCar / distCar;
            const awayZ = dzCar / distCar;
            moveVx = awayX * 2.1;
            moveVz = awayZ * 2.1;
          }
        }
      }

      // Reacción ante el jugador a pie si se acerca mucho
      if (!reacting && isOnFoot && playerState) {
        const dxP = ped.x - playerState.x;
        const dzP = ped.z - playerState.z;
        const distP = Math.hypot(dxP, dzP);

        if (distP < PEDESTRIAN_CONFIG.playerReactRadius) {
          reacting = true;
          desiredHeading = Math.atan2(dxP, dzP);
          if (distP < 1.35 && distP > 0.05) {
            moveVx = (dxP / distP) * 0.9;
            moveVz = (dzP / distP) * 0.9;
          }
        }
      }

      if (!reacting) {
        if (ped.pauseTimer > 0) {
          ped.pauseTimer -= step;
        } else {
          const toX = ped.target.x - ped.x;
          const toZ = ped.target.z - ped.z;
          const distTarget = Math.hypot(toX, toZ);

          if (distTarget < 1.2) {
            advanceWaypoint(ped);
          } else {
            const dirX = toX / distTarget;
            const dirZ = toZ / distTarget;
            moveVx = dirX * ped.speed;
            moveVz = dirZ * ped.speed;
            desiredHeading = Math.atan2(-dirX, -dirZ);
          }
        }
      }

      // Integrar movimiento + colisión con edificios
      const prevX = ped.x;
      const prevZ = ped.z;
      ped.x += moveVx * step;
      ped.z += moveVz * step;

      if (moveVx !== 0 || moveVz !== 0) {
        const nearby = collisionWorld.query(ped.x, ped.z, 1.8);
        let hitBuilding = false;
        for (const b of nearby) {
          const hit = resolveCircleVsBuilding(ped.x, ped.z, NPC_RADIUS, b);
          if (hit) {
            hitBuilding = true;
            ped.x += hit.pushX;
            ped.z += hit.pushZ;
          }
        }

        if (hitBuilding && !reacting) {
          ped.stuckTimer += step;
          if (ped.stuckTimer > 0.45) {
            ped.stuckTimer = 0;
            advanceWaypoint(ped);
          }
        } else {
          ped.stuckTimer = Math.max(0, ped.stuckTimer - step);
        }
      }

      // Giro suave hacia la orientación deseada
      const diff = normalizeAngle(desiredHeading - ped.heading);
      ped.heading = normalizeAngle(ped.heading + diff * Math.min(1, step * 6.5));

      ped.rig.root.position.set(ped.x, 0, ped.z);
      ped.rig.root.rotation.y = ped.heading;

      // Animación de caminar o reposo
      const actualSpeed = Math.hypot(ped.x - prevX, ped.z - prevZ) / Math.max(step, 0.001);
      if (actualSpeed > 0.2) {
        ped.walkPhase += step * 7.2 * Math.min(1.35, actualSpeed * 0.65);
        const swing = Math.sin(ped.walkPhase);
        ped.rig.leftLegPivot.rotation.x = swing * 0.48;
        ped.rig.rightLegPivot.rotation.x = -swing * 0.48;
        ped.rig.leftArmPivot.rotation.x = -swing * 0.42;
        ped.rig.rightArmPivot.rotation.x = swing * 0.42;
        ped.rig.bodyRig.position.y = Math.abs(swing) * 0.035;
      } else {
        ped.rig.leftLegPivot.rotation.x = THREE.MathUtils.lerp(ped.rig.leftLegPivot.rotation.x, 0, step * 8);
        ped.rig.rightLegPivot.rotation.x = THREE.MathUtils.lerp(ped.rig.rightLegPivot.rotation.x, 0, step * 8);
        ped.rig.leftArmPivot.rotation.x = THREE.MathUtils.lerp(ped.rig.leftArmPivot.rotation.x, 0, step * 8);
        ped.rig.rightArmPivot.rotation.x = THREE.MathUtils.lerp(ped.rig.rightArmPivot.rotation.x, 0, step * 8);
        ped.rig.bodyRig.position.y = THREE.MathUtils.lerp(ped.rig.bodyRig.position.y, 0, step * 8);
      }
    }

    // --- Actualizar NPCs con nombre ---
    for (const npc of namedNpcs) {
      const dx = refX - npc.x;
      const dz = refZ - npc.z;
      const dist = Math.hypot(dx, dz);

      const targetHeading = dist < 7.5 ? Math.atan2(-dx, -dz) : npc.baseHeading;
      const diff = normalizeAngle(targetHeading - npc.heading);
      npc.heading = normalizeAngle(npc.heading + diff * Math.min(1, step * 5.0));
      npc.rig.root.rotation.y = npc.heading;

      // Respiración suave + baliza flotante
      npc.idlePhase += step * 2.1;
      npc.rig.bodyRig.position.y = Math.sin(npc.idlePhase) * 0.014;
      if (npc.rig.markerMesh) {
        npc.rig.markerMesh.position.y = 2.05 + Math.sin(globalTime * 2.8 + npc.x) * 0.09;
        npc.rig.markerMesh.rotation.y = globalTime * 1.6;
      }
    }
  }

  return {
    group: npcGroup,
    pedestrians,
    namedNpcs,
    setVisible,
    update,
  };
}
