import * as fs from 'node:fs';
import * as path from 'node:path';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { VEHICLE_CATALOG, type VehicleConfig } from '../src/physics/vehicleConfig';
import {
  addBentTube,
  addMesh,
  buildArchedFenderFlare,
  buildBikeSpokedWheel,
  buildDamageScratchesNode,
  buildDetailedSpareWheel,
  buildLadderChassisAndDrivetrain,
  buildMultiChamberTaillight,
  buildMultiElementHeadlight,
  buildSteelWinchBullbar,
  buildWingMirror,
  createBeveledPanel,
  createExportMaterialPalette,
  createExtrudedSideProfile,
  createLoftedShell,
  type MaterialPalette,
} from './automotiveGeometry';

// Lightweight FileReader shim for Three.js GLTFExporter binary mode under Node.js
if (typeof globalThis.FileReader === 'undefined') {
  class NodeFileReader {
    public result: ArrayBuffer | string | null = null;
    public onloadend: (() => void) | null = null;
    public onload: (() => void) | null = null;
    public onerror: ((err: unknown) => void) | null = null;

    readAsArrayBuffer(blob: Blob): void {
      blob
        .arrayBuffer()
        .then((buf) => {
          this.result = buf;
          this.onload?.();
          this.onloadend?.();
        })
        .catch((err) => {
          this.onerror?.(err);
        });
    }

    readAsDataURL(blob: Blob): void {
      blob
        .arrayBuffer()
        .then((buf) => {
          const b64 = Buffer.from(buf).toString('base64');
          this.result = `data:${blob.type || 'application/octet-stream'};base64,${b64}`;
          this.onload?.();
          this.onloadend?.();
        })
        .catch((err) => {
          this.onerror?.(err);
        });
    }
  }
  (globalThis as unknown as { FileReader: unknown }).FileReader = NodeFileReader;
}

// ============================================================================
// 1. CLASSIC 4x4 JEEPS (Hero: Malabar 4x4 Jeep + 4 Variants)
// ============================================================================
function buildClassicJeep(cfg: VehicleConfig, p: MaterialPalette): THREE.Group {
  const root = new THREE.Group();
  root.name = `VehicleGLB_${cfg.id}`;

  const halfL = cfg.lengthM * 0.5;
  const halfW = cfg.widthM * 0.5;
  const frontZ = cfg.wheels[0].anchor[2];
  const rearZ = cfg.wheels[2].anchor[2];
  const trackHalfW = Math.abs(cfg.wheels[0].anchor[0]);

  const isWillys = cfg.bodyVariant === 'jeep_willys';
  const isLifted = cfg.bodyVariant === 'jeep_lifted';
  const isCrawler = cfg.bodyVariant === 'jeep_crawler';
  const isExpedition = cfg.bodyVariant === 'jeep_expedition';

  const bodyHalfW = Math.max(0.76, halfW * 0.89);
  const sillY = 0.16;
  const beltY = 0.78;
  const roofY = isCrawler ? 1.44 : isExpedition ? 1.5 : 1.46;
  const cowlZ = -0.58;
  const noseZ = -halfL + 0.18;
  const tailZ = halfL - 0.12;

  // 1. Underbody Ladder Chassis, Solid Axles, Diffs, Skid Plate & Exhaust
  root.add(buildLadderChassisAndDrivetrain(p, cfg.lengthM, frontZ, rearZ, trackHalfW, -0.1, false));

  // 2. Sculpted Lofted Bonnet / Hood with Power Bulge, Cowl Louvers & Side Latches
  const bonnetGroup = new THREE.Group();
  bonnetGroup.name = 'Bonnet_Hood';
  const hoodGeo = createLoftedShell(
    [
      { z: noseZ + 0.04, yBottom: 0.42, yTop: 0.78, halfWidthBottom: bodyHalfW * 0.78, halfWidthTop: bodyHalfW * 0.68, crownHeight: 0.045, tumblehome: 0.03 },
      { z: noseZ + 0.35, yBottom: 0.4, yTop: 0.83, halfWidthBottom: bodyHalfW * 0.86, halfWidthTop: bodyHalfW * 0.76, crownHeight: 0.055, tumblehome: 0.035 },
      { z: cowlZ - 0.12, yBottom: 0.36, yTop: 0.86, halfWidthBottom: bodyHalfW * 0.96, halfWidthTop: bodyHalfW * 0.88, crownHeight: 0.06, tumblehome: 0.04 },
      { z: cowlZ + 0.04, yBottom: 0.34, yTop: 0.86, halfWidthBottom: bodyHalfW * 0.99, halfWidthTop: bodyHalfW * 0.93, crownHeight: 0.055, tumblehome: 0.03 },
    ],
    18,
    true
  );
  addMesh(bonnetGroup, hoodGeo, p.mat_body_paint);

  // Raised center power-dome crease + recessed heat extractor vents
  addMesh(
    bonnetGroup,
    createBeveledPanel(bodyHalfW * 0.72, 0.055, Math.abs(cowlZ - noseZ) * 0.74, 0.06, 0.018, 2),
    p.mat_body_paint,
    [0, 0.89, (noseZ + cowlZ) * 0.52]
  );
  for (const sx of [-1, 1]) {
    addMesh(
      bonnetGroup,
      createBeveledPanel(0.18, 0.025, 0.28, 0.02, 0.008, 1),
      p.mat_grille_mesh,
      [sx * 0.34, 0.885, cowlZ - 0.36],
      [0.03, 0, sx * -0.08]
    );
    // Stainless steel hood hold-down latches
    addMesh(
      bonnetGroup,
      createBeveledPanel(0.035, 0.095, 0.04, 0.01, 0.006, 1),
      p.mat_powder_steel,
      [sx * (bodyHalfW * 0.84), 0.74, noseZ + 0.32]
    );
  }
  // Cowl wiper plenum grille
  addMesh(
    bonnetGroup,
    createBeveledPanel(bodyHalfW * 1.48, 0.03, 0.14, 0.02, 0.008, 1),
    p.mat_matte_plastic,
    [0, 0.895, cowlZ + 0.01]
  );
  root.add(bonnetGroup);

  // 3. Iconic Slotted 4x4 Front Grille Fascia + Multi-Element Round Headlights + Corner Signals
  const grilleGroup = new THREE.Group();
  grilleGroup.name = 'Grille_Assembly';
  const grilleW = bodyHalfW * 1.62;
  addMesh(
    grilleGroup,
    createBeveledPanel(grilleW, 0.56, 0.11, 0.06, 0.024, 3),
    p.mat_body_paint,
    [0, 0.56, noseZ]
  );
  // Inner radiator core mesh backing
  addMesh(
    grilleGroup,
    new THREE.BoxGeometry(grilleW * 0.58, 0.42, 0.04),
    p.mat_grille_mesh,
    [0, 0.56, noseZ + 0.015]
  );
  // 7 vertical sculpted grille slots with metallic inner dividers
  const slotCount = 7;
  for (let i = 0; i < slotCount; i++) {
    const t = (i / (slotCount - 1) - 0.5) * 2;
    const sx = t * (grilleW * 0.25);
    addMesh(
      grilleGroup,
      createBeveledPanel(0.052, 0.36, 0.065, 0.016, 0.008, 2),
      p.mat_powder_steel,
      [sx, 0.56, noseZ - 0.03]
    );
  }
  // Subtle MUDLANDS brushed aluminum emblem bar across nose
  addMesh(
    grilleGroup,
    createBeveledPanel(0.28, 0.032, 0.018, 0.008, 0.004, 1),
    p.mat_chrome,
    [0, 0.79, noseZ - 0.055]
  );
  root.add(grilleGroup);

  // Multi-element projector headlights + halo DRLs + outer fender amber markers
  const lightsGroup = new THREE.Group();
  lightsGroup.name = 'Headlights_Assembly';
  const lampX = grilleW * 0.4;
  const hlLeft = buildMultiElementHeadlight(p, 'left', 0.118, 'round');
  hlLeft.position.set(-lampX, 0.62, noseZ - 0.04);
  lightsGroup.add(hlLeft);
  const hlRight = buildMultiElementHeadlight(p, 'right', 0.118, 'round');
  hlRight.position.set(lampX, 0.62, noseZ - 0.04);
  lightsGroup.add(hlRight);

  // Separate amber front turn-signal pods beneath headlights
  for (const [sx, mat] of [
    [-1, p.mat_ind_l],
    [1, p.mat_ind_r],
  ] as Array<[number, THREE.Material]>) {
    addMesh(
      lightsGroup,
      new THREE.CylinderGeometry(0.036, 0.04, 0.032, 12),
      p.mat_powder_steel,
      [sx * lampX, 0.43, noseZ - 0.048],
      [Math.PI * 0.5, 0, 0]
    );
    addMesh(
      lightsGroup,
      new THREE.SphereGeometry(0.03, 10, 8),
      mat,
      [sx * lampX, 0.43, noseZ - 0.06]
    );
  }
  root.add(lightsGroup);

  // 4. Hollow RHD Body Tub: Floorpan, Sculpted Side Sills, Rear Quarter Panels & Articulated Doors
  const bodyShell = new THREE.Group();
  bodyShell.name = 'Body_Shell';
  // Flat structural floorpan below interior cavity (y = 0.04..0.12)
  addMesh(
    bodyShell,
    createBeveledPanel(bodyHalfW * 1.94, 0.09, Math.abs(tailZ - cowlZ) + 0.15, 0.04, 0.015, 2),
    p.mat_powder_steel,
    [0, 0.06, (cowlZ + tailZ) * 0.5]
  );
  // Firewall bulkhead separating engine bay from RHD interior
  addMesh(
    bodyShell,
    createBeveledPanel(bodyHalfW * 1.88, 0.68, 0.08, 0.03, 0.012, 2),
    p.mat_powder_steel,
    [0, 0.44, cowlZ - 0.02]
  );

  // Side rock sliders / tubular steel steps + outer lower tub rocker sills
  for (const sx of [-1, 1]) {
    // Tubular steel rock slider step bar
    addMesh(
      bodyShell,
      new THREE.CylinderGeometry(0.036, 0.036, Math.abs(rearZ - frontZ) * 0.64, 12),
      p.mat_powder_steel,
      [sx * (bodyHalfW + 0.075), 0.1, (frontZ + rearZ) * 0.5],
      [Math.PI * 0.5, 0, 0]
    );
    // Diamond-tread side step plate
    addMesh(
      bodyShell,
      createBeveledPanel(0.11, 0.026, Math.abs(rearZ - frontZ) * 0.56, 0.01, 0.006, 1),
      p.mat_brushed_metal,
      [sx * (bodyHalfW + 0.04), 0.115, (frontZ + rearZ) * 0.5]
    );

    // Sculpted rear quarter panel (outside x = +-bodyHalfW so cabin interior stays hollow!)
    const quarterLen = Math.max(0.82, tailZ - 0.58);
    const quarterCenterZ = 0.58 + quarterLen * 0.5;
    addMesh(
      bodyShell,
      createBeveledPanel(0.11, beltY - sillY, quarterLen, 0.035, 0.022, 3),
      p.mat_body_paint,
      [sx * (bodyHalfW - 0.02), (beltY + sillY) * 0.5, quarterCenterZ]
    );
    // Side body character accent stripe
    addMesh(
      bodyShell,
      createBeveledPanel(0.016, 0.055, quarterLen + 0.95, 0.008, 0.004, 1),
      p.mat_accent,
      [sx * (bodyHalfW + 0.038), 0.56, quarterCenterZ - 0.46]
    );
    // Front fender apron between nose and A-pillar
    addMesh(
      bodyShell,
      createBeveledPanel(0.11, 0.44, Math.abs(cowlZ - noseZ) * 0.88, 0.03, 0.02, 2),
      p.mat_body_paint,
      [sx * (bodyHalfW - 0.02), 0.54, (noseZ + cowlZ) * 0.5]
    );
  }

  // Sculpted Doors with recessed seams, external hinges, door handles & animated side glass
  const doorsGroup = new THREE.Group();
  doorsGroup.name = 'Doors_Assembly';
  const doorLen = 1.06;
  const doorCenterZ = cowlZ + doorLen * 0.5 + 0.04;
  for (const sx of [-1, 1]) {
    const isLeft = sx < 0;
    // Lower sculpted door skin (beveled with slight upper beltline flare)
    addMesh(
      doorsGroup,
      createBeveledPanel(0.095, isCrawler ? 0.34 : beltY - sillY - 0.03, doorLen, 0.035, 0.022, 3),
      p.mat_body_paint,
      [sx * (bodyHalfW - 0.015), isCrawler ? 0.36 : (beltY + sillY) * 0.5, doorCenterZ]
    );
    // External cast-metal door hinges (upper & lower)
    for (const hy of [0.34, 0.66]) {
      addMesh(
        doorsGroup,
        createBeveledPanel(0.038, 0.055, 0.075, 0.008, 0.006, 1),
        p.mat_powder_steel,
        [sx * (bodyHalfW + 0.034), hy, cowlZ + 0.09]
      );
    }
    // Pull-style ergonomic door handle
    addMesh(
      doorsGroup,
      createBeveledPanel(0.038, 0.045, 0.145, 0.012, 0.008, 2),
      p.mat_matte_plastic,
      [sx * (bodyHalfW + 0.042), 0.68, doorCenterZ + 0.34]
    );
    // Upper door window frame + movable Door_Window_Left / Door_Window_Right glass
    if (!isWillys && !isCrawler) {
      addMesh(
        doorsGroup,
        new THREE.BoxGeometry(0.045, roofY - beltY, 0.055),
        p.mat_body_paint,
        [sx * (bodyHalfW - 0.035), (roofY + beltY) * 0.5, doorCenterZ + doorLen * 0.48]
      );
      const winGlass = new THREE.Group();
      winGlass.name = isLeft ? 'Door_Window_Left' : 'Door_Window_Right';
      addMesh(
        winGlass,
        new THREE.BoxGeometry(0.012, roofY - beltY - 0.08, doorLen - 0.16),
        p.mat_glass,
        [sx * (bodyHalfW - 0.025), (roofY + beltY) * 0.5, doorCenterZ + 0.02]
      );
      doorsGroup.add(winGlass);
    }
    // Wing mirror mounted cleanly at front of door
    const mirror = buildWingMirror(p, sx as -1 | 1, 'jeep');
    mirror.position.set(sx * (bodyHalfW + 0.02), beltY + 0.04, cowlZ + 0.12);
    doorsGroup.add(mirror);
  }
  bodyShell.add(doorsGroup);

  // Rear Tailgate + Rear Window + Tailgate Hinges + Spare Tyre Carrier
  addMesh(
    bodyShell,
    createBeveledPanel(bodyHalfW * 1.92, beltY - sillY + 0.04, 0.12, 0.04, 0.02, 2),
    p.mat_body_paint,
    [0, (beltY + sillY) * 0.5, tailZ]
  );
  // Fuel filler cap on left rear quarter
  addMesh(
    bodyShell,
    new THREE.CylinderGeometry(0.062, 0.062, 0.025, 16),
    p.mat_powder_steel,
    [-bodyHalfW - 0.038, 0.62, rearZ + 0.25],
    [0, 0, Math.PI * 0.5]
  );

  // 5. Windshield Frame, A/B/C Pillars, Hardtop Roof OR Open Rollcage
  const greenhouse = new THREE.Group();
  greenhouse.name = 'Roof_And_Pillars';

  // Angled A-pillars + top windshield header + lower cowl frame
  const wsTopZ = cowlZ + 0.24;
  for (const sx of [-1, 1]) {
    addBentTube(
      greenhouse,
      [
        [sx * (bodyHalfW - 0.03), beltY + 0.02, cowlZ + 0.02],
        [sx * (bodyHalfW - 0.06), roofY - 0.02, wsTopZ],
      ],
      0.038,
      p.mat_body_paint,
      6,
      8
    );
  }
  addMesh(
    greenhouse,
    createBeveledPanel(bodyHalfW * 1.88, 0.085, 0.085, 0.02, 0.012, 2),
    p.mat_body_paint,
    [0, roofY, wsTopZ]
  );

  if (isWillys || isCrawler) {
    // Exposed tubular steel rollcage / exo-cage
    const cageMat = isCrawler ? p.mat_accent : p.mat_powder_steel;
    for (const sx of [-1, 1]) {
      addBentTube(
        greenhouse,
        [
          [sx * (bodyHalfW - 0.06), roofY, wsTopZ],
          [sx * (bodyHalfW - 0.08), roofY + 0.03, 0.48],
          [sx * (bodyHalfW - 0.08), roofY - 0.02, tailZ - 0.16],
          [sx * (bodyHalfW - 0.06), beltY, tailZ - 0.08],
        ],
        0.032,
        cageMat,
        16,
        8
      );
      if (isCrawler) {
        // External exo-cage front fender bars protecting hood corners
        addBentTube(
          greenhouse,
          [
            [sx * (bodyHalfW - 0.05), roofY - 0.02, wsTopZ],
            [sx * (bodyHalfW + 0.04), beltY + 0.04, cowlZ],
            [sx * (bodyHalfW + 0.02), beltY - 0.04, noseZ + 0.16],
          ],
          0.026,
          cageMat,
          12,
          8
        );
      }
    }
    // Cross hoops
    addBentTube(
      greenhouse,
      [
        [-(bodyHalfW - 0.08), roofY + 0.03, 0.48],
        [0, roofY + 0.05, 0.48],
        [bodyHalfW - 0.08, roofY + 0.03, 0.48],
      ],
      0.03,
      cageMat,
      10,
      8
    );
    addBentTube(
      greenhouse,
      [
        [-(bodyHalfW - 0.08), roofY - 0.02, tailZ - 0.16],
        [0, roofY, tailZ - 0.16],
        [bodyHalfW - 0.08, roofY - 0.02, tailZ - 0.16],
      ],
      0.03,
      cageMat,
      10,
      8
    );
  } else {
    // Sculpted beveled hardtop roof shell (hollow below y = roofY - 0.04!)
    const roofLen = tailZ - wsTopZ;
    addMesh(
      greenhouse,
      createBeveledPanel(bodyHalfW * 1.84, 0.09, roofLen + 0.08, 0.08, 0.032, 3),
      isExpedition ? p.mat_body_paint : p.mat_matte_plastic,
      [0, roofY + 0.02, (wsTopZ + tailZ) * 0.5]
    );
    // Rain gutter drip rails + C-pillars + tinted rear quarter glass
    for (const sx of [-1, 1]) {
      addMesh(
        greenhouse,
        createBeveledPanel(0.085, roofY - beltY + 0.02, 0.16, 0.02, 0.012, 2),
        isExpedition ? p.mat_body_paint : p.mat_matte_plastic,
        [sx * (bodyHalfW - 0.04), (roofY + beltY) * 0.5, tailZ - 0.08]
      );
      addMesh(
        greenhouse,
        new THREE.BoxGeometry(0.014, roofY - beltY - 0.1, Math.max(0.55, tailZ - 0.65)),
        p.mat_dark_glass,
        [sx * (bodyHalfW - 0.045), (roofY + beltY) * 0.5, (0.62 + tailZ) * 0.5]
      );
    }
    // Rear hardtop lift-glass
    addMesh(
      greenhouse,
      new THREE.BoxGeometry(bodyHalfW * 1.56, roofY - beltY - 0.12, 0.014),
      p.mat_dark_glass,
      [0, (roofY + beltY) * 0.5, tailZ - 0.02]
    );
  }

  // Optional Roof Cargo / Expedition Rack / Rooftop Tent
  const roofCargo = new THREE.Group();
  roofCargo.name = 'Roof_Cargo_Optional';
  if (isExpedition) {
    // Hard-shell clamshell overland rooftop tent + rear access ladder
    addMesh(
      roofCargo,
      createBeveledPanel(bodyHalfW * 1.62, 0.24, 1.85, 0.08, 0.035, 3),
      p.mat_matte_plastic,
      [0, roofY + 0.2, 0.52]
    );
    addMesh(
      roofCargo,
      createBeveledPanel(bodyHalfW * 1.56, 0.04, 1.78, 0.06, 0.01, 2),
      p.mat_accent,
      [0, roofY + 0.18, 0.52]
    );
    // Rear steel ladder on left side of tailgate
    for (const lx of [-0.54, -0.3]) {
      addMesh(
        roofCargo,
        new THREE.CylinderGeometry(0.015, 0.015, 1.15, 8),
        p.mat_powder_steel,
        [lx, 0.94, tailZ + 0.11]
      );
    }
    for (let r = 0; r < 5; r++) {
      addMesh(
        roofCargo,
        new THREE.CylinderGeometry(0.012, 0.012, 0.24, 8),
        p.mat_powder_steel,
        [-0.42, 0.48 + r * 0.22, tailZ + 0.11],
        [0, 0, Math.PI * 0.5]
      );
    }
  } else if (!isWillys && !isCrawler) {
    // Low-profile aluminum expedition roof basket + LED light bar + red jerrycan
    const rackZ = (wsTopZ + tailZ) * 0.52;
    const rackL = Math.max(1.2, (tailZ - wsTopZ) * 0.78);
    for (const sx of [-1, 1]) {
      addMesh(
        roofCargo,
        new THREE.CylinderGeometry(0.016, 0.016, rackL, 8),
        p.mat_powder_steel,
        [sx * (bodyHalfW * 0.78), roofY + 0.14, rackZ],
        [Math.PI * 0.5, 0, 0]
      );
    }
    for (let c = -2; c <= 2; c++) {
      addMesh(
        roofCargo,
        new THREE.BoxGeometry(bodyHalfW * 1.56, 0.02, 0.04),
        p.mat_powder_steel,
        [0, roofY + 0.1, rackZ + c * (rackL * 0.22)]
      );
    }
    // Red fuel jerrycan + dark recovery case
    addMesh(
      roofCargo,
      createBeveledPanel(0.32, 0.16, 0.44, 0.03, 0.015, 2),
      p.mat_jerry_red,
      [-0.32, roofY + 0.19, rackZ + 0.28]
    );
    addMesh(
      roofCargo,
      createBeveledPanel(0.46, 0.15, 0.56, 0.03, 0.015, 2),
      p.mat_powder_steel,
      [0.24, roofY + 0.19, rackZ + 0.18]
    );
  }
  // Curved roof LED light bar above windshield header
  addMesh(
    roofCargo,
    createBeveledPanel(bodyHalfW * 1.32, 0.068, 0.075, 0.02, 0.01, 2),
    p.mat_powder_steel,
    [0, roofY + 0.09, wsTopZ - 0.04]
  );
  addMesh(
    roofCargo,
    new THREE.BoxGeometry(bodyHalfW * 1.22, 0.038, 0.018),
    p.mat_roof_bar,
    [0, roofY + 0.09, wsTopZ - 0.08]
  );
  greenhouse.add(roofCargo);
  root.add(greenhouse);

  // 6. Sculpted Arched Fender Flares (4 corners) + Mudflaps
  const flaresGroup = new THREE.Group();
  flaresGroup.name = 'Fenders_Flares';
  const flareW = isLifted || isCrawler ? 0.23 : 0.175;
  const archR = cfg.wheelRadius + (isLifted || isCrawler ? 0.11 : 0.085);
  for (const w of cfg.wheels) {
    const side = w.anchor[0] < 0 ? -1 : 1;
    const flare = buildArchedFenderFlare(p, side as -1 | 1, archR, flareW, 0.055, true, false);
    flare.position.set(side * (bodyHalfW - 0.02), 0.18, w.anchor[2]);
    flaresGroup.add(flare);
    // Heavy rubber mudguard behind rear wheels
    if (!w.isFront) {
      addMesh(
        flaresGroup,
        new THREE.BoxGeometry(flareW * 1.15, 0.24, 0.018),
        p.mat_rubber,
        [side * (bodyHalfW + flareW * 0.35), 0.04, w.anchor[2] + archR + 0.04]
      );
    }
  }
  root.add(flaresGroup);

  // 7. Side-Mounted Raised Snorkel Intake (Right A-pillar)
  if (!isWillys) {
    addBentTube(
      root,
      [
        [bodyHalfW + 0.02, 0.64, cowlZ - 0.28],
        [bodyHalfW + 0.05, 0.72, cowlZ + 0.01],
        [bodyHalfW + 0.03, roofY + 0.02, wsTopZ],
      ],
      0.04,
      p.mat_matte_plastic,
      14,
      8,
      'Snorkel_Intake'
    );
    addMesh(
      root,
      createBeveledPanel(0.11, 0.13, 0.14, 0.02, 0.01, 2),
      p.mat_matte_plastic,
      [bodyHalfW + 0.03, roofY + 0.08, wsTopZ - 0.02]
    );
  }

  // 8. Steel Front Winch Bullbar + Rear Bumper + Tailgate Spare Tyre + Taillights + Rear Plate
  root.add(
    buildSteelWinchBullbar(
      p,
      cfg.widthM * 0.96,
      0.28,
      noseZ - 0.12,
      isWillys ? 'vintage' : 'offroad'
    )
  );

  // Rear steel bumper + tow hitch + recovery shackles
  const rearBumper = new THREE.Group();
  rearBumper.name = 'Bumpers_Rear';
  addMesh(
    rearBumper,
    createBeveledPanel(cfg.widthM * 0.94, 0.17, 0.16, 0.025, 0.016, 2),
    p.mat_powder_steel,
    [0, 0.24, tailZ + 0.08]
  );
  addMesh(
    rearBumper,
    new THREE.BoxGeometry(0.46, 0.105, 0.016),
    p.mat_plate,
    [-0.42, 0.36, tailZ + 0.08]
  );
  root.add(rearBumper);

  // Multi-chamber taillights
  const tails = new THREE.Group();
  tails.name = 'Taillights_Assembly';
  for (const [sx, side] of [
    [-1, 'left'],
    [1, 'right'],
  ] as Array<[number, 'left' | 'right']>) {
    const tl = buildMultiChamberTaillight(p, side, 0.13, 0.24);
    tl.position.set(sx * (bodyHalfW - 0.04), 0.58, tailZ + 0.05);
    tails.add(tl);
  }
  root.add(tails);

  // Full 3D spare wheel mounted on reinforced tailgate carrier
  const spare = buildDetailedSpareWheel(p, cfg.wheelRadius * 0.92, cfg.wheelWidth * 0.86);
  spare.position.set(isExpedition ? 0.18 : 0.06, 0.68, tailZ + 0.21);
  spare.name = 'Spare_Wheel';
  root.add(spare);

  root.add(bodyShell);
  root.add(buildDamageScratchesNode(p, bodyHalfW, noseZ));

  return root;
}

