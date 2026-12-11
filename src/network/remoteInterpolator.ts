/**
 * MUDLANDS – PHASE 17: REMOTE VEHICLE INTERPOLATION ENGINE
 *
 * Smoothly interpolates remote players' authoritative vehicle snapshots at 60fps
 * without React re-renders, eliminating visible jitter and teleporting even under
 * variable mobile/internet latency and transient packet loss.
 */

import * as THREE from 'three';
import type { NetworkVehicleState } from './multiplayerTypes';

interface BufferedSnapshot {
  receivedAtMs: number;
  state: NetworkVehicleState;
}

export interface InterpolatedRemoteVehicle {
  playerId: string;
  worldX: number;
  y: number;
  worldZ: number;
  quaternion: THREE.Quaternion;
  speedKmh: number;
  steering: number;
  throttle: number;
  brake: number;
  gear: number;
  headlightsOn: boolean;
  highBeamOn: boolean;
  indicators: NetworkVehicleState['indicators'];
  hornActive: boolean;
  damagePct: number;
  wheelSpinAngle: number;
  state: NetworkVehicleState;
}

const _qA = new THREE.Quaternion();
const _qB = new THREE.Quaternion();

class RemoteVehicleInterpolator {
  private readonly buffers = new Map<string, BufferedSnapshot[]>();
  private readonly latest = new Map<string, NetworkVehicleState>();
  private readonly spinAngles = new Map<string, number>();
  private interpolationDelayMs = 110;

  public setAdaptiveDelay(pingMs: number, jitterMs: number): void {
    // Smoothly adapt buffer delay between 90ms (LAN/low ping) and 240ms (jittery mobile)
    const target = Math.max(90, Math.min(240, 85 + jitterMs * 2.2 + pingMs * 0.25));
    this.interpolationDelayMs = this.interpolationDelayMs * 0.85 + target * 0.15;
  }

  public pushSnapshot(state: NetworkVehicleState): void {
    const now = performance.now();
    this.latest.set(state.playerId, state);
    let buf = this.buffers.get(state.playerId);
    if (!buf) {
      buf = [];
      this.buffers.set(state.playerId, buf);
    }
    buf.push({ receivedAtMs: now, state });
    if (buf.length > 24) {
      buf.splice(0, buf.length - 24);
    }
  }

  public removePlayer(playerId: string): void {
    this.buffers.delete(playerId);
    this.latest.delete(playerId);
    this.spinAngles.delete(playerId);
  }

  public clearAll(): void {
    this.buffers.clear();
    this.latest.clear();
    this.spinAngles.clear();
  }

  public getLatestState(playerId: string): NetworkVehicleState | undefined {
    return this.latest.get(playerId);
  }

  public getAllLatest(): NetworkVehicleState[] {
    return Array.from(this.latest.values());
  }

  /**
   * Samples interpolated pose & motion for a remote player at 60fps.
   * Reuses `outQuat` to avoid per-frame allocations.
   */
  public sample(
    playerId: string,
    dt: number,
    outQuat: THREE.Quaternion
  ): InterpolatedRemoteVehicle | null {
    const buf = this.buffers.get(playerId);
    if (!buf || buf.length === 0) return null;

    const now = performance.now();
    const renderTime = now - this.interpolationDelayMs;

    // Trim expired snapshots while keeping at least 2 entries for interpolation
    while (buf.length > 2 && buf[1].receivedAtMs <= renderTime) {
      buf.shift();
    }

    let worldX: number;
    let y: number;
    let worldZ: number;
    let speedKmh: number;
    let steering: number;
    let latestState: NetworkVehicleState;

    if (buf.length >= 2 && buf[0].receivedAtMs <= renderTime && renderTime <= buf[1].receivedAtMs) {
      const a = buf[0];
      const b = buf[1];
      const span = Math.max(1, b.receivedAtMs - a.receivedAtMs);
      const t = Math.max(0, Math.min(1, (renderTime - a.receivedAtMs) / span));

      // Guard against intentional district deploy teleport (> 90m snap instead of streaking across Kerala)
      const jumpDist = Math.hypot(b.state.worldX - a.state.worldX, b.state.worldZ - a.state.worldZ);
      if (jumpDist > 90) {
        worldX = b.state.worldX;
        y = b.state.y;
        worldZ = b.state.worldZ;
        outQuat.set(b.state.qx, b.state.qy, b.state.qz, b.state.qw).normalize();
      } else {
        worldX = a.state.worldX + (b.state.worldX - a.state.worldX) * t;
        y = a.state.y + (b.state.y - a.state.y) * t;
        worldZ = a.state.worldZ + (b.state.worldZ - a.state.worldZ) * t;
        _qA.set(a.state.qx, a.state.qy, a.state.qz, a.state.qw).normalize();
        _qB.set(b.state.qx, b.state.qy, b.state.qz, b.state.qw).normalize();
        outQuat.copy(_qA).slerp(_qB, t);
      }

      speedKmh = a.state.speedKmh + (b.state.speedKmh - a.state.speedKmh) * t;
      steering = a.state.steering + (b.state.steering - a.state.steering) * t;
      latestState = b.state;
    } else {
      // Capped dead-reckoning extrapolation (max 250ms) to bridge brief packet drops smoothly
      const newest = buf[buf.length - 1];
      const extrapSec = Math.max(0, Math.min(0.25, (renderTime - newest.receivedAtMs) / 1000));
      worldX = newest.state.worldX + newest.state.vx * extrapSec;
      y = newest.state.y + newest.state.vy * extrapSec * 0.35;
      worldZ = newest.state.worldZ + newest.state.vz * extrapSec;
      outQuat.set(newest.state.qx, newest.state.qy, newest.state.qz, newest.state.qw).normalize();
      speedKmh = newest.state.speedKmh;
      steering = newest.state.steering;
      latestState = newest.state;
    }

    // Integrate realistic wheel rotation from vehicle speed & gear direction
    const prevSpin = this.spinAngles.get(playerId) ?? 0;
    const speedMs = speedKmh / 3.6;
    const dirSign = latestState.gear < 0 ? -1 : 1;
    const nextSpin = prevSpin - dirSign * (speedMs / 0.42) * dt;
    this.spinAngles.set(playerId, nextSpin);

    return {
      playerId,
      worldX,
      y,
      worldZ,
      quaternion: outQuat,
      speedKmh,
      steering,
      throttle: latestState.throttle,
      brake: latestState.brake,
      gear: latestState.gear,
      headlightsOn: latestState.headlightsOn,
      highBeamOn: latestState.highBeamOn,
      indicators: latestState.indicators,
      hornActive: latestState.hornActive,
      damagePct: latestState.damagePct,
      wheelSpinAngle: nextSpin,
      state: latestState,
    };
  }
}

export const remoteVehicleInterpolator = new RemoteVehicleInterpolator();
