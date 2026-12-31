/**
 * Gestión del HUD: pantalla de carga, velocímetro, selector de hora del día,
 * panel de controles, nombre de calle actual, botón entrar/salir del coche,
 * indicador GPS de destino y controles táctiles para móvil.
 */
export function createHUD({
  onTimeChange,
  onRespawn,
  onToggleVehicle,
  onToggleScooter,
  onToggleMap,
  onToggleSearch,
  onClearWaypoint,
  onInteract,
  onDialogueChange,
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
  const buildingInfoPill = document.getElementById('building-info-pill');
  const buildingInfoDot = document.getElementById('building-info-dot');
  const buildingInfoName = document.getElementById('building-info-name');
  const buildingInfoMeta = document.getElementById('building-info-meta');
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
  const scooterActionBtn = document.getElementById('scooter-action-btn');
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
  scooterActionBtn?.addEventListener('click', () => onToggleScooter?.());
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
    onDialogueChange?.(true);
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
    onDialogueChange?.(false);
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
    } else if (code === 'KeyV' && down && !e.repeat) {
      if (!inInteriorMode) {
        onToggleScooter?.();
      }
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

  // Índices espaciales rápidos de tramos de calle, plazas, edificios con nombre y monumentos
  const CATEGORY_DOT_COLORS = {
    residential: '#d5d1c9',
    public: '#6aa7c9',
    commercial: '#dfa054',
    industrial: '#7d8b99',
    religious: '#c9724a',
  };

  const CATEGORY_LABELS = {
    residential: 'Residencial',
    public: 'Edificio público',
    commercial: 'Comercial',
    industrial: 'Industrial',
    religious: 'Histórico / Cultural',
  };

  const ROAD_CELL = 80;
  const BLDG_CELL = 70;
  let roadSegmentGrid = new Map();
  let namedSquares = [];
  let namedBuildingGrid = new Map();
  let registeredLandmarks = [];
  let activeLandmarkId = null;
  let toastTimeout = null;

  function distSqPointToSegment(px, pz, ax, az, bx, bz) {
    const dx = bx - ax;
    const dz = bz - az;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 1e-8) {
      const ex = px - ax;
      const ez = pz - az;
      return ex * ex + ez * ez;
    }
    let t = ((px - ax) * dx + (pz - az) * dz) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const ex = px - (ax + t * dx);
    const ez = pz - (az + t * dz);
    return ex * ex + ez * ez;
  }

  function pointInPoly2D(px, pz, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x;
      const zi = poly[i].z;
      const xj = poly[j].x;
      const zj = poly[j].z;
      const intersect =
        zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function distToBbox(px, pz, b) {
    const dx = px < b.minX ? b.minX - px : px > b.maxX ? px - b.maxX : 0;
    const dz = pz < b.minZ ? b.minZ - pz : pz > b.maxZ ? pz - b.maxZ : 0;
    return Math.hypot(dx, dz);
  }

  function setMapData(mapData, landmarks = []) {
    roadSegmentGrid = new Map();
    namedSquares = [];
    namedBuildingGrid = new Map();
    registeredLandmarks = landmarks || [];

    // 1. Indexar todos los segmentos de calles con nombre
    for (const r of mapData.roads || []) {
      if (!r.name || !r.points || r.points.length < 2) continue;
      for (let i = 0; i < r.points.length - 1; i++) {
        const a = r.points[i];
        const b = r.points[i + 1];
        const seg = { ax: a.x, az: a.z, bx: b.x, bz: b.z, name: r.name };
        const x0 = Math.floor(Math.min(a.x, b.x) / ROAD_CELL);
        const x1 = Math.floor(Math.max(a.x, b.x) / ROAD_CELL);
        const z0 = Math.floor(Math.min(a.z, b.z) / ROAD_CELL);
        const z1 = Math.floor(Math.max(a.z, b.z) / ROAD_CELL);
        for (let cx = x0; cx <= x1; cx++) {
          for (let cz = z0; cz <= z1; cz++) {
            const key = `${cx},${cz}`;
            let arr = roadSegmentGrid.get(key);
            if (!arr) {
              arr = [];
              roadSegmentGrid.set(key, arr);
            }
            arr.push(seg);
          }
        }
      }
    }

    // 2. Indexar plazas con nombre
    for (const area of mapData.areas || []) {
      if (area.kind !== 'square' || !area.name || !area.polygon || area.polygon.length < 3) continue;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const p of area.polygon) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.z < minZ) minZ = p.z;
        if (p.z > maxZ) maxZ = p.z;
      }
      namedSquares.push({ name: area.name, polygon: area.polygon, minX, maxX, minZ, maxZ });
    }

    // 3. Indexar todos los edificios con nombre propio y POIs para mostrar su ficha al pasar cerca
    const addNamedItem = (item) => {
      const x0 = Math.floor(item.minX / BLDG_CELL);
      const x1 = Math.floor(item.maxX / BLDG_CELL);
      const z0 = Math.floor(item.minZ / BLDG_CELL);
      const z1 = Math.floor(item.maxZ / BLDG_CELL);
      for (let cx = x0; cx <= x1; cx++) {
        for (let cz = z0; cz <= z1; cz++) {
          const key = `${cx},${cz}`;
          let arr = namedBuildingGrid.get(key);
          if (!arr) {
            arr = [];
            namedBuildingGrid.set(key, arr);
          }
          arr.push(item);
        }
      }
    };

    for (const b of mapData.buildings || []) {
      if (!b.name || !b.polygon || b.polygon.length < 3) continue;
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      let sx = 0, sz = 0;
      for (const p of b.polygon) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.z < minZ) minZ = p.z;
        if (p.z > maxZ) maxZ = p.z;
        sx += p.x;
        sz += p.z;
      }
      addNamedItem({
        id: b.id,
        name: b.name,
        category: b.category || 'residential',
        use: b.use || CATEGORY_LABELS[b.category] || 'Edificio',
        street: b.street || null,
        cx: sx / b.polygon.length,
        cz: sz / b.polygon.length,
        minX,
        maxX,
        minZ,
        maxZ,
      });
    }

    // 4. Indexar POIs de OSM (comercios, bares, farmacias, colegios, policía, centros de salud...)
    for (const poi of mapData.pois || []) {
      if (!poi.name || !Number.isFinite(poi.x) || !Number.isFinite(poi.z)) continue;
      const r = 4;
      addNamedItem({
        id: poi.id || `poi_${poi.name}_${poi.x}_${poi.z}`,
        name: poi.name,
        category: poi.category || 'commercial',
        use: poi.use || CATEGORY_LABELS[poi.category] || 'Lugar de interés',
        street: poi.street || null,
        cx: poi.x,
        cz: poi.z,
        minX: poi.x - r,
        maxX: poi.x + r,
        minZ: poi.z - r,
        maxZ: poi.z + r,
      });
    }
  }

  function findNearestStreetName(x, z) {
    // 1. Comprobar si el jugador está dentro de una plaza con nombre
    for (const sq of namedSquares) {
      if (x >= sq.minX && x <= sq.maxX && z >= sq.minZ && z <= sq.maxZ) {
        if (pointInPoly2D(x, z, sq.polygon)) {
          return sq.name;
        }
      }
    }

    // 2. Buscar el segmento `highway` con nombre más cercano
    for (const rad of [60, 140, 260]) {
      const x0 = Math.floor((x - rad) / ROAD_CELL);
      const x1 = Math.floor((x + rad) / ROAD_CELL);
      const z0 = Math.floor((z - rad) / ROAD_CELL);
      const z1 = Math.floor((z + rad) / ROAD_CELL);
      let bestDistSq = rad * rad;
      let bestName = null;
      for (let cx = x0; cx <= x1; cx++) {
        for (let cz = z0; cz <= z1; cz++) {
          const arr = roadSegmentGrid.get(`${cx},${cz}`);
          if (!arr) continue;
          for (const seg of arr) {
            const dSq = distSqPointToSegment(x, z, seg.ax, seg.az, seg.bx, seg.bz);
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              bestName = seg.name;
            }
          }
        }
      }
      if (bestName) return bestName;
    }
    return null;
  }

  function findNearbyNamedBuilding(state) {
    const x = state.x;
    const z = state.z;
    const heading = state.heading || 0;
    // Dirección hacia delante del jugador (heading=0 -> Norte/-Z)
    const fwdX = -Math.sin(heading);
    const fwdZ = -Math.cos(heading);

    const searchR = 52;
    const x0 = Math.floor((x - searchR) / BLDG_CELL);
    const x1 = Math.floor((x + searchR) / BLDG_CELL);
    const z0 = Math.floor((z - searchR) / BLDG_CELL);
    const z1 = Math.floor((z + searchR) / BLDG_CELL);

    const seen = new Set();
    let best = null;
    let bestScore = Infinity;

    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const arr = namedBuildingGrid.get(`${cx},${cz}`);
        if (!arr) continue;
        for (const b of arr) {
          if (seen.has(b.id)) continue;
          seen.add(b.id);
          const dEdge = distToBbox(x, z, b);
          if (dEdge > 46) continue;

          const dx = b.cx - x;
          const dz = b.cz - z;
          const dCenter = Math.hypot(dx, dz) || 1;
          const dot = (dx / dCenter) * fwdX + (dz / dCenter) * fwdZ;

          // Mostrar si está muy cerca (<= 22m) o si el jugador apunta/mira hacia él (<= 46m y dot > 0.45)
          if (dEdge <= 22 || (dEdge <= 46 && dot > 0.45)) {
            const score = dEdge - (dot > 0.45 ? dot * 12 : 0);
            if (score < bestScore) {
              bestScore = score;
              best = b;
            }
          }
        }
      }
    }

    return best;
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
    const {
      isOnFoot = false,
      mode = isOnFoot ? 'foot' : 'car',
      nearCar = false,
      nearScooter = false,
      waypoint = null,
    } = extras;

    const inFoot = mode === 'foot';
    const inScooter = mode === 'scooter';
    const inCar = mode === 'car';

    // Velocímetro / estado a pie / patinete
    if (speedValue) speedValue.textContent = String(state.speedKmh || 0);
    if (speedBarFill) {
      const maxRef = inScooter ? 72 : inFoot ? 32 : 130;
      const pct = Math.min(100, ((state.speedKmh || 0) / maxRef) * 100);
      speedBarFill.style.width = `${pct}%`;
    }
    speedometerCard?.classList.toggle('on-foot', inFoot);
    speedometerCard?.classList.toggle('on-scooter', inScooter);

    if (gearIndicator) {
      gearIndicator.textContent = inScooter ? '🛴' : inFoot ? '🚶' : state.gear || 'N';
    }
    if (driftIndicator) {
      driftIndicator.classList.toggle('scooter-badge', inScooter);
      if (inScooter) {
        driftIndicator.textContent = state.boosting ? 'TURBO' : 'PATINETE';
        driftIndicator.classList.toggle('active', true);
      } else if (inFoot) {
        driftIndicator.textContent = state.running ? 'CORRIENDO' : 'A PIE';
        driftIndicator.classList.toggle('active', true);
      } else {
        driftIndicator.textContent = 'DERRAPE';
        driftIndicator.classList.toggle('active', Boolean(state.drifting));
      }
    }

    // Etiqueta del botón táctil Espacio (DRIFT en coche / SALTAR a pie o en patinete)
    if (touchHandbrakeBtn) {
      touchHandbrakeBtn.textContent = inCar ? 'DRIFT' : 'SALTAR';
    }

    // Botón flotante para subir/bajar del coche (oculto en interiores o durante diálogos)
    if (vehicleActionBtn) {
      if (inInteriorMode || dialogueState) {
        vehicleActionBtn.classList.add('hidden');
      } else if (inCar) {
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

    // Botón flotante del patinete eléctrico (oculto en interiores o durante diálogos)
    if (scooterActionBtn) {
      if (inInteriorMode || dialogueState) {
        scooterActionBtn.classList.add('hidden');
      } else {
        scooterActionBtn.classList.remove('hidden');
        scooterActionBtn.classList.toggle('active-ride', inScooter);
        if (inScooter) {
          scooterActionBtn.innerHTML = '🛴 Bajar patinete <kbd>V</kbd>';
        } else if (inFoot && nearScooter) {
          scooterActionBtn.innerHTML = '🛴 Subir patinete <kbd>V</kbd>';
        } else {
          scooterActionBtn.innerHTML = '🛴 Patinete <kbd>V</kbd>';
        }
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
    if (!inInteriorMode && streetCheckTimer > 0.25 && locationLabel) {
      streetCheckTimer = 0;

      // 1. Calle / plaza actual exacta por segmento highway más cercano
      const streetName = findNearestStreetName(state.x, state.z);

      // Comprobar proximidad a monumentos emblemáticos para toast discreto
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
        locationLabel.textContent = streetName
          ? `${streetName} · ${nearestLandmark.name}`
          : `${nearestLandmark.name} · Navalcarnero`;
        if (activeLandmarkId !== nearestLandmark.id) {
          activeLandmarkId = nearestLandmark.id;
          showLandmarkToast(nearestLandmark);
        }
      } else {
        activeLandmarkId = null;
        locationLabel.textContent = streetName
          ? `${streetName} · Navalcarnero`
          : 'Navalcarnero · Madrid';
      }

      // 2. Identificación discreta de edificio con nombre cercano o frente al jugador
      if (buildingInfoPill && buildingInfoName && buildingInfoMeta) {
        const nearB = findNearbyNamedBuilding(state);
        if (nearB) {
          buildingInfoName.textContent = nearB.name;
          buildingInfoMeta.textContent = nearB.street
            ? `${nearB.use} · ${nearB.street}`
            : nearB.use;
          if (buildingInfoDot) {
            buildingInfoDot.style.background = CATEGORY_DOT_COLORS[nearB.category] || '#6aa7c9';
          }
          buildingInfoPill.classList.remove('hidden');
        } else {
          buildingInfoPill.classList.add('hidden');
        }
      }
    } else if (inInteriorMode && buildingInfoPill) {
      buildingInfoPill.classList.add('hidden');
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