// ============================================================================
// 2. MODIFIED INDIAN CARS (Ambassador MK-IV, Padmini, Rally, Safari, Kochi GT)
// ============================================================================
function buildModifiedCar(cfg: VehicleConfig, p: MaterialPalette): THREE.Group {
  const root = new THREE.Group();
  root.name = `VehicleGLB_${cfg.id}`;

  const halfL = cfg.lengthM * 0.5;
  const halfW = cfg.widthM * 0.5;
  const frontZ = cfg.wheels[0].anchor[2];
  const rearZ = cfg.wheels[2].anchor[2];
  const trackHalfW = Math.abs(cfg.wheels[0].anchor[0]);

  const isAmb = cfg.bodyVariant === 'car_ambassador';
  const isPadmini = cfg.bodyVariant === 'car_padmini';
  const isRally = cfg.bodyVariant === 'car_rally';
  const isSafari = cfg.bodyVariant === 'car_safari_sedan';
  const isGT = cfg.bodyVariant === 'car_street_gt';

  const bodyHalfW = Math.max(0.75, halfW * 0.93);
  const noseZ = -halfL + 0.1;
  const tailZ = halfL - 0.1;
  const cowlZ = -0.56;
  const beltY = isGT ? 0.68 : isSafari ? 0.78 : 0.72;
  const roofY = isGT ? 1.18 : isAmb ? 1.38 : isSafari ? 1.38 : 1.3;

  // 1. Underbody subframe + exhaust
  root.add(buildLadderChassisAndDrivetrain(p, cfg.lengthM * 0.92, frontZ, rearZ, trackHalfW, -0.06, false));

  // 2. Smooth Curved Lofted Front Bonnet / Nose Cone (Zero blocky hood!)
  const bonnet = new THREE.Group();
  bonnet.name = 'Bonnet_Hood';
  const hoodStations = isAmb
    ? [
        // Iconic rounded domed Ambassador bonnet
        { z: noseZ, yBottom: 0.24, yTop: 0.62, halfWidthBottom: bodyHalfW * 0.76, halfWidthTop: bodyHalfW * 0.66, crownHeight: 0.08, tumblehome: 0.06 },
        { z: noseZ + 0.35, yBottom: 0.22, yTop: 0.75, halfWidthBottom: bodyHalfW * 0.92, halfWidthTop: bodyHalfW * 0.84, crownHeight: 0.11, tumblehome: 0.07 },
        { z: cowlZ - 0.2, yBottom: 0.2, yTop: 0.79, halfWidthBottom: bodyHalfW * 0.98, halfWidthTop: bodyHalfW * 0.92, crownHeight: 0.095, tumblehome: 0.06 },
        { z: cowlZ + 0.06, yBottom: 0.18, yTop: 0.78, halfWidthBottom: bodyHalfW, halfWidthTop: bodyHalfW * 0.94, crownHeight: 0.075, tumblehome: 0.05 },
      ]
    : isGT
      ? [
          // Sleek sweeping aerodynamic GT coupe nose
          { z: noseZ, yBottom: 0.16, yTop: 0.44, halfWidthBottom: bodyHalfW * 0.84, halfWidthTop: bodyHalfW * 0.74, crownHeight: 0.04, tumblehome: 0.05 },
          { z: noseZ + 0.42, yBottom: 0.15, yTop: 0.58, halfWidthBottom: bodyHalfW * 0.96, halfWidthTop: bodyHalfW * 0.88, crownHeight: 0.055, tumblehome: 0.06 },
          { z: cowlZ - 0.15, yBottom: 0.15, yTop: 0.67, halfWidthBottom: bodyHalfW, halfWidthTop: bodyHalfW * 0.93, crownHeight: 0.05, tumblehome: 0.05 },
          { z: cowlZ + 0.06, yBottom: 0.15, yTop: 0.68, halfWidthBottom: bodyHalfW, halfWidthTop: bodyHalfW * 0.94, crownHeight: 0.045, tumblehome: 0.04 },
        ]
      : [
          // Crisp rally / classic saloon hood
          { z: noseZ, yBottom: 0.22, yTop: 0.56, halfWidthBottom: bodyHalfW * 0.86, halfWidthTop: bodyHalfW * 0.78, crownHeight: 0.05, tumblehome: 0.045 },
          { z: noseZ + 0.36, yBottom: 0.2, yTop: 0.69, halfWidthBottom: bodyHalfW * 0.96, halfWidthTop: bodyHalfW * 0.88, crownHeight: 0.065, tumblehome: 0.05 },
          { z: cowlZ - 0.1, yBottom: 0.18, yTop: beltY + 0.03, halfWidthBottom: bodyHalfW, halfWidthTop: bodyHalfW * 0.93, crownHeight: 0.055, tumblehome: 0.04 },
          { z: cowlZ + 0.06, yBottom: 0.18, yTop: beltY + 0.03, halfWidthBottom: bodyHalfW, halfWidthTop: bodyHalfW * 0.94, crownHeight: 0.05, tumblehome: 0.035 },
        ];
  addMesh(bonnet, createLoftedShell(hoodStations, 20, true), p.mat_body_paint);

  // Rally hood turbo intercooler scoop + quad night-stage rally pod!
  if (isRally) {
    addMesh(
      bonnet,
      createBeveledPanel(0.48, 0.1, 0.42, 0.03, 0.018, 2),
      p.mat_carbon,
      [0, beltY + 0.06, cowlZ - 0.55],
      [0.08, 0, 0]
    );
    // Carbon hood pod with 4 high-intensity auxiliary rally lamps
    addMesh(
      bonnet,
      createBeveledPanel(0.86, 0.15, 0.18, 0.04, 0.018, 2),
      p.mat_carbon,
      [0, beltY - 0.04, noseZ + 0.26]
    );
    for (const rx of [-0.3, -0.1, 0.1, 0.3]) {
      addMesh(
        bonnet,
        new THREE.CylinderGeometry(0.068, 0.056, 0.06, 14),
        p.mat_chrome,
        [rx, beltY - 0.03, noseZ + 0.17],
        [Math.PI * 0.5, 0, 0]
      );
      addMesh(
        bonnet,
        new THREE.SphereGeometry(0.052, 10, 8),
        rx < 0 ? p.mat_headlight_l : p.mat_headlight_r,
        [rx, beltY - 0.03, noseZ + 0.145]
      );
    }
  }
  root.add(bonnet);

  // 3. Sculpted Rear Boot / Fastback Tail (Lofted curved trunk behind rear cabin bulkhead z = 0.85..tailZ)
  const bootStartZ = isRally ? 0.98 : 0.86;
  const bootStations = isAmb
    ? [
        { z: bootStartZ, yBottom: 0.2, yTop: beltY + 0.08, halfWidthBottom: bodyHalfW * 0.98, halfWidthTop: bodyHalfW * 0.9, crownHeight: 0.08, tumblehome: 0.06 },
        { z: (bootStartZ + tailZ) * 0.55, yBottom: 0.22, yTop: beltY - 0.02, halfWidthBottom: bodyHalfW * 0.94, halfWidthTop: bodyHalfW * 0.84, crownHeight: 0.09, tumblehome: 0.05 },
        { z: tailZ, yBottom: 0.28, yTop: beltY - 0.18, halfWidthBottom: bodyHalfW * 0.82, halfWidthTop: bodyHalfW * 0.72, crownHeight: 0.05, tumblehome: 0.03 },
      ]
    : isGT
      ? [
          { z: bootStartZ, yBottom: 0.16, yTop: beltY + 0.08, halfWidthBottom: bodyHalfW, halfWidthTop: bodyHalfW * 0.92, crownHeight: 0.06, tumblehome: 0.06 },
          { z: (bootStartZ + tailZ) * 0.55, yBottom: 0.18, yTop: beltY + 0.04, halfWidthBottom: bodyHalfW * 0.98, halfWidthTop: bodyHalfW * 0.88, crownHeight: 0.045, tumblehome: 0.05 },
          { z: tailZ, yBottom: 0.22, yTop: beltY - 0.02, halfWidthBottom: bodyHalfW * 0.9, halfWidthTop: bodyHalfW * 0.82, crownHeight: 0.03, tumblehome: 0.03 },
        ]
      : [
          { z: bootStartZ, yBottom: 0.2, yTop: beltY + 0.04, halfWidthBottom: bodyHalfW, halfWidthTop: bodyHalfW * 0.92, crownHeight: 0.055, tumblehome: 0.045 },
          { z: (bootStartZ + tailZ) * 0.5, yBottom: 0.2, yTop: beltY + 0.02, halfWidthBottom: bodyHalfW * 0.97, halfWidthTop: bodyHalfW * 0.88, crownHeight: 0.045, tumblehome: 0.04 },
          { z: tailZ, yBottom: 0.24, yTop: beltY - 0.05, halfWidthBottom: bodyHalfW * 0.88, halfWidthTop: bodyHalfW * 0.8, crownHeight: 0.03, tumblehome: 0.025 },
        ];
  addMesh(root, createLoftedShell(bootStations, 18, true), p.mat_body_paint, [0, 0, 0], [0, 0, 0], 'Rear_Boot');

  // 4. Hollow Cabin Floorpan, Sculpted Side Doors, Chrome Beltline Trim, Pillars & Curved Roof Cap
  const bodyShell = new THREE.Group();
  bodyShell.name = 'Body_Shell';
  addMesh(
    bodyShell,
    createBeveledPanel(bodyHalfW * 1.94, 0.08, Math.abs(bootStartZ - cowlZ) + 0.3, 0.04, 0.015, 2),
    p.mat_powder_steel,
    [0, 0.08, (cowlZ + bootStartZ) * 0.5]
  );

  // Sculpted doors & side body panels outside interior envelope
  const sideLen = bootStartZ - cowlZ + 0.16;
  const sideCenterZ = (cowlZ + bootStartZ) * 0.5;
  for (const sx of [-1, 1]) {
    const isLeft = sx < 0;
    // Sculpted door panel with curved tumblehome contour
    addMesh(
      bodyShell,
      createBeveledPanel(0.1, beltY - 0.12, sideLen, 0.04, 0.025, 3),
      p.mat_body_paint,
      [sx * (bodyHalfW - 0.015), (beltY + 0.14) * 0.5, sideCenterZ]
    );
    // Side rocker skirt (carbon aero blade for GT/Rally, chrome trim strip for Amb/Padmini)
    addMesh(
      bodyShell,
      createBeveledPanel(0.09, 0.09, cfg.wheelbaseM * 0.72, 0.02, 0.012, 2),
      isGT || isRally ? p.mat_carbon : p.mat_powder_steel,
      [sx * (bodyHalfW + 0.02), 0.14, 0]
    );
    if (isAmb || isPadmini) {
      addMesh(
        bodyShell,
        new THREE.BoxGeometry(0.018, 0.024, cfg.lengthM * 0.78),
        p.mat_chrome,
        [sx * (bodyHalfW + 0.042), beltY - 0.14, 0.05]
      );
    } else {
      // Racing accent belt stripe
      addMesh(
        bodyShell,
        new THREE.BoxGeometry(0.014, 0.045, cfg.lengthM * 0.72),
        p.mat_accent,
        [sx * (bodyHalfW + 0.04), beltY - 0.16, 0.05]
      );
    }
    // Front & rear door pull handles
    for (const hz of [0.05, 0.62]) {
      addMesh(
        bodyShell,
        createBeveledPanel(0.032, 0.035, 0.13, 0.01, 0.006, 2),
        isAmb || isPadmini ? p.mat_chrome : p.mat_matte_plastic,
        [sx * (bodyHalfW + 0.042), beltY - 0.08, hz]
      );
    }

    // Sloped A-pillar, thin B-pillar, and swept C-pillar
    const wsTopZ = cowlZ + (isGT ? 0.56 : 0.42);
    const cTopZ = isGT ? bootStartZ + 0.25 : bootStartZ - 0.1;
    addBentTube(
      bodyShell,
      [
        [sx * (bodyHalfW - 0.04), beltY, cowlZ + 0.04],
        [sx * (bodyHalfW - 0.14), roofY - 0.02, wsTopZ],
      ],
      0.032,
      p.mat_body_paint,
      6,
      8
    );
    addBentTube(
      bodyShell,
      [
        [sx * (bodyHalfW - 0.05), beltY, 0.24],
        [sx * (bodyHalfW - 0.14), roofY - 0.01, 0.28],
      ],
      0.028,
      p.mat_powder_steel,
      6,
      8
    );
    addBentTube(
      bodyShell,
      [
        [sx * (bodyHalfW - 0.04), beltY, bootStartZ + (isGT ? 0.5 : 0.14)],
        [sx * (bodyHalfW - 0.14), roofY - 0.02, cTopZ],
      ],
      0.042,
      p.mat_body_paint,
      6,
      8
    );

    // Movable front door window glass
    const winG = new THREE.Group();
    winG.name = isLeft ? 'Door_Window_Left' : 'Door_Window_Right';
    addMesh(
      winG,
      new THREE.BoxGeometry(0.012, roofY - beltY - 0.06, 0.66),
      p.mat_glass,
      [sx * (bodyHalfW - 0.085), (roofY + beltY) * 0.5, -0.14],
      [0, 0, sx * 0.15]
    );
    bodyShell.add(winG);
    // Rear side window
    addMesh(
      bodyShell,
      new THREE.BoxGeometry(0.012, roofY - beltY - 0.08, 0.58),
      p.mat_dark_glass,
      [sx * (bodyHalfW - 0.085), (roofY + beltY) * 0.5, 0.56],
      [0, 0, sx * 0.15]
    );

    // Aerodynamic wing mirror
    const mir = buildWingMirror(p, sx as -1 | 1, 'car');
    mir.position.set(sx * (bodyHalfW - 0.02), beltY + 0.03, cowlZ + 0.16);
    bodyShell.add(mir);
  }

  // Smooth Curved Domed Roof Shell (Lofted thin roof panel above y = roofY - 0.03)
  const wsTopZ = cowlZ + (isGT ? 0.56 : 0.42);
  const cTopZ = isGT ? bootStartZ + 0.25 : bootStartZ - 0.1;
  const roofGeo = createLoftedShell(
    [
      { z: wsTopZ - 0.04, yBottom: roofY - 0.04, yTop: roofY + 0.02, halfWidthBottom: bodyHalfW - 0.12, halfWidthTop: bodyHalfW - 0.16, crownHeight: 0.04, tumblehome: 0.02 },
      { z: (wsTopZ + cTopZ) * 0.5, yBottom: roofY - 0.02, yTop: roofY + 0.055, halfWidthBottom: bodyHalfW - 0.11, halfWidthTop: bodyHalfW - 0.15, crownHeight: isAmb ? 0.075 : 0.048, tumblehome: 0.025 },
      { z: cTopZ + 0.04, yBottom: roofY - 0.04, yTop: roofY + 0.015, halfWidthBottom: bodyHalfW - 0.12, halfWidthTop: bodyHalfW - 0.16, crownHeight: 0.038, tumblehome: 0.02 },
    ],
    16,
    true
  );
  addMesh(bodyShell, roofGeo, p.mat_body_paint);

  // Sloped rear fastback / saloon rear glass
  const rearGlassLen = Math.hypot(bootStartZ + (isGT ? 0.5 : 0.14) - cTopZ, roofY - beltY);
  addMesh(
    bodyShell,
    new THREE.BoxGeometry(bodyHalfW * 1.56, 0.014, rearGlassLen),
    p.mat_dark_glass,
    [0, (roofY + beltY) * 0.5, (cTopZ + bootStartZ + (isGT ? 0.5 : 0.14)) * 0.5],
    [Math.atan2(roofY - beltY, bootStartZ + (isGT ? 0.5 : 0.14) - cTopZ), 0, 0]
  );

  // 5. Front Grille, Multi-Element Headlights, Front Bumper / Aero Splitter
  const grille = new THREE.Group();
  grille.name = 'Grille_Assembly';
  const grilleY = isGT ? 0.34 : 0.44;
  addMesh(
    grille,
    createBeveledPanel(bodyHalfW * 1.18, isAmb ? 0.28 : 0.2, 0.06, 0.04, 0.014, 2),
    isAmb || isPadmini ? p.mat_chrome : p.mat_grille_mesh,
    [0, grilleY, noseZ - 0.02]
  );
  if (isAmb) {
    // Classic chrome vertical waterfall grille bars
    for (let i = -4; i <= 4; i++) {
      addMesh(
        grille,
        new THREE.BoxGeometry(0.018, 0.24, 0.04),
        p.mat_chrome,
        [i * 0.095, grilleY, noseZ - 0.045]
      );
    }
  }
  root.add(grille);

  const headStyle: 'round' | 'rectangular' = isAmb || isPadmini ? 'round' : 'rectangular';
  const hlY = isGT ? 0.45 : 0.54;
  const hlL = buildMultiElementHeadlight(p, 'left', isAmb ? 0.11 : 0.1, headStyle);
  hlL.position.set(-bodyHalfW * 0.68, hlY, noseZ + 0.02);
  const hlR = buildMultiElementHeadlight(p, 'right', isAmb ? 0.11 : 0.1, headStyle);
  hlR.position.set(bodyHalfW * 0.68, hlY, noseZ + 0.02);
  const hlGrp = new THREE.Group();
  hlGrp.name = 'Headlights_Assembly';
  hlGrp.add(hlL, hlR);
  root.add(hlGrp);

  // Front Bumper (Chrome overriders for Amb/Padmini, Carbon Splitter for GT/Rally, Skid Guard for Safari)
  const frontBumper = new THREE.Group();
  frontBumper.name = 'Bumpers_Front';
  if (isSafari) {
    root.add(buildSteelWinchBullbar(p, cfg.widthM * 0.94, 0.26, noseZ - 0.08, 'offroad'));
  } else {
    addMesh(
      frontBumper,
      createBeveledPanel(cfg.widthM * 0.96, isGT ? 0.16 : 0.12, 0.16, 0.04, 0.018, 2),
      isAmb || isPadmini ? p.mat_chrome : p.mat_body_paint,
      [0, 0.24, noseZ - 0.05]
    );
    if (isGT || isRally || isPadmini) {
      addMesh(
        frontBumper,
        createBeveledPanel(cfg.widthM * 0.99, 0.036, 0.22, 0.02, 0.008, 2),
        p.mat_carbon,
        [0, 0.15, noseZ - 0.09]
      );
    }
    if (isAmb || isPadmini) {
      // Twin chrome bumper overriders
      for (const sx of [-0.42, 0.42]) {
        addMesh(
          frontBumper,
          createBeveledPanel(0.065, 0.2, 0.085, 0.02, 0.012, 2),
          p.mat_chrome,
          [sx, 0.26, noseZ - 0.12]
        );
      }
    }
    addMesh(
      frontBumper,
      new THREE.BoxGeometry(0.44, 0.1, 0.016),
      p.mat_plate,
      [0, 0.24, noseZ - 0.135],
      [0, Math.PI, 0]
    );
    root.add(frontBumper);
  }

  // Rear bumper, aero diffuser, spoilers, safari roof spare basket, taillights & plate
  addMesh(
    bodyShell,
    createBeveledPanel(cfg.widthM * 0.95, 0.14, 0.15, 0.035, 0.016, 2),
    isAmb || isPadmini ? p.mat_chrome : p.mat_body_paint,
    [0, 0.25, tailZ + 0.04]
  );
  if (isGT || isRally) {
    // Carbon rear diffuser with vertical aero strakes + quad chrome exhausts
    addMesh(
      bodyShell,
      createBeveledPanel(cfg.widthM * 0.84, 0.1, 0.14, 0.02, 0.01, 2),
      p.mat_carbon,
      [0, 0.17, tailZ + 0.06]
    );
    for (const ex of [-0.55, -0.44, 0.44, 0.55]) {
      addMesh(
        bodyShell,
        new THREE.CylinderGeometry(0.036, 0.036, 0.12, 12),
        p.mat_chrome,
        [ex, 0.17, tailZ + 0.11],
        [Math.PI * 0.5, 0, 0]
      );
    }
    // Swan-neck carbon GT wing / Rally bi-plane wing
    const wingY = isRally ? roofY + 0.05 : beltY + 0.26;
    const wingZ = isRally ? cTopZ + 0.24 : tailZ - 0.04;
    addMesh(
      bodyShell,
      createBeveledPanel(cfg.widthM * 0.96, 0.042, 0.26, 0.015, 0.01, 2),
      p.mat_carbon,
      [0, wingY, wingZ],
      [0.12, 0, 0]
    );
    for (const sx of [-1, 1]) {
      addMesh(
        bodyShell,
        createBeveledPanel(0.024, 0.22, 0.26, 0.01, 0.005, 1),
        p.mat_accent,
        [sx * cfg.widthM * 0.48, wingY - 0.02, wingZ]
      );
      addMesh(
        bodyShell,
        new THREE.BoxGeometry(0.025, 0.26, 0.1),
        p.mat_powder_steel,
        [sx * 0.34, wingY - 0.14, wingZ]
      );
    }
  } else if (isPadmini) {
    // Sporty ducktail rear spoiler lip
    addMesh(
      bodyShell,
      createBeveledPanel(bodyHalfW * 1.65, 0.065, 0.12, 0.018, 0.01, 2),
      p.mat_matte_plastic,
      [0, beltY + 0.03, tailZ - 0.02],
      [0.35, 0, 0]
    );
  } else if (isSafari) {
    // Safari roof expedition basket + full-size roof spare wheel!
    const roofSpare = buildDetailedSpareWheel(p, cfg.wheelRadius * 0.85, cfg.wheelWidth * 0.82);
    roofSpare.rotation.x = Math.PI * 0.5;
    roofSpare.position.set(0, roofY + 0.18, 0.28);
    bodyShell.add(roofSpare);
  }

  // Multi-chamber taillights & rear plate
  for (const [sx, side] of [
    [-1, 'left'],
    [1, 'right'],
  ] as Array<[number, 'left' | 'right']>) {
    const tl = buildMultiChamberTaillight(p, side, isGT ? 0.34 : 0.18, isGT ? 0.12 : 0.2);
    tl.position.set(sx * (bodyHalfW * 0.66), beltY - 0.16, tailZ + 0.02);
    bodyShell.add(tl);
  }
  addMesh(
    bodyShell,
    new THREE.BoxGeometry(0.44, 0.1, 0.016),
    p.mat_plate,
    [0, beltY - 0.26, tailZ + 0.04]
  );

  // 6. Sculpted Arched Wheel Flares (painted widebody on GT/Rally, rugged black on Safari/Padmini)
  const flareW = isRally || isGT ? 0.13 : isSafari ? 0.16 : 0.085;
  for (const w of cfg.wheels) {
    const side = w.anchor[0] < 0 ? -1 : 1;
    const fl = buildArchedFenderFlare(
      p,
      side as -1 | 1,
      cfg.wheelRadius + 0.065,
      flareW,
      0.045,
      isSafari || isRally,
      isGT || isAmb
    );
    fl.position.set(side * (bodyHalfW - 0.02), 0.12, w.anchor[2]);
    bodyShell.add(fl);
  }

  root.add(bodyShell);
  root.add(buildDamageScratchesNode(p, bodyHalfW, noseZ));

  return root;
}

