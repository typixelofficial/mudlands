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

/**
 * Converts a 2D grayscale height canvas into a proper tangent-space PBR normal map
 * using a Sobel kernel (linear NoColorSpace, seamless RepeatWrapping).
 */
export function createNormalMapFromHeightCanvas(
  heightCanvas: HTMLCanvasElement,
  strength = 2.6,
  repeatX = 1,
  repeatY = 1,
  anisotropy = 8
): THREE.DataTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const ctx = heightCanvas.getContext('2d')!;
  const src = ctx.getImageData(0, 0, w, h).data;
  const out = new Uint8Array(w * h * 4);

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = tr + 2 * r + br - (tl + 2 * l + bl);
      const dY = bl + 2 * b + br - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      out[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * High-detail PBR terrain texture set (albedo micro-grain, tangent normal map,
 * roughness map with wet-capable micro-puddles, and crevice AO map).
 */
export function createTerrainPBRTextures(repeat = 48, anisotropy = 8): {
  albedoNoise: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
} {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d')!;

  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = size;
  heightCanvas.height = size;
  const hCtx = heightCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const aCtx = aoCanvas.getContext('2d')!;

  cCtx.fillStyle = '#dcdcdc';
  cCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, 0, size, size);
  aCtx.fillStyle = '#ededed';
  aCtx.fillRect(0, 0, size, size);

  // Mud ruts & organic soil depressions (crevices are darker AO and glossier when wet)
  for (let i = 0; i < 240; i++) {
    const px = Math.abs((Math.sin(i * 19.31 + 2.1) * 43758.5453) % 1) * size;
    const py = Math.abs((Math.sin(i * 63.77 + 4.7) * 19341.231) % 1) * size;
    const r = 5 + (i % 13);
    const isHollow = i % 3 === 0;

    const shade = isHollow ? 184 + (i % 24) : 212 + (i % 34);
    cCtx.fillStyle = `rgba(${shade},${shade},${shade},0.22)`;
    cCtx.beginPath();
    cCtx.arc(px, py, r, 0, Math.PI * 2);
    cCtx.fill();

    const hShade = isHollow ? 64 + (i % 32) : 148 + (i % 48);
    hCtx.fillStyle = `rgba(${hShade},${hShade},${hShade},0.28)`;
    hCtx.beginPath();
    hCtx.arc(px, py, r, 0, Math.PI * 2);
    hCtx.fill();

    // Hollows collect moisture -> lower roughness
    const rShade = isHollow ? 118 + (i % 34) : 210 + (i % 36);
    rCtx.fillStyle = `rgba(${rShade},${rShade},${rShade},0.34)`;
    rCtx.beginPath();
    rCtx.arc(px, py, r, 0, Math.PI * 2);
    rCtx.fill();

    if (isHollow) {
      aCtx.fillStyle = 'rgba(135,135,135,0.22)';
      aCtx.beginPath();
      aCtx.arc(px, py, r * 0.85, 0, Math.PI * 2);
      aCtx.fill();
    }
  }

  // Fine laterite pebbles, clods & grit
  for (let i = 0; i < 5600; i++) {
    const px = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1) * size;
    const py = Math.abs((Math.sin(i * 78.233) * 19341.231) % 1) * size;
    const w = 1 + (i % 3) * 0.7;
    const shade = 186 + ((i * 37) % 66);
    cCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    cCtx.fillRect(px, py, w, w);

    const hShade = 70 + ((i * 53) % 150);
    hCtx.fillStyle = `rgb(${hShade},${hShade},${hShade})`;
    hCtx.fillRect(px, py, w + 0.4, w + 0.4);
  }

  const albedoNoise = new THREE.CanvasTexture(colorCanvas);
  albedoNoise.colorSpace = THREE.SRGBColorSpace;
  albedoNoise.wrapS = THREE.RepeatWrapping;
  albedoNoise.wrapT = THREE.RepeatWrapping;
  albedoNoise.repeat.set(repeat, repeat);
  albedoNoise.anisotropy = anisotropy;

  const normalMap = createNormalMapFromHeightCanvas(heightCanvas, 2.8, repeat, repeat, anisotropy);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(repeat, repeat);
  roughnessMap.anisotropy = anisotropy;

  const aoMap = new THREE.CanvasTexture(aoCanvas);
  aoMap.colorSpace = THREE.NoColorSpace;
  aoMap.wrapS = THREE.RepeatWrapping;
  aoMap.wrapT = THREE.RepeatWrapping;
  aoMap.repeat.set(repeat, repeat);
  aoMap.anisotropy = anisotropy;

  return { albedoNoise, normalMap, roughnessMap, aoMap };
}

