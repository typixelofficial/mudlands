import type { SignalLightColor } from '../types/game';
import { getActiveEconomyConfig } from '../economy/economyConfig';

export interface TrafficSignalIntersection {
  id: string;
  name: string;
  x: number;
  z: number;
  /** Length of green phase per axis (seconds) */
  greenSec: number;
  /** Length of yellow transition (seconds) */
  yellowSec: number;
  /** Brief all-red clearance phase (seconds) */
  allRedSec: number;
  /** Phase offset so intersections cascade naturally */
  phaseOffsetSec: number;
  /** Distance from intersection center to white stop line */
  stopLineOffsetM: number;
  /** Configurable fine for red-light violation */
  fineInr: number;
  /** Major road label */
  roadLabel: string;
}

export const TRAFFIC_SIGNALS: TrafficSignalIntersection[] = [
  {
    id: 'sig-nh-west',
    name: 'NH-66 West Market Junction',
    x: -64,
    z: 68,
    greenSec: 12,
    yellowSec: 3,
    allRedSec: 1.5,
    phaseOffsetSec: 0,
    stopLineOffsetM: 9.2,
    fineInr: 500,
    roadLabel: 'NH-66 × Market Road',
  },
  {
    id: 'sig-nh-central',
    name: 'NH-66 & SH-17 Central Junction',
    x: 0,
    z: 68,
    greenSec: 14,
    yellowSec: 3,
    allRedSec: 1.5,
    phaseOffsetSec: 7,
    stopLineOffsetM: 9.8,
    fineInr: 500,
    roadLabel: 'NH-66 × SH-17 Highway',
  },
  {
    id: 'sig-nh-east',
    name: 'NH-66 East Plantation Junction',
    x: 126,
    z: 68,
    greenSec: 11,
    yellowSec: 3,
    allRedSec: 1.5,
    phaseOffsetSec: 14,
    stopLineOffsetM: 9.2,
    fineInr: 500,
    roadLabel: 'NH-66 × Plantation Link',
  },
  {
    id: 'sig-village-sq',
    name: 'Kavu Village Square Signal',
    x: 0,
    z: 12,
    greenSec: 11,
    yellowSec: 2.8,
    allRedSec: 1.2,
    phaseOffsetSec: 4,
    stopLineOffsetM: 7.4,
    fineInr: 500,
    roadLabel: 'SH-17 × Village Square',
  },
  {
    id: 'sig-bridge-south',
    name: 'Monsoon Creek Bridge Signal',
    x: 8,
    z: -84,
    greenSec: 10,
    yellowSec: 2.5,
    allRedSec: 1.5,
    phaseOffsetSec: 10,
    stopLineOffsetM: 7.2,
    fineInr: 500,
    roadLabel: 'Village Road × River-Side',
  },
];

export interface EvaluatedSignalState {
  signal: TrafficSignalIntersection;
  ewLight: SignalLightColor;
  nsLight: SignalLightColor;
  ewRemainingSec: number;
  nsRemainingSec: number;
}

export function evaluateTrafficSignal(
  signal: TrafficSignalIntersection,
  elapsedSec: number
): EvaluatedSignalState {
  const halfCycle = signal.greenSec + signal.yellowSec + signal.allRedSec;
  const fullCycle = halfCycle * 2;
  const t = (((elapsedSec + signal.phaseOffsetSec) % fullCycle) + fullCycle) % fullCycle;

  // First half: East-West gets Green -> Yellow -> All-Red; North-South is Red
  if (t < signal.greenSec) {
    return {
      signal,
      ewLight: 'green',
      nsLight: 'red',
      ewRemainingSec: signal.greenSec - t,
      nsRemainingSec: halfCycle - t,
    };
  }
  if (t < signal.greenSec + signal.yellowSec) {
    return {
      signal,
      ewLight: 'yellow',
      nsLight: 'red',
      ewRemainingSec: signal.greenSec + signal.yellowSec - t,
      nsRemainingSec: halfCycle - t,
    };
  }
  if (t < halfCycle) {
    return {
      signal,
      ewLight: 'red',
      nsLight: 'red',
      ewRemainingSec: fullCycle - t,
      nsRemainingSec: halfCycle - t,
    };
  }

  // Second half: North-South gets Green -> Yellow -> All-Red; East-West is Red
  const t2 = t - halfCycle;
  if (t2 < signal.greenSec) {
    return {
      signal,
      ewLight: 'red',
      nsLight: 'green',
      ewRemainingSec: halfCycle - t2,
      nsRemainingSec: signal.greenSec - t2,
    };
  }
  if (t2 < signal.greenSec + signal.yellowSec) {
    return {
      signal,
      ewLight: 'red',
      nsLight: 'yellow',
      ewRemainingSec: halfCycle - t2,
      nsRemainingSec: signal.greenSec + signal.yellowSec - t2,
    };
  }
  return {
    signal,
    ewLight: 'red',
    nsLight: 'red',
    ewRemainingSec: halfCycle - t2,
    nsRemainingSec: fullCycle - t2,
  };
}

