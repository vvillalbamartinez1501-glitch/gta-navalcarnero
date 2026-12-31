/**
 * Gestión del HUD: pantalla de carga, velocímetro, selector de hora del día,
 * panel de controles, nombre de calle actual, botón entrar/salir del coche,
 * indicador GPS de destino y controles táctiles para móvil.
 */
export function createHUD({
  onTimeChange,
  onRespawn,
  onToggleVehicle,
  onToggleMap,
  onToggleSearch,
  onClearWaypoint,
  onInteract,
}) {
  const loadingScreen = document.getElementById('loading-screen');
  const loadingStatus = document.getElementById('loading-status');
  const loadingBarFill = document.getElementById('loading-bar-fill');
  const loadingStats = document.getElementById('loading-stats');
  const hudRoot = document.getElementById('hud');

  const speedValue = document.getElementById('speed-value');
  const speedBarFill = document.getElementById('speed-bar-fill');
  const gearIndicator = document.getElementById('gear-indicator');
  const driftIndicator = document.getElementById('drift-indicator');
  const speedometerCard = document.querySelector('.speedometer-card');
  const locationLabel = document.getElementById('location-label');
  const landmarkToast = document.getElementById('landmark-toast');
  const landmarkToastTag = document.querySelector('.landmark-toast-tag');
  const landmarkToastTitle = document.getElementById('landmark-toast-title');
  const landmarkToastSub = document.getElementById('landmark-toast-sub');

  const timeButtons = Array.from(document.querySelectorAll('.time-btn'));
  const toggleControlsBtn = document.getElementById('toggle-controls-btn');
  const controlsBody = document.getElementById('controls-body');

  const openSearchBtn = document.getElementById('open-search-btn');
  const minimapContainer = document.getElementById('minimap-container');
  const vehicleActionBtn = document.getElementById('vehicle-action-btn');
  const waypointPill = document.getElementById('waypoint-pill');
  const waypointLabel = document.getElementById('waypoint-label');
  const clearWaypointBtn = document.getElementById('clear-waypoint-btn');
  const touchHandbrakeBtn = document.querySelector('.touch-handbrake');

  const interactionPromptBtn = document.getElementById('interaction-prompt-btn');
  const interactionPromptText = document.getElementById('interaction-prompt-text');
  const dialogueBox = document.getElementById('dialogue-box');
  const dialogueRole = document.getElementById('dialogue-role');
  const dialogueSpeaker = document.getElementById('dialogue-speaker');
  const dialogueText = document.getElementById('dialogue-text');
  const dialoguePage = document.getElementById('dialogue-page');
  const dialogueNextBtn = document.getElementById('dialogue-next-btn');
  const dialogueCloseBtn = document.getElementById('dialogue-close-btn');

  let controlsLocked = false;
  let currentPrompt = null;
  let dialogueState = null;
  let inInteriorMode = false;
  let interiorTitle = '';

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

  // Botones de búsqueda, mapa, vehículo y destino
  openSearchBtn?.addEventListener('click', () => onToggleSearch?.());
  minimapContainer?.addEventListener('click', () => onToggleMap?.());
  minimapContainer?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onToggleMap?.();
    }
  });
  vehicleActionBtn?.addEventListener('click', () => onToggleVehicle?.());
  clearWaypointBtn?.addEventListener('click', () => onClearWaypoint?.());
  interactionPromptBtn?.addEventListener('click', () => onInteract?.());
  dialogueNextBtn?.addEventListener('click', () => advanceDialogue());
  dialogueCloseBtn?.addEventListener('click', () => closeDialogue());

  function setInteractionPrompt(prompt) {
    currentPrompt = prompt || null;
    if (!interactionPromptBtn || !interactionPromptText) return;
    if (!currentPrompt || dialogueState) {
      interactionPromptBtn.classList.add('hidden');
      return;
    }
    interactionPromptText.textContent = currentPrompt.label || 'Interactuar';
    interactionPromptBtn.classList.remove('hidden', 'type-interior', 'type-npc', 'type-info');
    interactionPromptBtn.classList.add(`type-${currentPrompt.type || 'info'}`);
  }

  function renderDialogue() {
    if (!dialogueBox || !dialogueState) return;
    const { speaker, role, lines, index } = dialogueState;
    if (dialogueRole) dialogueRole.textContent = role || 'NAVALCARNERO';
    if (dialogueSpeaker) dialogueSpeaker.textContent = speaker || 'Información';
    if (dialogueText) dialogueText.textContent = lines[index] || '';
    if (dialoguePage) dialoguePage.textContent = `${index + 1} / ${lines.length}`;
    if (dialogueNextBtn) {
      const isLast = index >= lines.length - 1;
      dialogueNextBtn.innerHTML = isLast ? 'Cerrar <kbd>E</kbd>' : 'Siguiente <kbd>E</kbd>';
    }
    dialogueBox.classList.remove('hidden');
    interactionPromptBtn?.classList.add('hidden');
  }

  function openDialogue({ speaker, role, lines }) {
    const safeLines = Array.isArray(lines) && lines.length > 0 ? lines : [String(lines || '')];
    dialogueState = { speaker, role, lines: safeLines, index: 0 };
    clearInputs();
    renderDialogue();
  }

  function advanceDialogue() {
    if (!dialogueState) return;
    if (dialogueState.index < dialogueState.lines.length - 1) {
      dialogueState.index += 1;
      renderDialogue();
    } else {
      closeDialogue();
    }
  }

  function closeDialogue() {
    if (!dialogueState) return;
    dialogueState = null;
    dialogueBox?.classList.add('hidden');
    setInteractionPrompt(currentPrompt);
  }

  function isDialogueOpen() {
    return Boolean(dialogueState);
  }

  function setInteriorMode(inInterior, title = '') {
    inInteriorMode = Boolean(inInterior);
    interiorTitle = title || '';
    hudRoot?.classList.toggle('in-interior', inInteriorMode);
    if (inInteriorMode && locationLabel) {
      locationLabel.textContent = `${interiorTitle} · Interior`;
    }
  }

  // Estado de entrada (teclado + táctil combinados)
  const keyboard = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    handbrake: false,
    sprint: false,
  };

  const touch = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    handbrake: false,
    sprint: false,
  };

  function clearInputs() {
    keyboard.forward =
      keyboard.backward =
      keyboard.left =
      keyboard.right =
      keyboard.handbrake =
      keyboard.sprint =
        false;
  }

  function setControlsLocked(locked) {
    controlsLocked = Boolean(locked);
    if (controlsLocked) clearInputs();
  }

  function isTypingTarget(el) {
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable;
  }

  function handleKey(e, down) {
    const code = e.code;
    const typing = isTypingTarget(document.activeElement);

    // Atajos de paneles que funcionan incluso cuando un modal está abierto
    if (down && !e.repeat) {
      if (code === 'KeyM' && !typing) {
        e.preventDefault();
        onToggleMap?.();
        return;
      }
      if ((code === 'Slash' || e.key === '/' || code === 'KeyB') && !typing) {
        e.preventDefault();
        onToggleSearch?.();
        return;
      }
    }

    if (typing || controlsLocked) {
      if (!down) clearInputs();
      return;
    }

    // Si hay un diálogo abierto, E/Espacio/Enter avanzan y bloquean movimiento
    if (dialogueState) {
      if (down && !e.repeat) {
        if (code === 'KeyE' || code === 'Space' || code === 'Enter') {
          e.preventDefault();
          advanceDialogue();
        } else if (code === 'Escape') {
          e.preventDefault();
          closeDialogue();
        }
      }
      if (!down) clearInputs();
      return;
    }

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
    } else if (code === 'ShiftLeft' || code === 'ShiftRight') {
      keyboard.sprint = down;
    } else if (code === 'KeyE' && down && !e.repeat) {
      if (currentPrompt) {
        onInteract?.();
      } else {
        onToggleVehicle?.();
      }
    } else if (code === 'KeyF' && down && !e.repeat) {
      onToggleVehicle?.();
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
  window.addEventListener('blur', clearInputs);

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
    if (controlsLocked || dialogueState) {
      return {
        forward: false,
        backward: false,
        left: false,
        right: false,
        handbrake: false,
        sprint: false,
      };
    }
    return {
      forward: keyboard.forward || touch.forward,
      backward: keyboard.backward || touch.backward,
      left: keyboard.left || touch.left,
      right: keyboard.right || touch.right,
      handbrake: keyboard.handbrake || touch.handbrake,
      sprint: keyboard.sprint || touch.sprint,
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

  function showToast(tag, title, subtitle = '') {
    if (!landmarkToast) return;
    if (landmarkToastTag) landmarkToastTag.textContent = tag;
    if (landmarkToastTitle) landmarkToastTitle.textContent = title;
    if (landmarkToastSub) landmarkToastSub.textContent = subtitle;
    landmarkToast.classList.add('visible');
    if (toastTimeout) clearTimeout(toastTimeout);
    toastTimeout = setTimeout(() => {
      landmarkToast.classList.remove('visible');
    }, 3400);
  }

  function showLandmarkToast(lm) {
    showToast('MONUMENTO', lm.name, lm.subtitle || 'Navalcarnero · Madrid');
  }

  let streetCheckTimer = 0;

  function update(state, dt, extras = {}) {
    const { isOnFoot = false, nearCar = false, waypoint = null } = extras;

    // Velocímetro / estado a pie
    if (speedValue) speedValue.textContent = String(state.speedKmh || 0);
    if (speedBarFill) {
      const maxRef = isOnFoot ? 32 : 130;
      const pct = Math.min(100, ((state.speedKmh || 0) / maxRef) * 100);
      speedBarFill.style.width = `${pct}%`;
    }
    speedometerCard?.classList.toggle('on-foot', isOnFoot);

    if (gearIndicator) {
      gearIndicator.textContent = isOnFoot ? '🚶' : state.gear || 'N';
    }
    if (driftIndicator) {
      if (isOnFoot) {
        driftIndicator.textContent = state.running ? 'CORRIENDO' : 'A PIE';
        driftIndicator.classList.toggle('active', true);
      } else {
        driftIndicator.textContent = 'DERRAPE';
        driftIndicator.classList.toggle('active', Boolean(state.drifting));
      }
    }

    // Etiqueta del botón táctil Espacio (DRIFT en coche / SALTAR a pie)
    if (touchHandbrakeBtn) {
      touchHandbrakeBtn.textContent = isOnFoot ? 'SALTAR' : 'DRIFT';
    }

    // Botón flotante para subir/bajar del coche (oculto en interiores o durante diálogos)
    if (vehicleActionBtn) {
      if (inInteriorMode || dialogueState) {
        vehicleActionBtn.classList.add('hidden');
      } else if (!isOnFoot) {
        vehicleActionBtn.classList.remove('hidden');
        vehicleActionBtn.innerHTML = 'Bajar del coche <kbd>E</kbd>';
      } else if (nearCar) {
        vehicleActionBtn.classList.remove('hidden');
        vehicleActionBtn.innerHTML = currentPrompt
          ? 'Subir al coche <kbd>F</kbd>'
          : 'Subir al coche <kbd>E</kbd>';
      } else {
        vehicleActionBtn.classList.add('hidden');
      }
    }

    // Indicador GPS de destino (Waypoint)
    if (waypointPill && waypointLabel) {
      if (waypoint) {
        const dist = Math.round(Math.hypot(waypoint.x - state.x, waypoint.z - state.z));
        waypointLabel.textContent = `${waypoint.name || 'Destino'} · ${dist} m`;
        waypointPill.classList.remove('hidden');
      } else {
        waypointPill.classList.add('hidden');
      }
    }

    streetCheckTimer += dt;
    if (!inInteriorMode && streetCheckTimer > 0.35 && locationLabel) {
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
    setControlsLocked,
    setLoadingProgress,
    hideLoading,
    setActiveTimeButton,
    setMapData,
    showToast,
    setInteractionPrompt,
    openDialogue,
    advanceDialogue,
    closeDialogue,
    isDialogueOpen,
    setInteriorMode,
    update,
  };
}
