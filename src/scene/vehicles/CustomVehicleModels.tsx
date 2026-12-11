import type * as THREE from 'three';
import type { VehicleConfig } from '../../physics/vehicleConfig';

interface CustomVehicleModelsProps {
  vehicleCfg: VehicleConfig;
  paintHex: string;
  paintRoughness: number;
  paintMetalness: number;
  rimColor: string;
  beadlockColor: string;
  leftHeadlightMat: THREE.MeshStandardMaterial;
  rightHeadlightMat: THREE.MeshStandardMaterial;
  brakeLightMat: THREE.MeshStandardMaterial;
  reverseLightMat: THREE.MeshStandardMaterial;
  leftIndicatorMat: THREE.MeshStandardMaterial;
  rightIndicatorMat: THREE.MeshStandardMaterial;
  frontWheelSteer?: number;
  wheelSpinAngle?: number;
}

/**
 * Distinct, multi-part sculpted 3D models for all new Indian-inspired vehicles:
 * - Modified Cars (Ambassador MK-IV, Malabar Padmini Custom, Gravel Rally, Safari Sedan, Street GT)
 * - Motorcycles (ADV 450, Scrambler 650, Classic 500 Thumper, Dirt 250, Grand Tourer 650)
 * - Specialized Jeep Variants (Willys Vintage Open-Top, Gavi Rock Crawler, Sahyadri Expedition 5-Door)
 * - Expedition Overland 4x4 Truck & Thrissur Agri Utility Hauler
 */