// ============================================================================
// 3. MOTORCYCLES (All 5 Authentic 2-Wheel Motorcycles with Articulated Forks & Spoked Wheels)
// ============================================================================
function buildMotorcycle(cfg: VehicleConfig, p: MaterialPalette): THREE.Group {
  const root = new THREE.Group();
  root.name = `VehicleGLB_${cfg.id}`;

  const frontZ = cfg.wheels[0].anchor[2]; // e.g., -0.76
  const rearZ = cfg.wheels[2].anchor[2]; // e.g., +0.76
  const hubY = -cfg.suspensionRestLength * 0.56 - 0.05; // matches Garage & Physics contact plane!
  const wheelR = cfg.wheelRadius;
  const wheelW = cfg.wheelWidth;

  const isADV = cfg.bodyVariant === 'bike_adv';
  const isScrambler = cfg.bodyVariant === 'bike_scrambler';
  const isClassic = cfg.bodyVariant === 'bike_thumper';
  const isDirt = cfg.bodyVariant === 'bike_dirt';
  const isTourer = cfg.bodyVariant === 'bike_tourer';
  const isKnobby = isADV || isScrambler || isDirt || isScrambler;

  // 1. Tubular Steel Trellis / Double-Cradle Chassis Frame + Rear Swingarm
  const frameG = new THREE.Group();
  frameG.name = 'Bike_Frame_Engine';
  const neckZ = frontZ + 0.28;
  const neckY = hubY + wheelR + 0.34;
  const seatPivotZ = 0.06;
  const seatPivotY = hubY + wheelR + 0.16;

  // Main upper spine + twin cradle down-tubes
  for (const sx of [-1, 1]) {
    addBentTube(
      frameG,
      [
        [sx * 0.05, neckY, neckZ],
        [sx * 0.12, neckY - 0.14, neckZ + 0.25],
        [sx * 0.13, seatPivotY, seatPivotZ],
        [sx * 0.11, hubY + 0.08, 0.04],
        [sx * 0.1, hubY + 0.02, -0.34],
        [sx * 0.05, neckY - 0.1, neckZ + 0.02],
      ],
      0.018,
      p.mat_powder_steel,
      20,
      8
    );
    // Rear subframe rails
    addBentTube(
      frameG,
      [
        [sx * 0.11, seatPivotY, seatPivotZ],
        [sx * 0.1, seatPivotY + 0.06, rearZ + 0.14],
        [sx * 0.09, seatPivotY - 0.14, 0.28],
      ],
      0.015,
      p.mat_powder_steel,
      12,
      8
    );
    // Aluminum rear swingarm legs
    addBentTube(
      frameG,
      [
        [sx * 0.11, hubY + 0.08, 0.14],
        [sx * 0.115, hubY + 0.02, rearZ],
      ],
      0.024,
      isDirt || isADV ? p.mat_brushed_metal : p.mat_powder_steel,
      8,
      8
    );
    // Twin rear piggyback shocks (Classic/Scrambler) OR central monoshock
    if (isClassic || isScrambler) {
      addMesh(
        frameG,
        new THREE.CylinderGeometry(0.024, 0.024, 0.38, 10),
        p.mat_chrome,
        [sx * 0.13, hubY + 0.22, rearZ - 0.1],
        [-0.32, 0, 0]
      );
    }
    // Rider footpegs & rear brake/gear levers
    addMesh(
      frameG,
      new THREE.CylinderGeometry(0.014, 0.014, 0.12, 8),
      p.mat_brushed_metal,
      [sx * 0.22, hubY + 0.04, 0.04],
      [0, 0, Math.PI * 0.5]
    );
  }
  if (!isClassic && !isScrambler) {
    // Central monoshock spring in accent orange/yellow
    addMesh(
      frameG,
      new THREE.CylinderGeometry(0.036, 0.036, 0.34, 12),
      p.mat_accent,
      [0, hubY + 0.24, 0.22],
      [0.48, 0, 0]
    );
  }

  // Detailed Air/Liquid-Cooled Engine Block, Finned Cylinder Barrel, Crankcase & Sump Bash Plate
  addMesh(
    frameG,
    createBeveledPanel(0.26, 0.22, 0.34, 0.06, 0.022, 2),
    isClassic ? p.mat_chrome : p.mat_brushed_metal,
    [0, hubY + 0.12, -0.08]
  );
  // Sculpted cylinder block + 7 cooling fins
  addMesh(
    frameG,
    new THREE.CylinderGeometry(0.095, 0.105, 0.24, 14),
    p.mat_powder_steel,
    [0, hubY + 0.3, -0.15],
    [-0.22, 0, 0]
  );
  for (let f = 0; f < 6; f++) {
    addMesh(
      frameG,
      new THREE.CylinderGeometry(0.125, 0.125, 0.01, 14),
      isClassic ? p.mat_chrome : p.mat_brushed_metal,
      [0, hubY + 0.22 + f * 0.032, -0.13 - f * 0.007],
      [-0.22, 0, 0]
    );
  }
  // Ribbed aluminum sump bash plate (ADV / Dirt / Scrambler)
  if (isADV || isDirt || isScrambler) {
    addMesh(
      frameG,
      createBeveledPanel(0.22, 0.024, 0.38, 0.02, 0.006, 1),
      p.mat_brushed_metal,
      [0, hubY - 0.03, -0.16],
      [0.24, 0, 0]
    );
  }
  // Front radiator core
  addMesh(
    frameG,
    createBeveledPanel(0.24, 0.24, 0.045, 0.02, 0.008, 1),
    p.mat_grille_mesh,
    [0, hubY + 0.36, -0.34],
    [-0.28, 0, 0]
  );
  root.add(frameG);

  // 2. Sculpted Lofted Teardrop Fuel Tank with Knee Recesses & Chrome Filler Cap
  const tankG = new THREE.Group();
  tankG.name = 'Bike_Tank_Body';
  const tankStations = isDirt
    ? [
        { z: neckZ + 0.04, yBottom: neckY - 0.14, yTop: neckY + 0.04, halfWidthBottom: 0.12, halfWidthTop: 0.11, crownHeight: 0.025, tumblehome: 0.02 },
        { z: neckZ + 0.28, yBottom: neckY - 0.18, yTop: neckY + 0.02, halfWidthBottom: 0.14, halfWidthTop: 0.11, crownHeight: 0.03, tumblehome: 0.02 },
        { z: seatPivotZ - 0.04, yBottom: seatPivotY - 0.04, yTop: seatPivotY + 0.08, halfWidthBottom: 0.1, halfWidthTop: 0.08, crownHeight: 0.02, tumblehome: 0.01 },
      ]
    : [
        { z: neckZ + 0.04, yBottom: neckY - 0.18, yTop: neckY + 0.02, halfWidthBottom: 0.13, halfWidthTop: 0.11, crownHeight: 0.04, tumblehome: 0.035 },
        { z: neckZ + 0.24, yBottom: neckY - 0.22, yTop: neckY + 0.08, halfWidthBottom: 0.19, halfWidthTop: 0.16, crownHeight: 0.06, tumblehome: 0.05 },
        { z: neckZ + 0.44, yBottom: neckY - 0.2, yTop: neckY + 0.05, halfWidthBottom: 0.16, halfWidthTop: 0.13, crownHeight: 0.045, tumblehome: 0.035 },
        { z: seatPivotZ - 0.02, yBottom: seatPivotY - 0.04, yTop: seatPivotY + 0.06, halfWidthBottom: 0.11, halfWidthTop: 0.09, crownHeight: 0.025, tumblehome: 0.015 },
      ];
  addMesh(tankG, createLoftedShell(tankStations, 18, true), p.mat_body_paint);
  // Billet aluminum fuel filler cap
  addMesh(
    tankG,
    new THREE.CylinderGeometry(0.038, 0.042, 0.02, 14),
    p.mat_chrome,
    [0, neckY + (isDirt ? 0.065 : 0.135), neckZ + 0.22]
  );
  // Rubber knee traction pads + accent racing stripe
  for (const sx of [-1, 1]) {
    addMesh(
      tankG,
      createBeveledPanel(0.018, 0.095, 0.2, 0.025, 0.006, 1),
      p.mat_rubber,
      [sx * (isDirt ? 0.145 : 0.195), neckY - 0.08, neckZ + 0.34]
    );
  }
  if (isADV) {
    // Tubular steel ADV tank crash-cage bars
    for (const sx of [-1, 1]) {
      addBentTube(
        tankG,
        [
          [sx * 0.12, neckY - 0.02, neckZ + 0.06],
          [sx * 0.24, neckY - 0.12, neckZ + 0.2],
          [sx * 0.19, hubY + 0.22, -0.18],
        ],
        0.014,
        p.mat_powder_steel,
        12,
        6
      );
    }
  }
  root.add(tankG);

  // 3. Contoured Leather Saddle, Tail Fairing, Rear Fender, Panniers (Tourer) & Taillight
  const saddleG = new THREE.Group();
  saddleG.name = 'Bike_Saddle_Tail';
  const seatMat = isClassic || isScrambler ? p.mat_leather_tan : p.mat_matte_plastic;
  addMesh(
    saddleG,
    createLoftedShell(
      [
        { z: seatPivotZ - 0.04, yBottom: seatPivotY - 0.03, yTop: seatPivotY + 0.07, halfWidthBottom: 0.12, halfWidthTop: 0.1, crownHeight: 0.025 },
        { z: 0.32, yBottom: seatPivotY - 0.04, yTop: seatPivotY + 0.06, halfWidthBottom: 0.15, halfWidthTop: 0.13, crownHeight: 0.03 },
        { z: 0.64, yBottom: seatPivotY, yTop: seatPivotY + 0.11, halfWidthBottom: 0.13, halfWidthTop: 0.11, crownHeight: 0.028 },
        { z: rearZ + 0.14, yBottom: seatPivotY + 0.02, yTop: seatPivotY + 0.1, halfWidthBottom: 0.09, halfWidthTop: 0.08, crownHeight: 0.02 },
      ],
      14,
      true
    ),
    seatMat
  );
  // Sculpted rear mudguard / tail tidy + LED taillight + Kerala bike number plate
  addMesh(
    saddleG,
    createBeveledPanel(0.16, 0.04, 0.34, 0.02, 0.008, 2),
    isClassic ? p.mat_body_paint : p.mat_matte_plastic,
    [0, hubY + wheelR + 0.08, rearZ + 0.16],
    [-0.45, 0, 0]
  );
  addMesh(
    saddleG,
    createBeveledPanel(0.12, 0.048, 0.04, 0.01, 0.006, 1),
    p.mat_brake,
    [0, seatPivotY + 0.04, rearZ + 0.22]
  );
  addMesh(
    saddleG,
    new THREE.BoxGeometry(0.2, 0.11, 0.012),
    p.mat_plate,
    [0, hubY + wheelR - 0.02, rearZ + 0.3],
    [-0.38, 0, 0]
  );

  // Aluminum touring side panniers + top box on NH-66 Grand Tourer
  if (isTourer) {
    for (const sx of [-1, 1]) {
      addMesh(
        saddleG,
        createBeveledPanel(0.2, 0.32, 0.44, 0.025, 0.014, 2),
        p.mat_brushed_metal,
        [sx * 0.29, seatPivotY - 0.08, rearZ - 0.08]
      );
      addMesh(
        saddleG,
        createBeveledPanel(0.21, 0.05, 0.45, 0.02, 0.01, 1),
        p.mat_powder_steel,
        [sx * 0.29, seatPivotY + 0.09, rearZ - 0.08]
      );
    }
  }
  root.add(saddleG);

  // 4. Swept Tubular Exhaust Header & Silencer Canister
  const exhaustG = new THREE.Group();
  exhaustG.name = 'Bike_Exhaust';
  const exMat = isClassic || isScrambler ? p.mat_chrome : p.mat_brushed_metal;
  const exEndY = isScrambler || isDirt ? seatPivotY - 0.06 : hubY + 0.08;
  addBentTube(
    exhaustG,
    [
      [0.06, hubY + 0.34, -0.22],
      [0.18, hubY + 0.12, -0.3],
      [0.19, hubY + 0.04, 0.1],
      [0.2, exEndY, rearZ - 0.18],
    ],
    0.024,
    exMat,
    18,
    8
  );
  // Muffler canister + dark carbon end-cap
  addMesh(
    exhaustG,
    new THREE.CylinderGeometry(0.052, 0.042, 0.46, 14),
    exMat,
    [0.21, exEndY + 0.04, rearZ + 0.02],
    [isScrambler || isDirt ? Math.PI * 0.42 : Math.PI * 0.48, 0, 0]
  );
  root.add(exhaustG);

  // 5. Articulated Steering Fork Assembly (Bike_Fork_Steer) + Handlebars + Headlight + Front Wheel
  const forkPivotY = neckY;
  const forkPivotZ = neckZ;
  const forkG = new THREE.Group();
  forkG.name = 'Bike_Fork_Steer';
  forkG.position.set(0, forkPivotY, forkPivotZ);

  const localWheelZ = frontZ - forkPivotZ; // negative (ahead of neck)
  const localWheelY = hubY - forkPivotY; // negative (below neck)
  const forkLen = Math.hypot(localWheelZ, localWheelY);
  const rakeAngle = Math.atan2(-localWheelZ, -localWheelY); // ~0.38 rad

  const upperForkMat = isDirt ? p.mat_gold_fork : isADV ? p.mat_powder_steel : p.mat_chrome;
  for (const sx of [-1, 1]) {
    // Upper stanchion + lower slider leg
    addMesh(
      forkG,
      new THREE.CylinderGeometry(0.024, 0.022, forkLen * 0.58, 12),
      upperForkMat,
      [sx * 0.105, localWheelY * 0.28, localWheelZ * 0.28],
      [-rakeAngle, 0, 0]
    );
    addMesh(
      forkG,
      new THREE.CylinderGeometry(0.02, 0.02, forkLen * 0.55, 12),
      p.mat_chrome,
      [sx * 0.105, localWheelY * 0.72, localWheelZ * 0.72],
      [-rakeAngle, 0, 0]
    );
  }
  // Upper & lower billet aluminum triple clamps
  addMesh(forkG, createBeveledPanel(0.26, 0.032, 0.1, 0.02, 0.008, 2), p.mat_brushed_metal, [0, 0.02, 0]);
  addMesh(forkG, createBeveledPanel(0.26, 0.035, 0.1, 0.02, 0.008, 2), p.mat_brushed_metal, [0, -0.18, -0.07]);

  // Swept Handlebars + Grips + Bar-End Mirrors + Instrument Gauge Pod
  addBentTube(
    forkG,
    [
      [-0.38, 0.12, 0.08],
      [-0.22, 0.13, 0.02],
      [0, 0.08, 0.0],
      [0.22, 0.13, 0.02],
      [0.38, 0.12, 0.08],
    ],
    0.014,
    isClassic ? p.mat_chrome : p.mat_powder_steel,
    16,
    8
  );
  for (const sx of [-1, 1]) {
    addMesh(
      forkG,
      new THREE.CylinderGeometry(0.02, 0.02, 0.13, 10),
      p.mat_rubber,
      [sx * 0.34, 0.122, 0.068],
      [0, sx * -0.25, Math.PI * 0.5]
    );
    // Stalk mirrors
    addBentTube(
      forkG,
      [
        [sx * 0.25, 0.13, 0.03],
        [sx * 0.3, 0.25, 0.0],
      ],
      0.006,
      p.mat_powder_steel,
      6,
      6
    );
    addMesh(
      forkG,
      new THREE.CylinderGeometry(0.048, 0.048, 0.016, 14),
      p.mat_matte_plastic,
      [sx * 0.31, 0.26, 0.0],
      [Math.PI * 0.5, 0, 0]
    );
  }
  // Instrument cluster bezel
  addMesh(
    forkG,
    new THREE.CylinderGeometry(0.055, 0.058, 0.04, 14),
    p.mat_powder_steel,
    [0, 0.12, -0.09],
    [0.6, 0, 0]
  );

  // Multi-element Motorcycle Headlamp + ADV Beak / Touring Fairing & Clear Windscreen
  const bikeHL = buildMultiElementHeadlight(p, 'left', isDirt ? 0.08 : 0.105, isDirt ? 'rectangular' : 'round');
  bikeHL.position.set(0, -0.08, -0.17);
  forkG.add(bikeHL);

  if (isADV || isTourer) {
    // Tinted tall rally / touring windscreen
    addMesh(
      forkG,
      createBeveledPanel(isTourer ? 0.38 : 0.28, isTourer ? 0.38 : 0.28, 0.016, 0.06, 0.006, 2),
      p.mat_glass,
      [0, 0.18, -0.2],
      [-0.42, 0, 0]
    );
  }
  // High motocross / ADV front beak fender OR close-fitting classic mudguard
  if (isADV || isDirt) {
    addMesh(
      forkG,
      createBeveledPanel(0.15, 0.032, 0.42, 0.03, 0.008, 2),
      p.mat_body_paint,
      [0, -0.22, -0.26],
      [0.14, 0, 0]
    );
  } else {
    addMesh(
      forkG,
      new THREE.CylinderGeometry(wheelR + 0.045, wheelR + 0.045, wheelW * 1.15, 18, 1, true, -0.7, 1.4),
      p.mat_body_paint,
      [0, localWheelY, localWheelZ],
      [0, 0, Math.PI * 0.5]
    );
  }

  // Spinning Front Spoked Wheel inside Bike_Fork_Steer
  const frontWheel = buildBikeSpokedWheel(p, wheelR, wheelW, true, isKnobby);
  frontWheel.name = 'Bike_Wheel_Front';
  frontWheel.position.set(0, localWheelY, localWheelZ);
  forkG.add(frontWheel);
  root.add(forkG);

  // 6. Spinning Rear Spoked Wheel (Bike_Wheel_Rear)
  const rearWheel = buildBikeSpokedWheel(p, wheelR * 0.96, wheelW * 1.18, false, isKnobby);
  rearWheel.name = 'Bike_Wheel_Rear';
  rearWheel.position.set(0, hubY, rearZ);
  root.add(rearWheel);

  return root;
}

