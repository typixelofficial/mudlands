import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { WinchAnchorKind, WinchMountPoint, WinchTelemetry } from '../types/game';
import { getTerrainHeight, type WorldPropLayout } from '../world/terrain';

export interface WinchAnchor {
  id: string;
  label: string;
  kind: WinchAnchorKind;
  position: THREE.Vector3;
  isDynamicVehicle?: boolean;
}

export interface RecoveryPostSpec {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
}

const RAW_RECOVERY_POSTS: Array<{ id: string; label: string; x: number; z: number }> = [
  { id: 'post-mud-nw', label: 'Mud Bog NW Recovery Post', x: 40, z: -40 },
  { id: 'post-mud-n', label: 'Mud Bog North Recovery Post', x: 56, z: -28 },
  { id: 'post-mud-se', label: 'Mud Bog SE Recovery Post', x: 72, z: -55 },
  { id: 'post-mud-s', label: 'Mud Bog South Recovery Post', x: 56, z: -68 },
  { id: 'post-creek-s', label: 'Creek Ford South Post', x: -13, z: -88 },
  { id: 'post-creek-n', label: 'Creek Ford North Post', x: 14, z: -116 },
  { id: 'post-quarry-e', label: 'Laterite Quarry Lower Post', x: -62, z: -26 },
  { id: 'post-quarry-w', label: 'Laterite Quarry Upper Post', x: -84, z: -46 },
  { id: 'post-crest-1', label: 'Granite Crest Approach Post', x: -70, z: -122 },
  { id: 'post-crest-2', label: 'Granite Crest Summit Post', x: -82, z: -148 },
  { id: 'post-rubber-w', label: 'Rubber Trail Creek Post', x: 114, z: 12 },
  { id: 'post-rubber-e', label: 'Rubber Estate Grove Post', x: 140, z: 26 },
  { id: 'post-garage', label: 'Ghats Garage Recovery Post', x: 14, z: 24 },
];

export const MUD01_RECOVERY_POSTS: RecoveryPostSpec[] = RAW_RECOVERY_POSTS.map((p) => ({
  ...p,
  y: getTerrainHeight(p.x, p.z),
}));

// Initial parked location for the dynamic towable 4x4 Utility Pickup near the Mud Bog trailhead
export const TOW_VEHICLE_SPAWN = {
  x: 34,
  z: -30,
  yaw: -0.65,
};

export const WINCH_MAX_LENGTH_M = 28;
const WINCH_MIN_LENGTH_M = 2.4;
const WINCH_REEL_SPEED_MS = 3.2;
const WINCH_PAYOUT_SPEED_MS = 4.2;
const WINCH_MAX_PULL_N = 25000;

const FRONT_MOUNT_LOCAL = new THREE.Vector3(0, 0.24, -2.06);
const REAR_MOUNT_LOCAL = new THREE.Vector3(0, 0.16, 2.02);
const TOW_HOOK_LOCAL = new THREE.Vector3(0, 0.28, -1.85);

const _attachWorld = new THREE.Vector3();
const _anchorWorld = new THREE.Vector3();
const _cableDir = new THREE.Vector3();
const _relVel = new THREE.Vector3();
const _force = new THREE.Vector3();
const _towQuat = new THREE.Quaternion();
const _towPos = new THREE.Vector3();
const _towFwd = new THREE.Vector3();
const _towRight = new THREE.Vector3();
const _towVel = new THREE.Vector3();
const _vehForward = new THREE.Vector3();
const _toAnchor = new THREE.Vector3();

/**
 * Phase 12 Physical Winch, Recovery Anchor Network & Dynamic Towable 4x4 Pickup Controller.
 * Applies genuine Rapier3D cable pulling forces at exact bumper/hitch points and supports
 * true vehicle-to-vehicle towing with equal & opposite Newton-3rd-law forces.
 */
export class WinchController {
  private anchors: WinchAnchor[] = [];
  private attachedAnchor: WinchAnchor | null = null;
  private cycleCursor = 0;

  public mount: WinchMountPoint = 'front';
  public cableLengthM = 0;
  public currentDistM = 0;
  public tensionN = 0;
  public reeling = false;
  public payingOut = false;

