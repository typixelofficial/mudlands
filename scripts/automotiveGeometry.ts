import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type MaterialPalette = Record<string, THREE.MeshStandardMaterial>;

/**
 * Creates placeholder named materials for GLB export.
 * At runtime, vehicleAssetLoader.ts matches each material's exact `name`
 * and swaps in full 1024x1024 PBR clearcoat, normal, roughness, glass, chrome,
 * license plate, and dynamic headlight/taillight materials.
 */
export function createExportMaterialPalette(defaultPaintHex: string): MaterialPalette {
  const mk = (
    name: string,
    color: string,
    roughness = 0.5,
    metalness = 0.2,
    extra: Partial<THREE.MeshStandardMaterialParameters> = {}
  ) =>
    new THREE.MeshStandardMaterial({
      name,
      color: new THREE.Color(color),
      roughness,
      metalness,
      ...extra,
    });

  return {
    mat_body_paint: mk('mat_body_paint', defaultPaintHex, 0.24, 0.45),
    mat_accent: mk('mat_accent', '#f97316', 0.3, 0.25),
    mat_glass: mk('mat_glass', '#7aa4ba', 0.06, 0.15, { transparent: true, opacity: 0.32 }),
    mat_dark_glass: mk('mat_dark_glass', '#0f172a', 0.08, 0.25, { transparent: true, opacity: 0.72 }),
    mat_chrome: mk('mat_chrome', '#eef2f6', 0.08, 0.96),
    mat_brushed_metal: mk('mat_brushed_metal', '#9ca3af', 0.32, 0.88),
    mat_powder_steel: mk('mat_powder_steel', '#191d24', 0.5, 0.78),
    mat_matte_plastic: mk('mat_matte_plastic', '#15181e', 0.84, 0.1),
    mat_rubber: mk('mat_rubber', '#111317', 0.94, 0.04),
    mat_tire: mk('mat_tire', '#1d1f24', 0.92, 0.05),
    mat_grille_mesh: mk('mat_grille_mesh', '#23272e', 0.55, 0.55),
    mat_carbon: mk('mat_carbon', '#1f2329', 0.32, 0.3),
    mat_wood_deck: mk('mat_wood_deck', '#78502e', 0.82, 0.05),
    mat_plate: mk('mat_plate', '#f8fafc', 0.32, 0.25),
    mat_mirror_glass: mk('mat_mirror_glass', '#dbeafe', 0.04, 0.98),
    mat_leather_tan: mk('mat_leather_tan', '#6b3b1e', 0.82, 0.06),
    mat_rim_spoke: mk('mat_rim_spoke', '#94a3b8', 0.24, 0.9),
    mat_rim_beadlock: mk('mat_rim_beadlock', '#ea580c', 0.32, 0.7),
    mat_reflector: mk('mat_reflector', '#e2e8f0', 0.08, 0.96),
    mat_lens_glass: mk('mat_lens_glass', '#ffffff', 0.05, 0.06, { transparent: true, opacity: 0.28 }),
    mat_jerry_red: mk('mat_jerry_red', '#b91c1c', 0.42, 0.3),
    mat_safety_yellow: mk('mat_safety_yellow', '#eab308', 0.35, 0.3),
    mat_amber_marker: mk('mat_amber_marker', '#f59e0b', 0.2, 0.1),
    mat_solar_panel: mk('mat_solar_panel', '#0f1c38', 0.16, 0.65),
    mat_container_wall: mk('mat_container_wall', '#e2e8f0', 0.38, 0.42),
    mat_gold_fork: mk('mat_gold_fork', '#d97706', 0.22, 0.9),
    mat_headlight_l: mk('mat_headlight_l', '#fff8e7', 0.1, 0.05),
    mat_headlight_r: mk('mat_headlight_r', '#fff8e7', 0.1, 0.05),
    mat_roof_bar: mk('mat_roof_bar', '#f8fafc', 0.12, 0.05),
    mat_brake: mk('mat_brake', '#b91c1c', 0.2, 0.1),
    mat_reverse: mk('mat_reverse', '#e2e8f0', 0.2, 0.1),
    mat_ind_l: mk('mat_ind_l', '#d97706', 0.24, 0.1),
    mat_ind_r: mk('mat_ind_r', '#d97706', 0.24, 0.1),
  };
}

/**
 * Creates a rounded, chamfered automotive panel centered at origin (0,0,0)
 * with proper box-projected UVs and smooth beveled edge highlights.
 */
export function createBeveledPanel(
  width: number,
  height: number,
  depth: number,
  cornerRadius = 0.04,
  bevelSize = 0.025,
  bevelSegments = 3
): THREE.BufferGeometry {
  const r = Math.min(cornerRadius, width * 0.42, height * 0.42);
  const b = Math.min(bevelSize, depth * 0.4, r * 0.8);
  const iw = Math.max(0.005, width - b * 2);
  const ih = Math.max(0.005, height - b * 2);
  const id = Math.max(0.005, depth - b * 2);
  const hw = iw * 0.5;
  const hh = ih * 0.5;
  const cr = Math.min(r, hw * 0.85, hh * 0.85);

  const shape = new THREE.Shape();
  shape.moveTo(-hw + cr, -hh);
  shape.lineTo(hw - cr, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + cr);
  shape.lineTo(hw, hh - cr);
  shape.quadraticCurveTo(hw, hh, hw - cr, hh);
  shape.lineTo(-hw + cr, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - cr);
  shape.lineTo(-hw, -hh + cr);
  shape.quadraticCurveTo(-hw, -hh, -hw + cr, -hh);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: id,
    bevelEnabled: b > 0.002,
    bevelSegments,
    steps: 1,
    bevelSize: b,
    bevelThickness: b,
    curveSegments: 6,
  });

  geo.translate(0, 0, -id * 0.5);
  applyTriplanarUVs(geo, 0.85);
  return toCreasedNormals(geo, Math.PI * 0.28);
}

