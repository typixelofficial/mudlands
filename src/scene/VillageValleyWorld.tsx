import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import {
  TERRAIN_SEGMENTS,
  TERRAIN_SIZE,
  WATER_LEVEL,
  getTerrainHeight,
  getTerrainVertexColor,
  type WorldPropLayout,
} from '../world/terrain';
import {
  createLateriteWallTextures,
  createMistPlumeTexture,
  createSignTexture,
  createTerrainPBRTextures,
  createTerracottaRoofTexture,
  createWaterRippleNormalMap,
} from '../world/textures';
import { weatherRuntime } from '../world/weatherSystem';
import { getGraphicsPreset } from './graphicsConfig';
import { useGameStore } from '../store/useGameStore';
import { RealisticFuelStation } from './RealisticFuelStation';

interface VillageValleyWorldProps {
  propsLayout: WorldPropLayout;
}

const PADDY_STALK_COUNT = 260;
const TEA_BUSH_COUNT = 128;

export const WATERFALL_ANCHOR: readonly [number, number, number] = [-122, 10, -118];
export const VILLAGE_BUS_STOP_POS: readonly [number, number] = [-11.5, 42.5];

const _dryTerrainTint = new THREE.Color('#ffffff');
const _wetTerrainTint = new THREE.Color('#a49d94');
const _tmpTerrainColor = new THREE.Color();

/**
 * MUD-01: Village Valley — Overhauled Kerala-inspired 3D environment:
 * - 12 physical terrain surfaces with wet monsoon PBR response
 * - Reflective Monsoon Creek + drivable Concrete Bridge & Wooden Plank Bridge
 * - Traditional vernacular Kerala houses (with warm night-glowing windows)
 * - Malabar Chayakada Tea Shop, Malabar Fuels Station, Ghats 4x4 Repair Garage & Construction Zone
 * - Terraced flooded paddy fields with instanced emerald rice clumps
 * - Structured Kerala Rubber Plantation (pale trunks, diagonal tapping grooves & latex cups)
 * - Coconut palms, rainforest canopy, dense tropical banana/fern undergrowth & reflective rain puddles
 */