// ============================================================================
// 4. PICKUP TRUCKS (Wayanad 4x4, Munnar Expedition Crew, Palakkad Utility)
// ============================================================================
function buildPickupTruck(cfg: VehicleConfig, p: MaterialPalette): THREE.Group {
  const root = new THREE.Group();
  root.name = `VehicleGLB_${cfg.id}`;

  const halfL = cfg.lengthM * 0.5;
  const halfW = cfg.widthM * 0.5;
  const frontZ = cfg.wheels[0].anchor[2];
  const rearZ = cfg.wheels[2].anchor[2];
  const trackHalfW = Math.abs(cfg.wheels[0].anchor[0]);

  const isExpedition = cfg.bodyVariant === 'pickup_expedition';
  const isUtility = cfg.bodyVariant === 'pickup_utility';

  const bodyHalfW = Math.max(0.78, halfW * 0.92);
  const noseZ = -halfL + 0.16;
  const tailZ = halfL - 0.1;
  const cowlZ = -0.68;
  const cabBackZ = isUtility ? 0.54 : 0.74;
  const beltY = 0.84;
  const roofY = 1.54;

  // 1. Heavy ladder frame & solid axles
  root.add(buildLadderChassisAndDrivetrain(p, cfg.lengthM, frontZ, rearZ, trackHalfW, -0.1, false));

  // 2. Sculpted Lofted Modern 4x4 Pickup Bonnet + Cowl
  const hood = createLoftedShell(
    [
      { z: noseZ, yBottom: 0.36, yTop: 0.82, halfWidthBottom: bodyHalfW * 0.88, halfWidthTop: bodyHalfW * 0.8, crownHeight: 0.05, tumblehome: 0.04 },
      { z: noseZ + 0.45, yBottom: 0.32, yTop: 0.9, halfWidthBottom: bodyHalfW * 0.98, halfWidthTop: bodyHalfW * 0.9, crownHeight: 0.065, tumblehome: 0.045 },
      { z: cowlZ + 0.04, yBottom: 0.3, yTop: 0.92, halfWidthBottom: bodyHalfW, halfWidthTop: bodyHalfW * 0.94, crownHeight: 0.06, tumblehome: 0.035 },
    ],
    18,
    true
  );
  addMesh(root, hood, p.mat_body_paint, [0, 0, 0], [0, 0, 0], 'Bonnet_Hood');

  // 3. Bold Horizontal-Bar Grille + Modern Rectangular Projector Headlights
  const grilleG = new THREE.Group();
  grilleG.name = 'Grille_Assembly';
  addMesh(
    grilleG,
    createBeveledPanel(bodyHalfW * 1.18, 0.38, 0.08, 0.04, 0.016, 2),
    p.mat_grille_mesh,
    [0, 0.62, noseZ - 0.02]
  );
  for (const gy of [0.52, 0.62, 0.72]) {
    addMesh(
      grilleG,
      createBeveledPanel(bodyHalfW * 1.12, 0.038, 0.05, 0.01, 0.006, 1),
      isExpedition ? p.mat_powder_steel : p.mat_chrome,
      [0, gy, noseZ - 0.05]
    );
  }
  root.add(grilleG);

  const hlG = new THREE.Group();
  hlG.name = 'Headlights_Assembly';
  const hlL = buildMultiElementHeadlight(p, 'left', 0.115, 'rectangular');
  hlL.position.set(-bodyHalfW * 0.72, 0.66, noseZ + 0.02);
  const hlR = buildMultiElementHeadlight(p, 'right', 0.115, 'rectangular');
  hlR.position.set(bodyHalfW * 0.72, 0.66, noseZ + 0.02);
  hlG.add(hlL, hlR);
  root.add(hlG);

  // 4. Hollow RHD Pickup Cab (Floorpan, Doors, Windows, Mirrors, Rear Cab Wall, Sculpted Roof)
  const cabG = new THREE.Group();
  cabG.name = 'Body_Shell';
  addMesh(
    cabG,
    createBeveledPanel(bodyHalfW * 1.94, 0.1, cabBackZ - cowlZ + 0.2, 0.03, 0.015, 2),
    p.mat_powder_steel,
    [0, 0.08, (cowlZ + cabBackZ) * 0.5]
  );
  // Cab rear bulkhead + rear sliding window
  addMesh(
    cabG,
    createBeveledPanel(bodyHalfW * 1.92, beltY - 0.12, 0.12, 0.03, 0.018, 2),
    p.mat_body_paint,
    [0, (beltY + 0.12) * 0.5, cabBackZ]
  );
  addMesh(
    cabG,
    new THREE.BoxGeometry(bodyHalfW * 1.48, roofY - beltY - 0.16, 0.016),
    p.mat_dark_glass,
    [0, (roofY + beltY) * 0.5, cabBackZ]
  );

  const wsTopZ = cowlZ + 0.34;
  for (const sx of [-1, 1]) {
    const isLeft = sx < 0;
    // Lower cab door + rocker steps
    addMesh(
      cabG,
      createBeveledPanel(0.105, beltY - 0.14, cabBackZ - cowlZ, 0.035, 0.022, 3),
      p.mat_body_paint,
      [sx * (bodyHalfW - 0.015), (beltY + 0.14) * 0.5, (cowlZ + cabBackZ) * 0.5]
    );
    addMesh(
      cabG,
      new THREE.CylinderGeometry(0.036, 0.036, cabBackZ - cowlZ + 0.2, 10),
      p.mat_powder_steel,
      [sx * (bodyHalfW + 0.08), 0.12, (cowlZ + cabBackZ) * 0.5],
      [Math.PI * 0.5, 0, 0]
    );
    // Door handle
    addMesh(
      cabG,
      createBeveledPanel(0.034, 0.04, 0.14, 0.01, 0.006, 2),
      p.mat_matte_plastic,
      [sx * (bodyHalfW + 0.042), beltY - 0.1, 0.08]
    );
    // A-pillar + rear cab corner pillar
    addBentTube(
      cabG,
      [
        [sx * (bodyHalfW - 0.03), beltY, cowlZ + 0.04],
        [sx * (bodyHalfW - 0.09), roofY - 0.02, wsTopZ],
      ],
      0.036,
      p.mat_body_paint,
      6,
      8
    );
    addMesh(
      cabG,
      createBeveledPanel(0.095, roofY - beltY + 0.02, 0.14, 0.02, 0.012, 2),
      p.mat_body_paint,
      [sx * (bodyHalfW - 0.05), (roofY + beltY) * 0.5, cabBackZ - 0.02]
    );
    // Movable door window
    const winG = new THREE.Group();
    winG.name = isLeft ? 'Door_Window_Left' : 'Door_Window_Right';
    addMesh(
      winG,
      new THREE.BoxGeometry(0.012, roofY - beltY - 0.08, cabBackZ - wsTopZ + 0.15),
      p.mat_glass,
      [sx * (bodyHalfW - 0.065), (roofY + beltY) * 0.5, (wsTopZ + cabBackZ) * 0.5 - 0.06]
    );
    cabG.add(winG);
    const mir = buildWingMirror(p, sx as -1 | 1, 'jeep');
    mir.position.set(sx * (bodyHalfW + 0.01), beltY + 0.04, cowlZ + 0.14);
    cabG.add(mir);
  }
  // Curved beveled cab roof
  addMesh(
    cabG,
    createBeveledPanel(bodyHalfW * 1.82, 0.085, cabBackZ - wsTopZ + 0.12, 0.07, 0.028, 3),
    p.mat_body_paint,
    [0, roofY + 0.01, (wsTopZ + cabBackZ) * 0.5]
  );

  // 5. Separate Sculpted Cargo Bed (Side Bedsides, Corrugated Floor, Recessed Tailgate + Variant Hardware)
  const bedStartZ = cabBackZ + 0.12;
  const bedLen = tailZ - bedStartZ;
  const bedMidZ = (bedStartZ + tailZ) * 0.5;
  const bedFloorY = 0.34;
  // Steel bed floor with wood/bedliner deck
  addMesh(
    cabG,
    createBeveledPanel(bodyHalfW * 1.94, 0.09, bedLen, 0.02, 0.01, 2),
    isUtility ? p.mat_wood_deck : p.mat_powder_steel,
    [0, bedFloorY, bedMidZ]
  );
  // Left & Right pickup bed walls + tailgate
  for (const sx of [-1, 1]) {
    addMesh(
      cabG,
      createBeveledPanel(0.12, beltY - bedFloorY, bedLen, 0.03, 0.02, 2),
      p.mat_body_paint,
      [sx * (bodyHalfW - 0.02), (beltY + bedFloorY) * 0.5, bedMidZ]
    );
  }
  addMesh(
    cabG,
    createBeveledPanel(bodyHalfW * 1.94, beltY - bedFloorY, 0.1, 0.03, 0.018, 2),
    p.mat_body_paint,
    [0, (beltY + bedFloorY) * 0.5, tailZ]
  );

  // Pickup-Specific Rear Superstructure
  if (isExpedition) {
    // Overland steel canopy cage + clamshell bed-rack rooftop tent + side recovery boards
    for (const sx of [-1, 1]) {
      addBentTube(
        cabG,
        [
          [sx * (bodyHalfW - 0.06), beltY, bedStartZ + 0.12],
          [sx * (bodyHalfW - 0.1), roofY - 0.02, bedStartZ + 0.22],
          [sx * (bodyHalfW - 0.1), roofY - 0.02, tailZ - 0.18],
          [sx * (bodyHalfW - 0.06), beltY, tailZ - 0.08],
        ],
        0.028,
        p.mat_powder_steel,
        14,
        8
      );
      // Orange traction recovery boards strapped to canopy sides
      addMesh(
        cabG,
        createBeveledPanel(0.04, 0.24, 0.95, 0.02, 0.008, 1),
        p.mat_accent,
        [sx * (bodyHalfW - 0.04), beltY + 0.34, bedMidZ]
      );
    }
    addMesh(
      cabG,
      createBeveledPanel(bodyHalfW * 1.68, 0.24, bedLen * 0.96, 0.06, 0.03, 2),
      p.mat_matte_plastic,
      [0, roofY + 0.1, bedMidZ]
    );
  } else if (isUtility) {
    // Commercial steel headache mesh rack + timber drop-side stake rails
    addMesh(
      cabG,
      createBeveledPanel(bodyHalfW * 1.88, 0.68, 0.055, 0.02, 0.01, 2),
      p.mat_powder_steel,
      [0, beltY + 0.36, bedStartZ + 0.04]
    );
    for (const sx of [-1, 1]) {
      for (const ry of [beltY + 0.18, beltY + 0.38]) {
        addMesh(
          cabG,
          new THREE.BoxGeometry(0.04, 0.085, bedLen * 0.96),
          p.mat_wood_deck,
          [sx * (bodyHalfW - 0.02), ry, bedMidZ]
        );
      }
    }
  } else {
    // Sports tubular rollbar + spare wheel in bed
    for (const sx of [-1, 1]) {
      addBentTube(
        cabG,
        [
          [sx * (bodyHalfW - 0.08), beltY, bedStartZ + 0.1],
          [sx * (bodyHalfW - 0.12), roofY - 0.02, bedStartZ + 0.16],
          [sx * (bodyHalfW - 0.08), beltY, bedStartZ + 0.85],
        ],
        0.034,
        p.mat_powder_steel,
        12,
        8
      );
    }
    addBentTube(
      cabG,
      [
        [-(bodyHalfW - 0.12), roofY - 0.02, bedStartZ + 0.16],
        [bodyHalfW - 0.12, roofY - 0.02, bedStartZ + 0.16],
      ],
      0.034,
      p.mat_powder_steel,
      8,
      8
    );
  }

  // 6. Front Steel Winch Bullbar, Rear Step Bumper, Arched Flares, Taillights & Plate
  root.add(buildSteelWinchBullbar(p, cfg.widthM * 0.98, 0.32, noseZ - 0.12, 'offroad'));
  addMesh(
    cabG,
    createBeveledPanel(cfg.widthM * 0.96, 0.18, 0.16, 0.025, 0.015, 2),
    p.mat_powder_steel,
    [0, 0.28, tailZ + 0.08]
  );
  addMesh(
    cabG,
    new THREE.BoxGeometry(0.46, 0.105, 0.016),
    p.mat_plate,
    [0, 0.42, tailZ + 0.06]
  );
  for (const [sx, side] of [
    [-1, 'left'],
    [1, 'right'],
  ] as Array<[number, 'left' | 'right']>) {
    const tl = buildMultiChamberTaillight(p, side, 0.14, 0.32);
    tl.position.set(sx * (bodyHalfW - 0.04), 0.62, tailZ + 0.04);
    cabG.add(tl);
  }

  for (const w of cfg.wheels) {
    const side = w.anchor[0] < 0 ? -1 : 1;
    const fl = buildArchedFenderFlare(p, side as -1 | 1, cfg.wheelRadius + 0.095, 0.17, 0.055, true, false);
    fl.position.set(side * (bodyHalfW - 0.02), 0.2, w.anchor[2]);
    cabG.add(fl);
  }

  root.add(cabG);
  root.add(buildDamageScratchesNode(p, bodyHalfW, noseZ));
  return root;
}