/**
 * Extrudes a custom 2D profile shape along X (useful for car side silhouettes,
 * sloped hoods, sculpted roofs, bumpers, side pods, and tank profiles).
 */
export function createExtrudedSideProfile(
  pointsZY: Array<[number, number]>,
  widthX: number,
  bevel = 0.03,
  bevelSegments = 3
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  pointsZY.forEach(([z, y], idx) => {
    if (idx === 0) shape.moveTo(z, y);
    else shape.lineTo(z, y);
  });
  shape.closePath();

  const b = Math.min(bevel, widthX * 0.35);
  const innerW = Math.max(0.008, widthX - b * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerW,
    bevelEnabled: b > 0.002,
    bevelSegments,
    steps: 1,
    bevelSize: b,
    bevelThickness: b,
    curveSegments: 8,
  });

  // ExtrudeGeometry extrudes shape (x=z, y=y) along +Z by innerW.
  // Center along Z, then rotate +PI/2 around Y so extrusion axis becomes X, and shape X maps to -Z or +Z cleanly.
  geo.translate(0, 0, -innerW * 0.5);
  // Map (shapeX -> +Z, shapeY -> +Y, extrudeZ -> +X)
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const sx = pos.getX(i);
    const sy = pos.getY(i);
    const sz = pos.getZ(i);
    pos.setXYZ(i, sz, sy, sx);
  }
  // Flip triangle winding after coordinate reflection so outward normals point cleanly outward
  if (geo.index) {
    const idx = geo.index;
    for (let i = 0; i < idx.count; i += 3) {
      const bIdx = idx.getX(i + 1);
      const cIdx = idx.getX(i + 2);
      idx.setX(i + 1, cIdx);
      idx.setX(i + 2, bIdx);
    }
    idx.needsUpdate = true;
  } else {
    for (let i = 0; i < pos.count; i += 3) {
      const x1 = pos.getX(i + 1), y1 = pos.getY(i + 1), z1 = pos.getZ(i + 1);
      const x2 = pos.getX(i + 2), y2 = pos.getY(i + 2), z2 = pos.getZ(i + 2);
      pos.setXYZ(i + 1, x2, y2, z2);
      pos.setXYZ(i + 2, x1, y1, z1);
    }
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  applyTriplanarUVs(geo, 0.75);
  return toCreasedNormals(geo, Math.PI * 0.28);
}

/**
 * Creates a smooth multi-station lofted 3D automotive body shell along Z
 * (ideal for domed car bonnets, curved roofs, rounded rear boots, aerodynamic coupe shells,
 * and teardrop motorcycle fuel tanks).
 */
export interface LoftStation {
  z: number;
  yBottom: number;
  yTop: number;
  halfWidthBottom: number;
  halfWidthTop: number;
  crownHeight?: number; // dome arch on top surface
  tumblehome?: number; // side outward curve bulge
}

