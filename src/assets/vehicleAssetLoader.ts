import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {
  getAutomotivePbrLibrary,
  getLicensePlateTexture,
} from './automotivePbrTextures';
import {
  getVehicleAssetEntry,
  type VehicleAssetManifestEntry,
} from './vehicleAssetManifest';

export interface VehicleAssetDiagnostic {
  vehicleId: string;
  glbUrl: string;
  status: 'idle' | 'loading' | 'loaded' | 'error';
  loadTimeMs: number;
  triangleCount: number;
  meshCount: number;
  nodeNames: string[];
  errorMessage: string | null;
}

export interface PreparedVehicleRig {
  root: THREE.Group;
  paintMaterials: THREE.MeshPhysicalMaterial[];
  accentMaterials: THREE.MeshPhysicalMaterial[];
  rimSpokeMaterials: THREE.MeshStandardMaterial[];
  rimBeadlockMaterials: THREE.MeshStandardMaterial[];
  frontBumperNode: THREE.Object3D | null;
  damageOverlayNode: THREE.Object3D | null;
  leftWindowNode: THREE.Object3D | null;
  rightWindowNode: THREE.Object3D | null;
  roofCargoNode: THREE.Object3D | null;
  auxBullbarNode: THREE.Object3D | null;
  bikeForkNode: THREE.Object3D | null;
  bikeFrontWheelNode: THREE.Object3D | null;
  bikeRearWheelNode: THREE.Object3D | null;
  triangleCount: number;
  meshCount: number;
  dispose: () => void;
}

export interface PrepareVehicleMaterialBindings {
  paintHex: string;
  paintRoughness: number;
  paintMetalness: number;
  decalHex: string;
  rimSpokeHex: string;
  rimBeadlockHex: string;
  leftHeadlightMat: THREE.MeshStandardMaterial;
  rightHeadlightMat: THREE.MeshStandardMaterial;
  roofBarMat: THREE.MeshStandardMaterial;
  brakeLightMat: THREE.MeshStandardMaterial;
  reverseLightMat: THREE.MeshStandardMaterial;
  leftIndicatorMat: THREE.MeshStandardMaterial;
  rightIndicatorMat: THREE.MeshStandardMaterial;
  leftBeamMat?: THREE.MeshBasicMaterial;
  rightBeamMat?: THREE.MeshBasicMaterial;
}

interface CachedTemplate {
  scene: THREE.Group;
  triangleCount: number;
  meshCount: number;
  nodeNames: string[];
  loadTimeMs: number;
}

function countSceneStats(root: THREE.Object3D): {
  triangleCount: number;
  meshCount: number;
  nodeNames: string[];
} {
  let triangleCount = 0;
  let meshCount = 0;
  const nodeNames: string[] = [];

  root.traverse((obj) => {
    if (obj.name) nodeNames.push(obj.name);
    if ((obj as THREE.Mesh).isMesh) {
      meshCount++;
      const geo = (obj as THREE.Mesh).geometry;
      if (geo) {
        if (geo.index) triangleCount += geo.index.count / 3;
        else if (geo.attributes.position) triangleCount += geo.attributes.position.count / 3;
      }
    }
  });

  return {
    triangleCount: Math.round(triangleCount),
    meshCount,
    nodeNames,
  };
}

/**
 * Reusable GLTF/GLB Vehicle Asset Loading Pipeline:
 * - Supports standard GLB, Draco-compressed GLB, and Meshopt-compressed GLB
 * - Lazy-loads vehicles strictly on demand (never loads all 25 high-detail models at once)
 * - In-memory template cache (instant second selection in Garage / Gameplay)
 * - Tracks explicit load diagnostics & surfaces errors cleanly (never silently hides missing assets)
 */
class VehicleAssetLoaderService {
  private loader: GLTFLoader;
  private templateCache = new Map<string, CachedTemplate>();
  private inflight = new Map<string, Promise<CachedTemplate>>();
  private diagnostics = new Map<string, VehicleAssetDiagnostic>();
  private listeners = new Set<() => void>();

  constructor() {
    this.loader = new GLTFLoader();

    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
    this.loader.setDRACOLoader(dracoLoader);
    this.loader.setMeshoptDecoder(MeshoptDecoder);
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    this.listeners.forEach((fn) => fn());
  }

  public getDiagnostic(vehicleId: string): VehicleAssetDiagnostic {
    const entry = getVehicleAssetEntry(vehicleId);
    return (
      this.diagnostics.get(vehicleId) ?? {
        vehicleId,
        glbUrl: entry.glbUrl,
        status: 'idle',
        loadTimeMs: 0,
        triangleCount: 0,
        meshCount: 0,
        nodeNames: [],
        errorMessage: null,
      }
    );
  }

