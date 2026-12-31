import * as THREE from 'three';

const BLOCKING_OVERLAY_SELECTORS = [
  '#map-modal',
  '#search-panel',
  '#search-panel-overlay',
  '#dialogue-box',
];

/**
 * Cámara dinámica en tercera persona tipo GTA:
 * - Modo 'car': sigue suavemente al coche con ligero retardo y ajuste de FOV según velocidad.
 * - Modo 'foot': cámara más cercana y suave a la altura del hombro con órbita libre;
 *   el personaje camina en relación a la orientación de esta cámara.
 * - Escritorio: clic sobre el canvas activa Pointer Lock para giro 360° continuo con el ratón
 *   (con fallback automático a delta de mousemove sobre el canvas si Pointer Lock falla).
 * - Móvil/táctil: órbita con el dedo mediante touchstart/touchmove/touchend.
 * - Zoom con la rueda del ratón respetando límites por modo.
 */
export function createFollowCamera(camera, domElement, options = {}) {
  const {
    sensitivity = 0.0026,
    carSensitivityX = sensitivity * 0.92,
    carSensitivityY = sensitivity * 0.75,
    footSensitivityX = sensitivity,
    footSensitivityY = sensitivity * 0.75,
    touchCarSensitivityX = 0.0055,
    touchCarSensitivityY = 0.004,
    touchFootSensitivityX = 0.006,
    touchFootSensitivityY = 0.004,
    maxMouseDelta = 160,
    isUiBlocked = null,
  } = options;

  let mode = 'car';

  // Parámetros modo coche
  let distance = 11.5;
  const minDistance = 6.5;
  const maxDistance = 24;
  let pitch = 0.34;
  const minPitch = 0.14;
  const maxPitch = 1.05;
  let orbitYawOffset = 0;

  // Parámetros modo a pie
  let footDistance = 4.6;
  const minFootDistance = 2.8;
  const maxFootDistance = 9.5;
  let footPitch = 0.28;
  const minFootPitch = 0.08;
  const maxFootPitch = 0.95;
  let footYaw = 0;

  // Parámetros modo patinete eléctrico (intermedio entre a pie y coche)
  let scooterDistance = 6.2;
  const minScooterDistance = 4.0;
  const maxScooterDistance = 12.5;
  let scooterPitch = 0.3;
  const minScooterPitch = 0.1;
  const maxScooterPitch = 0.98;
  let scooterYaw = 0;

  // Sensibilidad configurable en caliente
  let sensScale = 1;

  // Estado Pointer Lock y fallback de ratón en escritorio
  let isPointerLocked = false;
  let pointerLockPending = false;
  let fallbackMouseLook = false;
  let hasLastMouse = false;
  let lastMouseX = 0;
  let lastMouseY = 0;
  let ignoreNextMouseMove = false;
  let uiBlockedFlag = false;

  // Estado táctil independiente para móvil
  let isTouchDragging = false;
  let activeTouchId = null;
  let lastTouchX = 0;
  let lastTouchY = 0;
  let lastTouchEndTime = 0;

  let idleOrbitTimer = 0;
  let disposed = false;

  const currentPos = new THREE.Vector3(0, 8, 15);
  const currentLookAt = new THREE.Vector3(0, 1.5, 0);
  const desiredPos = new THREE.Vector3();
  const desiredLookAt = new THREE.Vector3();

  function isOverlayOpen() {
    if (uiBlockedFlag) return true;
    if (typeof isUiBlocked === 'function' && isUiBlocked()) return true;
    for (const selector of BLOCKING_OVERLAY_SELECTORS) {
      const el = document.querySelector(selector);
      if (el && !el.classList.contains('hidden')) {
        return true;
      }
    }
    return false;
  }

  function isDesktopMouseEvent(e) {
    if (e && typeof e.pointerType === 'string' && e.pointerType) {
      return e.pointerType === 'mouse';
    }
    if (Date.now() - lastTouchEndTime < 500) return false;
    if (typeof window.matchMedia === 'function') {
      return window.matchMedia('(pointer: fine)').matches;
    }
    return true;
  }

  function resetMouseTracking() {
    hasLastMouse = false;
    ignoreNextMouseMove = true;
  }

  function applyLookDelta(dx, dy, sensX, sensY) {
    if (dx === 0 && dy === 0) return;
    if (mode === 'foot') {
      footYaw -= dx * sensX;
      footPitch = THREE.MathUtils.clamp(footPitch + dy * sensY, minFootPitch, maxFootPitch);
    } else if (mode === 'scooter') {
      scooterYaw -= dx * sensX;
      scooterPitch = THREE.MathUtils.clamp(scooterPitch + dy * sensY, minScooterPitch, maxScooterPitch);
    } else {
      orbitYawOffset -= dx * sensX;
      pitch = THREE.MathUtils.clamp(pitch + dy * sensY, minPitch, maxPitch);
    }
    idleOrbitTimer = 0;
  }

  function exitPointerLock() {
    pointerLockPending = false;
    fallbackMouseLook = false;
    hasLastMouse = false;
    if (document.pointerLockElement === domElement && typeof document.exitPointerLock === 'function') {
      try {
        document.exitPointerLock();
      } catch {
        // Ignorar errores si el documento ya no tiene foco
      }
    }
    isPointerLocked = document.pointerLockElement === domElement;
  }

  function activateFallbackLook() {
    if (disposed || isOverlayOpen()) return;
    pointerLockPending = false;
    fallbackMouseLook = true;
    hasLastMouse = false;
    ignoreNextMouseMove = false;
  }

  function requestPointerLock() {
    if (disposed || isOverlayOpen()) return;
    if (document.pointerLockElement === domElement) {
      isPointerLocked = true;
      fallbackMouseLook = false;
      return;
    }

    if (typeof domElement.requestPointerLock !== 'function') {
      activateFallbackLook();
      return;
    }

    pointerLockPending = true;
    try {
      const result = domElement.requestPointerLock();
      if (result && typeof result.then === 'function') {
        result.catch(() => {
          if (pointerLockPending) {
            activateFallbackLook();
          }
        });
      }
    } catch {
      activateFallbackLook();
    }
  }

  function setUiBlocked(blocked) {
    uiBlockedFlag = Boolean(blocked);
    if (uiBlockedFlag) {
      exitPointerLock();
      isTouchDragging = false;
      activeTouchId = null;
    }
  }

  // --- Eventos de ratón / Pointer Lock (escritorio) ---
  function onWheel(e) {
    if (isOverlayOpen()) return;
    e.preventDefault();
    if (mode === 'foot') {
      footDistance = THREE.MathUtils.clamp(
        footDistance + e.deltaY * 0.005,
        minFootDistance,
        maxFootDistance
      );
    } else if (mode === 'scooter') {
      scooterDistance = THREE.MathUtils.clamp(
        scooterDistance + e.deltaY * 0.007,
        minScooterDistance,
        maxScooterDistance
      );
    } else {
      distance = THREE.MathUtils.clamp(distance + e.deltaY * 0.01, minDistance, maxDistance);
    }
  }

  function onCanvasClick(e) {
    if (disposed || e.button !== 0 || e.target !== domElement) return;
    if (!isDesktopMouseEvent(e)) return;
    if (isOverlayOpen()) return;
    requestPointerLock();
  }

  function onPointerLockChange() {
    const lockedNow = document.pointerLockElement === domElement;
    pointerLockPending = false;
    isPointerLocked = lockedNow;

    if (lockedNow) {
      fallbackMouseLook = false;
      if (isOverlayOpen()) {
        exitPointerLock();
        return;
      }
      resetMouseTracking();
    } else {
      hasLastMouse = false;
      ignoreNextMouseMove = false;
    }
  }

  function onPointerLockError() {
    if (pointerLockPending) {
      activateFallbackLook();
    }
  }

  function onDocumentMouseMove(e) {
    if (disposed || !isPointerLocked) return;
    if (isOverlayOpen()) {
      exitPointerLock();
      return;
    }
    if (ignoreNextMouseMove) {
      ignoreNextMouseMove = false;
      return;
    }

    const dx = THREE.MathUtils.clamp(e.movementX || 0, -maxMouseDelta, maxMouseDelta);
    const dy = THREE.MathUtils.clamp(e.movementY || 0, -maxMouseDelta, maxMouseDelta);
    const freeLook = mode === 'foot' || mode === 'scooter';
    const sx = (freeLook ? footSensitivityX : carSensitivityX) * sensScale;
    const sy = (freeLook ? footSensitivityY : carSensitivityY) * sensScale;
    applyLookDelta(dx, dy, sx, sy);
  }

  function onCanvasMouseEnter() {
    hasLastMouse = false;
  }

  function onCanvasMouseLeave() {
    hasLastMouse = false;
  }

  function onCanvasMouseMove(e) {
    if (disposed || isPointerLocked || !fallbackMouseLook) return;
    if (!isDesktopMouseEvent(e)) return;
    if (isOverlayOpen()) {
      fallbackMouseLook = false;
      hasLastMouse = false;
      return;
    }

    if (!hasLastMouse) {
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
      hasLastMouse = true;
      return;
    }

    const dx = THREE.MathUtils.clamp(e.clientX - lastMouseX, -maxMouseDelta, maxMouseDelta);
    const dy = THREE.MathUtils.clamp(e.clientY - lastMouseY, -maxMouseDelta, maxMouseDelta);
    lastMouseX = e.clientX;
    lastMouseY = e.clientY;

    const freeLook = mode === 'foot' || mode === 'scooter';
    const sx = (freeLook ? footSensitivityX : carSensitivityX) * sensScale;
    const sy = (freeLook ? footSensitivityY : carSensitivityY) * sensScale;
    applyLookDelta(dx, dy, sx, sy);
  }

  function onWindowKeyDown(e) {
    if (e.key === 'Escape' && fallbackMouseLook) {
      fallbackMouseLook = false;
      hasLastMouse = false;
    }
  }

  function onWindowBlur() {
    fallbackMouseLook = false;
    hasLastMouse = false;
    isTouchDragging = false;
    activeTouchId = null;
  }

  // --- Eventos táctiles (móvil) ---
  function onTouchStart(e) {
    if (disposed || isOverlayOpen()) return;
    if (activeTouchId !== null || e.changedTouches.length === 0) return;
    const touch = e.changedTouches[0];
    activeTouchId = touch.identifier;
    lastTouchX = touch.clientX;
    lastTouchY = touch.clientY;
    isTouchDragging = true;
    idleOrbitTimer = 0;
  }

  function onTouchMove(e) {
    if (disposed || !isTouchDragging || activeTouchId === null) return;
    if (isOverlayOpen()) {
      isTouchDragging = false;
      activeTouchId = null;
      return;
    }

    let matchedTouch = null;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === activeTouchId) {
        matchedTouch = e.changedTouches[i];
        break;
      }
    }
    if (!matchedTouch) return;

    e.preventDefault();
    const dx = matchedTouch.clientX - lastTouchX;
    const dy = matchedTouch.clientY - lastTouchY;
    lastTouchX = matchedTouch.clientX;
    lastTouchY = matchedTouch.clientY;

    const freeLook = mode === 'foot' || mode === 'scooter';
    const sx = freeLook ? touchFootSensitivityX : touchCarSensitivityX;
    const sy = freeLook ? touchFootSensitivityY : touchCarSensitivityY;
    applyLookDelta(dx, dy, sx, sy);
  }

  function onTouchEnd(e) {
    lastTouchEndTime = Date.now();
    if (activeTouchId === null) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === activeTouchId) {
        activeTouchId = null;
        isTouchDragging = false;
        break;
      }
    }
  }

  domElement.addEventListener('wheel', onWheel, { passive: false });
  domElement.addEventListener('click', onCanvasClick);
  domElement.addEventListener('mouseenter', onCanvasMouseEnter);
  domElement.addEventListener('mouseleave', onCanvasMouseLeave);
  domElement.addEventListener('mousemove', onCanvasMouseMove);
  domElement.addEventListener('touchstart', onTouchStart, { passive: true });
  domElement.addEventListener('touchmove', onTouchMove, { passive: false });
  domElement.addEventListener('touchend', onTouchEnd, { passive: true });
  domElement.addEventListener('touchcancel', onTouchEnd, { passive: true });

  document.addEventListener('pointerlockchange', onPointerLockChange);
  document.addEventListener('pointerlockerror', onPointerLockError);
  document.addEventListener('mousemove', onDocumentMouseMove);
  window.addEventListener('keydown', onWindowKeyDown);
  window.addEventListener('blur', onWindowBlur);

  function setMode(nextMode, targetState) {
    if (nextMode === mode) return;
    const currentYaw = getYaw(targetState);
    if (nextMode === 'foot') {
      footYaw = currentYaw;
    } else if (nextMode === 'scooter') {
      scooterYaw = currentYaw;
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
    if (mode === 'scooter') return scooterYaw;
    return (targetState?.heading || 0) + orbitYawOffset;
  }

  function setSensitivity(scale) {
    if (Number.isFinite(scale) && scale > 0) {
      sensScale = scale;
    }
  }

  function snapTo(state) {
    resetMouseTracking();
    if (mode === 'foot') {
      footYaw = state.heading || 0;
      const horiz = Math.cos(footPitch) * footDistance;
      const vert = Math.sin(footPitch) * footDistance + 1.45 + (state.y || 0) * 0.55;
      currentPos.set(
        state.x + Math.sin(footYaw) * horiz,
        vert,
        state.z + Math.cos(footYaw) * horiz
      );
      currentLookAt.set(
        state.x - Math.sin(footYaw) * 0.9,
        1.48 + (state.y || 0) * 0.6,
        state.z - Math.cos(footYaw) * 0.9
      );
    } else if (mode === 'scooter') {
      scooterYaw = state.heading || 0;
      const horiz = Math.cos(scooterPitch) * scooterDistance;
      const vert = Math.sin(scooterPitch) * scooterDistance + 1.6 + (state.y || 0) * 0.55;
      currentPos.set(
        state.x + Math.sin(scooterYaw) * horiz,
        vert,
        state.z + Math.cos(scooterYaw) * horiz
      );
      currentLookAt.set(
        state.x - Math.sin(scooterYaw) * 1.6,
        1.55 + (state.y || 0) * 0.55,
        state.z - Math.cos(scooterYaw) * 1.6
      );
    } else {
      const yaw = (state.heading || 0) + orbitYawOffset;
      const horiz = Math.cos(pitch) * distance;
      const vert = Math.sin(pitch) * distance + 1.7;
      currentPos.set(
        state.x + Math.sin(yaw) * horiz,
        vert,
        state.z + Math.cos(yaw) * horiz
      );
      currentLookAt.set(
        state.x - Math.sin(state.heading || 0) * 3.2,
        1.55,
        state.z - Math.cos(state.heading || 0) * 3.2
      );
    }
    camera.position.copy(currentPos);
    camera.lookAt(currentLookAt);
  }

  function update(state, dt) {
    // Si se abrió algún modal/overlay mientras Pointer Lock estaba activo, liberarlo
    if ((isPointerLocked || fallbackMouseLook) && isOverlayOpen()) {
      exitPointerLock();
    }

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

    if (mode === 'scooter') {
      const speedRatio = THREE.MathUtils.clamp((state.speedKmh || 0) / 72, 0, 1);
      const dynamicDist = scooterDistance + speedRatio * 1.15;
      const horiz = Math.cos(scooterPitch) * dynamicDist;
      const vert = Math.sin(scooterPitch) * dynamicDist + 1.6 + (state.y || 0) * 0.55;

      desiredPos.set(
        state.x + Math.sin(scooterYaw) * horiz,
        vert,
        state.z + Math.cos(scooterYaw) * horiz
      );

      const lookAhead = 1.6 + speedRatio * 1.4;
      desiredLookAt.set(
        state.x - Math.sin(scooterYaw) * lookAhead,
        1.55 + (state.y || 0) * 0.55,
        state.z - Math.cos(scooterYaw) * lookAhead
      );

      const posLerp = 1 - Math.exp(-8.0 * step);
      const lookLerp = 1 - Math.exp(-11.5 * step);
      currentPos.lerp(desiredPos, posLerp);
      currentLookAt.lerp(desiredLookAt, lookLerp);

      camera.position.copy(currentPos);
      camera.lookAt(currentLookAt);

      const targetFov = 58 + speedRatio * 8 + (state.boosting ? 2 : 0);
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, step * 6));
        camera.updateProjectionMatrix();
      }
      return;
    }

    // Modo coche: si el coche está en movimiento y el usuario no está orbitando, realinear suavemente
    if (!isTouchDragging) {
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

  function dispose() {
    if (disposed) return;
    disposed = true;
    exitPointerLock();

    domElement.removeEventListener('wheel', onWheel);
    domElement.removeEventListener('click', onCanvasClick);
    domElement.removeEventListener('mouseenter', onCanvasMouseEnter);
    domElement.removeEventListener('mouseleave', onCanvasMouseLeave);
    domElement.removeEventListener('mousemove', onCanvasMouseMove);
    domElement.removeEventListener('touchstart', onTouchStart);
    domElement.removeEventListener('touchmove', onTouchMove);
    domElement.removeEventListener('touchend', onTouchEnd);
    domElement.removeEventListener('touchcancel', onTouchEnd);

    document.removeEventListener('pointerlockchange', onPointerLockChange);
    document.removeEventListener('pointerlockerror', onPointerLockError);
    document.removeEventListener('mousemove', onDocumentMouseMove);
    window.removeEventListener('keydown', onWindowKeyDown);
    window.removeEventListener('blur', onWindowBlur);
  }

  return {
    update,
    snapTo,
    setMode,
    getMode,
    getYaw,
    setUiBlocked,
    setSensitivity,
    unlockPointer: exitPointerLock,
    isPointerLocked: () => isPointerLocked,
    dispose,
  };
}
