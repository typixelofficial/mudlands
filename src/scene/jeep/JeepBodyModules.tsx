import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { WindshieldSystem, type WindshieldHandle } from './WindshieldSystem';
import { useGameStore } from '../../store/useGameStore';

interface JeepBodyModulesProps {
  leftHeadlightMat: THREE.MeshStandardMaterial;
  rightHeadlightMat: THREE.MeshStandardMaterial;
  roofBarMat: THREE.MeshStandardMaterial;
  brakeLightMat: THREE.MeshStandardMaterial;
  reverseLightMat: THREE.MeshStandardMaterial;
  leftIndicatorMat: THREE.MeshStandardMaterial;
  rightIndicatorMat: THREE.MeshStandardMaterial;
  leftBeamMat: THREE.MeshBasicMaterial;
  rightBeamMat: THREE.MeshBasicMaterial;
  bodyDamageOverlayRef: React.RefObject<THREE.Group | null>;
  frontBumperRef: React.RefObject<THREE.Group | null>;
  tireMap: THREE.CanvasTexture;
  tireBumpMap: THREE.CanvasTexture;
  windshieldRef: React.RefObject<WindshieldHandle | null>;
  leftHeadlightRef: React.RefObject<THREE.SpotLight | null>;
  rightHeadlightRef: React.RefObject<THREE.SpotLight | null>;
  leftTargetRef: React.RefObject<THREE.Object3D | null>;
  rightTargetRef: React.RefObject<THREE.Object3D | null>;
  paintHex: string;
  paintRoughness: number;
  paintMetalness: number;
  decalHex: string;
  showRoofCargo: boolean;
  showBullbarTrim: boolean;
}

/**
 * Overhauled Detailed 3D Exterior Assembly for the Malabar 4x4 MK-I (4.0m L x 1.8m W x 1.9m H):
 * - Hollow open cabin tub (zero interior-blocking solid boxes!) with separate body panels
 * - Sculpted beveled bonnet with power bulge, louvers, hood clasps & cowl vents
 * - Detailed 7-slot front grille with inner radiator core, projector headlights, halo DRLs & blinking indicators
 * - Door panel seams, external steel door hinges, recessed door handles & lock cylinders
 * - Contoured wheel-arch fender flares & flexible rubber mudguards/mudflaps behind all 4 wheels
 * - Detailed steel bullbar bumper, winch drum, fairlead, fog lamps & recovery shackles
 * - Full underbody ladder frame, skid plates, differentials, muffler & stainless exhaust tailpipe
 * - Articulated side mirrors positioned in authentic driver cockpit sightlines
 * - Integrated 3D WindshieldSystem with working wipers & rain/mud/fog glass shader
 */
