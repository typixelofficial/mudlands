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
 * Renders vehicle-class rear body upgrades (pickup bed, tractor exhaust/canopy, flatbed, recovery boom,
 * log bunks, heavy freight box), dynamically shifting loaded cargo, and articulated hitch trailer.
 * Mounted inside the vehicle chassis group while keeping the right-hand-drive cabin untouched.
 */
export function CargoAndTrailerVisuals() {
  const activeVehicleId = useGameStore((s) => s.activeVehicleId);
  const cargo = useGameStore((s) => s.telemetry.cargo);
  const vehicleConfig = getVehicleConfigById(activeVehicleId);
  const cat = vehicleConfig.category;

  const trailerPivotRef = useRef<THREE.Group>(null);
  const bedCargoRef = useRef<THREE.Group>(null);
  const trailerCargoRef = useRef<THREE.Group>(null);
  const beaconRef = useRef<THREE.MeshStandardMaterial>(null);

  useFrame(({ clock }) => {
    const telCargo = useGameStore.getState().telemetry.cargo;
    if (trailerPivotRef.current) {
      trailerPivotRef.current.rotation.y = telCargo.trailerYawRad;
    }
    if (bedCargoRef.current) {
      bedCargoRef.current.position.set(
        telCargo.shiftLateralM * 0.45,
        0.74,
        1.56 + telCargo.shiftLongitudinalM * 0.35
      );
    }
    if (trailerCargoRef.current) {
      trailerCargoRef.current.position.set(
        telCargo.shiftLateralM * 0.55,
        0.58,
        2.15 + telCargo.shiftLongitudinalM * 0.4
      );
    }
    if (beaconRef.current) {
      beaconRef.current.emissiveIntensity = Math.sin(clock.getElapsedTime() * 11) > 0 ? 3.8 : 0.35;
    }
  });

  const showBedCargo = cargo.loaded && cargo.cargoType && !cargo.trailerAttached;
  const showTrailerCargo = cargo.loaded && cargo.cargoType && cargo.trailerAttached;

  return (
    <group name="Vehicle-Class-Upgrades-And-Cargo">
      {/* Pickup / Flatbed / Log / Recovery / Heavy Rear Body Modules */}
      {cat === 'pickup_truck' && (
        <group position={[0, 0.58, 1.56]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[1.68, 0.14, 1.48]} />
            <meshStandardMaterial color="#1f2937" roughness={0.78} />
          </mesh>
          <mesh position={[-0.82, 0.28, 0]} castShadow>
            <boxGeometry args={[0.08, 0.48, 1.48]} />
            <meshStandardMaterial color={vehicleConfig.defaultPaintHex} roughness={0.48} />
          </mesh>
          <mesh position={[0.82, 0.28, 0]} castShadow>
            <boxGeometry args={[0.08, 0.48, 1.48]} />
            <meshStandardMaterial color={vehicleConfig.defaultPaintHex} roughness={0.48} />
          </mesh>
        </group>
      )}

      {cat === 'tractor' && (
        <group>
          {/* Tall vertical tractor exhaust stack */}
          <mesh position={[-0.78, 1.35, -1.25]} castShadow>
            <cylinderGeometry args={[0.055, 0.065, 1.25, 10]} />
            <meshStandardMaterial color="#18181b" metalness={0.8} roughness={0.35} />
          </mesh>
          {/* Heavy orange tractor rear fender guards & drawbar */}
          <mesh position={[-0.86, 0.62, 1.22]} castShadow>
            <boxGeometry args={[0.38, 0.12, 0.95]} />
            <meshStandardMaterial color="#ea580c" roughness={0.45} />
          </mesh>
          <mesh position={[0.86, 0.62, 1.22]} castShadow>
            <boxGeometry args={[0.38, 0.12, 0.95]} />
            <meshStandardMaterial color="#ea580c" roughness={0.45} />
          </mesh>
        </group>
      )}

      {cat === 'flatbed_truck' && (
        <group position={[0, 0.58, 1.75]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[1.92, 0.18, 2.05]} />
            <meshStandardMaterial color="#334155" metalness={0.62} roughness={0.48} />
          </mesh>
          {/* Steel headache rack behind cab */}
          <mesh position={[0, 0.62, -0.95]} castShadow>
            <boxGeometry args={[1.88, 1.15, 0.1]} />
            <meshStandardMaterial color="#1e293b" metalness={0.72} roughness={0.4} />
          </mesh>
        </group>
      )}

      {cat === 'recovery_truck' && (
        <group position={[0, 0.62, 1.65]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[1.88, 0.2, 1.85]} />
            <meshStandardMaterial color="#ca8a04" roughness={0.42} metalness={0.35} />
          </mesh>
          {/* Angled heavy wrecker A-frame boom */}
          <mesh position={[0, 0.72, 0.15]} rotation={[0.45, 0, 0]} castShadow>
            <boxGeometry args={[0.26, 0.24, 1.95]} />
            <meshStandardMaterial color="#18181b" metalness={0.75} roughness={0.35} />
          </mesh>
          {/* Flashing amber roof recovery beacon */}
          <mesh position={[0, 1.18, -1.1]}>
            <boxGeometry args={[0.92, 0.16, 0.22]} />
            <meshStandardMaterial
              ref={beaconRef}
              color="#f59e0b"
              emissive="#f59e0b"
              emissiveIntensity={2.5}
            />
          </mesh>
        </group>
      )}

      {cat === 'log_truck' && (
        <group position={[0, 0.6, 1.85]}>
          <mesh castShadow>
            <boxGeometry args={[1.96, 0.18, 2.3]} />
            <meshStandardMaterial color="#27272a" metalness={0.7} roughness={0.42} />
          </mesh>
          {/* 4 vertical steel timber stanchion stakes */}
          {[-0.92, 0.92].map((sx, xi) =>
            [-0.75, 0.75].map((sz, zi) => (
              <mesh key={`st-${xi}-${zi}`} position={[sx, 0.68, sz]} castShadow>
                <boxGeometry args={[0.1, 1.25, 0.1]} />
                <meshStandardMaterial color="#ef4444" roughness={0.42} />
              </mesh>
            ))
          )}
        </group>
      )}

      {cat === 'cargo_truck' && (
        <group position={[0, 1.22, 1.85]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[2.0, 1.48, 2.32]} />
            <meshStandardMaterial color="#991b1b" roughness={0.45} metalness={0.22} />
          </mesh>
          <mesh position={[0, 0.76, 0]}>
            <boxGeometry args={[2.04, 0.08, 2.36]} />
            <meshStandardMaterial color="#e2e8f0" roughness={0.5} />
          </mesh>
        </group>
      )}

      {/* Cargo loaded directly on vehicle deck / roof / bed */}
      {showBedCargo && (
        <group ref={bedCargoRef} position={[0, 0.74, 1.56]}>
          <CargoPayloadMesh cargoType={cargo.cargoType!} />
        </group>
      )}

      {/* Articulated Rear Hitch & Off-Road Cargo Trailer */}
      {cargo.trailerAttached && (
        <group ref={trailerPivotRef} position={[0, 0.18, 2.15]}>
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
