import * as THREE from 'three';

/**
 * Cámara dinámica en tercera persona tipo GTA:
 * - Modo 'car': sigue suavemente al coche con ligero retardo y ajuste de FOV según velocidad.
 * - Modo 'foot': cámara más cercana y suave a la altura del hombro con órbita libre;
 *   el personaje camina en relación a la orientación de esta cámara.
 * - Permite zoom con la rueda del ratón y rotar la vista arrastrando con el ratón/dedo.
 */
export function createFollowCamera(camera, domElement) {
  let mode = 'car';

  // Parámetros modo coche
  let distance = 11.5;
  const minDistance = 6.5;
  const maxDistance = 24;
  let pitch = 0.34;
  let orbitYawOffset = 0;

  // Parámetros modo a pie
  let footDistance = 4.6;
  const minFootDistance = 2.8;
  const maxFootDistance = 9.5;
  let footPitch = 0.28;
  let footYaw = 0;

  let isDragging = false;
  let lastMouseX = 0;
  let lastMouseY = 0;
  let idleOrbitTimer = 0;

  const currentPos = new THREE.Vector3(0, 8, 15);
  const currentLookAt = new THREE.Vector3(0, 1.5, 0);
  const desiredPos = new THREE.Vector3();
  const desiredLookAt = new THREE.Vector3();

  // Zoom con la rueda del ratón
  domElement.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (mode === 'foot') {
        footDistance = THREE.MathUtils.clamp(
          footDistance + e.deltaY * 0.005,
          minFootDistance,
          maxFootDistance
        );
      } else {
        distance = THREE.MathUtils.clamp(distance + e.deltaY * 0.01, minDistance, maxDistance);
      }
    },
    { passive: false }
  );

  // Rotación libre con clic y arrastre
  domElement.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.button !== 2) return;
    isDragging = true;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;
    idleOrbitTimer = 0;
  });

  window.addEventListener('pointermove', (e) => {
    if (!isDragging) return;
    const dx = e.clientX - lastMouseX;
    const dy = e.clientY - lastMouseY;
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;

    if (mode === 'foot') {
      footYaw -= dx * 0.006;
      footPitch = THREE.MathUtils.clamp(footPitch + dy * 0.004, 0.08, 0.95);
    } else {
      orbitYawOffset -= dx * 0.0055;
      pitch = THREE.MathUtils.clamp(pitch + dy * 0.004, 0.14, 1.05);
    }
    idleOrbitTimer = 0;
  });

  window.addEventListener('pointerup', () => {
    isDragging = false;
  });

  function setMode(nextMode, targetState) {
    if (nextMode === mode) return;
    if (nextMode === 'foot') {
      // Conservar orientación actual de la cámara al bajar del coche
      footYaw = (targetState?.heading || 0) + orbitYawOffset;
    } else {
      orbitYawOffset = 0;
    }
    mode = nextMode;
    idleOrbitTimer = 0;
  }

  function getMode() {
    return mode;
  }

  function getYaw(targetState) {
    if (mode === 'foot') return footYaw;
    return (targetState?.heading || 0) + orbitYawOffset;
  }

  function snapTo(state) {
    if (mode === 'foot') {
      footYaw = state.heading;
      const horiz = Math.cos(footPitch) * footDistance;
      const vert = Math.sin(footPitch) * footDistance + 1.55 + (state.y || 0);
      currentPos.set(
        state.x + Math.sin(footYaw) * horiz,
        vert,
        state.z + Math.cos(footYaw) * horiz
      );
      currentLookAt.set(state.x, 1.45 + (state.y || 0), state.z);
    } else {
      const yaw = state.heading + orbitYawOffset;
      const horiz = Math.cos(pitch) * distance;
      const vert = Math.sin(pitch) * distance + 1.8;
      currentPos.set(
        state.x + Math.sin(yaw) * horiz,
        vert,
        state.z + Math.cos(yaw) * horiz
      );
      currentLookAt.set(state.x, 1.4, state.z);
    }
    camera.position.copy(currentPos);
    camera.lookAt(currentLookAt);
  }

  function update(state, dt) {
    const step = Math.min(dt, 0.05);

    if (mode === 'foot') {
      const runBonus = state.running ? 0.55 : 0;
      const dist = footDistance + runBonus;
      const horiz = Math.cos(footPitch) * dist;
      const vert = Math.sin(footPitch) * dist + 1.45 + (state.y || 0) * 0.55;

      desiredPos.set(
        state.x + Math.sin(footYaw) * horiz,
        vert,
        state.z + Math.cos(footYaw) * horiz
      );

      // Mirar a la altura del hombro/cabeza ligeramente adelantado hacia donde mira la cámara
      desiredLookAt.set(
        state.x - Math.sin(footYaw) * 0.9,
        1.48 + (state.y || 0) * 0.6,
        state.z - Math.cos(footYaw) * 0.9
      );

      const posLerp = 1 - Math.exp(-8.5 * step);
      const lookLerp = 1 - Math.exp(-12.0 * step);
      currentPos.lerp(desiredPos, posLerp);
      currentLookAt.lerp(desiredLookAt, lookLerp);

      camera.position.copy(currentPos);
      camera.lookAt(currentLookAt);

      const targetFov = state.running ? 62 : 56;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, step * 6));
        camera.updateProjectionMatrix();
      }
      return;
    }

    // Modo coche: si el coche está en movimiento y el usuario no arrastra, realinear suavemente
    if (!isDragging) {
      idleOrbitTimer += step;
      if (idleOrbitTimer > 1.6 && state.speedKmh > 6) {
        orbitYawOffset = THREE.MathUtils.lerp(orbitYawOffset, 0, Math.min(1, step * 2.2));
      }
    }

    const yaw = state.heading + orbitYawOffset;
    const speedRatio = THREE.MathUtils.clamp(state.speedKmh / 130, 0, 1);

    // Ligero alejamiento y FOV dinámico a alta velocidad
    const dynamicDist = distance + speedRatio * 2.2;
    const horiz = Math.cos(pitch) * dynamicDist;
    const vert = Math.sin(pitch) * dynamicDist + 1.7;

    desiredPos.set(
      state.x + Math.sin(yaw) * horiz,
      vert,
      state.z + Math.cos(yaw) * horiz
    );

    // Mirar un poco por delante del coche
    const lookAhead = 3.2 + speedRatio * 3.0;
    desiredLookAt.set(
      state.x - Math.sin(state.heading) * lookAhead,
      1.55,
      state.z - Math.cos(state.heading) * lookAhead
    );

    // Seguimiento exponencial suave
    const posLerp = 1 - Math.exp(-6.2 * step);
    const lookLerp = 1 - Math.exp(-9.0 * step);
    currentPos.lerp(desiredPos, posLerp);
    currentLookAt.lerp(desiredLookAt, lookLerp);

    camera.position.copy(currentPos);
    camera.lookAt(currentLookAt);

    // FOV reactivo a la velocidad
    const targetFov = 58 + speedRatio * 14;
    if (Math.abs(camera.fov - targetFov) > 0.05) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, step * 5));
      camera.updateProjectionMatrix();
    }
  }

  return {
    update,
    snapTo,
    setMode,
    getMode,
    getYaw,
  };
}