/**
 * Procedural PBR asphalt aggregate normal + wetness-ready roughness map.
 * Wheel tracks are slightly smoother so wet tarmac produces realistic specular ribbons.
 */
export function createAsphaltPBRDetailMaps(anisotropy = 8): {
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 256;
  const hCanvas = document.createElement('canvas');
  hCanvas.width = size;
  hCanvas.height = size;
  const hCtx = hCanvas.getContext('2d')!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d8d8d8';
  rCtx.fillRect(0, 0, size, size);

  // Subtle longitudinal tyre-polish strips (smoother specular reflection in rain!)
  const grad = rCtx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0.0, 'rgba(220,220,220,0.45)');
  grad.addColorStop(0.24, 'rgba(130,130,130,0.55)');
  grad.addColorStop(0.36, 'rgba(135,135,135,0.55)');
  grad.addColorStop(0.5, 'rgba(215,215,215,0.4)');
  grad.addColorStop(0.66, 'rgba(135,135,135,0.55)');
  grad.addColorStop(0.78, 'rgba(130,130,130,0.55)');
  grad.addColorStop(1.0, 'rgba(220,220,220,0.45)');
  rCtx.fillStyle = grad;
  rCtx.fillRect(0, 0, size, size);

  // Patchy water-film micro-puddles & tar cracks
  for (let i = 0; i < 64; i++) {
    const px = Math.abs((Math.sin(i * 31.7) * 43758.5) % 1) * size;
    const py = Math.abs((Math.cos(i * 71.3) * 19341.2) % 1) * size;
    const rx = 8 + (i % 18);
    const ry = 14 + ((i * 7) % 28);
    rCtx.fillStyle = 'rgba(72,72,72,0.34)';
    rCtx.beginPath();
    rCtx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Fine mineral asphalt grit
  for (let i = 0; i < 6500; i++) {
    const x = Math.abs((Math.sin(i * 19.3) * 43758.5453) % 1) * size;
    const y = Math.abs((Math.cos(i * 47.1) * 19341.231) % 1) * size;
    const v = 76 + ((i * 41) % 116);
    hCtx.fillStyle = `rgb(${v},${v},${v})`;
    hCtx.fillRect(x, y, 2, 2);
  }

  const normalMap = createNormalMapFromHeightCanvas(hCanvas, 2.0, 1, 1, anisotropy);
  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = anisotropy;

  return { normalMap, roughnessMap };
}

/**
 * Authentic mossy Kerala red laterite stone block wall texture (albedo + normal + roughness)
 * inspired by traditional rural Kerala village compound walls.
 */