// ============================================================================
// 5. HEAVY TRUCKS (Flatbed, Recovery Wrecker, Log Transport, Freight Box, Overland 4x4)
// ============================================================================
function buildHeavyTruck(cfg: VehicleConfig, p: MaterialPalette): THREE.Group {
  const root = new THREE.Group();
  root.name = `VehicleGLB_${cfg.id}`;

  const halfL = cfg.lengthM * 0.5;
  const halfW = cfg.widthM * 0.5;
  const frontZ = cfg.wheels[0].anchor[2];
  const rearZ = cfg.wheels[2].anchor[2];
  const trackHalfW = Math.abs(cfg.wheels[0].anchor[0]);

  const isFlatbed = cfg.bodyVariant === 'truck_flatbed';
  const isRecovery = cfg.bodyVariant === 'truck_recovery';
  const isLog = cfg.bodyVariant === 'truck_log';
  const isCargo = cfg.bodyVariant === 'truck_heavy_cargo';
  const isOverland = cfg.bodyVariant === 'truck_expedition_4x4';

  const cabHalfW = Math.max(0.86, halfW * 0.94);
  const noseZ = -halfL + 0.14;
  const cabBackZ = -0.58; // Cab-over front cabin! Keeps JeepInteriorModule unobstructed if cabin is mounted
  const tailZ = halfL - 0.1;
  const beltY = 1.08;
  const roofY = 1.96;

  // 1. Heavy Commercial C-Channel Chassis, Dual Air Tanks, Saddle Diesel Tanks & Solid Axles
  root.add(buildLadderChassisAndDrivetrain(p, cfg.lengthM, frontZ, rearZ, trackHalfW, -0.02, true));

  // Side cylindrical aluminum diesel fuel tanks + steel air brake reservoirs
  for (const sx of [-1, 1]) {
    addMesh(
      root,
      new THREE.CylinderGeometry(0.18, 0.18, 0.95, 16),
      sx < 0 ? p.mat_brushed_metal : p.mat_powder_steel,
      [sx * (cabHalfW * 0.78), 0.16, 0.25],
      [Math.PI * 0.5, 0, 0]
    );
    // Vertical chrome dual exhaust stacks behind cab!
    addBentTube(
      root,
      [
        [sx * (cabHalfW - 0.1), 0.2, cabBackZ + 0.12],
        [sx * (cabHalfW - 0.06), roofY + 0.28, cabBackZ + 0.12],
        [sx * (cabHalfW - 0.06), roofY + 0.36, cabBackZ + 0.18],
      ],
      0.042,
      p.mat_chrome,
      14,
      10
    );
  }

  // 2. Sculpted Chamfered Cab-Over Heavy Truck Cab (Hollow inside!)
  const cabG = new THREE.Group();
  cabG.name = 'Body_Shell';

  // Lower front nose panel + beveled corners
  addMesh(
    cabG,
    createBeveledPanel(cabHalfW * 1.98, 0.84, 0.22, 0.08, 0.04, 3),
    p.mat_body_paint,
    [0, 0.68, noseZ + 0.11]
  );
  // Wide heavy truck radiator grille with 4 horizontal chrome bars
  addMesh(
    cabG,
    createBeveledPanel(cabHalfW * 1.48, 0.52, 0.06, 0.04, 0.015, 2),
    p.mat_grille_mesh,
    [0, 0.72, noseZ - 0.01]
  );
  for (let i = 0; i < 4; i++) {
    addMesh(
      cabG,
      createBeveledPanel(cabHalfW * 1.4, 0.042, 0.04, 0.01, 0.006, 1),
      p.mat_chrome,
      [0, 0.55 + i * 0.115, noseZ - 0.035]
    );
  }
  // Cab floor + rear cab wall
  addMesh(
    cabG,
    createBeveledPanel(cabHalfW * 1.96, 0.12, Math.abs(cabBackZ - noseZ), 0.04, 0.015, 2),
    p.mat_powder_steel,
    [0, 0.24, (noseZ + cabBackZ) * 0.5]
  );
  addMesh(
    cabG,
    createBeveledPanel(cabHalfW * 1.96, roofY - 0.26, 0.12, 0.05, 0.02, 2),
    p.mat_body_paint,
    [0, (roofY + 0.26) * 0.5, cabBackZ]
  );

  // Cab left & right doors + West-Coast mirrors + climbing grab steps
  const cabLen = cabBackZ - noseZ;
  const cabMidZ = (noseZ + cabBackZ) * 0.5;
  for (const sx of [-1, 1]) {
    const isLeft = sx < 0;
    addMesh(
      cabG,
      createBeveledPanel(0.11, beltY - 0.28, cabLen - 0.12, 0.04, 0.024, 3),
      p.mat_body_paint,
      [sx * (cabHalfW - 0.02), (beltY + 0.28) * 0.5, cabMidZ]
    );
    // Recessed entry footstep ladder
    addMesh(
      cabG,
      createBeveledPanel(0.14, 0.04, 0.42, 0.01, 0.006, 1),
      p.mat_brushed_metal,
      [sx * (cabHalfW - 0.04), 0.16, cabMidZ - 0.12]
    );
    // Front A-pillar
    addBentTube(
      cabG,
      [
        [sx * (cabHalfW - 0.04), beltY, noseZ + 0.06],
        [sx * (cabHalfW - 0.08), roofY - 0.04, noseZ + 0.22],
      ],
      0.045,
      p.mat_body_paint,
      6,
      8
    );
    // Movable cab door glass
    const winG = new THREE.Group();
    winG.name = isLeft ? 'Door_Window_Left' : 'Door_Window_Right';
    addMesh(
      winG,
      new THREE.BoxGeometry(0.014, roofY - beltY - 0.14, cabLen - 0.34),
      p.mat_glass,
      [sx * (cabHalfW - 0.06), (roofY + beltY) * 0.5, cabMidZ + 0.04]
    );
    cabG.add(winG);
    // Commercial West-Coast mirrors
    const mir = buildWingMirror(p, sx as -1 | 1, 'truck');
    mir.position.set(sx * (cabHalfW + 0.02), beltY + 0.28, noseZ + 0.26);
    cabG.add(mir);
  }

  // Sculpted Cab Roof + Aerodynamic Sun Visor + 5 Amber Roof Marker Lights + Air Horns
  addMesh(
    cabG,
    createBeveledPanel(cabHalfW * 1.92, 0.14, cabLen - 0.12, 0.08, 0.036, 3),
    p.mat_body_paint,
    [0, roofY, cabMidZ + 0.04]
  );
  addMesh(
    cabG,
    createBeveledPanel(cabHalfW * 1.98, 0.06, 0.24, 0.03, 0.012, 2),
    p.mat_powder_steel,
    [0, roofY + 0.02, noseZ + 0.05],
    [0.24, 0, 0]
  );
  for (let m = -2; m <= 2; m++) {
    addMesh(
      cabG,
      createBeveledPanel(0.08, 0.042, 0.05, 0.01, 0.006, 1),
      p.mat_amber_marker,
      [m * 0.32, roofY + 0.095, noseZ + 0.18]
    );
  }
  // Twin chrome roof air horns
  for (const hx of [-0.54, 0.54]) {
    addMesh(
      cabG,
      new THREE.CylinderGeometry(0.045, 0.018, 0.42, 12),
      p.mat_chrome,
      [hx, roofY + 0.12, noseZ + 0.44],
      [Math.PI * 0.5, 0, 0]
    );
  }
  // Wide cab front windshield
  addMesh(
    cabG,
    new THREE.BoxGeometry(cabHalfW * 1.78, roofY - beltY - 0.12, 0.018),
    p.mat_glass,
    [0, (roofY + beltY) * 0.5, noseZ + 0.13],
    [-0.16, 0, 0]
  );

  // Heavy truck rectangular dual projector headlights + heavy bullbar bumper
  const hlL = buildMultiElementHeadlight(p, 'left', 0.125, 'rectangular');
  hlL.position.set(-cabHalfW * 0.72, 0.46, noseZ - 0.03);
  const hlR = buildMultiElementHeadlight(p, 'right', 0.125, 'rectangular');
  hlR.position.set(cabHalfW * 0.72, 0.46, noseZ - 0.03);
  const hlG = new THREE.Group();
  hlG.name = 'Headlights_Assembly';
  hlG.add(hlL, hlR);
  root.add(hlG);
  root.add(buildSteelWinchBullbar(p, cfg.widthM * 1.0, 0.3, noseZ - 0.14, 'heavy_truck'));

  // 3. Distinct Rear Superstructure for Each of the 5 Heavy Trucks!
  const deckStartZ = cabBackZ + 0.24;
  const deckLen = tailZ - deckStartZ;
  const deckMidZ = (deckStartZ + tailZ) * 0.5;
  const deckY = 0.52;

  if (isFlatbed) {
    // Reinforced steel perimeter + planked timber flatbed deck + heavy headache mesh rack
    addMesh(
      cabG,
      createBeveledPanel(cfg.widthM * 0.98, 0.12, deckLen, 0.025, 0.012, 2),
      p.mat_wood_deck,
      [0, deckY, deckMidZ]
    );
    addMesh(
      cabG,
      createBeveledPanel(cfg.widthM * 0.98, 1.18, 0.08, 0.02, 0.01, 2),
      p.mat_powder_steel,
      [0, deckY + 0.62, deckStartZ + 0.05]
    );
    for (const sx of [-1, 1]) {
      addMesh(
        cabG,
        createBeveledPanel(0.06, 0.22, deckLen, 0.01, 0.008, 1),
        p.mat_powder_steel,
        [sx * (cfg.widthM * 0.48), deckY + 0.08, deckMidZ]
      );
    }
  } else if (isRecovery) {
    // Ghats Heavy Recovery Wrecker: Steel Tool Locker Body + Hydraulic A-Frame Wrecker Boom + Amber Lightbar
    addMesh(
      cabG,
      createBeveledPanel(cfg.widthM * 0.96, 0.58, deckLen * 0.88, 0.04, 0.02, 2),
      p.mat_body_paint,
      [0, deckY + 0.26, deckMidZ - 0.12]
    );
    // Heavy recovery pylon & angled hydraulic lifting boom
    addMesh(
      cabG,
      createBeveledPanel(0.76, 1.15, 0.42, 0.03, 0.016, 2),
      p.mat_safety_yellow,
      [0, deckY + 0.86, deckStartZ + 0.46]
    );
    addMesh(
      cabG,
      createBeveledPanel(0.32, 0.28, 2.25, 0.03, 0.014, 2),
      p.mat_powder_steel,
      [0, deckY + 1.38, deckMidZ + 0.42],
      [0.34, 0, 0]
    );
    // Hydraulic lift rams
    for (const sx of [-0.24, 0.24]) {
      addMesh(
        cabG,
        new THREE.CylinderGeometry(0.055, 0.055, 1.05, 10),
        p.mat_chrome,
        [sx, deckY + 0.92, deckMidZ + 0.1],
        [-0.55, 0, 0]
      );
    }
    // Roof emergency amber strobe beacon bar
    addMesh(
      cabG,
      createBeveledPanel(1.32, 0.12, 0.22, 0.03, 0.012, 2),
      p.mat_amber_marker,
      [0, roofY + 0.16, cabMidZ]
    );
  } else if (isLog) {
    // Sahya Log Transport: Steel Log Bunk Bolsters + Vertical Stanchions + Sculpted Teak Timber Logs!
    addMesh(
      cabG,
      createBeveledPanel(cfg.widthM * 0.96, 1.38, 0.09, 0.02, 0.012, 2),
      p.mat_powder_steel,
      [0, deckY + 0.72, deckStartZ + 0.08]
    );
    const bunkZs = [deckStartZ + 0.55, deckMidZ + 0.15, tailZ - 0.45];
    for (const bz of bunkZs) {
      addMesh(
        cabG,
        createBeveledPanel(cfg.widthM * 0.98, 0.16, 0.16, 0.02, 0.01, 1),
        p.mat_safety_yellow,
        [0, deckY + 0.04, bz]
      );
      for (const sx of [-1, 1]) {
        addMesh(
          cabG,
          createBeveledPanel(0.11, 1.32, 0.11, 0.015, 0.008, 1),
          p.mat_safety_yellow,
          [sx * (cfg.widthM * 0.46), deckY + 0.7, bz]
        );
      }
    }
    // Stacked realistic Kerala teak logs strapped in bunks
    const logCoords: Array<[number, number, number]> = [
      [-0.56, deckY + 0.34, 0.23],
      [0, deckY + 0.34, 0.25],
      [0.56, deckY + 0.34, 0.23],
      [-0.28, deckY + 0.72, 0.22],
      [0.28, deckY + 0.72, 0.22],
      [0, deckY + 1.06, 0.21],
    ];
    for (const [lx, ly, lr] of logCoords) {
      addMesh(
        cabG,
        new THREE.CylinderGeometry(lr, lr * 1.05, deckLen * 1.04, 14),
        p.mat_wood_deck,
        [lx, ly, deckMidZ + 0.06],
        [Math.PI * 0.5, 0, 0]
      );
    }
  } else if (isCargo) {
    // Malabar Heavy Cargo: Corrugated Freight Container Box with Ribbed Walls & Rear Locking Bars
    const boxH = 1.68;
    addMesh(
      cabG,
      createBeveledPanel(cfg.widthM * 0.98, boxH, deckLen, 0.05, 0.022, 2),
      p.mat_container_wall,
      [0, deckY + boxH * 0.5, deckMidZ]
    );
    // Vertical stiffening corrugation ribs + accent livery stripe
    for (let r = 0; r < 7; r++) {
      const rz = deckStartZ + 0.25 + r * ((deckLen - 0.5) / 6);
      for (const sx of [-1, 1]) {
        addMesh(
          cabG,
          new THREE.BoxGeometry(0.035, boxH - 0.12, 0.06),
          p.mat_brushed_metal,
          [sx * (cfg.widthM * 0.49), deckY + boxH * 0.5, rz]
        );
      }
    }
    for (const sx of [-1, 1]) {
      addMesh(
        cabG,
        new THREE.BoxGeometry(0.02, 0.24, deckLen * 0.92),
        p.mat_accent,
        [sx * (cfg.widthM * 0.502), deckY + boxH * 0.46, deckMidZ]
      );
    }
    // Rear container chrome cam-lock door bars
    for (const bx of [-0.34, 0.34]) {
      addMesh(
        cabG,
        new THREE.CylinderGeometry(0.022, 0.022, boxH - 0.18, 8),
        p.mat_chrome,
        [bx, deckY + boxH * 0.5, tailZ + 0.04]
      );
    }
  } else if (isOverland) {
    // Idukki Overland 4x4 Expedition Habitat Box + Tinted Cabin Windows + Solar Roof Array + Rear Spare Crane!
    const habH = 1.72;
    addMesh(
      cabG,
      createBeveledPanel(cfg.widthM * 0.98, habH, deckLen - 0.15, 0.08, 0.035, 3),
      p.mat_body_paint,
      [0, deckY + habH * 0.5, deckMidZ - 0.06]
    );
    // Tinted expedition side windows + awning rails
    for (const sx of [-1, 1]) {
      addMesh(
        cabG,
        createBeveledPanel(0.035, 0.42, 0.92, 0.03, 0.01, 2),
        p.mat_dark_glass,
        [sx * (cfg.widthM * 0.495), deckY + 1.15, deckMidZ - 0.15]
      );
      addMesh(
        cabG,
        createBeveledPanel(0.06, 0.34, 0.72, 0.02, 0.008, 1),
        p.mat_powder_steel,
        [sx * (cfg.widthM * 0.49), deckY + 0.34, deckMidZ + 0.2]
      );
    }
    // 3 Roof solar panels
    for (let sp = -1; sp <= 1; sp++) {
      addMesh(
        cabG,
        createBeveledPanel(1.58, 0.04, 0.78, 0.02, 0.008, 1),
        p.mat_solar_panel,
        [0, deckY + habH + 0.04, deckMidZ - 0.06 + sp * 0.88]
      );
    }
    // Rear hydraulic spare tyre carrier with oversized 4x4 wheel
    const rearSpare = buildDetailedSpareWheel(p, cfg.wheelRadius * 0.9, cfg.wheelWidth * 0.85);
    rearSpare.position.set(0, deckY + 0.78, tailZ + 0.16);
    cabG.add(rearSpare);
  }

  // Rear bumper, taillights, mudguards & rear Kerala yellow commercial plate
  addMesh(
    cabG,
    createBeveledPanel(cfg.widthM * 0.96, 0.18, 0.16, 0.02, 0.012, 2),
    p.mat_powder_steel,
    [0, 0.32, tailZ + 0.08]
  );
  addMesh(
    cabG,
    new THREE.BoxGeometry(0.48, 0.11, 0.016),
    p.mat_plate,
    [0, 0.32, tailZ + 0.17]
  );
  for (const [sx, side] of [
    [-1, 'left'],
    [1, 'right'],
  ] as Array<[number, 'left' | 'right']>) {
    const tl = buildMultiChamberTaillight(p, side, 0.22, 0.16);
    tl.position.set(sx * (cfg.widthM * 0.38), 0.34, tailZ + 0.15);
    cabG.add(tl);
    // Heavy front wheel arch fender + rear mudflaps
    const fl = buildArchedFenderFlare(p, sx as -1 | 1, cfg.wheelRadius + 0.11, 0.18, 0.055, false, false);
    fl.position.set(sx * (cabHalfW - 0.02), 0.22, frontZ);
    cabG.add(fl);
  }

  root.add(cabG);
  root.add(buildDamageScratchesNode(p, cabHalfW, noseZ));
  return root;
}

