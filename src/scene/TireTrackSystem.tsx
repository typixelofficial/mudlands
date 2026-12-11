import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { VehicleFrameState } from '../physics/rapierVehicle';
import { SURFACE_PROFILES } from '../physics/surfacePhysics';
import { getTerrainHeight } from '../world/terrain';
import { weatherRuntime } from '../world/weatherSystem';
import { useGameStore } from '../store/useGameStore';
import { getGraphicsPreset } from './graphicsConfig';

export interface TireTrackHandle {
  recordFromPhysics: (frame: VehicleFrameState) => void;
  clear: () => void;
}

const MAX_TRACK_STAMPS = 680;
const MIN_STAMP_SPACING_SQ = 0.42 * 0.42;

const _dummy = new THREE.Object3D();
const _up = new THREE.Vector3(0, 1, 0);
const _normal = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _right = new THREE.Vector3();
const _rotMat = new THREE.Matrix4();
const _color = new THREE.Color();

/**
 * Instanced ring-buffer off-road tyre track system.
 * Stamps treaded mud/soil/sand/gravel/grass tracks directly onto terrain contours
 * behind each grounded wheel with zero per-frame garbage allocation.
 */
export const TireTrackSystem = forwardRef<TireTrackHandle>(function TireTrackSystem(_, ref) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const trackMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const cursorRef = useRef(0);
  const lastWheelPosRef = useRef<[THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3]>([
    new THREE.Vector3(9999, 0, 9999),
    new THREE.Vector3(9999, 0, 9999),
    new THREE.Vector3(9999, 0, 9999),
    new THREE.Vector3(9999, 0, 9999),
  ]);
  const hasPrevRef = useRef<[boolean, boolean, boolean, boolean]>([false, false, false, false]);

  // Procedural tread-stamp alpha texture so tracks look like authentic lugged mud-terrain ruts
  const trackTex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 64, 128);

    // Subtle continuous rut base
    const grad = ctx.createLinearGradient(0, 0, 64, 0);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.16, 'rgba(255,255,255,0.52)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.38)');
    grad.addColorStop(0.84, 'rgba(255,255,255,0.52)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 128);

    // Staggered off-road lug impressions
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    for (let y = 6; y < 120; y += 22) {
      ctx.fillRect(8, y, 20, 10);
      ctx.fillRect(36, y + 10, 20, 10);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, []);

  useEffect(() => {
    const mesh = meshRef.current;
    if (mesh) {
      _dummy.position.set(0, -200, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      for (let i = 0; i < MAX_TRACK_STAMPS; i++) {
        mesh.setMatrixAt(i, _dummy.matrix);
        mesh.setColorAt(i, _color.set('#3d2514'));
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    return () => {
      trackTex.dispose();
    };
  }, [trackTex]);

  useImperativeHandle(ref, () => ({
    clear() {
      const mesh = meshRef.current;
      if (!mesh) return;
      _dummy.position.set(0, -200, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      for (let i = 0; i < MAX_TRACK_STAMPS; i++) {
        mesh.setMatrixAt(i, _dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      hasPrevRef.current = [false, false, false, false];
    },
    recordFromPhysics(frame: VehicleFrameState) {
      const mesh = meshRef.current;
      if (!mesh || frame.speedMs < 0.25) return;

      const activeBudget = Math.min(
        MAX_TRACK_STAMPS,
        getGraphicsPreset(useGameStore.getState().graphicsQuality).tireTrackMaxStamps
      );
      const wet = weatherRuntime.wetness;
      if (trackMatRef.current) {
        trackMatRef.current.roughness = THREE.MathUtils.lerp(0.86, 0.16, wet);
        trackMatRef.current.metalness = THREE.MathUtils.lerp(0.04, 0.28, wet);
        trackMatRef.current.opacity = THREE.MathUtils.lerp(0.74, 0.88, wet);
      }

      let updated = false;

      for (let i = 0; i < 4; i++) {
        const w = frame.wheels[i];
        const profile = SURFACE_PROFILES[w.surface];
        const leavesWetTrack = profile.leavesTrack || (w.surface === 'wet_asphalt' && wet > 0.45);

        if (!w.isGrounded || !leavesWetTrack) {
          hasPrevRef.current[i] = false;
          continue;
        }

        const prev = lastWheelPosRef.current[i];
        if (!hasPrevRef.current[i]) {
          prev.copy(w.worldContact);
          hasPrevRef.current[i] = true;
          continue;
        }

        const distSq = prev.distanceToSquared(w.worldContact);
        if (distSq < MIN_STAMP_SPACING_SQ) continue;

        // Avoid stamping across teleports/recoveries
        if (distSq > 9.0) {
          prev.copy(w.worldContact);
          continue;
        }

        const segLen = Math.sqrt(distSq);
        const mx = (prev.x + w.worldContact.x) * 0.5;
        const mz = (prev.z + w.worldContact.z) * 0.5;
        const groundY = getTerrainHeight(mx, mz);

        // Skip stamping over elevated bridge decks
        if (Math.abs(w.worldContact.y - groundY) > 0.45) {
          prev.copy(w.worldContact);
          continue;
        }

        // Compute terrain surface normal via central difference
        const hx1 = getTerrainHeight(mx + 0.4, mz);
        const hx0 = getTerrainHeight(mx - 0.4, mz);
        const hz1 = getTerrainHeight(mx, mz + 0.4);
        const hz0 = getTerrainHeight(mx, mz - 0.4);
        _normal.set(hx0 - hx1, 0.8, hz0 - hz1).normalize();

        _dir.subVectors(w.worldContact, prev);
        _dir.y = 0;
        if (_dir.lengthSq() < 0.0001) {
          prev.copy(w.worldContact);
          continue;
        }
        _dir.normalize();
        // Project travel direction onto terrain tangent plane
        _right.crossVectors(_normal, _dir).normalize();
        _dir.crossVectors(_right, _normal).normalize();

        _rotMat.makeBasis(_right, _normal, _dir);

        const idx = cursorRef.current;
        cursorRef.current = (cursorRef.current + 1) % activeBudget;

        _dummy.position.set(mx, groundY + 0.032, mz);
        _dummy.quaternion.setFromRotationMatrix(_rotMat);
        // Width matches 0.31m tyre + slight mud splay when sunk
        const width = 0.32 + w.mudDepth * 0.48;
        _dummy.scale.set(width, 1, Math.min(1.15, segLen * 1.18));
        _dummy.updateMatrix();

        mesh.setMatrixAt(idx, _dummy.matrix);
        _color.set(w.surface === 'wet_asphalt' ? '#1c2026' : profile.trackColorHex);
        // Darken track under high wheel slip, deep mud churn, or soaking rain
        const darken =
          (w.mudDepth > 0.08 || w.slipRatio > 0.35 ? 0.76 : 1.0) * (1 - wet * 0.22);
        _color.multiplyScalar(darken);
        mesh.setColorAt(idx, _color);

        prev.copy(w.worldContact);
        updated = true;
      }

      if (updated) {
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    },
  }));

  // Base plane lies flat on XZ (normal = +Y so makeBasis(right, normal, dir) maps directly)
  const stampGeo = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateX(-Math.PI / 2);
    return g;
  }, []);

  useEffect(() => {
    return () => stampGeo.dispose();
  }, [stampGeo]);

  // Silence unused _up warning cleanly
  void _up;

  return (
    <instancedMesh
      ref={meshRef}
      args={[stampGeo, undefined, MAX_TRACK_STAMPS]}
      frustumCulled={false}
      receiveShadow
      renderOrder={2}
    >
      <meshStandardMaterial
        ref={trackMatRef}
        alphaMap={trackTex}
        transparent
        opacity={0.78}
        roughness={0.85}
        metalness={0.04}
        depthWrite={false}
        polygonOffset
        polygonOffsetFactor={-2}
      />
    </instancedMesh>
  );
});
