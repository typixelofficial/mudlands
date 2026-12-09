import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { WiperMode } from '../../types/game';

export interface WindshieldHandle {
  update: (params: {
    dt: number;
    time: number;
    rainIntensity: number;
    fogIntensity: number;
    mudSplash: number;
    speedMs: number;
    wiperMode: WiperMode;
    defogOn: boolean;
  }) => { wiperSpeed: number; sweepPulse: boolean };
}

const WINDSHIELD_VERTEX = `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vNormal = normalize(normalMatrix * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

/**
 * Physically-grounded 3D windshield glass shader:
 * - Animated rain droplets & flowing gravity/airflow streaks
 * - Twin synchronized wiper fan clearing mask (wipes away rain & mud in swept arcs!)
 * - Mud splatter blotches on lower/outer windshield that wipers gradually clear
 * - Humid monsoon condensation fog around glass perimeter (clears with defog)
 * - Crisp automotive glass Fresnel reflection (never opaque or full-screen overlay)
 */
const WINDSHIELD_FRAGMENT = `
  uniform float uTime;
  uniform float uRain;
  uniform float uFog;
  uniform float uMud;
  uniform float uSpeed;
  uniform float uWiperAngle;
  uniform float uWiperClean;

  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  // Procedural raindrop & streak layer
  float rainLayer(vec2 uv, float scale, float t) {
    vec2 aspect = vec2(2.6, 1.0);
    vec2 st = uv * scale * aspect;
    st.y += t * 0.45;
    vec2 id = floor(st);
    vec2 gv = fract(st) - 0.5;

    float n = hash21(id);
    float dropT = t * (0.65 + n * 0.6) + n * 6.28;
    float xOff = sin(dropT * 1.4 + n * 10.0) * 0.22;
    float yOff = -sin(dropT + sin(dropT) * 0.5) * 0.36;

    vec2 dropPos = vec2(xOff, yOff);
    float d = length((gv - dropPos) * vec2(1.0, 1.35));
    float drop = smoothstep(0.16, 0.04, d);

    // Trailing water streak above the sliding droplet
    vec2 trailPos = gv - vec2(xOff, 0.0);
    float inTrail = smoothstep(0.085, 0.02, abs(trailPos.x))
                  * smoothstep(yOff, yOff + 0.42, gv.y)
                  * smoothstep(0.48, yOff + 0.04, gv.y);

    // Only populate ~65% of cells so glass stays readable
    float present = step(0.32, n);
    return clamp(drop + inTrail * 0.55, 0.0, 1.0) * present;
  }

  // Evaluate whether UV is inside either Left or Right wiper blade swept arc
  float getWiperArcMask(vec2 uv) {
    // Pivot 1 (passenger left) & Pivot 2 (driver right) at windshield bottom
    vec2 pL = vec2(0.29, 0.02);
    vec2 pR = vec2(0.75, 0.02);

    vec2 dL = (uv - pL) * vec2(2.45, 1.0);
    vec2 dR = (uv - pR) * vec2(2.45, 1.0);
    float rL = length(dL);
    float rR = length(dR);

    float inL = smoothstep(0.92, 0.85, rL) * smoothstep(0.11, 0.16, rL) * step(0.02, uv.y);
    float inR = smoothstep(0.92, 0.85, rR) * smoothstep(0.11, 0.16, rR) * step(0.02, uv.y);
    return clamp(max(inL, inR), 0.0, 1.0);
  }

  // Smooth noise for mud splashes & edge condensation fog
  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    float wiperArc = getWiperArcMask(vUv);
    // Areas swept by wipers stay cleanly cleared while wipers run
    float rainMask = 1.0 - wiperArc * uWiperClean * 0.88;
    float mudMask = 1.0 - wiperArc * uWiperClean * 0.92;

    // 1. Multi-layer raindrops & airflow streaks
    float flowSpeed = 1.0 + min(2.2, uSpeed * 0.12);
    float drops = 0.0;
    if (uRain > 0.01) {
      drops += rainLayer(vUv, 10.0, uTime * flowSpeed * 1.15) * 0.72;
      drops += rainLayer(vUv + vec2(0.37, 0.19), 18.0, uTime * flowSpeed * 0.75) * 0.55;
      drops *= uRain * rainMask;
    }

    // 2. Mud splashes accumulated near lower/outer glass edges
    float mudPattern = 0.0;
    if (uMud > 0.02) {
      float m1 = vnoise(vUv * vec2(11.0, 7.0) + vec2(2.3, 1.1));
      float m2 = vnoise(vUv * vec2(26.0, 18.0) - vec2(5.1, 3.7));
      float edgeBias = smoothstep(0.75, 0.05, vUv.y) * 0.75 + 0.35;
      float blob = smoothstep(0.62 - uMud * 0.22, 0.76 - uMud * 0.18, m1 * 0.65 + m2 * 0.35) * edgeBias;
      mudPattern = clamp(blob * uMud * mudMask, 0.0, 0.92);
    }

    // 3. Condensation / foggy glass haze around outer perimeter
    float edgeDist = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
    float fogRing = smoothstep(0.34, 0.02, edgeDist) * (0.72 + 0.28 * vnoise(vUv * 8.0));
    float fogAlpha = clamp(fogRing * uFog * (1.0 - wiperArc * 0.35), 0.0, 0.52);

    // 4. Subtle laminated glass Fresnel tint
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - abs(dot(viewDir, normalize(vNormal))), 3.0);
    float baseGlassAlpha = 0.065 + fresnel * 0.16;

    // Compose final color & alpha
    vec3 glassColor = vec3(0.62, 0.75, 0.82);
    vec3 dropColor = vec3(0.86, 0.93, 0.98);
    vec3 fogColor = vec3(0.78, 0.84, 0.88);
    vec3 mudColor = vec3(0.24, 0.15, 0.08);

    vec3 col = glassColor;
    float alpha = baseGlassAlpha;

    // Blend fog condensation
    col = mix(col, fogColor, fogAlpha * 0.9);
    alpha = max(alpha, fogAlpha);

    // Blend water droplets & bright specular edges
    col = mix(col, dropColor, clamp(drops * 0.85, 0.0, 1.0));
    alpha = clamp(alpha + drops * 0.42, 0.0, 0.88);

    // Blend mud splashes on top
    col = mix(col, mudColor, mudPattern);
    alpha = clamp(alpha + mudPattern * 0.85, 0.0, 0.96);

    gl_FragColor = vec4(col, alpha);
  }
