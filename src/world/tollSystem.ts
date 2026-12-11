import type { DetectedTollQrBoard, VehicleCategory } from '../types/game';
import { getTollFeeForCategory } from '../physics/vehicleConfig';

export interface TollPlazaSpec {
  id: string;
  name: string;
  highwayLabel: string;
  qrCode: string;
  x: number;
  z: number;
  /** Corridor orientation along X (NH-66 runs east-west) */
  widthAlongZ: number;
  boothLengthAlongX: number;
  laneCentersZ: number[];
  islandOffsetsZ: number[];
  approachRadiusM: number;
  paymentZoneRadiusM: number;
  clearExitDistanceM: number;
}

export const TOLL_PLAZAS: TollPlazaSpec[] = [
  {
    id: 'toll-nh-west',
    name: 'Malabar NH-66 West Toll Plaza',
    highwayLabel: 'NH-66 KM 142 · MALABAR SECTOR',
    qrCode: 'MUDLANDS:TOLL:toll-nh-west:NH66W',
    x: -112,
    z: 68,
    widthAlongZ: 15.6,
    boothLengthAlongX: 8.5,
    laneCentersZ: [63.5, 66.6, 69.4, 72.5],
    islandOffsetsZ: [-6.2, -2.8, 0, 2.8, 6.2],
    approachRadiusM: 34,
    paymentZoneRadiusM: 12.5,
    clearExitDistanceM: 15,
  },
  {
    id: 'toll-nh-east',
    name: 'Ghats NH-66 East Toll Plaza',
    highwayLabel: 'NH-66 KM 168 · WAYANAD CORRIDOR',
    qrCode: 'MUDLANDS:TOLL:toll-nh-east:NH66E',
    x: 84,
    z: 68,
    widthAlongZ: 15.6,
    boothLengthAlongX: 8.5,
    laneCentersZ: [63.5, 66.6, 69.4, 72.5],
    islandOffsetsZ: [-6.2, -2.8, 0, 2.8, 6.2],
    approachRadiusM: 34,
    paymentZoneRadiusM: 12.5,
    clearExitDistanceM: 15,
  },
];

export interface TollQrBoardSpec {
  plazaId: string;
  qrCode: string;
  boardSide: 'west_approach' | 'east_approach';
  islandIndex: number;
  worldX: number;
  worldYOffset: number;
  worldZ: number;
}

/**
 * Exact 3D positions of physical QR payment boards mounted on toll booth islands
 * facing both eastbound and westbound stopping lines at driver-window height.
 */
export function getTollQrBoardsForPlaza(plaza: TollPlazaSpec): TollQrBoardSpec[] {
  const boards: TollQrBoardSpec[] = [];
  for (let i = 1; i < plaza.islandOffsetsZ.length - 1; i++) {
    const zPos = plaza.z + plaza.islandOffsetsZ[i];
    boards.push({
      plazaId: plaza.id,
      qrCode: plaza.qrCode,
      boardSide: 'west_approach',
      islandIndex: i,
      worldX: plaza.x - 1.55,
      worldYOffset: 1.52,
      worldZ: zPos,
    });
    boards.push({
      plazaId: plaza.id,
      qrCode: plaza.qrCode,
      boardSide: 'east_approach',
      islandIndex: i,
      worldX: plaza.x + 1.55,
      worldYOffset: 1.52,
      worldZ: zPos,
    });
  }
  return boards;
}

export function formatVehicleCategoryLabel(category: VehicleCategory): string {
  switch (category) {
    case 'jeep_4x4':
      return '4x4 Off-Road Jeep';
    case 'classic_car':
      return 'Classic Indian Sedan';
    case 'rally_car':
      return 'Off-Road Rally Car';
    case 'street_car':
      return 'Modified Street GT';
    case 'offroad_bike':
    case 'adventure_moto':
      return 'Two-Wheeler Motorcycle';
    case 'pickup_truck':
      return '4x4 Estate Pickup';
    case 'tractor':
      return 'Heavy Farm Tractor';
    case 'flatbed_truck':
      return 'Commercial Flatbed Truck';
    case 'recovery_truck':
      return 'Heavy Recovery Wrecker';
    case 'log_truck':
      return 'Multi-Axle Log Carrier';
    case 'cargo_truck':
      return 'Heavy Cargo Truck';
    default:
      return 'Commercial Off-Road Vehicle';
  }
}