export function createLoftedShell(
  stations: LoftStation[],
  ringSegments = 16,
  capEnds = true
): THREE.BufferGeometry {
  const rings: THREE.Vector3[][] = [];

  for (const st of stations) {
    const ring: THREE.Vector3[] = [];
    const crown = st.crownHeight ?? 0.04;
    const bulge = st.tumblehome ?? 0.03;

    for (let i = 0; i < ringSegments; i++) {
      // Parameterize around cross-section from bottom-center counter-clockwise
      const u = i / ringSegments;
      const angle = u * Math.PI * 2 - Math.PI * 0.5; // -PI/2 at bottom, +PI/2 at top
      const ca = Math.cos(angle);
      const sa = Math.sin(angle);

      // Blend half-width between bottom and top
      const tH = (sa + 1) * 0.5; // 0 at bottom, 1 at top
      const baseHalfW = THREE.MathUtils.lerp(st.halfWidthBottom, st.halfWidthTop, Math.pow(tH, 1.15));
      const sideBulge = Math.sin(tH * Math.PI) * bulge;
      const x = Math.sign(ca) * Math.pow(Math.abs(ca), 0.72) * (baseHalfW + sideBulge);

      const midY = (st.yBottom + st.yTop) * 0.5;
      const halfH = (st.yTop - st.yBottom) * 0.5;
      const topCrown = tH > 0.5 ? Math.pow(Math.max(0, sa), 1.6) * crown : 0;
      const y = midY + Math.sign(sa) * Math.pow(Math.abs(sa), 0.78) * halfH + topCrown;

      ring.push(new THREE.Vector3(x, y, st.z));
    }
    rings.push(ring);
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let s = 0; s < rings.length; s++) {
    const vCoord = s / Math.max(1, rings.length - 1);
    for (let i = 0; i < ringSegments; i++) {
      const p = rings[s][i];
      positions.push(p.x, p.y, p.z);
      uvs.push(i / ringSegments, vCoord * 2.0);
    }
  }

  for (let s = 0; s < rings.length - 1; s++) {
    const rowA = s * ringSegments;
    const rowB = (s + 1) * ringSegments;
    for (let i = 0; i < ringSegments; i++) {
      const next = (i + 1) % ringSegments;
      const a = rowA + i;
      const b = rowA + next;
      const c = rowB + next;
      const d = rowB + i;
      indices.push(a, d, c);
      indices.push(a, c, b);
    }
  }

  if (capEnds && rings.length >= 2) {
    // Front cap (station 0)
    const firstSt = stations[0];
    const frontCenterIdx = positions.length / 3;
    positions.push(0, (firstSt.yBottom + firstSt.yTop) * 0.5, firstSt.z);
    uvs.push(0.5, 0.5);
    for (let i = 0; i < ringSegments; i++) {
      const next = (i + 1) % ringSegments;
      indices.push(frontCenterIdx, i, next);
    }

    // Rear cap (last station)
    const lastIdx = rings.length - 1;
    const lastSt = stations[lastIdx];
    const rearCenterIdx = positions.length / 3;
    positions.push(0, (lastSt.yBottom + lastSt.yTop) * 0.5, lastSt.z);
    uvs.push(0.5, 0.5);
    const lastRow = lastIdx * ringSegments;
    for (let i = 0; i < ringSegments; i++) {
      const next = (i + 1) % ringSegments;
      indices.push(rearCenterIdx, lastRow + next, lastRow + i);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return toCreasedNormals(geo, Math.PI * 0.34);
}

/**
 * Generates clean triplanar UVs on any BufferGeometry so normal/roughness/flake maps
 * never stretch or fail on procedural automotive panels.
 */
export function applyTriplanarUVs(geo: THREE.BufferGeometry, scale = 1.0): void {
  geo.computeVertexNormals();
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uvs = new Float32Array(pos.count * 2);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));

    if (ny >= nx && ny >= nz) {
      uvs[i * 2] = x * scale;
      uvs[i * 2 + 1] = z * scale;
    } else if (nx >= nz) {
      uvs[i * 2] = z * scale;
      uvs[i * 2 + 1] = y * scale;
    } else {
      uvs[i * 2] = x * scale;
      uvs[i * 2 + 1] = y * scale;
    }
  }

  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

/** Helper to create a positioned mesh cleanly */
export function addMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  pos: [number, number, number] = [0, 0, 0],
  rot: [number, number, number] = [0, 0, 0],
  name?: string
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(pos[0], pos[1], pos[2]);
  m.rotation.set(rot[0], rot[1], rot[2]);
  if (name) m.name = name;
  parent.add(m);
  return m;
}

/**
 * Bent tubular pipe / rollbar / exhaust / crash bar via CatmullRomCurve3 + TubeGeometry.
 */
export function addBentTube(
  parent: THREE.Object3D,
  points: Array<[number, number, number]>,
  radius: number,
  mat: THREE.Material,
  tubularSegments = 20,
  radialSegments = 8,
  name?: string
): THREE.Mesh {
  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(p[0], p[1], p[2]))
  );
  const geo = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false);
  return addMesh(parent, geo, mat, [0, 0, 0], [0, 0, 0], name);
}

/**
 * Sculpted Arched Wheel-Arch Fender Flare with bolted outer lip + inner mud liner.
 * Placed at wheel Z & Y center; `side` = -1 (Left) or +1 (Right).
 */
export function buildArchedFenderFlare(
  palette: MaterialPalette,
  side: -1 | 1,
  archRadius: number,
  flareWidth: number,
  thickness = 0.055,
  withRivets = true,
  painted = false
): THREE.Group {
  const g = new THREE.Group();
  const mat = painted ? palette.mat_body_paint : palette.mat_matte_plastic;

  // Build contoured arch via extruded ring sector spanning 172 degrees
  const innerR = archRadius;
  const outerR = archRadius + thickness * 1.45;
  const shape = new THREE.Shape();
  const steps = 16;
  const startA = -Math.PI * 0.04;
  const endA = Math.PI * 1.04;

  for (let i = 0; i <= steps; i++) {
    const a = THREE.MathUtils.lerp(startA, endA, i / steps);
    const x = Math.cos(a) * outerR;
    const y = Math.sin(a) * outerR;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = steps; i >= 0; i--) {
    const a = THREE.MathUtils.lerp(startA, endA, i / steps);
    shape.lineTo(Math.cos(a) * innerR, Math.sin(a) * innerR);
  }
  shape.closePath();

  const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
    depth: flareWidth,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.014,
    bevelSegments: 2,
  });
  // Rotate so arch lies in YZ plane and extrudes outward along X
  extrudeGeo.rotateY(side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
  applyTriplanarUVs(extrudeGeo, 1.2);
  addMesh(g, toCreasedNormals(extrudeGeo, Math.PI * 0.3), mat);

  // Dark rubber inner wheel-arch splash liner
  const linerGeo = new THREE.CylinderGeometry(
    innerR * 0.99,
    innerR * 0.99,
    flareWidth * 1.25,
    18,
    1,
    true,
    0,
    Math.PI
  );
  linerGeo.rotateZ(Math.PI * 0.5);
  linerGeo.rotateX(Math.PI * 0.5);
  addMesh(
    g,
    linerGeo,
    palette.mat_rubber,
    [side * flareWidth * 0.45, 0, 0]
  );

  // Exposed stainless pocket bolts along the flare arch
  if (withRivets) {
    const boltGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.016, 6);
    boltGeo.rotateZ(Math.PI * 0.5);
    const rivetCount = 7;
    for (let i = 0; i < rivetCount; i++) {
      const a = THREE.MathUtils.lerp(0.18, Math.PI - 0.18, i / (rivetCount - 1));
      const rMid = (innerR + outerR) * 0.51;
      addMesh(
        g,
        boltGeo,
        palette.mat_chrome,
        [side * (flareWidth + 0.012), Math.sin(a) * rMid, Math.cos(a) * rMid]
      );
    }
  }

  return g;
}