`;

export const WindshieldSystem = forwardRef<WindshieldHandle>(function WindshieldSystem(_, ref) {
  const leftWiperRef = useRef<THREE.Group>(null);
  const rightWiperRef = useRef<THREE.Group>(null);

  const stateRef = useRef({
    phase: 0,
    pauseTimer: 0,
    angle: 0, // 0 = parked horizontal right, 1 = swept full arc
    cleanLevel: 0,
    prevAngle: 0,
  });

  const glassMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uRain: { value: 0 },
          uFog: { value: 0 },
          uMud: { value: 0 },
          uSpeed: { value: 0 },
          uWiperAngle: { value: 0 },
          uWiperClean: { value: 0 },
        },
        vertexShader: WINDSHIELD_VERTEX,
        fragmentShader: WINDSHIELD_FRAGMENT,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    []
  );

  useEffect(() => {
    return () => {
      glassMat.dispose();
    };
  }, [glassMat]);

  useImperativeHandle(ref, () => ({
    update({ dt, time, rainIntensity, fogIntensity, mudSplash, speedMs, wiperMode, defogOn }) {
      const st = stateRef.current;
      st.prevAngle = st.angle;

      // 1. Wiper kinematics across Off / Intermittent / Slow / Fast
      if (wiperMode === 0) {
        // Park smoothly back to resting angle
        st.angle = THREE.MathUtils.lerp(st.angle, 0, Math.min(1, dt * 7));
        st.phase = 0;
        st.pauseTimer = 0;
      } else if (wiperMode === 1) {
        // Intermittent: one clean sweep every 2.8 seconds
        if (st.pauseTimer > 0) {
          st.pauseTimer -= dt;
          st.angle = THREE.MathUtils.lerp(st.angle, 0, Math.min(1, dt * 8));
        } else {
          st.phase += dt * 3.2;
          if (st.phase >= Math.PI) {
            st.phase = 0;
            st.pauseTimer = 2.6;
            st.angle = 0;
          } else {
            st.angle = Math.sin(st.phase);
          }
        }
      } else {
        const freq = wiperMode === 3 ? 6.4 : 3.9;
        st.phase += dt * freq;
        st.angle = 0.5 - 0.5 * Math.cos(st.phase);
      }

      const wiperAngularSpeed = Math.abs(st.angle - st.prevAngle) / Math.max(0.001, dt);
      const isActivelySweeping = wiperAngularSpeed > 0.25;

      // Cleared fan area stays clear during active sweep, then gradually re-wets in rain
      if (isActivelySweeping) {
        st.cleanLevel = Math.min(1, st.cleanLevel + dt * 4.5);
      } else {
        const rewetRate = 0.22 + rainIntensity * 0.45;
        st.cleanLevel = Math.max(0, st.cleanLevel - dt * rewetRate);
      }

      // Rotate physical 3D wiper arms in windshield frame space
      // Parked ≈ -0.12 rad, full sweep ≈ +1.42 rad
      const armRotZ = -0.14 + st.angle * 1.48;
      if (leftWiperRef.current) leftWiperRef.current.rotation.z = armRotZ;
      if (rightWiperRef.current) rightWiperRef.current.rotation.z = armRotZ;

      // Update GLSL uniforms
      glassMat.uniforms.uTime.value = time;
      glassMat.uniforms.uRain.value = rainIntensity;
      const targetFog = defogOn ? 0.04 : fogIntensity;
      glassMat.uniforms.uFog.value = THREE.MathUtils.lerp(
        glassMat.uniforms.uFog.value,
        targetFog,
        Math.min(1, dt * 1.8)
      );
      glassMat.uniforms.uMud.value = mudSplash;
      glassMat.uniforms.uSpeed.value = speedMs;
      glassMat.uniforms.uWiperAngle.value = st.angle;
      glassMat.uniforms.uWiperClean.value = st.cleanLevel;

      return { wiperSpeed: wiperAngularSpeed, sweepPulse: isActivelySweeping };
    },
  }));

  return (
    <group name="Windshield-Assembly" position={[0, 1.0, -0.42]} rotation={[0.25, 0, 0]}>
      {/* Perimeter Windshield Frame (4 separate steel rails — open center for crisp cockpit visibility!) */}
      {/* Top header rail */}
      <mesh position={[0, 0.305, 0]} castShadow>
        <boxGeometry args={[1.54, 0.06, 0.075]} />
        <meshStandardMaterial color="#1d2228" roughness={0.5} metalness={0.45} />
      </mesh>
      {/* Bottom cowl rail */}
      <mesh position={[0, -0.305, 0]} castShadow>
        <boxGeometry args={[1.54, 0.07, 0.085]} />
        <meshStandardMaterial color="#1d2228" roughness={0.5} metalness={0.45} />
      </mesh>
      {/* Left & Right A-Pillars */}
      {[-0.74, 0.74].map((px, idx) => (
        <mesh key={`apillar-${idx}`} position={[px, 0, 0]} castShadow>
          <boxGeometry args={[0.075, 0.62, 0.075]} />
          <meshStandardMaterial color="#1d2228" roughness={0.48} metalness={0.45} />
        </mesh>
      ))}
      {/* Rubber windshield weatherstrip gasket */}
      {[-0.695, 0.695].map((gx, idx) => (
        <mesh key={`gasket-v-${idx}`} position={[gx, 0, -0.005]}>
          <boxGeometry args={[0.022, 0.56, 0.04]} />
          <meshStandardMaterial color="#0e1013" roughness={0.9} />
        </mesh>
      ))}

      {/* Rain, Mud, Fog & Wiper-Reactive Laminated Glass Pane */}
      <mesh position={[0, 0, -0.005]} material={glassMat} renderOrder={4}>
        <planeGeometry args={[1.39, 0.55]} />
      </mesh>

      {/* Physically Articulated Dual Windshield Wipers (mounted on exterior cowl side -Z) */}
      {[
        { x: -0.29, refObj: leftWiperRef, key: 'wiper-left' },
        { x: 0.34, refObj: rightWiperRef, key: 'wiper-right' },
      ].map((w) => (
        <group key={w.key} position={[w.x, -0.265, -0.046]}>
          {/* Wiper pivot nut */}
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.016, 0.018, 0.022, 8]} />
            <meshStandardMaterial color="#14171c" roughness={0.5} metalness={0.7} />
          </mesh>
          {/* Rotating wiper arm & blade */}
          <group ref={w.refObj} rotation={[0, 0, -0.14]}>
            {/* Metal wiper arm extending left (-X) when parked */}
            <mesh position={[-0.2, 0.015, -0.008]} rotation={[0, 0, -0.08]}>
              <boxGeometry args={[0.4, 0.014, 0.012]} />
              <meshStandardMaterial color="#101216" roughness={0.55} metalness={0.68} />
            </mesh>
            {/* Flexible rubber squeegee blade */}
            <mesh position={[-0.28, 0.028, 0.004]} rotation={[0, 0, -0.08]}>
              <boxGeometry args={[0.42, 0.012, 0.016]} />
              <meshStandardMaterial color="#090b0d" roughness={0.92} />
            </mesh>
          </group>
        </group>
      ))}
    </group>
  );
});
