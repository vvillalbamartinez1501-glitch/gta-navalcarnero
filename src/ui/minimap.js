/**
 * Minimapa circular estilo GTA dibujado en <canvas>.
 * Pre-renderiza la cartografía real de Navalcarnero en un canvas fuera de pantalla
 * para mantener 60 FPS constantes mientras rota dinámicamente con el rumbo del jugador.
 */
export function createMinimap(canvas, northEl, mapData, landmarks = []) {
  const ctx = canvas.getContext('2d');
  const size = canvas.width;
  const half = size / 2;

  // Mapa pre-renderizado de 1400x1400 px cubriendo ±1300m
  const worldHalf = 1300;
  const offSize = 1400;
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

  // 3. Edificios
  octx.fillStyle = '#2c3340';
  octx.strokeStyle = '#1f242e';
  octx.lineWidth = 0.6;
  for (const b of mapData.buildings || []) {
    if (!b.polygon || b.polygon.length < 3) continue;
    octx.beginPath();
    octx.moveTo(toOffX(b.polygon[0].x), toOffY(b.polygon[0].z));
    for (let i = 1; i < b.polygon.length; i++) {
      octx.lineTo(toOffX(b.polygon[i].x), toOffY(b.polygon[i].z));
    }
    octx.closePath();
    octx.fill();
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

  function update(state) {
    ctx.clearRect(0, 0, size, size);

    ctx.save();
    // Recorte circular
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.clip();

    // Fondo
    ctx.fillStyle = '#141820';
    ctx.fillRect(0, 0, size, size);

    // Rotar el mapa según el rumbo del coche (heading=0 mira al Norte/-Z)
    ctx.translate(half, half);
    ctx.rotate(state.heading);
    ctx.scale(zoomFactor, zoomFactor);

    const px = toOffX(state.x);
    const py = toOffY(state.z);
    ctx.drawImage(offCanvas, -px, -py);

    ctx.restore();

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
