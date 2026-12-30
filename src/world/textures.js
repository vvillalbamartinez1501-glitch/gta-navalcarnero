import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finalizeTexture(canvas, repeatX = 1, repeatY = 1, isSRGB = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  if (isSRGB) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Paletas tradicionales de fachadas de Navalcarnero / Castilla.
 */
export const FACADE_PALETTES = [
  { name: 'ocre', base: '#d9a45b', accent: '#c48942', shutter: '#5c3a21', brick: false },
  { name: 'blanco', base: '#ece5d8', accent: '#d8cebe', shutter: '#3c5243', brick: false },
  { name: 'ladrillo', base: '#b56045', accent: '#964731', shutter: '#4a3225', brick: true },
  { name: 'terracota', base: '#cf8e67', accent: '#b87650', shutter: '#47362b', brick: false },
  { name: 'arena', base: '#dfd0b4', accent: '#c8b697', shutter: '#52463a', brick: false },
];

/**
 * Genera textura PBR difusa y mapa emisivo nocturno para una fachada castellana.
 */
export function createFacadeMaterial(palette, seed = 1) {
  const w = 256;
  const h = 256;
  const diffCanvas = makeCanvas(w, h);
  const dCtx = diffCanvas.getContext('2d');

  const emitCanvas = makeCanvas(w, h);
  const eCtx = emitCanvas.getContext('2d');

  // Fondo de fachada
  dCtx.fillStyle = palette.base;
  dCtx.fillRect(0, 0, w, h);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  // Textura de ladrillo visto o revoco castellano
  if (palette.brick) {
    const brickH = 8;
    const brickW = 20;
    for (let y = 0; y < h; y += brickH) {
      const rowOffset = (Math.floor(y / brickH) % 2) * (brickW / 2);
      for (let x = -brickW; x < w + brickW; x += brickW) {
        const shade = ((Math.sin(x * 13.7 + y * 7.3 + seed) + 1) * 0.5) * 26 - 13;
        dCtx.fillStyle = shadeColor(palette.base, shade);
        dCtx.fillRect(x + rowOffset + 1, y + 1, brickW - 2, brickH - 2);
      }
    }
    // Mortero suave
    dCtx.strokeStyle = 'rgba(220, 205, 185, 0.28)';
    dCtx.lineWidth = 1;
    for (let y = 0; y < h; y += brickH) {
      dCtx.beginPath();
      dCtx.moveTo(0, y);
      dCtx.lineTo(w, y);
      dCtx.stroke();
    }
  } else {
    // Grano sutil de estuco/revoco
    for (let i = 0; i < 1400; i++) {
      const rx = (Math.sin(i * 12.9898 + seed) * 43758.5453) % 1;
      const ry = (Math.sin(i * 78.233 + seed) * 19341.1234) % 1;
      const x = Math.abs(rx) * w;
      const y = Math.abs(ry) * h;
      dCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(60,40,20,0.05)';
      dCtx.fillRect(x, y, 3, 3);
    }
  }

  // Bandas horizontales de forjado entre plantas (3 plantas por tile)
  const floors = 3;
  const cols = 4;
  const floorH = h / floors;
  const colW = w / cols;

  for (let f = 0; f < floors; f++) {
    const fy = f * floorH;
    dCtx.fillStyle = palette.accent;
    dCtx.fillRect(0, fy, w, 4);

    for (let c = 0; c < cols; c++) {
      const wx = c * colW + colW * 0.22;
      const wy = fy + floorH * 0.2;
      const ww = colW * 0.56;
      const wh = floorH * 0.58;

      // Marco de ventana
      dCtx.fillStyle = '#f3eee4';
      dCtx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);

      // Cristal oscuro de día con reflejo sutil
      const grad = dCtx.createLinearGradient(wx, wy, wx, wy + wh);
      grad.addColorStop(0, '#2a3848');
      grad.addColorStop(1, '#1a2430');
      dCtx.fillStyle = grad;
      dCtx.fillRect(wx, wy, ww, wh);

      // Barandilla / balcón castellano fino
      dCtx.fillStyle = '#2b2927';
      dCtx.fillRect(wx - 4, wy + wh - 2, ww + 8, 3);
      for (let b = 0; b <= 4; b++) {
        const bx = wx - 2 + (b * (ww + 4)) / 4;
        dCtx.fillRect(bx, wy + wh * 0.62, 1.5, wh * 0.38);
      }

      // Contraventanas laterales sutiles
      dCtx.fillStyle = palette.shutter;
      dCtx.fillRect(wx - 5, wy, 4, wh);
      dCtx.fillRect(wx + ww + 1, wy, 4, wh);

      // Cruceta de ventana
      dCtx.fillStyle = 'rgba(240, 235, 225, 0.45)';
      dCtx.fillRect(wx + ww * 0.5 - 1, wy, 2, wh);
      dCtx.fillRect(wx, wy + wh * 0.45, ww, 2);

      // Ventanas encendidas de noche (determinista ~45% encendidas)
      const litHash = Math.abs(Math.sin((f * 17 + c * 31 + seed * 13) * 43.123)) % 1;
      if (litHash > 0.52) {
        const warm = litHash > 0.78 ? '#ffd37d' : '#ffba52';
        eCtx.fillStyle = warm;
        eCtx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
      }
    }
  }

  // Escala UV: ExtrudeGeometry usa metros directamente en los laterales.
  // 1 repetición = 10m de ancho x 9.6m de alto (~3 plantas).
  const map = finalizeTexture(diffCanvas, 0.1, 0.104, true);
  const emissiveMap = finalizeTexture(emitCanvas, 0.1, 0.104, true);

  return new THREE.MeshStandardMaterial({
    map,
    emissive: new THREE.Color('#ffbe66'),
    emissiveMap,
    emissiveIntensity: 0.0,
    roughness: palette.brick ? 0.9 : 0.82,
    metalness: 0.04,
  });
}