export function CustomVehicleModels({
  vehicleCfg,
  paintHex,
  paintRoughness,
  paintMetalness,
  rimColor,
  beadlockColor,
  leftHeadlightMat,
  rightHeadlightMat,
  brakeLightMat,
  reverseLightMat,
  leftIndicatorMat,
  rightIndicatorMat,
  frontWheelSteer = 0,
  wheelSpinAngle = 0,
}: CustomVehicleModelsProps) {
  const variant = vehicleCfg.bodyVariant;

  // ==========================================================================
  // A. TRUE TWO-WHEEL MOTORCYCLE MODELS (5 Distinct Indian Bikes)
  // ==========================================================================
  if (vehicleCfg.isBike) {
    const isDirt = variant === 'bike_dirt';
    const isTourer = variant === 'bike_tourer';
    const isThumper = variant === 'bike_thumper';
    const isAdv = variant === 'bike_adv';
    const isScrambler = variant === 'bike_scrambler';
    const wheelR = vehicleCfg.wheelRadius;
    const frontZ = -vehicleCfg.wheelbaseM * 0.5;
    const rearZ = vehicleCfg.wheelbaseM * 0.5;
    const hubY = -vehicleCfg.suspensionRestLength * 0.56 - 0.05;
    const forkColor = isDirt ? '#eab308' : isThumper ? '#d4d4d8' : '#71717a';

    const renderBikeWheel = (zPos: number, isFront: boolean) => {
      const tireTube = isFront ? vehicleCfg.wheelWidth * 0.44 : vehicleCfg.wheelWidth * 0.54;
      const majorR = wheelR - tireTube * 0.72;
      return (
        <group
          position={[0, hubY, zPos]}
          rotation={[0, isFront ? frontWheelSteer : 0, 0]}
        >
          <group rotation={[wheelSpinAngle, 0, 0]}>
            {/* Rounded Torus Motorcycle Tyre */}
            <mesh rotation={[0, Math.PI / 2, 0]} castShadow receiveShadow>
              <torusGeometry args={[majorR, tireTube, 14, 28]} />
              <meshStandardMaterial color="#15171b" roughness={0.9} metalness={0.05} />
            </mesh>
            {/* Outer Alloy/Chrome Rim Ring */}
            <mesh rotation={[0, Math.PI / 2, 0]}>
              <torusGeometry args={[majorR * 0.76, 0.022, 10, 24]} />
              <meshStandardMaterial
                color={isThumper ? '#e4e4e7' : beadlockColor}
                roughness={0.22}
                metalness={0.92}
              />
            </mesh>
            {/* Spokes (8 cross spokes) */}
            {[0, 1, 2, 3, 4, 5, 6, 7].map((idx) => (
              <mesh key={idx} rotation={[(idx / 8) * Math.PI, 0, 0]}>
                <cylinderGeometry args={[0.008, 0.008, majorR * 1.48, 6]} />
                <meshStandardMaterial color={rimColor} roughness={0.25} metalness={0.9} />
              </mesh>
            ))}
            {/* Brake disc rotor + hub */}
            <mesh rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[majorR * 0.42, majorR * 0.42, 0.018, 18]} />
              <meshStandardMaterial color="#a1a1aa" roughness={0.26} metalness={0.92} />
            </mesh>
            <mesh rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.055, 0.055, vehicleCfg.wheelWidth * 1.15, 12]} />
              <meshStandardMaterial color="#27272a" roughness={0.4} metalness={0.8} />
            </mesh>
          </group>
        </group>
      );
    };

    return (
      <group name={`Bike-${variant}`}>
        {/* True Centered Front & Rear Wheels */}
        {renderBikeWheel(frontZ, true)}
        {renderBikeWheel(rearZ, false)}

        {/* Tubular Steel Cradle Frame & Swingarm */}
        <mesh position={[0, 0.14, 0.04]} rotation={[0.14, 0, 0]} castShadow>
          <boxGeometry args={[0.14, 0.12, 0.88]} />
          <meshStandardMaterial color="#18181b" roughness={0.48} metalness={0.82} />
        </mesh>
        {/* Rear Dual Swingarm */}
        {[-0.1, 0.1].map((x) => (
          <mesh key={x} position={[x, hubY + 0.08, rearZ * 0.56]} rotation={[-0.15, 0, 0]} castShadow>
            <boxGeometry args={[0.035, 0.055, rearZ * 0.96]} />
            <meshStandardMaterial color="#27272a" roughness={0.42} metalness={0.85} />
          </mesh>
        ))}
        {/* Rear Shocks / Monoshock */}
        <mesh position={[0, 0.12, 0.34]} rotation={[-0.45, 0, 0]}>
          <cylinderGeometry args={[0.036, 0.036, 0.44, 10]} />
          <meshStandardMaterial color="#f97316" roughness={0.35} metalness={0.65} />
        </mesh>

        {/* Air/Oil-Cooled Engine Block with Cylinder Cooling Fins */}
        <group position={[0, 0.06, 0.02]}>
          <mesh castShadow>
            <boxGeometry args={[0.28, 0.32, 0.34]} />
            <meshStandardMaterial color="#27272a" roughness={0.42} metalness={0.82} />
          </mesh>
          {[-0.08, -0.02, 0.04, 0.1].map((fy) => (
            <mesh key={fy} position={[0, fy + 0.08, -0.04]}>
              <boxGeometry args={[0.31, 0.018, 0.26]} />
              <meshStandardMaterial
                color={isThumper ? '#d4d4d8' : '#52525b'}
                roughness={0.28}
                metalness={0.88}
              />
            </mesh>
          ))}
          {/* Skid Plate / Bash Guard */}
          <mesh position={[0, -0.18, -0.08]} rotation={[0.45, 0, 0]} castShadow>
            <boxGeometry args={[0.24, 0.025, 0.34]} />
            <meshStandardMaterial color="#a1a1aa" roughness={0.35} metalness={0.85} />
          </mesh>
        </group>

        {/* Sculpted Fuel Tank */}
        <group position={[0, 0.44, -0.14]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[isDirt ? 0.24 : 0.34, isDirt ? 0.2 : 0.26, 0.52]} />
            <meshStandardMaterial
              color={paintHex}
              roughness={paintRoughness}
              metalness={paintMetalness}
            />
          </mesh>
          <mesh position={[0, 0.13, 0.02]}>
            <cylinderGeometry args={[0.035, 0.035, 0.025, 12]} />
            <meshStandardMaterial color="#d4d4d8" roughness={0.2} metalness={0.94} />
          </mesh>
          {/* Knee grip pads */}
          {[-0.175, 0.175].map((x) => (
            <mesh key={x} position={[x, -0.02, 0.05]}>
              <boxGeometry args={[0.018, 0.11, 0.22]} />
              <meshStandardMaterial color="#18181b" roughness={0.92} metalness={0.05} />
            </mesh>
          ))}
        </group>

        {/* Rider Saddle & Tail Section */}
        <mesh position={[0, isDirt ? 0.46 : 0.36, 0.38]} rotation={[isDirt ? 0.08 : 0.02, 0, 0]} castShadow>
          <boxGeometry args={[isDirt ? 0.2 : 0.28, 0.12, 0.64]} />
          <meshStandardMaterial
            color={isThumper || isScrambler ? '#5c3317' : '#18181b'}
            roughness={0.85}
            metalness={0.05}
          />
        </mesh>
        {/* Rear Mudguard / Tail Fairing */}
        <mesh position={[0, 0.34, rearZ - 0.06]} rotation={[-0.25, 0, 0]} castShadow>
          <boxGeometry args={[0.2, 0.04, 0.44]} />
          <meshStandardMaterial
            color={paintHex}
            roughness={paintRoughness}
            metalness={paintMetalness}
          />
        </mesh>

        {/* Exhaust Header + Muffler Silencer */}
        <mesh
          position={[0.19, isScrambler ? 0.24 : 0.04, 0.34]}
          rotation={[isScrambler || isDirt ? 0.22 : 0.06, 0, 0]}
          castShadow
        >
          <cylinderGeometry args={[0.042, 0.052, 0.88, 12]} />
          <meshStandardMaterial
            color={isThumper || isScrambler ? '#e4e4e7' : '#3f3f46'}
            roughness={isThumper ? 0.14 : 0.36}
            metalness={0.92}
          />
        </mesh>

        {/* Front Steerable Fork Assembly, Handlebars, Headlight & Windscreen */}
        <group position={[0, 0.46, frontZ + 0.16]} rotation={[0, frontWheelSteer, 0]}>
          {/* Twin Front Telescopic Forks */}
          {[-0.1, 0.1].map((x) => (
            <mesh key={x} position={[x, -0.22, -0.09]} rotation={[-0.36, 0, 0]} castShadow>
              <cylinderGeometry args={[0.024, 0.022, 0.82, 10]} />
              <meshStandardMaterial color={forkColor} roughness={0.24} metalness={0.9} />
            </mesh>
          ))}
          {/* Wide Handlebars & Grips */}
          <mesh position={[0, 0.22, 0.04]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.016, 0.016, 0.78, 10]} />
            <meshStandardMaterial color="#d4d4d8" roughness={0.28} metalness={0.88} />
          </mesh>
          {[-0.34, 0.34].map((x) => (
            <mesh key={x} position={[x, 0.22, 0.04]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.023, 0.023, 0.14, 10]} />
              <meshStandardMaterial color="#111317" roughness={0.92} metalness={0.05} />
            </mesh>
          ))}
          {/* Digital / Twin Analog Speedo Pod */}
          <mesh position={[0, 0.26, -0.06]} rotation={[-0.45, 0, 0]}>
            <boxGeometry args={[0.16, 0.09, 0.05]} />
            <meshStandardMaterial color="#0f172a" emissive="#0ea5e9" emissiveIntensity={0.45} />
          </mesh>
          {/* Round / Enduro Headlight */}
          <mesh position={[0, 0.09, -0.18]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.095, 0.08, 0.14, 16]} />
            <meshStandardMaterial
              color={isThumper ? '#e4e4e7' : '#18181b'}
              roughness={0.28}
              metalness={0.85}
            />
          </mesh>
          <mesh position={[0, 0.09, -0.252]} material={leftHeadlightMat}>
            <circleGeometry args={[0.084, 16]} />
          </mesh>
          {/* Front Fender (High beak on ADV/Dirt, hugged on Classic/Tourer) */}
          <mesh
            position={[0, isAdv || isDirt ? -0.04 : -0.26, -0.26]}
            rotation={[isAdv || isDirt ? 0.14 : 0.3, 0, 0]}
            castShadow
          >
            <boxGeometry args={[0.16, 0.035, 0.38]} />
            <meshStandardMaterial
              color={paintHex}
              roughness={paintRoughness}
              metalness={paintMetalness}
            />
          </mesh>
          {/* Tall Touring / ADV Windscreen */}
          {(isAdv || isTourer) && (
            <mesh position={[0, 0.36, -0.17]} rotation={[-0.35, 0, 0]}>
              <boxGeometry args={[isTourer ? 0.42 : 0.3, isTourer ? 0.46 : 0.34, 0.02]} />
              <meshStandardMaterial
                color="#cbd5e1"
                transparent
                opacity={0.34}
                roughness={0.08}
                metalness={0.2}
              />
            </mesh>
          )}
        </group>

        {/* Grand Tourer Aluminum Panniers */}
        {isTourer && (
          <group position={[0, 0.28, 0.56]}>
            {[-0.31, 0.31].map((x) => (
              <mesh key={x} position={[x, 0, 0]} castShadow>
                <boxGeometry args={[0.2, 0.34, 0.44]} />
                <meshStandardMaterial color="#a1a1aa" roughness={0.32} metalness={0.82} />
              </mesh>
            ))}
          </group>
        )}

        {/* Tail Light & Indicators */}
        <mesh position={[0, 0.34, rearZ + 0.16]} material={brakeLightMat}>
          <boxGeometry args={[0.12, 0.06, 0.04]} />
        </mesh>
        <mesh position={[-0.13, 0.34, rearZ + 0.14]} material={leftIndicatorMat}>
          <boxGeometry args={[0.05, 0.035, 0.035]} />
        </mesh>
        <mesh position={[0.13, 0.34, rearZ + 0.14]} material={rightIndicatorMat}>
          <boxGeometry args={[0.05, 0.035, 0.035]} />
        </mesh>
      </group>
    );
  }

  // ==========================================================================
  // B. MODIFIED INDIAN CARS (5 Distinct Sculpted Car Bodies)
  // ==========================================================================
  if (
    variant === 'car_ambassador' ||
    variant === 'car_padmini' ||
    variant === 'car_rally' ||
    variant === 'car_safari_sedan' ||
    variant === 'car_street_gt'
  ) {
    const isAmb = variant === 'car_ambassador';
    const isRally = variant === 'car_rally';
    const isGT = variant === 'car_street_gt';
    const isSafari = variant === 'car_safari_sedan';

    const bodyW = vehicleCfg.widthM * 0.94;
    const bodyL = vehicleCfg.lengthM * 0.95;
    const lowerY = isSafari ? 0.36 : isGT ? 0.22 : 0.28;
    const lowerH = isGT ? 0.48 : 0.56;
    const cabinW = bodyW * (isAmb ? 0.84 : 0.88);
    const cabinH = isGT ? 0.44 : isAmb ? 0.58 : 0.52;
    const cabinL = isRally ? bodyL * 0.54 : bodyL * 0.46;
    const cabinZ = isRally ? 0.24 : 0.08;

    return (
      <group name={`Car-${variant}`}>
        {/* Main Lower Sculpted Body Tub */}
        <mesh position={[0, lowerY, 0]} castShadow receiveShadow>
          <boxGeometry args={[bodyW, lowerH, bodyL]} />
          <meshStandardMaterial
            color={paintHex}
            roughness={paintRoughness}
            metalness={paintMetalness}
          />
        </mesh>

        {/* Rounded Heritage Hood & Boot Contours (Ambassador signature dome) */}
        {isAmb && (
          <>
            <mesh position={[0, lowerY + 0.3, -bodyL * 0.31]} castShadow>
              <boxGeometry args={[bodyW * 0.72, 0.12, bodyL * 0.34]} />
              <meshStandardMaterial
                color={paintHex}
                roughness={paintRoughness}
                metalness={paintMetalness}
              />
            </mesh>
            {/* Chrome side trim beltline */}
            {[-bodyW * 0.505, bodyW * 0.505].map((x) => (
              <mesh key={x} position={[x, lowerY + 0.06, 0]}>
                <boxGeometry args={[0.015, 0.035, bodyL * 0.92]} />
                <meshStandardMaterial color="#e4e4e7" roughness={0.14} metalness={0.96} />
              </mesh>
            ))}
          </>
        )}

        {/* Greenhouse Cabin */}
        <mesh position={[0, lowerY + lowerH * 0.5 + cabinH * 0.46, cabinZ]} castShadow receiveShadow>
          <boxGeometry args={[cabinW, cabinH, cabinL]} />
          <meshStandardMaterial
            color={paintHex}
            roughness={paintRoughness}
            metalness={paintMetalness}
          />
        </mesh>
        {/* Front & Rear Tinted Glass Windscreens + Side Glass */}
        <mesh
          position={[0, lowerY + lowerH * 0.5 + cabinH * 0.44, cabinZ - cabinL * 0.505]}
          rotation={[0.26, 0, 0]}
        >
          <boxGeometry args={[cabinW * 0.88, cabinH * 0.78, 0.03]} />
          <meshStandardMaterial color="#0f172a" roughness={0.08} metalness={0.85} />
        </mesh>
        <mesh
          position={[0, lowerY + lowerH * 0.5 + cabinH * 0.44, cabinZ + cabinL * 0.505]}
          rotation={[-0.24, 0, 0]}
        >
          <boxGeometry args={[cabinW * 0.86, cabinH * 0.74, 0.03]} />
          <meshStandardMaterial color="#0f172a" roughness={0.08} metalness={0.85} />
        </mesh>
        {[-cabinW * 0.505, cabinW * 0.505].map((x) => (
          <mesh key={x} position={[x, lowerY + lowerH * 0.5 + cabinH * 0.44, cabinZ]}>
            <boxGeometry args={[0.02, cabinH * 0.68, cabinL * 0.82]} />
            <meshStandardMaterial color="#111827" roughness={0.1} metalness={0.82} />
          </mesh>
        ))}

        {/* Widebody Fender Flares (Rally / GT / Safari / Padmini Custom) */}
        {!isAmb &&
          vehicleCfg.wheels.map((w) => (
            <mesh
              key={`arch-${w.id}`}
              position={[Math.sign(w.anchor[0]) * (bodyW * 0.5 + 0.02), lowerY - 0.08, w.anchor[2]]}
              castShadow
            >
              <boxGeometry args={[0.08, 0.24, vehicleCfg.wheelRadius * 2.15]} />
              <meshStandardMaterial
                color={isSafari ? '#18181b' : paintHex}
                roughness={isSafari ? 0.85 : paintRoughness}
                metalness={isSafari ? 0.15 : paintMetalness}
              />
            </mesh>
          ))}

        {/* Front Grille + Chrome or Matte Bumpers */}
        <mesh position={[0, lowerY + 0.02, -bodyL * 0.504]}>
          <boxGeometry args={[bodyW * 0.54, 0.24, 0.03]} />
          <meshStandardMaterial
            color={isAmb ? '#d4d4d8' : '#111317'}
            roughness={isAmb ? 0.2 : 0.6}
            metalness={isAmb ? 0.94 : 0.5}
          />
        </mesh>
        <mesh position={[0, lowerY - 0.18, -bodyL * 0.52]} castShadow>
          <boxGeometry args={[bodyW * 1.02, 0.12, 0.14]} />
          <meshStandardMaterial
            color={isAmb ? '#e4e4e7' : '#18181b'}
            roughness={isAmb ? 0.16 : 0.48}
            metalness={isAmb ? 0.96 : 0.65}
          />
        </mesh>
        <mesh position={[0, lowerY - 0.18, bodyL * 0.52]} castShadow>
          <boxGeometry args={[bodyW * 1.02, 0.12, 0.14]} />
          <meshStandardMaterial
            color={isAmb ? '#e4e4e7' : '#18181b'}
            roughness={isAmb ? 0.16 : 0.48}
            metalness={isAmb ? 0.96 : 0.65}
          />
        </mesh>

        {/* Rally Hood Scoop, Quad Pod Lights & Big Rear Wing */}
        {(isRally || isGT) && (
          <>
            {/* Hood intake scoop */}
            <mesh position={[0, lowerY + lowerH * 0.5 + 0.04, -bodyL * 0.24]} castShadow>
              <boxGeometry args={[0.48, 0.08, 0.42]} />
              <meshStandardMaterial color="#18181b" roughness={0.42} metalness={0.6} />
            </mesh>
            {/* Rear Wing Spoiler */}
            <group position={[0, lowerY + lowerH * 0.5 + (isGT ? 0.26 : 0.34), bodyL * 0.44]}>
              <mesh castShadow>
                <boxGeometry args={[bodyW * 0.96, 0.05, 0.24]} />
                <meshStandardMaterial color="#18181b" roughness={0.35} metalness={0.65} />
              </mesh>
              {[-bodyW * 0.34, bodyW * 0.34].map((x) => (
                <mesh key={x} position={[x, -0.15, 0]}>
                  <boxGeometry args={[0.04, 0.28, 0.14]} />
                  <meshStandardMaterial color="#f97316" roughness={0.35} metalness={0.5} />
                </mesh>
              ))}
            </group>
          </>
        )}

        {/* Safari Battle-Wagon Aluminum Skid Plate */}
        {isSafari && (
          <mesh position={[0, lowerY - 0.28, -bodyL * 0.44]} rotation={[0.42, 0, 0]}>
            <boxGeometry args={[bodyW * 0.62, 0.04, 0.45]} />
            <meshStandardMaterial color="#a1a1aa" roughness={0.38} metalness={0.82} />
          </mesh>
        )}

        {/* Headlights (Round heritage lamps on Ambassador/Padmini, sleek on GT/Rally) */}
        {[-bodyW * 0.36, bodyW * 0.36].map((x, idx) => (
          <mesh
            key={x}
            position={[x, lowerY + 0.06, -bodyL * 0.506]}
            rotation={[Math.PI / 2, 0, 0]}
            material={idx === 0 ? leftHeadlightMat : rightHeadlightMat}
          >
            {isAmb || variant === 'car_padmini' ? (
              <cylinderGeometry args={[0.095, 0.095, 0.03, 16]} />
            ) : (
              <boxGeometry args={[0.26, 0.03, 0.1]} />
            )}
          </mesh>
        ))}

        {/* Tail Lights, Reverse Lamps & Indicators */}
        {[-bodyW * 0.38, bodyW * 0.38].map((x) => (
          <mesh key={`tail-${x}`} position={[x, lowerY + 0.06, bodyL * 0.506]} material={brakeLightMat}>
            <boxGeometry args={[0.24, 0.1, 0.025]} />
          </mesh>
        ))}
        {[-bodyW * 0.22, bodyW * 0.22].map((x) => (
          <mesh key={`rev-${x}`} position={[x, lowerY + 0.06, bodyL * 0.506]} material={reverseLightMat}>
            <boxGeometry args={[0.09, 0.08, 0.025]} />
          </mesh>
        ))}
        <mesh position={[-bodyW * 0.46, lowerY + 0.06, -bodyL * 0.49]} material={leftIndicatorMat}>
          <boxGeometry args={[0.06, 0.06, 0.04]} />
        </mesh>
        <mesh position={[bodyW * 0.46, lowerY + 0.06, -bodyL * 0.49]} material={rightIndicatorMat}>
          <boxGeometry args={[0.06, 0.06, 0.04]} />
        </mesh>
      </group>
    );
  }

  // ==========================================================================
  // C. SPECIALIZED JEEP VARIANTS (Willys Vintage, Rock Crawler, Expedition 5-Door)
  // ==========================================================================
  if (
    variant === 'jeep_willys' ||
    variant === 'jeep_crawler' ||
    variant === 'jeep_expedition' ||
    variant === 'jeep_lifted'
  ) {
    const isWillys = variant === 'jeep_willys';
    const isCrawler = variant === 'jeep_crawler';
    const isExp = variant === 'jeep_expedition';
    const bodyW = vehicleCfg.widthM * 0.86;
    const bodyL = vehicleCfg.lengthM * 0.92;

    return (
      <group name={`Jeep-${variant}`}>
        {/* Lower Armored Tub */}
        <mesh position={[0, 0.42, 0.26]} castShadow receiveShadow>
          <boxGeometry args={[bodyW, 0.52, bodyL * 0.62]} />
          <meshStandardMaterial
            color={paintHex}
            roughness={paintRoughness}
            metalness={paintMetalness}
          />
        </mesh>
        {/* Sculpted Hood / Bonnet */}
        <mesh position={[0, 0.58, -bodyL * 0.28]} castShadow receiveShadow>
          <boxGeometry args={[bodyW * 0.74, 0.44, bodyL * 0.38]} />
          <meshStandardMaterial
            color={paintHex}
            roughness={paintRoughness}
            metalness={paintMetalness}
          />
        </mesh>
        {/* Flat High-Clearance Off-Road Fenders */}
        {[-bodyW * 0.48, bodyW * 0.48].map((x) => (
          <mesh key={x} position={[x, 0.52, -bodyL * 0.28]} castShadow>
            <boxGeometry args={[0.24, 0.07, bodyL * 0.36]} />
            <meshStandardMaterial
              color={isCrawler ? '#18181b' : paintHex}
              roughness={0.55}
              metalness={0.3}
            />
          </mesh>
        ))}

        {/* Iconic 7-Slot Vertical Grille + Round Lamps */}
        <mesh position={[0, 0.56, -bodyL * 0.475]}>
          <boxGeometry args={[bodyW * 0.72, 0.42, 0.05]} />
          <meshStandardMaterial color={paintHex} roughness={paintRoughness} metalness={paintMetalness} />
        </mesh>
        {[-0.24, -0.16, -0.08, 0, 0.08, 0.16, 0.24].map((gx) => (
          <mesh key={gx} position={[gx, 0.56, -bodyL * 0.502]}>
            <boxGeometry args={[0.042, 0.28, 0.02]} />
            <meshStandardMaterial color="#090a0d" roughness={0.75} metalness={0.25} />
          </mesh>
        ))}
        {[-0.44, 0.44].map((x, idx) => (
          <mesh
            key={x}
            position={[x, 0.59, -bodyL * 0.504]}
            rotation={[Math.PI / 2, 0, 0]}
            material={idx === 0 ? leftHeadlightMat : rightHeadlightMat}
          >
            <cylinderGeometry args={[0.095, 0.095, 0.03, 16]} />
          </mesh>
        ))}

        {/* Windshield Frame */}
        <mesh position={[0, 1.06, -0.38]} rotation={[0.14, 0, 0]} castShadow>
          <boxGeometry args={[bodyW * 0.92, 0.58, 0.06]} />
          <meshStandardMaterial color={paintHex} roughness={paintRoughness} metalness={paintMetalness} />
        </mesh>
        <mesh position={[0, 1.06, -0.39]} rotation={[0.14, 0, 0]}>
          <boxGeometry args={[bodyW * 0.8, 0.44, 0.065]} />
          <meshStandardMaterial color="#111827" transparent opacity={0.48} roughness={0.08} metalness={0.6} />
        </mesh>

        {/* Roof / Cage Type per Variant */}
        {isWillys || isCrawler ? (
          /* Open-Top Roll Bar Cage */
          <group>
            {[-bodyW * 0.44, bodyW * 0.44].map((x) => (
              <group key={x}>
                <mesh position={[x, 1.08, 0.35]} castShadow>
                  <cylinderGeometry args={[0.032, 0.032, 0.72, 10]} />
                  <meshStandardMaterial color={isCrawler ? '#f97316' : '#18181b'} roughness={0.4} metalness={0.75} />
                </mesh>
                <mesh position={[x, 1.02, 1.05]} rotation={[0.45, 0, 0]} castShadow>
                  <cylinderGeometry args={[0.03, 0.03, 0.84, 10]} />
                  <meshStandardMaterial color={isCrawler ? '#f97316' : '#18181b'} roughness={0.4} metalness={0.75} />
                </mesh>
                <mesh position={[x, 1.4, 0.02]} rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[0.03, 0.03, 0.82, 10]} />
                  <meshStandardMaterial color={isCrawler ? '#f97316' : '#18181b'} roughness={0.4} metalness={0.75} />
                </mesh>
              </group>
            ))}
            <mesh position={[0, 1.4, 0.35]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.032, 0.032, bodyW * 0.88, 10]} />
              <meshStandardMaterial color={isCrawler ? '#f97316' : '#18181b'} roughness={0.4} metalness={0.75} />
            </mesh>
          </group>
        ) : (
          /* Hardtop Cabin + Expedition Rooftop Tent */
          <group>
            <mesh position={[0, 1.12, 0.48]} castShadow receiveShadow>
              <boxGeometry args={[bodyW * 0.94, 0.66, bodyL * 0.54]} />
              <meshStandardMaterial color="#181a1f" roughness={0.62} metalness={0.28} />
            </mesh>
            {isExp && (
              /* Clamshell Overland Rooftop Tent + Jerrycans */
              <group position={[0, 1.56, 0.45]}>
                <mesh castShadow>
                  <boxGeometry args={[bodyW * 0.88, 0.24, bodyL * 0.48]} />
                  <meshStandardMaterial color="#3f3f46" roughness={0.68} metalness={0.24} />
                </mesh>
                <mesh position={[0, 0.13, 0]}>
                  <boxGeometry args={[bodyW * 0.9, 0.05, bodyL * 0.5]} />
                  <meshStandardMaterial color="#18181b" roughness={0.45} metalness={0.6} />
                </mesh>
              </group>
            )}
          </group>
        )}

        {/* Rear Mounted Spare Wheel & Tail Lamps */}
        <mesh position={[0, 0.68, bodyL * 0.52]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[vehicleCfg.wheelRadius * 0.86, vehicleCfg.wheelRadius * 0.86, 0.26, 20]} />
          <meshStandardMaterial color="#15171b" roughness={0.9} metalness={0.05} />
        </mesh>
        {[-bodyW * 0.4, bodyW * 0.4].map((x) => (
          <mesh key={x} position={[x, 0.52, bodyL * 0.5]} material={brakeLightMat}>
            <boxGeometry args={[0.14, 0.14, 0.04]} />
          </mesh>
        ))}
        <mesh position={[-bodyW * 0.36, 0.34, bodyL * 0.5]} material={reverseLightMat}>
          <boxGeometry args={[0.1, 0.06, 0.04]} />
        </mesh>
        <mesh position={[bodyW * 0.36, 0.34, bodyL * 0.5]} material={reverseLightMat}>
          <boxGeometry args={[0.1, 0.06, 0.04]} />
        </mesh>
        <mesh position={[-bodyW * 0.45, 0.42, -bodyL * 0.49]} material={leftIndicatorMat}>
          <boxGeometry args={[0.07, 0.05, 0.04]} />
        </mesh>
        <mesh position={[bodyW * 0.45, 0.42, -bodyL * 0.49]} material={rightIndicatorMat}>
          <boxGeometry args={[0.07, 0.05, 0.04]} />
        </mesh>
      </group>
    );
  }

  // ==========================================================================
  // D. IDUKKI OVERLAND 4x4 EXPEDITION TRUCK
  // ==========================================================================
  if (variant === 'truck_expedition_4x4') {
    return (
      <group name="Truck-Overland-4x4">
        {/* Armored Cab-Over Truck Cab */}
        <mesh position={[0, 1.18, -1.55]} castShadow receiveShadow>
          <boxGeometry args={[1.98, 1.48, 1.62]} />
          <meshStandardMaterial color={paintHex} roughness={paintRoughness} metalness={paintMetalness} />
        </mesh>
        <mesh position={[0, 1.42, -2.37]}>
          <boxGeometry args={[1.76, 0.62, 0.04]} />
          <meshStandardMaterial color="#0f172a" roughness={0.1} metalness={0.82} />
        </mesh>
        {/* Heavy Steel Front Bumper */}
        <mesh position={[0, 0.34, -2.44]} castShadow>
          <boxGeometry args={[2.06, 0.34, 0.24]} />
          <meshStandardMaterial color="#18181b" roughness={0.5} metalness={0.8} />
        </mesh>
        {/* Armored Expedition Habitat Box */}
        <mesh position={[0, 1.42, 0.92]} castShadow receiveShadow>
          <boxGeometry args={[2.04, 1.68, 3.05]} />
          <meshStandardMaterial color="#3f3f46" roughness={0.58} metalness={0.34} />
        </mesh>
        {/* Orange expedition stripe & side windows */}
        {[-1.03, 1.03].map((x) => (
          <group key={x}>
            <mesh position={[x, 1.06, 0.92]}>
              <boxGeometry args={[0.02, 0.14, 2.95]} />
              <meshStandardMaterial color="#f97316" roughness={0.4} metalness={0.35} />
            </mesh>
            <mesh position={[x, 1.56, 0.55]}>
              <boxGeometry args={[0.03, 0.44, 0.78]} />
              <meshStandardMaterial color="#111827" roughness={0.12} metalness={0.8} />
            </mesh>
          </group>
        ))}
        {/* Roof Solar Array */}
        <mesh position={[0, 2.3, 0.92]}>
          <boxGeometry args={[1.76, 0.06, 2.6]} />
          <meshStandardMaterial color="#1e293b" roughness={0.2} metalness={0.78} />
        </mesh>
        {/* Headlights & Rear Lamps */}
        {[-0.72, 0.72].map((x, idx) => (
          <mesh
            key={x}
            position={[x, 0.58, -2.38]}
            material={idx === 0 ? leftHeadlightMat : rightHeadlightMat}
          >
            <boxGeometry args={[0.3, 0.16, 0.04]} />
          </mesh>
        ))}
        {[-0.78, 0.78].map((x) => (
          <mesh key={x} position={[x, 0.62, 2.46]} material={brakeLightMat}>
            <boxGeometry args={[0.26, 0.14, 0.04]} />
          </mesh>
        ))}
        <mesh position={[-0.78, 0.46, 2.46]} material={reverseLightMat}>
          <boxGeometry args={[0.16, 0.08, 0.04]} />
        </mesh>
        <mesh position={[0.78, 0.46, 2.46]} material={reverseLightMat}>
          <boxGeometry args={[0.16, 0.08, 0.04]} />
        </mesh>
      </group>
    );
  }

  return null;
}

/** Returns true if a VehicleConfig uses the new CustomVehicleModels renderer */
export function usesCustomVehicleModel(cfg: VehicleConfig): boolean {
  if (cfg.isBike) return true;
  return (
    cfg.bodyVariant === 'car_ambassador' ||
    cfg.bodyVariant === 'car_padmini' ||
    cfg.bodyVariant === 'car_rally' ||
    cfg.bodyVariant === 'car_safari_sedan' ||
    cfg.bodyVariant === 'car_street_gt' ||
    cfg.bodyVariant === 'jeep_willys' ||
    cfg.bodyVariant === 'jeep_crawler' ||
    cfg.bodyVariant === 'jeep_expedition' ||
    cfg.bodyVariant === 'jeep_lifted' ||
    cfg.bodyVariant === 'truck_expedition_4x4'
  );
}