/**
 * Multi-element automotive headlight pod:
 * Outer chrome/dark bezel + deep parabolic reflector bowl + projector bulb + LED halo DRL ring + clear glass lens dome.
 */
export function buildMultiElementHeadlight(
  palette: MaterialPalette,
  side: 'left' | 'right',
  radius = 0.115,
  style: 'round' | 'rectangular' = 'round'
): THREE.Group {
  const g = new THREE.Group();
  const lampMat = side === 'left' ? palette.mat_headlight_l : palette.mat_headlight_r;
  const indMat = side === 'left' ? palette.mat_ind_l : palette.mat_ind_r;
  const xDir = side === 'left' ? -1 : 1;

  if (style === 'round') {
    // Deep bezel bucket
    addMesh(
      g,
      new THREE.CylinderGeometry(radius * 1.12, radius * 1.18, 0.075, 22),
      palette.mat_chrome,
      [0, 0, 0.01],
      [Math.PI / 2, 0, 0]
    );
    // Inner dark surround ring
    addMesh(
      g,
      new THREE.TorusGeometry(radius * 1.04, radius * 0.11, 10, 24),
      palette.mat_powder_steel,
      [0, 0, -0.025]
    );
    // Parabolic reflector dish
    addMesh(
      g,
      new THREE.CylinderGeometry(radius * 0.96, radius * 0.45, 0.055, 20),
      palette.mat_reflector,
      [0, 0, 0.015],
      [Math.PI / 2, 0, 0]
    );
    // Projector optics core
    addMesh(
      g,
      new THREE.SphereGeometry(radius * 0.46, 14, 12),
      lampMat,
      [0, 0, -0.012]
    );
    // Crisp Halo LED DRL ring
    addMesh(
      g,
      new THREE.TorusGeometry(radius * 0.85, radius * 0.065, 8, 24),
      lampMat,
      [0, 0, -0.028]
    );
    // Clear protective outer lens glass dome
    const lens = new THREE.SphereGeometry(radius * 0.98, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.45);
    lens.rotateX(-Math.PI * 0.5);
    addMesh(g, lens, palette.mat_lens_glass, [0, 0, -0.016]);
  } else {
    // Modern rectangular multi-chamber projector headlamp
    const w = radius * 2.55;
    const h = radius * 1.25;
    addMesh(
      g,
      createBeveledPanel(w, h, 0.07, 0.025, 0.012, 2),
      palette.mat_powder_steel,
      [0, 0, 0.01]
    );
    // Reflector backplate
    addMesh(
      g,
      new THREE.BoxGeometry(w * 0.88, h * 0.78, 0.02),
      palette.mat_reflector,
      [0, 0, -0.012]
    );
    // Dual projector lenses (low + high beam)
    addMesh(
      g,
      new THREE.SphereGeometry(h * 0.28, 12, 10),
      lampMat,
      [-xDir * w * 0.16, 0, -0.02]
    );
    addMesh(
      g,
      new THREE.SphereGeometry(h * 0.24, 12, 10),
      lampMat,
      [xDir * w * 0.14, 0, -0.02]
    );
    // L-shaped DRL strip
    addMesh(
      g,
      new THREE.BoxGeometry(w * 0.82, 0.016, 0.016),
      lampMat,
      [0, -h * 0.34, -0.026]
    );
    // Amber outer corner indicator
    addMesh(
      g,
      new THREE.BoxGeometry(w * 0.14, h * 0.68, 0.022),
      indMat,
      [xDir * w * 0.38, 0, -0.022]
    );
    // Clear lens cover
    addMesh(
      g,
      createBeveledPanel(w * 0.96, h * 0.9, 0.02, 0.02, 0.008, 2),
      palette.mat_lens_glass,
      [0, 0, -0.032]
    );
  }

  return g;
}

/**
 * Multi-chamber recessed LED taillight pod (brake bar + reverse lamp + amber turn indicator).
 */
