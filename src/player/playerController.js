import { resolveCircleVsBuilding } from '../vehicle/physics.js';

/**
 * Controlador de movimiento a pie estilo GTA:
 * - Movimiento relativo a la orientación de la cámara (WASD / Flechas).
 * - Correr con Shift, salto pequeño con Espacio.
 * - Reutiliza el grid espacial y colisiones 2D de edificios con radio 0.4 m
 *   para poder pasar por callejones y plazas estrechas.
 * - Colisión suave contra el coche aparcado y búsqueda de punto seguro al salir o teletransportarse.
 */

const WALK_SPEED = 4.6; // m/s (~16.5 km/h)
const RUN_SPEED = 8.4; // m/s (~30 km/h)
const ACCEL_GROUND = 28;
const DECEL_GROUND = 22;
const JUMP_VELOCITY = 5.4;
const GRAVITY = 16.5;
const PLAYER_RADIUS = 0.4;
const MAP_BOUNDARY = 1160;

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function createPlayerController(collisionWorld) {
  const state = {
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

  let jumpLatch = false;

  /**
   * Comprueba si un punto (x, z) está libre de colisiones con edificios para un radio dado.
   */
  function isClearOfBuildings(x, z, radius = PLAYER_RADIUS + 0.08) {
    const nearby = collisionWorld.query(x, z, radius + 2.0);
    for (const b of nearby) {
      if (resolveCircleVsBuilding(x, z, radius, b)) return false;
    }
    return true;
  }

  /**
   * Encuentra el punto libre de edificios más cercano alrededor de (tx, tz).
   */
  function findSafePoint(tx, tz, radius = PLAYER_RADIUS + 0.15) {
    if (isClearOfBuildings(tx, tz, radius)) return { x: tx, z: tz };
    for (let r = 1.5; r <= 36; r += 1.5) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const cx = tx + Math.cos(a) * r;
        const cz = tz + Math.sin(a) * r;
        if (isClearOfBuildings(cx, cz, radius)) {
          return { x: cx, z: cz };
        }
      }
    }
    return { x: tx, z: tz };
  }

  /**
   * Coloca al jugador junto a la puerta del conductor (o un lado libre) al bajar del coche.
   */
  function placeNearCar(carState) {
    const rightX = Math.cos(carState.heading);
    const rightZ = -Math.sin(carState.heading);
    const fwdX = -Math.sin(carState.heading);
    const fwdZ = -Math.cos(carState.heading);

    // Prioridad: lado izquierdo (conductor), lado derecho, atrás, delante
    const offsets = [
      { x: -rightX * 2.15, z: -rightZ * 2.15 },
      { x: rightX * 2.15, z: rightZ * 2.15 },
      { x: -fwdX * 3.1, z: -fwdZ * 3.1 },
      { x: fwdX * 3.1, z: fwdZ * 3.1 },
    ];

    let chosen = null;
    for (const off of offsets) {
      const cx = carState.x + off.x;
      const cz = carState.z + off.z;
      if (isClearOfBuildings(cx, cz, PLAYER_RADIUS + 0.15)) {
        chosen = { x: cx, z: cz };
        break;
      }
    }

    if (!chosen) {
      chosen = findSafePoint(carState.x - rightX * 2.15, carState.z - rightZ * 2.15);
    }

    state.x = chosen.x;
    state.y = 0;
    state.z = chosen.z;
    state.vx = 0;
    state.vy = 0;
    state.vz = 0;
    state.heading = carState.heading;
    state.speed = 0;
    state.speedKmh = 0;
    state.running = false;
    state.grounded = true;
    state.active = true;
  }

  function teleportTo(x, z, heading = state.heading) {
    const safe = findSafePoint(x, z, PLAYER_RADIUS + 0.2);
    state.x = safe.x;
    state.y = 0;
    state.z = safe.z;
    state.vx = 0;
    state.vy = 0;
    state.vz = 0;
    state.heading = heading;
    state.speed = 0;
    state.speedKmh = 0;
    state.grounded = true;
  }

  function distanceToCar(carState) {
    return Math.hypot(state.x - carState.x, state.z - carState.z);
  }

  function isNearCar(carState, maxDistance = 4.8) {
    return distanceToCar(carState) <= maxDistance;
  }

  function update(input, cameraYaw, carState, dt) {
    const step = Math.min(dt, 0.05);

    // Dirección deseada en relación a la orientación de la cámara
    const moveForward = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
    const moveRight = (input.right ? 1 : 0) - (input.left ? 1 : 0);

    // Cámara mirando hacia (-sin(yaw), -cos(yaw)); derecha = (cos(yaw), -sin(yaw))
    const camFwdX = -Math.sin(cameraYaw);
    const camFwdZ = -Math.cos(cameraYaw);
    const camRightX = Math.cos(cameraYaw);
    const camRightZ = -Math.sin(cameraYaw);

    let dirX = camFwdX * moveForward + camRightX * moveRight;
    let dirZ = camFwdZ * moveForward + camRightZ * moveRight;
    const dirLen = Math.hypot(dirX, dirZ);

    const wantsRun = Boolean(input.sprint);
    const targetMaxSpeed = wantsRun ? RUN_SPEED : WALK_SPEED;

    if (dirLen > 0.01) {
      dirX /= dirLen;
      dirZ /= dirLen;

      const targetVx = dirX * targetMaxSpeed;
      const targetVz = dirZ * targetMaxSpeed;
      const rate = 1 - Math.exp(-ACCEL_GROUND * step);
      state.vx += (targetVx - state.vx) * rate;
      state.vz += (targetVz - state.vz) * rate;

      // Rotar suavemente al personaje hacia la dirección de avance
      const targetHeading = Math.atan2(-dirX, -dirZ);
      const diff = normalizeAngle(targetHeading - state.heading);
      state.heading = normalizeAngle(state.heading + diff * Math.min(1, step * 12));
      state.running = wantsRun;
    } else {
      const rate = Math.exp(-DECEL_GROUND * step);
      state.vx *= rate;
      state.vz *= rate;
      if (Math.hypot(state.vx, state.vz) < 0.05) {
        state.vx = 0;
        state.vz = 0;
      }
      state.running = false;
    }

    // Salto pequeño con Espacio (un salto por pulsación)
    const jumpPressed = Boolean(input.handbrake || input.jump);
    if (jumpPressed && !jumpLatch && state.grounded) {
      state.vy = JUMP_VELOCITY;
      state.grounded = false;
    }
    jumpLatch = jumpPressed;

    // Física vertical
    if (!state.grounded) {
      state.vy -= GRAVITY * step;
      state.y += state.vy * step;
      if (state.y <= 0) {
        state.y = 0;
        state.vy = 0;
        state.grounded = true;
      }
    }

    // Integrar posición horizontal
    state.x += state.vx * step;
    state.z += state.vz * step;

    // Colisiones con edificios (radio 0.4 m usando el mismo grid espacial que el coche)
    const nearby = collisionWorld.query(state.x, state.z, 2.5);
    if (nearby.length > 0) {
      for (let iter = 0; iter < 2; iter++) {
        let hitAny = false;
        for (const building of nearby) {
          const hit = resolveCircleVsBuilding(state.x, state.z, PLAYER_RADIUS, building);
          if (hit) {
            hitAny = true;
            state.x += hit.pushX;
            state.z += hit.pushZ;

            const vn = state.vx * hit.nx + state.vz * hit.nz;
            if (vn < 0) {
              state.vx -= vn * hit.nx;
              state.vz -= vn * hit.nz;
            }
          }
        }
        if (!hitAny) break;
      }
    }

    // Colisión suave con el coche aparcado (cápsula de 2 círculos en ejes del coche)
    if (carState) {
      const carFwdX = -Math.sin(carState.heading);
      const carFwdZ = -Math.cos(carState.heading);
      const carAxles = [1.15, -1.15];
      const minSep = PLAYER_RADIUS + 1.02;
      for (const off of carAxles) {
        const cx = carState.x + carFwdX * off;
        const cz = carState.z + carFwdZ * off;
        const dx = state.x - cx;
        const dz = state.z - cz;
        const dSq = dx * dx + dz * dz;
        if (dSq < minSep * minSep && dSq > 1e-6) {
          const d = Math.sqrt(dSq);
          const nx = dx / d;
          const nz = dz / d;
          const pen = minSep - d;
          state.x += nx * pen;
          state.z += nz * pen;
        }
      }
    }

    // Límite suave del mapa adaptado al radio real de mapData
    const mapBoundary = Math.max(MAP_BOUNDARY, (collisionWorld.mapRadius || 1200) - 40);
    const distFromOrigin = Math.hypot(state.x, state.z);
    if (distFromOrigin > mapBoundary) {
      const inv = mapBoundary / distFromOrigin;
      state.x *= inv;
      state.z *= inv;
    }

    state.speed = Math.hypot(state.vx, state.vz);
    state.speedKmh = Math.round(state.speed * 3.6);
  }

  return {
    state,
    update,
    placeNearCar,
    teleportTo,
    distanceToCar,
    isNearCar,
    findSafePoint,
  };
}
