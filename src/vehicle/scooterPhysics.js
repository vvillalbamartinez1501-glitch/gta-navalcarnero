import { resolveCircleVsBuilding } from './physics.js';

/**
 * Física ágil y directa para el patinete eléctrico urbano:
 * - Movimiento relativo a la cámara (WASD / Flechas) con giro casi instantáneo y sin derrape pesado.
 * - Velocidad crucero ~15.2 m/s (~55 km/h) y boost suave con Shift hasta ~19.5 m/s (~70 km/h).
 * - Colisión circular 2D ligera (radio 0.6 m) contra edificios (respetando patios/huecos),
 *   coche aparcado y borde del mapa.
 * - Pequeño salto con Espacio (con cooldown corto) para sortear bordillos u obstáculos bajos.
 */

const CRUISE_SPEED = 15.2; // ~55 km/h
const BOOST_SPEED = 19.5; // ~70 km/h
const ACCEL_RATE = 14.5;
const DECEL_RATE = 11.5;
const BRAKE_RATE = 20.0;
const TURN_RATE = 15.5;
const SCOOTER_RADIUS = 0.6;
const JUMP_VELOCITY = 4.6;
const GRAVITY = 16.5;
const JUMP_COOLDOWN = 0.35;
const MAP_BOUNDARY = 1160;

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function createScooterPhysics(collisionWorld) {
  const state = {
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    heading: 0,
    steerAngle: 0,
    forwardSpeed: 0,
    speed: 0,
    speedKmh: 0,
    accelInput: 0,
    braking: false,
    boosting: false,
    grounded: true,
    mounted: false,
    onScooter: true,
  };

  let jumpLatch = false;
  let jumpCooldownTimer = 0;

  function isClearOfBuildings(x, z, radius = SCOOTER_RADIUS + 0.1) {
    const nearby = collisionWorld.query(x, z, radius + 2.0);
    for (const b of nearby) {
      if (resolveCircleVsBuilding(x, z, radius, b)) return false;
    }
    return true;
  }

  function findSafePoint(tx, tz, radius = SCOOTER_RADIUS + 0.15) {
    if (isClearOfBuildings(tx, tz, radius)) return { x: tx, z: tz };
    for (let r = 1.4; r <= 36; r += 1.4) {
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

  function placeNearCar(carState) {
    const rightX = Math.cos(carState.heading);
    const rightZ = -Math.sin(carState.heading);
    const fwdX = -Math.sin(carState.heading);
    const fwdZ = -Math.cos(carState.heading);

    const offsets = [
      { x: rightX * 2.5, z: rightZ * 2.5 },
      { x: -rightX * 2.5, z: -rightZ * 2.5 },
      { x: -fwdX * 3.4, z: -fwdZ * 3.4 },
      { x: fwdX * 3.4, z: fwdZ * 3.4 },
    ];

    let chosen = null;
    for (const off of offsets) {
      const cx = carState.x + off.x;
      const cz = carState.z + off.z;
      if (isClearOfBuildings(cx, cz, SCOOTER_RADIUS + 0.15)) {
        chosen = { x: cx, z: cz };
        break;
      }
    }
    if (!chosen) {
      chosen = findSafePoint(carState.x + rightX * 2.5, carState.z + rightZ * 2.5);
    }

    state.x = chosen.x;
    state.y = 0;
    state.z = chosen.z;
    state.vx = 0;
    state.vy = 0;
    state.vz = 0;
    state.heading = carState.heading;
    state.steerAngle = 0;
    state.forwardSpeed = 0;
    state.speed = 0;
    state.speedKmh = 0;
    state.accelInput = 0;
    state.braking = false;
    state.boosting = false;
    state.grounded = true;
  }

  function placeAt(x, z, heading = state.heading) {
    const safe = findSafePoint(x, z, SCOOTER_RADIUS + 0.12);
    state.x = safe.x;
    state.y = 0;
    state.z = safe.z;
    state.vx = 0;
    state.vy = 0;
    state.vz = 0;
    state.heading = heading;
    state.steerAngle = 0;
    state.forwardSpeed = 0;
    state.speed = 0;
    state.speedKmh = 0;
    state.accelInput = 0;
    state.braking = false;
    state.boosting = false;
    state.grounded = true;
  }

  function getDismountPoint() {
    const rightX = Math.cos(state.heading);
    const rightZ = -Math.sin(state.heading);
    const fwdX = -Math.sin(state.heading);
    const fwdZ = -Math.cos(state.heading);

    const candidates = [
      { x: state.x - rightX * 1.15, z: state.z - rightZ * 1.15 },
      { x: state.x + rightX * 1.15, z: state.z + rightZ * 1.15 },
      { x: state.x - fwdX * 1.25, z: state.z - fwdZ * 1.25 },
      { x: state.x + fwdX * 1.25, z: state.z + fwdZ * 1.25 },
    ];

    for (const pt of candidates) {
      if (isClearOfBuildings(pt.x, pt.z, 0.48)) {
        return pt;
      }
    }
    return findSafePoint(state.x, state.z, 0.48);
  }

  function distanceTo(otherState) {
    if (!otherState) return Infinity;
    return Math.hypot(state.x - otherState.x, state.z - otherState.z);
  }

  function isNear(otherState, maxDistance = 4.2) {
    return distanceTo(otherState) <= maxDistance;
  }

  function resolveCollisions(carState) {
    // 1. Colisión 2D circular ligera contra edificios (respetando patios/huecos)
    const nearby = collisionWorld.query(state.x, state.z, 2.8);
    if (nearby.length > 0) {
      for (let iter = 0; iter < 2; iter++) {
        let hitAny = false;
        for (const building of nearby) {
          const hit = resolveCircleVsBuilding(state.x, state.z, SCOOTER_RADIUS, building);
          if (hit) {
            hitAny = true;
            state.x += hit.pushX;
            state.z += hit.pushZ;

            const vn = state.vx * hit.nx + state.vz * hit.nz;
            if (vn < 0) {
              state.vx -= vn * hit.nx;
              state.vz -= vn * hit.nz;
              state.vx *= 0.9;
              state.vz *= 0.9;
            }
          }
        }
        if (!hitAny) break;
      }
    }

    // 2. Colisión suave con el coche aparcado (cápsula de 2 círculos)
    if (carState) {
      const carFwdX = -Math.sin(carState.heading);
      const carFwdZ = -Math.cos(carState.heading);
      const carAxles = [1.15, -1.15];
      const minSep = SCOOTER_RADIUS + 1.02;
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

          const vn = state.vx * nx + state.vz * nz;
          if (vn < 0) {
            state.vx -= vn * nx;
            state.vz -= vn * nz;
          }
        }
      }
    }

    // 3. Límite suave del mapa
    const mapBoundary = Math.max(MAP_BOUNDARY, (collisionWorld.mapRadius || 1200) - 40);
    const distFromOrigin = Math.hypot(state.x, state.z);
    if (distFromOrigin > mapBoundary) {
      const inv = mapBoundary / distFromOrigin;
      state.x *= inv;
      state.z *= inv;
      state.vx *= 0.4;
      state.vz *= 0.4;
    }
  }

  function updateVertical(jumpPressed, step) {
    if (jumpCooldownTimer > 0) {
      jumpCooldownTimer = Math.max(0, jumpCooldownTimer - step);
    }

    if (jumpPressed && !jumpLatch && state.grounded && jumpCooldownTimer <= 0) {
      state.vy = JUMP_VELOCITY;
      state.grounded = false;
    }
    jumpLatch = jumpPressed;

    if (!state.grounded) {
      state.vy -= GRAVITY * step;
      state.y += state.vy * step;
      if (state.y <= 0) {
        state.y = 0;
        state.vy = 0;
        state.grounded = true;
        jumpCooldownTimer = JUMP_COOLDOWN;
      }
    }
  }

  function update(input, cameraYaw, carState, dt) {
    const step = Math.min(dt, 0.05);
    state.mounted = true;

    const moveForward = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
    const moveRight = (input.right ? 1 : 0) - (input.left ? 1 : 0);

    const camFwdX = -Math.sin(cameraYaw);
    const camFwdZ = -Math.cos(cameraYaw);
    const camRightX = Math.cos(cameraYaw);
    const camRightZ = -Math.sin(cameraYaw);

    let dirX = camFwdX * moveForward + camRightX * moveRight;
    let dirZ = camFwdZ * moveForward + camRightZ * moveRight;
    const dirLen = Math.hypot(dirX, dirZ);

    const curSpeed = Math.hypot(state.vx, state.vz);
    const wantsBoost = Boolean(input.sprint) && dirLen > 0.01;
    const targetMaxSpeed = wantsBoost ? BOOST_SPEED : CRUISE_SPEED;

    let braking = false;
    let steerTarget = 0;

    if (dirLen > 0.01) {
      dirX /= dirLen;
      dirZ /= dirLen;

      // Detectar si el jugador está frenando/invirtiendo bruscamente la dirección actual
      const dotVel = curSpeed > 1.5 ? (state.vx * dirX + state.vz * dirZ) / curSpeed : 1;
      braking = dotVel < -0.25;

      const rate = 1 - Math.exp(-(braking ? BRAKE_RATE : ACCEL_RATE) * step);
      const targetVx = dirX * targetMaxSpeed;
      const targetVz = dirZ * targetMaxSpeed;
      state.vx += (targetVx - state.vx) * rate;
      state.vz += (targetVz - state.vz) * rate;

      // Giro ágil alineado con la dirección de avance
      const targetHeading = Math.atan2(-dirX, -dirZ);
      const diff = normalizeAngle(targetHeading - state.heading);
      state.heading = normalizeAngle(state.heading + diff * Math.min(1, step * TURN_RATE));
      steerTarget = Math.max(-1, Math.min(1, diff * 1.8));

      state.accelInput = braking ? -1 : 1;
      state.boosting = wantsBoost && !braking;
    } else {
      // Frenado rápido y limpio al soltar el acelerador
      const decel = Math.exp(-DECEL_RATE * step);
      state.vx *= decel;
      state.vz *= decel;
      if (Math.hypot(state.vx, state.vz) < 0.08) {
        state.vx = 0;
        state.vz = 0;
      }
      braking = curSpeed > 1.2;
      state.accelInput = 0;
      state.boosting = false;
    }

    state.steerAngle += (steerTarget - state.steerAngle) * Math.min(1, step * 14);
    state.braking = braking;

    const jumpPressed = Boolean(input.handbrake || input.jump);
    updateVertical(jumpPressed, step);

    state.x += state.vx * step;
    state.z += state.vz * step;

    resolveCollisions(carState);

    const fwdX = -Math.sin(state.heading);
    const fwdZ = -Math.cos(state.heading);
    state.forwardSpeed = state.vx * fwdX + state.vz * fwdZ;
    state.speed = Math.hypot(state.vx, state.vz);
    state.speedKmh = Math.round(state.speed * 3.6);
  }

  function updateParked(carState, dt) {
    const step = Math.min(dt, 0.05);
    state.mounted = false;
    state.boosting = false;
    state.accelInput = 0;
    state.steerAngle += (0 - state.steerAngle) * Math.min(1, step * 10);

    if (Math.hypot(state.vx, state.vz) > 0.05) {
      const decel = Math.exp(-14 * step);
      state.vx *= decel;
      state.vz *= decel;
      state.x += state.vx * step;
      state.z += state.vz * step;
      state.braking = true;
      resolveCollisions(carState);
    } else {
      state.vx = 0;
      state.vz = 0;
      state.braking = false;
    }

    updateVertical(false, step);

    const fwdX = -Math.sin(state.heading);
    const fwdZ = -Math.cos(state.heading);
    state.forwardSpeed = state.vx * fwdX + state.vz * fwdZ;
    state.speed = Math.hypot(state.vx, state.vz);
    state.speedKmh = Math.round(state.speed * 3.6);
  }

  return {
    state,
    update,
    updateParked,
    placeNearCar,
    placeAt,
    getDismountPoint,
    distanceTo,
    isNear,
    findSafePoint,
  };
}