export function evaluateAllTrafficSignals(elapsedSec: number): EvaluatedSignalState[] {
  return TRAFFIC_SIGNALS.map((sig) => evaluateTrafficSignal(sig, elapsedSec));
}

export interface SignalApproachStatus {
  signalId: string;
  intersectionName: string;
  light: SignalLightColor;
  distanceM: number;
  remainingSec: number;
  axis: 'ew' | 'ns';
}

export interface RedLightViolationCheckResult {
  violated: boolean;
  signal: TrafficSignalIntersection | null;
}

/**
 * Finds the closest traffic signal ahead of the player and detects real red-light stop-line crossings.
 */
export function checkPlayerTrafficSignal(
  prevX: number,
  prevZ: number,
  currX: number,
  currZ: number,
  forwardX: number,
  forwardZ: number,
  speedKmh: number,
  evaluatedSignals: EvaluatedSignalState[],
  cooldownMap: Map<string, number>,
  nowSec: number
): { approach: SignalApproachStatus | null; violation: RedLightViolationCheckResult } {
  let nearestApproach: SignalApproachStatus | null = null;
  let violationSignal: TrafficSignalIntersection | null = null;

  const moveX = currX - prevX;
  const moveZ = currZ - prevZ;
  const moveDist = Math.hypot(moveX, moveZ);

  for (const state of evaluatedSignals) {
    const sig = state.signal;
    const dx = sig.x - currX;
    const dz = sig.z - currZ;
    const dist = Math.hypot(dx, dz);

    if (dist > 56) continue;

    // Determine axis the player is travelling along
    const axis: 'ew' | 'ns' = Math.abs(forwardX) >= Math.abs(forwardZ) ? 'ew' : 'ns';
    const activeLight = axis === 'ew' ? state.ewLight : state.nsLight;
    const remainingSec = axis === 'ew' ? state.ewRemainingSec : state.nsRemainingSec;

    // Check if intersection is generally ahead of the vehicle
    const dotAhead = dist > 0.2 ? (dx * forwardX + dz * forwardZ) / dist : 1;
    if (dotAhead > 0.25 && (!nearestApproach || dist < nearestApproach.distanceM)) {
      nearestApproach = {
        signalId: sig.id,
        intersectionName: sig.name,
        light: activeLight,
        distanceM: Math.max(0, dist - sig.stopLineOffsetM),
        remainingSec,
        axis,
      };
    }

    // Detect crossing the stop line into the intersection box while signal is RED
    const lastFine = cooldownMap.get(sig.id) ?? -999;
    if (nowSec - lastFine < 14 || speedKmh < 5 || moveDist < 0.02) continue;

    const prevDistAlong = axis === 'ew' ? Math.abs(prevX - sig.x) : Math.abs(prevZ - sig.z);
    const currDistAlong = axis === 'ew' ? Math.abs(currX - sig.x) : Math.abs(currZ - sig.z);
    const lateralOffset = axis === 'ew' ? Math.abs(currZ - sig.z) : Math.abs(currX - sig.x);

    const stopLine = sig.stopLineOffsetM;
    const crossedIntoBox =
      prevDistAlong >= stopLine - 0.5 &&
      currDistAlong < stopLine - 0.5 &&
      lateralOffset < 7.8;

    if (crossedIntoBox && activeLight === 'red') {
      cooldownMap.set(sig.id, nowSec);
      violationSignal = {
        ...sig,
        fineInr: getActiveEconomyConfig().trafficFineInr,
      };
    }
  }

  return {
    approach: nearestApproach,
    violation: { violated: violationSignal !== null, signal: violationSignal },
  };
}

// === OBEYING NPC KERALA TRAFFIC SYSTEM ===

export type NpcVehicleStyle = 'kerala_bus' | 'auto_rickshaw' | 'pickup_van' | 'sedan' | 'cargo_lorry';

export interface NpcVehicleState {
  id: string;
  label: string;
  style: NpcVehicleStyle;
  colorHex: string;
  accentHex: string;
  routePoints: ReadonlyArray<readonly [number, number]>;
  segmentIndex: number;
  segmentT: number;
  x: number;
  z: number;
  yaw: number;
  speedMs: number;
  maxSpeedMs: number;
  braking: boolean;
  stoppedAtSignal: boolean;
  stoppedAtToll: boolean;
  tollWaitTimer: number;
  tollClearCooldown: number;
}