export interface ActiveTollProximity {
  plazaId: string;
  plazaName: string;
  highwayLabel: string;
  qrCode: string;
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
        qrCode: plaza.qrCode,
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

/**
 * Real 3D proximity & driver-window alignment detection against physical 3D Toll QR Boards.
 * Evaluates exact distance to the nearest booth QR board, lane index, open-window clearance,
 * stopped-vehicle requirement, and duplicate-payment status.
 */
export function evaluateTollQrDetection(params: {
  playerPos: [number, number, number];
  playerForward: [number, number, number];
  playerRight: [number, number, number];
  speedKmh: number;
  rightWindowOpen: number;
  vehicleCategory: VehicleCategory;
  barrierOpenMap: Record<string, boolean>;
  paidReceipts: Record<string, string>;
}): DetectedTollQrBoard | null {
  const [px, py, pz] = params.playerPos;
  const [fx, , fz] = params.playerForward;
  const [rx, , rz] = params.playerRight;
  const isOpenCab =
    params.vehicleCategory === 'tractor' ||
    params.vehicleCategory === 'offroad_bike' ||
    params.vehicleCategory === 'adventure_moto';
  const windowOpenEnough = isOpenCab || params.rightWindowOpen >= 0.55;
  const vehicleStopped = Math.abs(params.speedKmh) <= 8.5;

  let best: DetectedTollQrBoard | null = null;
  let bestScore = -1;

  for (const plaza of TOLL_PLAZAS) {
    if (Math.abs(px - plaza.x) > 15 || Math.abs(pz - plaza.z) > plaza.widthAlongZ * 0.72) {
      continue;
    }

    const boards = getTollQrBoardsForPlaza(plaza);
    // Find nearest lane index (0..3)
    let laneIndex = 0;
    let bestLaneDist = Infinity;
    plaza.laneCentersZ.forEach((lz, idx) => {
      const d = Math.abs(pz - lz);
      if (d < bestLaneDist) {
        bestLaneDist = d;
        laneIndex = idx;
      }
    });

    for (const board of boards) {
      const dx = board.worldX - px;
      const dz = board.worldZ - pz;
      const horizDist = Math.hypot(dx, dz);
      if (horizDist > 11.5) continue;

      const invDist = horizDist > 0.01 ? 1 / horizDist : 1;
      const nx = dx * invDist;
      const nz = dz * invDist;

      // Alignment rewards boards situated alongside the driver's open right window or slightly forward
      const rightDot = nx * rx + nz * rz;
      const fwdDot = nx * fx + nz * fz;
      const spatialAlign = Math.max(
        0.35,
        Math.min(1, 0.55 + Math.max(0, rightDot) * 0.35 + Math.max(-0.2, fwdDot) * 0.25)
      );
      const distScore = Math.max(0, 1 - horizDist / 11.5);
      const totalScore = distScore * 0.65 + spatialAlign * 0.35;

      if (totalScore > bestScore) {
        bestScore = totalScore;
        const barrierOpen = Boolean(params.barrierOpenMap[plaza.id]);
        const alreadyPaid = barrierOpen || Boolean(params.paidReceipts[plaza.id]);
        best = {
          plazaId: plaza.id,
          plazaName: plaza.name,
          highwayLabel: plaza.highwayLabel,
          qrCode: plaza.qrCode,
          boardSide: board.boardSide,
          laneIndex,
          distanceM: Math.round(horizDist * 10) / 10,
          alignmentScore: Math.round(spatialAlign * 100) / 100,
          feeInr: getTollFeeForCategory(params.vehicleCategory),
          vehicleCategory: params.vehicleCategory,
          vehicleCategoryLabel: formatVehicleCategoryLabel(params.vehicleCategory),
          windowOpenEnough,
          vehicleStopped,
          alreadyPaid,
          barrierOpen,
          boardWorldPos: [board.worldX, py + 0.5, board.worldZ],
        };
      }
    }
  }

  return best;
}
