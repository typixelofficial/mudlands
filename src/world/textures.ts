import * as THREE from 'three';

/**
 * 100% procedural CanvasTexture generators (zero external file / 404 dependencies).
 * All albedo maps explicitly use SRGBColorSpace; bump/roughness maps stay linear.
 */

export function createTerrainDetailTexture(): {
  albedoNoise: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;

  cCtx.fillStyle = '#dadada';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Broad soil blotches for organic non-repetitive ground depth
  for (let i = 0; i < 480; i++) {
    const px = Math.abs((Math.sin(i * 19.31 + 2.1) * 43758.5453) % 1) * size;
    const py = Math.abs((Math.sin(i * 63.77 + 4.7) * 19341.231) % 1) * size;
    const r = 6 + (i % 14);
    const shade = 200 + ((i * 23) % 44);
    cCtx.fillStyle = `rgba(${shade},${shade},${shade},0.16)`;
    cCtx.beginPath();
    cCtx.arc(px, py, r, 0, Math.PI * 2);
    cCtx.fill();

    const bShade = 104 + ((i * 31) % 48);
    bCtx.fillStyle = `rgba(${bShade},${bShade},${bShade},0.22)`;
    bCtx.beginPath();
    bCtx.arc(px, py, r, 0, Math.PI * 2);
    bCtx.fill();
  }

  // Fine laterite grit, pebbles, and blade grain
  for (let i = 0; i < 11000; i++) {
    const px = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1) * size;
    const py = Math.abs((Math.sin(i * 78.233) * 19341.231) % 1) * size;
    const r = 1 + (i % 4) * 0.75;
    const shade = 185 + ((i * 37) % 68);
    cCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    cCtx.fillRect(px, py, r, r);

    const bShade = 72 + ((i * 53) % 142);
    bCtx.fillStyle = `rgb(${bShade},${bShade},${bShade})`;
    bCtx.fillRect(px, py, r + 0.6, r + 0.6);
  }

  const albedoNoise = new THREE.CanvasTexture(colorCanvas);
  albedoNoise.colorSpace = THREE.SRGBColorSpace;
  albedoNoise.wrapS = THREE.RepeatWrapping;
  albedoNoise.wrapT = THREE.RepeatWrapping;
  albedoNoise.repeat.set(48, 48);
  albedoNoise.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(48, 48);
  bumpMap.anisotropy = 8;

  return { albedoNoise, bumpMap };
}

export function createMudTerrainTireTexture(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bCtx = bumpCanvas.getContext('2d')!;

  // Dark vulcanized rubber carcass
  ctx.fillStyle = '#181a1d';
  ctx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#262626';
  bCtx.fillRect(0, 0, w, h);

  // Subtle rubber micro-grain
  for (let i = 0; i < 3200; i++) {
    const x = Math.abs((Math.sin(i * 17.1) * 43758.5) % 1) * w;
    const y = Math.abs((Math.sin(i * 49.3) * 19341.2) % 1) * h;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Aggressive mud-terrain staggered shoulder lugs + center sipes
  const rows = 14;
  const rowH = h / rows;
  for (let i = 0; i < rows; i++) {
    const y = i * rowH;

    // Outer left shoulder block
    ctx.fillStyle = '#24272c';
    bCtx.fillStyle = '#f0f0f0';
    ctx.beginPath();
    ctx.moveTo(14, y + 3);
    ctx.lineTo(w * 0.42, y + rowH * 0.28);
    ctx.lineTo(w * 0.42, y + rowH * 0.78);
    ctx.lineTo(14, y + rowH * 0.62);
    ctx.closePath();
    ctx.fill();

    bCtx.beginPath();
    bCtx.moveTo(14, y + 3);
    bCtx.lineTo(w * 0.42, y + rowH * 0.28);
    bCtx.lineTo(w * 0.42, y + rowH * 0.78);
    bCtx.lineTo(14, y + rowH * 0.62);
    bCtx.closePath();
    bCtx.fill();

    // Sipe cut in lug
    ctx.strokeStyle = '#141619';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(32, y + rowH * 0.34);
    ctx.lineTo(w * 0.36, y + rowH * 0.5);
    ctx.stroke();

    // Right staggered lug
    const yOff = (y + rowH * 0.5) % h;
    ctx.fillStyle = '#24272c';
    ctx.beginPath();
    ctx.moveTo(w - 14, yOff + 3);
    ctx.lineTo(w * 0.58, yOff + rowH * 0.28);
    ctx.lineTo(w * 0.58, yOff + rowH * 0.78);
    ctx.lineTo(w - 14, yOff + rowH * 0.62);
    ctx.closePath();
    ctx.fill();

    bCtx.beginPath();
    bCtx.moveTo(w - 14, yOff + 3);
    bCtx.lineTo(w * 0.58, yOff + rowH * 0.28);
    bCtx.lineTo(w * 0.58, yOff + rowH * 0.78);
    bCtx.lineTo(w - 14, yOff + rowH * 0.62);
    bCtx.closePath();
    bCtx.fill();

    // Center traction block
    ctx.fillStyle = '#212429';
    ctx.fillRect(w * 0.455, y + rowH * 0.14, w * 0.09, rowH * 0.56);
    bCtx.fillStyle = '#d8d8d8';
    bCtx.fillRect(w * 0.455, y + rowH * 0.14, w * 0.09, rowH * 0.56);

    // Subtle Kerala red laterite clay packed into deep voids
    ctx.fillStyle = 'rgba(104, 58, 33, 0.36)';
    ctx.fillRect(0, y, w, 4);
  }

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1, 3);
  map.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(1, 3);
  bumpMap.anisotropy = 8;

  return { map, bumpMap };
}

