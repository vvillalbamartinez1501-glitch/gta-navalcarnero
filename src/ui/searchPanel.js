/**
 * Panel ligero de búsqueda de calles, plazas, edificios y monumentos de Navalcarnero
 * con autocompletado en cliente, chips de acceso rápido, GPS (marcar ruta) y teletransporte.
 */

const FALLBACK_POPULAR = [
  {
    id: 'plaza-segovia',
    name: 'Plaza de Segovia',
    subtitle: 'Corazón histórico de Navalcarnero',
    category: 'Monumento',
    x: -65.9,
    z: 9.4,
  },
  {
    id: 'iglesia-asuncion',
    name: 'Iglesia de la Asunción',
    subtitle: 'Torre campanario y nave del s. XVI',
    category: 'Monumento',
    x: -110.0,
    z: 55.0,
  },
  {
    id: 'ayuntamiento',
    name: 'Ayuntamiento',
    subtitle: 'Casa Consistorial',
    category: 'Monumento',
    x: -25.0,
    z: -55.0,
  },
  {
    id: 'plaza-toros',
    name: 'Plaza de Toros',
    subtitle: 'Plaza de Toros Félix Colomo',
    category: 'Monumento',
    x: -510.0,
    z: 355.0,
  },
];

function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function getPolygonCenter(poly) {
  let sx = 0;
  let sz = 0;
  for (const p of poly) {
    sx += p.x;
    sz += p.z;
  }
  return { x: sx / poly.length, z: sz / poly.length };
}

function buildSearchIndex(mapData, landmarks = []) {
  const entries = [];
  const seenKeys = new Set();

  function addEntry(item) {
    if (!item.name) return;
    const key = `${item.category}:${normalizeText(item.name)}`;
    if (seenKeys.has(key)) return;
    seenKeys.add(key);
    entries.push({
      ...item,
      searchKey: normalizeText(`${item.name} ${item.subtitle || ''} ${item.category}`),
      nameNorm: normalizeText(item.name),
    });
  }

  // 1. Monumentos (prioridad máxima)
  const effectiveLandmarks =
    Array.isArray(landmarks) && landmarks.length > 0 ? landmarks : FALLBACK_POPULAR;

  for (const lm of effectiveLandmarks) {
    addEntry({
      id: lm.id,
      name: lm.name,
      subtitle: lm.subtitle || 'Monumento de Navalcarnero',
      category: 'Monumento',
      priority: 3,
      x: lm.x,
      z: lm.z,
    });
  }

  // 2. Plazas y parques con nombre
  for (const area of mapData.areas || []) {
    if (!area.name || !area.polygon || area.polygon.length < 3) continue;
    const c = getPolygonCenter(area.polygon);
    addEntry({
      name: area.name,
      subtitle: area.kind === 'square' ? 'Plaza' : 'Parque / Zona verde',
      category: area.kind === 'square' ? 'Plaza' : 'Parque',
      priority: 2,
      x: c.x,
      z: c.z,
    });
  }

  // 3. Todos los edificios con nombre propio (con su uso real y calle asignada)
  const categoryBadgeMap = {
    public: 'Público',
    commercial: 'Comercio',
    religious: 'Histórico',
    industrial: 'Industrial',
    residential: 'Edificio',
  };

  for (const b of mapData.buildings || []) {
    if (!b.name || !b.polygon || b.polygon.length < 3) continue;
    const c = getPolygonCenter(b.polygon);
    const useText = b.use || categoryBadgeMap[b.category] || 'Edificio';
    const subtitle = b.street ? `${useText} · ${b.street}` : useText;
    addEntry({
      name: b.name,
      subtitle,
      category: categoryBadgeMap[b.category] || 'Lugar',
      priority: b.category === 'public' || b.category === 'religious' ? 2.5 : 2,
      x: c.x,
      z: c.z,
    });
  }

  // 4. Calles (agrupadas por nombre para evitar duplicados por cada segmento OSM)
  const streetBuckets = new Map();
  for (const road of mapData.roads || []) {
    if (!road.name || !road.points || road.points.length === 0) continue;
    const key = normalizeText(road.name);
    const mid = road.points[Math.floor(road.points.length / 2)];
    let bucket = streetBuckets.get(key);
    if (!bucket) {
      bucket = { name: road.name, sx: 0, sz: 0, count: 0 };
      streetBuckets.set(key, bucket);
    }
    bucket.sx += mid.x;
    bucket.sz += mid.z;
    bucket.count += 1;
  }

  for (const bucket of streetBuckets.values()) {
    addEntry({
      name: bucket.name,
      subtitle: 'Calle de Navalcarnero',
      category: 'Calle',
      priority: 1,
      x: bucket.sx / bucket.count,
      z: bucket.sz / bucket.count,
    });
  }

  return { entries, popular: effectiveLandmarks.slice(0, 4) };
}

