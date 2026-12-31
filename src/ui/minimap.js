/**
 * Minimapa circular estilo GTA dibujado en <canvas>.
 * Pre-renderiza la cartografía real de Navalcarnero en un canvas fuera de pantalla
 * para mantener 60 FPS constantes mientras rota dinámicamente con el rumbo del jugador.
 * Soporta marcador del coche aparcado (en modo a pie) y línea guía hacia el destino (Waypoint).
 */
export function createMinimap(canvas, northEl, mapData, landmarks = []) {
  const ctx = canvas.getContext('2d');
  const size = canvas.width;
  const half = size / 2;

  // Mapa pre-renderizado adaptado al radio del mapa
  const worldHalf = Math.max(1300, (Number(mapData?.meta?.radius) || 1200) + 100);
  const offSize = 1600;
  const scale = offSize / (worldHalf * 2); // px por metro

  const offCanvas = document.createElement('canvas');
  offCanvas.width = offSize;
  offCanvas.height = offSize;
  const octx = offCanvas.getContext('2d');

  const toOffX = (x) => (x + worldHalf) * scale;
  const toOffY = (z) => (z + worldHalf) * scale;

  // Fondo oscuro estilizado
  octx.fillStyle = '#181c24';
  octx.fillRect(0, 0, offSize, offSize);

  // 1. Parques y plazas
  for (const area of mapData.areas || []) {
    if (!area.polygon || area.polygon.length < 3) continue;
    octx.beginPath();
    octx.moveTo(toOffX(area.polygon[0].x), toOffY(area.polygon[0].z));
    for (let i = 1; i < area.polygon.length; i++) {
      octx.lineTo(toOffX(area.polygon[i].x), toOffY(area.polygon[i].z));
    }
    octx.closePath();
    octx.fillStyle = area.kind === 'square' ? '#52493b' : '#26422c';
    octx.fill();
  }

  // 2. Calles y carreteras
  octx.lineCap = 'round';
  octx.lineJoin = 'round';
  for (const road of mapData.roads || []) {
    if (!road.points || road.points.length < 2) continue;
    const hw = road.highway;
    const isMain = hw === 'primary' || hw === 'secondary' || hw === 'tertiary' || hw === 'trunk' || hw === 'motorway';
    octx.beginPath();
    octx.moveTo(toOffX(road.points[0].x), toOffY(road.points[0].z));
    for (let i = 1; i < road.points.length; i++) {
      octx.lineTo(toOffX(road.points[i].x), toOffY(road.points[i].z));
    }
    octx.strokeStyle = isMain ? '#687387' : '#3d4554';
    octx.lineWidth = Math.max(1.2, road.width * scale);
    octx.stroke();
  }

  // 3. Edificios diferenciados por categoría/uso (con soporte de patios/huecos mediante evenodd)
  const CATEGORY_MAP_COLORS = {
    residential: '#343c4a',
    public: '#2d5d7b',
    commercial: '#7a5429',
    industrial: '#434f5e',
    religious: '#7d4430',
  };

  octx.strokeStyle = '#1a1f29';
  octx.lineWidth = 0.6;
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

  // Marcadores destacados de los monumentos emblemáticos de Navalcarnero
  const landmarkColors = {
    'plaza-segovia': '#f59e0b',
    'iglesia-asuncion': '#38bdf8',
    ayuntamiento: '#a78bfa',
    'plaza-toros': '#ef4444',
  };

  for (const lm of landmarks) {
    const col = landmarkColors[lm.id] || '#f59e0b';
    const lx = toOffX(lm.x);
    const ly = toOffY(lm.z);

    // Halo exterior
    octx.beginPath();
    octx.arc(lx, ly, 7.2, 0, Math.PI * 2);
    octx.fillStyle = `${col}44`;
    octx.fill();

    // Punto central destacado con borde blanco
    octx.beginPath();
    octx.arc(lx, ly, 3.6, 0, Math.PI * 2);
    octx.fillStyle = col;
    octx.fill();
    octx.lineWidth = 1.1;
    octx.strokeStyle = '#ffffff';
    octx.stroke();
  }

  // Zoom del minimapa: cuántos píxeles del minimapa por metro del mundo
  const zoomFactor = 1.65;

  // Etiquetas clave (monumentos + edificios públicos/comerciales/religiosos importantes) para orientación
  const keyLabels = [];
  const seenLabelNames = new Set();
  for (const lm of landmarks) {
    if (!lm.name) continue;
    seenLabelNames.add(lm.name.toLowerCase());
    keyLabels.push({ name: lm.name, x: lm.x, z: lm.z, color: '#fbbf24', priority: 3 });
  }
  for (const b of mapData.buildings || []) {
    if (!b.name || !b.polygon || b.polygon.length < 3) continue;
    if (b.category !== 'public' && b.category !== 'religious' && b.category !== 'commercial') continue;
    const key = b.name.toLowerCase();
    if (seenLabelNames.has(key)) continue;
    seenLabelNames.add(key);
    let sx = 0, sz = 0;
    for (const p of b.polygon) {
      sx += p.x;
      sz += p.z;
    }
    keyLabels.push({
      name: b.name.length > 22 ? b.name.slice(0, 21) + '…' : b.name,
      x: sx / b.polygon.length,
      z: sz / b.polygon.length,
      color: b.category === 'public' ? '#7dd3fc' : b.category === 'religious' ? '#fdba74' : '#fcd34d',
      priority: b.category === 'public' || b.category === 'religious' ? 2 : 1,
    });
  }

  function update(state, extras = {}) {
    const {
      waypoint = null,
      carState = null,
      scooterState = null,
      isOnFoot = false,
      mode = isOnFoot ? 'foot' : 'car',
    } = extras;

    ctx.clearRect(0, 0, size, size);

    ctx.save();
    // Recorte circular
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.clip();

    // Fondo
    ctx.fillStyle = '#141820';
    ctx.fillRect(0, 0, size, size);

    // Rotar el mapa según el rumbo del jugador (heading=0 mira al Norte/-Z)
    ctx.translate(half, half);
    ctx.rotate(state.heading);
    ctx.scale(zoomFactor, zoomFactor);

    const px = toOffX(state.x);
    const py = toOffY(state.z);
    ctx.drawImage(offCanvas, -px, -py);

    // Línea guía hacia el destino (Waypoint) dentro del minimapa
    if (waypoint) {
      const wx = toOffX(waypoint.x) - px;
      const wy = toOffY(waypoint.z) - py;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(wx, wy);
      ctx.strokeStyle = 'rgba(232, 121, 249, 0.35)';
      ctx.lineWidth = 4.2 / zoomFactor;
      ctx.stroke();

      ctx.beginPath();
      ctx.setLineDash([6 / zoomFactor, 4 / zoomFactor]);
      ctx.moveTo(0, 0);
      ctx.lineTo(wx, wy);
      ctx.strokeStyle = '#e879f9';
      ctx.lineWidth = 2.0 / zoomFactor;
      ctx.stroke();
      ctx.setLineDash([]);

      // Punto de destino si cae dentro del minimapa
      ctx.beginPath();
      ctx.arc(wx, wy, 5.2 / zoomFactor, 0, Math.PI * 2);
      ctx.fillStyle = '#e879f9';
      ctx.fill();
      ctx.lineWidth = 1.6 / zoomFactor;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.restore();
    }

    // Icono del coche aparcado cuando el jugador no está en el coche
    if (mode !== 'car' && carState) {
      const cx = toOffX(carState.x) - px;
      const cy = toOffY(carState.z) - py;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-carState.heading);
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2 / zoomFactor;
      const cw = 6 / zoomFactor;
      const ch = 10 / zoomFactor;
      ctx.fillRect(-cw / 2, -ch / 2, cw, ch);
      ctx.strokeRect(-cw / 2, -ch / 2, cw, ch);
      ctx.restore();
    }

    // Icono del patinete aparcado cuando el jugador no va montado en él
    if (mode !== 'scooter' && scooterState) {
      const sx = toOffX(scooterState.x) - px;
      const sy = toOffY(scooterState.z) - py;
      ctx.save();
      ctx.beginPath();
      ctx.arc(sx, sy, 4.2 / zoomFactor, 0, Math.PI * 2);
      ctx.fillStyle = '#10b981';
      ctx.fill();
      ctx.lineWidth = 1.3 / zoomFactor;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();

    // Etiquetas horizontales limpias para monumentos/edificios clave visibles dentro del minimapa
    const cosH = Math.cos(state.heading);
    const sinH = Math.sin(state.heading);
    const visibleLabels = [];
    for (const lbl of keyLabels) {
      const dx = (lbl.x - state.x) * scale * zoomFactor;
      const dz = (lbl.z - state.z) * scale * zoomFactor;
      const rx = dx * cosH - dz * sinH;
      const ry = dx * sinH + dz * cosH;
      const distPx = Math.hypot(rx, ry);
      if (distPx > 18 && distPx < half - 22) {
        visibleLabels.push({ ...lbl, sx: half + rx, sy: half + ry, distPx });
      }
    }
    visibleLabels.sort((a, b) => b.priority - a.priority || a.distPx - b.distPx);

    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half - 4, 0, Math.PI * 2);
    ctx.clip();
    ctx.font = '600 9px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const drawnBoxes = [];
    for (const lbl of visibleLabels) {
      if (drawnBoxes.length >= 3) break;
      const tw = ctx.measureText(lbl.name).width + 8;
      const th = 13;
      const bx = lbl.sx - tw / 2;
      const by = lbl.sy - 14;
      const overlaps = drawnBoxes.some(
        (box) => !(bx + tw < box.x || bx > box.x + box.w || by + th < box.y || by > box.y + box.h)
      );
      if (overlaps) continue;
      drawnBoxes.push({ x: bx, y: by, w: tw, h: th });

      ctx.fillStyle = 'rgba(12, 16, 24, 0.78)';
      ctx.beginPath();
      ctx.roundRect(bx, by, tw, th, 3);
      ctx.fill();
      ctx.fillStyle = lbl.color;
      ctx.fillText(lbl.name, lbl.sx, by + th / 2 + 0.5);
    }
    ctx.restore();

    // Indicador en el borde del minimapa si el destino queda fuera del radio visible
    if (waypoint) {
      const dx = (waypoint.x - state.x) * scale * zoomFactor;
      const dz = (waypoint.z - state.z) * scale * zoomFactor;
      const cosH = Math.cos(state.heading);
      const sinH = Math.sin(state.heading);
      const rx = dx * cosH - dz * sinH;
      const ry = dx * sinH + dz * cosH;
      const distPx = Math.hypot(rx, ry);
      const rimR = half - 10;
      if (distPx > rimR) {
        const bx = half + (rx / distPx) * rimR;
        const by = half + (ry / distPx) * rimR;
        ctx.save();
        ctx.beginPath();
        ctx.arc(bx, by, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = '#e879f9';
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
        ctx.restore();
      }
    }

    // Flecha del jugador fija en el centro apuntando arriba
    ctx.save();
    ctx.translate(half, half);
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fillStyle = '#f59e0b';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.restore();

    // Posicionar la etiqueta "N" alrededor del borde circular
    if (northEl) {
      const r = 46; // % del radio del contenedor
      const nx = 50 + Math.sin(state.heading) * r;
      const ny = 50 - Math.cos(state.heading) * r;
      northEl.style.left = `${nx}%`;
      northEl.style.top = `${ny}%`;
    }
  }

  return { update };
}