export function JeepBodyModules({
  leftHeadlightMat,
  rightHeadlightMat,
  roofBarMat,
  brakeLightMat,
  reverseLightMat,
  leftIndicatorMat,
  rightIndicatorMat,
  leftBeamMat,
  rightBeamMat,
  bodyDamageOverlayRef,
  frontBumperRef,
  tireMap,
  tireBumpMap,
  windshieldRef,
  leftHeadlightRef,
  rightHeadlightRef,
  leftTargetRef,
  rightTargetRef,
  paintHex,
  paintRoughness,
  paintMetalness,
  decalHex,
  showRoofCargo,
  showBullbarTrim,
}: JeepBodyModulesProps) {
  const leftDoorGlassRef = useRef<THREE.Group>(null);
  const rightDoorGlassRef = useRef<THREE.Group>(null);

  useFrame(() => {
    const { leftWindowOpen, rightWindowOpen } = useGameStore.getState();
    if (leftDoorGlassRef.current) {
      leftDoorGlassRef.current.position.y = 0.98 - leftWindowOpen * 0.44;
    }
    if (rightDoorGlassRef.current) {
      rightDoorGlassRef.current.position.y = 0.98 - rightWindowOpen * 0.44;
    }
  });
  // Sculpted extruded geometries for authentic beveled automotive body panels
  const { bonnetGeo, fenderFlareGeo, exhaustTubeGeo, roofCapGeo } = useMemo(() => {
    // 1. Contoured tapered off-road bonnet with bevels
    const bonnetShape = new THREE.Shape();
    bonnetShape.moveTo(-0.7, 0);
    bonnetShape.lineTo(0.7, 0);
    bonnetShape.lineTo(0.62, 1.24);
    bonnetShape.lineTo(-0.62, 1.24);
    bonnetShape.closePath();

    const bonnet = new THREE.ExtrudeGeometry(bonnetShape, {
      depth: 0.08,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.035,
      bevelSegments: 3,
    });
    bonnet.rotateX(-Math.PI / 2);
    bonnet.translate(0, 0.62, -0.5);

    // 2. Arched trapezoidal wheel-arch fender flare
    const flareShape = new THREE.Shape();
    flareShape.moveTo(-0.5, -0.14);
    flareShape.lineTo(-0.34, 0.13);
    flareShape.lineTo(0.34, 0.13);
    flareShape.lineTo(0.5, -0.14);
    flareShape.lineTo(0.41, -0.14);
    flareShape.lineTo(0.28, 0.04);
    flareShape.lineTo(-0.28, 0.04);
    flareShape.lineTo(-0.41, -0.14);
    flareShape.closePath();

    const flare = new THREE.ExtrudeGeometry(flareShape, {
      depth: 0.21,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    flare.rotateY(Math.PI / 2);

    // 3. Underbody stainless exhaust pipe routing from engine bay past muffler to rear tailpipe
    const exhaustCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.24, 0.06, -1.1),
      new THREE.Vector3(-0.32, -0.05, -0.35),
      new THREE.Vector3(-0.36, -0.06, 0.65),
      new THREE.Vector3(-0.44, -0.02, 1.38),
      new THREE.Vector3(-0.5, 0.04, 1.94),
    ]);
    const exhaust = new THREE.TubeGeometry(exhaustCurve, 20, 0.032, 8, false);

    // 4. Beveled hardtop roof shell
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-0.75, -0.96);
    roofShape.lineTo(0.75, -0.96);
    roofShape.lineTo(0.75, 1.06);
    roofShape.lineTo(-0.75, 1.06);
    roofShape.closePath();

    const roof = new THREE.ExtrudeGeometry(roofShape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 2,
    });
    roof.rotateX(Math.PI / 2);

    return {
      bonnetGeo: bonnet,
      fenderFlareGeo: flare,
      exhaustTubeGeo: exhaust,
      roofCapGeo: roof,
    };
  }, []);

  // Shared calibrated PBR materials (metallic clearcoat paint, HDPE matte trim, brushed steel)
  const mats = useMemo(() => {
    return {
      bodyPaint: new THREE.MeshPhysicalMaterial({
        color: '#2e3d30', // Malabar Forest Olive metallic
        roughness: 0.26,
        metalness: 0.44,
        clearcoat: 0.88,
        clearcoatRoughness: 0.14,
      }),
      accentStripe: new THREE.MeshPhysicalMaterial({
        color: '#ea580c',
        roughness: 0.3,
        metalness: 0.2,
        clearcoat: 0.65,
      }),
      mattePlastic: new THREE.MeshStandardMaterial({
        color: '#16191e',
        roughness: 0.86,
        metalness: 0.12,
      }),
      powderSteel: new THREE.MeshStandardMaterial({
        color: '#1b1f26',
        roughness: 0.52,
        metalness: 0.78,
      }),
      brushedMetal: new THREE.MeshStandardMaterial({
        color: '#94a3b8',
        roughness: 0.28,
        metalness: 0.9,
      }),
      chrome: new THREE.MeshStandardMaterial({
        color: '#e2e8f0',
        roughness: 0.08,
        metalness: 0.98,
      }),
      rubber: new THREE.MeshStandardMaterial({
        color: '#111317',
        roughness: 0.94,
        metalness: 0.04,
      }),
      sideGlass: new THREE.MeshPhysicalMaterial({
        color: '#6b8fa3',
        roughness: 0.06,
        metalness: 0.15,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
      }),
      mirrorGlass: new THREE.MeshStandardMaterial({
        color: '#dbe7f0',
        roughness: 0.04,
        metalness: 0.98,
      }),
    };
  }, []);

  useEffect(() => {
    mats.bodyPaint.color.set(paintHex);
    mats.bodyPaint.roughness = paintRoughness;
    mats.bodyPaint.metalness = paintMetalness;
    mats.accentStripe.color.set(decalHex);
  }, [mats, paintHex, paintRoughness, paintMetalness, decalHex]);

  useEffect(() => {
    return () => {
      bonnetGeo.dispose();
      fenderFlareGeo.dispose();
      exhaustTubeGeo.dispose();
      roofCapGeo.dispose();
      Object.values(mats).forEach((m) => m.dispose());
    };
  }, [bonnetGeo, fenderFlareGeo, exhaustTubeGeo, roofCapGeo, mats]);

  return (
    <group name="Jeep-Exterior-Modules">
      {/* === 1. UNDERBODY LADDER FRAME, AXLES, SKID PLATES & EXHAUST SYSTEM === */}
      <group name="Underbody-And-Exhaust">
        {/* Twin steel C-channel ladder frame rails */}
        {[-0.46, 0.46].map((rx, i) => (
          <mesh key={`rail-${i}`} position={[rx, -0.02, 0.02]} material={mats.powderSteel} castShadow>
            <boxGeometry args={[0.1, 0.15, 3.68]} />
          </mesh>
        ))}
        {/* Frame crossmembers */}
        {[-1.55, -0.65, 0.35, 1.48].map((cz, i) => (
          <mesh key={`xmem-${i}`} position={[0, -0.03, cz]} material={mats.powderSteel}>
            <boxGeometry args={[1.02, 0.09, 0.1]} />
          </mesh>
        ))}
        {/* Front & center aluminum skid plates */}
        <mesh position={[0, -0.1, -1.62]} rotation={[0.4, 0, 0]} material={mats.brushedMetal}>
          <boxGeometry args={[0.92, 0.05, 0.58]} />
        </mesh>
        <mesh position={[0, -0.13, -0.15]} material={mats.powderSteel}>
          <boxGeometry args={[0.72, 0.04, 0.85]} />
        </mesh>
        {/* Front & Rear Solid Axle Housings + Differential Pumpkins */}
        {[-1.25, 1.25].map((az, i) => (
          <group key={`axle-${i}`} position={[0, -0.22, az]}>
            <mesh rotation={[0, 0, Math.PI / 2]} material={mats.powderSteel}>
              <cylinderGeometry args={[0.042, 0.042, 1.28, 10]} />
            </mesh>
            <mesh position={[i === 0 ? 0.14 : -0.08, 0, 0]} material={mats.powderSteel}>
              <sphereGeometry args={[0.125, 12, 10]} />
            </mesh>
          </group>
        ))}
        {/* Central Driveshafts */}
        <mesh position={[0.06, -0.12, -0.68]} rotation={[Math.PI / 2 - 0.14, 0, -0.1]} material={mats.brushedMetal}>
          <cylinderGeometry args={[0.026, 0.026, 1.15, 8]} />
        </mesh>
        <mesh position={[-0.04, -0.12, 0.62]} rotation={[Math.PI / 2 + 0.14, 0, 0.06]} material={mats.brushedMetal}>
          <cylinderGeometry args={[0.026, 0.026, 1.22, 8]} />
        </mesh>
        {/* Exhaust System: Routing pipe + cylindrical muffler + chrome tailpipe tip */}
        <mesh geometry={exhaustTubeGeo} material={mats.brushedMetal} />
        <mesh position={[-0.38, -0.05, 0.82]} rotation={[Math.PI / 2, 0, 0]} material={mats.powderSteel}>
          <cylinderGeometry args={[0.085, 0.085, 0.52, 12]} />
        </mesh>
        <mesh position={[-0.5, 0.04, 1.96]} rotation={[Math.PI / 2, 0, 0]} material={mats.chrome}>
          <cylinderGeometry args={[0.042, 0.042, 0.16, 12]} />
        </mesh>
        {/* Heavy-duty Tubular Rock Sliders / Side Steps */}
        {[-0.86, 0.86].map((sx, idx) => (
          <group key={`slider-${idx}`} position={[sx, 0.05, 0.04]}>
            <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.powderSteel} castShadow>
              <cylinderGeometry args={[0.036, 0.036, 1.66, 10]} />
            </mesh>
            <mesh position={[idx === 0 ? 0.08 : -0.08, 0, 0]} material={mats.mattePlastic}>
              <boxGeometry args={[0.1, 0.03, 1.56]} />
            </mesh>
          </group>
        ))}
      </group>

      {/* === 2. HOLLOW BODY TUB & SCULPTED PANELS (OPEN INTERIOR CABIN!) === */}
      <group name="Body-Panels">
        {/* Engine Bay Block (ahead of firewall z < -0.50 — never enters cabin!) */}
        <mesh position={[0, 0.36, -1.16]} material={mats.bodyPaint} castShadow receiveShadow>
          <boxGeometry args={[1.48, 0.54, 1.32]} />
        </mesh>

        {/* Left & Right Lower Body Sides & Sculpted Doors (hollow cabin between x = ±0.76) */}
        {[-1, 1].map((side) => (
          <group key={`bodyside-${side}`}>
            {/* Lower Rocker Sill */}
            <mesh position={[side * 0.78, 0.17, 0.54]} material={mats.bodyPaint} castShadow receiveShadow>
              <boxGeometry args={[0.1, 0.18, 2.22]} />
            </mesh>
            {/* Front Door Lower Outer Skin */}
            <mesh position={[side * 0.79, 0.46, 0.04]} material={mats.bodyPaint} castShadow receiveShadow>
              <boxGeometry args={[0.085, 0.44, 0.96]} />
            </mesh>
            {/* Door Seam Groove Lines */}
            <mesh position={[side * 0.836, 0.46, -0.44]} material={mats.rubber}>
              <boxGeometry args={[0.008, 0.44, 0.012]} />
            </mesh>
            <mesh position={[side * 0.836, 0.46, 0.52]} material={mats.rubber}>
              <boxGeometry args={[0.008, 0.44, 0.012]} />
            </mesh>
            {/* External Off-Road Steel Door Hinges (2 per door) */}
            {[0.58, 0.34].map((hy, hi) => (
              <mesh key={`hinge-${hi}`} position={[side * 0.84, hy, -0.4]} material={mats.powderSteel}>
                <boxGeometry args={[0.025, 0.048, 0.085]} />
              </mesh>
            ))}
            {/* Recessed Door Handle & Key Cylinder */}
            <group position={[side * 0.84, 0.58, 0.34]}>
              <mesh material={mats.mattePlastic}>
                <boxGeometry args={[0.026, 0.055, 0.15]} />
              </mesh>
              <mesh position={[side * 0.014, 0, -0.01]} material={mats.powderSteel}>
                <boxGeometry args={[0.02, 0.028, 0.11]} />
              </mesh>
            </group>
            {/* Rear Quarter Body Panel */}
            <mesh position={[side * 0.78, 0.46, 1.15]} material={mats.bodyPaint} castShadow receiveShadow>
              <boxGeometry args={[0.1, 0.46, 1.28]} />
            </mesh>
            {/* Orange Mudlands Beltline Accent Stripe */}
            <mesh position={[side * 0.836, 0.31, 0.16]} material={mats.accentStripe}>
              <boxGeometry args={[0.012, 0.055, 2.86]} />
            </mesh>
            {/* Fuel Filler Cap on Left Rear Quarter */}
            {side === -1 && (
              <mesh position={[-0.838, 0.52, 1.24]} rotation={[0, 0, Math.PI / 2]} material={mats.mattePlastic}>
                <cylinderGeometry args={[0.065, 0.065, 0.02, 14]} />
              </mesh>
            )}
          </group>
        ))}

        {/* Rear Tailgate Lower Panel + External Tailgate Hinges */}
        <mesh position={[0, 0.41, 1.78]} material={mats.bodyPaint} castShadow receiveShadow>
          <boxGeometry args={[1.56, 0.56, 0.08]} />
        </mesh>
        {[0.56, 0.28].map((hy, hi) => (
          <mesh key={`tg-hinge-${hi}`} position={[0.62, hy, 1.83]} material={mats.powderSteel}>
            <boxGeometry args={[0.14, 0.05, 0.03]} />
          </mesh>
        ))}

        {/* Sculpted Beveled Bonnet + Center Power Bulge + Heat Louvers + Hood Clasps */}
        <mesh geometry={bonnetGeo} material={mats.bodyPaint} castShadow receiveShadow />
        <mesh position={[0, 0.735, -1.08]} material={mats.bodyPaint} castShadow>
          <boxGeometry args={[0.84, 0.055, 1.06]} />
        </mesh>
        {/* Twin Hood Heat Extractor Vents */}
        {[-0.24, 0.24].map((vx, i) => (
          <mesh key={`vent-${i}`} position={[vx, 0.768, -0.92]} material={mats.mattePlastic}>
            <boxGeometry args={[0.24, 0.016, 0.32]} />
          </mesh>
        ))}
        {/* Windshield Cowl Vent Panel */}
        <mesh position={[0, 0.68, -0.49]} material={mats.mattePlastic}>
          <boxGeometry args={[1.44, 0.04, 0.16]} />
        </mesh>
        {/* Exterior Rubber Hood Latches */}
        {[-0.74, 0.74].map((lx, i) => (
          <mesh key={`latch-${i}`} position={[lx, 0.59, -1.48]} material={mats.rubber}>
            <boxGeometry args={[0.04, 0.11, 0.05]} />
          </mesh>
        ))}

        {/* Arched Sculpted Fender Flares + Flexible Rubber Mudguards behind all 4 wheels */}
        {[
          [-0.78, 0.36, -1.25, -1, true],
          [0.78, 0.36, -1.25, 1, true],
          [-0.78, 0.36, 1.25, -1, false],
          [0.78, 0.36, 1.25, 1, false],
        ].map(([fx, fy, fz, side, isFront], idx) => (
          <group key={`fender-${idx}`}>
            <mesh
              geometry={fenderFlareGeo}
              position={[
                (fx as number) + ((side as number) < 0 ? -0.16 : -0.04),
                fy as number,
                fz as number,
              ]}
              material={mats.mattePlastic}
              castShadow
            />
            {/* Heavy-duty Rubber Mudguard / Mudflap hanging behind wheel */}
            <mesh
              position={[
                (side as number) * 0.81,
                0.08,
                (fz as number) + (isFront ? 0.48 : 0.48),
              ]}
              rotation={[0.08, 0, 0]}
              material={mats.rubber}
            >
              <boxGeometry args={[0.28, 0.32, 0.02]} />
            </mesh>
          </group>
        ))}

        {/* Raised Safari Snorkel Intake (Right A-Pillar) */}
        <mesh position={[0.83, 0.86, -0.46]} material={mats.mattePlastic} castShadow>
          <cylinderGeometry args={[0.044, 0.048, 0.92, 10]} />
        </mesh>
        <mesh position={[0.83, 1.33, -0.5]} material={mats.mattePlastic} castShadow>
          <boxGeometry args={[0.13, 0.13, 0.2]} />
        </mesh>
        <mesh position={[0.83, 1.33, -0.605]} material={mats.rubber}>
          <boxGeometry args={[0.1, 0.1, 0.015]} />
        </mesh>

        {/* B & C Roll-Cage Pillars + Hardtop Roof Cap + Expedition Roof Rack */}
        {[
          [-0.74, 0.98, 0.54],
          [0.74, 0.98, 0.54],
          [-0.74, 0.98, 1.62],
          [0.74, 0.98, 1.62],
        ].map(([px, py, pz], idx) => (
          <mesh key={`pillar-${idx}`} position={[px, py, pz]} material={mats.powderSteel} castShadow>
            <boxGeometry args={[0.08, 0.68, 0.1]} />
          </mesh>
        ))}
        {/* Hardtop Upper Window Surround Rails */}
        {[-0.74, 0.74].map((rx, i) => (
          <mesh key={`roofrail-${i}`} position={[rx, 1.29, 0.62]} material={mats.powderSteel} castShadow>
            <boxGeometry args={[0.08, 0.07, 2.08]} />
          </mesh>
        ))}
        {/* Sculpted Hardtop Roof Cap */}
        <mesh geometry={roofCapGeo} position={[0, 1.34, 0.59]} material={mats.mattePlastic} castShadow receiveShadow />
        {/* Roof Rack Rails, Jerry Can & Recovery Boards */}
        <mesh position={[0, 1.4, 0.72]} material={mats.powderSteel} castShadow>
          <boxGeometry args={[1.38, 0.045, 1.42]} />
        </mesh>
        <mesh position={[-0.36, 1.5, 0.96]} castShadow>
          <boxGeometry args={[0.35, 0.18, 0.45]} />
          <meshStandardMaterial color="#b91c1c" roughness={0.44} metalness={0.28} />
        </mesh>
        <mesh position={[0.34, 1.46, 0.78]} material={mats.accentStripe} castShadow>
          <boxGeometry args={[0.33, 0.055, 1.06]} />
        </mesh>
        {showRoofCargo && (
          <group name="Cosmetic-Overland-Cargo">
            <mesh position={[0.02, 1.54, 0.42]} material={mats.mattePlastic} castShadow>
              <boxGeometry args={[0.88, 0.22, 0.56]} />
            </mesh>
            <mesh position={[0.02, 1.655, 0.42]} material={mats.accentStripe}>
              <boxGeometry args={[0.82, 0.025, 0.1]} />
            </mesh>
          </group>
        )}
      </group>

      {/* === 3. WINDSHIELD WITH RAIN, MUD, FOG & WORKING WIPERS + SIDE/REAR GLASS === */}
      <WindshieldSystem ref={windshieldRef} />

      <group name="Side-And-Rear-Windows">
        {[-0.75, 0.75].map((wx, idx) => (
          <group key={`side-win-${idx}`}>
            {/* Animated Front Door Side Glass (slides down cleanly into door panel!) */}
            <group
              ref={idx === 0 ? leftDoorGlassRef : rightDoorGlassRef}
              position={[wx, 0.98, 0.05]}
            >
              <mesh material={mats.sideGlass} renderOrder={3}>
                <boxGeometry args={[0.018, 0.48, 0.82]} />
              </mesh>
              {/* Subtle top glass bevel edge so driver clearly sees the window descending/rising */}
              <mesh position={[0, 0.242, 0]} material={mats.chrome}>
                <boxGeometry args={[0.022, 0.01, 0.82]} />
              </mesh>
            </group>
            {/* Rear hardtop quarter glass */}
            <mesh position={[wx, 0.98, 1.08]} material={mats.sideGlass} renderOrder={3}>
              <boxGeometry args={[0.018, 0.48, 0.94]} />
            </mesh>
          </group>
        ))}
        {/* Rear hardtop tailgate glass */}
        <mesh position={[0, 0.98, 1.66]} material={mats.sideGlass} renderOrder={3}>
          <boxGeometry args={[1.36, 0.48, 0.02]} />
        </mesh>
      </group>

      {/* === 4. ARTICULATED WING MIRRORS (VISIBLE FROM DRIVER SEAT!) === */}
      <group name="Wing-Mirrors">
        {[-1, 1].map((side) => (
          <group
            key={`mirror-${side}`}
            position={[side * 0.81, 0.89, -0.32]}
            rotation={[0, side * -0.22, 0]}
          >
            {/* Door mount bracket */}
            <mesh position={[0, -0.02, 0]} material={mats.powderSteel}>
              <boxGeometry args={[0.04, 0.11, 0.06]} />
            </mesh>
            {/* Twin heavy-duty commercial mirror mounting arms */}
            <mesh position={[side * 0.09, 0.05, 0]} rotation={[0, 0, Math.PI / 2]} material={mats.powderSteel} castShadow>
              <cylinderGeometry args={[0.014, 0.014, 0.18, 8]} />
            </mesh>
            <mesh position={[side * 0.09, -0.04, 0]} rotation={[0, 0, Math.PI / 2]} material={mats.powderSteel} castShadow>
              <cylinderGeometry args={[0.014, 0.014, 0.18, 8]} />
            </mesh>
            {/* Tall Commercial Off-Road Wing Mirror Housing */}
            <mesh position={[side * 0.185, 0.02, 0.02]} material={mats.mattePlastic} castShadow>
              <boxGeometry args={[0.15, 0.25, 0.065]} />
            </mesh>
            {/* Reflective glass facing driver (+Z) */}
            <mesh position={[side * 0.185, 0.02, 0.055]} material={mats.mirrorGlass}>
              <planeGeometry args={[0.125, 0.22]} />
            </mesh>
          </group>
        ))}
      </group>

      {/* === 5. FRONT 7-SLOT GRILLE, PROJECTOR HEADLIGHTS & VOLUMETRIC RAIN BEAMS === */}
      <group name="Front-Grille-And-Headlights">
        {/* Painted front nose fascia */}
        <mesh position={[0, 0.42, -1.78]} material={mats.bodyPaint} castShadow>
          <boxGeometry args={[1.48, 0.56, 0.09]} />
        </mesh>
        {/* Recessed matte-black grille surround & radiator mesh behind */}
        <mesh position={[0, 0.43, -1.825]} material={mats.rubber}>
          <boxGeometry args={[0.92, 0.42, 0.02]} />
        </mesh>
        {/* 7 vertical iconic off-road grille slots */}
        {[-0.36, -0.24, -0.12, 0, 0.12, 0.24, 0.36].map((gx, idx) => (
          <mesh key={`slot-${idx}`} position={[gx, 0.43, -1.835]} material={mats.mattePlastic}>
            <boxGeometry args={[0.058, 0.36, 0.032]} />
          </mesh>
        ))}
        {/* Brushed badge above grille */}
        <mesh position={[0, 0.65, -1.835]} material={mats.chrome}>
          <boxGeometry args={[0.24, 0.035, 0.015]} />
        </mesh>

        {/* Detailed Multi-Element Round Projector Headlights + Blinking Turn Indicators */}
        {[-0.56, 0.56].map((hx, idx) => {
          const isLeft = idx === 0;
          return (
            <group key={`hl-${idx}`} position={[hx, 0.44, -1.83]}>
              {/* Chrome outer bezel */}
              <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.chrome}>
                <cylinderGeometry args={[0.135, 0.135, 0.04, 20]} />
              </mesh>
              {/* Inner dark projector reflector bowl */}
              <mesh position={[0, 0, -0.012]} rotation={[Math.PI / 2, 0, 0]} material={mats.powderSteel}>
                <cylinderGeometry args={[0.118, 0.118, 0.03, 20]} />
              </mesh>
              {/* Luminous LED projector core (left & right fail independently) */}
              <mesh
                position={[0, 0, -0.024]}
                rotation={[Math.PI / 2, 0, 0]}
                material={isLeft ? leftHeadlightMat : rightHeadlightMat}
              >
                <cylinderGeometry args={[0.095, 0.095, 0.02, 20]} />
              </mesh>
              {/* Amber turn indicator lamp (blinks with Z/X/B!) */}
              <mesh
                position={[isLeft ? -0.14 : 0.14, -0.11, 0.01]}
                material={isLeft ? leftIndicatorMat : rightIndicatorMat}
              >
                <boxGeometry args={[0.08, 0.045, 0.035]} />
              </mesh>
              {/* Soft volumetric headlight beam cone visible in rain/fog/night */}
              <mesh
                position={[0, -0.32, -3.4]}
                rotation={[Math.PI / 2 - 0.1, 0, 0]}
                material={isLeft ? leftBeamMat : rightBeamMat}
                renderOrder={5}
              >
                <coneGeometry args={[1.35, 6.8, 16, 1, true]} />
              </mesh>
            </group>
          );
        })}

        {/* Working Headlight SpotLights */}
        <spotLight
          ref={leftHeadlightRef}
          position={[-0.56, 0.46, -1.92]}
          angle={0.6}
          penumbra={0.58}
          distance={68}
          decay={1.5}
          color="#fff1d6"
          intensity={0}
        />
        <object3D ref={leftTargetRef} position={[-1.4, -1.1, -26]} />

        <spotLight
          ref={rightHeadlightRef}
          position={[0.56, 0.46, -1.92]}
          angle={0.6}
          penumbra={0.58}
          distance={68}
          decay={1.5}
          color="#fff1d6"
          intensity={0}
        />
        <object3D ref={rightTargetRef} position={[1.4, -1.1, -26]} />

        {/* Roof LED Lightbar */}
        <mesh position={[0, 1.38, -0.34]} material={mats.powderSteel} castShadow>
          <boxGeometry args={[1.18, 0.075, 0.095]} />
        </mesh>
        <mesh position={[0, 1.38, -0.39]} material={roofBarMat}>
          <boxGeometry args={[1.08, 0.046, 0.02]} />
        </mesh>
      </group>

      {/* === 6. FRONT STEEL BULLBAR BUMPER, WINCH, FOG LAMPS & SHACKLES === */}
      <group ref={frontBumperRef} name="Front-Bumper">
        <mesh position={[0, 0.16, -1.96]} material={mats.powderSteel} castShadow>
          <boxGeometry args={[1.76, 0.21, 0.22]} />
        </mesh>
        {/* Angled steel brush guard hoop */}
        <mesh position={[0, 0.47, -1.98]} rotation={[0, 0, Math.PI / 2]} material={mats.powderSteel} castShadow>
          <cylinderGeometry args={[0.032, 0.032, 1.04, 12]} />
        </mesh>
        {[-0.48, 0.48].map((bx, idx) => (
          <mesh key={`bar-${idx}`} position={[bx, 0.32, -1.98]} material={mats.powderSteel} castShadow>
            <cylinderGeometry args={[0.032, 0.032, 0.32, 10]} />
          </mesh>
        ))}
        {/* Winch drum, cable & roller fairlead */}
        <mesh position={[0, 0.27, -1.94]} rotation={[0, 0, Math.PI / 2]} material={mats.brushedMetal}>
          <cylinderGeometry args={[0.082, 0.082, 0.32, 14]} />
        </mesh>
        <mesh position={[0, 0.19, -2.075]} material={mats.chrome}>
          <boxGeometry args={[0.24, 0.06, 0.03]} />
        </mesh>
        {/* Recessed bumper fog lamps */}
        {[-0.64, 0.64].map((fx, i) => (
          <mesh
            key={`fog-${i}`}
            position={[fx, 0.18, -2.072]}
            rotation={[Math.PI / 2, 0, 0]}
            material={i === 0 ? leftHeadlightMat : rightHeadlightMat}
          >
            <cylinderGeometry args={[0.052, 0.052, 0.02, 12]} />
          </mesh>
        ))}
        {/* Orange recovery D-ring shackles */}
        {[-0.42, 0.42].map((sx, idx) => (
          <mesh key={`shackle-${idx}`} position={[sx, 0.11, -2.09]} material={mats.accentStripe}>
            <torusGeometry args={[0.055, 0.02, 8, 16]} />
          </mesh>
        ))}
        {/* Optional Cosmetic Aux Bullbar Spotlights */}
        {showBullbarTrim &&
          [-0.24, 0.24].map((ax, idx) => (
            <group key={`aux-spot-${idx}`} position={[ax, 0.54, -1.98]}>
              <mesh rotation={[Math.PI / 2, 0, 0]} material={mats.powderSteel}>
                <cylinderGeometry args={[0.085, 0.072, 0.08, 14]} />
              </mesh>
              <mesh position={[0, 0, -0.044]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.068, 0.068, 0.015, 14]} />
                <meshStandardMaterial
                  color="#fde047"
                  emissive="#facc15"
                  emissiveIntensity={0.45}
                  roughness={0.2}
                />
              </mesh>
            </group>
          ))}
      </group>

      {/* === 6B. PHYSICAL BODY DAMAGE SCRATCHES & SCUFF OVERLAY (visible when body health drops) === */}
      <group ref={bodyDamageOverlayRef} name="Body-Damage-Scratches" visible={false}>
        {/* Bonnet scraped metal patches */}
        <mesh position={[-0.24, 0.77, -1.32]} rotation={[0, 0.25, 0]} material={mats.brushedMetal}>
          <boxGeometry args={[0.38, 0.008, 0.09]} />
        </mesh>
        <mesh position={[0.32, 0.75, -1.16]} rotation={[0, -0.32, 0]} material={mats.powderSteel}>
          <boxGeometry args={[0.28, 0.008, 0.06]} />
        </mesh>
        {/* Left & right door rock-scrape scars */}
        <mesh position={[-0.84, 0.43, -0.08]} rotation={[0.08, 0, 0]} material={mats.brushedMetal}>
          <boxGeometry args={[0.01, 0.05, 0.68]} />
        </mesh>
        <mesh position={[0.84, 0.39, 0.18]} rotation={[-0.1, 0, 0]} material={mats.brushedMetal}>
          <boxGeometry args={[0.01, 0.055, 0.74]} />
        </mesh>
        {/* Rear quarter & front fascia dent/scuff plates */}
        <mesh position={[0.42, 0.45, -1.832]} rotation={[0, 0, 0.18]} material={mats.powderSteel}>
          <boxGeometry args={[0.26, 0.08, 0.014]} />
        </mesh>
        <mesh position={[-0.84, 0.48, 1.04]} rotation={[0.12, 0, 0]} material={mats.powderSteel}>
          <boxGeometry args={[0.012, 0.07, 0.44]} />
        </mesh>
      </group>

      {/* === 7. REAR BUMPER, MULTI-CHAMBER TAILLIGHTS & FULL SPARE WHEEL === */}
      <group name="Rear-Bumper-And-Taillights">
        <mesh position={[0, 0.16, 1.92]} material={mats.powderSteel} castShadow>
          <boxGeometry args={[1.76, 0.2, 0.18]} />
        </mesh>
        <mesh position={[0, 0.09, 2.02]} material={mats.mattePlastic}>
          <boxGeometry args={[0.14, 0.11, 0.14]} />
        </mesh>
        {/* Kerala License Plate (KL-07 MUD 404) */}
        <mesh position={[-0.48, 0.2, 2.015]}>
          <boxGeometry args={[0.32, 0.085, 0.012]} />
          <meshStandardMaterial color="#f8fafc" roughness={0.35} />
        </mesh>

        {/* Tailgate-Mounted Full-Size Off-Road Spare Tyre */}
        <group position={[0.06, 0.58, 2.02]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.39, 0.39, 0.27, 24]} />
            <meshStandardMaterial
              map={tireMap}
              bumpMap={tireBumpMap}
              bumpScale={0.055}
              roughness={0.92}
            />
          </mesh>
          <mesh material={mats.powderSteel}>
            <cylinderGeometry args={[0.22, 0.22, 0.28, 16]} />
          </mesh>
          <mesh position={[0, 0.145, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.accentStripe}>
            <torusGeometry args={[0.21, 0.018, 8, 18]} />
          </mesh>
        </group>

        {/* Multi-Chamber LED Tail / Brake / Reverse / Blinking Indicator Clusters */}
        {[-0.69, 0.69].map((tx, idx) => {
          const isLeft = idx === 0;
          return (
            <group key={`tail-${idx}`} position={[tx, 0.44, 1.84]}>
              {/* Black housing */}
              <mesh material={mats.mattePlastic}>
                <boxGeometry args={[0.18, 0.36, 0.05]} />
              </mesh>
              {/* Brake & Tail Lamp */}
              <mesh position={[0, 0.03, 0.02]} material={brakeLightMat}>
                <boxGeometry args={[0.14, 0.16, 0.025]} />
              </mesh>
              {/* Reverse Lamp */}
              <mesh position={[0, -0.1, 0.02]} material={reverseLightMat}>
                <boxGeometry args={[0.14, 0.065, 0.025]} />
              </mesh>
              {/* Blinking Amber Turn Indicator */}
              <mesh
                position={[0, 0.14, 0.02]}
                material={isLeft ? leftIndicatorMat : rightIndicatorMat}
              >
                <boxGeometry args={[0.14, 0.05, 0.025]} />
              </mesh>
            </group>
          );
        })}
      </group>
    </group>
  );
}
