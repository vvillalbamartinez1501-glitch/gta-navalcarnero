import { pointInPolygon } from '../map/geo.js';

/**
 * Física de conducción estilo GTA arcade con derrape (Espacio) y sistema de colisiones
 * 2D por polígonos + AABB contra todos los edificios reales de OpenStreetMap.
 */

const MAX_SPEED = 36; // ~130 km/h
const MAX_REVERSE_SPEED = -12; // ~43 km/h
const ENGINE_ACCEL = 22;
const BRAKE_DECEL = 32;
const REVERSE_ACCEL = 14;
const COAST_DRAG = 4.2;
const AIR_DRAG = 0.012;
const MAX_STEER_RATE = 2.45; // rad/s
const CAR_COLLIDER_RADIUS = 1.1;
const CAR_AXLE_OFFSET = 1.15;
const MAP_BOUNDARY = 1160;

/**
 * Punto más cercano en un segmento 2D AB respecto a un punto P.
 */
function closestPointOnSegment(px, pz, ax, az, bx, bz) {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-8) return { x: ax, z: az };
  let t = ((px - ax) * abx + (pz - az) * abz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  return { x: ax + abx * t, z: az + abz * t };
}

/**
 * Comprueba si un círculo (cx, cz, radius) colisiona con un edificio y devuelve el vector de empuje.
 */
export function resolveCircleVsBuilding(cx, cz, radius, building) {
  // Rechazo rápido AABB
  if (
    cx + radius < building.minX ||
    cx - radius > building.maxX ||
    cz + radius < building.minZ ||
    cz - radius > building.maxZ
  ) {
    return null;
  }

  const poly = building.polygon;
  let bestDistSq = Infinity;
  let closestX = cx;
  let closestZ = cz;

  for (let i = 0, n = poly.length; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const cp = closestPointOnSegment(cx, cz, a.x, a.z, b.x, b.z);
    const dx = cx - cp.x;
    const dz = cz - cp.z;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      closestX = cp.x;
      closestZ = cp.z;
    }
  }

  let inside = pointInPolygon(cx, cz, poly);

  // Si el edificio tiene patios/huecos interiores, estar dentro de un hueco significa estar fuera del muro
  if (inside && Array.isArray(building.holes) && building.holes.length > 0) {
    for (const hole of building.holes) {
      if (pointInPolygon(cx, cz, hole)) {
        inside = false;
        // Comprobar distancia a las aristas del patio para no atravesar sus paredes interiores
        for (let i = 0, n = hole.length; i < n; i++) {
          const a = hole[i];
          const b = hole[(i + 1) % n];
          const cp = closestPointOnSegment(cx, cz, a.x, a.z, b.x, b.z);
          const dx = cx - cp.x;
          const dz = cz - cp.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            closestX = cp.x;
            closestZ = cp.z;
          }
        }
        break;
      }
    }
  }

  if (inside) {
    const dist = Math.sqrt(bestDistSq) || 0.001;
    const nx = (closestX - cx) / dist;
    const nz = (closestZ - cz) / dist;
    const pen = dist + radius;
    return { pushX: nx * pen, pushZ: nz * pen, nx, nz };
  }

  if (bestDistSq < radius * radius) {
    const dist = Math.sqrt(bestDistSq);
    let nx = 0;
    let nz = -1;
    if (dist > 1e-5) {
      nx = (cx - closestX) / dist;
      nz = (cz - closestZ) / dist;
    }
    const pen = radius - dist;
    return { pushX: nx * pen, pushZ: nz * pen, nx, nz };
  }

  return null;
}

/**
 * Busca un punto seguro libre de edificios cerca de la Plaza de Segovia.
 */
export function findSafeSpawnPoint(collisionWorld, plazaCenter = { x: -65.9, z: 9.4 }) {
  // Colocar el coche inicialmente un poco al sur del monumento central mirando hacia la plaza y la iglesia
  const baseX = plazaCenter.x;
  const baseZ = plazaCenter.z + 13.5;

  const candidates = [{ x: baseX, z: baseZ }];
  for (let r = 4; r <= 50; r += 4) {
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      candidates.push({ x: baseX + Math.cos(ang) * r, z: baseZ + Math.sin(ang) * r });
    }
  }

  for (const pt of candidates) {
    const nearby = collisionWorld.query(pt.x, pt.z, 3.2);
    let clear = true;
    for (const b of nearby) {
      if (resolveCircleVsBuilding(pt.x, pt.z, 2.8, b)) {
        clear = false;
        break;
      }
    }
    if (clear) return pt;
  }
  return { x: baseX, z: baseZ };
}