// ============================================================================
// 6. FARM VEHICLES (Kuttanad Farm Tractor + Thrissur Agri Utility Hauler)
// ============================================================================
function buildFarmVehicle(cfg: VehicleConfig, p: MaterialPalette): THREE.Group {
  const root = new THREE.Group();
  root.name = `VehicleGLB_${cfg.id}`;

  const halfL = cfg.lengthM * 0.5;
  const frontZ = cfg.wheels[0].anchor[2];
  const rearZ = cfg.wheels[2].anchor[2];
  const trackHalfW = Math.abs(cfg.wheels[0].anchor[0]);
  const isHauler = cfg.bodyVariant === 'farm_agri_utility';

  const noseZ = -halfL + 0.2;
  const cowlZ = -0.32;
  const tailZ = halfL - 0.14;

  // 1. Cast-Iron Tractor Backbone Chassis, Exposed Engine Block & Heavy Rear Axle Housing
  const chassisG = new THREE.Group();
  chassisG.name = 'Chassis_Frame';
  addMesh(
    chassisG,
    createBeveledPanel(0.46, 0.44, cfg.lengthM * 0.72, 0.04, 0.02, 2),
    p.mat_powder_steel,
    [0, 0.18, -0.18]
  );
  // Heavy front steering axle beam + rear differential trumpet housings
  addMesh(
    chassisG,
    new THREE.CylinderGeometry(0.055, 0.055, trackHalfW * 1.72, 12),
    p.mat_powder_steel,
    [0, -0.08, frontZ],
    [0, 0, Math.PI * 0.5]
  );
  addMesh(
    chassisG,
    new THREE.CylinderGeometry(0.11, 0.085, trackHalfW * 1.76, 14),
    p.mat_powder_steel,
    [0, 0.02, rearZ],
    [0, 0, Math.PI * 0.5]
  );
  // Front cast-iron suitcase ballast weights
  for (let w = -2; w <= 2; w++) {
    addMesh(
      chassisG,
      createBeveledPanel(0.085, 0.28, 0.24, 0.02, 0.01, 1),
      p.mat_powder_steel,
      [w * 0.1, 0.24, noseZ - 0.18]
    );
  }
  root.add(chassisG);

  // 2. Sculpted Tapered Lofted Tractor Engine Bonnet + Slotted Grille + Vertical Exhaust Stack
  const hoodGeo = createLoftedShell(
    [
      { z: noseZ, yBottom: 0.34, yTop: 0.94, halfWidthBottom: 0.28, halfWidthTop: 0.24, crownHeight: 0.06, tumblehome: 0.03 },
      { z: noseZ + 0.45, yBottom: 0.34, yTop: 1.0, halfWidthBottom: 0.32, halfWidthTop: 0.28, crownHeight: 0.065, tumblehome: 0.035 },
      { z: cowlZ + 0.06, yBottom: 0.36, yTop: 1.04, halfWidthBottom: 0.38, halfWidthTop: 0.34, crownHeight: 0.06, tumblehome: 0.03 },
    ],
    18,
    true
  );
  addMesh(root, hoodGeo, p.mat_body_paint, [0, 0, 0], [0, 0, 0], 'Bonnet_Hood');

  // Tractor front radiator mesh + side louvered intake screens
  addMesh(
    root,
    createBeveledPanel(0.42, 0.44, 0.06, 0.04, 0.012, 2),
    p.mat_grille_mesh,
    [0, 0.66, noseZ - 0.02],
    [0, 0, 0],
    'Grille_Assembly'
  );
  for (const sx of [-1, 1]) {
    addMesh(
      root,
      createBeveledPanel(0.03, 0.24, 0.62, 0.02, 0.008, 1),
      p.mat_grille_mesh,
      [sx * 0.33, 0.72, (noseZ + cowlZ) * 0.5]
    );
  }
  // Vertical diesel muffler stack + rain flapper cap + air pre-cleaner mushroom
  addMesh(
    root,
    new THREE.CylinderGeometry(0.058, 0.052, 0.48, 12),
    p.mat_powder_steel,
    [-0.36, 1.18, noseZ + 0.65]
  );
  addMesh(
    root,
    new THREE.CylinderGeometry(0.028, 0.028, 0.96, 10),
    p.mat_powder_steel,
    [-0.36, 1.48, noseZ + 0.65]
  );
  addMesh(
    root,
    new THREE.CylinderGeometry(0.08, 0.06, 0.14, 12),
    p.mat_powder_steel,
    [0.34, 1.24, noseZ + 0.45]
  );

  // Outboard stalk-mounted round tractor headlamps
  const hlG = new THREE.Group();
  hlG.name = 'Headlights_Assembly';
  for (const [sx, side] of [
    [-1, 'left'],
    [1, 'right'],
  ] as Array<[number, 'left' | 'right']>) {
    addMesh(
      hlG,
      new THREE.CylinderGeometry(0.018, 0.018, 0.24, 8),
      p.mat_powder_steel,
      [sx * 0.38, 0.68, noseZ + 0.14],
      [0, 0, Math.PI * 0.5]
    );
    const hl = buildMultiElementHeadlight(p, side, 0.105, 'round');
    hl.position.set(sx * 0.5, 0.68, noseZ + 0.08);
    hlG.add(hl);
  }
  root.add(hlG);

  // 3. Curved Wrap-Around Rear Tractor Mudguards, Operator Floor Deck & ROPS Canopy Frame
  const bodyG = new THREE.Group();
  bodyG.name = 'Body_Shell';
  for (const sx of [-1, 1]) {
    // Sweeping curved steel mudguard arching over oversized rear agricultural wheel
    const rearFender = buildArchedFenderFlare(
      p,
      sx as -1 | 1,
      cfg.wheelRadius * 1.25,
      0.38,
      0.06,
      false,
      true
    );
    rearFender.position.set(sx * 0.58, 0.08, rearZ);
    bodyG.add(rearFender);
    // Grab handle + fender work light
    addMesh(
      bodyG,
      new THREE.BoxGeometry(0.08, 0.06, 0.05),
      sx < 0 ? p.mat_ind_l : p.mat_ind_r,
      [sx * 0.78, 0.88, rearZ - 0.16]
    );
  }

  // Heavy ROPS rollbar safety frame + corrugated steel sun canopy roof
  const canopyY = 1.88;
  for (const sx of [-1, 1]) {
    addBentTube(
      bodyG,
      [
        [sx * 0.56, 0.78, rearZ - 0.1],
        [sx * 0.56, canopyY, rearZ - 0.12],
        [sx * 0.56, canopyY, cowlZ + 0.1],
      ],
      0.036,
      p.mat_powder_steel,
      12,
      8
    );
  }
  addMesh(
    bodyG,
    createBeveledPanel(1.36, 0.065, Math.abs(rearZ - cowlZ) + 0.35, 0.06, 0.02, 2),
    p.mat_body_paint,
    [0, canopyY + 0.04, (cowlZ + rearZ) * 0.5]
  );

  // Rear 3-Point Hydraulic Hitch (Kuttanad Tractor) OR Tipping Steel Agri Dump Bed (Thrissur Hauler)
  if (isHauler) {
    const dumpZ = rearZ + 0.18;
    addMesh(
      bodyG,
      createBeveledPanel(1.56, 0.52, 1.28, 0.03, 0.016, 2),
      p.mat_powder_steel,
      [0, 0.96, dumpZ]
    );
    addMesh(
      bodyG,
      createBeveledPanel(1.48, 0.06, 1.2, 0.02, 0.01, 1),
      p.mat_wood_deck,
      [0, 0.74, dumpZ]
    );
  } else {
    // Authentic rear 3-point hydraulic hitch arms + PTO shaft + drawbar
    for (const sx of [-0.34, 0.34]) {
      addMesh(
        bodyG,
        new THREE.BoxGeometry(0.055, 0.075, 0.62),
        p.mat_powder_steel,
        [sx, 0.08, rearZ + 0.44],
        [-0.14, 0, 0]
      );
      addMesh(
        bodyG,
        new THREE.CylinderGeometry(0.026, 0.026, 0.52, 8),
        p.mat_brushed_metal,
        [sx, 0.36, rearZ + 0.32],
        [0.24, 0, 0]
      );
    }
    addMesh(
      bodyG,
      new THREE.BoxGeometry(0.18, 0.06, 0.5),
      p.mat_safety_yellow,
      [0, -0.02, rearZ + 0.42]
    );
  }

  // Front & Rear Kerala agricultural number plates + rear work taillights
  addMesh(
    bodyG,
    new THREE.BoxGeometry(0.42, 0.1, 0.016),
    p.mat_plate,
    [0, 0.24, noseZ - 0.31],
    [0, Math.PI, 0]
  );
  addMesh(
    bodyG,
    new THREE.BoxGeometry(0.42, 0.1, 0.016),
    p.mat_plate,
    [0, 0.68, tailZ + 0.08]
  );
  for (const [sx, side] of [
    [-1, 'left'],
    [1, 'right'],
  ] as Array<[number, 'left' | 'right']>) {
    const tl = buildMultiChamberTaillight(p, side, 0.12, 0.18);
    tl.position.set(sx * 0.62, 0.72, rearZ + 0.48);
    bodyG.add(tl);
  }

  root.add(bodyG);
  root.add(buildDamageScratchesNode(p, 0.5, noseZ));
  return root;
}