export function buildMultiChamberTaillight(
  palette: MaterialPalette,
  side: 'left' | 'right',
  width = 0.15,
  height = 0.26
): THREE.Group {
  const g = new THREE.Group();
  const indMat = side === 'left' ? palette.mat_ind_l : palette.mat_ind_r;

  addMesh(
    g,
    createBeveledPanel(width, height, 0.06, 0.018, 0.01, 2),
    palette.mat_powder_steel,
    [0, 0, 0]
  );
  // Brake / tail upper cluster
  addMesh(
    g,
    new THREE.BoxGeometry(width * 0.78, height * 0.42, 0.022),
    palette.mat_brake,
    [0, height * 0.22, 0.024]
  );
  // Amber indicator middle chamber
  addMesh(
    g,
    new THREE.BoxGeometry(width * 0.78, height * 0.2, 0.022),
    indMat,
    [0, -height * 0.1, 0.024]
  );
  // Crisp white reverse chamber
  addMesh(
    g,
    new THREE.BoxGeometry(width * 0.78, height * 0.18, 0.022),
    palette.mat_reverse,
    [0, -height * 0.32, 0.024]
  );
  // Smoked protective lens face
  addMesh(
    g,
    new THREE.BoxGeometry(width * 0.88, height * 0.9, 0.012),
    palette.mat_lens_glass,
    [0, 0, 0.036]
  );

  return g;
}

/**
 * Sculpted automotive wing mirror with door mounting bracket, tubular arm, beveled shell & glass.
 */
export function buildWingMirror(
  palette: MaterialPalette,
  side: -1 | 1,
  style: 'jeep' | 'car' | 'truck' = 'jeep'
): THREE.Group {
  const g = new THREE.Group();

  if (style === 'truck') {
    // Commercial West-Coast heavy mirror frame
    addBentTube(
      g,
      [
        [0, 0.24, 0],
        [side * 0.16, 0.26, -0.02],
        [side * 0.18, -0.22, -0.02],
        [0, -0.2, 0],
      ],
      0.012,
      palette.mat_powder_steel,
      14,
      6
    );
    addMesh(
      g,
      createBeveledPanel(0.14, 0.36, 0.045, 0.02, 0.01, 2),
      palette.mat_matte_plastic,
      [side * 0.17, 0.02, -0.02]
    );
    addMesh(
      g,
      new THREE.PlaneGeometry(0.115, 0.31),
      palette.mat_mirror_glass,
      [side * 0.17, 0.02, 0.005]
    );
    // Lower convex blind-spot mirror
    addMesh(
      g,
      createBeveledPanel(0.12, 0.1, 0.035, 0.015, 0.008, 2),
      palette.mat_matte_plastic,
      [side * 0.17, -0.22, -0.02]
    );
  } else if (style === 'car') {
    // Aerodynamic painted car wing mirror
    addMesh(
      g,
      createBeveledPanel(0.05, 0.08, 0.09, 0.01, 0.008, 2),
      palette.mat_matte_plastic,
      [side * 0.02, 0, 0]
    );
    addMesh(
      g,
      createBeveledPanel(0.16, 0.1, 0.085, 0.032, 0.018, 3),
      palette.mat_body_paint,
      [side * 0.12, 0.03, 0.01]
    );
    addMesh(
      g,
      new THREE.PlaneGeometry(0.13, 0.075),
      palette.mat_mirror_glass,
      [side * 0.12, 0.03, 0.055]
    );
  } else {
    // Rugged 4x4 Jeep / Pickup arm-mounted mirror
    addMesh(
      g,
      createBeveledPanel(0.045, 0.12, 0.06, 0.01, 0.008, 2),
      palette.mat_powder_steel,
      [side * 0.015, 0, 0]
    );
    addBentTube(
      g,
      [
        [side * 0.02, 0.02, 0],
        [side * 0.11, 0.04, -0.01],
        [side * 0.15, 0.07, -0.01],
      ],
      0.012,
      palette.mat_powder_steel,
      10,
      6
    );
    addMesh(
      g,
      createBeveledPanel(0.14, 0.19, 0.05, 0.024, 0.012, 2),
      palette.mat_matte_plastic,
      [side * 0.17, 0.12, -0.01]
    );
    addMesh(
      g,
      new THREE.PlaneGeometry(0.11, 0.16),
      palette.mat_mirror_glass,
      [side * 0.17, 0.12, 0.018]
    );
  }

  return g;
}

/**
 * Full-detail 3D off-road spare wheel (for tailgate / roof rack):
 * Profiled LatheGeometry carcass + 18 sculpted 3D shoulder tread lugs + 6-spoke concave rim + beadlock ring + hub.
 */
