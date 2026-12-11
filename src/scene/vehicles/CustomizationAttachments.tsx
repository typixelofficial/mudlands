import type { VehicleConfig } from '../../physics/vehicleConfig';
import type { ResolvedVehicleBuild } from '../../shop/cosmeticCatalog';

interface CustomizationAttachmentsProps {
  vehicleCfg: VehicleConfig;
  build: ResolvedVehicleBuild;
}

/**
 * Live 3D Vehicle Customization Workshop Attachments.
 * Dynamically mounts bumpers, winches, LED/rally headlight pods, roof racks,
 * tubular roll cages, exhaust upgrades, wing mirrors, and mudguards onto
 * any 4-wheel or 2-wheel vehicle using its exact physical dimensions.
 */
export function CustomizationAttachments({
  vehicleCfg,
  build,
}: CustomizationAttachmentsProps) {
  const isBike = Boolean(vehicleCfg.isBike);
  const halfL = vehicleCfg.lengthM * 0.5;
  const halfW = vehicleCfg.widthM * 0.5;
  const isCar =
    vehicleCfg.category === 'classic_car' ||
    vehicleCfg.category === 'rally_car' ||
    vehicleCfg.category === 'street_car';
  const isTruck =
    vehicleCfg.category === 'flatbed_truck' ||
    vehicleCfg.category === 'recovery_truck' ||
    vehicleCfg.category === 'log_truck' ||
    vehicleCfg.category === 'cargo_truck';
  const isTractor = vehicleCfg.category === 'tractor';

  const bumperZ = -(halfL + 0.08);
  const bumperY = isCar ? 0.12 : isTruck ? 0.28 : 0.2;
  const roofY = isCar ? 1.18 : isTruck ? 2.02 : isTractor ? 1.85 : 1.56;
  const roofZ = isTruck ? -(halfL - 1.1) : vehicleCfg.category === 'pickup_truck' ? -0.22 : 0.16;
  const roofLen = isTruck ? 1.25 : vehicleCfg.category === 'pickup_truck' ? 1.1 : 1.65;
  const roofW = vehicleCfg.widthM * 0.72;

  // For motorcycles, mount bike-appropriate crash guards, aux fog pods, tall rack & exhaust upgrades
  if (isBike) {
    return (
      <group name="Bike-Custom-Attachments">
        {/* Crash Guard / Bumper Upgrade */}
        {build.bumperId !== 'bumper_stock' && (
          <group position={[0, 0.26, -0.32]}>
            <mesh position={[-0.28, 0, 0]} rotation={[0, 0, 0.25]} castShadow>
              <cylinderGeometry args={[0.018, 0.018, 0.44, 10]} />
              <meshStandardMaterial color="#18181b" roughness={0.42} metalness={0.82} />
            </mesh>
            <mesh position={[0.28, 0, 0]} rotation={[0, 0, -0.25]} castShadow>
              <cylinderGeometry args={[0.018, 0.018, 0.44, 10]} />
              <meshStandardMaterial color="#18181b" roughness={0.42} metalness={0.82} />
            </mesh>
            <mesh position={[0, -0.14, -0.05]} rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.016, 0.016, 0.56, 10]} />
              <meshStandardMaterial color="#f97316" roughness={0.35} metalness={0.6} />
            </mesh>
          </group>
        )}

        {/* Aux Fog / LED Headlight Pods */}
        {build.headlightStyleId !== 'hl_halogen' && (
          <group position={[0, 0.54, -0.58]}>
            {[-0.24, 0.24].map((x) => (
              <group key={x} position={[x, 0, 0]}>
                <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
                  <cylinderGeometry args={[0.055, 0.048, 0.08, 12]} />
                  <meshStandardMaterial color="#18181b" roughness={0.4} metalness={0.8} />
                </mesh>
                <mesh position={[0, 0, -0.042]}>
                  <circleGeometry args={[0.046, 12]} />
                  <meshStandardMaterial
                    color={build.headlightStyleId === 'hl_amber_rally' ? '#fef08a' : '#ffffff'}
                    emissive={build.headlightStyleId === 'hl_amber_rally' ? '#f59e0b' : '#e0f2fe'}
                    emissiveIntensity={2.2}
                  />
                </mesh>
              </group>
            ))}
          </group>
        )}

        {/* Rear Tail Rack / Top Box */}
        {build.roofRack && (
          <group position={[0, 0.68, 0.72]}>
            <mesh castShadow>
              <boxGeometry args={[0.36, 0.04, 0.34]} />
              <meshStandardMaterial color="#1f242c" roughness={0.5} metalness={0.8} />
            </mesh>
            <mesh position={[0, 0.15, 0.02]} castShadow>
              <boxGeometry args={[0.38, 0.26, 0.32]} />
              <meshStandardMaterial color="#27272a" roughness={0.45} metalness={0.65} />
            </mesh>
            <mesh position={[0, 0.285, 0.02]}>
              <boxGeometry args={[0.34, 0.02, 0.28]} />
              <meshStandardMaterial color="#f97316" roughness={0.4} metalness={0.4} />
            </mesh>
          </group>
        )}
      </group>
    );
  }

  return (
    <group name="Vehicle-Custom-Attachments">
      {/* 1. FRONT BUMPER UPGRADES */}
      {build.bumperId === 'bumper_steel_bullbar' && (
        <group position={[0, bumperY, bumperZ]}>
          <mesh castShadow>
            <boxGeometry args={[vehicleCfg.widthM * 0.94, 0.2, 0.2]} />
            <meshStandardMaterial color="#181a1f" roughness={0.45} metalness={0.82} />
          </mesh>
          {/* Twin A-frame bullbar tubes */}
          {[-0.42, 0.42].map((x) => (
            <mesh key={x} position={[x, 0.26, -0.02]} castShadow>
              <cylinderGeometry args={[0.032, 0.032, 0.44, 10]} />
              <meshStandardMaterial color="#1e222a" roughness={0.38} metalness={0.86} />
            </mesh>
          ))}
          <mesh position={[0, 0.46, -0.02]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.032, 0.032, 0.88, 10]} />
            <meshStandardMaterial color="#1e222a" roughness={0.38} metalness={0.86} />
          </mesh>
          {/* Orange tow shackles */}
          {[-0.55, 0.55].map((x) => (
            <mesh key={x} position={[x, -0.02, -0.11]}>
              <torusGeometry args={[0.048, 0.015, 8, 16]} />
              <meshStandardMaterial color="#ea580c" roughness={0.35} metalness={0.65} />
            </mesh>
          ))}
        </group>
      )}

      {build.bumperId === 'bumper_stubby_crawler' && (
        <group position={[0, bumperY, bumperZ]}>
          <mesh castShadow>
            <boxGeometry args={[vehicleCfg.widthM * 0.82, 0.18, 0.22]} />
            <meshStandardMaterial color="#14161a" roughness={0.48} metalness={0.84} />
          </mesh>
          {/* Forward angled stinger hoop */}
          <mesh position={[-0.22, 0.34, -0.22]} rotation={[0.55, 0, -0.32]} castShadow>
            <cylinderGeometry args={[0.034, 0.034, 0.72, 10]} />
            <meshStandardMaterial color="#f97316" roughness={0.36} metalness={0.62} />
          </mesh>
          <mesh position={[0.22, 0.34, -0.22]} rotation={[0.55, 0, 0.32]} castShadow>
            <cylinderGeometry args={[0.034, 0.034, 0.72, 10]} />
            <meshStandardMaterial color="#f97316" roughness={0.36} metalness={0.62} />
          </mesh>
          <mesh position={[0, 0.59, -0.37]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.034, 0.034, 0.24, 10]} />
            <meshStandardMaterial color="#f97316" roughness={0.36} metalness={0.62} />
          </mesh>
        </group>
      )}

      {build.bumperId === 'bumper_winch_heavy' && (
        <group position={[0, bumperY, bumperZ]}>
          <mesh castShadow>
            <boxGeometry args={[vehicleCfg.widthM * 0.98, 0.24, 0.22]} />
            <meshStandardMaterial color="#27272a" roughness={0.4} metalness={0.85} />
          </mesh>
          {/* Full wrap-around headlight protection wings */}
          {[-halfW * 0.86, halfW * 0.86].map((x) => (
            <mesh key={x} position={[x, 0.24, -0.02]} castShadow>
              <boxGeometry args={[0.05, 0.36, 0.05]} />
              <meshStandardMaterial color="#d4d4d8" roughness={0.22} metalness={0.92} />
            </mesh>
          ))}
          <mesh position={[0, 0.42, -0.02]} castShadow>
            <boxGeometry args={[vehicleCfg.widthM * 0.92, 0.05, 0.05]} />
            <meshStandardMaterial color="#d4d4d8" roughness={0.22} metalness={0.92} />
          </mesh>
          <mesh position={[0, 0.24, -0.02]}>
            <boxGeometry args={[vehicleCfg.widthM * 0.88, 0.04, 0.04]} />
            <meshStandardMaterial color="#d4d4d8" roughness={0.22} metalness={0.92} />
          </mesh>
        </group>
      )}

      {/* 2. HEAVY RECOVERY WINCH */}
      {build.winchMount && (
        <group position={[0, bumperY + 0.06, bumperZ - 0.14]}>
          <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.075, 0.075, 0.34, 14]} />
            <meshStandardMaterial color="#3f3f46" roughness={0.55} metalness={0.72} />
          </mesh>
          {/* Roller fairlead */}
          <mesh position={[0, 0, -0.08]}>
            <boxGeometry args={[0.26, 0.08, 0.04]} />
            <meshStandardMaterial color="#d4d4d8" roughness={0.25} metalness={0.9} />
          </mesh>
          {/* Red forged recovery hook */}
          <mesh position={[0, -0.03, -0.12]}>
            <torusGeometry args={[0.038, 0.013, 8, 14]} />
            <meshStandardMaterial color="#dc2626" roughness={0.35} metalness={0.55} />
          </mesh>
        </group>
      )}

      {/* 3. HEADLIGHT UPGRADES */}
      {(build.headlightStyleId === 'hl_quad_bar' || build.headlightStyleId === 'hl_led_halo') && (
        <group position={[0, roofY + 0.1, roofZ - roofLen * 0.46]}>
          <mesh castShadow>
            <boxGeometry args={[roofW * 0.92, 0.085, 0.09]} />
            <meshStandardMaterial color="#111318" roughness={0.4} metalness={0.8} />
          </mesh>
          <mesh position={[0, 0, -0.048]}>
            <boxGeometry args={[roofW * 0.86, 0.055, 0.012]} />
            <meshStandardMaterial
              color="#f8fafc"
              emissive="#e0f2fe"
              emissiveIntensity={2.8}
              roughness={0.12}
            />
          </mesh>
        </group>
      )}

      {build.headlightStyleId === 'hl_quad_bar' && (
        <group position={[0, bumperY + 0.44, bumperZ - 0.04]}>
          {[-0.36, -0.12, 0.12, 0.36].map((x) => (
            <group key={x} position={[x, 0, 0]}>
              <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.092, 0.072, 0.1, 14]} />
                <meshStandardMaterial color="#18181b" roughness={0.35} metalness={0.82} />
              </mesh>
              <mesh position={[0, 0, -0.052]}>
                <circleGeometry args={[0.082, 14]} />
                <meshStandardMaterial
                  color="#fffbeb"
                  emissive="#fef3c7"
                  emissiveIntensity={2.5}
                  roughness={0.1}
                />
              </mesh>
            </group>
          ))}
        </group>
      )}

      {(build.headlightStyleId === 'hl_amber_rally' || build.bullbarTrim) && (
        <group position={[0, bumperY + 0.24, bumperZ - 0.05]}>
          {[-0.48, 0.48].map((x) => (
            <group key={x} position={[x, 0, 0]}>
              <mesh castShadow>
                <boxGeometry args={[0.18, 0.11, 0.09]} />
                <meshStandardMaterial color="#18181b" roughness={0.4} metalness={0.8} />
              </mesh>
              <mesh position={[0, 0, -0.048]}>
                <boxGeometry args={[0.15, 0.082, 0.01]} />
                <meshStandardMaterial
                  color="#fde047"
                  emissive="#f59e0b"
                  emissiveIntensity={2.8}
                  roughness={0.15}
                />
              </mesh>
            </group>
          ))}
        </group>
      )}

      {/* 4. EXPEDITION ROOF RACK & OVERLAND GEAR */}
      {build.roofRack && !isTractor && (
        <group position={[0, roofY + 0.05, roofZ]}>
          {/* Perimeter basket rails */}
          <mesh position={[0, 0.04, -roofLen * 0.5]} castShadow>
            <boxGeometry args={[roofW, 0.045, 0.045]} />
            <meshStandardMaterial color="#181a1f" roughness={0.46} metalness={0.8} />
          </mesh>
          <mesh position={[0, 0.04, roofLen * 0.5]} castShadow>
            <boxGeometry args={[roofW, 0.045, 0.045]} />
            <meshStandardMaterial color="#181a1f" roughness={0.46} metalness={0.8} />
          </mesh>
          {[-roofW * 0.5, roofW * 0.5].map((x) => (
            <mesh key={x} position={[x, 0.04, 0]} castShadow>
              <boxGeometry args={[0.045, 0.045, roofLen]} />
              <meshStandardMaterial color="#181a1f" roughness={0.46} metalness={0.8} />
            </mesh>
          ))}
          {/* Recovery sand traction boards (orange) + rugged storage case */}
          <mesh position={[-roofW * 0.24, 0.09, 0.06]} castShadow>
            <boxGeometry args={[0.32, 0.06, Math.min(0.92, roofLen * 0.65)]} />
            <meshStandardMaterial color="#ea580c" roughness={0.55} metalness={0.18} />
          </mesh>
          <mesh position={[roofW * 0.2, 0.14, 0.04]} castShadow>
            <boxGeometry args={[0.42, 0.16, Math.min(0.75, roofLen * 0.55)]} />
            <meshStandardMaterial color="#27272a" roughness={0.6} metalness={0.3} />
          </mesh>
        </group>
      )}

      {/* 5. EXTERNAL TUBULAR ROLL CAGE */}
      {build.rollCage && (
        <group name="External-Roll-Cage">
          {[-halfW * 0.92, halfW * 0.92].map((x) => (
            <group key={x}>
              {/* Front A-pillar exo tube */}
              <mesh position={[x, roofY * 0.64, roofZ - roofLen * 0.48]} rotation={[0.26, 0, 0]} castShadow>
                <cylinderGeometry args={[0.028, 0.028, roofY * 0.72, 10]} />
                <meshStandardMaterial color="#f97316" roughness={0.36} metalness={0.68} />
              </mesh>
              {/* Rear C-pillar exo tube */}
              <mesh position={[x, roofY * 0.64, roofZ + roofLen * 0.48]} castShadow>
                <cylinderGeometry args={[0.028, 0.028, roofY * 0.7, 10]} />
                <meshStandardMaterial color="#f97316" roughness={0.36} metalness={0.68} />
              </mesh>
              {/* Roof side bar */}
              <mesh position={[x, roofY + 0.03, roofZ]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.028, 0.028, roofLen, 10]} />
                <meshStandardMaterial color="#f97316" roughness={0.36} metalness={0.68} />
              </mesh>
            </group>
          ))}
          {/* Roof crossbars */}
          {[-roofLen * 0.44, roofLen * 0.44].map((zOff) => (
            <mesh
              key={zOff}
              position={[0, roofY + 0.03, roofZ + zOff]}
              rotation={[0, 0, Math.PI / 2]}
              castShadow
            >
              <cylinderGeometry args={[0.026, 0.026, halfW * 1.84, 10]} />
              <meshStandardMaterial color="#f97316" roughness={0.36} metalness={0.68} />
            </mesh>
          ))}
        </group>
      )}

      {/* 6. EXHAUST / SNORKEL UPGRADES */}
      {build.exhaustId === 'exh_snorkel_stack' && (
        <group>
          {/* A-pillar Wading Snorkel */}
          <group position={[halfW * 0.96, roofY * 0.56, roofZ - roofLen * 0.54]}>
            <mesh castShadow>
              <cylinderGeometry args={[0.048, 0.052, roofY * 0.76, 12]} />
              <meshStandardMaterial color="#18181b" roughness={0.62} metalness={0.22} />
            </mesh>
            <mesh position={[0, roofY * 0.39, -0.04]} castShadow>
              <boxGeometry args={[0.12, 0.14, 0.16]} />
              <meshStandardMaterial color="#111317" roughness={0.55} metalness={0.28} />
            </mesh>
          </group>
          {/* Vertical Chrome Stack */}
          <group position={[-halfW * 0.88, roofY * 0.65, roofZ + roofLen * 0.52]}>
            <mesh castShadow>
              <cylinderGeometry args={[0.05, 0.054, roofY * 0.95, 14]} />
              <meshStandardMaterial color="#e4e4e7" roughness={0.16} metalness={0.95} />
            </mesh>
            <mesh position={[0, roofY * 0.48, 0.04]} rotation={[0.45, 0, 0]}>
              <cylinderGeometry args={[0.048, 0.05, 0.18, 12]} />
              <meshStandardMaterial color="#d4d4d8" roughness={0.16} metalness={0.95} />
            </mesh>
          </group>
        </group>
      )}

      {build.exhaustId === 'exh_dual_chrome' && (
        <group position={[0, 0.02, halfL + 0.06]}>
          {[-0.45, 0.45].map((x) => (
            <mesh key={x} position={[x, 0, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.048, 0.052, 0.24, 12]} />
              <meshStandardMaterial color="#e4e4e7" roughness={0.14} metalness={0.96} />
            </mesh>
          ))}
        </group>
      )}

      {build.exhaustId === 'exh_rally_side' && (
        <group position={[halfW * 0.96, 0.06, 0.55]}>
          <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.045, 0.05, 0.18, 12]} />
            <meshStandardMaterial color="#a1a1aa" roughness={0.22} metalness={0.92} />
          </mesh>
        </group>
      )}

      {/* 7. WING MIRROR UPGRADES */}
      {build.mirrorStyleId !== 'mir_stock' && !isTractor && (
        <group position={[0, roofY * 0.68, roofZ - roofLen * 0.42]}>
          {[-1, 1].map((side) => {
            const xBase = side * (halfW + (build.mirrorStyleId === 'mir_wide_tow' ? 0.22 : 0.12));
            const col =
              build.mirrorStyleId === 'mir_vintage_chrome'
                ? '#e4e4e7'
                : build.mirrorStyleId === 'mir_rally_aero'
                  ? '#18181b'
                  : '#27272a';
            const metal = build.mirrorStyleId === 'mir_vintage_chrome' ? 0.96 : 0.45;
            return (
              <group key={side} position={[xBase, 0, 0]}>
                <mesh position={[-side * 0.09, 0, 0]}>
                  <boxGeometry args={[0.18, 0.025, 0.025]} />
                  <meshStandardMaterial color={col} roughness={0.25} metalness={metal} />
                </mesh>
                <mesh castShadow>
                  <boxGeometry
                    args={[
                      0.05,
                      build.mirrorStyleId === 'mir_wide_tow' ? 0.28 : 0.18,
                      build.mirrorStyleId === 'mir_wide_tow' ? 0.14 : 0.1,
                    ]}
                  />
                  <meshStandardMaterial color={col} roughness={0.25} metalness={metal} />
                </mesh>
              </group>
            );
          })}
        </group>
      )}

      {/* 8. HEAVY RUBBER MUDGUARDS */}
      {build.mudguards && (
        <group name="Heavy-Mudguards">
          {vehicleCfg.wheels.map((w) => (
            <mesh
              key={`flap-${w.id}`}
              position={[w.anchor[0], w.anchor[1] - 0.16, w.anchor[2] + vehicleCfg.wheelRadius * 0.95]}
              castShadow
            >
              <boxGeometry args={[vehicleCfg.wheelWidth * 1.15, 0.32, 0.022]} />
              <meshStandardMaterial color="#111215" roughness={0.92} metalness={0.05} />
            </mesh>
          ))}
        </group>
      )}

      {/* 9. SIDE RACING DECAL STRIPES */}
      {build.decalHex && (
        <group name="Custom-Decal-Stripes">
          {[-halfW - 0.008, halfW + 0.008].map((x) => (
            <mesh key={x} position={[x, isCar ? 0.42 : 0.62, 0.05]}>
              <boxGeometry args={[0.012, 0.12, vehicleCfg.lengthM * 0.68]} />
              <meshStandardMaterial color={build.decalHex} roughness={0.35} metalness={0.3} />
            </mesh>
          ))}
        </group>
      )}
    </group>
  );
}