export function createSearchPanel({
  mapData,
  landmarks,
  getPlayerState,
  onSetWaypoint,
  onTeleport,
  onOpenChange,
}) {
  const { entries, popular } = buildSearchIndex(mapData, landmarks);

  // --- Crear DOM del panel de búsqueda ---
  const overlay = document.createElement('div');
  overlay.id = 'search-panel-overlay';
  overlay.className = 'search-overlay hidden';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', 'Buscar calles y lugares en Navalcarnero');

  overlay.innerHTML = `
    <div class="search-card">
      <div class="search-input-row">
        <span class="search-icon" aria-hidden="true">🔍</span>
        <input
          type="text"
          id="search-place-input"
          class="search-input"
          placeholder="Buscar calle, plaza o monumento en Navalcarnero..."
          autocomplete="off"
          spellcheck="false"
        />
        <button type="button" id="search-close-btn" class="search-close-btn" title="Cerrar [Esc]">✕</button>
      </div>

      <div class="search-chips-section">
        <div class="search-section-label">LUGARES POPULARES</div>
        <div class="search-chips" id="search-chips"></div>
      </div>

      <div class="search-results" id="search-results"></div>

      <div class="search-footer">
        <span>${entries.length} calles y lugares indexados</span>
        <span>Atajo: <kbd>/</kbd> o <kbd>B</kbd> · <kbd>Esc</kbd> cerrar</span>
      </div>
    </div>
  `;

  document.getElementById('app').appendChild(overlay);

  const inputEl = overlay.querySelector('#search-place-input');
  const closeBtn = overlay.querySelector('#search-close-btn');
  const chipsContainer = overlay.querySelector('#search-chips');
  const resultsContainer = overlay.querySelector('#search-results');

  let isOpen = false;

  // Renderizar chips de acceso rápido
  const shortChipLabel = (name) => {
    if (name.includes('Asunción')) return 'Iglesia de la Asunción';
    if (name.includes('Ayuntamiento')) return 'Ayuntamiento';
    if (name.includes('Toros')) return 'Plaza de Toros';
    return name;
  };

  for (const lm of popular) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'search-chip';
    chip.textContent = `★ ${shortChipLabel(lm.name)}`;
    chip.addEventListener('click', () => {
      inputEl.value = shortChipLabel(lm.name);
      renderResults(inputEl.value);
      inputEl.focus();
    });
    chipsContainer.appendChild(chip);
  }

  function renderResults(queryText) {
    const q = normalizeText(queryText);
    const player = getPlayerState();
    let matches = [];

    if (!q) {
      // Sin texto: mostrar monumentos y plazas principales
      matches = entries
        .filter((e) => e.priority >= 2)
        .sort((a, b) => b.priority - a.priority)
        .slice(0, 12);
    } else {
      const scored = [];
      for (const item of entries) {
        const idx = item.nameNorm.indexOf(q);
        let score = -1;
        if (idx === 0) score = 100 + item.priority * 10;
        else if (idx > 0) score = 60 + item.priority * 10 - idx * 0.1;
        else if (item.searchKey.includes(q)) score = 30 + item.priority * 5;
        if (score > 0) scored.push({ item, score });
      }
      scored.sort((a, b) => b.score - a.score);
      matches = scored.slice(0, 18).map((s) => s.item);
    }

    resultsContainer.innerHTML = '';

    if (matches.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'search-empty';
      empty.textContent = `No se encontraron lugares para "${queryText}"`;
      resultsContainer.appendChild(empty);
      return;
    }

    for (const item of matches) {
      const dist = Math.round(Math.hypot(item.x - player.x, item.z - player.z));
      const row = document.createElement('div');
      row.className = 'search-result-row';

      const info = document.createElement('div');
      info.className = 'search-result-info';
      info.innerHTML = `
        <div class="search-result-title">
          <span class="search-cat-badge cat-${normalizeText(item.category)}">${item.category}</span>
          <span class="search-result-name"></span>
        </div>
        <div class="search-result-sub"></div>
      `;
      info.querySelector('.search-result-name').textContent = item.name;
      info.querySelector('.search-result-sub').textContent = `${item.subtitle} · a ${dist} m`;

      const actions = document.createElement('div');
      actions.className = 'search-result-actions';

      const gpsBtn = document.createElement('button');
      gpsBtn.type = 'button';
      gpsBtn.className = 'search-action-btn search-btn-gps';
      gpsBtn.textContent = '📍 Ruta GPS';
      gpsBtn.addEventListener('click', () => {
        onSetWaypoint?.({ x: item.x, z: item.z, name: item.name });
        close();
      });

      const goBtn = document.createElement('button');
      goBtn.type = 'button';
      goBtn.className = 'search-action-btn search-btn-go';
      goBtn.textContent = '⚡ Ir ahora';
      goBtn.addEventListener('click', () => {
        onTeleport?.(item.x, item.z, item.name);
        close();
      });

      actions.append(gpsBtn, goBtn);
      row.append(info, actions);
      resultsContainer.appendChild(row);
    }
  }

  function open() {
    if (isOpen) return;
    isOpen = true;
    overlay.classList.remove('hidden');
    renderResults(inputEl.value);
    onOpenChange?.(true);
    // Enfocar tras el evento de teclado actual para no insertar "/" o "b" en el input
    requestAnimationFrame(() => {
      inputEl.focus();
      inputEl.select();
    });
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    overlay.classList.add('hidden');
    inputEl.blur();
    onOpenChange?.(false);
  }

  function toggle() {
    if (isOpen) close();
    else open();
  }

  inputEl.addEventListener('input', () => {
    renderResults(inputEl.value);
  });

  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Enter') {
      // Enter marca ruta GPS al primer resultado
      const firstGps = resultsContainer.querySelector('.search-btn-gps');
      if (firstGps) {
        e.preventDefault();
        firstGps.click();
      }
    }
  });

  closeBtn.addEventListener('click', close);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });

  return {
    open,
    close,
    toggle,
    isOpen: () => isOpen,
  };
}
