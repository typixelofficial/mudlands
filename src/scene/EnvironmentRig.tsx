import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { useGameStore } from '../store/useGameStore';
import { soundEngine } from '../audio/soundEngine';
import { detectSoftwareGl } from './detectSoftwareGl';
import { getGraphicsPreset, perfMonitor } from './graphicsConfig';
import { WEATHER_PROFILES, weatherRuntime } from '../world/weatherSystem';
import { createMistPlumeTexture } from '../world/textures';

interface EnvironmentRigProps {
  vehiclePosRef: React.MutableRefObject<THREE.Vector3>;
}

const SKY_VERTEX_SHADER = `
  varying vec3 vWorldDir;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

/**
 * Physically inspired Kerala Western Ghats Atmospheric Sky Dome:
 * - Smooth day / golden-hour sunrise-sunset / moonlit night scatter
 * - Multi-octave drifting monsoon cloud deck modulated by wind & cloud cover
 * - Warm sun-rim scattering & golden-hour atmospheric haze
 * - Subtle starfield on clear nights
 * - Instantaneous sheet-lightning cloud illumination during thunderstorms
 */
const SKY_FRAGMENT_SHADER = `
  uniform vec3 uTopColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uGroundColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uCloudColor;
  uniform float uSunVisibility;
  uniform float uCloudCover;
  uniform float uStarVisibility;
  uniform float uLightningFlash;
  uniform vec2 uCloudOffset;
  varying vec3 vWorldDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbmClouds(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      v += amp * noise(p);
      p = p * 2.04 + vec2(11.3, 7.1);
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = dir.y;
    vec3 sky = h >= 0.0
      ? mix(uHorizonColor, uTopColor, pow(clamp(h, 0.0, 1.0), 0.5))
      : mix(uHorizonColor, uGroundColor, pow(clamp(-h, 0.0, 1.0), 0.48));

    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    // Warm Rayleigh / Mie forward glow around low sun (golden-hour mist bloom)
    float sunGlow = pow(sunDot, 7.0) * 0.36 + pow(sunDot, 36.0) * 0.28 + pow(sunDot, 220.0) * 1.55;
    sky += uSunColor * sunGlow * uSunVisibility;

    // Night stars when sky is clear
    if (h > 0.08 && uStarVisibility > 0.02) {
      vec2 starUv = floor(dir.xz / (h + 0.25) * 115.0);
      float starRand = hash(starUv);
      float star = step(0.9965, starRand) * smoothstep(0.08, 0.35, h) * uStarVisibility;
      sky += vec3(0.85, 0.92, 1.0) * star * 0.95;
    }

    // Drifting Kerala monsoon / cumulus cloud deck
    if (h > 0.02) {
      vec2 cloudUv = dir.xz / (h + 0.17) * 1.32 + uCloudOffset;
      float n = fbmClouds(cloudUv);
      float n2 = fbmClouds(cloudUv * 1.85 - uCloudOffset * 0.45);
      float density = mix(n, n2, 0.35);
      float threshold = mix(0.64, 0.26, uCloudCover);
      float cloudAlpha = smoothstep(threshold, threshold + 0.3, density) * smoothstep(0.02, 0.2, h);

      // Cloud belly darkening + warm sun-edge silver lining
      vec3 litCloud = mix(uCloudColor * 0.62, uCloudColor * 1.06, clamp(density * 1.25, 0.0, 1.0));
      litCloud += uSunColor * pow(sunDot, 4.5) * 0.34 * uSunVisibility;
      // Sheet lightning glow inside storm clouds
      litCloud += vec3(0.76, 0.86, 1.0) * uLightningFlash * (0.45 + density * 0.85);
      sky = mix(sky, litCloud, cloudAlpha * mix(0.58, 0.95, uCloudCover));
    }

    // Overall brief sky lightning lift
    sky += vec3(0.55, 0.68, 0.92) * uLightningFlash * 0.38;

    gl_FragColor = vec4(sky, 1.0);
  }
