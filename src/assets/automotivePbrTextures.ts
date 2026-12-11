import * as THREE from 'three';

export interface AutomotivePbrLibrary {
  paintFlakeNormalMap: THREE.CanvasTexture;
  paintFlakeRoughnessMap: THREE.CanvasTexture;
  tireAlbedoMap: THREE.CanvasTexture;
  tireNormalMap: THREE.CanvasTexture;
  tireRoughnessMap: THREE.CanvasTexture;
  grilleAlbedoMap: THREE.CanvasTexture;
  grilleNormalMap: THREE.CanvasTexture;
  metalBrushedNormalMap: THREE.CanvasTexture;
  metalBrushedRoughnessMap: THREE.CanvasTexture;
  carbonAlbedoMap: THREE.CanvasTexture;
  carbonNormalMap: THREE.CanvasTexture;
  woodDeckAlbedoMap: THREE.CanvasTexture;
  woodDeckNormalMap: THREE.CanvasTexture;
}

let cachedLibrary: AutomotivePbrLibrary | null = null;
const plateCache = new Map<string, THREE.CanvasTexture>();

/**
 * Converts a grayscale heightfield Canvas into a tangent-space Normal Map CanvasTexture.
 * Uses a 3x3 Sobel filter for crisp automotive bevels, tire lugs, honeycomb grilles & carbon weaves.
 */
