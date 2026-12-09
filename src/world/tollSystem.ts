import type { VehicleCategory } from '../types/game';
import { getTollFeeForCategory } from '../physics/vehicleConfig';

export interface TollPlazaSpec {
  id: string;
  name: string;
  highwayLabel: string;
  x: number;
  z: number;
  /** Corridor orientation along X (NH-66 runs east-west) */
  widthAlongZ: number;
  boothLengthAlongX: number;
  laneCentersZ: number[];
  approachRadiusM: number;
  paymentZoneRadiusM: number;
  clearExitDistanceM: number;
}

export const TOLL_PLAZAS: TollPlazaSpec[] = [
  {
    id: 'toll-nh-west',
    name: 'Malabar NH-66 West Toll Plaza',
    highwayLabel: 'NH-66 KM 142 · MALABAR SECTOR',
    x: -112,
    z: 68,
    widthAlongZ: 15.6,
    boothLengthAlongX: 8.5,
    laneCentersZ: [63.8, 66.6, 69.4, 72.2],
    approachRadiusM: 34,
    paymentZoneRadiusM: 12.5,
    clearExitDistanceM: 15,
  },
  {
    id: 'toll-nh-east',
    name: 'Ghats NH-66 East Toll Plaza',
    highwayLabel: 'NH-66 KM 168 · WAYANAD CORRIDOR',
    x: 84,
    z: 68,
    widthAlongZ: 15.6,
    boothLengthAlongX: 8.5,
    laneCentersZ: [63.8, 66.6, 69.4, 72.2],
    approachRadiusM: 34,
    paymentZoneRadiusM: 12.5,
    clearExitDistanceM: 15,
  },
];

export interface ActiveTollProximity {
  plazaId: string;
  plazaName: string;
  highwayLabel: string;
  distanceM: number;
  feeInr: number;
  inPaymentZone: boolean;
  barrierOpen: boolean;
}

export function evaluateTollPlazaProximity(
  playerX: number,
  playerZ: number,
  vehicleCategory: VehicleCategory,
  barrierOpenMap: Record<string, boolean>
): {
  proximity: ActiveTollProximity | null;
  plazasToAutoClose: string[];
} {
  let nearest: ActiveTollProximity | null = null;
  const plazasToAutoClose: string[] = [];

  for (const plaza of TOLL_PLAZAS) {
    const dx = Math.abs(playerX - plaza.x);
    const dz = Math.abs(playerZ - plaza.z);
    const isOpen = Boolean(barrierOpenMap[plaza.id]);

    // Auto-close barrier once the player clears the plaza by clearExitDistanceM
    if (isOpen && (dx > plaza.clearExitDistanceM || dz > plaza.widthAlongZ * 0.85)) {
      plazasToAutoClose.push(plaza.id);
    }

    // Must be on/near the NH-66 corridor
    if (dz > plaza.widthAlongZ * 0.72) continue;

    if (dx <= plaza.approachRadiusM) {
      const candidate: ActiveTollProximity = {
        plazaId: plaza.id,
        plazaName: plaza.name,
        highwayLabel: plaza.highwayLabel,
        distanceM: Math.max(0, dx - 3.2),
        feeInr: getTollFeeForCategory(vehicleCategory),
        inPaymentZone: dx <= plaza.paymentZoneRadiusM,
        barrierOpen: isOpen,
      };
      if (!nearest || candidate.distanceM < nearest.distanceM) {
        nearest = candidate;
      }
    }
  }

  return { proximity: nearest, plazasToAutoClose };
}