/**
 * Textura de teja rojiza castellana para los tejados.
 */
export function createRoofMaterial() {
  const w = 256;
  const h = 256;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#a64d32';
  ctx.fillRect(0, 0, w, h);

  const rowH = 16;
  const tileW = 16;
  for (let y = 0; y < h; y += rowH) {
    for (let x = 0; x < w; x += tileW) {
      const variation = ((Math.sin(x * 0.7 + y * 1.3) + 1) * 0.5) * 28 - 14;
      ctx.fillStyle = shadeColor('#a84d31', variation);
      ctx.fillRect(x + 1, y + 1, tileW - 2, rowH - 3);

      // Sombra inferior de cada teja
      ctx.fillStyle = 'rgba(40, 12, 5, 0.35)';
      ctx.fillRect(x, y + rowH - 3, tileW, 3);
      // Brillo superior de la teja curva
      ctx.fillStyle = 'rgba(255, 200, 160, 0.14)';
      ctx.fillRect(x + 2, y + 1, tileW - 4, 2);
    }
  }

  const map = finalizeTexture(c, 0.16, 0.16, true);
  return new THREE.MeshStandardMaterial({
    map,
    roughness: 0.88,
    metalness: 0.02,
  });
}

/**
 * Textura para naves industriales, garajes y equipamientos comerciales.
 */
export function createIndustrialFacadeMaterial() {
  const w = 256;
  const h = 256;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#c8ccd2';
  ctx.fillRect(0, 0, w, h);

  // Paneles verticales metálicos / hormigón prefabricado
  for (let x = 0; x < w; x += 16) {
    ctx.fillStyle = x % 32 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(40,50,65,0.08)';
    ctx.fillRect(x, 0, 14, h);
    ctx.fillStyle = 'rgba(60,70,85,0.16)';
    ctx.fillRect(x + 14, 0, 2, h);
  }

  // Zócalo inferior oscuro
  ctx.fillStyle = '#5c6470';
  ctx.fillRect(0, h - 42, w, 42);

  // Franja de lucernarios / ventanas corridas altas
  ctx.fillStyle = '#2d3b4d';
  ctx.fillRect(0, 28, w, 26);
  ctx.fillStyle = 'rgba(180,210,235,0.22)';
  for (let x = 8; x < w; x += 32) {
    ctx.fillRect(x, 32, 22, 18);
  }

  const map = finalizeTexture(c, 0.08, 0.12, true);
  return new THREE.MeshStandardMaterial({
    map,
    roughness: 0.78,
    metalness: 0.18,
  });
}

/**
 * Textura de cubierta plana (grava/chapa) para naves y bloques modernos.
 */
