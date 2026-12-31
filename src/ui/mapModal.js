/**
 * Mapa completo interactivo estilo GTA moderno a pantalla completa (<canvas>).
 * - Se abre/cierra con la tecla M o haciendo clic en el minimapa circular.
 * - Soporta zoom (rueda / botones / pellizco) y desplazamiento (arrastre con ratón o dedo).
 * - Muestra en tiempo real: flecha del jugador, ubicación del coche aparcado, monumentos y destino.
 * - Clic simple: coloca un marcador de destino (Waypoint) con línea guía.
 * - Doble clic o botón "Viajar aquí": teletransporte rápido al punto elegido.
 */

const FALLBACK_LANDMARKS = [
  {
    id: 'plaza-segovia',
    name: 'Plaza de Segovia',
    subtitle: 'Corazón histórico de Navalcarnero',
    x: -65.9,
    z: 9.4,
  },
  {
    id: 'iglesia-asuncion',
    name: 'Iglesia de Ntra. Sra. de la Asunción',
    subtitle: 'Torre campanario y nave del s. XVI',
    x: -86.2,
    z: -81.7,
  },
  {
    id: 'ayuntamiento',
    name: 'Ayuntamiento de Navalcarnero',
    subtitle: 'Casa Consistorial de Navalcarnero',
    x: -138.3,
    z: -352.9,
  },
  {
    id: 'plaza-toros',
    name: 'Plaza de Toros Félix Colomo',
    subtitle: 'Coso taurino de Navalcarnero',
    x: 590.5,
    z: -222.4,
  },
];

const LANDMARK_COLORS = {
  'plaza-segovia': '#f59e0b',
  'iglesia-asuncion': '#38bdf8',
  ayuntamiento: '#a78bfa',
  'plaza-toros': '#ef4444',
  'ermita-san-roque': '#c9724a',
};

