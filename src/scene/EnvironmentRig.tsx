import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { useGameStore } from '../store/useGameStore';
import { detectSoftwareGl } from './detectSoftwareGl';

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

// Atmospheric Sky Dome with drifting procedural Western Ghats monsoon cloud deck & warm sun/dusk scatter
const SKY_FRAGMENT_SHADER = `
  uniform vec3 uTopColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uGroundColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uCloudColor;
  uniform float uSunVisibility;
  uniform float uCloudCover;
  uniform float uTime;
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
      p = p * 2.05 + vec2(11.3, 7.1);
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = dir.y;
    vec3 sky = h >= 0.0
      ? mix(uHorizonColor, uTopColor, pow(clamp(h, 0.0, 1.0), 0.52))
      : mix(uHorizonColor, uGroundColor, pow(clamp(-h, 0.0, 1.0), 0.5));

    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float sunGlow = pow(sunDot, 10.0) * 0.34 + pow(sunDot, 210.0) * 1.45;
    sky += uSunColor * sunGlow * uSunVisibility;

    // Drifting Kerala monsoon / tropical cumulus cloud layer above horizon
    if (h > 0.025) {
      vec2 cloudUv = dir.xz / (h + 0.16) * 1.35 + vec2(uTime * 0.012, uTime * 0.005);
      float n = fbmClouds(cloudUv);
      float threshold = mix(0.62, 0.32, uCloudCover);
      float cloudAlpha = smoothstep(threshold, threshold + 0.32, n) * smoothstep(0.025, 0.22, h);
      // Warm sun rim lighting on cloud edges
      vec3 litCloud = mix(uCloudColor * 0.72, uCloudColor, clamp(n * 1.25, 0.0, 1.0));
      litCloud += uSunColor * pow(sunDot, 5.0) * 0.28 * uSunVisibility;
      sky = mix(sky, litCloud, cloudAlpha * mix(0.62, 0.92, uCloudCover));
    }

    gl_FragColor = vec4(sky, 1.0);
  }
`;

const _sunDir = new THREE.Vector3();
const _topColor = new THREE.Color();
const _horizonColor = new THREE.Color();
const _sunColor = new THREE.Color();
const _cloudColor = new THREE.Color();
const _hemiSky = new THREE.Color();
const _hemiGround = new THREE.Color();
const _fogColor = new THREE.Color();

const DAY_TOP = new THREE.Color('#2764ab');
const DAY_HORIZON = new THREE.Color('#bad5e3');
const DUSK_TOP = new THREE.Color('#253152');
const DUSK_HORIZON = new THREE.Color('#d67c4a');
const NIGHT_TOP = new THREE.Color('#080e19');
const NIGHT_HORIZON = new THREE.Color('#141e2e');
const RAIN_OVERCAST_TOP = new THREE.Color('#303d49');
const RAIN_OVERCAST_HORIZON = new THREE.Color('#546470');

const MAX_RAIN_COUNT = 1050;