export function createFlatRoofMaterial() {
  const w = 128;
  const h = 128;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#8d9299';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 900; i++) {
    const x = Math.abs((Math.sin(i * 17.3) * 43758.5) % 1) * w;
    const y = Math.abs((Math.sin(i * 53.7) * 19341.2) % 1) * h;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(30,35,45,0.09)';
    ctx.fillRect(x, y, 3, 3);
  }

  const map = finalizeTexture(c, 0.12, 0.12, true);
  return new THREE.MeshStandardMaterial({
    map,
    roughness: 0.9,
    metalness: 0.12,
  });
}

/**
 * Textura sutil de suelo/terreno castellano.
 */
export function createGroundMaterial() {
  const w = 256;
  const h = 256;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#c5ba9f';
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 2500; i++) {
    const x = Math.abs((Math.sin(i * 19.13) * 43758.5453) % 1) * w;
    const y = Math.abs((Math.sin(i * 91.71) * 19341.321) % 1) * h;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,250,235,0.08)' : 'rgba(110,95,70,0.07)';
    ctx.fillRect(x, y, 4, 4);
  }

  const map = finalizeTexture(c, 180, 180, true);
  return new THREE.MeshStandardMaterial({
    map,
    roughness: 0.96,
    metalness: 0.0,
  });
}

/**
 * Textura de asfalto para carreteras.
 */
export function createRoadMaterial(isMain = false) {
  const w = 128;
  const h = 128;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');

  ctx.fillStyle = isMain ? '#343840' : '#40454f';
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 1200; i++) {
    const x = Math.abs((Math.sin(i * 12.7) * 43758.5) % 1) * w;
    const y = Math.abs((Math.sin(i * 63.1) * 23421.3) % 1) * h;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Bordes claros sutiles
  ctx.fillStyle = 'rgba(220, 215, 200, 0.25)';
  ctx.fillRect(0, 0, 4, h);
  ctx.fillRect(w - 4, 0, 4, h);

  // Línea discontinua central en carreteras principales
  if (isMain) {
    ctx.fillStyle = 'rgba(245, 238, 210, 0.72)';
    ctx.fillRect(w / 2 - 2, 12, 4, 42);
    ctx.fillRect(w / 2 - 2, 76, 4, 42);
  }

  const map = finalizeTexture(c, 1, 1, true);
  return new THREE.MeshStandardMaterial({
    map,
    roughness: 0.9,
    metalness: 0.05,
  });
}

/**
 * Textura de adoquín cálido para la Plaza de Segovia y calles peatonales.
 */
export function createPlazaMaterial() {
  const w = 256;
  const h = 256;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#c9b79c';
  ctx.fillRect(0, 0, w, h);

  const step = 16;
  for (let y = 0; y < h; y += step) {
    const off = ((y / step) % 2) * (step / 2);
    for (let x = -step; x < w + step; x += step) {
      const v = ((Math.sin(x * 1.1 + y * 2.3) + 1) * 0.5) * 20 - 10;
      ctx.fillStyle = shadeColor('#cab79b', v);
      ctx.fillRect(x + off + 1, y + 1, step - 2, step - 2);
    }
  }

  const map = finalizeTexture(c, 0.14, 0.14, true);
  return new THREE.MeshStandardMaterial({
    map,
    roughness: 0.92,
    metalness: 0.02,
  });
}

/**
 * Textura de césped para parques y zonas verdes.
 */
export function createParkMaterial() {
  const w = 256;
  const h = 256;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#5c8c4a';
  ctx.fillRect(0, 0, w, h);

  for (let i = 0; i < 2000; i++) {
    const x = Math.abs((Math.sin(i * 31.3) * 43758.5) % 1) * w;
    const y = Math.abs((Math.sin(i * 71.7) * 18341.2) % 1) * h;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(130, 185, 85, 0.18)' : 'rgba(55, 90, 38, 0.16)';
    ctx.fillRect(x, y, 4, 4);
  }

  const map = finalizeTexture(c, 0.08, 0.08, true);
  return new THREE.MeshStandardMaterial({
    map,
    roughness: 0.95,
    metalness: 0.0,
  });
}

function shadeColor(hex, percent) {
  const num = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, (num >> 16) + percent));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 0x00ff) + percent));
  const b = Math.min(255, Math.max(0, (num & 0x0000ff) + percent));
  return `rgb(${r | 0}, ${g | 0}, ${b | 0})`;
}
