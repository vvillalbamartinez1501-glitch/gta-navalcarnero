import * as THREE from 'three';

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function finalizeTexture(canvas, { repeatX = 1, repeatY = 1, isSRGB = true, wrap = true } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  if (wrap) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  if (isSRGB) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function pseudoRandom(seed) {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Baldosas de interior (colegio, supermercado, ambulatorio, comisaría).
 */
export function createTileFloorTexture({
  baseColor = '#d8d4c8',
  altColor = '#cfc9ba',
  groutColor = '#9b968a',
  grid = 4,
  speckle = true,
  checker = false,
  repeatX = 4,
  repeatY = 4,
} = {}) {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = groutColor;
  ctx.fillRect(0, 0, size, size);

  const cell = size / grid;
  const gap = 2;

  for (let row = 0; row < grid; row++) {
    for (let col = 0; col < grid; col++) {
      const useAlt = checker ? (row + col) % 2 === 1 : ((row * 3 + col) % 2 === 1);
      ctx.fillStyle = useAlt ? altColor : baseColor;
      ctx.fillRect(col * cell + gap * 0.5, row * cell + gap * 0.5, cell - gap, cell - gap);
    }
  }

  if (speckle) {
    for (let i = 0; i < 650; i++) {
      const x = pseudoRandom(i * 1.17) * size;
      const y = pseudoRandom(i * 2.31) * size;
      const r = 1 + pseudoRandom(i * 3.73) * 1.8;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(65,60,52,0.12)';
      ctx.fillRect(x, y, r, r);
    }
  }

  return finalizeTexture(canvas, { repeatX, repeatY });
}

/**
 * Parquet de madera cálida (biblioteca, despachos).
 */
export function createWoodParquetTexture({
  baseColor = '#8f6239',
  plankAlt = '#7d5330',
  grainColor = '#5b391e',
  repeatX = 4,
  repeatY = 4,
} = {}) {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, size, size);

  const rows = 8;
  const rowH = size / rows;
  const cols = 2;
  const colW = size / cols;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (colW * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      const y = r * rowH;
      ctx.fillStyle = (r + c) % 2 === 0 ? baseColor : plankAlt;
      ctx.fillRect(x + 1, y + 1, colW - 2, rowH - 2);

      // Vetas de madera
      ctx.strokeStyle = grainColor;
      ctx.globalAlpha = 0.22;
      ctx.lineWidth = 1;
      for (let g = 0; g < 4; g++) {
        const gy = y + 4 + g * (rowH / 4.5);
        ctx.beginPath();
        ctx.moveTo(x + 2, gy);
        ctx.bezierCurveTo(x + colW * 0.35, gy + 2, x + colW * 0.65, gy - 2, x + colW - 2, gy);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }

  return finalizeTexture(canvas, { repeatX, repeatY });
}

/**
 * Suelo de mármol / terrazo institucional con vetas suaves.
 */
export function createMarbleFloorTexture({
  baseColor = '#e6e3dc',
  veinColor = '#b4afa4',
  groutColor = '#c4bfb4',
  repeatX = 4,
  repeatY = 4,
} = {}) {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, size, size);

  // Vetas orgánicas
  ctx.strokeStyle = veinColor;
  for (let i = 0; i < 18; i++) {
    ctx.globalAlpha = 0.14 + pseudoRandom(i * 4.2) * 0.18;
    ctx.lineWidth = 1 + pseudoRandom(i * 2.1) * 2;
    ctx.beginPath();
    let x = pseudoRandom(i * 7.1) * size;
    let y = pseudoRandom(i * 5.3) * size;
    ctx.moveTo(x, y);
    for (let s = 0; s < 5; s++) {
      x += (pseudoRandom(i * 11 + s) - 0.35) * 65;
      y += (pseudoRandom(i * 13 + s) - 0.35) * 55;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Juntas de losa grande
  ctx.strokeStyle = groutColor;
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, size / 2, size / 2);
  ctx.strokeRect(size / 2, 0, size / 2, size / 2);
  ctx.strokeRect(0, size / 2, size / 2, size / 2);
  ctx.strokeRect(size / 2, size / 2, size / 2, size / 2);

  return finalizeTexture(canvas, { repeatX, repeatY });
}

/**
 * Pared pintada con zócalo inferior, cenefa y rodapié.
 */
export function createPaintedWallTexture({
  topColor = '#f1ede4',
  bottomColor = '#d6cfc2',
  stripeColor = '#b4a999',
  baseboardColor = '#5a5248',
  wainscotRatio = 0.34,
  repeatX = 3,
  repeatY = 1,
} = {}) {
  const w = 256;
  const h = 256;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const splitY = Math.floor(h * (1 - wainscotRatio));

  ctx.fillStyle = topColor;
  ctx.fillRect(0, 0, w, splitY);

  ctx.fillStyle = bottomColor;
  ctx.fillRect(0, splitY, w, h - splitY);

  // Cenefa divisoria
  ctx.fillStyle = stripeColor;
  ctx.fillRect(0, splitY - 4, w, 8);

  // Rodapié
  ctx.fillStyle = baseboardColor;
  ctx.fillRect(0, h - 14, w, 14);

  // Grano sutil de pintura mate
  for (let i = 0; i < 700; i++) {
    const x = pseudoRandom(i * 3.1) * w;
    const y = pseudoRandom(i * 5.7) * h;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(30,25,20,0.04)';
    ctx.fillRect(x, y, 2, 2);
  }

  return finalizeTexture(canvas, { repeatX, repeatY });
}

/**
 * Pizarra escolar con texto en tiza editable dinámicamente.
 */
export function createChalkboardTexture({
  title = 'MATEMÁTICAS - 4º ESO',
  lines = ['f(x) = x² + 3x - 4', 'Δ = b² - 4ac = 25', 'Navalcarnero · Curso Escolar'],
} = {}) {
  const w = 512;
  const h = 256;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const texture = finalizeTexture(canvas, { wrap: false });

  function redraw(newTitle, newLines) {
    ctx.fillStyle = '#1b4332';
    ctx.fillRect(0, 0, w, h);

    // Manchas sutiles de borrador
    for (let i = 0; i < 24; i++) {
      ctx.fillStyle = 'rgba(230, 245, 235, 0.035)';
      const rx = pseudoRandom(i * 9.1) * w;
      const ry = pseudoRandom(i * 4.7) * h;
      ctx.fillRect(rx, ry, 40 + pseudoRandom(i) * 80, 14 + pseudoRandom(i + 1) * 20);
    }

    // Título en tiza
    ctx.fillStyle = '#f4f7f2';
    ctx.font = 'bold 28px "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(newTitle || '', 26, 48);

    // Subrayado
    ctx.strokeStyle = 'rgba(244, 247, 242, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(24, 58);
    ctx.lineTo(w - 28, 58);
    ctx.stroke();

    // Líneas
    ctx.font = '22px "Segoe UI", sans-serif';
    ctx.fillStyle = '#e8f1ea';
    (newLines || []).forEach((line, idx) => {
      ctx.fillText(line, 28, 98 + idx * 38);
    });

    // Pequeño dibujo geométrico decorativo a la derecha
    ctx.strokeStyle = 'rgba(255, 243, 176, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w - 110, h - 42);
    ctx.lineTo(w - 35, h - 42);
    ctx.lineTo(w - 110, h - 106);
    ctx.closePath();
    ctx.stroke();

    texture.needsUpdate = true;
  }

  redraw(title, lines);
  return { texture, canvas, redraw };
}

/**
 * Carteles, rótulos institucionales, pósteres y señalética.
 */
export function createSignTexture({
  title = 'NAVALCARNERO',
  subtitle = '',
  bgColor = '#1e3a5f',
  textColor = '#f8fafc',
  accentColor = '#f59e0b',
  borderColor = '#e2e8f0',
  width = 512,
  height = 192,
} = {}) {
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, width, height);

  // Banda de acento superior
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, width, Math.max(10, height * 0.1));

  // Marco interior
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, width - 16, height - 16);

  // Texto principal
  ctx.fillStyle = textColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const titleSize = subtitle ? Math.floor(height * 0.24) : Math.floor(height * 0.3);
  ctx.font = `bold ${titleSize}px "Segoe UI", sans-serif`;
  ctx.fillText(title, width / 2, subtitle ? height * 0.44 : height * 0.54, width - 40);

  if (subtitle) {
    ctx.font = `${Math.floor(height * 0.15)}px "Segoe UI", sans-serif`;
    ctx.globalAlpha = 0.9;
    ctx.fillText(subtitle, width / 2, height * 0.74, width - 44);
    ctx.globalAlpha = 1;
  }

  return finalizeTexture(canvas, { wrap: false });
}