export function createInteriorLeatherTexture(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const b = document.createElement('canvas');
  b.width = size;
  b.height = size;
  const bCtx = b.getContext('2d')!;

  ctx.fillStyle = '#20242a';
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#787878';
  bCtx.fillRect(0, 0, size, size);

  // Subtle automotive leather pebble grain + bolster ribs
  for (let i = 0; i < 4500; i++) {
    const x = Math.abs((Math.sin(i * 23.17) * 43758.5) % 1) * size;
    const y = Math.abs((Math.sin(i * 91.73) * 19341.2) % 1) * size;
    const v = 28 + (i % 14);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
    const bv = 100 + ((i * 29) % 60);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, 2, 2);
  }

  // Horizontal stitched ribs
  for (let y = 24; y < size; y += 32) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(0, y, size, 3);
    bCtx.fillStyle = '#303030';
    bCtx.fillRect(0, y, size, 3);
    // Orange accent stitch dashes
    ctx.fillStyle = 'rgba(249, 115, 22, 0.35)';
    for (let x = 4; x < size; x += 12) {
      ctx.fillRect(x, y + 4, 6, 1.5);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(b);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 2);
  bumpMap.anisotropy = 4;

  return { map, bumpMap };
}

export function createRubberMatTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#15171b';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#252931';
  ctx.lineWidth = 4;
  for (let y = 8; y < size; y += 24) {
    for (let x = 8; x < size; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 12, y + 12);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

export function createTerracottaRoofTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#923d23';
  ctx.fillRect(0, 0, 256, 256);

  for (let y = 0; y < 256; y += 24) {
    for (let x = 0; x < 256; x += 20) {
      const shade = ((x * 7 + y * 13) % 24) - 12;
      ctx.fillStyle = `rgb(${150 + shade}, ${64 + Math.floor(shade * 0.5)}, ${38 + Math.floor(shade * 0.3)})`;
      ctx.fillRect(x + 1, y + 1, 18, 22);
      ctx.fillStyle = 'rgba(20, 10, 6, 0.3)';
      ctx.fillRect(x, y + 21, 20, 3);
      ctx.fillRect(x + 18, y, 2, 24);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = 4;
  return tex;
}

export function createSignTexture(
  label: string,
  opts?: { bg?: string; accent?: string; textColor?: string; sublabel?: string }
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const bg = opts?.bg ?? '#1d2229';
  const accent = opts?.accent ?? '#f97316';
  const textColor = opts?.textColor ?? '#f8fafc';

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 112);

  ctx.fillStyle = accent;
  ctx.fillRect(18, 20, 14, 88);

  ctx.fillStyle = textColor;
  ctx.font = '700 32px "Chakra Petch", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 48, opts?.sublabel ? 50 : 66);

  if (opts?.sublabel) {
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 18px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(opts.sublabel, 48, 88);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.12,
    size / 2,
    size / 2,
    size * 0.48
  );
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.78)');
  grad.addColorStop(0.62, 'rgba(0, 0, 0, 0.34)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