// ============================================================================
// DISPATCHER & GLB BINARY EXPORTER
// ============================================================================
function buildVehicleScene(cfg: VehicleConfig): THREE.Group {
  const palette = createExportMaterialPalette(cfg.defaultPaintHex);
  switch (cfg.collectionGroup) {
    case 'classic_jeeps':
      return buildClassicJeep(cfg, palette);
    case 'modified_cars':
      return buildModifiedCar(cfg, palette);
    case 'bikes':
      return buildMotorcycle(cfg, palette);
    case 'pickup_trucks':
      return buildPickupTruck(cfg, palette);
    case 'heavy_trucks':
      return buildHeavyTruck(cfg, palette);
    case 'farm_vehicles':
      return buildFarmVehicle(cfg, palette);
    default:
      return buildClassicJeep(cfg, palette);
  }
}

const ARTICULATED_GROUP_NAMES = new Set([
  'Bumpers_Front',
  'Body_Damage_Scratches',
  'Door_Window_Left',
  'Door_Window_Right',
  'Roof_Cargo_Optional',
  'Bullbar_Aux_Spots',
  'Bike_Fork_Steer',
  'Bike_Wheel_Front',
  'Bike_Wheel_Rear',
]);

function normalizeGeometryForMerge(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  const count = g.attributes.position.count;
  if (!g.attributes.uv) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  // Keep only position, normal, uv so mergeGeometries never rejects mismatched optional attributes
  for (const attr of Object.keys(g.attributes)) {
    if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') {
      g.deleteAttribute(attr);
    }
  }
  return g;
}

