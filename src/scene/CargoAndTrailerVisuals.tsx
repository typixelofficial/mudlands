import { useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGameStore } from '../store/useGameStore';
import { getVehicleConfigById } from '../physics/vehicleConfig';
import type { CargoTypeId } from '../types/game';

function CargoPayloadMesh({ cargoType }: { cargoType: CargoTypeId }) {
  switch (cargoType) {
    case 'wooden_logs':
      return (
        <group>
          {[-0.36, 0, 0.36].map((lx, i) => (
            <mesh key={`log-b-${i}`} position={[lx, 0.18, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.16, 0.17, 2.35, 10]} />
              <meshStandardMaterial color="#5c3a21" roughness={0.9} />
            </mesh>
          ))}
          {[-0.19, 0.19].map((lx, i) => (
            <mesh key={`log-t-${i}`} position={[lx, 0.44, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.15, 0.16, 2.28, 10]} />
              <meshStandardMaterial color="#6e472b" roughness={0.9} />
            </mesh>
          ))}
        </group>
      );
    case 'cement_bags':
      return (
        <group>
          {[0, 0.24, 0.48].map((y, row) =>
            [-0.34, 0.34].map((x, col) => (
              <mesh key={`cb-${row}-${col}`} position={[x, y + 0.12, 0]} castShadow>
                <boxGeometry args={[0.6, 0.21, 1.45]} />
                <meshStandardMaterial color={row % 2 === 0 ? '#cbd5e1' : '#94a3b8'} roughness={0.92} />
              </mesh>
            ))
          )}
        </group>
      );
    case 'construction_materials':
      return (
        <group>
          <mesh position={[-0.32, 0.3, 0]} castShadow>
            <boxGeometry args={[0.62, 0.58, 1.5]} />
            <meshStandardMaterial color="#9a3412" roughness={0.88} />
          </mesh>
          <mesh position={[0.34, 0.24, 0]} castShadow>
            <boxGeometry args={[0.56, 0.46, 1.75]} />
            <meshStandardMaterial color="#64748b" metalness={0.72} roughness={0.38} />
          </mesh>
        </group>
      );
    case 'fuel_barrels':
      return (
        <group>
          {[-0.34, 0.34].map((x, xi) =>
            [-0.45, 0.45].map((z, zi) => (
              <mesh key={`dr-${xi}-${zi}`} position={[x, 0.4, z]} castShadow>
                <cylinderGeometry args={[0.26, 0.26, 0.78, 14]} />
                <meshStandardMaterial color={(xi + zi) % 2 === 0 ? '#dc2626' : '#1d4ed8'} roughness={0.4} metalness={0.45} />
              </mesh>
            ))
          )}
        </group>
      );
    case 'machinery':
      return (
        <group>
          <mesh position={[0, 0.44, 0]} castShadow>
            <boxGeometry args={[1.2, 0.85, 1.55]} />
            <meshStandardMaterial color="#ca8a04" roughness={0.42} metalness={0.48} />
          </mesh>
          <mesh position={[0.35, 0.96, -0.3]} castShadow>
            <cylinderGeometry args={[0.16, 0.16, 0.36, 10]} />
            <meshStandardMaterial color="#1e293b" metalness={0.75} roughness={0.35} />
          </mesh>
        </group>
      );
    case 'agricultural_products':
      return (
        <group>
          {[-0.36, 0.36].map((x, xi) =>
            [-0.36, 0.36].map((z, zi) => (
              <mesh key={`ag-${xi}-${zi}`} position={[x, 0.32, z]} castShadow>
                <boxGeometry args={[0.64, 0.58, 0.68]} />
                <meshStandardMaterial color={(xi + zi) % 2 === 0 ? '#b45309' : '#d97706'} roughness={0.9} />
              </mesh>
            ))
          )}
        </group>
      );
    case 'food_supplies':
    default:
      return (
        <group>
          {[-0.34, 0.34].map((x, xi) =>
            [-0.4, 0.4].map((z, zi) => (
              <mesh key={`fd-${xi}-${zi}`} position={[x, 0.3, z]} castShadow>
                <boxGeometry args={[0.6, 0.52, 0.7]} />
                <meshStandardMaterial color={(xi + zi) % 2 === 0 ? '#15803d' : '#166534'} roughness={0.75} />
              </mesh>
            ))
          )}
        </group>
      );
  }
}

/**
 * Renders dynamically shifting loaded cargo on the active vehicle's bed/deck
 * and the articulated rear off-road cargo trailer (hitch aligned per vehicle length).
 * Vehicle-specific body superstructures are now rendered by JeepBodyModules / VehicleExteriorAssembly.
 */