export function EnvironmentRig({ vehiclePosRef }: EnvironmentRigProps) {
  const { gl, scene, camera } = useThree();
  const isSoftwareGl = useMemo(() => detectSoftwareGl(), []);
  const graphicsQuality = useGameStore((s) => s.graphicsQuality);

  const dirLightRef = useRef<THREE.DirectionalLight>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight>(null);
  const skyMeshRef = useRef<THREE.Mesh>(null);
  const rainRef = useRef<THREE.LineSegments>(null);

  // Studio PBR reflections via RoomEnvironment (zero external HDR files)
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.55;
    scene.fog = new THREE.FogExp2('#bad5e3', 0.0044);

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
        uGroundColor: { value: new THREE.Color('#232e21') },
        uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3) },
        uSunColor: { value: new THREE.Color('#fff2d1') },
        uCloudColor: { value: new THREE.Color('#f1f5f9') },
        uSunVisibility: { value: 1.0 },
        uCloudCover: { value: 0.35 },
        uTime: { value: 0 },
      },
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
    });
  }, []);

  // 3D monsoon rain streak geometry around the camera
  const { rainGeo, rainMat, rainOffsets } = useMemo(() => {
    const positions = new Float32Array(MAX_RAIN_COUNT * 2 * 3);
    const offsets = new Float32Array(MAX_RAIN_COUNT * 3);
    for (let i = 0; i < MAX_RAIN_COUNT; i++) {
      offsets[i * 3] = (Math.random() - 0.5) * 44;
      offsets[i * 3 + 1] = Math.random() * 24;
      offsets[i * 3 + 2] = (Math.random() - 0.5) * 44;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: '#cbd5e1',
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    return { rainGeo: geo, rainMat: mat, rainOffsets: offsets };
  }, []);

  useEffect(() => {
    return () => {
      skyMaterial.dispose();
      rainGeo.dispose();
      rainMat.dispose();
    };
  }, [skyMaterial, rainGeo, rainMat]);

  useFrame(({ clock }, delta) => {
    const state = useGameStore.getState();
    const dt = Math.min(delta, 0.05);

    if (state.autoTimeCycle) {
      state.setTimeOfDay(state.timeOfDay + dt * 0.14);
    }

    const hour = useGameStore.getState().timeOfDay;
    const weather = state.weather;

    const sunAngle = ((hour - 6) / 24) * Math.PI * 2;
    const elevation = Math.sin(sunAngle);
    const azimuth = Math.cos(sunAngle);

    _sunDir.set(azimuth * 0.85, Math.max(-0.2, elevation), -0.45).normalize();

    const dayFactor = THREE.MathUtils.smoothstep(elevation, -0.05, 0.35);
    const duskBand = Math.exp(-Math.pow((elevation - 0.04) / 0.16, 2));

    _topColor.copy(NIGHT_TOP).lerp(DAY_TOP, dayFactor).lerp(DUSK_TOP, duskBand * 0.65);
    _horizonColor.copy(NIGHT_HORIZON).lerp(DAY_HORIZON, dayFactor).lerp(DUSK_HORIZON, duskBand * 0.78);

    const weatherDim = weather === 'rain' ? 0.68 : weather === 'mist' ? 0.38 : 0;
    if (weatherDim > 0) {
      const overcastScale = 0.25 + 0.75 * dayFactor;
      _topColor.lerp(
        _fogColor.copy(RAIN_OVERCAST_TOP).multiplyScalar(overcastScale),
        weatherDim
      );
      _horizonColor.lerp(
        _fogColor.copy(RAIN_OVERCAST_HORIZON).multiplyScalar(overcastScale),
        weatherDim
      );
    }

    // Cloud color & cover respond naturally to time of day + monsoon weather
    _cloudColor
      .set('#1f2a3a')
      .lerp(new THREE.Color('#edf2f7'), dayFactor)
      .lerp(new THREE.Color('#e29a6d'), duskBand * 0.65);
    if (weather === 'rain') {
      _cloudColor.multiplyScalar(0.62);
    }

    skyMaterial.uniforms.uTopColor.value.copy(_topColor);
    skyMaterial.uniforms.uHorizonColor.value.copy(_horizonColor);
    skyMaterial.uniforms.uSunDir.value.copy(_sunDir);
    _sunColor.set('#fff3d6').lerp(DUSK_HORIZON, duskBand * 0.75);
    skyMaterial.uniforms.uSunColor.value.copy(_sunColor);
    skyMaterial.uniforms.uCloudColor.value.copy(_cloudColor);
    skyMaterial.uniforms.uCloudCover.value =
      weather === 'rain' ? 0.92 : weather === 'mist' ? 0.66 : 0.34;
    skyMaterial.uniforms.uTime.value = clock.getElapsedTime();
    skyMaterial.uniforms.uSunVisibility.value =
      THREE.MathUtils.clamp((elevation + 0.08) * 3.5, 0, 1) * (1 - weatherDim * 0.85);

    if (skyMeshRef.current) {
      skyMeshRef.current.position.copy(camera.position);
    }

    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(_horizonColor);
      const baseFog = weather === 'rain' ? 0.0112 : weather === 'mist' ? 0.0145 : 0.004;
      const nightFogBoost = (1 - dayFactor) * 0.003;
      scene.fog.density = baseFog + nightFogBoost;
    }

    const dirLight = dirLightRef.current;
    if (dirLight) {
      const vp = vehiclePosRef.current;
      const lightElev = Math.max(0.22, Math.abs(elevation));
      dirLight.position.set(
        vp.x + _sunDir.x * 68,
        vp.y + lightElev * 72,
        vp.z + _sunDir.z * 68
      );
      dirLight.target.position.set(vp.x, vp.y, vp.z);
      dirLight.target.updateMatrixWorld();

      if (dayFactor > 0.08) {
        dirLight.color.copy(_sunColor);
        dirLight.intensity = (0.48 + dayFactor * 2.15) * (1 - weatherDim * 0.55);
      } else {
        dirLight.color.set('#7fa2d4');
        dirLight.intensity = 0.42;
      }
    }

    const hemi = hemiLightRef.current;
    if (hemi) {
      _hemiSky.copy(_topColor).lerp(new THREE.Color('#d8e9f5'), dayFactor * 0.42);
      _hemiGround.set('#2c2419').lerp(new THREE.Color('#4a3827'), dayFactor);
      hemi.color.copy(_hemiSky);
      hemi.groundColor.copy(_hemiGround);
      hemi.intensity = 0.38 + dayFactor * 0.65;
    }

    scene.environmentIntensity = 0.2 + dayFactor * 0.44;

    // Update 3D monsoon rain streaks scaled by graphics quality
    const rain = rainRef.current;
    if (rain) {
      rain.visible = weather === 'rain';
      if (weather === 'rain') {
        const activeRainCount =
          state.graphicsQuality === 'low' ? 350 : state.graphicsQuality === 'medium' ? 680 : MAX_RAIN_COUNT;
        rainGeo.setDrawRange(0, activeRainCount * 2);

        const attr = rainGeo.attributes.position as THREE.BufferAttribute;
        const arr = attr.array as Float32Array;
        const cx = camera.position.x;
        const cy = camera.position.y;
        const cz = camera.position.z;
        const fallDist = dt * 28;

        for (let i = 0; i < activeRainCount; i++) {
          let oy = rainOffsets[i * 3 + 1] - fallDist;
          if (oy < -4) oy += 24;
          rainOffsets[i * 3 + 1] = oy;

          const x = cx + rainOffsets[i * 3];
          const y = cy + oy - 6;
          const z = cz + rainOffsets[i * 3 + 2];

          const idx = i * 6;
          arr[idx] = x;
          arr[idx + 1] = y;
          arr[idx + 2] = z;
          arr[idx + 3] = x - 0.18;
          arr[idx + 4] = y - 1.05;
          arr[idx + 5] = z + 0.08;
        }
        attr.needsUpdate = true;
      }
    }
  });

  const shadowMapSize = graphicsQuality === 'high' ? 2048 : 1024;
  const castShadows = !isSoftwareGl && graphicsQuality !== 'low';

  return (
    <>
      <mesh ref={skyMeshRef} material={skyMaterial} frustumCulled={false}>
        <sphereGeometry args={[420, 28, 18]} />
      </mesh>

      <hemisphereLight ref={hemiLightRef} args={['#9ec8eb', '#3b2e21', 0.85]} />

      <directionalLight
        key={`sun-${shadowMapSize}-${castShadows ? 's' : 'n'}`}
        ref={dirLightRef}
        position={[45, 70, -35]}
        intensity={2.2}
        castShadow={castShadows}
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-camera-near={10}
        shadow-camera-far={180}
        shadow-camera-left={-44}
        shadow-camera-right={44}
        shadow-camera-top={44}
        shadow-camera-bottom={-44}
        shadow-bias={-0.0005}
        shadow-normalBias={0.03}
      />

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