/**
 * Recursively batches meshes by material name inside each articulated pivot group,
 * cutting WebGL draw calls by ~8x while preserving every animated/toggled sub-node pivot.
 */
function batchGroupByMaterial(sourceGroup: THREE.Group): THREE.Group {
  sourceGroup.updateMatrixWorld(true);
  const invGroupMatrix = sourceGroup.matrixWorld.clone().invert();

  const out = new THREE.Group();
  out.name = sourceGroup.name;
  out.position.copy(sourceGroup.position);
  out.quaternion.copy(sourceGroup.quaternion);
  out.scale.copy(sourceGroup.scale);

  const buckets = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
  const childArticulatedGroups: THREE.Group[] = [];

  const collect = (node: THREE.Object3D, isRoot: boolean) => {
    if (!isRoot && ARTICULATED_GROUP_NAMES.has(node.name)) {
      // Preserve articulated group with its exact transform relative to sourceGroup
      const clonedSub = batchGroupByMaterial(node as THREE.Group);
      const relMat = invGroupMatrix.clone().multiply(node.matrixWorld);
      relMat.decompose(clonedSub.position, clonedSub.quaternion, clonedSub.scale);
      childArticulatedGroups.push(clonedSub);
      return;
    }

    if ((node as THREE.Mesh).isMesh) {
      const mesh = node as THREE.Mesh;
      const mat = mesh.material as THREE.Material;
      const key = mat.name || mat.uuid;
      const relMat = invGroupMatrix.clone().multiply(mesh.matrixWorld);
      const baked = normalizeGeometryForMerge(mesh.geometry);
      baked.applyMatrix4(relMat);

      let entry = buckets.get(key);
      if (!entry) {
        entry = { mat, geos: [] };
        buckets.set(key, entry);
      }
      entry.geos.push(baked);
      return;
    }

    for (const child of node.children) {
      collect(child, false);
    }
  };

  collect(sourceGroup, true);

  for (const [matName, bucket] of buckets) {
    if (bucket.geos.length === 0) continue;
    const mergedRaw =
      bucket.geos.length === 1 ? bucket.geos[0] : mergeGeometries(bucket.geos, false);
    if (!mergedRaw) continue;
    const merged = mergeVertices(mergedRaw, 1e-4);
    const mesh = new THREE.Mesh(merged, bucket.mat);
    mesh.name = `${out.name || 'Part'}_${matName}`;
    out.add(mesh);
  }

  for (const sub of childArticulatedGroups) {
    out.add(sub);
  }

  return out;
}

function countTriangles(root: THREE.Object3D): { triangles: number; meshes: number } {
  let triangles = 0;
  let meshes = 0;
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      meshes++;
      const geo = (obj as THREE.Mesh).geometry;
      if (geo.index) triangles += geo.index.count / 3;
      else if (geo.attributes.position) triangles += geo.attributes.position.count / 3;
    }
  });
  return { triangles: Math.round(triangles), meshes };
}

async function main(): Promise<void> {
  const outDir = path.resolve(process.cwd(), 'public/models/vehicles');
  fs.mkdirSync(outDir, { recursive: true });

  const exporter = new GLTFExporter();
  const report: Array<{
    id: string;
    name: string;
    group: string;
    triangles: number;
    meshes: number;
    sizeKb: number;
  }> = [];

  for (const cfg of VEHICLE_CATALOG) {
    const scene = new THREE.Scene();
    const rawGroup = buildVehicleScene(cfg);
    const vehicleGroup = batchGroupByMaterial(rawGroup);
    scene.add(vehicleGroup);
    scene.updateMatrixWorld(true);

    const stats = countTriangles(vehicleGroup);
    const glbBuffer = (await exporter.parseAsync(scene, {
      binary: true,
      onlyVisible: true,
    })) as ArrayBuffer;

    const outPath = path.join(outDir, `${cfg.id}.glb`);
    const buf = Buffer.from(glbBuffer);
    fs.writeFileSync(outPath, buf);

    // Verify valid GLB magic header ('glTF' = 0x46546C67)
    const magic = buf.subarray(0, 4).toString('ascii');
    if (magic !== 'glTF') {
      throw new Error(`Invalid GLB header "${magic}" written for ${cfg.id}`);
    }

    const sizeKb = Math.round((buf.byteLength / 1024) * 10) / 10;
    report.push({
      id: cfg.id,
      name: cfg.name,
      group: cfg.collectionGroup,
      triangles: stats.triangles,
      meshes: stats.meshes,
      sizeKb,
    });
  }

  console.log(`\nExported ${report.length} batched production GLB vehicle assets to ${outDir}:`);
  console.table(report);
}

main().catch((err) => {
  console.error('Failed to build vehicle GLB assets:', err);
  process.exit(1);
});