export function createLateriteWallTextures(anisotropy = 6): {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const h = document.createElement('canvas');
  h.width = size;
  h.height = size;
  const hCtx = h.getContext('2d')!;

  const r = document.createElement('canvas');
  r.width = size;
  r.height = size;
  const rCtx = r.getContext('2d')!;

  // Dark weathered mortar base
  ctx.fillStyle = '#3b2c22';
  ctx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#282828';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#ececec';
  rCtx.fillRect(0, 0, size, size);

  const rows = 5;
  const cols = 4;
  const rowH = size / rows;
  const colW = size / cols;

  for (let row = 0; row < rows; row++) {
    const offset = (row % 2) * (colW * 0.5);
    for (let col = -1; col <= cols; col++) {
      const bx = col * colW + offset;
      const by = row * rowH;
      const hash = Math.abs(Math.sin((row * 17 + col * 31) * 12.9898) * 43758.5453) % 1;
      const red = Math.round(108 + hash * 44);
      const green = Math.round(58 + hash * 28);
      const blue = Math.round(38 + hash * 18);

      ctx.fillStyle = `rgb(${red},${green},${blue})`;
      ctx.fillRect(bx + 3, by + 3, colW - 6, rowH - 6);

      const hv = Math.round(155 + hash * 65);
      hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hCtx.fillRect(bx + 3, by + 3, colW - 6, rowH - 6);

      // Damp monsoon moss patches on upper and lower stone faces
      if (hash > 0.42 || row === 0) {
        ctx.fillStyle = row === 0 ? 'rgba(46, 78, 34, 0.52)' : 'rgba(54, 82, 38, 0.34)';
        ctx.fillRect(bx + 3, by + 3, colW - 6, rowH * (row === 0 ? 0.5 : 0.34));
        rCtx.fillStyle = '#b4b4b4';
        rCtx.fillRect(bx + 3, by + 3, colW - 6, rowH * 0.4);
      }

      // Laterite stone porous pits
      for (let p = 0; p < 18; p++) {
        const px = bx + 5 + ((Math.sin(p * 13 + row * 7 + col) * 0.5 + 0.5) * (colW - 10));
        const py = by + 5 + ((Math.cos(p * 29 + col * 5) * 0.5 + 0.5) * (rowH - 10));
        ctx.fillStyle = 'rgba(24,14,10,0.34)';
        ctx.fillRect(px, py, 3, 2);
        hCtx.fillStyle = '#404040';
        hCtx.fillRect(px, py, 3, 2);
      }
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 1);
  map.anisotropy = anisotropy;

  const normalMap = createNormalMapFromHeightCanvas(h, 3.2, 3, 1, anisotropy);

  const roughnessMap = new THREE.CanvasTexture(r);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 1);
  roughnessMap.anisotropy = anisotropy;

  return { map, normalMap, roughnessMap };
}

/**
 * Animated scrolling water ripple normal map for streams, puddles, and waterfalls.
 */
export function createWaterRippleNormalMap(repeatX = 6, repeatY = 6): THREE.DataTexture {
  const size = 128;
  const hCanvas = document.createElement('canvas');
  hCanvas.width = size;
  hCanvas.height = size;
  const ctx = hCanvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      const wave =
        Math.sin(u * 2 + v) * 0.32 +
        Math.cos(v * 3 - u * 2) * 0.28 +
        Math.sin((u + v) * 4) * 0.2 +
        Math.cos((u * 3 - v * 2) * 2) * 0.14;
      const val = Math.max(0, Math.min(255, Math.round((wave * 0.5 + 0.5) * 255)));
      const idx = (y * size + x) * 4;
      d[idx] = val;
      d[idx + 1] = val;
      d[idx + 2] = val;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return createNormalMapFromHeightCanvas(hCanvas, 1.8, repeatX, repeatY, 4);
}

/**
 * Soft radial wispy mist / cloud plume alpha texture for Western Ghats mountain fog
 * and waterfall spray (zero hard edges).
 */
export function createMistPlumeTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Layered soft overlapping puffs for organic wispy mist
  const puffs = [
    [0.5, 0.52, 0.44, 0.38],
    [0.32, 0.55, 0.32, 0.34],
    [0.68, 0.54, 0.34, 0.32],
    [0.44, 0.42, 0.28, 0.28],
    [0.58, 0.46, 0.26, 0.26],
  ];
  for (const [cx, cy, rad, alpha] of puffs) {
    const g = ctx.createRadialGradient(
      cx * size,
      cy * size,
      rad * size * 0.08,
      cx * size,
      cy * size,
      rad * size
    );
    g.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
    g.addColorStop(0.55, `rgba(240, 248, 255, ${alpha * 0.45})`);
    g.addColorStop(1, 'rgba(230, 242, 255, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