  public getAllDiagnostics(): VehicleAssetDiagnostic[] {
    return Array.from(this.diagnostics.values());
  }

  public async loadVehicleTemplate(vehicleId: string): Promise<CachedTemplate> {
    const cached = this.templateCache.get(vehicleId);
    if (cached) return cached;

    const existing = this.inflight.get(vehicleId);
    if (existing) return existing;

    const entry: VehicleAssetManifestEntry = getVehicleAssetEntry(vehicleId);
    const startMs = performance.now();

    this.diagnostics.set(vehicleId, {
      vehicleId,
      glbUrl: entry.glbUrl,
      status: 'loading',
      loadTimeMs: 0,
      triangleCount: 0,
      meshCount: 0,
      nodeNames: [],
      errorMessage: null,
    });
    this.emit();

    const promise = new Promise<CachedTemplate>((resolve, reject) => {
      this.loader.load(
        entry.glbUrl,
        (gltf) => {
          const loadTimeMs = Math.round(performance.now() - startMs);
          const stats = countSceneStats(gltf.scene);

          const tpl: CachedTemplate = {
            scene: gltf.scene,
            triangleCount: stats.triangleCount,
            meshCount: stats.meshCount,
            nodeNames: stats.nodeNames,
            loadTimeMs,
          };

          this.templateCache.set(vehicleId, tpl);
          this.inflight.delete(vehicleId);
          this.diagnostics.set(vehicleId, {
            vehicleId,
            glbUrl: entry.glbUrl,
            status: 'loaded',
            loadTimeMs,
            triangleCount: stats.triangleCount,
            meshCount: stats.meshCount,
            nodeNames: stats.nodeNames,
            errorMessage: null,
          });
          this.emit();
          resolve(tpl);
        },
        undefined,
        (err) => {
          const msg = err instanceof Error ? err.message : String(err);
          console.error(`[MUDLANDS VehicleAssetLoader] Failed to load GLB "${entry.glbUrl}":`, err);
          this.inflight.delete(vehicleId);
          this.diagnostics.set(vehicleId, {
            vehicleId,
            glbUrl: entry.glbUrl,
            status: 'error',
            loadTimeMs: Math.round(performance.now() - startMs),
            triangleCount: 0,
            meshCount: 0,
            nodeNames: [],
            errorMessage: msg,
          });
          this.emit();
          reject(err);
        }
      );
    });

    this.inflight.set(vehicleId, promise);
    return promise;
  }