/**
 * Textura densa de estantería con productos de supermercado o farmacia.
 */
export function createShelfProductsTexture({
  theme = 'grocery',
  seed = 1,
} = {}) {
  const w = 256;
  const h = 256;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const palettes = {
    grocery: ['#e63946', '#f4a261', '#2a9d8f', '#457b9d', '#e9c46a', '#f1faee', '#8ab17d'],
    drinks: ['#0284c7', '#16a34a', '#dc2626', '#f59e0b', '#38bdf8', '#facc15'],
    bakery: ['#d97706', '#b45309', '#f59e0b', '#fde68a', '#92400e'],
    pharmacy: ['#ffffff', '#e0f2fe', '#dcfce7', '#38bdf8', '#10b981', '#ef4444'],
  };
  const colors = palettes[theme] || palettes.grocery;

  ctx.fillStyle = '#262b33';
  ctx.fillRect(0, 0, w, h);

  const shelves = 4;
  const shelfH = h / shelves;

  for (let s = 0; s < shelves; s++) {
    const sy = s * shelfH;
    // Fondo de estante
    ctx.fillStyle = '#333a45';
    ctx.fillRect(0, sy + 4, w, shelfH - 10);

    // Productos empaquetados
    let x = 6;
    let itemIdx = 0;
    while (x < w - 12) {
      const pw = 14 + Math.floor(pseudoRandom(seed * 17 + s * 31 + itemIdx * 7) * 18);
      const ph = 24 + Math.floor(pseudoRandom(seed * 13 + s * 19 + itemIdx * 11) * (shelfH - 36));
      const color = colors[Math.floor(pseudoRandom(seed * 5 + s * 23 + itemIdx * 3) * colors.length)];

      ctx.fillStyle = color;
      ctx.fillRect(x, sy + shelfH - 8 - ph, pw, ph);

      // Etiqueta blanca en el envase
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillRect(x + 2, sy + shelfH - 8 - ph * 0.65, pw - 4, Math.max(4, ph * 0.25));

      x += pw + 4;
      itemIdx++;
    }

    // Balda metálica + tira de precios
    ctx.fillStyle = '#d1d5db';
    ctx.fillRect(0, sy + shelfH - 8, w, 8);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(10, sy + shelfH - 6, 26, 4);
    ctx.fillRect(92, sy + shelfH - 6, 26, 4);
    ctx.fillRect(178, sy + shelfH - 6, 26, 4);
  }

  return finalizeTexture(canvas, { wrap: false });
}