const NPC_ROUTE_NH_EASTBOUND: ReadonlyArray<readonly [number, number]> = [
  [-184, 70.6],
  [-112, 70.6],
  [-64, 70.6],
  [0, 70.6],
  [84, 70.6],
  [126, 70.6],
  [184, 70.6],
  [184, 65.4],
  [126, 65.4],
  [84, 65.4],
  [0, 65.4],
  [-64, 65.4],
  [-112, 65.4],
  [-184, 65.4],
];

const NPC_ROUTE_VILLAGE_LOOP: ReadonlyArray<readonly [number, number]> = [
  [-2.1, 64],
  [-2.1, 12],
  [-2.1, -18],
  [7.8, -52],
  [6.0, -84],
  [10.2, -84],
  [12.0, -52],
  [2.1, -18],
  [2.1, 12],
  [2.1, 64],
];

const NPC_ROUTE_MARKET_SHUTTLE: ReadonlyArray<readonly [number, number]> = [
  [-64, 65.4],
  [-58, 48],
  [-45, 22],
  [-2.1, 12],
  [2.1, 12],
  [2.1, 65.4],
];

export class NpcTrafficController {
  public vehicles: NpcVehicleState[];

  constructor() {
    this.vehicles = [
      this.spawnVehicle('npc-ksrtc-1', 'KSRTC Fast Passenger', 'kerala_bus', '#b91c1c', '#facc15', NPC_ROUTE_NH_EASTBOUND, 1, 0.25, 13.5),
      this.spawnVehicle('npc-lorry-2', 'Malabar Goods Lorry', 'cargo_lorry', '#0f766e', '#f59e0b', NPC_ROUTE_NH_EASTBOUND, 5, 0.1, 11.8),
      this.spawnVehicle('npc-sedan-3', 'KL-11 Sedan', 'sedan', '#e2e8f0', '#334155', NPC_ROUTE_NH_EASTBOUND, 9, 0.35, 14.2),
      this.spawnVehicle('npc-auto-4', 'Kavu Auto Rickshaw', 'auto_rickshaw', '#eab308', '#111827', NPC_ROUTE_VILLAGE_LOOP, 1, 0.2, 8.8),
      this.spawnVehicle('npc-pickup-5', 'Rubber Estate Pickup', 'pickup_van', '#1d4ed8', '#f8fafc', NPC_ROUTE_VILLAGE_LOOP, 6, 0.15, 10.4),
      this.spawnVehicle('npc-auto-6', 'Angadi Market Auto', 'auto_rickshaw', '#16a34a', '#fde047', NPC_ROUTE_MARKET_SHUTTLE, 0, 0.4, 8.2),
    ];
  }

  private spawnVehicle(
    id: string,
    label: string,
    style: NpcVehicleStyle,
    colorHex: string,
    accentHex: string,
    routePoints: ReadonlyArray<readonly [number, number]>,
    segmentIndex: number,
    segmentT: number,
    maxSpeedMs: number
  ): NpcVehicleState {
    const a = routePoints[segmentIndex % routePoints.length];
    const b = routePoints[(segmentIndex + 1) % routePoints.length];
    const x = a[0] + (b[0] - a[0]) * segmentT;
    const z = a[1] + (b[1] - a[1]) * segmentT;
    const yaw = Math.atan2(b[0] - a[0], b[1] - a[1]);
    return {
      id,
      label,
      style,
      colorHex,
      accentHex,
      routePoints,
      segmentIndex,
      segmentT,
      x,
      z,
      yaw,
      speedMs: maxSpeedMs * 0.4,
      maxSpeedMs,
      braking: false,
      stoppedAtSignal: false,
      stoppedAtToll: false,
      tollWaitTimer: 0,
      tollClearCooldown: 0,
    };
  }