export function buildDetailedSpareWheel(
  palette: MaterialPalette,
  radius = 0.41,
  width = 0.27
): THREE.Group {
  const g = new THREE.Group();
  const hw = width * 0.5;
  const rRim = radius * 0.54;

  // Profiled tire carcass (revolved around Y, then rotated so axle points along +Z)
  const pts = [
    new THREE.Vector2(rRim, -hw * 0.88),
    new THREE.Vector2(rRim + (radius - rRim) * 0.42, -hw * 1.02),
    new THREE.Vector2(radius * 0.96, -hw * 0.94),
    new THREE.Vector2(radius, -hw * 0.82),
    new THREE.Vector2(radius, hw * 0.82),
    new THREE.Vector2(radius * 0.96, hw * 0.94),
    new THREE.Vector2(rRim + (radius - rRim) * 0.42, hw * 1.02),
    new THREE.Vector2(rRim, hw * 0.88),
  ];
  const tireGeo = new THREE.LatheGeometry(pts, 28);
  tireGeo.rotateX(Math.PI * 0.5);
  addMesh(g, tireGeo, palette.mat_tire);

  // 18 alternating 3D shoulder tread lugs around circumference
  const lugGeo = createBeveledPanel(0.058, 0.036, width * 0.46, 0.008, 0.006, 1);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const zOff = i % 2 === 0 ? width * 0.22 : -width * 0.22;
    addMesh(
      g,
      lugGeo,
      palette.mat_tire,
      [Math.cos(a) * (radius + 0.005), Math.sin(a) * (radius + 0.005), zOff],
      [0, 0, a + Math.PI * 0.5]
    );
  }

  // Wheel barrel
  addMesh(
    g,
    new THREE.CylinderGeometry(rRim * 1.02, rRim * 1.02, width * 0.84, 22),
    palette.mat_powder_steel,
    [0, 0, 0],
    [Math.PI * 0.5, 0, 0]
  );

  // 6 concave tapered alloy spokes
  const spokeGeo = createBeveledPanel(0.048, rRim * 0.84, 0.028, 0.01, 0.006, 1);
  for (let s = 0; s < 6; s++) {
    const a = (s / 6) * Math.PI * 2;
    addMesh(
      g,
      spokeGeo,
      palette.mat_rim_spoke,
      [Math.cos(a) * rRim * 0.48, Math.sin(a) * rRim * 0.48, hw * 0.65],
      [0, 0, a - Math.PI * 0.5]
    );
  }

  // Outer beadlock ring
  addMesh(
    g,
    new THREE.TorusGeometry(rRim * 0.96, 0.022, 8, 24),
    palette.mat_rim_beadlock,
    [0, 0, hw * 0.82]
  );

  // Center hub & 6 lug nuts
  addMesh(
    g,
    new THREE.CylinderGeometry(0.068, 0.082, 0.075, 14),
    palette.mat_brushed_metal,
    [0, 0, hw * 0.78],
    [Math.PI * 0.5, 0, 0]
  );
  const lugNutGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.024, 6);
  lugNutGeo.rotateX(Math.PI * 0.5);
  for (let s = 0; s < 6; s++) {
    const a = (s / 6) * Math.PI * 2 + 0.26;
    addMesh(g, lugNutGeo, palette.mat_chrome, [Math.cos(a) * 0.11, Math.sin(a) * 0.11, hw * 0.78]);
  }

  return g;
}

/**
 * Heavy-duty steel front off-road winch bullbar with brush hoop, wound winch drum,
 * roller fairlead, red/orange recovery shackles, fog pods & optional aux rally spots.
 */
export function buildSteelWinchBullbar(
  palette: MaterialPalette,
  width: number,
  yCenter: number,
  zFront: number,
  style: 'offroad' | 'heavy_truck' | 'vintage' = 'offroad'
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Bumpers_Front';

  if (style === 'vintage') {
    // Classic C-channel stamped steel bumper with tow loops
    addMesh(
      g,
      createBeveledPanel(width, 0.14, 0.12, 0.02, 0.014, 2),
      palette.mat_powder_steel,
      [0, yCenter, zFront]
    );
    for (const sx of [-1, 1]) {
      addMesh(
        g,
        new THREE.TorusGeometry(0.042, 0.012, 8, 14),
        palette.mat_accent,
        [sx * width * 0.3, yCenter - 0.02, zFront - 0.07],
        [0, Math.PI * 0.5, 0]
      );
    }
    return g;
  }

  // Faceted central steel bumper beam
  addMesh(
    g,
    createBeveledPanel(width * 0.64, 0.2, 0.22, 0.025, 0.018, 2),
    palette.mat_powder_steel,
    [0, yCenter, zFront]
  );
  // Swept tapered outer wings
  for (const sx of [-1, 1]) {
    addMesh(
      g,
      createBeveledPanel(width * 0.26, 0.17, 0.19, 0.02, 0.016, 2),
      palette.mat_powder_steel,
      [sx * width * 0.4, yCenter + 0.01, zFront + 0.055],
      [0, -sx * 0.22, 0]
    );
    // Recessed LED fog light pod
    addMesh(
      g,
      new THREE.CylinderGeometry(0.048, 0.052, 0.04, 14),
      palette.mat_chrome,
      [sx * width * 0.36, yCenter + 0.01, zFront - 0.045],
      [Math.PI * 0.5, 0, 0]
    );
    addMesh(
      g,
      new THREE.CylinderGeometry(0.038, 0.038, 0.018, 12),
      sx < 0 ? palette.mat_headlight_l : palette.mat_headlight_r,
      [sx * width * 0.36, yCenter + 0.01, zFront - 0.062],
      [Math.PI * 0.5, 0, 0]
    );
    // D-ring recovery shackle
    addMesh(
      g,
      new THREE.TorusGeometry(0.046, 0.013, 8, 16),
      palette.mat_accent,
      [sx * width * 0.22, yCenter - 0.04, zFront - 0.115],
      [0, Math.PI * 0.5, 0]
    );
  }

  // Integrated electric recovery winch + steel cable drum + chrome roller fairlead
  addMesh(
    g,
    new THREE.CylinderGeometry(0.062, 0.062, 0.28, 16),
    palette.mat_brushed_metal,
    [0, yCenter + 0.075, zFront - 0.01],
    [0, 0, Math.PI * 0.5]
  );
  addMesh(
    g,
    createBeveledPanel(0.24, 0.07, 0.04, 0.01, 0.008, 1),
    palette.mat_chrome,
    [0, yCenter + 0.05, zFront - 0.118]
  );

  // Bent tubular steel brush guard A-bar
  const hoopH = style === 'heavy_truck' ? 0.52 : 0.38;
  addBentTube(
    g,
    [
      [-width * 0.28, yCenter + 0.08, zFront - 0.03],
      [-width * 0.22, yCenter + hoopH, zFront - 0.09],
      [0, yCenter + hoopH + 0.02, zFront - 0.1],
      [width * 0.22, yCenter + hoopH, zFront - 0.09],
      [width * 0.28, yCenter + 0.08, zFront - 0.03],
    ],
    style === 'heavy_truck' ? 0.032 : 0.024,
    palette.mat_powder_steel,
    20,
    8
  );

  // Optional auxiliary bullbar spotlights (toggled live via Bullbar_Aux_Spots)
  const auxSpots = new THREE.Group();
  auxSpots.name = 'Bullbar_Aux_Spots';
  for (const sx of [-1, 1]) {
    addMesh(
      auxSpots,
      new THREE.CylinderGeometry(0.078, 0.064, 0.07, 16),
      palette.mat_powder_steel,
      [sx * 0.21, yCenter + 0.2, zFront - 0.06],
      [Math.PI * 0.5, 0, 0]
    );
    addMesh(
      auxSpots,
      new THREE.CylinderGeometry(0.064, 0.064, 0.018, 14),
      sx < 0 ? palette.mat_headlight_l : palette.mat_headlight_r,
      [sx * 0.21, yCenter + 0.2, zFront - 0.092],
      [Math.PI * 0.5, 0, 0]
    );
  }
  g.add(auxSpots);

  // License plate mounted cleanly below winch fairlead
  addMesh(
    g,
    new THREE.BoxGeometry(0.46, 0.105, 0.016),
    palette.mat_plate,
    [0, yCenter - 0.05, zFront - 0.125],
    [0, Math.PI, 0]
  );

  return g;
}