/**
 * Pantalla LED de turnos para el centro de salud (actualizable dinámicamente).
 */
export function createQueueScreenTexture({
  ticketCode = 'A-014',
  roomLabel = 'CONSULTA 1',
  statusText = 'PASE POR FAVOR',
} = {}) {
  const w = 512;
  const h = 256;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const texture = finalizeTexture(canvas, { wrap: false });

  function update(newTicket, newRoom, newStatus = 'PASE POR FAVOR') {
    ctx.fillStyle = '#091521';
    ctx.fillRect(0, 0, w, h);

    // Cabecera azul sanitaria
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(0, 0, w, 48);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 22px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CENTRO DE SALUD NAVALCARNERO · TURNOS', w / 2, 31);

    // Número grande LED
    ctx.fillStyle = '#22c55e';
    ctx.font = 'bold 92px monospace';
    ctx.fillText(newTicket, w / 2, 146);

    // Consulta destino
    ctx.fillStyle = '#facc15';
    ctx.font = 'bold 28px "Segoe UI", sans-serif';
    ctx.fillText(`${newRoom}  ·  ${newStatus}`, w / 2, 214);

    // Borde
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    texture.needsUpdate = true;
  }

  update(ticketCode, roomLabel, statusText);
  return { texture, canvas, update };
}

/**
 * Estantería repleta de libros con lomos de colores y alturas variadas.
 */