export function VillageValleyWorld({ propsLayout }: VillageValleyWorldProps) {
  const timeOfDay = useGameStore((s) => s.timeOfDay);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const terrainMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const waterMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const puddleMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const waterfallMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const waterfallMistRef = useRef<THREE.Mesh>(null);
  const teaBushRef = useRef<THREE.InstancedMesh>(null);

  const isNightOrDusk = timeOfDay < 6.5 || timeOfDay > 17.6;

  // 1. Build 161x161 terrain BufferGeometry matching Rapier heightfield 1:1 + PBR textures
  const {
    terrainGeo,
    terrainTextures,
    lateriteTex,
    waterNormalMap,
    puddleNormalMap,
    mistTex,
    roofTex,
    signTextures,
    teaShopSignTex,
    garageSignTex,
    busStopSignTex,
    viewpointSignTex,
  } = useMemo(() => {
    const geo = new THREE.PlaneGeometry(
      TERRAIN_SIZE,
      TERRAIN_SIZE,
      TERRAIN_SEGMENTS,
      TERRAIN_SEGMENTS
    );
    geo.rotateX(-Math.PI / 2);

    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
    // Provide uv2 for Three.js aoMap support
    geo.setAttribute('uv2', new THREE.BufferAttribute(new Float32Array(uvAttr.array), 2));
    const colors = new Float32Array(posAttr.count * 3);

    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);
      const y = getTerrainHeight(x, z);
      posAttr.setY(i, y);

      const [r, g, b] = getTerrainVertexColor(x, z);
      colors[i * 3] = r;
      colors[i * 3 + 1] = g;
      colors[i * 3 + 2] = b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();

    const aniso = getGraphicsPreset(graphicsQuality).anisotropy;
    const textures = createTerrainPBRTextures(48, aniso);
    const laterite = createLateriteWallTextures(Math.min(8, aniso));
    const wNorm = createWaterRippleNormalMap(10, 4);
    const pNorm = createWaterRippleNormalMap(3, 3);
    const mTex = createMistPlumeTexture();
    const roof = createTerracottaRoofTexture();
    const signs = propsLayout.signposts.map((s) => createSignTexture(s.label));

    const teaSign = createSignTexture('MALABAR CHAYAKADA', {
      bg: '#231710',
      accent: '#f59e0b',
      textColor: '#fef3c7',
      sublabel: 'VILLAGE TEA · BANANA FRY · REST STOP',
    });
    const garageSign = createSignTexture('GHATS 4x4 GARAGE', {
      bg: '#181c22',
      accent: '#ea580c',
      textColor: '#f8fafc',
      sublabel: 'CHASSIS REPAIR · SUSPENSION SERVICE',
    });
    const busStopSign = createSignTexture('KAVU BUS STOP', {
      bg: '#133a5e',
      accent: '#facc15',
      textColor: '#f8fafc',
      sublabel: 'KSRTC · KOZHIKODE ↔ WAYANAD GHAT',
    });
    const viewpointSign = createSignTexture('GHATS VIEWPOINT', {
      bg: '#183624',
      accent: '#fbbf24',
      textColor: '#f8fafc',
      sublabel: 'WESTERN GHATS VALLEY OVERLOOK · 740M',
    });

    return {
      terrainGeo: geo,
      terrainTextures: textures,
      lateriteTex: laterite,
      waterNormalMap: wNorm,
      puddleNormalMap: pNorm,
      mistTex: mTex,
      roofTex: roof,
      signTextures: signs,
      teaShopSignTex: teaSign,
      garageSignTex: garageSign,
      busStopSignTex: busStopSign,
      viewpointSignTex: viewpointSign,
    };
  }, [propsLayout.signposts, graphicsQuality]);

  // 2. Sculpted granite boulder geometry
  const boulderGeo = useMemo(() => {
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const bump = 0.82 + 0.28 * Math.sin(vx * 5.2 + vy * 3.7) * Math.cos(vz * 4.4);
      pos.setXYZ(i, vx * bump, vy * bump, vz * bump);
    }
    geo.computeVertexNormals();
    return geo;
  }, []);

  // 3. Instanced Foliage Geometries (Coconut Palms, Rubber Plantation, Canopy Trees, Undergrowth, Paddy Stalks)
  const palmTrunkRef = useRef<THREE.InstancedMesh>(null);
  const palmCrownRef = useRef<THREE.InstancedMesh>(null);
  const rubberTrunkRef = useRef<THREE.InstancedMesh>(null);
  const rubberCupRef = useRef<THREE.InstancedMesh>(null);
  const rubberCrownRef = useRef<THREE.InstancedMesh>(null);
  const canopyTrunkRef = useRef<THREE.InstancedMesh>(null);
  const canopyCrownRef = useRef<THREE.InstancedMesh>(null);
  const undergrowthRef = useRef<THREE.InstancedMesh>(null);
  const paddyStalkRef = useRef<THREE.InstancedMesh>(null);

  const {
    palmTrunkGeo,
    palmCrownGeo,
    rubberTrunkGeo,
    rubberCupGeo,
    rubberCrownGeo,
    canopyTrunkGeo,
    canopyCrownGeo,
    undergrowthGeo,
    paddyStalkGeo,
  } = useMemo(() => {
    // Curved coconut palm trunk
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.28, 3.2, 0.12),
      new THREE.Vector3(0.65, 6.8, 0.22),
      new THREE.Vector3(0.95, 10.2, 0.18),
    ]);
    const pTrunk = new THREE.TubeGeometry(curve, 8, 0.23, 6, false);

    // 8 arching coconut palm fronds
    const frondPositions: number[] = [];
    const frondNormals: number[] = [];
    const frondCount = 8;
    const crownCenter = new THREE.Vector3(0.95, 10.1, 0.18);

    for (let f = 0; f < frondCount; f++) {
      const angle = (f / frondCount) * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);
      const perpX = -sinA;
      const perpZ = cosA;

      const segs = 4;
      const len = 3.7;
      for (let s = 0; s < segs; s++) {
        const t0 = s / segs;
        const t1 = (s + 1) / segs;
        const r0 = t0 * len;
        const r1 = t1 * len;
        const y0 = Math.sin(t0 * Math.PI * 0.72) * 1.18 - t0 * t0 * 1.48;
        const y1 = Math.sin(t1 * Math.PI * 0.72) * 1.18 - t1 * t1 * 1.48;
        const w0 = (1 - t0 * 0.72) * 0.54;
        const w1 = (1 - t1 * 0.86) * 0.48;

        const p0L = [crownCenter.x + cosA * r0 - perpX * w0, crownCenter.y + y0, crownCenter.z + sinA * r0 - perpZ * w0];
        const p0R = [crownCenter.x + cosA * r0 + perpX * w0, crownCenter.y + y0, crownCenter.z + sinA * r0 + perpZ * w0];
        const p1L = [crownCenter.x + cosA * r1 - perpX * w1, crownCenter.y + y1, crownCenter.z + sinA * r1 - perpZ * w1];
        const p1R = [crownCenter.x + cosA * r1 + perpX * w1, crownCenter.y + y1, crownCenter.z + sinA * r1 + perpZ * w1];

        frondPositions.push(...p0L, ...p1L, ...p1R, ...p0L, ...p1R, ...p0R);
        for (let k = 0; k < 6; k++) frondNormals.push(0, 1, 0);
      }
    }
    const pCrown = new THREE.BufferGeometry();
    pCrown.setAttribute('position', new THREE.Float32BufferAttribute(frondPositions, 3));
    pCrown.setAttribute('normal', new THREE.Float32BufferAttribute(frondNormals, 3));
    pCrown.computeVertexNormals();

    // Rubber tree slender pale grey trunk + attached white latex cup + high airy foliage crown
    const rTrunk = new THREE.CylinderGeometry(0.14, 0.24, 6.8, 7);
    rTrunk.translate(0, 3.4, 0);

    const rCup = new THREE.CylinderGeometry(0.11, 0.08, 0.18, 7);
    rCup.translate(0.24, 1.35, 0);

    const rCrown = new THREE.IcosahedronGeometry(2.55, 1);
    rCrown.scale(1.22, 0.76, 1.22);
    rCrown.translate(0, 7.6, 0);

    // Tropical canopy tree trunk & dense rounded dome
    const cTrunk = new THREE.CylinderGeometry(0.18, 0.34, 5.2, 6);
    cTrunk.translate(0, 2.6, 0);

    const cCrown = new THREE.DodecahedronGeometry(2.85, 1);
    cCrown.scale(1.18, 0.84, 1.18);
    cCrown.translate(0, 6.2, 0);

    // Tropical Banana / Fern Undergrowth Cluster (5 broad outward-arching leaves)
    const leafPositions: number[] = [];
    const leafNormals: number[] = [];
    const leaves = 5;
    for (let l = 0; l < leaves; l++) {
      const a = (l / leaves) * Math.PI * 2 + 0.3;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const px = -sa;
      const pz = ca;
      const len = 1.65;
      const segs = 3;
      for (let s = 0; s < segs; s++) {
        const t0 = s / segs;
        const t1 = (s + 1) / segs;
        const r0 = 0.08 + t0 * len;
        const r1 = 0.08 + t1 * len;
        const y0 = 0.25 + Math.sin(t0 * Math.PI * 0.75) * 1.15 - t0 * t0 * 0.45;
        const y1 = 0.25 + Math.sin(t1 * Math.PI * 0.75) * 1.15 - t1 * t1 * 0.45;
        const w0 = 0.14 + Math.sin(t0 * Math.PI) * 0.26;
        const w1 = 0.06 + Math.sin(t1 * Math.PI) * 0.24;

        const q0L = [ca * r0 - px * w0, y0, sa * r0 - pz * w0];
        const q0R = [ca * r0 + px * w0, y0, sa * r0 + pz * w0];
        const q1L = [ca * r1 - px * w1, y1, sa * r1 - pz * w1];
        const q1R = [ca * r1 + px * w1, y1, sa * r1 + pz * w1];

        leafPositions.push(...q0L, ...q1L, ...q1R, ...q0L, ...q1R, ...q0R);
        for (let k = 0; k < 6; k++) leafNormals.push(0, 1, 0);
      }
    }
    const uGeo = new THREE.BufferGeometry();
    uGeo.setAttribute('position', new THREE.Float32BufferAttribute(leafPositions, 3));
    uGeo.setAttribute('normal', new THREE.Float32BufferAttribute(leafNormals, 3));
    uGeo.computeVertexNormals();

    // Terraced Paddy Rice Clump (crossed emerald tufts)
    const stalkPos: number[] = [];
    const stalkNorm: number[] = [];
    for (let b = 0; b < 3; b++) {
      const a = (b / 3) * Math.PI;
      const dx = Math.cos(a) * 0.42;
      const dz = Math.sin(a) * 0.42;
      const p0 = [-dx, 0, -dz];
      const p1 = [dx, 0, dz];
      const p2 = [dx * 1.25, 0.72, dz * 1.25];
      const p3 = [-dx * 1.25, 0.72, -dz * 1.25];
      stalkPos.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
      for (let k = 0; k < 6; k++) stalkNorm.push(0, 1, 0);
    }
    const pStalk = new THREE.BufferGeometry();
    pStalk.setAttribute('position', new THREE.Float32BufferAttribute(stalkPos, 3));
    pStalk.setAttribute('normal', new THREE.Float32BufferAttribute(stalkNorm, 3));
    pStalk.computeVertexNormals();

    return {
      palmTrunkGeo: pTrunk,
      palmCrownGeo: pCrown,
      rubberTrunkGeo: rTrunk,
      rubberCupGeo: rCup,
      rubberCrownGeo: rCrown,
      canopyTrunkGeo: cTrunk,
      canopyCrownGeo: cCrown,
      undergrowthGeo: uGeo,
      paddyStalkGeo: pStalk,
    };
  }, []);

  // Populate all InstancedMesh transforms & natural per-instance color variation once
  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (palmTrunkRef.current && palmCrownRef.current) {
      propsLayout.palms.forEach((p, idx) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.yaw, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        palmTrunkRef.current!.setMatrixAt(idx, dummy.matrix);
        palmCrownRef.current!.setMatrixAt(idx, dummy.matrix);

        const hueShift = ((idx * 17) % 10) * 0.007;
        color.setHSL(0.29 + hueShift, 0.46, 0.25 + ((idx * 7) % 5) * 0.02);
        palmCrownRef.current!.setColorAt(idx, color);
      });
      palmTrunkRef.current.instanceMatrix.needsUpdate = true;
      palmCrownRef.current.instanceMatrix.needsUpdate = true;
      if (palmCrownRef.current.instanceColor) palmCrownRef.current.instanceColor.needsUpdate = true;
      palmTrunkRef.current.computeBoundingSphere();
      palmCrownRef.current.computeBoundingSphere();
    }

    if (rubberTrunkRef.current && rubberCupRef.current && rubberCrownRef.current) {
      propsLayout.rubberTrees.forEach((t, idx) => {
        dummy.position.set(t.x, t.y, t.z);
        dummy.rotation.set(0, t.yaw, 0);
        dummy.scale.set(t.scale, t.scale * (0.95 + ((idx * 5) % 4) * 0.05), t.scale);
        dummy.updateMatrix();
        rubberTrunkRef.current!.setMatrixAt(idx, dummy.matrix);
        rubberCupRef.current!.setMatrixAt(idx, dummy.matrix);
        rubberCrownRef.current!.setMatrixAt(idx, dummy.matrix);

        color.setHSL(0.27 + ((idx * 9) % 7) * 0.008, 0.42, 0.22 + ((idx * 3) % 5) * 0.018);
        rubberCrownRef.current!.setColorAt(idx, color);
      });
      rubberTrunkRef.current.instanceMatrix.needsUpdate = true;
      rubberCupRef.current.instanceMatrix.needsUpdate = true;
      rubberCrownRef.current.instanceMatrix.needsUpdate = true;
      if (rubberCrownRef.current.instanceColor) rubberCrownRef.current.instanceColor.needsUpdate = true;
      rubberTrunkRef.current.computeBoundingSphere();
      rubberCupRef.current.computeBoundingSphere();
      rubberCrownRef.current.computeBoundingSphere();
    }

    if (canopyTrunkRef.current && canopyCrownRef.current) {
      propsLayout.canopyTrees.forEach((t, idx) => {
        dummy.position.set(t.x, t.y, t.z);
        dummy.rotation.set(0, t.yaw, 0);
        dummy.scale.set(t.scale, t.scale * (0.9 + ((idx * 13) % 5) * 0.06), t.scale);
        dummy.updateMatrix();
        canopyTrunkRef.current!.setMatrixAt(idx, dummy.matrix);
        canopyCrownRef.current!.setMatrixAt(idx, dummy.matrix);

        color.setHSL(0.32 + ((idx * 11) % 8) * 0.008, 0.4, 0.19 + ((idx * 5) % 6) * 0.016);
        canopyCrownRef.current!.setColorAt(idx, color);
      });
      canopyTrunkRef.current.instanceMatrix.needsUpdate = true;
      canopyCrownRef.current.instanceMatrix.needsUpdate = true;
      if (canopyCrownRef.current.instanceColor) canopyCrownRef.current.instanceColor.needsUpdate = true;
      canopyTrunkRef.current.computeBoundingSphere();
      canopyCrownRef.current.computeBoundingSphere();
    }

    if (undergrowthRef.current) {
      propsLayout.undergrowth.forEach((u, idx) => {
        dummy.position.set(u.x, u.y, u.z);
        dummy.rotation.set(0, u.yaw, 0);
        dummy.scale.setScalar(u.scale);
        dummy.updateMatrix();
        undergrowthRef.current!.setMatrixAt(idx, dummy.matrix);

        color.setHSL(0.28 + ((idx * 7) % 6) * 0.01, 0.52, 0.24 + ((idx * 5) % 4) * 0.025);
        undergrowthRef.current!.setColorAt(idx, color);
      });
      undergrowthRef.current.instanceMatrix.needsUpdate = true;
      if (undergrowthRef.current.instanceColor) undergrowthRef.current.instanceColor.needsUpdate = true;
      undergrowthRef.current.computeBoundingSphere();
    }

    // Terraced flooded paddy rice stalks around (58, 24)
    if (paddyStalkRef.current) {
      let idx = 0;
      for (let gx = 41; gx <= 75 && idx < PADDY_STALK_COUNT; gx += 2.3) {
        for (let gz = 11; gz <= 37 && idx < PADDY_STALK_COUNT; gz += 2.2) {
          if (Math.hypot((gx - 58) / 18, (gz - 24) / 13) > 0.96) continue;
          const jx = gx + Math.sin(idx * 12.3) * 0.45;
          const jz = gz + Math.cos(idx * 7.1) * 0.45;
          const y = getTerrainHeight(jx, jz);
          dummy.position.set(jx, y - 0.02, jz);
          dummy.rotation.set(0, (idx * 1.7) % (Math.PI * 2), 0);
          dummy.scale.setScalar(0.85 + (idx % 5) * 0.08);
          dummy.updateMatrix();
          paddyStalkRef.current.setMatrixAt(idx, dummy.matrix);

          color.setHSL(0.24 + (idx % 6) * 0.008, 0.62, 0.34 + (idx % 4) * 0.025);
          paddyStalkRef.current.setColorAt(idx, color);
          idx++;
        }
      }
      for (; idx < PADDY_STALK_COUNT; idx++) {
        dummy.position.set(0, -100, 0);
        dummy.scale.setScalar(0.001);
        dummy.updateMatrix();
        paddyStalkRef.current.setMatrixAt(idx, dummy.matrix);
      }
      paddyStalkRef.current.instanceMatrix.needsUpdate = true;
      if (paddyStalkRef.current.instanceColor) paddyStalkRef.current.instanceColor.needsUpdate = true;
      paddyStalkRef.current.computeBoundingSphere();
    }

    // Populate terraced hillside Tea Estate bushes on eastern Western Ghats slope
    if (teaBushRef.current) {
      let idx = 0;
      for (let row = 0; row < 8 && idx < TEA_BUSH_COUNT; row++) {
        for (let c = 0; c < 16 && idx < TEA_BUSH_COUNT; c++) {
          const tx = 104 + c * 3.8 + Math.sin(row * 1.4) * 1.2;
          const tz = -114 + row * 5.2 + Math.cos(c * 0.7) * 1.4;
          const ty = getTerrainHeight(tx, tz);
          dummy.position.set(tx, ty + 0.35, tz);
          dummy.rotation.set(0, ((row * 13 + c * 7) % 10) * 0.3, 0);
          const sx = 2.6 + ((idx * 17) % 5) * 0.25;
          const sy = 0.85 + ((idx * 11) % 4) * 0.12;
          dummy.scale.set(sx, sy, 2.2);
          dummy.updateMatrix();
          teaBushRef.current.setMatrixAt(idx, dummy.matrix);
          color.setHSL(0.285 + ((idx % 5) - 2) * 0.008, 0.52, 0.26 + (idx % 3) * 0.035);
          teaBushRef.current.setColorAt(idx, color);
          idx++;
        }
      }
      teaBushRef.current.instanceMatrix.needsUpdate = true;
      if (teaBushRef.current.instanceColor) teaBushRef.current.instanceColor.needsUpdate = true;
      teaBushRef.current.computeBoundingSphere();
    }
  }, [propsLayout]);

  // Dispose geometries & textures cleanly on unmount
  useEffect(() => {
    return () => {
      terrainGeo.dispose();
      terrainTextures.albedoNoise.dispose();
      terrainTextures.normalMap.dispose();
      terrainTextures.roughnessMap.dispose();
      terrainTextures.aoMap.dispose();
      lateriteTex.map.dispose();
      lateriteTex.normalMap.dispose();
      lateriteTex.roughnessMap.dispose();
      waterNormalMap.dispose();
      puddleNormalMap.dispose();
      mistTex.dispose();
      roofTex.dispose();
      signTextures.forEach((s) => s.dispose());
      teaShopSignTex.dispose();
      garageSignTex.dispose();
      busStopSignTex.dispose();
      viewpointSignTex.dispose();
      boulderGeo.dispose();
      palmTrunkGeo.dispose();
      palmCrownGeo.dispose();
      rubberTrunkGeo.dispose();
      rubberCupGeo.dispose();
      rubberCrownGeo.dispose();
      canopyTrunkGeo.dispose();
      canopyCrownGeo.dispose();
      undergrowthGeo.dispose();
      paddyStalkGeo.dispose();
    };
  }, [
    terrainGeo,
    terrainTextures,
    lateriteTex,
    waterNormalMap,
    puddleNormalMap,
    mistTex,
    roofTex,
    signTextures,
    teaShopSignTex,
    garageSignTex,
    busStopSignTex,
    viewpointSignTex,
    boulderGeo,
    palmTrunkGeo,
    palmCrownGeo,
    rubberTrunkGeo,
    rubberCupGeo,
    rubberCrownGeo,
    canopyTrunkGeo,
    canopyCrownGeo,
    undergrowthGeo,
    paddyStalkGeo,
  ]);

  // Continuous PBR wetness, flowing creek water, puddle reflections & waterfall cascade animation
  useFrame(({ clock }, delta) => {
    const t = clock.getElapsedTime();
    const dt = Math.min(delta, 0.05);
    const w = weatherRuntime;

    if (terrainMatRef.current) {
      // Wet monsoon ground darkens slightly and drops roughness so headlights & sky shimmer in mud ruts
      terrainMatRef.current.roughness = THREE.MathUtils.lerp(0.92, 0.28, w.wetness);
      terrainMatRef.current.metalness = THREE.MathUtils.lerp(0.02, 0.16, w.wetness);
      terrainMatRef.current.envMapIntensity = 0.65 + w.wetness * 1.15;
      _tmpTerrainColor.copy(_dryTerrainTint).lerp(_wetTerrainTint, w.wetness * 0.72);
      terrainMatRef.current.color.copy(_tmpTerrainColor);
    }

    // Animated creek flow & rain ripple agitation
    waterNormalMap.offset.x = (t * 0.055) % 1;
    waterNormalMap.offset.y = (t * 0.022) % 1;
    if (waterMatRef.current) {
      waterMatRef.current.roughness = 0.08 + w.rainIntensity * 0.06 + Math.sin(t * 1.8) * 0.015;
      waterMatRef.current.normalScale.set(
        0.55 + w.rainIntensity * 0.65,
        0.55 + w.rainIntensity * 0.65
      );
    }

    // Road puddle rain ripples & mirror-like headlight specular response
    puddleNormalMap.offset.x = (t * (0.04 + w.rainIntensity * 0.16)) % 1;
    puddleNormalMap.offset.y = -(t * (0.03 + w.rainIntensity * 0.14)) % 1;
    if (puddleMatRef.current) {
      puddleMatRef.current.roughness = THREE.MathUtils.lerp(0.11, 0.03, w.puddleFill);
      puddleMatRef.current.metalness = THREE.MathUtils.lerp(0.45, 0.78, w.puddleFill);
      puddleMatRef.current.opacity = THREE.MathUtils.clamp(0.14 + w.puddleFill * 0.68, 0.12, 0.84);
      puddleMatRef.current.normalScale.set(
        0.18 + w.rainIntensity * 0.65,
        0.18 + w.rainIntensity * 0.65
      );
    }

    // Cascading Western Ghats waterfall animation
    if (waterfallMatRef.current && waterfallMatRef.current.normalMap) {
      waterfallMatRef.current.normalMap.offset.y = (waterfallMatRef.current.normalMap.offset.y + dt * 1.35) % 1;
    }
    if (waterfallMistRef.current) {
      const pulse = 1 + Math.sin(t * 1.9) * 0.12;
      waterfallMistRef.current.scale.set(pulse * 12, pulse * 7.5, 1);
    }
  });

  const { teaShop, fuelStation, repairGarage, constructionSite } = propsLayout;

  // Village roadside streetlight coordinates
  const streetLights = useMemo<Array<[number, number, number]>>(
    () => [
      [-8.5, getTerrainHeight(-8.5, 56), 56],
      [9.5, getTerrainHeight(9.5, 42), 42],
      [-9.5, getTerrainHeight(-9.5, 24), 24],
      [10.5, getTerrainHeight(10.5, 6), 6],
      [-10.5, getTerrainHeight(-10.5, -14), -14],
      [10.0, getTerrainHeight(10.0, -34), -34],
      [-42, getTerrainHeight(-42, 42), 42],
      [34, getTerrainHeight(34, 58), 58],
    ],
    []
  );

  // Mossy Kerala laterite compound wall runs along village verges (well clear of roads)
  const lateriteWalls = useMemo<Array<{ x: number; y: number; z: number; len: number; yaw: number }>>(
    () => [
      { x: -13.5, y: getTerrainHeight(-13.5, 16), z: 16, len: 14, yaw: Math.PI / 2 },
      { x: -13.5, y: getTerrainHeight(-13.5, -4), z: -4, len: 12, yaw: Math.PI / 2 },
      { x: 14.5, y: getTerrainHeight(14.5, 18), z: 18, len: 15, yaw: Math.PI / 2 },
      { x: 14.5, y: getTerrainHeight(14.5, -16), z: -16, len: 13, yaw: Math.PI / 2 },
      { x: -34, y: getTerrainHeight(-34, 30), z: 30, len: 14, yaw: 0.24 },
    ],
    []
  );

  const busStopY = useMemo(
    () => getTerrainHeight(VILLAGE_BUS_STOP_POS[0], VILLAGE_BUS_STOP_POS[1]),
    []
  );
  const viewpointY = useMemo(() => getTerrainHeight(132, -132), []);
  const waterfallBaseY = useMemo(
    () => getTerrainHeight(WATERFALL_ANCHOR[0], WATERFALL_ANCHOR[2]),
    []
  );

  return (
    <group name="MUD-01-Village-Valley">
      {/* Main Procedural Terrain (12 Physical Surfaces + Full PBR Normal / Roughness / AO Maps) */}
      <mesh geometry={terrainGeo} receiveShadow>
        <meshStandardMaterial
          ref={terrainMatRef}
          vertexColors
          map={terrainTextures.albedoNoise}
          normalMap={terrainTextures.normalMap}
          normalScale={new THREE.Vector2(1.15, 1.15)}
          roughnessMap={terrainTextures.roughnessMap}
          aoMap={terrainTextures.aoMap}
          aoMapIntensity={0.62}
          roughness={0.86}
          metalness={0.04}
        />
      </mesh>

      {/* Monsoon Creek Water Plane with Animated Ripple Normals */}
      <mesh position={[0, WATER_LEVEL, -102]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[TERRAIN_SIZE - 40, 74, 1, 1]} />
        <meshStandardMaterial
          ref={waterMatRef}
          color="#1f444a"
          normalMap={waterNormalMap}
          normalScale={new THREE.Vector2(0.7, 0.7)}
          roughness={0.1}
          metalness={0.52}
          envMapIntensity={1.45}
          transparent
          opacity={0.82}
        />
      </mesh>

      {/* Reflective Monsoon Road & Trail Puddles (shared reactive material) */}
      <group name="Monsoon-Puddles">
        {propsLayout.puddles.map((p, idx) => (
          <mesh
            key={`puddle-${idx}`}
            position={[p.x, p.y, p.z]}
            rotation={[-Math.PI / 2, 0, p.yaw]}
            scale={[p.rx, p.rz, 1]}
            receiveShadow
          >
            <circleGeometry args={[1, 18]} />
            <meshStandardMaterial
              ref={idx === 0 ? puddleMatRef : undefined}
              color="#263740"
              normalMap={puddleNormalMap}
              normalScale={new THREE.Vector2(0.3, 0.3)}
              roughness={0.05}
              metalness={0.65}
              envMapIntensity={1.85}
              transparent
              opacity={0.48}
              depthWrite={false}
              polygonOffset
              polygonOffsetFactor={-1}
            />
          </mesh>
        ))}
      </group>

      {/* Terraced Flooded Paddy Fields (East of Village Square: x=58, z=24) */}
      <group name="Kerala-Paddy-Fields">
        <mesh position={[58, 0.99, 24]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[36, 26]} />
          <meshStandardMaterial
            color="#2b4534"
            roughness={0.1}
            metalness={0.42}
            transparent
            opacity={0.62}
          />
        </mesh>
        {/* Low Laterite/Mud Paddy Terrace Bunds */}
        {[
          [58, 1.08, 11, 36, 0.24, 0.75],
          [58, 1.08, 24, 36, 0.22, 0.6],
          [58, 1.08, 37, 36, 0.24, 0.75],
          [40, 1.08, 24, 0.75, 0.24, 26],
          [76, 1.08, 24, 0.75, 0.24, 26],
        ].map(([bx, by, bz, sx, sy, sz], i) => (
          <mesh key={`bund-${i}`} position={[bx, by, bz]} receiveShadow>
            <boxGeometry args={[sx, sy, sz]} />
            <meshStandardMaterial color="#4e3824" roughness={0.92} />
          </mesh>
        ))}
        <instancedMesh
          ref={paddyStalkRef}
          args={[paddyStalkGeo, undefined, PADDY_STALK_COUNT]}
          receiveShadow
        >
          <meshStandardMaterial color="#ffffff" roughness={0.78} side={THREE.DoubleSide} />
        </instancedMesh>
      </group>

      {/* Drivable Concrete Bridge & Wooden Plank Bridge (Matched 1:1 with Rapier Colliders) */}
      <group name="Kerala-Bridges">
        {propsLayout.bridges.map((b) => {
          const isWood = b.kind === 'wooden';
          const plankCount = Math.floor(b.length / 0.55);
          return (
            <group key={b.id} position={[b.x, b.y, b.z]} rotation={[0, b.yaw, 0]}>
              {/* Main Bridge Structural Deck */}
              <mesh position={[0, -0.22, 0]} castShadow receiveShadow>
                <boxGeometry args={[b.width, 0.44, b.length]} />
                <meshStandardMaterial
                  color={isWood ? '#573923' : '#6c7075'}
                  roughness={isWood ? 0.88 : 0.82}
                />
              </mesh>

              {/* Wooden Bridge Individual Plank Ribbing */}
              {isWood &&
                Array.from({ length: plankCount }).map((_, pi) => {
                  const pz = -b.length * 0.48 + (pi / plankCount) * b.length * 0.96;
                  return (
                    <mesh key={`plk-${pi}`} position={[0, 0.015, pz]} receiveShadow>
                      <boxGeometry args={[b.width - 0.35, 0.04, 0.44]} />
                      <meshStandardMaterial
                        color={pi % 2 === 0 ? '#654229' : '#533520'}
                        roughness={0.9}
                      />
                    </mesh>
                  );
                })}

              {/* Approach Ramps at Both Ends */}
              {([-1, 1] as const).map((dir) => (
                <mesh
                  key={`ramp-${dir}`}
                  position={[0, -0.44, dir * (b.length * 0.5 + 3.1)]}
                  rotation={[dir * 0.14, 0, 0]}
                  castShadow
                  receiveShadow
                >
                  <boxGeometry args={[b.width * 0.96, 0.36, 6.8]} />
                  <meshStandardMaterial
                    color={isWood ? '#5a3c26' : '#666b71'}
                    roughness={0.86}
                  />
                </mesh>
              ))}

              {/* Support Piers extending down into Creek Bed */}
              {[-b.length * 0.32, 0, b.length * 0.32].map((pz, pi) =>
                [-b.width * 0.36, b.width * 0.36].map((px, si) => (
                  <mesh key={`pier-${pi}-${si}`} position={[px, -1.75, pz]} castShadow>
                    <cylinderGeometry
                      args={[isWood ? 0.22 : 0.36, isWood ? 0.26 : 0.44, 3.1, 8]}
                    />
                    <meshStandardMaterial
                      color={isWood ? '#3d2818' : '#565b61'}
                      roughness={0.92}
                    />
                  </mesh>
                ))
              )}

              {/* Side Parapet Walls / Wooden Guardrails */}
              {([-1, 1] as const).map((side) => {
                const rx = side * (b.width * 0.5 - 0.18);
                return isWood ? (
                  <group key={`rail-${side}`}>
                    <mesh position={[rx, 0.72, 0]} castShadow>
                      <boxGeometry args={[0.14, 0.12, b.length]} />
                      <meshStandardMaterial color="#4e321e" roughness={0.88} />
                    </mesh>
                    <mesh position={[rx, 0.38, 0]} castShadow>
                      <boxGeometry args={[0.12, 0.1, b.length]} />
                      <meshStandardMaterial color="#4e321e" roughness={0.88} />
                    </mesh>
                    {[-0.46, -0.23, 0, 0.23, 0.46].map((f, fi) => (
                      <mesh key={`post-${fi}`} position={[rx, 0.44, f * b.length]} castShadow>
                        <boxGeometry args={[0.18, 0.88, 0.18]} />
                        <meshStandardMaterial color="#3d2718" roughness={0.9} />
                      </mesh>
                    ))}
                  </group>
                ) : (
                  <group key={`parapet-${side}`}>
                    <mesh position={[rx, 0.48, 0]} castShadow receiveShadow>
                      <boxGeometry args={[0.34, 0.96, b.length]} />
                      <meshStandardMaterial color="#7d8288" roughness={0.84} />
                    </mesh>
                    {/* Kerala PWD black & amber reflective end pillars */}
                    {([-1, 1] as const).map((end) => (
                      <mesh
                        key={`end-${end}`}
                        position={[rx, 0.62, end * (b.length * 0.5 - 0.28)]}
                        castShadow
                      >
                        <boxGeometry args={[0.42, 1.24, 0.46]} />
                        <meshStandardMaterial
                          color="#f59e0b"
                          emissive="#f59e0b"
                          emissiveIntensity={isNightOrDusk ? 0.35 : 0.05}
                          roughness={0.55}
                        />
                      </mesh>
                    ))}
                  </group>
                );
              })}
            </group>
          );
        })}
      </group>

      {/* Creek Ford Guide Posts along parallel river crossing (x ≈ -14) */}
      {[
        [-17.5, -96],
        [-10.5, -96],
        [-17.5, -108],
        [-10.5, -108],
      ].map(([px, pz], idx) => (
        <group key={`ford-post-${idx}`} position={[px, getTerrainHeight(px, pz), pz]}>
          <mesh position={[0, 0.72, 0]} castShadow>
            <cylinderGeometry args={[0.09, 0.11, 1.44, 8]} />
            <meshStandardMaterial color="#d6d3d1" roughness={0.75} />
          </mesh>
          <mesh position={[0, 1.26, 0]}>
            <cylinderGeometry args={[0.1, 0.1, 0.24, 8]} />
            <meshStandardMaterial
              color="#f97316"
              emissive="#f97316"
              emissiveIntensity={isNightOrDusk ? 0.65 : 0.2}
              roughness={0.4}
            />
          </mesh>
        </group>
      ))}

      {/* Kerala Village Tea Shop (Malabar Chayakada) */}
      <group
        name="Malabar-Chayakada"
        position={[teaShop.x, teaShop.y, teaShop.z]}
        rotation={[0, teaShop.yaw, 0]}
      >
        {/* Laterite base */}
        <mesh position={[0, 0.2, 0]} castShadow receiveShadow>
          <boxGeometry args={[5.8, 0.4, 4.6]} />
          <meshStandardMaterial color="#6e3a28" roughness={0.92} />
        </mesh>
        {/* Main booth structure */}
        <mesh position={[0, 1.65, -0.35]} castShadow receiveShadow>
          <boxGeometry args={[5.0, 2.5, 3.4]} />
          <meshStandardMaterial color="#d8d0c1" roughness={0.86} />
        </mesh>
        {/* Teal painted timber serving counter */}
        <mesh position={[0, 1.0, 1.38]} castShadow>
          <boxGeometry args={[4.4, 1.0, 0.55]} />
          <meshStandardMaterial color="#1f4e52" roughness={0.72} />
        </mesh>
        {/* Glass snack cabinet + Brass Tea Samovar Urn */}
        <mesh position={[-1.2, 1.75, 1.38]}>
          <boxGeometry args={[1.1, 0.55, 0.42]} />
          <meshStandardMaterial color="#b4c8d0" roughness={0.18} transparent opacity={0.55} />
        </mesh>
        <mesh position={[1.1, 1.78, 1.38]}>
          <cylinderGeometry args={[0.2, 0.24, 0.58, 12]} />
          <meshStandardMaterial color="#d4a03a" roughness={0.28} metalness={0.85} />
        </mesh>
        {/* Wooden verandah posts & corrugated awning roof */}
        {[-2.35, 2.35].map((px, i) => (
          <mesh key={i} position={[px, 1.6, 1.85]} castShadow>
            <cylinderGeometry args={[0.08, 0.09, 2.5, 8]} />
            <meshStandardMaterial color="#422a1a" roughness={0.8} />
          </mesh>
        ))}
        <mesh position={[0, 3.05, 0.25]} rotation={[0.14, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[6.0, 0.16, 5.2]} />
          <meshStandardMaterial map={roofTex} color="#8f3c24" roughness={0.78} />
        </mesh>
        {/* Tea Shop Signboard */}
        <mesh position={[0, 3.15, 2.62]} castShadow>
          <boxGeometry args={[4.4, 0.9, 0.1]} />
          <meshStandardMaterial map={teaShopSignTex} roughness={0.45} />
        </mesh>
        {/* Wooden roadside customer bench */}
        <mesh position={[0, 0.55, 2.65]} castShadow>
          <boxGeometry args={[2.6, 0.1, 0.42]} />
          <meshStandardMaterial color="#5c3821" roughness={0.84} />
        </mesh>
        {/* Warm hanging village tungsten bulb */}
        <mesh position={[0, 2.65, 1.75]}>
          <sphereGeometry args={[0.1, 10, 10]} />
          <meshStandardMaterial
            color="#fef3c7"
            emissive="#fbbf24"
            emissiveIntensity={isNightOrDusk ? 4.0 : 0.4}
          />
        </mesh>
        {isNightOrDusk && (
          <pointLight position={[0, 2.4, 2.2]} color="#ffbe6b" intensity={10} distance={14} decay={2} />
        )}
      </group>

      {/* Realistic Malabar Fuels Station (Drive-In Refueling Forecourt, Totem Board & Digital Pumps) */}
      <RealisticFuelStation
        position={[fuelStation.x, fuelStation.y, fuelStation.z]}
        yaw={fuelStation.yaw}
        isNightOrDusk={isNightOrDusk}
      />

      {/* Ghats 4x4 Repair Garage (Open Drive-In Service Bay) */}
      <group
        name="Ghats-4x4-Repair-Garage"
        position={[repairGarage.x, repairGarage.y, repairGarage.z]}
        rotation={[0, repairGarage.yaw, 0]}
      >
        {/* Concrete workshop slab */}
        <mesh position={[0, 0.1, 0]} receiveShadow>
          <boxGeometry args={[9.4, 0.2, 7.8]} />
          <meshStandardMaterial color="#54585e" roughness={0.88} />
        </mesh>
        {/* Rear workshop brick wall */}
        <mesh position={[0, 2.1, -3.4]} castShadow receiveShadow>
          <boxGeometry args={[8.8, 4.0, 0.45]} />
          <meshStandardMaterial color="#7d4a36" roughness={0.9} />
        </mesh>
        {/* Steel structural columns */}
        {[
          [-4.2, -3.2],
          [4.2, -3.2],
          [-4.2, 3.2],
          [4.2, 3.2],
        ].map(([cx, cz], i) => (
          <mesh key={`gcol-${i}`} position={[cx, 2.1, cz]} castShadow>
            <boxGeometry args={[0.26, 4.0, 0.26]} />
            <meshStandardMaterial color="#272e38" roughness={0.5} metalness={0.7} />
          </mesh>
        ))}
        {/* Sloped corrugated workshop roof */}
        <mesh position={[0, 4.25, 0]} rotation={[0.09, 0, 0]} castShadow receiveShadow>
          <boxGeometry args={[9.8, 0.18, 8.2]} />
          <meshStandardMaterial color="#3c444d" roughness={0.58} metalness={0.62} />
        </mesh>
        {/* Garage Signboard */}
        <mesh position={[0, 4.15, 3.92]} castShadow>
          <boxGeometry args={[5.8, 1.1, 0.12]} />
          <meshStandardMaterial map={garageSignTex} roughness={0.42} />
        </mesh>
        {/* Rear workbench, red tool chest & stacked spare off-road tires */}
        <mesh position={[-1.8, 0.9, -2.7]} castShadow>
          <boxGeometry args={[3.2, 0.9, 0.85]} />
          <meshStandardMaterial color="#3b2f26" roughness={0.82} />
        </mesh>
        <mesh position={[1.4, 0.72, -2.75]} castShadow>
          <boxGeometry args={[1.1, 1.25, 0.65]} />
          <meshStandardMaterial color="#dc2626" roughness={0.38} metalness={0.5} />
        </mesh>
        {[0, 0.34, 0.68].map((ty, i) => (
          <mesh key={`stire-${i}`} position={[3.1, 0.36 + ty, -2.5]} castShadow>
            <cylinderGeometry args={[0.42, 0.42, 0.3, 14]} />
            <meshStandardMaterial color="#181a1d" roughness={0.94} />
          </mesh>
        ))}
        {isNightOrDusk && (
          <pointLight position={[0, 3.7, 0]} color="#fde68a" intensity={15} distance={18} decay={2} />
        )}
      </group>

      {/* Roadwork & Construction Area (Laterite Bricks, Sand Pile, Concrete Culverts, Barriers) */}
      <group
        name="Road-Construction-Site"
        position={[constructionSite.x, constructionSite.y, constructionSite.z]}
        rotation={[0, constructionSite.yaw, 0]}
      >
        {/* Sand / Aggregate Mound */}
        <mesh position={[-2.6, 0.65, -1.2]} castShadow receiveShadow>
          <coneGeometry args={[2.8, 1.5, 12]} />
          <meshStandardMaterial color="#b38e5e" roughness={0.95} />
        </mesh>
        {/* Laterite Building Block Pallets */}
        <mesh position={[2.4, 0.6, -0.8]} castShadow receiveShadow>
          <boxGeometry args={[2.1, 1.15, 1.6]} />
          <meshStandardMaterial color="#8a4128" roughness={0.93} />
        </mesh>
        {/* Concrete Storm Drainage Culvert Pipes */}
        {[0, 1.35].map((ox, i) => (
          <mesh key={`culv-${i}`} position={[0.2 + ox, 0.56, 2.2]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.56, 0.56, 2.2, 14, 1, true]} />
            <meshStandardMaterial color="#8c9196" roughness={0.88} side={THREE.DoubleSide} />
          </mesh>
        ))}
        {/* Orange & White Road Safety Barriers */}
        {[-3.2, 3.2].map((bx, i) => (
          <group key={`bar-${i}`} position={[bx, 0.52, 3.6]}>
            <mesh castShadow>
              <boxGeometry args={[2.2, 0.48, 0.14]} />
              <meshStandardMaterial color="#f97316" roughness={0.5} />
            </mesh>
            <mesh position={[0, 0, 0.08]}>
              <boxGeometry args={[0.7, 0.46, 0.02]} />
              <meshStandardMaterial color="#f8fafc" roughness={0.5} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Traditional Kerala Village Vernacular Houses (with Warm Glowing Night Windows) */}
      {propsLayout.houses.map((h, i) => (
        <group
          key={`house-${i}`}
          position={[h.x, h.y, h.z]}
          rotation={[0, h.yaw, 0]}
          scale={h.scale}
        >
          <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
            <boxGeometry args={[h.width + 0.5, 0.7, h.depth + 0.5]} />
            <meshStandardMaterial color="#6e3a28" roughness={0.92} />
          </mesh>
          <mesh position={[0, 2.0, -0.35]} castShadow receiveShadow>
            <boxGeometry args={[h.width - 0.3, 2.7, h.depth - 1.1]} />
            <meshStandardMaterial color={h.wallColor} roughness={0.86} />
          </mesh>
          {[-h.width * 0.42, -h.width * 0.14, h.width * 0.14, h.width * 0.42].map((px, pi) => (
            <mesh key={pi} position={[px, 1.9, h.depth * 0.42]} castShadow>
              <cylinderGeometry args={[0.1, 0.12, 2.5, 8]} />
              <meshStandardMaterial color="#4a2e1b" roughness={0.78} />
            </mesh>
          ))}
          <mesh position={[0, 1.75, h.depth * 0.21]}>
            <boxGeometry args={[1.15, 2.1, 0.12]} />
            <meshStandardMaterial color="#3c2212" roughness={0.68} />
          </mesh>
          {/* Windows glow warmly at dusk & night */}
          {[-h.width * 0.28, h.width * 0.28].map((wx, wi) => (
            <mesh key={wi} position={[wx, 2.05, h.depth * 0.21]}>
              <boxGeometry args={[1.05, 1.1, 0.1]} />
              <meshStandardMaterial
                color={isNightOrDusk ? '#fde68a' : '#2a4035'}
                emissive={isNightOrDusk ? '#f59e0b' : '#000000'}
                emissiveIntensity={isNightOrDusk ? 1.55 : 0}
                roughness={0.5}
              />
            </mesh>
          ))}
          <mesh position={[0, 4.25, 0]} rotation={[0, Math.PI / 4, 0]} castShadow receiveShadow>
            <coneGeometry args={[Math.hypot(h.width, h.depth) * 0.62, 2.25, 4]} />
            <meshStandardMaterial map={roofTex} color={h.roofColor} roughness={0.76} />
          </mesh>
        </group>
      ))}

      {/* Granite Boulders & Rock Outcrops */}
      {propsLayout.boulders.map((b, i) => (
        <mesh
          key={`boulder-${i}`}
          geometry={boulderGeo}
          position={[b.x, b.y, b.z]}
          rotation={[0, b.yaw, 0]}
          scale={[b.radiusX, b.radiusY, b.radiusZ]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#595d62" roughness={0.93} metalness={0.05} />
        </mesh>
      ))}

      {/* Trailhead Directional Signposts */}
      {propsLayout.signposts.map((s, i) => (
        <group key={`sign-${i}`} position={[s.x, s.y, s.z]} rotation={[0, s.yaw, 0]}>
          <mesh position={[-0.95, 1.25, 0]} castShadow>
            <cylinderGeometry args={[0.06, 0.07, 2.5, 8]} />
            <meshStandardMaterial color="#2b3038" roughness={0.5} metalness={0.7} />
          </mesh>
          <mesh position={[0.95, 1.25, 0]} castShadow>
            <cylinderGeometry args={[0.06, 0.07, 2.5, 8]} />
            <meshStandardMaterial color="#2b3038" roughness={0.5} metalness={0.7} />
          </mesh>
          <mesh position={[0, 2.05, 0]} castShadow>
            <boxGeometry args={[2.5, 0.65, 0.08]} />
            <meshStandardMaterial map={signTextures[i]} roughness={0.45} metalness={0.25} />
          </mesh>
        </group>
      ))}

      {/* Instanced Coconut Palms */}
      <instancedMesh
        ref={palmTrunkRef}
        args={[palmTrunkGeo, undefined, propsLayout.palms.length]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#6e5842" roughness={0.92} />
      </instancedMesh>
      <instancedMesh
        ref={palmCrownRef}
        args={[palmCrownGeo, undefined, propsLayout.palms.length]}
        castShadow
      >
        <meshStandardMaterial color="#ffffff" roughness={0.76} side={THREE.DoubleSide} />
      </instancedMesh>

      {/* Instanced Kerala Rubber Plantation (Pale Grey Trunks + Latex Cups + High Canopy) */}
      <instancedMesh
        ref={rubberTrunkRef}
        args={[rubberTrunkGeo, undefined, propsLayout.rubberTrees.length]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#968f84" roughness={0.88} />
      </instancedMesh>
      <instancedMesh
        ref={rubberCupRef}
        args={[rubberCupGeo, undefined, propsLayout.rubberTrees.length]}
      >
        <meshStandardMaterial color="#f1f5f9" roughness={0.62} />
      </instancedMesh>
      <instancedMesh
        ref={rubberCrownRef}
        args={[rubberCrownGeo, undefined, propsLayout.rubberTrees.length]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#ffffff" roughness={0.82} />
      </instancedMesh>

      {/* Instanced Rainforest Canopy Trees */}
      <instancedMesh
        ref={canopyTrunkRef}
        args={[canopyTrunkGeo, undefined, propsLayout.canopyTrees.length]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#4c3b2c" roughness={0.94} />
      </instancedMesh>
      <instancedMesh
        ref={canopyCrownRef}
        args={[canopyCrownGeo, undefined, propsLayout.canopyTrees.length]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#ffffff" roughness={0.85} />
      </instancedMesh>

      {/* Instanced Dense Tropical Undergrowth (Banana Plants & Ferns) */}
      <instancedMesh
        ref={undergrowthRef}
        args={[undergrowthGeo, undefined, propsLayout.undergrowth.length]}
        receiveShadow
      >
        <meshStandardMaterial color="#ffffff" roughness={0.68} side={THREE.DoubleSide} />
      </instancedMesh>

      {/* Terraced High-Range Kerala Tea Estate Bushes (Eastern Hillside) */}
      <instancedMesh
        ref={teaBushRef}
        args={[undefined, undefined, TEA_BUSH_COUNT]}
        castShadow
        receiveShadow
      >
        <dodecahedronGeometry args={[0.72, 1]} />
        <meshStandardMaterial color="#ffffff" roughness={0.78} />
      </instancedMesh>

      {/* Authentic Mossy Kerala Laterite Stone Compound Walls along Village Road */}
      <group name="Kerala-Laterite-Walls">
        {lateriteWalls.map((w, i) => (
          <group key={`lwall-${i}`} position={[w.x, w.y, w.z]} rotation={[0, w.yaw, 0]}>
            <mesh position={[0, 0.55, 0]} castShadow receiveShadow>
              <boxGeometry args={[w.len, 1.1, 0.36]} />
              <meshStandardMaterial
                map={lateriteTex.map}
                normalMap={lateriteTex.normalMap}
                normalScale={new THREE.Vector2(1.4, 1.4)}
                roughnessMap={lateriteTex.roughnessMap}
                roughness={0.88}
              />
            </mesh>
            {/* Laterite gate pillars at each end */}
            {[-w.len * 0.5, w.len * 0.5].map((px, pi) => (
              <mesh key={`lpil-${pi}`} position={[px, 0.74, 0]} castShadow receiveShadow>
                <boxGeometry args={[0.52, 1.48, 0.52]} />
                <meshStandardMaterial
                  map={lateriteTex.map}
                  normalMap={lateriteTex.normalMap}
                  roughness={0.86}
                />
              </mesh>
            ))}
          </group>
        ))}
      </group>

      {/* Kerala Village Bus Stop Shelter (Kavu Bus Stop) */}
      <group
        name="Kerala-Village-Bus-Stop"
        position={[VILLAGE_BUS_STOP_POS[0], busStopY, VILLAGE_BUS_STOP_POS[1]]}
        rotation={[0, Math.PI * 0.5, 0]}
      >
        <mesh position={[0, 0.08, 0]} receiveShadow>
          <boxGeometry args={[5.2, 0.16, 2.5]} />
          <meshStandardMaterial color="#787d84" roughness={0.88} />
        </mesh>
        <mesh position={[0, 1.35, -0.95]} castShadow receiveShadow>
          <boxGeometry args={[4.8, 2.5, 0.24]} />
          <meshStandardMaterial color="#e7dec8" roughness={0.82} />
        </mesh>
        <mesh position={[0, 0.55, -0.45]} castShadow>
          <boxGeometry args={[3.9, 0.14, 0.52]} />
          <meshStandardMaterial color="#6b4226" roughness={0.82} />
        </mesh>
        {[-2.2, 2.2].map((cx, ci) => (
          <mesh key={`bspost-${ci}`} position={[cx, 1.35, 0.85]} castShadow>
            <cylinderGeometry args={[0.06, 0.07, 2.5, 8]} />
            <meshStandardMaterial color="#1d4ed8" roughness={0.48} metalness={0.5} />
          </mesh>
        ))}
        <mesh position={[0, 2.68, 0.05]} rotation={[0.1, 0, 0]} castShadow>
          <boxGeometry args={[5.3, 0.14, 2.7]} />
          <meshStandardMaterial color="#1e3a8a" roughness={0.55} metalness={0.35} />
        </mesh>
        <mesh position={[0, 2.75, 1.42]}>
          <boxGeometry args={[3.8, 0.68, 0.08]} />
          <meshStandardMaterial map={busStopSignTex} roughness={0.42} />
        </mesh>
        <mesh position={[0, 2.48, 0.55]}>
          <sphereGeometry args={[0.09, 8, 8]} />
          <meshStandardMaterial
            color="#fef9c3"
            emissive="#fbbf24"
            emissiveIntensity={isNightOrDusk ? 3.5 : 0.25}
          />
        </mesh>
      </group>

      {/* Western Ghats Cascading Cliff Waterfall & Plunge Mist */}
      <group
        name="Western-Ghats-Waterfall"
        position={[WATERFALL_ANCHOR[0], waterfallBaseY, WATERFALL_ANCHOR[2]]}
        rotation={[0, 0.68, 0]}
      >
        {/* Dark wet basalt cliff face behind cascade */}
        <mesh position={[0, 7.5, -1.8]} castShadow receiveShadow>
          <boxGeometry args={[14, 16, 4.2]} />
          <meshStandardMaterial color="#343a40" roughness={0.52} metalness={0.14} />
        </mesh>
        {/* Cascading foamy whitewater sheet */}
        <mesh position={[0, 7.2, 0.5]} rotation={[-0.12, 0, 0]}>
          <planeGeometry args={[5.8, 15.2]} />
          <meshStandardMaterial
            ref={waterfallMatRef}
            color="#d9eef7"
            normalMap={waterNormalMap}
            normalScale={new THREE.Vector2(1.1, 1.8)}
            emissive="#7db2cc"
            emissiveIntensity={0.22}
            roughness={0.16}
            metalness={0.18}
            transparent
            opacity={0.78}
            side={THREE.DoubleSide}
          />
        </mesh>
        {/* Plunge pool & rising spray plume */}
        <mesh position={[0, 0.12, 3.6]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[6.4, 20]} />
          <meshStandardMaterial
            color="#2b5f69"
            roughness={0.08}
            metalness={0.48}
            transparent
            opacity={0.82}
          />
        </mesh>
        <mesh ref={waterfallMistRef} position={[0, 2.6, 2.8]} renderOrder={3}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial
            map={mistTex}
            color="#e2f1f8"
            transparent
            opacity={0.46}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>

      {/* Western Ghats Mountain Viewpoint Overlook (Eastern Ridge) */}
      <group name="Ghats-Mountain-Viewpoint" position={[132, viewpointY, -132]} rotation={[0, -0.78, 0]}>
        <mesh position={[0, 0.15, 0]} receiveShadow>
          <boxGeometry args={[8.5, 0.3, 6.2]} />
          <meshStandardMaterial
            map={lateriteTex.map}
            normalMap={lateriteTex.normalMap}
            roughness={0.86}
          />
        </mesh>
        {/* Timber viewing railing */}
        <mesh position={[0, 1.05, -2.85]} castShadow>
          <boxGeometry args={[8.2, 0.12, 0.12]} />
          <meshStandardMaterial color="#4e321e" roughness={0.85} />
        </mesh>
        {[-3.8, -1.9, 0, 1.9, 3.8].map((rx, ri) => (
          <mesh key={`vpost-${ri}`} position={[rx, 0.65, -2.85]} castShadow>
            <boxGeometry args={[0.14, 1.0, 0.14]} />
            <meshStandardMaterial color="#3c2516" roughness={0.88} />
          </mesh>
        ))}
        {/* Viewpoint info signboard */}
        <mesh position={[-3.0, 1.65, -2.2]} castShadow>
          <boxGeometry args={[2.6, 0.72, 0.1]} />
          <meshStandardMaterial map={viewpointSignTex} roughness={0.4} />
        </mesh>
      </group>

      {/* Warm Dusk & Night Reactive Kerala Village Streetlights */}
      <group name="Kerala-Village-Streetlights">
        {streetLights.map(([sx, sy, sz], i) => (
          <group key={`slight-${i}`} position={[sx, sy, sz]}>
            <mesh position={[0, 3.1, 0]} castShadow>
              <cylinderGeometry args={[0.07, 0.11, 6.2, 7]} />
              <meshStandardMaterial color="#4b5563" roughness={0.62} metalness={0.55} />
            </mesh>
            <mesh position={[sx < 0 ? 0.55 : -0.55, 6.0, 0]} rotation={[0, 0, sx < 0 ? -0.25 : 0.25]}>
              <cylinderGeometry args={[0.04, 0.05, 1.3, 6]} />
              <meshStandardMaterial color="#4b5563" roughness={0.55} metalness={0.6} />
            </mesh>
            <mesh position={[sx < 0 ? 1.1 : -1.1, 6.12, 0]}>
              <boxGeometry args={[0.42, 0.14, 0.24]} />
              <meshStandardMaterial
                color="#fef3c7"
                emissive="#f59e0b"
                emissiveIntensity={isNightOrDusk ? 4.8 : 0.15}
              />
            </mesh>
            {isNightOrDusk && i % 2 === 0 && (
              <pointLight
                position={[sx < 0 ? 1.1 : -1.1, 5.7, 0]}
                color="#ffbe6b"
                intensity={14}
                distance={20}
                decay={2}
              />
            )}
          </group>
        ))}
      </group>
    </group>
  );
}