function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d')!;
  const outImg = outCtx.createImageData(w, h);
  const dst = outImg.data;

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

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dZ = 1.0;
      const invLen = 1 / Math.hypot(dX, dY, dZ);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((-dX * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((-dY * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((dZ * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  outCtx.putImageData(outImg, 0, 0);
  const tex = new THREE.CanvasTexture(outCanvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  // Normal maps are linear data textures (never SRGB)
  return tex;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function buildPaintFlakeMaps(): {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const [hCanvas, hCtx] = makeCanvas(size, size);
  const [rCanvas, rCtx] = makeCanvas(size, size);

  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#3c3c3c';
  rCtx.fillRect(0, 0, size, size);

  // Subtle automotive orange-peel + metallic mica flake sparkle
  for (let i = 0; i < 6500; i++) {
    const px = Math.abs((Math.sin(i * 12.9898 + 1.3) * 43758.5453) % 1) * size;
    const py = Math.abs((Math.sin(i * 78.233 + 2.7) * 19341.231) % 1) * size;
    const v = 114 + ((i * 29) % 28);
    hCtx.fillStyle = `rgb(${v},${v},${v})`;
    hCtx.fillRect(px, py, 2, 2);

    const rv = 48 + ((i * 19) % 28);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(px, py, 2, 2);
  }

  const normalMap = heightCanvasToNormalTexture(hCanvas, 0.35, 6, 6);
  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(6, 6);
  roughnessMap.anisotropy = 4;

  return { normalMap, roughnessMap };
}

function buildTirePbrMaps(): {
  albedoMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const [cCanvas, cCtx] = makeCanvas(size, size);
  const [hCanvas, hCtx] = makeCanvas(size, size);
  const [rCanvas, rCtx] = makeCanvas(size, size);

  // Base deep vulcanized tire rubber
  cCtx.fillStyle = '#15171a';
  cCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#1c1c1c';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d8d8d8';
  rCtx.fillRect(0, 0, size, size);

  // Rubber micro-grain
  for (let i = 0; i < 9000; i++) {
    const x = Math.abs((Math.sin(i * 17.13) * 43758.5) % 1) * size;
    const y = Math.abs((Math.sin(i * 49.37) * 19341.2) % 1) * size;
    const shade = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)';
    cCtx.fillStyle = shade;
    cCtx.fillRect(x, y, 2, 2);
  }

  // Aggressive staggered mud-terrain directional chevron lugs & shoulder biting blocks
  const rows = 20;
  const rowH = size / rows;
  for (let i = 0; i < rows; i++) {
    const y = i * rowH;

    const drawLug = (pts: Array<[number, number]>, heightColor: string, albedoColor: string) => {
      cCtx.fillStyle = albedoColor;
      hCtx.fillStyle = heightColor;
      rCtx.fillStyle = '#ededed';
      for (const ctx of [cCtx, hCtx, rCtx]) {
        ctx.beginPath();
        pts.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
        ctx.closePath();
        ctx.fill();
      }
    };

    // Outer left shoulder mud lug
    drawLug(
      [
        [18, y + 4],
        [size * 0.36, y + rowH * 0.24],
        [size * 0.36, y + rowH * 0.78],
        [18, y + rowH * 0.64],
      ],
      '#f2f2f2',
      '#23262b'
    );

    // Outer right staggered shoulder mud lug
    const ry = y + rowH * 0.48;
    drawLug(
      [
        [size - 18, ry + 4],
        [size * 0.64, ry + rowH * 0.24],
        [size * 0.64, ry + rowH * 0.78],
        [size - 18, ry + rowH * 0.64],
      ],
      '#f2f2f2',
      '#23262b'
    );

    // Dual interlocking center traction blocks
    drawLug(
      [
        [size * 0.39, y + rowH * 0.12],
        [size * 0.485, y + rowH * 0.22],
        [size * 0.485, y + rowH * 0.82],
        [size * 0.39, y + rowH * 0.72],
      ],
      '#dcdcdc',
      '#1e2126'
    );

    drawLug(
      [
        [size * 0.515, y + rowH * 0.3],
        [size * 0.61, y + rowH * 0.2],
        [size * 0.61, y + rowH * 0.82],
        [size * 0.515, y + rowH * 0.92],
      ],
      '#dcdcdc',
      '#1e2126'
    );

    // Fine water-evacuation sipes carved across center lugs
    hCtx.strokeStyle = '#404040';
    hCtx.lineWidth = 3;
    hCtx.beginPath();
    hCtx.moveTo(size * 0.4, y + rowH * 0.46);
    hCtx.lineTo(size * 0.48, y + rowH * 0.52);
    hCtx.moveTo(size * 0.52, y + rowH * 0.58);
    hCtx.lineTo(size * 0.6, y + rowH * 0.52);
    hCtx.stroke();
  }

  const albedoMap = new THREE.CanvasTexture(cCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.repeat.set(1, 2);
  albedoMap.anisotropy = 8;

  const normalMap = heightCanvasToNormalTexture(hCanvas, 2.8, 1, 2);

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(1, 2);
  roughnessMap.anisotropy = 4;

  return { albedoMap, normalMap, roughnessMap };
}

function buildHoneycombGrilleMaps(): {
  albedoMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const size = 512;
  const [cCanvas, cCtx] = makeCanvas(size, size);
  const [hCanvas, hCtx] = makeCanvas(size, size);

  cCtx.fillStyle = '#090b0e';
  cCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#181818';
  hCtx.fillRect(0, 0, size, size);

  const r = 14;
  const dx = r * 1.75;
  const dy = r * 1.52;

  for (let row = -1; row < size / dy + 2; row++) {
    for (let col = -1; col < size / dx + 2; col++) {
      const cx = col * dx + (row % 2 === 0 ? 0 : dx * 0.5);
      const cy = row * dy;
      const drawHex = (ctx: CanvasRenderingContext2D, stroke: string, lw: number) => {
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
          const x = cx + Math.cos(a) * (r * 0.88);
          const y = cy + Math.sin(a) * (r * 0.88);
          if (k === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lw;
        ctx.stroke();
      };
      drawHex(cCtx, '#242933', 4);
      drawHex(hCtx, '#e5e5e5', 4.5);
    }
  }

  const albedoMap = new THREE.CanvasTexture(cCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.repeat.set(3, 2);
  albedoMap.anisotropy = 4;

  const normalMap = heightCanvasToNormalTexture(hCanvas, 2.2, 3, 2);
  return { albedoMap, normalMap };
}

function buildBrushedMetalMaps(): {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const [hCanvas, hCtx] = makeCanvas(size, size);
  const [rCanvas, rCtx] = makeCanvas(size, size);

  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#5a5a5a';
  rCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 2) {
    const v = 112 + ((y * 37) % 32);
    hCtx.fillStyle = `rgb(${v},${v},${v})`;
    hCtx.fillRect(0, y, size, 1.5);
    const rv = 70 + ((y * 23) % 45);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(0, y, size, 1.5);
  }

  const normalMap = heightCanvasToNormalTexture(hCanvas, 0.7, 3, 3);
  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 3);
  return { normalMap, roughnessMap };
}

function buildCarbonWeaveMaps(): {
  albedoMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const size = 256;
  const [cCanvas, cCtx] = makeCanvas(size, size);
  const [hCanvas, hCtx] = makeCanvas(size, size);

  cCtx.fillStyle = '#14171c';
  cCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#404040';
  hCtx.fillRect(0, 0, size, size);

  const step = 16;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const even = ((x / step + y / step) % 2) === 0;
      cCtx.fillStyle = even ? '#262b34' : '#181c23';
      cCtx.fillRect(x + 1, y + 1, step - 2, step - 2);
      hCtx.fillStyle = even ? '#c8c8c8' : '#707070';
      hCtx.fillRect(x + 1, y + 1, step - 2, step - 2);
    }
  }

  const albedoMap = new THREE.CanvasTexture(cCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.repeat.set(6, 6);

  const normalMap = heightCanvasToNormalTexture(hCanvas, 1.4, 6, 6);
  return { albedoMap, normalMap };
}

function buildWoodDeckMaps(): {
  albedoMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const size = 512;
  const [cCanvas, cCtx] = makeCanvas(size, size);
  const [hCanvas, hCtx] = makeCanvas(size, size);

  cCtx.fillStyle = '#5c3b20';
  cCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#909090';
  hCtx.fillRect(0, 0, size, size);

  const planks = 8;
  const pw = size / planks;
  for (let p = 0; p < planks; p++) {
    const shade = 78 + ((p * 17) % 26);
    cCtx.fillStyle = `rgb(${shade + 16}, ${Math.round(shade * 0.68)}, ${Math.round(shade * 0.36)})`;
    cCtx.fillRect(p * pw + 2, 0, pw - 4, size);

    // Plank seam groove
    cCtx.fillStyle = '#24170c';
    cCtx.fillRect(p * pw, 0, 3, size);
    hCtx.fillStyle = '#141414';
    hCtx.fillRect(p * pw, 0, 4, size);

    // Grain streaks
    for (let g = 0; g < 18; g++) {
      const gx = p * pw + 5 + ((g * 13 + p * 7) % Math.max(4, pw - 10));
      cCtx.fillStyle = 'rgba(30,15,5,0.16)';
      cCtx.fillRect(gx, 0, 2, size);
      hCtx.fillStyle = 'rgba(60,60,60,0.3)';
      hCtx.fillRect(gx, 0, 2, size);
    }
  }

  const albedoMap = new THREE.CanvasTexture(cCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.repeat.set(2, 2);

  const normalMap = heightCanvasToNormalTexture(hCanvas, 1.8, 2, 2);
  return { albedoMap, normalMap };
}

export function getAutomotivePbrLibrary(): AutomotivePbrLibrary {
  if (cachedLibrary) return cachedLibrary;

  const paint = buildPaintFlakeMaps();
  const tire = buildTirePbrMaps();
  const grille = buildHoneycombGrilleMaps();
  const metal = buildBrushedMetalMaps();
  const carbon = buildCarbonWeaveMaps();
  const wood = buildWoodDeckMaps();

  cachedLibrary = {
    paintFlakeNormalMap: paint.normalMap,
    paintFlakeRoughnessMap: paint.roughnessMap,
    tireAlbedoMap: tire.albedoMap,
    tireNormalMap: tire.normalMap,
    tireRoughnessMap: tire.roughnessMap,
    grilleAlbedoMap: grille.albedoMap,
    grilleNormalMap: grille.normalMap,
    metalBrushedNormalMap: metal.normalMap,
    metalBrushedRoughnessMap: metal.roughnessMap,
    carbonAlbedoMap: carbon.albedoMap,
    carbonNormalMap: carbon.normalMap,
    woodDeckAlbedoMap: wood.albedoMap,
    woodDeckNormalMap: wood.normalMap,
  };

  return cachedLibrary;
}

/**
 * Generates an authentic embossed Indian Kerala IND HSRP registration number plate texture.
 */
export function getLicensePlateTexture(
  plateText: string,
  commercialYellow = false
): THREE.CanvasTexture {
  const key = `${plateText}-${commercialYellow ? 'Y' : 'W'}`;
  const existing = plateCache.get(key);
  if (existing) return existing;

  const [canvas, ctx] = makeCanvas(512, 128);

  // Embossed aluminum plate background (Yellow for commercial trucks/tractors, White for private)
  ctx.fillStyle = commercialYellow ? '#facc15' : '#f1f5f9';
  ctx.fillRect(0, 0, 512, 128);

  // Outer black border bevel
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 8;
  ctx.strokeRect(5, 5, 502, 118);

  // Authentic IND blue strip on left
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(10, 10, 54, 108);
  ctx.fillStyle = '#e0f2fe';
  ctx.font = '800 18px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('IND', 37, 86);

  // Chakra emblem dot
  ctx.beginPath();
  ctx.arc(37, 42, 11, 0, Math.PI * 2);
  ctx.strokeStyle = '#93c5fd';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Embossed black registration code
  ctx.fillStyle = '#0f172a';
  ctx.font = '800 52px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(plateText, 286, 67);

  // Mounting bolts
  for (const bx of [86, 480]) {
    ctx.beginPath();
    ctx.arc(bx, 28, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#64748b';
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  plateCache.set(key, tex);
  return tex;
}