export function createBookshelfTexture({ seed = 1 } = {}) {
  const w = 256;
  const h = 256;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const bookColors = [
    '#7f1d1d', '#1e3a8a', '#14532d', '#78350f', '#4c1d95',
    '#9a3412', '#115e59', '#374151', '#b45309', '#991b1b',
  ];

  ctx.fillStyle = '#3b2414';
  ctx.fillRect(0, 0, w, h);

  const rows = 4;
  const rowH = h / rows;

  for (let r = 0; r < rows; r++) {
    const ry = r * rowH;
    ctx.fillStyle = '#26170c';
    ctx.fillRect(4, ry + 4, w - 8, rowH - 10);

    let x = 8;
    let idx = 0;
    while (x < w - 12) {
      const bw = 7 + Math.floor(pseudoRandom(seed * 11 + r * 29 + idx * 5) * 9);
      const bh = rowH - 18 - Math.floor(pseudoRandom(seed * 7 + r * 17 + idx * 13) * 14);
      const color = bookColors[Math.floor(pseudoRandom(seed * 3 + r * 19 + idx * 7) * bookColors.length)];

      ctx.fillStyle = color;
      ctx.fillRect(x, ry + rowH - 8 - bh, bw, bh);

      // Detalle dorado en el lomo
      ctx.fillStyle = 'rgba(253, 224, 71, 0.55)';
      ctx.fillRect(x + 1, ry + rowH - 8 - bh + 5, bw - 2, 2);
      ctx.fillRect(x + 1, ry + rowH - 16, bw - 2, 2);

      x += bw + 2;
      idx++;
    }

    // Balda de madera
    ctx.fillStyle = '#6b4226';
    ctx.fillRect(0, ry + rowH - 8, w, 8);
  }

  return finalizeTexture(canvas, { wrap: false });
}

/**
 * Tablón de anuncios de corcho con notas fijadas.
 */
export function createNoticeBoardTexture({
  title = 'AVISOS NAVALCARNERO',
  notes = ['Turno mañana', 'Pleno municipal', 'Rutas patrulla', 'Reunión 12:00'],
} = {}) {
  const w = 512;
  const h = 256;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  // Corcho
  ctx.fillStyle = '#b07d4f';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(80,45,15,0.18)' : 'rgba(235,195,145,0.18)';
    ctx.fillRect(pseudoRandom(i * 2.1) * w, pseudoRandom(i * 6.3) * h, 3, 3);
  }

  // Cabecera
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(20, 14, w - 40, 34);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 20px "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, w / 2, 37);

  // Notas de papel
  const noteColors = ['#fef08a', '#ffffff', '#bae6fd', '#fecaca', '#bbf7d0'];
  notes.slice(0, 6).forEach((text, idx) => {
    const col = idx % 3;
    const row = Math.floor(idx / 3);
    const nx = 28 + col * 158;
    const ny = 64 + row * 92;

    ctx.fillStyle = noteColors[idx % noteColors.length];
    ctx.fillRect(nx, ny, 138, 76);

    // Chincheta roja
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(nx + 69, ny + 8, 5, 0, Math.PI * 2);
    ctx.fill();

    // Texto de nota
    ctx.fillStyle = '#1e293b';
    ctx.font = 'bold 14px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text, nx + 69, ny + 44, 124);
  });

  return finalizeTexture(canvas, { wrap: false });
}

/**
 * Pantalla de ordenador (oficina, biblioteca, comisaría, aula informática).
 */
export function createMonitorScreenTexture({
  theme = 'office',
  header = 'SISTEMA NAVALCARNERO',
} = {}) {
  const w = 256;
  const h = 160;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');

  const themes = {
    office: { bg: '#0f172a', bar: '#2563eb', accent: '#38bdf8' },
    library: { bg: '#1e293b', bar: '#047857', accent: '#34d399' },
    police: { bg: '#09111f', bar: '#1d4ed8', accent: '#f59e0b' },
    school: { bg: '#172554', bar: '#7c3aed', accent: '#a78bfa' },
    medical: { bg: '#0c2432', bar: '#0284c7', accent: '#22c55e' },
  };
  const pal = themes[theme] || themes.office;

  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = pal.bar;
  ctx.fillRect(0, 0, w, 24);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'left';
  ctx.fillText(header, 8, 16);

  // Líneas simuladas de interfaz
  ctx.fillStyle = pal.accent;
  for (let i = 0; i < 6; i++) {
    ctx.globalAlpha = 0.75 - i * 0.08;
    ctx.fillRect(14, 36 + i * 18, 90 + ((i * 37) % 110), 8);
  }
  ctx.globalAlpha = 1;

  // Mini panel lateral
  ctx.strokeStyle = pal.accent;
  ctx.lineWidth = 2;
  ctx.strokeRect(178, 36, 64, 96);

  return finalizeTexture(canvas, { wrap: false });
}