export function CargoAndTrailerVisuals() {
  const activeVehicleId = useGameStore((s) => s.activeVehicleId);
  const cargo = useGameStore((s) => s.telemetry.cargo);
  const vehicleConfig = getVehicleConfigById(activeVehicleId);
  const cat = vehicleConfig.category;

  const trailerPivotRef = useRef<THREE.Group>(null);
  const bedCargoRef = useRef<THREE.Group>(null);
  const trailerCargoRef = useRef<THREE.Group>(null);

  const deckY =
    cat === 'flatbed_truck'
      ? 0.67
      : cat === 'log_truck'
        ? 0.72
        : cat === 'pickup_truck'
          ? 0.44
          : 0.72;
  const deckZ =
    cat === 'log_truck' || cat === 'flatbed_truck'
      ? 1.72
      : cat === 'pickup_truck'
        ? 1.48
        : 1.56;
  const hitchZ =
    cat === 'cargo_truck'
      ? 2.84
      : cat === 'log_truck'
        ? 2.74
        : cat === 'flatbed_truck'
          ? 2.64
          : cat === 'recovery_truck'
            ? 2.66
            : cat === 'pickup_truck'
              ? 2.34
              : cat === 'tractor'
                ? 1.88
                : 2.08;

  useFrame(() => {
    const telCargo = useGameStore.getState().telemetry.cargo;
    if (trailerPivotRef.current) {
      trailerPivotRef.current.rotation.y = telCargo.trailerYawRad;
    }
    if (bedCargoRef.current) {
      bedCargoRef.current.position.set(
        telCargo.shiftLateralM * 0.45,
        deckY,
        deckZ + telCargo.shiftLongitudinalM * 0.35
      );
    }
    if (trailerCargoRef.current) {
      trailerCargoRef.current.position.set(
        telCargo.shiftLateralM * 0.55,
        0.58,
        2.15 + telCargo.shiftLongitudinalM * 0.4
      );
    }
  });

  // Enclosed cargo_truck hides internal boxes inside its container unless using a trailer
  const showBedCargo =
    cargo.loaded && cargo.cargoType && !cargo.trailerAttached && cat !== 'cargo_truck';
  const showTrailerCargo = cargo.loaded && cargo.cargoType && cargo.trailerAttached;

  return (
    <group name="Vehicle-Cargo-And-Trailer">
      {/* Cargo loaded directly on vehicle deck / pickup bed / log bunks */}
      {showBedCargo && (
        <group ref={bedCargoRef} position={[0, deckY, deckZ]}>
          <CargoPayloadMesh cargoType={cargo.cargoType!} />
        </group>
      )}

      {/* Articulated Rear Hitch & Off-Road Cargo Trailer */}
      {cargo.trailerAttached && (
        <group ref={trailerPivotRef} position={[0, 0.18, hitchZ]}>
          {/* Steel tow tongue / drawbar */}
          <mesh position={[0, 0.15, 0.65]} castShadow>
            <boxGeometry args={[0.14, 0.1, 1.35]} />
            <meshStandardMaterial color="#1f2937" metalness={0.75} roughness={0.4} />
          </mesh>
          {/* Trailer deck bed */}
          <mesh position={[0, 0.44, 2.2]} castShadow receiveShadow>
            <boxGeometry args={[1.76, 0.16, 2.48]} />
            <meshStandardMaterial color="#334155" metalness={0.55} roughness={0.55} />
          </mesh>
          {/* Side rails */}
          <mesh position={[-0.86, 0.68, 2.2]} castShadow>
            <boxGeometry args={[0.08, 0.36, 2.48]} />
            <meshStandardMaterial color="#b45309" roughness={0.6} />
          </mesh>
          <mesh position={[0.86, 0.68, 2.2]} castShadow>
            <boxGeometry args={[0.08, 0.36, 2.48]} />
            <meshStandardMaterial color="#b45309" roughness={0.6} />
          </mesh>
          {/* Trailer Axle & Twin Off-Road Wheels */}
          {[-0.94, 0.94].map((wx, wi) => (
            <mesh key={`tw-${wi}`} position={[wx, 0.08, 2.25]} rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.38, 0.38, 0.28, 16]} />
              <meshStandardMaterial color="#18181b" roughness={0.92} />
            </mesh>
          ))}
          {/* Trailer Rear Tail Lamps */}
          <mesh position={[-0.65, 0.44, 3.46]}>
            <boxGeometry args={[0.24, 0.14, 0.06]} />
            <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={1.2} />
          </mesh>
          <mesh position={[0.65, 0.44, 3.46]}>
            <boxGeometry args={[0.24, 0.14, 0.06]} />
            <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={1.2} />
          </mesh>

          {/* Dynamically shifting cargo inside trailer */}
          {showTrailerCargo && (
            <group ref={trailerCargoRef} position={[0, 0.58, 2.15]}>
              <CargoPayloadMesh cargoType={cargo.cargoType!} />
            </group>
          )}
        </group>
      )}
    </group>
  );
}