/**
 * Full underbody ladder chassis frame, crossmembers, solid axles, differential pumpkins,
 * aluminum skid plate, transfer case, muffler & curved stainless exhaust pipe.
 */
export function buildLadderChassisAndDrivetrain(
  palette: MaterialPalette,
  length: number,
  frontZ: number,
  rearZ: number,
  trackHalfW: number,
  railY = -0.14,
  isHeavy = false
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Chassis_Frame';

  const railHalfX = Math.min(0.48, trackHalfW * 0.54);
  const railH = isHeavy ? 0.16 : 0.11;
  const railW = isHeavy ? 0.095 : 0.075;

  // Twin longitudinal C-channel steel frame rails
  for (const sx of [-1, 1]) {
    addMesh(
      g,
      createBeveledPanel(railW, railH, length * 0.88, 0.012, 0.008, 1),
      palette.mat_powder_steel,
      [sx * railHalfX, railY, 0]
    );
  }

  // Structural crossmembers
  const crossZs = [frontZ * 1.12, frontZ * 0.45, 0, rearZ * 0.5, rearZ * 1.12];
  for (const cz of crossZs) {
    addMesh(
      g,
      new THREE.BoxGeometry(railHalfX * 2.02, railH * 0.72, 0.085),
      palette.mat_powder_steel,
      [0, railY, cz]
    );
  }

  // Ribbed brushed-aluminum front sump skid plate
  addMesh(
    g,
    createBeveledPanel(railHalfX * 1.9, 0.035, 0.62, 0.012, 0.008, 1),
    palette.mat_brushed_metal,
    [0, railY - 0.08, frontZ - 0.18],
    [0.34, 0, 0]
  );

  // Solid front & rear axle tubes + offset cast-iron differential housings
  for (const [az, diffX] of [
    [frontZ, 0.18],
    [rearZ, -0.1],
  ] as Array<[number, number]>) {
    addMesh(
      g,
      new THREE.CylinderGeometry(isHeavy ? 0.068 : 0.048, isHeavy ? 0.068 : 0.048, trackHalfW * 1.72, 12),
      palette.mat_powder_steel,
      [0, railY - 0.14, az],
      [0, 0, Math.PI * 0.5]
    );
    addMesh(
      g,
      new THREE.SphereGeometry(isHeavy ? 0.15 : 0.115, 14, 12),
      palette.mat_powder_steel,
      [diffX, railY - 0.14, az]
    );
  }

  // Central transfer case + front/rear driveshafts
  addMesh(
    g,
    createBeveledPanel(0.34, 0.22, 0.44, 0.02, 0.012, 1),
    palette.mat_brushed_metal,
    [0, railY - 0.08, 0.04]
  );
  addMesh(
    g,
    new THREE.CylinderGeometry(0.032, 0.032, Math.abs(frontZ) * 0.92, 10),
    palette.mat_powder_steel,
    [0.09, railY - 0.12, frontZ * 0.52],
    [Math.PI * 0.5, 0, 0.12]
  );
  addMesh(
    g,
    new THREE.CylinderGeometry(0.035, 0.035, Math.abs(rearZ) * 0.92, 10),
    palette.mat_powder_steel,
    [-0.05, railY - 0.12, rearZ * 0.52],
    [Math.PI * 0.5, 0, -0.06]
  );

  // Exhaust muffler + bent stainless tailpipe with chrome tip
  addMesh(
    g,
    new THREE.CylinderGeometry(0.075, 0.075, 0.56, 12),
    palette.mat_brushed_metal,
    [-railHalfX * 0.65, railY - 0.08, rearZ * 0.45],
    [Math.PI * 0.5, 0, 0]
  );
  addBentTube(
    g,
    [
      [-railHalfX * 0.65, railY - 0.08, rearZ * 0.72],
      [-railHalfX * 0.85, railY - 0.04, rearZ * 1.05],
      [-railHalfX * 1.15, railY - 0.1, rearZ * 1.24],
    ],
    0.032,
    palette.mat_chrome,
    14,
    8
  );

  return g;
}

