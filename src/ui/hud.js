/**
 * Gestión del HUD: pantalla de carga, velocímetro, selector de hora del día,
 * panel de controles, nombre de calle actual y controles táctiles para móvil.
 */
export function createHUD({ onTimeChange, onRespawn }) {
  const loadingScreen = document.getElementById('loading-screen');
  const loadingStatus = document.getElementById('loading-status');
  const loadingBarFill = document.getElementById('loading-bar-fill');
  const loadingStats = document.getElementById('loading-stats');
  const hudRoot = document.getElementById('hud');

  const speedValue = document.getElementById('speed-value');
  const speedBarFill = document.getElementById('speed-bar-fill');
  const gearIndicator = document.getElementById('gear-indicator');
  const driftIndicator = document.getElementById('drift-indicator');
  const locationLabel = document.getElementById('location-label');
  const landmarkToast = document.getElementById('landmark-toast');
  const landmarkToastTitle = document.getElementById('landmark-toast-title');
  const landmarkToastSub = document.getElementById('landmark-toast-sub');

  const timeButtons = Array.from(document.querySelectorAll('.time-btn'));
  const toggleControlsBtn = document.getElementById('toggle-controls-btn');
  const controlsBody = document.getElementById('controls-body');

  // Selector de hora del día
  for (const btn of timeButtons) {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.time;
      setActiveTimeButton(mode);
      onTimeChange?.(mode);
    });
  }

  function setActiveTimeButton(mode) {
    for (const btn of timeButtons) {
      btn.classList.toggle('active', btn.dataset.time === mode);
    }
  }

  // Colapsar / expandir panel de controles
  toggleControlsBtn?.addEventListener('click', () => {
    const collapsed = controlsBody.classList.toggle('collapsed');
    toggleControlsBtn.textContent = collapsed ? '+' : '−';
  });

  // Estado de entrada (teclado + táctil combinados)
  const keyboard = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    handbrake: false,
  };

  const touch = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    handbrake: false,
  };

  function handleKey(e, down) {
    const code = e.code;
    if (code === 'KeyW' || code === 'ArrowUp') {
      keyboard.forward = down;
      if (down) e.preventDefault();
    } else if (code === 'KeyS' || code === 'ArrowDown') {
      keyboard.backward = down;
      if (down) e.preventDefault();
    } else if (code === 'KeyA' || code === 'ArrowLeft') {
      keyboard.left = down;
      if (down) e.preventDefault();
    } else if (code === 'KeyD' || code === 'ArrowRight') {
      keyboard.right = down;
      if (down) e.preventDefault();
    } else if (code === 'Space') {
      keyboard.handbrake = down;
      e.preventDefault();
    } else if (code === 'KeyR' && down && !e.repeat) {
      onRespawn?.();
    } else if (code === 'KeyT' && down && !e.repeat) {
      const order = ['day', 'sunset', 'night'];
      const current = timeButtons.find((b) => b.classList.contains('active'))?.dataset.time || 'day';
      const next = order[(order.indexOf(current) + 1) % order.length];
      setActiveTimeButton(next);
      onTimeChange?.(next);
    }
  }

  window.addEventListener('keydown', (e) => handleKey(e, true));
  window.addEventListener('keyup', (e) => handleKey(e, false));
  window.addEventListener('blur', () => {
    keyboard.forward = keyboard.backward = keyboard.left = keyboard.right = keyboard.handbrake = false;
  });

  // Controles táctiles
  const touchButtons = document.querySelectorAll('[data-action]');
  for (const btn of touchButtons) {
    const action = btn.dataset.action;

    const setAction = (active) => {
      btn.classList.toggle('pressed', active);
      if (action === 'gas') touch.forward = active;
      else if (action === 'brake') touch.backward = active;
      else if (action === 'left') touch.left = active;
      else if (action === 'right') touch.right = active;
      else if (action === 'handbrake') touch.handbrake = active;
    };

    if (action === 'respawn') {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        onRespawn?.();
      });
      continue;
    }

    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      btn.setPointerCapture?.(e.pointerId);
      setAction(true);
    });
    btn.addEventListener('pointerup', (e) => {
      e.preventDefault();
      setAction(false);
    });
    btn.addEventListener('pointercancel', () => setAction(false));
    btn.addEventListener('lostpointercapture', () => setAction(false));
  }

  function getInput() {
    return {
      forward: keyboard.forward || touch.forward,
      backward: keyboard.backward || touch.backward,
      left: keyboard.left || touch.left,
      right: keyboard.right || touch.right,
      handbrake: keyboard.handbrake || touch.handbrake,
    };
  }

  function setLoadingProgress(message, percent, statsText = null) {
    if (loadingStatus) loadingStatus.textContent = message;
    if (loadingBarFill) loadingBarFill.style.width = `${Math.min(100, Math.max(0, percent))}%`;
    if (statsText && loadingStats) loadingStats.textContent = statsText;
  }

  function hideLoading() {
    loadingScreen?.classList.add('fade-out');
    hudRoot?.classList.remove('hidden');
    setTimeout(() => {
      if (loadingScreen) loadingScreen.style.display = 'none';
    }, 550);
  }

  // Índice rápido de calles con nombre y monumentos para mostrar dónde estás en Navalcarnero
  let namedRoadPoints = [];
  let registeredLandmarks = [];
  let activeLandmarkId = null;
  let toastTimeout = null;

  function setMapData(mapData, landmarks = []) {
    namedRoadPoints = [];
    registeredLandmarks = landmarks || [];
    for (const r of mapData.roads || []) {
      if (!r.name || !r.points || r.points.length === 0) continue;
      const mid = r.points[Math.floor(r.points.length / 2)];
      namedRoadPoints.push({ x: mid.x, z: mid.z, name: r.name });
    }
  }

  function showLandmarkToast(lm) {
    if (!landmarkToast) return;
    if (landmarkToastTitle) landmarkToastTitle.textContent = lm.name;
    if (landmarkToastSub) landmarkToastSub.textContent = lm.subtitle || 'Navalcarnero · Madrid';
    landmarkToast.classList.add('visible');
    if (toastTimeout) clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      landmarkToast.classList.remove('visible');
    }, 3600);
  }

  let streetCheckTimer = 0;

  function update(state, dt) {
    if (speedValue) speedValue.textContent = String(state.speedKmh);
    if (speedBarFill) {
      const pct = Math.min(100, (state.speedKmh / 130) * 100);
      speedBarFill.style.width = `${pct}%`;
    }
    if (gearIndicator) gearIndicator.textContent = state.gear;
    if (driftIndicator) driftIndicator.classList.toggle('active', state.drifting);

    streetCheckTimer += dt;
    if (streetCheckTimer > 0.35 && locationLabel) {
      streetCheckTimer = 0;

      // Comprobar proximidad a monumentos emblemáticos
      let nearestLandmark = null;
      let nearestDist = Infinity;
      for (const lm of registeredLandmarks) {
        const d = Math.hypot(state.x - lm.x, state.z - lm.z);
        const r = lm.radius || 45;
        if (d <= r && d < nearestDist) {
          nearestDist = d;
          nearestLandmark = lm;
        }
      }

      if (nearestLandmark) {
        locationLabel.textContent = `${nearestLandmark.name} · Navalcarnero`;
        if (activeLandmarkId !== nearestLandmark.id) {
          activeLandmarkId = nearestLandmark.id;
          showLandmarkToast(nearestLandmark);
        }
      } else {
        activeLandmarkId = null;
        if (namedRoadPoints.length > 0) {
          let bestDist = Infinity;
          let bestName = 'Navalcarnero, Madrid';
          for (const pt of namedRoadPoints) {
            const d = (pt.x - state.x) ** 2 + (pt.z - state.z) ** 2;
            if (d < bestDist) {
              bestDist = d;
              bestName = pt.name;
            }
          }
          locationLabel.textContent = bestDist < 120 * 120 ? `${bestName} · Navalcarnero` : 'Navalcarnero · Madrid';
        }
      }
    }
  }

  return {
    getInput,
    setLoadingProgress,
    hideLoading,
    setActiveTimeButton,
    setMapData,
    update,
  };
}