export function createMapModal({
  mapData,
  landmarks,
  getPlayerState,
  getCarState,
  getScooterState = null,
  isOnFoot,
  getWaypoint,
  onSetWaypoint,
  onClearWaypoint,
  onTeleport,
  onOpenChange,
}) {
  const activeLandmarks =
    Array.isArray(landmarks) && landmarks.length > 0 ? landmarks : FALLBACK_LANDMARKS;

  // --- Crear DOM del modal ---
  const overlay = document.createElement('div');
  overlay.id = 'map-modal';
  overlay.className = 'map-modal hidden';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', 'Mapa completo de Navalcarnero');

  overlay.innerHTML = `
    <div class="map-modal-shell">
      <div class="map-modal-header">
        <div class="map-modal-title-group">
          <span class="map-modal-badge">MAPA TÁCTICO</span>
          <h2 class="map-modal-title">Navalcarnero · Madrid</h2>
        </div>
        <div class="map-modal-actions">
          <button type="button" class="map-btn" id="map-center-btn" title="Centrar en mi posición">◎ Centrar</button>
          <button type="button" class="map-btn map-btn-accent hidden" id="map-travel-btn" title="Teletransportarse al marcador">⚡ Viajar aquí</button>
          <button type="button" class="map-btn map-btn-danger hidden" id="map-clear-wp-btn" title="Quitar marcador">✕ Quitar destino</button>
          <button type="button" class="map-btn map-btn-close" id="map-close-btn" title="Cerrar mapa [M / Esc]">Cerrar [M]</button>
        </div>
      </div>

      <div class="map-canvas-wrap">
        <canvas id="full-map-canvas"></canvas>

        <div class="map-category-filters" id="map-category-filters" role="group" aria-label="Filtrar lugares en el mapa">
          <button type="button" class="map-filter-chip active" data-cat="all">Todos</button>
          <button type="button" class="map-filter-chip" data-cat="public">Públicos</button>
          <button type="button" class="map-filter-chip" data-cat="commercial">Comercios</button>
          <button type="button" class="map-filter-chip" data-cat="religious">Histórico</button>
        </div>

        <div class="map-zoom-controls">
          <button type="button" class="map-zoom-btn" id="map-zoom-in" aria-label="Acercar">+</button>
          <button type="button" class="map-zoom-btn" id="map-zoom-out" aria-label="Alejar">−</button>
        </div>

        <div class="map-legend">
          <span class="map-legend-item"><i class="dot dot-player"></i>Jugador</span>
          <span class="map-legend-item"><i class="dot dot-car"></i>Coche</span>
          <span class="map-legend-item"><i class="dot dot-scooter"></i>Patinete</span>
          <span class="map-legend-item"><i class="dot dot-landmark"></i>Monumento</span>
          <span class="map-legend-item"><i class="dot dot-public"></i>Público</span>
          <span class="map-legend-item"><i class="dot dot-commercial"></i>Comercio</span>
          <span class="map-legend-item"><i class="dot dot-waypoint"></i>Destino</span>
        </div>
      </div>

      <div class="map-modal-footer">
        <span id="map-info-text">Clic: marcar destino (GPS) · Doble clic: teletransporte rápido · Arrastrar: mover · Rueda: zoom</span>
        <span id="map-distance-text" class="map-distance-pill hidden"></span>
      </div>
    </div>
  `;

  document.getElementById('app').appendChild(overlay);

  const canvas = overlay.querySelector('#full-map-canvas');
  const ctx = canvas.getContext('2d');
  const centerBtn = overlay.querySelector('#map-center-btn');
  const travelBtn = overlay.querySelector('#map-travel-btn');
  const clearWpBtn = overlay.querySelector('#map-clear-wp-btn');
  const closeBtn = overlay.querySelector('#map-close-btn');
  const zoomInBtn = overlay.querySelector('#map-zoom-in');
  const zoomOutBtn = overlay.querySelector('#map-zoom-out');
  const distanceText = overlay.querySelector('#map-distance-text');
  const filterBtns = Array.from(overlay.querySelectorAll('.map-filter-chip'));
  let activeCategoryFilter = 'all';

  for (const btn of filterBtns) {
    btn.addEventListener('click', () => {
      activeCategoryFilter = btn.dataset.cat || 'all';
      for (const b of filterBtns) {
        b.classList.toggle('active', b.dataset.cat === activeCategoryFilter);
      }
      render();
    });
  }

  // --- Pre-renderizar la cartografía en un canvas offscreen de alta resolución ---
  const worldHalf = Math.max(1300, (Number(mapData?.meta?.radius) || 1200) + 100);
  const offSize = 2400;
  const offScale = offSize / (worldHalf * 2);

  const offCanvas = document.createElement('canvas');
  offCanvas.width = offSize;
  offCanvas.height = offSize;
  const octx = offCanvas.getContext('2d');

  const toOffX = (x) => (x + worldHalf) * offScale;
  const toOffY = (z) => (z + worldHalf) * offScale;

  // Fondo oscuro GTA moderno
  octx.fillStyle = '#121620';
  octx.fillRect(0, 0, offSize, offSize);

  // Cuadrícula táctica sutil
  octx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
  octx.lineWidth = 1;
  const gridStep = 100 * offScale;
  for (let g = 0; g <= offSize; g += gridStep) {
    octx.beginPath();
    octx.moveTo(g, 0);
    octx.lineTo(g, offSize);
    octx.stroke();
    octx.beginPath();
    octx.moveTo(0, g);
    octx.lineTo(offSize, g);
    octx.stroke();
  }

  // 1. Parques y plazas
  for (const area of mapData.areas || []) {
    if (!area.polygon || area.polygon.length < 3) continue;
    octx.beginPath();
    octx.moveTo(toOffX(area.polygon[0].x), toOffY(area.polygon[0].z));
    for (let i = 1; i < area.polygon.length; i++) {
      octx.lineTo(toOffX(area.polygon[i].x), toOffY(area.polygon[i].z));
    }
    octx.closePath();
    octx.fillStyle = area.kind === 'square' ? '#4a4134' : '#1e3c28';
    octx.fill();
  }

  // 2. Calles y carreteras
  octx.lineCap = 'round';
  octx.lineJoin = 'round';
  for (const road of mapData.roads || []) {
    if (!road.points || road.points.length < 2) continue;
    const hw = road.highway;
    const isMain =
      hw === 'primary' ||
      hw === 'secondary' ||
      hw === 'tertiary' ||
      hw === 'trunk' ||
      hw === 'motorway';
    octx.beginPath();
    octx.moveTo(toOffX(road.points[0].x), toOffY(road.points[0].z));
    for (let i = 1; i < road.points.length; i++) {
      octx.lineTo(toOffX(road.points[i].x), toOffY(road.points[i].z));
    }
    octx.strokeStyle = isMain ? '#6e7c94' : '#3a4354';
    octx.lineWidth = Math.max(1.4, road.width * offScale);
    octx.stroke();
  }

  // 3. Edificios diferenciados por categoría/uso (con patios/huecos)
  const CATEGORY_MAP_COLORS = {
    residential: '#2b3342',
    public: '#285673',
    commercial: '#734f26',
    industrial: '#3b4757',
    religious: '#753f2c',
  };

  octx.strokeStyle = '#141922';
  octx.lineWidth = 0.7;
  for (const b of mapData.buildings || []) {
    if (!b.polygon || b.polygon.length < 3) continue;
    octx.fillStyle = CATEGORY_MAP_COLORS[b.category] || CATEGORY_MAP_COLORS.residential;
    octx.beginPath();
    octx.moveTo(toOffX(b.polygon[0].x), toOffY(b.polygon[0].z));
    for (let i = 1; i < b.polygon.length; i++) {
      octx.lineTo(toOffX(b.polygon[i].x), toOffY(b.polygon[i].z));
    }
    octx.closePath();
    if (Array.isArray(b.holes)) {
      for (const h of b.holes) {
        if (!h || h.length < 3) continue;
        octx.moveTo(toOffX(h[0].x), toOffY(h[0].z));
        for (let i = 1; i < h.length; i++) {
          octx.lineTo(toOffX(h[i].x), toOffY(h[i].z));
        }
        octx.closePath();
      }
    }
    octx.fill('evenodd');
    octx.stroke();
  }

  // --- Precomputar etiquetas limpias de avenidas/calles principales y edificios importantes ---
  const streetLabelGroups = new Map();
  for (const road of mapData.roads || []) {
    if (!road.name || !road.points || road.points.length < 2) continue;
    const hw = road.highway;
    const tier =
      hw === 'motorway' || hw === 'trunk' || hw === 'primary'
        ? 3
        : hw === 'secondary' || hw === 'tertiary'
          ? 2
          : /avenida|paseo|ronda|carretera|plaza|glorieta/i.test(road.name)
            ? 2
            : 1;

    let segLen = 0;
    for (let i = 0; i < road.points.length - 1; i++) {
      segLen += Math.hypot(
        road.points[i + 1].x - road.points[i].x,
        road.points[i + 1].z - road.points[i].z
      );
    }
    const midIdx = Math.floor(road.points.length / 2);
    const midPt = road.points[midIdx];

    const key = road.name.toLowerCase();
    const prev = streetLabelGroups.get(key);
    if (!prev) {
      streetLabelGroups.set(key, {
        name: road.name,
        tier,
        totalLen: segLen,
        bestSegLen: segLen,
        x: midPt.x,
        z: midPt.z,
      });
    } else {
      prev.totalLen += segLen;
      if (tier > prev.tier) prev.tier = tier;
      if (segLen > prev.bestSegLen) {
        prev.bestSegLen = segLen;
        prev.x = midPt.x;
        prev.z = midPt.z;
      }
    }
  }

  const streetLabels = Array.from(streetLabelGroups.values()).sort(
    (a, b) => b.tier - a.tier || b.totalLen - a.totalLen
  );

  const landmarkNamesLower = new Set(activeLandmarks.map((l) => String(l.name || '').toLowerCase()));
  const importantBuildings = [];
  const seenBuildingLabel = new Set();

  for (const poi of mapData.pois || []) {
    if (!poi.name || !Number.isFinite(poi.x) || !Number.isFinite(poi.z)) continue;
    const key = poi.name.toLowerCase();
    if (landmarkNamesLower.has(key) || seenBuildingLabel.has(key)) continue;
    seenBuildingLabel.add(key);

    const cat = poi.category || 'commercial';
    const prio = cat === 'religious' ? 4 : cat === 'public' ? 3 : cat === 'commercial' ? 2.4 : 1;
    importantBuildings.push({
      name: poi.name,
      use: poi.use || '',
      category: cat,
      priority: prio,
      x: poi.x,
      z: poi.z,
    });
  }

  for (const b of mapData.buildings || []) {
    if (!b.name || !b.polygon || b.polygon.length < 3) continue;
    const key = b.name.toLowerCase();
    if (landmarkNamesLower.has(key) || seenBuildingLabel.has(key)) continue;
    seenBuildingLabel.add(key);

    let sx = 0, sz = 0;
    for (const p of b.polygon) {
      sx += p.x;
      sz += p.z;
    }
    const prio =
      b.category === 'religious'
        ? 4
        : b.category === 'public'
          ? 3
          : b.category === 'commercial'
            ? 2
            : 1;
    importantBuildings.push({
      name: b.name,
      use: b.use || '',
      category: b.category || 'residential',
      priority: prio,
      x: sx / b.polygon.length,
      z: sz / b.polygon.length,
    });
  }
  importantBuildings.sort((a, b) => b.priority - a.priority);

  // --- Estado de vista del mapa (pan y zoom en coordenadas del mundo) ---
  let isOpen = false;
  let viewCenterX = -65.9;
  let viewCenterZ = 9.4;
  let pixelsPerMeter = 0.75; // zoom inicial
  const MIN_PPM = 0.22;
  const MAX_PPM = 4.5;

  function resizeCanvas() {
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(300, Math.floor(rect.width * dpr));
    canvas.height = Math.max(240, Math.floor(rect.height * dpr));
  }

  function worldToScreen(wx, wz) {
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const scale = pixelsPerMeter * dpr;
    return {
      x: cx + (wx - viewCenterX) * scale,
      y: cy + (wz - viewCenterZ) * scale,
    };
  }

  function screenToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    return {
      x: viewCenterX + (sx - cx) / pixelsPerMeter,
      z: viewCenterZ + (sy - cy) / pixelsPerMeter,
    };
  }

  function clampView() {
    viewCenterX = Math.max(-worldHalf, Math.min(worldHalf, viewCenterX));
    viewCenterZ = Math.max(-worldHalf, Math.min(worldHalf, viewCenterZ));
  }

  function centerOnPlayer() {
    const p = getPlayerState();
    viewCenterX = p.x;
    viewCenterZ = p.z;
    clampView();
  }

  function open() {
    if (isOpen) return;
    isOpen = true;
    overlay.classList.remove('hidden');
    resizeCanvas();
    centerOnPlayer();
    syncActionButtons();
    render();
    onOpenChange?.(true);
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    overlay.classList.add('hidden');
    onOpenChange?.(false);
  }

  function toggle() {
    if (isOpen) close();
    else open();
  }

  function syncActionButtons() {
    const wp = getWaypoint();
    const hasWp = Boolean(wp);
    travelBtn.classList.toggle('hidden', !hasWp);
    clearWpBtn.classList.toggle('hidden', !hasWp);
    if (hasWp) {
      const p = getPlayerState();
      const dist = Math.round(Math.hypot(wp.x - p.x, wp.z - p.z));
      distanceText.textContent = `${wp.name || 'Destino'}: ${dist} m`;
      distanceText.classList.remove('hidden');
    } else {
      distanceText.classList.add('hidden');
    }
  }

  // --- Interacciones: Pan, Zoom, Clic (Waypoint), Doble Clic (Teletransporte) ---
  let dragging = false;
  let movedDuringDrag = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let lastPointerX = 0;
  let lastPointerY = 0;

  // Soporte táctil para pellizco (pinch-to-zoom)
  const activePointers = new Map();
  let lastPinchDist = null;

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture?.(e.pointerId);
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 1) {
      dragging = true;
      movedDuringDrag = false;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      canvas.style.cursor = 'grabbing';
    } else if (activePointers.size === 2) {
      dragging = false;
      const pts = Array.from(activePointers.values());
      lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 2) {
      const pts = Array.from(activePointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (lastPinchDist && dist > 10) {
        const factor = dist / lastPinchDist;
        pixelsPerMeter = Math.max(MIN_PPM, Math.min(MAX_PPM, pixelsPerMeter * factor));
      }
      lastPinchDist = dist;
      movedDuringDrag = true;
      return;
    }

    if (!dragging) return;
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;

    if (Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY) > 6) {
      movedDuringDrag = true;
    }

    viewCenterX -= dx / pixelsPerMeter;
    viewCenterZ -= dy / pixelsPerMeter;
    clampView();
  });

  function endPointer(e) {
    const wasSingleTap = activePointers.size === 1 && dragging && !movedDuringDrag;
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) lastPinchDist = null;
    if (activePointers.size === 0) {
      dragging = false;
      canvas.style.cursor = 'crosshair';
    }

    if (wasSingleTap) {
      const world = screenToWorld(e.clientX, e.clientY);
      const snapRadius = 28 / Math.max(0.5, pixelsPerMeter);
      let label = 'Destino marcado';
      let snapped = false;
      for (const lm of activeLandmarks) {
        if (Math.hypot(lm.x - world.x, lm.z - world.z) < snapRadius) {
          label = lm.name;
          world.x = lm.x;
          world.z = lm.z;
          snapped = true;
          break;
        }
      }
      if (!snapped) {
        for (const ib of importantBuildings) {
          if (Math.hypot(ib.x - world.x, ib.z - world.z) < snapRadius * 0.85) {
            label = ib.name;
            world.x = ib.x;
            world.z = ib.z;
            break;
          }
        }
      }
      onSetWaypoint?.({ x: world.x, z: world.z, name: label });
      syncActionButtons();
    }
  }

  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  // Doble clic: teletransporte rápido
  canvas.addEventListener('dblclick', (e) => {
    const world = screenToWorld(e.clientX, e.clientY);
    onTeleport?.(world.x, world.z);
    close();
  });

  // Zoom con la rueda del ratón hacia la posición del cursor
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const before = screenToWorld(e.clientX, e.clientY);
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      pixelsPerMeter = Math.max(MIN_PPM, Math.min(MAX_PPM, pixelsPerMeter * factor));
      const after = screenToWorld(e.clientX, e.clientY);
      viewCenterX += before.x - after.x;
      viewCenterZ += before.z - after.z;
      clampView();
    },
    { passive: false }
  );

  // Botones de la interfaz
  centerBtn.addEventListener('click', centerOnPlayer);
  closeBtn.addEventListener('click', close);
  clearWpBtn.addEventListener('click', () => {
    onClearWaypoint?.();
    syncActionButtons();
  });
  travelBtn.addEventListener('click', () => {
    const wp = getWaypoint();
    if (wp) {
      onTeleport?.(wp.x, wp.z);
      close();
    }
  });
  zoomInBtn.addEventListener('click', () => {
    pixelsPerMeter = Math.min(MAX_PPM, pixelsPerMeter * 1.3);
  });
  zoomOutBtn.addEventListener('click', () => {
    pixelsPerMeter = Math.max(MIN_PPM, pixelsPerMeter / 1.3);
  });

  // Clic fuera de la tarjeta cierra el modal
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });

  window.addEventListener('resize', () => {
    if (isOpen) resizeCanvas();
  });

  // --- Dibujado en tiempo real del mapa completo ---
  function render() {
    if (!isOpen) return;

    const w = canvas.width;
    const h = canvas.height;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0e121b';
    ctx.fillRect(0, 0, w, h);

    // 1. Dibujar mapa base pre-renderizado
    const topLeft = worldToScreen(-worldHalf, -worldHalf);
    const drawSize = worldHalf * 2 * pixelsPerMeter * dpr;
    ctx.drawImage(offCanvas, topLeft.x, topLeft.y, drawSize, drawSize);

    const player = getPlayerState();
    const car = getCarState();
    const scooter = typeof getScooterState === 'function' ? getScooterState() : null;
    const wp = getWaypoint();

    // 2. Línea guía / ruta directa hacia el destino (Waypoint)
    if (wp) {
      const pScr = worldToScreen(player.x, player.z);
      const wScr = worldToScreen(wp.x, wp.z);

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pScr.x, pScr.y);
      ctx.lineTo(wScr.x, wScr.y);
      ctx.strokeStyle = 'rgba(232, 121, 249, 0.32)';
      ctx.lineWidth = 6 * dpr;
      ctx.stroke();

      ctx.beginPath();
      ctx.setLineDash([10 * dpr, 7 * dpr]);
      ctx.moveTo(pScr.x, pScr.y);
      ctx.lineTo(wScr.x, wScr.y);
      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = 2.6 * dpr;
      ctx.stroke();
      ctx.restore();
    }

    // 3. Etiquetas limpias sin solape: monumentos, edificios importantes y avenidas/calles principales
    const placedBoxes = [];
    const canPlaceBox = (x, y, bw, bh, pad = 4) => {
      for (const box of placedBoxes) {
        if (
          !(
            x + bw + pad < box.x ||
            x - pad > box.x + box.w ||
            y + bh + pad < box.y ||
            y - pad > box.y + box.h
          )
        ) {
          return false;
        }
      }
      placedBoxes.push({ x, y, w: bw, h: bh });
      return true;
    };

    // 3a. Monumentos / Puntos de interés
    for (const lm of activeLandmarks) {
      const pos = worldToScreen(lm.x, lm.z);
      if (pos.x < -60 || pos.x > w + 60 || pos.y < -60 || pos.y > h + 60) continue;
      const col = LANDMARK_COLORS[lm.id] || '#f59e0b';

      ctx.save();
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 10 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = `${col}33`;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 5.2 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = col;
      ctx.fill();
      ctx.lineWidth = 1.6 * dpr;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();

      // Etiqueta legible
      ctx.font = `700 ${Math.round(11 * dpr)}px Inter, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      const textY = pos.y - 11 * dpr;
      const metrics = ctx.measureText(lm.name);
      const padX = 6 * dpr;
      const boxW = metrics.width + padX * 2;
      const boxH = 17 * dpr;
      const boxX = pos.x - boxW / 2;
      const boxY = textY - boxH + 2 * dpr;
      placedBoxes.push({ x: boxX, y: boxY, w: boxW, h: boxH });
      ctx.fillStyle = 'rgba(12, 16, 24, 0.86)';
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, 5 * dpr);
      ctx.fill();
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(lm.name, pos.x, textY - 2 * dpr);
      ctx.restore();
    }

    // 3b. Edificios importantes con nombre y POIs (colegios, centro de salud, supermercados, policía, iglesias, etc.)
    const bldgDotColors = {
      public: '#6aa7c9',
      commercial: '#dfa054',
      religious: '#c9724a',
      industrial: '#94a3b8',
      residential: '#cbd5e1',
    };
    const minBldgPrio =
      activeCategoryFilter !== 'all' ? 1 : pixelsPerMeter >= 1.1 ? 1 : pixelsPerMeter >= 0.55 ? 2 : 3;
    let bldgLabelsDrawn = 0;
    const maxBldgLabels = pixelsPerMeter >= 1.1 ? 55 : 28;

    ctx.save();
    ctx.font = `600 ${Math.round(10 * dpr)}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    for (const ib of importantBuildings) {
      if (activeCategoryFilter !== 'all' && ib.category !== activeCategoryFilter) continue;
      if (ib.priority < minBldgPrio) break;
      if (bldgLabelsDrawn >= maxBldgLabels) break;
      const pos = worldToScreen(ib.x, ib.z);
      if (pos.x < 10 || pos.x > w - 10 || pos.y < 10 || pos.y > h - 10) continue;

      const labelText = ib.name.length > 26 ? ib.name.slice(0, 25) + '…' : ib.name;
      const metrics = ctx.measureText(labelText);
      const padX = 5 * dpr;
      const boxW = metrics.width + padX * 2;
      const boxH = 15 * dpr;
      const boxX = pos.x - boxW / 2;
      const boxY = pos.y - 8 * dpr - boxH;

      if (!canPlaceBox(boxX, boxY, boxW, boxH, 4 * dpr)) continue;
      bldgLabelsDrawn++;

      const dotCol = bldgDotColors[ib.category] || '#94a3b8';
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 3.2 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = dotCol;
      ctx.fill();
      ctx.lineWidth = 1 * dpr;
      ctx.strokeStyle = '#0f172a';
      ctx.stroke();

      ctx.fillStyle = 'rgba(15, 20, 30, 0.78)';
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, 4 * dpr);
      ctx.fill();
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(labelText, pos.x, boxY + boxH - 3 * dpr);
    }
    ctx.restore();

    // 3c. Avenidas y calles principales
    const minStreetTier = pixelsPerMeter >= 1.3 ? 1 : pixelsPerMeter >= 0.45 ? 2 : 3;
    let streetLabelsDrawn = 0;
    const maxStreetLabels = pixelsPerMeter >= 1.3 ? 42 : 20;

    ctx.save();
    ctx.font = `600 ${Math.round(9.5 * dpr)}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const sl of streetLabels) {
      if (sl.tier < minStreetTier) break;
      if (streetLabelsDrawn >= maxStreetLabels) break;
      const pos = worldToScreen(sl.x, sl.z);
      if (pos.x < 16 || pos.x > w - 16 || pos.y < 16 || pos.y > h - 16) continue;

      const labelText = sl.name.length > 26 ? sl.name.slice(0, 25) + '…' : sl.name;
      const metrics = ctx.measureText(labelText);
      const padX = 5 * dpr;
      const boxW = metrics.width + padX * 2;
      const boxH = 14 * dpr;
      const boxX = pos.x - boxW / 2;
      const boxY = pos.y - boxH / 2;

      if (!canPlaceBox(boxX, boxY, boxW, boxH, 6 * dpr)) continue;
      streetLabelsDrawn++;

      ctx.fillStyle = 'rgba(10, 14, 22, 0.72)';
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, 3 * dpr);
      ctx.fill();
      ctx.fillStyle = sl.tier >= 2 ? '#93c5fd' : '#cbd5e1';
      ctx.fillText(labelText, pos.x, pos.y + 0.5 * dpr);
    }
    ctx.restore();

    // 4. Icono del coche aparcado (siempre visible, especialmente útil a pie)
    if (car) {
      const cScr = worldToScreen(car.x, car.z);
      ctx.save();
      ctx.translate(cScr.x, cScr.y);

      // Halo azul cian
      ctx.beginPath();
      ctx.arc(0, 0, 11 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = isOnFoot() ? 'rgba(56, 189, 248, 0.28)' : 'rgba(56, 189, 248, 0.14)';
      ctx.fill();

      // Icono de coche orientado
      ctx.rotate(-car.heading);
      const cw = 7.5 * dpr;
      const ch = 13 * dpr;
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4 * dpr;
      ctx.beginPath();
      ctx.roundRect(-cw / 2, -ch / 2, cw, ch, 2.4 * dpr);
      ctx.fill();
      ctx.stroke();

      // Parabrisas
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-cw * 0.34, -ch * 0.28, cw * 0.68, ch * 0.24);
      ctx.restore();
    }

    // 4b. Icono del patinete eléctrico
    if (scooter) {
      const sScr = worldToScreen(scooter.x, scooter.z);
      ctx.save();
      ctx.translate(sScr.x, sScr.y);
      ctx.beginPath();
      ctx.arc(0, 0, 8.5 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(16, 185, 129, 0.24)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(0, 0, 4.6 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = '#10b981';
      ctx.fill();
      ctx.lineWidth = 1.4 * dpr;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.restore();
    }

    // 5. Marcador de destino (Waypoint)
    if (wp) {
      const wScr = worldToScreen(wp.x, wp.z);
      ctx.save();
      // Pulso
      const pulse = 1 + Math.sin(performance.now() * 0.006) * 0.22;
      ctx.beginPath();
      ctx.arc(wScr.x, wScr.y, 13 * dpr * pulse, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(232, 121, 249, 0.26)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(wScr.x, wScr.y, 6.5 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = '#e879f9';
      ctx.fill();
      ctx.lineWidth = 2 * dpr;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.restore();
    }

    // 6. Flecha del jugador en tiempo real
    const pScr = worldToScreen(player.x, player.z);
    ctx.save();
    ctx.translate(pScr.x, pScr.y);
    ctx.rotate(-player.heading);

    ctx.beginPath();
    ctx.moveTo(0, -11 * dpr);
    ctx.lineTo(7.5 * dpr, 8.5 * dpr);
    ctx.lineTo(0, 4 * dpr);
    ctx.lineTo(-7.5 * dpr, 8.5 * dpr);
    ctx.closePath();
    ctx.fillStyle = '#f59e0b';
    ctx.fill();
    ctx.lineWidth = 1.8 * dpr;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.restore();

    // Brújula Norte en esquina superior derecha del canvas
    ctx.save();
    const nx = w - 34 * dpr;
    const ny = 34 * dpr;
    ctx.beginPath();
    ctx.arc(nx, ny, 15 * dpr, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(14, 18, 26, 0.85)';
    ctx.fill();
    ctx.lineWidth = 1.5 * dpr;
    ctx.strokeStyle = '#f59e0b';
    ctx.stroke();
    ctx.fillStyle = '#fbbf24';
    ctx.font = `800 ${Math.round(12 * dpr)}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 0.5 * dpr);
    ctx.restore();

    syncActionButtons();
  }

  return {
    open,
    close,
    toggle,
    isOpen: () => isOpen,
    render,
    centerOnPlayer,
  };
}