  public step(
    dt: number,
    evaluatedSignals: EvaluatedSignalState[],
    playerX: number,
    playerZ: number
  ): void {
    const safeDt = Math.min(dt, 0.05);

    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      const pts = v.routePoints;
      const a = pts[v.segmentIndex % pts.length];
      const b = pts[(v.segmentIndex + 1) % pts.length];
      const segDx = b[0] - a[0];
      const segDz = b[1] - a[1];
      const segLen = Math.max(0.01, Math.hypot(segDx, segDz));
      const dirX = segDx / segLen;
      const dirZ = segDz / segLen;

      let mustStop = false;
      let stoppedForSignal = false;
      let targetSpeed = v.maxSpeedMs;

      // 1. Obey Traffic Lights strictly behind stop lines
      const axis: 'ew' | 'ns' = Math.abs(dirX) >= Math.abs(dirZ) ? 'ew' : 'ns';
      for (const sigState of evaluatedSignals) {
        const sig = sigState.signal;
        const light = axis === 'ew' ? sigState.ewLight : sigState.nsLight;
        if (light === 'green') continue;

        const toSigX = sig.x - v.x;
        const toSigZ = sig.z - v.z;
        const forwardDist = toSigX * dirX + toSigZ * dirZ;
        const lateralDist = Math.abs(-toSigX * dirZ + toSigZ * dirX);

        const stopLineDist = forwardDist - sig.stopLineOffsetM;
        if (lateralDist < 6.5 && stopLineDist > -0.8 && stopLineDist < 18) {
          if (stopLineDist < 5.5) {
            mustStop = true;
            stoppedForSignal = true;
          } else {
            targetSpeed = Math.min(targetSpeed, v.maxSpeedMs * (stopLineDist / 18));
          }
        }
      }

      // 2. Yield to player vehicle ahead to avoid unrealistic plowing
      const toPlayerX = playerX - v.x;
      const toPlayerZ = playerZ - v.z;
      const playerFwd = toPlayerX * dirX + toPlayerZ * dirZ;
      const playerLat = Math.abs(-toPlayerX * dirZ + toPlayerZ * dirX);
      if (playerLat < 3.4 && playerFwd > 0 && playerFwd < 13) {
        if (playerFwd < 7.5) {
          mustStop = true;
        } else {
          targetSpeed = Math.min(targetSpeed, 2.5);
        }
      }

      // 3. Maintain spacing behind other NPCs
      for (let j = 0; j < this.vehicles.length; j++) {
        if (i === j) continue;
        const other = this.vehicles[j];
        const toOtherX = other.x - v.x;
        const toOtherZ = other.z - v.z;
        const fwd = toOtherX * dirX + toOtherZ * dirZ;
        const lat = Math.abs(-toOtherX * dirZ + toOtherZ * dirX);
        if (lat < 2.8 && fwd > 0 && fwd < 14) {
          if (fwd < 8.5) mustStop = true;
          else targetSpeed = Math.min(targetSpeed, other.speedMs);
        }
      }

      // 4. Genuine toll-lane stopping & queuing at NH-66 toll booths (x = -112 & x = 84)
      let stoppedForToll = false;
      v.tollClearCooldown = Math.max(0, v.tollClearCooldown - safeDt);
      if (Math.abs(v.z - 68) < 5.2) {
        const tollXs = [-112, 84];
        for (const tollX of tollXs) {
          // Stop line is 3.8m ahead of toll booth center along travel direction
          const stopX = tollX - Math.sign(dirX || 1) * 3.8;
          const distToStop = (stopX - v.x) * Math.sign(dirX || 1);
          if (v.tollClearCooldown <= 0 && distToStop > -1.2 && distToStop < 16) {
            if (distToStop < 2.2) {
              v.tollWaitTimer += safeDt;
              if (v.tollWaitTimer < 3.4) {
                mustStop = true;
                stoppedForToll = true;
              } else {
                v.tollWaitTimer = 0;
                v.tollClearCooldown = 12;
              }
            } else {
              targetSpeed = Math.min(targetSpeed, Math.max(2.2, (distToStop / 16) * v.maxSpeedMs));
            }
          }
        }
      }

      const desiredSpeed = mustStop ? 0 : targetSpeed;
      if (desiredSpeed < v.speedMs) {
        v.speedMs = Math.max(desiredSpeed, v.speedMs - 11.5 * safeDt);
        v.braking = true;
      } else {
        v.speedMs = Math.min(desiredSpeed, v.speedMs + 5.2 * safeDt);
        v.braking = false;
      }
      v.stoppedAtSignal = stoppedForSignal && v.speedMs < 0.35;
      v.stoppedAtToll = stoppedForToll && v.speedMs < 0.35;

      // Advance along polyline
      const advance = v.speedMs * safeDt;
      v.segmentT += advance / segLen;
      while (v.segmentT >= 1) {
        v.segmentT -= 1;
        v.segmentIndex = (v.segmentIndex + 1) % pts.length;
      }

      const na = pts[v.segmentIndex % pts.length];
      const nb = pts[(v.segmentIndex + 1) % pts.length];
      v.x = na[0] + (nb[0] - na[0]) * v.segmentT;
      v.z = na[1] + (nb[1] - na[1]) * v.segmentT;
      const targetYaw = Math.atan2(nb[0] - na[0], nb[1] - na[1]);
      // Shortest-angle smooth yaw blend
      let diff = targetYaw - v.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      v.yaw += diff * Math.min(1, safeDt * 8);
    }
  }
}