`;

// Reusable zero-allocation scratch objects
const _sunDir = new THREE.Vector3();
const _topColor = new THREE.Color();
const _horizonColor = new THREE.Color();
const _sunColor = new THREE.Color();
const _cloudColor = new THREE.Color();
const _hemiSky = new THREE.Color();
const _hemiGround = new THREE.Color();
const _fogColor = new THREE.Color();
const _weatherTop = new THREE.Color();
const _weatherHorizon = new THREE.Color();
const _weatherFog = new THREE.Color();
const _mistTint = new THREE.Color();

const DAY_TOP = new THREE.Color('#235ea3');
const DAY_HORIZON = new THREE.Color('#c0dceb');
const DAWN_TOP = new THREE.Color('#354b6e');
const DAWN_HORIZON = new THREE.Color('#e6a56d');
const DUSK_TOP = new THREE.Color('#253152');
const DUSK_HORIZON = new THREE.Color('#d87846');
const NIGHT_TOP = new THREE.Color('#070d18');
const NIGHT_HORIZON = new THREE.Color('#131d2d');
const CLOUD_NIGHT = new THREE.Color('#1a2434');
const CLOUD_DAY = new THREE.Color('#eef4f9');
const CLOUD_GOLDEN = new THREE.Color('#ebaa74');
const HEMI_SKY_BRIGHT = new THREE.Color('#dcecf8');
const HEMI_GROUND_NIGHT = new THREE.Color('#201c16');
const HEMI_GROUND_DAY = new THREE.Color('#4d3c2b');
const LIGHTNING_COLOR = new THREE.Color('#d6e7ff');

const MAX_RAIN_COUNT = 1600;
const MAX_MIST_LAYERS = 9;

interface MistSheetSpec {
  angleRad: number;
  radiusM: number;
  heightOffsetM: number;
  widthM: number;
  heightM: number;
  driftSpeed: number;
}

const MIST_SHEETS: MistSheetSpec[] = [
  { angleRad: 0.2, radiusM: 56, heightOffsetM: 7, widthM: 92, heightM: 28, driftSpeed: 1.0 },
  { angleRad: 1.05, radiusM: 74, heightOffsetM: 12, widthM: 112, heightM: 32, driftSpeed: 0.78 },
  { angleRad: 1.9, radiusM: 64, heightOffsetM: 9, widthM: 96, heightM: 28, driftSpeed: 1.15 },
  { angleRad: 2.7, radiusM: 88, heightOffsetM: 15, widthM: 128, heightM: 36, driftSpeed: 0.65 },
  { angleRad: 3.5, radiusM: 58, heightOffsetM: 8, widthM: 90, heightM: 26, driftSpeed: 0.92 },
  { angleRad: 4.3, radiusM: 82, heightOffsetM: 14, widthM: 120, heightM: 34, driftSpeed: 0.85 },
  { angleRad: 5.1, radiusM: 68, heightOffsetM: 10, widthM: 104, heightM: 30, driftSpeed: 1.08 },
  { angleRad: 5.75, radiusM: 98, heightOffsetM: 18, widthM: 138, heightM: 40, driftSpeed: 0.58 },
  { angleRad: 0.62, radiusM: 115, heightOffsetM: 22, widthM: 156, heightM: 44, driftSpeed: 0.5 },
];

export function EnvironmentRig({ vehiclePosRef }: EnvironmentRigProps) {
  const { gl, scene, camera } = useThree();
  const isSoftwareGl = useMemo(() => detectSoftwareGl(), []);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);
  const preset = getGraphicsPreset(graphicsQuality);

  const dirLightRef = useRef<THREE.DirectionalLight>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight>(null);
  const skyMeshRef = useRef<THREE.Mesh>(null);
  const rainRef = useRef<THREE.LineSegments>(null);
  const mistGroupRef = useRef<THREE.Group>(null);
  const mistMeshRefs = useRef<Array<THREE.Mesh | null>>([]);

  // Studio PBR reflections via RoomEnvironment (zero external HDR 404s)
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.58;
    scene.fog = new THREE.FogExp2('#bad5e3', 0.0038);

    roomEnv.dispose();
    pmrem.dispose();

    return () => {
      envTarget.dispose();
      scene.environment = null;
    };
  }, [gl, scene]);

  const skyMaterial = useMemo(() => {
    return new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTopColor: { value: DAY_TOP.clone() },
        uHorizonColor: { value: DAY_HORIZON.clone() },
        uGroundColor: { value: new THREE.Color('#222d20') },
        uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3) },
        uSunColor: { value: new THREE.Color('#fff2d1') },
        uCloudColor: { value: new THREE.Color('#f1f5f9') },
        uSunVisibility: { value: 1.0 },
        uCloudCover: { value: 0.2 },
        uStarVisibility: { value: 0 },
        uLightningFlash: { value: 0 },
        uCloudOffset: { value: new THREE.Vector2(0, 0) },
      },
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
    });
  }, []);

  // Drifting Western Ghats valley & hillside mist sheets
  const { mistTexture, mistMaterial } = useMemo(() => {
    const tex = createMistPlumeTexture();
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      color: '#b8cddb',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: true,
    });
    return { mistTexture: tex, mistMaterial: mat };
  }, []);

  // 3D monsoon rain streaks around the camera (scaled smoothly from light drizzle -> heavy storm)
  const { rainGeo, rainMat, rainOffsets } = useMemo(() => {
    const positions = new Float32Array(MAX_RAIN_COUNT * 2 * 3);
    const offsets = new Float32Array(MAX_RAIN_COUNT * 3);
    for (let i = 0; i < MAX_RAIN_COUNT; i++) {
      offsets[i * 3] = (Math.random() - 0.5) * 48;
      offsets[i * 3 + 1] = Math.random() * 26;
      offsets[i * 3 + 2] = (Math.random() - 0.5) * 48;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: '#d4e2ee',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    return { rainGeo: geo, rainMat: mat, rainOffsets: offsets };
  }, []);

  useEffect(() => {
    return () => {
      skyMaterial.dispose();
      mistTexture.dispose();
      mistMaterial.dispose();
      rainGeo.dispose();
      rainMat.dispose();
    };
  }, [skyMaterial, mistTexture, mistMaterial, rainGeo, rainMat]);

  useFrame(({ clock }, delta) => {
    const state = useGameStore.getState();
    const dt = Math.min(delta, 0.05);
    const elapsed = clock.getElapsedTime();

    // Sample live real rendering performance metrics
    perfMonitor.recordFrame(delta, gl.info);

    // 1. Continuous Day & Night Cycle with configurable timeScale (0.5x .. 10x)
    if (state.autoTimeCycle && !state.isPaused) {
      // Base rate: 1x ≈ 1 full 24h day every ~16 minutes (0.025 hr/sec), scaled cleanly by timeScale
      const hoursPerSec = 0.045 * state.timeScale;
      state.setTimeOfDay(state.timeOfDay + dt * hoursPerSec);
    }

    const hour = useGameStore.getState().timeOfDay;

    // 2. Step dynamic 7-mode Kerala weather runtime (smooth transitions + lightning + delayed thunder)
    const wSnap = weatherRuntime.step({
      dt: state.isPaused ? 0 : dt,
      targetWeather: state.weather,
      autoWeatherCycle: state.autoWeatherCycle,
      timeOfDay: hour,
      onAutoWeatherChange: (next) => {
        useGameStore.getState().setWeather(next);
      },
      onThunderTrigger: (distanceM) => {
        soundEngine.triggerThunder(distanceM);
      },
    });
    const wProfile = WEATHER_PROFILES[wSnap.targetWeather];
    const activePreset = getGraphicsPreset(state.graphicsQuality);

    // 3. Sun elevation, golden-hour dawn/dusk bands & sky palette
    const sunAngle = ((hour - 6) / 24) * Math.PI * 2;
    const elevation = Math.sin(sunAngle);
    const azimuth = Math.cos(sunAngle);

    _sunDir.set(azimuth * 0.88, Math.max(-0.22, elevation), -0.46).normalize();

    const dayFactor = THREE.MathUtils.smoothstep(elevation, -0.06, 0.34);
    const isMorningSide = hour >= 4.5 && hour < 12;
    const goldenBand = Math.exp(-Math.pow((elevation - 0.06) / 0.16, 2));

    _topColor
      .copy(NIGHT_TOP)
      .lerp(DAY_TOP, dayFactor)
      .lerp(isMorningSide ? DAWN_TOP : DUSK_TOP, goldenBand * 0.62);
    _horizonColor
      .copy(NIGHT_HORIZON)
      .lerp(DAY_HORIZON, dayFactor)
      .lerp(isMorningSide ? DAWN_HORIZON : DUSK_HORIZON, goldenBand * 0.8);

    // Blend current weather sky tint smoothly
    const weatherBlend = THREE.MathUtils.clamp(
      (1 - wSnap.sunAttenuation) * 0.82 + wSnap.mistLayerOpacity * 0.25,
      0,
      0.92
    );
    const lightScale = 0.16 + 0.84 * dayFactor;
    _weatherTop.set(wProfile.skyZenithTint).multiplyScalar(lightScale);
    _weatherHorizon.set(wProfile.skyHorizonTint).multiplyScalar(lightScale);
    _weatherFog.set(wProfile.fogTint).multiplyScalar(lightScale);

    _topColor.lerp(_weatherTop, weatherBlend);
    _horizonColor.lerp(_weatherHorizon, weatherBlend);

    // Cloud color responds to day/night, golden hour, and heavy rain gloom
    _cloudColor
      .copy(CLOUD_NIGHT)
      .lerp(CLOUD_DAY, dayFactor)
      .lerp(CLOUD_GOLDEN, goldenBand * (1 - wSnap.rainIntensity * 0.75) * 0.68);
    const stormDarken = 1 - wSnap.rainIntensity * 0.44 - (wSnap.targetWeather === 'thunderstorm' ? 0.14 : 0);
    _cloudColor.multiplyScalar(Math.max(0.32, stormDarken));

    skyMaterial.uniforms.uTopColor.value.copy(_topColor);
    skyMaterial.uniforms.uHorizonColor.value.copy(_horizonColor);
    skyMaterial.uniforms.uSunDir.value.copy(_sunDir);
    _sunColor.set('#fff4d8').lerp(isMorningSide ? DAWN_HORIZON : DUSK_HORIZON, goldenBand * 0.72);
    skyMaterial.uniforms.uSunColor.value.copy(_sunColor);
    skyMaterial.uniforms.uCloudColor.value.copy(_cloudColor);
    skyMaterial.uniforms.uCloudCover.value = wSnap.cloudCover;
    skyMaterial.uniforms.uCloudOffset.value.set(wSnap.cloudDriftX * 0.015, wSnap.cloudDriftZ * 0.015);
    skyMaterial.uniforms.uSunVisibility.value =
      THREE.MathUtils.clamp((elevation + 0.08) * 3.4, 0, 1) * wSnap.sunAttenuation;
    skyMaterial.uniforms.uStarVisibility.value =
      (1 - dayFactor) * THREE.MathUtils.clamp(1 - wSnap.cloudCover * 1.25, 0, 1);
    skyMaterial.uniforms.uLightningFlash.value = wSnap.lightningFlash;

    if (skyMeshRef.current) {
      skyMeshRef.current.position.copy(camera.position);
    }

    // 4. Atmospheric perspective & exponential distance fog synchronized to sky horizon
    if (scene.fog instanceof THREE.FogExp2) {
      _fogColor.copy(_horizonColor).lerp(_weatherFog, 0.45);
      if (wSnap.lightningFlash > 0.02) {
        _fogColor.lerp(LIGHTNING_COLOR, wSnap.lightningFlash * 0.45);
      }
      scene.fog.color.copy(_fogColor);
      const nightFogBoost = (1 - dayFactor) * 0.0024;
      scene.fog.density = wSnap.fogDensity + nightFogBoost;
    }

    // 5. Key Directional Sun / Moon Light + Lightning Flash Boost
    const dirLight = dirLightRef.current;
    if (dirLight) {
      const vp = vehiclePosRef.current;
      const lightElev = Math.max(0.24, Math.abs(elevation));
      dirLight.position.set(
        vp.x + _sunDir.x * 74,
        vp.y + lightElev * 78,
        vp.z + _sunDir.z * 74
      );
      dirLight.target.position.set(vp.x, vp.y, vp.z);
      dirLight.target.updateMatrixWorld();

      if (wSnap.lightningFlash > 0.05) {
        dirLight.color.copy(_sunColor).lerp(LIGHTNING_COLOR, wSnap.lightningFlash * 0.85);
        dirLight.intensity =
          (0.45 + dayFactor * 2.2) * wSnap.sunAttenuation + wSnap.lightningFlash * 3.2;
      } else if (dayFactor > 0.08) {
        dirLight.color.copy(_sunColor);
        // Slightly stronger warm golden-hour key light so shadows & wet reflections pop
        dirLight.intensity = (0.55 + dayFactor * 2.25) * wSnap.sunAttenuation;
      } else {
        dirLight.color.set('#7ea2d6');
        dirLight.intensity = 0.42 * wSnap.ambientMultiplier;
      }
    }

    // 6. Hemisphere Ambient Fill & PMREM Environment Reflections
    const hemi = hemiLightRef.current;
    if (hemi) {
      _hemiSky.copy(_topColor).lerp(HEMI_SKY_BRIGHT, dayFactor * 0.42);
      if (wSnap.lightningFlash > 0.04) {
        _hemiSky.lerp(LIGHTNING_COLOR, wSnap.lightningFlash * 0.55);
      }
      _hemiGround.copy(HEMI_GROUND_NIGHT).lerp(HEMI_GROUND_DAY, dayFactor);
      hemi.color.copy(_hemiSky);
      hemi.groundColor.copy(_hemiGround);
      hemi.intensity = (0.36 + dayFactor * 0.68) * wSnap.ambientMultiplier + wSnap.lightningFlash * 0.7;
    }

    // Wet surfaces benefit from slightly richer PMREM specular reflections
    const wetnessEnvBoost = 1 + wSnap.wetness * 0.34;
    scene.environmentIntensity =
      (0.22 + dayFactor * 0.46) *
      activePreset.envMapIntensityScale *
      wSnap.ambientMultiplier *
      wetnessEnvBoost +
      wSnap.lightningFlash * 0.45;

    // Subtle tone-mapping exposure adaptation for crisp twilight / monsoon readability
    gl.toneMappingExposure = THREE.MathUtils.lerp(
      1.04,
      1.16,
      goldenBand * 0.6 + (1 - dayFactor) * 0.4
    );

    // 7. Drifting Western Ghats Mountain Mist & Golden Morning Fog Layers
    const mistGroup = mistGroupRef.current;
    if (mistGroup) {
      const showMist = activePreset.mistLayersEnabled && wSnap.mistLayerOpacity > 0.06;
      mistGroup.visible = showMist;
      if (showMist) {
        const vp = vehiclePosRef.current;
        mistGroup.position.set(vp.x, vp.y, vp.z);

        // Warm golden morning fog vs. cool slate-blue monsoon Western Ghats mist
        if (wSnap.targetWeather === 'morning_fog' && dayFactor > 0.15) {
          _mistTint.set('#f0dfc4').lerp(_horizonColor, 0.35);
        } else {
          _mistTint.copy(_horizonColor).lerp(HEMI_SKY_BRIGHT, 0.25 * dayFactor);
        }
        mistMaterial.color.copy(_mistTint);
        mistMaterial.opacity = THREE.MathUtils.clamp(
          wSnap.mistLayerOpacity * (0.22 + dayFactor * 0.24),
          0,
          0.42
        );

        const activeLayers = Math.min(MAX_MIST_LAYERS, activePreset.mistLayerCount);
        for (let i = 0; i < MIST_SHEETS.length; i++) {
          const mesh = mistMeshRefs.current[i];
          if (!mesh) continue;
          mesh.visible = i < activeLayers;
          if (!mesh.visible) continue;
          const spec = MIST_SHEETS[i];
          const driftAngle = spec.angleRad + elapsed * 0.012 * spec.driftSpeed * (0.5 + wSnap.windStrength);
          const x = Math.cos(driftAngle) * spec.radiusM;
          const z = Math.sin(driftAngle) * spec.radiusM;
          const y = spec.heightOffsetM + Math.sin(elapsed * 0.35 + i * 1.7) * 2.2;
          mesh.position.set(x, y, z);
          mesh.lookAt(camera.position.x, vp.y + y, camera.position.z);
        }
      }
    }

    // 8. Dynamic 3D Rain Streaks (scales count, speed, wind angle, and opacity smoothly)
    const rain = rainRef.current;
    if (rain) {
      const hasRain = wSnap.rainIntensity > 0.03;
      rain.visible = hasRain;
      if (hasRain) {
        const activeRainCount = Math.max(
          80,
          Math.min(
            MAX_RAIN_COUNT,
            Math.round(activePreset.rainParticleCount * (0.28 + wSnap.rainIntensity * 0.72))
          )
        );
        rainGeo.setDrawRange(0, activeRainCount * 2);
        rainMat.opacity = THREE.MathUtils.clamp(
          0.18 + wSnap.rainIntensity * 0.36 + wSnap.lightningFlash * 0.25,
          0.15,
          0.66
        );

        const attr = rainGeo.attributes.position as THREE.BufferAttribute;
        const arr = attr.array as Float32Array;
        const cx = camera.position.x;
        const cy = camera.position.y;
        const cz = camera.position.z;
        const fallSpeed = 20 + wSnap.rainIntensity * 16;
        const fallDist = dt * fallSpeed;
        const windSlantX = -(0.1 + wSnap.windStrength * 0.42);
        const windSlantZ = 0.06 + wSnap.windStrength * 0.16;
        const streakLen = 0.72 + wSnap.rainIntensity * 0.58;

        for (let i = 0; i < activeRainCount; i++) {
          let ox = rainOffsets[i * 3] + windSlantX * fallDist * 0.28;
          let oy = rainOffsets[i * 3 + 1] - fallDist;
          let oz = rainOffsets[i * 3 + 2] + windSlantZ * fallDist * 0.28;
          if (oy < -4) oy += 26;
          if (ox < -24) ox += 48;
          if (ox > 24) ox -= 48;
          if (oz < -24) oz += 48;
          if (oz > 24) oz -= 48;
          rainOffsets[i * 3] = ox;
          rainOffsets[i * 3 + 1] = oy;
          rainOffsets[i * 3 + 2] = oz;

          const x = cx + ox;
          const y = cy + oy - 6;
          const z = cz + oz;

          const idx = i * 6;
          arr[idx] = x;
          arr[idx + 1] = y;
          arr[idx + 2] = z;
          arr[idx + 3] = x + windSlantX * streakLen;
          arr[idx + 4] = y - streakLen;
          arr[idx + 5] = z + windSlantZ * streakLen;
        }
        attr.needsUpdate = true;
      }
    }
  });

  const shadowMapSize = Math.max(512, preset.shadowMapSize);
  const castShadows = !isSoftwareGl && preset.shadowsEnabled;
  const shadowBounds = preset.shadowBounds * 0.52;

  return (
    <>
      <mesh ref={skyMeshRef} material={skyMaterial} frustumCulled={false}>
        <sphereGeometry args={[460, 28, 18]} />
      </mesh>

      <hemisphereLight ref={hemiLightRef} args={['#9ec8eb', '#3b2e21', 0.85]} />

      <directionalLight
        key={`sun-${shadowMapSize}-${castShadows ? 's' : 'n'}-${preset.id}`}
        ref={dirLightRef}
        position={[45, 70, -35]}
        intensity={2.2}
        castShadow={castShadows}
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-radius={preset.shadowRadius}
        shadow-camera-near={10}
        shadow-camera-far={210}
        shadow-camera-left={-shadowBounds}
        shadow-camera-right={shadowBounds}
        shadow-camera-top={shadowBounds}
        shadow-camera-bottom={-shadowBounds}
        shadow-bias={-0.00045}
        shadow-normalBias={0.032}
      />

      {/* Western Ghats Drifting Mountain Mist & Morning Valley Fog Layers */}
      <group ref={mistGroupRef} visible={false}>
        {MIST_SHEETS.map((spec, idx) => (
          <mesh
            key={`mist-${idx}`}
            ref={(el) => {
              mistMeshRefs.current[idx] = el;
            }}
            material={mistMaterial}
            frustumCulled={false}
            renderOrder={2}
          >
            <planeGeometry args={[spec.widthM, spec.heightM]} />
          </mesh>
        ))}
      </group>

      <lineSegments
        ref={rainRef}
        geometry={rainGeo}
        material={rainMat}
        frustumCulled={false}
        visible={false}
      />
    </>
  );
}