export function createVehiclePhysics(collisionWorld, plazaCenter) {
  const spawn = findSafeSpawnPoint(collisionWorld, plazaCenter);

  const state = {
    x: spawn.x,
    z: spawn.z,
    vx: 0,
    vz: 0,
    heading: 0, // 0 = Norte (-Z)
    steerAngle: 0,
    forwardSpeed: 0,
    speedKmh: 0,
    accelInput: 0,
    braking: false,
    drifting: false,
    gear: 'N',
  };

  function respawn() {
    state.x = spawn.x;
    state.z = spawn.z;
    state.vx = 0;
    state.vz = 0;
    state.heading = 0;
    state.steerAngle = 0;
    state.forwardSpeed = 0;
    state.speedKmh = 0;
    state.drifting = false;
    state.braking = false;
    state.gear = 'N';
  }

  function update(input, dt) {
    // Limitar dt para estabilidad física
    const step = Math.min(dt, 0.05);

    // Vectores locales del coche: adelante (-Z rotado) y derecha (+X rotado)
    const fwdX = -Math.sin(state.heading);
    const fwdZ = -Math.cos(state.heading);
    const rightX = Math.cos(state.heading);
    const rightZ = -Math.sin(state.heading);

    // Descomponer velocidad actual en longitudinal y lateral
    let vForward = state.vx * fwdX + state.vz * fwdZ;
    let vLateral = state.vx * rightX + state.vz * rightZ;

    const throttle = (input.forward ? 1 : 0) - (input.backward ? 1 : 0);
    const steerTarget = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const handbrake = Boolean(input.handbrake);

    // Suavizar ángulo de dirección
    state.steerAngle += (steerTarget - state.steerAngle) * Math.min(1, step * 10);

    // Aceleración / frenado / marcha atrás
    let accel = 0;
    let braking = false;

    if (throttle > 0) {
      if (vForward < -0.5) {
        accel = BRAKE_DECEL;
        braking = true;
      } else {
        accel = ENGINE_ACCEL;
      }
    } else if (throttle < 0) {
      if (vForward > 0.5) {
        accel = -BRAKE_DECEL;
        braking = true;
      } else {
        accel = -REVERSE_ACCEL;
      }
    } else {
      // Rozamiento natural al soltar el acelerador
      if (Math.abs(vForward) > 0.1) {
        accel = -Math.sign(vForward) * COAST_DRAG;
      } else {
        vForward = 0;
      }
    }

    if (handbrake) {
      braking = true;
      if (Math.abs(vForward) > 0.2) {
        accel -= Math.sign(vForward) * 11;
      }
    }

    // Resistencia aerodinámica cuadrática
    accel -= vForward * Math.abs(vForward) * AIR_DRAG;

    vForward += accel * step;
    vForward = Math.max(MAX_REVERSE_SPEED, Math.min(MAX_SPEED, vForward));

    // Giro proporcional a la velocidad (se invierte en marcha atrás)
    const speedMag = Math.abs(vForward);
    const steerFactor = Math.min(1, speedMag / 4.5) * (1 - Math.min(0.42, speedMag / 65));
    const turnDir = vForward >= -0.05 ? 1 : -1;
    const driftBonus = handbrake && speedMag > 5 ? 1.38 : 1.0;

    state.heading += state.steerAngle * MAX_STEER_RATE * steerFactor * turnDir * driftBonus * step;

    // Agarre lateral (baja con el freno de mano para permitir derrape suave estilo GTA)
    const lateralGrip = handbrake ? 2.1 : 8.5;
    vLateral *= Math.exp(-lateralGrip * step);

    // Reconstruir velocidad global con el nuevo rumbo
    const nFwdX = -Math.sin(state.heading);
    const nFwdZ = -Math.cos(state.heading);
    const nRightX = Math.cos(state.heading);
    const nRightZ = -Math.sin(state.heading);

    state.vx = nFwdX * vForward + nRightX * vLateral;
    state.vz = nFwdZ * vForward + nRightZ * vLateral;

    // Integrar posición
    state.x += state.vx * step;
    state.z += state.vz * step;

    // Resolver colisiones con edificios (cápsula de 2 círculos: eje delantero y trasero)
    const nearby = collisionWorld.query(state.x, state.z, 4.5);
    if (nearby.length > 0) {
      const axleOffsets = [CAR_AXLE_OFFSET, -CAR_AXLE_OFFSET];
      for (let iter = 0; iter < 2; iter++) {
        let hitAny = false;
        for (const off of axleOffsets) {
          const cx = state.x + nFwdX * off;
          const cz = state.z + nFwdZ * off;
          for (const building of nearby) {
            const hit = resolveCircleVsBuilding(cx, cz, CAR_COLLIDER_RADIUS, building);
            if (hit) {
              hitAny = true;
              state.x += hit.pushX;
              state.z += hit.pushZ;

              // Rebote suave y deslizamiento tangencial al chocar contra fachadas
              const vn = state.vx * hit.nx + state.vz * hit.nz;
              if (vn < 0) {
                const restitution = 0.25;
                state.vx -= (1 + restitution) * vn * hit.nx;
                state.vz -= (1 + restitution) * vn * hit.nz;
                // Pequeña pérdida por fricción contra la pared
                state.vx *= 0.92;
                state.vz *= 0.92;
              }
            }
          }
        }
        if (!hitAny) break;
      }
    }

    // Límite suave del mapa adaptado al radio real de mapData
    const mapBoundary = Math.max(MAP_BOUNDARY, (collisionWorld.mapRadius || 1200) - 40);
    const distFromOrigin = Math.hypot(state.x, state.z);
    if (distFromOrigin > mapBoundary) {
      const inv = mapBoundary / distFromOrigin;
      state.x *= inv;
      state.z *= inv;
      state.vx *= -0.3;
      state.vz *= -0.3;
    }

    // Actualizar telemetría para HUD y visuales
    const newForward = state.vx * nFwdX + state.vz * nFwdZ;
    const newLateral = state.vx * nRightX + state.vz * nRightZ;
    state.forwardSpeed = newForward;
    state.speedKmh = Math.round(Math.hypot(state.vx, state.vz) * 3.6);
    state.accelInput = throttle;
    state.braking = braking;
    state.drifting = (handbrake && state.speedKmh > 18) || (Math.abs(newLateral) > 3.2 && state.speedKmh > 25);

    if (state.speedKmh < 2) state.gear = 'N';
    else if (newForward < -0.5) state.gear = 'R';
    else if (state.speedKmh < 28) state.gear = '1';
    else if (state.speedKmh < 55) state.gear = '2';
    else if (state.speedKmh < 85) state.gear = '3';
    else if (state.speedKmh < 112) state.gear = '4';
    else state.gear = '5';
  }

  return {
    state,
    update,
    respawn,
  };
}