/**
 * True spoked motorcycle wheel with sculpted torus tyre, optional 3D knobby tread lugs,
 * deep alloy rim, 16 crossed wire spokes, cross-drilled brake disc rotor, and hub!
 */
export function buildBikeSpokedWheel(
  palette: MaterialPalette,
  radius: number,
  width: number,
  isFront: boolean,
  knobby: boolean
): THREE.Group {
  const g = new THREE.Group();
  const tubeR = width * 0.48;
  const majorR = radius - tubeR;

  // Sculpted motorcycle tyre torus (lies in YZ plane so axle is X)
  const tyreGeo = new THREE.TorusGeometry(majorR, tubeR, 14, 34);
  tyreGeo.rotateY(Math.PI * 0.5);
  addMesh(g, tyreGeo, palette.mat_tire);

  // Optional 3D off-road knobby tread blocks around circumference
  if (knobby) {
    const knobGeo = new THREE.BoxGeometry(width * 0.44, 0.022, 0.044);
    const knobCount = 24;
    for (let i = 0; i < knobCount; i++) {
      const a = (i / knobCount) * Math.PI * 2;
      const xOff = i % 2 === 0 ? width * 0.16 : -width * 0.16;
      addMesh(
        g,
        knobGeo,
        palette.mat_tire,
        [xOff, Math.cos(a) * (radius + 0.004), Math.sin(a) * (radius + 0.004)],
        [a, 0, 0]
      );
    }
  }

  // Deep alloy / chrome rim hoop
  const rimR = majorR - tubeR * 0.72;
  const rimGeo = new THREE.TorusGeometry(rimR, 0.022, 10, 30);
  rimGeo.rotateY(Math.PI * 0.5);
  addMesh(g, rimGeo, palette.mat_rim_spoke);

  // Inner bead accent strip
  const lipGeo = new THREE.TorusGeometry(rimR + 0.015, 0.008, 6, 28);
  lipGeo.rotateY(Math.PI * 0.5);
  addMesh(g, lipGeo, palette.mat_rim_beadlock);

  // 16 crossed stainless steel wire spokes (alternating flange offsets)
  const spokeLen = rimR * 1.92;
  const spokeGeo = new THREE.CylinderGeometry(0.0045, 0.0045, spokeLen, 5);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI;
    const xFlange = i % 2 === 0 ? 0.022 : -0.022;
    addMesh(g, spokeGeo, palette.mat_chrome, [xFlange, 0, 0], [a, 0, 0]);
  }

  // Center wheel hub
  addMesh(
    g,
    new THREE.CylinderGeometry(0.056, 0.056, width * 0.92, 14),
    palette.mat_brushed_metal,
    [0, 0, 0],
    [0, 0, Math.PI * 0.5]
  );

  // Vented brake rotor disc (left side on front, right side on rear) + rear sprocket
  const rotorR = isFront ? rimR * 0.68 : rimR * 0.54;
  addMesh(
    g,
    new THREE.CylinderGeometry(rotorR, rotorR, 0.012, 20),
    palette.mat_chrome,
    [isFront ? -width * 0.44 : width * 0.44, 0, 0],
    [0, 0, Math.PI * 0.5]
  );
  if (!isFront) {
    // Chain drive sprocket on left rear hub
    addMesh(
      g,
      new THREE.CylinderGeometry(rimR * 0.58, rimR * 0.58, 0.014, 18),
      palette.mat_powder_steel,
      [-width * 0.44, 0, 0],
      [0, 0, Math.PI * 0.5]
    );
  }

  return g;
}

/**
 * Adds recessed body damage scuff strips (initially hidden, toggled when body health < 82%).
 */
export function buildDamageScratchesNode(
  palette: MaterialPalette,
  halfW: number,
  frontZ: number
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'Body_Damage_Scratches';
  addMesh(
    g,
    new THREE.BoxGeometry(0.32, 0.024, 0.012),
    palette.mat_brushed_metal,
    [0.24, 0.66, frontZ - 0.01],
    [0, 0, 0.24]
  );
  addMesh(
    g,
    new THREE.BoxGeometry(0.012, 0.024, 0.55),
    palette.mat_brushed_metal,
    [halfW + 0.01, 0.52, -0.35],
    [0.08, 0, 0]
  );
  addMesh(
    g,
    new THREE.BoxGeometry(0.012, 0.024, 0.48),
    palette.mat_brushed_metal,
    [-halfW - 0.01, 0.48, 0.15],
    [-0.06, 0, 0]
  );
  return g;
}