  // Dynamic towable second vehicle (Stranded 4x4 Utility Pickup)
  public towBody: RAPIER.RigidBody | null = null;
  public readonly towPosition = new THREE.Vector3(
    TOW_VEHICLE_SPAWN.x,
    getTerrainHeight(TOW_VEHICLE_SPAWN.x, TOW_VEHICLE_SPAWN.z) + 0.85,
    TOW_VEHICLE_SPAWN.z
  );
  public readonly towQuaternion = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    TOW_VEHICLE_SPAWN.yaw
  );
  private towAnchor!: WinchAnchor;

  public readonly vehicleAttachWorld = new THREE.Vector3();
  private nearestCandidate: { anchor: WinchAnchor; dist: number } | null = null;
  private nearbyCount = 0;

  initWorldAnchors(world: RAPIER.World, props: WorldPropLayout): void {
    this.anchors = [];

    // 1. Dedicated steel off-road recovery posts around MUD-01
    for (const post of MUD01_RECOVERY_POSTS) {
      this.anchors.push({
        id: post.id,
        label: post.label,
        kind: 'recovery_post',
        position: new THREE.Vector3(post.x, post.y + 1.05, post.z),
      });
    }

    // 2. Dynamic Towable Stranded 4x4 Pickup (real Rapier rigidbody for vehicle-to-vehicle towing!)
    const tx = TOW_VEHICLE_SPAWN.x;
    const tz = TOW_VEHICLE_SPAWN.z;
    const ty = getTerrainHeight(tx, tz) + 0.88;
    const tq = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      TOW_VEHICLE_SPAWN.yaw
    );
    const rbDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(tx, ty, tz)
      .setRotation({ x: tq.x, y: tq.y, z: tq.z, w: tq.w })
      .setLinearDamping(0.35)
      .setAngularDamping(1.1)
      .setCanSleep(false);
    this.towBody = world.createRigidBody(rbDesc);

    const colDesc = RAPIER.ColliderDesc.roundCuboid(0.84, 0.45, 1.85, 0.14)
      .setTranslation(0, 0.35, 0)
      .setDensity(0.01)
      .setFriction(0.28)
      .setRestitution(0.05);
    world.createCollider(colDesc, this.towBody);

    // 1150 kg realistic towable utility pickup mass
    this.towBody.setAdditionalMassProperties(
      1150,
      { x: 0, y: -0.15, z: 0 },
      { x: 950, y: 1200, z: 420 },
      { x: 0, y: 0, z: 0, w: 1 },
      true
    );

    this.towPosition.set(tx, ty, tz);
    this.towQuaternion.copy(tq);
    this.towAnchor = {
      id: 'tow-pickup-01',
      label: 'Stranded 4x4 Pickup (Tow)',
      kind: 'vehicle',
      position: new THREE.Vector3(tx, ty + 0.35, tz),
      isDynamicVehicle: true,
    };
    this.anchors.push(this.towAnchor);

    // 3. Bridge pylons
    props.bridges.forEach((b, idx) => {
      this.anchors.push({
        id: `bridge-${idx}`,
        label: idx === 0 ? 'Concrete Bridge Anchor' : 'Timber Bridge Post',
        kind: 'bridge',
        position: new THREE.Vector3(b.x + b.width * 0.45, b.y + 0.45, b.z),
      });
    });

    // 4. Natural trees & granite boulders within playable region
    props.palms.forEach((p, idx) => {
      if (Math.abs(p.x) > 195 || Math.abs(p.z) > 195) return;
      this.anchors.push({
        id: `palm-${idx}`,
        label: 'Coconut Palm Trunk',
        kind: 'tree',
        position: new THREE.Vector3(p.x, p.y + 1.1, p.z),
      });
    });
    props.canopyTrees.forEach((t, idx) => {
      if (Math.abs(t.x) > 195 || Math.abs(t.z) > 195) return;
      this.anchors.push({
        id: `tree-${idx}`,
        label: 'Banyan / Teak Trunk',
        kind: 'tree',
        position: new THREE.Vector3(t.x, t.y + 1.1, t.z),
      });
    });
    props.rubberTrees.forEach((rt, idx) => {
      this.anchors.push({
        id: `rubber-${idx}`,
        label: 'Rubber Tree Trunk',
        kind: 'tree',
        position: new THREE.Vector3(rt.x, rt.y + 1.05, rt.z),
      });
    });
    props.boulders.forEach((b, idx) => {
      const avgR = (b.radiusX + b.radiusY + b.radiusZ) / 3;
      if (avgR < 0.85) return;
      this.anchors.push({
        id: `boulder-${idx}`,
        label: 'Granite Boulder',
        kind: 'boulder',
        position: new THREE.Vector3(b.x, b.y + b.radiusY * 0.65, b.z),
      });
    });
  }

  private getAttachWorld(chassisPos: THREE.Vector3, chassisQuat: THREE.Quaternion, out: THREE.Vector3): THREE.Vector3 {
    const local = this.mount === 'front' ? FRONT_MOUNT_LOCAL : REAR_MOUNT_LOCAL;
    return out.copy(local).applyQuaternion(chassisQuat).add(chassisPos);
  }

  private updateDynamicTowAnchorPos(): void {
    if (!this.towBody || !this.towAnchor) return;
    const t = this.towBody.translation();
    const r = this.towBody.rotation();
    this.towPosition.set(t.x, t.y, t.z);
    this.towQuaternion.set(r.x, r.y, r.z, r.w);
    this.towAnchor.position.copy(TOW_HOOK_LOCAL).applyQuaternion(this.towQuaternion).add(this.towPosition);
  }

  private getCandidates(
    chassisPos: THREE.Vector3,
    chassisQuat: THREE.Quaternion
  ): Array<{ anchor: WinchAnchor; dist: number; score: number }> {
    this.updateDynamicTowAnchorPos();
    const attach = this.getAttachWorld(chassisPos, chassisQuat, _attachWorld);
    _vehForward.set(0, 0, this.mount === 'front' ? -1 : 1).applyQuaternion(chassisQuat).normalize();

    const list: Array<{ anchor: WinchAnchor; dist: number; score: number }> = [];
    for (const anchor of this.anchors) {
      const dist = attach.distanceTo(anchor.position);
      if (dist < 1.8 || dist > WINCH_MAX_LENGTH_M) continue;
      _toAnchor.copy(anchor.position).sub(attach).divideScalar(dist);
      const align = _toAnchor.dot(_vehForward); // +1 straight ahead of mount, -1 behind
      const priorityBonus =
        anchor.kind === 'vehicle'
          ? -5.0
          : anchor.kind === 'recovery_post'
            ? -3.5
            : 0;
      const alignPenalty = align < -0.15 ? 8.0 : (1 - align) * 4.5;
      list.push({ anchor, dist, score: dist + alignPenalty + priorityBonus });
    }
    list.sort((a, b) => a.score - b.score);
    return list;
  }

  public attachNearest(chassisPos: THREE.Vector3, chassisQuat: THREE.Quaternion): boolean {
    const candidates = this.getCandidates(chassisPos, chassisQuat);
    if (candidates.length === 0) return false;
    this.cycleCursor = 0;
    const chosen = candidates[0];
    this.attachedAnchor = chosen.anchor;
    this.cableLengthM = chosen.dist;
    this.currentDistM = chosen.dist;
    this.tensionN = 0;
    return true;
  }

  public attachById(anchorId: string, chassisPos: THREE.Vector3, chassisQuat: THREE.Quaternion): boolean {
    this.updateDynamicTowAnchorPos();
    const found = this.anchors.find((a) => a.id === anchorId);
    if (!found) return false;
    const attach = this.getAttachWorld(chassisPos, chassisQuat, _attachWorld);
    const dist = attach.distanceTo(found.position);
    if (dist > WINCH_MAX_LENGTH_M) return false;
    this.attachedAnchor = found;
    this.cableLengthM = dist;
    this.currentDistM = dist;
    this.tensionN = 0;
    return true;
  }

  public toggleAttach(chassisPos: THREE.Vector3, chassisQuat: THREE.Quaternion): boolean {
    if (this.attachedAnchor) {
      this.detach();
      return false;
    }
    return this.attachNearest(chassisPos, chassisQuat);
  }

  public cycleAnchor(chassisPos: THREE.Vector3, chassisQuat: THREE.Quaternion): boolean {
    const candidates = this.getCandidates(chassisPos, chassisQuat);
    if (candidates.length === 0) return false;
    this.cycleCursor = (this.cycleCursor + 1) % candidates.length;
    const chosen = candidates[this.cycleCursor];
    this.attachedAnchor = chosen.anchor;
    this.cableLengthM = chosen.dist;
    this.currentDistM = chosen.dist;
    this.tensionN = 0;
    return true;
  }

  public setMount(mount: WinchMountPoint): void {
    if (this.mount !== mount) {
      this.mount = mount;
      if (this.attachedAnchor) {
        this.detach();
      }
    }
  }

  public detach(): void {
    this.attachedAnchor = null;
    this.cableLengthM = 0;
    this.currentDistM = 0;
    this.tensionN = 0;
    this.reeling = false;
    this.payingOut = false;
  }

  public step(params: {
    dt: number;
    chassisBody: RAPIER.RigidBody;
    chassisPos: THREE.Vector3;
    chassisQuat: THREE.Quaternion;
    chassisVel: THREE.Vector3;
    reelIn: boolean;
    payOut: boolean;
  }): void {
    const { dt, chassisBody, chassisPos, chassisQuat, chassisVel, reelIn, payOut } = params;

    this.reeling = Boolean(this.attachedAnchor && reelIn);
    this.payingOut = Boolean(this.attachedAnchor && payOut);

    // 1. Keep dynamic towable pickup grounded cleanly with natural rolling drag & lateral wheel stability
    if (this.towBody) {
      this.towBody.resetForces(true);
      this.towBody.resetTorques(true);
      const t = this.towBody.translation();
      const r = this.towBody.rotation();
      const lv = this.towBody.linvel();
      _towPos.set(t.x, t.y, t.z);
      _towQuat.set(r.x, r.y, r.z, r.w);
      _towVel.set(lv.x, lv.y, lv.z);
      _towFwd.set(0, 0, -1).applyQuaternion(_towQuat);
      _towRight.set(1, 0, 0).applyQuaternion(_towQuat);

      // Gentle wheel-style lateral stabilization & rolling resistance so towed pickup tracks naturally
      const groundY = getTerrainHeight(t.x, t.z);
      const nearGround = t.y - groundY < 1.5;
      if (nearGround) {
        const vLat = _towVel.dot(_towRight);
        const vLong = _towVel.dot(_towFwd);
        const latF = THREE.MathUtils.clamp(-vLat * 5200, -9000, 9000);
        const rollDrag = Math.abs(vLong) > 0.05 ? -Math.sign(vLong) * (420 + Math.abs(vLong) * 180) : -vLong * 2200;
        _force.copy(_towRight).multiplyScalar(latF).addScaledVector(_towFwd, rollDrag);
        this.towBody.addForce({ x: _force.x, y: 0, z: _force.z }, true);
      }
    }

    this.updateDynamicTowAnchorPos();
    this.getAttachWorld(chassisPos, chassisQuat, this.vehicleAttachWorld);

    // Refresh nearest candidate summary for HUD prompt
    const candidates = this.getCandidates(chassisPos, chassisQuat);
    this.nearbyCount = candidates.length;
    this.nearestCandidate = candidates.length > 0 ? { anchor: candidates[0].anchor, dist: candidates[0].dist } : null;

    if (!this.attachedAnchor) {
      this.tensionN = 0;
      this.currentDistM = 0;
      return;
    }

    _anchorWorld.copy(this.attachedAnchor.position);
    _cableDir.copy(_anchorWorld).sub(this.vehicleAttachWorld);
    const dist = _cableDir.length();
    this.currentDistM = dist;

    // Auto-detach only if stretched absurdly beyond cable reel capacity
    if (dist > WINCH_MAX_LENGTH_M + 4.5 || dist < 0.4) {
      this.detach();
      return;
    }

    _cableDir.divideScalar(dist);

    // Adjust target cable length from player Reel In / Pay Out controls
    if (reelIn) {
      this.cableLengthM = Math.max(
        WINCH_MIN_LENGTH_M,
        Math.min(this.cableLengthM, dist) - WINCH_REEL_SPEED_MS * dt
      );
    } else if (payOut) {
      this.cableLengthM = Math.min(WINCH_MAX_LENGTH_M, this.cableLengthM + WINCH_PAYOUT_SPEED_MS * dt);
    }

    // Compute genuine steel-cable spring-damper pulling tension
    const stretch = dist - this.cableLengthM;
    let pullMagnitude = 0;

    if (stretch > 0 || reelIn) {
      // Relative velocity along cable axis (positive = moving away from anchor)
      _relVel.copy(chassisVel);
      if (this.attachedAnchor.isDynamicVehicle && this.towBody) {
        const tlv = this.towBody.linvel();
        _relVel.x -= tlv.x;
        _relVel.y -= tlv.y;
        _relVel.z -= tlv.z;
      }
      const awaySpeed = -_relVel.dot(_cableDir);

      const springPull = Math.max(0, stretch) * 26000;
      const activeMotorPull = reelIn ? 14500 : 0;
      const dampingPull = awaySpeed > 0 ? awaySpeed * 3200 : awaySpeed * 900;
      pullMagnitude = THREE.MathUtils.clamp(springPull + activeMotorPull + dampingPull, 0, WINCH_MAX_PULL_N);
    }

    this.tensionN = pullMagnitude;

    if (pullMagnitude > 10) {
      _force.copy(_cableDir).multiplyScalar(pullMagnitude);
      chassisBody.addForceAtPoint(
        { x: _force.x, y: _force.y, z: _force.z },
        {
          x: this.vehicleAttachWorld.x,
          y: this.vehicleAttachWorld.y,
          z: this.vehicleAttachWorld.z,
        },
        true
      );

      // Equal & opposite Newton's 3rd Law towing force on the dynamic Stranded 4x4 Pickup!
      if (this.attachedAnchor.isDynamicVehicle && this.towBody) {
        this.towBody.addForceAtPoint(
          { x: -_force.x, y: -_force.y * 0.5, z: -_force.z },
          { x: _anchorWorld.x, y: _anchorWorld.y, z: _anchorWorld.z },
          true
        );
      }
    }
  }

  public getTelemetry(): WinchTelemetry {
    return {
      attached: Boolean(this.attachedAnchor),
      mount: this.mount,
      anchorId: this.attachedAnchor?.id ?? null,
      anchorLabel: this.attachedAnchor?.label ?? null,
      anchorKind: this.attachedAnchor?.kind ?? null,
      anchorPos: this.attachedAnchor
        ? [
            this.attachedAnchor.position.x,
            this.attachedAnchor.position.y,
            this.attachedAnchor.position.z,
          ]
        : null,
      vehicleAttachPos: [
        this.vehicleAttachWorld.x,
        this.vehicleAttachWorld.y,
        this.vehicleAttachWorld.z,
      ],
      cableLengthM: Math.round(this.cableLengthM * 10) / 10,
      currentDistM: Math.round(this.currentDistM * 10) / 10,
      maxLengthM: WINCH_MAX_LENGTH_M,
      tensionN: Math.round(this.tensionN),
      reeling: this.reeling,
      payingOut: this.payingOut,
      nearbyAnchorCount: this.nearbyCount,
      nearestAnchorLabel: this.nearestCandidate?.anchor.label ?? null,
      nearestAnchorDistM: this.nearestCandidate
        ? Math.round(this.nearestCandidate.dist * 10) / 10
        : null,
      nearestAnchorPos: this.nearestCandidate
        ? [
            this.nearestCandidate.anchor.position.x,
            this.nearestCandidate.anchor.position.y,
            this.nearestCandidate.anchor.position.z,
          ]
        : null,
    };
  }
}