  /**
   * Clones a cached GLB template and wires live automotive PBR clearcoat, normal/roughness maps,
   * dynamic headlights/taillights/indicators, license plates, and articulated part handles.
   */
  public prepareInstance(
    vehicleId: string,
    template: CachedTemplate,
    bindings: PrepareVehicleMaterialBindings
  ): PreparedVehicleRig {
    const root = template.scene.clone(true);
    const entry = getVehicleAssetEntry(vehicleId);
    const pbr = getAutomotivePbrLibrary();
    const plateTex = getLicensePlateTexture(entry.plateCode, entry.commercialPlate);

    const ownedMaterials: THREE.Material[] = [];
    const paintMaterials: THREE.MeshPhysicalMaterial[] = [];
    const accentMaterials: THREE.MeshPhysicalMaterial[] = [];
    const rimSpokeMaterials: THREE.MeshStandardMaterial[] = [];
    const rimBeadlockMaterials: THREE.MeshStandardMaterial[] = [];

    // Shared calibrated instance PBR materials (batched for minimal WebGL state changes!)
    const bodyPaintMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(bindings.paintHex),
      roughness: bindings.paintRoughness,
      metalness: bindings.paintMetalness,
      clearcoat: 0.94,
      clearcoatRoughness: 0.09,
      normalMap: pbr.paintFlakeNormalMap,
      normalScale: new THREE.Vector2(0.12, 0.12),
      roughnessMap: pbr.paintFlakeRoughnessMap,
      envMapIntensity: 1.25,
    });
    paintMaterials.push(bodyPaintMat);
    ownedMaterials.push(bodyPaintMat);

    const accentMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(bindings.decalHex),
      roughness: 0.28,
      metalness: 0.22,
      clearcoat: 0.72,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.1,
    });
    accentMaterials.push(accentMat);
    ownedMaterials.push(accentMat);

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#6b8fa3'),
      roughness: 0.05,
      metalness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      envMapIntensity: 1.5,
    });
    ownedMaterials.push(glassMat);

    const darkGlassMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#0c141d'),
      roughness: 0.06,
      metalness: 0.25,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: 0.72,
      envMapIntensity: 1.6,
    });
    ownedMaterials.push(darkGlassMat);

    const chromeMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#eef2f6'),
      roughness: 0.07,
      metalness: 0.98,
      envMapIntensity: 1.5,
    });
    ownedMaterials.push(chromeMat);

    const brushedMetalMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#9ca3af'),
      roughness: 0.3,
      metalness: 0.88,
      normalMap: pbr.metalBrushedNormalMap,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughnessMap: pbr.metalBrushedRoughnessMap,
      envMapIntensity: 1.2,
    });
    ownedMaterials.push(brushedMetalMat);

    const powderSteelMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#191d24'),
      roughness: 0.48,
      metalness: 0.78,
      normalMap: pbr.metalBrushedNormalMap,
      normalScale: new THREE.Vector2(0.22, 0.22),
      envMapIntensity: 1.0,
    });
    ownedMaterials.push(powderSteelMat);

    const mattePlasticMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#14171c'),
      roughness: 0.84,
      metalness: 0.1,
    });
    ownedMaterials.push(mattePlasticMat);

    const rubberMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#101216'),
      roughness: 0.94,
      metalness: 0.04,
    });
    ownedMaterials.push(rubberMat);

    const tireMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      map: pbr.tireAlbedoMap,
      normalMap: pbr.tireNormalMap,
      normalScale: new THREE.Vector2(1.4, 1.4),
      roughnessMap: pbr.tireRoughnessMap,
      roughness: 0.92,
      metalness: 0.04,
    });
    ownedMaterials.push(tireMat);

    const grilleMeshMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      map: pbr.grilleAlbedoMap,
      normalMap: pbr.grilleNormalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughness: 0.52,
      metalness: 0.55,
    });
    ownedMaterials.push(grilleMeshMat);

    const carbonMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#ffffff'),
      map: pbr.carbonAlbedoMap,
      normalMap: pbr.carbonNormalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughness: 0.34,
      metalness: 0.25,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
    });
    ownedMaterials.push(carbonMat);

    const woodDeckMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      map: pbr.woodDeckAlbedoMap,
      normalMap: pbr.woodDeckNormalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughness: 0.84,
      metalness: 0.04,
    });
    ownedMaterials.push(woodDeckMat);

    const plateMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#ffffff'),
      map: plateTex,
      roughness: 0.32,
      metalness: 0.3,
    });
    ownedMaterials.push(plateMat);

    const mirrorGlassMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#dbeafe'),
      roughness: 0.03,
      metalness: 0.98,
      envMapIntensity: 1.8,
    });
    ownedMaterials.push(mirrorGlassMat);

    const leatherTanMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#6b3b1e'),
      roughness: 0.82,
      metalness: 0.06,
    });
    ownedMaterials.push(leatherTanMat);

    const rimSpokeMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(bindings.rimSpokeHex),
      roughness: 0.22,
      metalness: 0.9,
      envMapIntensity: 1.35,
    });
    rimSpokeMaterials.push(rimSpokeMat);
    ownedMaterials.push(rimSpokeMat);

    const rimBeadlockMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(bindings.rimBeadlockHex),
      roughness: 0.3,
      metalness: 0.72,
      envMapIntensity: 1.2,
    });
    rimBeadlockMaterials.push(rimBeadlockMat);
    ownedMaterials.push(rimBeadlockMat);

    const reflectorBowlMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#e2e8f0'),
      roughness: 0.08,
      metalness: 0.96,
      envMapIntensity: 1.6,
    });
    ownedMaterials.push(reflectorBowlMat);

    const lensGlassMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#ffffff'),
      roughness: 0.04,
      metalness: 0.05,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    ownedMaterials.push(lensGlassMat);

    const jerryRedMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#b91c1c'),
      roughness: 0.42,
      metalness: 0.3,
    });
    ownedMaterials.push(jerryRedMat);

    const safetyYellowMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#eab308'),
      roughness: 0.35,
      metalness: 0.3,
    });
    ownedMaterials.push(safetyYellowMat);

    const amberMarkerMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#f59e0b'),
      emissive: new THREE.Color('#f59e0b'),
      emissiveIntensity: 1.4,
      roughness: 0.2,
    });
    ownedMaterials.push(amberMarkerMat);

    const solarPanelMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#0f1c38'),
      roughness: 0.14,
      metalness: 0.65,
      clearcoat: 0.9,
      clearcoatRoughness: 0.1,
    });
    ownedMaterials.push(solarPanelMat);

    const containerWallMat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#e2e8f0'),
      roughness: 0.38,
      metalness: 0.42,
      clearcoat: 0.45,
    });
    ownedMaterials.push(containerWallMat);

    const goldForkMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#d97706'),
      roughness: 0.22,
      metalness: 0.9,
    });
    ownedMaterials.push(goldForkMat);

    const materialLookup: Record<string, THREE.Material> = {
      mat_body_paint: bodyPaintMat,
      mat_accent: accentMat,
      mat_glass: glassMat,
      mat_dark_glass: darkGlassMat,
      mat_chrome: chromeMat,
      mat_brushed_metal: brushedMetalMat,
      mat_powder_steel: powderSteelMat,
      mat_matte_plastic: mattePlasticMat,
      mat_rubber: rubberMat,
      mat_tire: tireMat,
      mat_grille_mesh: grilleMeshMat,
      mat_carbon: carbonMat,
      mat_wood_deck: woodDeckMat,
      mat_plate: plateMat,
      mat_mirror_glass: mirrorGlassMat,
      mat_leather_tan: leatherTanMat,
      mat_rim_spoke: rimSpokeMat,
      mat_rim_beadlock: rimBeadlockMat,
      mat_reflector: reflectorBowlMat,
      mat_lens_glass: lensGlassMat,
      mat_jerry_red: jerryRedMat,
      mat_safety_yellow: safetyYellowMat,
      mat_amber_marker: amberMarkerMat,
      mat_solar_panel: solarPanelMat,
      mat_container_wall: containerWallMat,
      mat_gold_fork: goldForkMat,
      mat_headlight_l: bindings.leftHeadlightMat,
      mat_headlight_r: bindings.rightHeadlightMat,
      mat_roof_bar: bindings.roofBarMat,
      mat_brake: bindings.brakeLightMat,
      mat_reverse: bindings.reverseLightMat,
      mat_ind_l: bindings.leftIndicatorMat,
      mat_ind_r: bindings.rightIndicatorMat,
    };

    let frontBumperNode: THREE.Object3D | null = null;
    let damageOverlayNode: THREE.Object3D | null = null;
    let leftWindowNode: THREE.Object3D | null = null;
    let rightWindowNode: THREE.Object3D | null = null;
    let roofCargoNode: THREE.Object3D | null = null;
    let auxBullbarNode: THREE.Object3D | null = null;
    let bikeForkNode: THREE.Object3D | null = null;
    let bikeFrontWheelNode: THREE.Object3D | null = null;
    let bikeRearWheelNode: THREE.Object3D | null = null;

    root.traverse((obj) => {
      if (obj.name === 'Bumpers_Front') frontBumperNode = obj;
      else if (obj.name === 'Body_Damage_Scratches') damageOverlayNode = obj;
      else if (obj.name === 'Door_Window_Left') leftWindowNode = obj;
      else if (obj.name === 'Door_Window_Right') rightWindowNode = obj;
      else if (obj.name === 'Roof_Cargo_Optional') roofCargoNode = obj;
      else if (obj.name === 'Bullbar_Aux_Spots') auxBullbarNode = obj;
      else if (obj.name === 'Bike_Fork_Steer') bikeForkNode = obj;
      else if (obj.name === 'Bike_Wheel_Front') bikeFrontWheelNode = obj;
      else if (obj.name === 'Bike_Wheel_Rear') bikeRearWheelNode = obj;

      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const origMat = mesh.material as THREE.Material | undefined;
        const matName = origMat?.name ?? '';

        if (matName && materialLookup[matName]) {
          mesh.material = materialLookup[matName];
        } else if (origMat && 'clone' in origMat) {
          const cloned = origMat.clone();
          ownedMaterials.push(cloned);
          mesh.material = cloned;
        }

        const isTransparent =
          matName === 'mat_glass' ||
          matName === 'mat_dark_glass' ||
          matName === 'mat_lens_glass';
        mesh.castShadow = !isTransparent;
        mesh.receiveShadow = !isTransparent;
        if (isTransparent) {
          mesh.renderOrder = 3;
        }
      }
    });

    if (damageOverlayNode) {
      (damageOverlayNode as THREE.Object3D).visible = false;
    }

    return {
      root,
      paintMaterials,
      accentMaterials,
      rimSpokeMaterials,
      rimBeadlockMaterials,
      frontBumperNode,
      damageOverlayNode,
      leftWindowNode,
      rightWindowNode,
      roofCargoNode,
      auxBullbarNode,
      bikeForkNode,
      bikeFrontWheelNode,
      bikeRearWheelNode,
      triangleCount: template.triangleCount,
      meshCount: template.meshCount,
      dispose: () => {
        ownedMaterials.forEach((m) => m.dispose());
      },
    };
  }
}

export const vehicleAssetLoader = new VehicleAssetLoaderService();
