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
  createSignTexture,
  createTerrainDetailTexture,
  createTerracottaRoofTexture,
} from '../world/textures';
import { useGameStore } from '../store/useGameStore';

interface VillageValleyWorldProps {
  propsLayout: WorldPropLayout;
}

const PADDY_STALK_COUNT = 260;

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
  const weather = useGameStore((s) => s.weather);
  const timeOfDay = useGameStore((s) => s.timeOfDay);
  const waterMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const puddleMatRef = useRef<THREE.MeshStandardMaterial>(null);

  const isNightOrDusk = timeOfDay < 6.4 || timeOfDay > 17.8;

  // 1. Build 161x161 terrain BufferGeometry matching Rapier heightfield 1:1 + textures
  const {
    terrainGeo,
    terrainTextures,
    roofTex,
    signTextures,
    teaShopSignTex,
    fuelSignTex,
    garageSignTex,
  } = useMemo(() => {
    const geo = new THREE.PlaneGeometry(
      TERRAIN_SIZE,
      TERRAIN_SIZE,
      TERRAIN_SEGMENTS,
      TERRAIN_SEGMENTS
    );
    geo.rotateX(-Math.PI / 2);

    const posAttr = geo.attributes.position as THREE.BufferAttribute;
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

    const textures = createTerrainDetailTexture();
    const roof = createTerracottaRoofTexture();
    const signs = propsLayout.signposts.map((s) => createSignTexture(s.label));

    const teaSign = createSignTexture('MALABAR CHAYAKADA', {
      bg: '#231710',
      accent: '#f59e0b',
      textColor: '#fef3c7',
      sublabel: 'VILLAGE TEA · BANANA FRY · REST STOP',
    });
    const fuelSign = createSignTexture('MALABAR FUELS', {
      bg: '#141e2b',
      accent: '#f97316',
      textColor: '#ffffff',
      sublabel: '24H DIESEL · DRIVE-IN REFUELING',
    });
    const garageSign = createSignTexture('GHATS 4x4 GARAGE', {
      bg: '#181c22',
      accent: '#ea580c',
      textColor: '#f8fafc',
      sublabel: 'CHASSIS REPAIR · SUSPENSION SERVICE',
    });

    return {
      terrainGeo: geo,
      terrainTextures: textures,
      roofTex: roof,
      signTextures: signs,
      teaShopSignTex: teaSign,
      fuelSignTex: fuelSign,
      garageSignTex: garageSign,
    };
  }, [propsLayout.signposts]);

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
  }, [propsLayout]);

  // Dispose geometries & textures cleanly on unmount
  useEffect(() => {
    return () => {
      terrainGeo.dispose();
      terrainTextures.albedoNoise.dispose();
      terrainTextures.bumpMap.dispose();
      roofTex.dispose();
      signTextures.forEach((t) => t.dispose());
      teaShopSignTex.dispose();
      fuelSignTex.dispose();
      garageSignTex.dispose();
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
    roofTex,
    signTextures,
    teaShopSignTex,
    fuelSignTex,
    garageSignTex,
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

  // Subtle creek water & rain puddle sheen animation
  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (waterMatRef.current) {
      waterMatRef.current.roughness = 0.12 + Math.sin(t * 1.8) * 0.03;
    }
    if (puddleMatRef.current) {
      puddleMatRef.current.roughness = weather === 'rain' ? 0.05 : 0.09;
      puddleMatRef.current.opacity = weather === 'rain' ? 0.72 : weather === 'mist' ? 0.52 : 0.24;
    }
  });

  // Wet ground PBR response during monsoon rain
  const terrainRoughness = weather === 'rain' ? 0.34 : weather === 'mist' ? 0.62 : 0.86;
  const terrainMetalness = weather === 'rain' ? 0.12 : 0.04;

  const { teaShop, fuelStation, repairGarage, constructionSite } = propsLayout;

  return (
    <group name="MUD-01-Village-Valley">
      {/* Main Procedural Terrain (12 Physical Surfaces) */}
      <mesh geometry={terrainGeo} receiveShadow>
        <meshStandardMaterial
          vertexColors
          map={terrainTextures.albedoNoise}
          bumpMap={terrainTextures.bumpMap}
          bumpScale={0.16}
          roughness={terrainRoughness}
          metalness={terrainMetalness}
        />
      </mesh>

      {/* Monsoon Creek Water Plane */}
      <mesh position={[0, WATER_LEVEL, -102]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[TERRAIN_SIZE - 40, 74, 1, 1]} />
        <meshStandardMaterial
          ref={waterMatRef}
          color="#21464b"
          roughness={0.12}
          metalness={0.42}
          transparent
          opacity={0.8}
        />
      </mesh>

      {/* Reflective Monsoon Road & Trail Puddles */}
      <group name="Monsoon-Puddles">
        {propsLayout.puddles.map((p, idx) => (
          <mesh
            key={`puddle-${idx}`}
            position={[p.x, p.y, p.z]}
            rotation={[-Math.PI / 2, 0, p.yaw]}
            scale={[p.rx, p.rz, 1]}
            receiveShadow
          >
            <circleGeometry args={[1, 16]} />
            <meshStandardMaterial
              ref={idx === 0 ? puddleMatRef : undefined}
              color="#2b3a40"
              roughness={weather === 'rain' ? 0.05 : 0.09}
              metalness={0.55}
              transparent
              opacity={weather === 'rain' ? 0.72 : weather === 'mist' ? 0.52 : 0.24}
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

      {/* Malabar Fuels Station (Drive-In Refueling Forecourt) */}
      <group
        name="Malabar-Fuels-Station"
        position={[fuelStation.x, fuelStation.y, fuelStation.z]}
        rotation={[0, fuelStation.yaw, 0]}
      >
        {/* Concrete forecourt apron */}
        <mesh position={[0, 0.08, 0]} receiveShadow>
          <boxGeometry args={[12.5, 0.16, 9.5]} />
          <meshStandardMaterial color="#585d64" roughness={0.86} />
        </mesh>
        {/* Central concrete pump island */}
        <mesh position={[0, 0.26, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.65, 0.36, 5.2]} />
          <meshStandardMaterial color="#737880" roughness={0.82} />
        </mesh>
        {/* Twin Diesel Fuel Dispensers */}
        {[-1.35, 1.35].map((pz, i) => (
          <group key={`pump-${i}`} position={[0, 1.25, pz]}>
            <mesh castShadow>
              <boxGeometry args={[0.82, 1.65, 0.62]} />
              <meshStandardMaterial color="#e2e8f0" roughness={0.36} metalness={0.35} />
            </mesh>
            <mesh position={[0, 0.72, 0]}>
              <boxGeometry args={[0.86, 0.28, 0.66]} />
              <meshStandardMaterial color="#ea580c" roughness={0.38} />
            </mesh>
            {/* Lit digital fuel display */}
            <mesh position={[0.42, 0.28, 0]}>
              <boxGeometry args={[0.02, 0.34, 0.44]} />
              <meshStandardMaterial
                color="#0f172a"
                emissive="#38bdf8"
                emissiveIntensity={0.65}
              />
            </mesh>
            <mesh position={[-0.42, 0.28, 0]}>
              <boxGeometry args={[0.02, 0.34, 0.44]} />
              <meshStandardMaterial
                color="#0f172a"
                emissive="#38bdf8"
                emissiveIntensity={0.65}
              />
            </mesh>
          </group>
        ))}
        {/* Canopy Steel Support Columns */}
        {[-2.2, 2.2].map((pz, i) => (
          <mesh key={`col-${i}`} position={[0, 2.45, pz]} castShadow>
            <boxGeometry args={[0.42, 4.6, 0.42]} />
            <meshStandardMaterial color="#1e293b" roughness={0.45} metalness={0.65} />
          </mesh>
        ))}
        {/* Forecourt Overhead Canopy & Illuminated Orange Fascia */}
        <mesh position={[0, 4.85, 0]} castShadow receiveShadow>
          <boxGeometry args={[10.8, 0.65, 7.6]} />
          <meshStandardMaterial color="#1e293b" roughness={0.42} metalness={0.5} />
        </mesh>
        <mesh position={[0, 4.85, 3.84]}>
          <boxGeometry args={[10.9, 0.34, 0.08]} />
          <meshStandardMaterial
            color="#f97316"
            emissive="#f97316"
            emissiveIntensity={isNightOrDusk ? 1.4 : 0.25}
          />
        </mesh>
        <mesh position={[5.44, 4.85, 0]}>
          <boxGeometry args={[0.08, 0.92, 4.8]} />
          <meshStandardMaterial map={fuelSignTex} roughness={0.4} />
        </mesh>
        {isNightOrDusk && (
          <pointLight position={[0, 4.3, 0]} color="#fff5e0" intensity={18} distance={20} decay={2} />
        )}
      </group>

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
        <meshStandardMaterial color="#ffffff" roughness={0.72} side={THREE.DoubleSide} />
      </instancedMesh>
    </group>
  );
}
