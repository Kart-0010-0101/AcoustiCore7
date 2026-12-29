import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import gsap from 'gsap';
import ScrollTrigger from 'gsap/ScrollTrigger';
import * as pbr from './textures_pbr.js';
import { createIntroSFX } from './intro_sfx.js';
import { createActF1 } from './act_f1.js';
import { createActJet } from './act_jet.js';
import { createActSolution } from './act_solution.js';

gsap.registerPlugin(ScrollTrigger);

// 18 exact Spacebar-only cinematic beats (adds Beat 10 = Boeing Logo Reveal!)
export const ACT_BEATS = [
  0.02, // 1: clouds
  0.08, // 2: dive
  0.14, // 3: F1 logo
  0.20, // 4: race straight chase
  0.26, // 5: twin apex drift
  0.32, // 6: blowout / retire
  0.38, // 7: car blueprint
  0.44, // 8: bearing zoom
  0.50, // 9: jet top->front airborne hero pan
  0.56, // 10: Boeing logo reveal
  0.62, // 11: gear extend, flare & slow landing
  0.68, // 12: left turbofan CAD wireframe blueprint
  0.74, // 13: blade root micro-fatigue crack zoom
  0.79, // 14: "What is the solution?"
  0.84, // 15: Tap 1 — "We cannot prevent every failure."
  0.89, // 16: Tap 2 — "We help identify it before it breaks."
  0.925, // 17: animated 8-state Master Hardware FSM (12_master_fsm_diagram.png)
  0.960, // 18: animated hierarchical top-level Verilog module diagram
  0.990, // 19: Live Signal Preview + frameless dwarf mascot + game-HUD buttons
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function toVec3(v, out) {
  if (v == null) return out;
  if (v.isVector3) return out.copy(v);
  if (Array.isArray(v)) return out.set(v[0] ?? 0, v[1] ?? 0, v[2] ?? 0);
  return out.set(v.x ?? 0, v.y ?? 0, v.z ?? 0);
}

// Fast Golden-Hour / CAD-Cyan color grading + radial edge DoF + subtle vignette ShaderPass
const CinematicGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uResolution: { value: new THREE.Vector2(1440, 900) },
    uWarmth: { value: 0.75 },     // +1 golden hour, 0 neutral, -1 cold CAD blueprint cyan
    uFocusBlur: { value: 0.14 },  // 0..1 edge DoF blur strength
    uExposure: { value: 1.0 },
    uVignette: { value: 0.36 },
    uTime: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uResolution;
    uniform float uWarmth;
    uniform float uFocusBlur;
    uniform float uExposure;
    uniform float uVignette;
    uniform float uTime;
    varying vec2 vUv;

    void main() {
      vec2 centered = vUv - 0.5;
      float radial = length(centered * vec2(uResolution.x / max(uResolution.y, 1.0) * 0.72, 1.0));
      float blurAmt = smoothstep(0.26, 0.78, radial) * uFocusBlur * 5.0;

      vec4 col;
      if (blurAmt > 0.04) {
        vec2 texel = blurAmt / max(uResolution, vec2(1.0));
        vec4 sum = texture2D(tDiffuse, vUv) * 0.28;
        sum += texture2D(tDiffuse, vUv + vec2( texel.x,  0.0)) * 0.12;
        sum += texture2D(tDiffuse, vUv + vec2(-texel.x,  0.0)) * 0.12;
        sum += texture2D(tDiffuse, vUv + vec2( 0.0,  texel.y)) * 0.12;
        sum += texture2D(tDiffuse, vUv + vec2( 0.0, -texel.y)) * 0.12;
        sum += texture2D(tDiffuse, vUv + texel * 0.72) * 0.06;
        sum += texture2D(tDiffuse, vUv - texel * 0.72) * 0.06;
        sum += texture2D(tDiffuse, vUv + vec2(texel.x, -texel.y) * 0.72) * 0.06;
        sum += texture2D(tDiffuse, vUv + vec2(-texel.x, texel.y) * 0.72) * 0.06;
        col = sum;
      } else {
        col = texture2D(tDiffuse, vUv);
      }

      // Split-tone grade: warm golden amber vs crisp CAD blueprint cyan
      float warm = max(uWarmth, 0.0);
      float cold = max(-uWarmth, 0.0);
      float luma = dot(col.rgb, vec3(0.2126, 0.7152, 0.0722));

      vec3 goldenLift = vec3(1.06, 1.00, 0.90);
      vec3 goldenHighlight = vec3(1.10, 0.97, 0.80);
      vec3 graded = col.rgb * mix(vec3(1.0), mix(goldenLift, goldenHighlight, smoothstep(0.2, 0.9, luma)), warm * 0.65);

      vec3 cadTint = mix(vec3(0.76, 0.90, 1.08), vec3(0.92, 1.06, 1.18), smoothstep(0.25, 0.85, luma));
      graded = graded * mix(vec3(1.0), cadTint, cold * 0.78);

      // Subtle atmospheric golden horizon haze near upper-middle
      float hazeMask = warm * 0.045 * smoothstep(0.9, 0.15, vUv.y);
      graded += vec3(1.0, 0.68, 0.34) * hazeMask * (1.0 - smoothstep(0.4, 1.1, luma));

      graded *= uExposure;

      // Subtle radial vignette
      float vig = 1.0 - smoothstep(0.36, 0.95, radial) * uVignette;
      graded *= clamp(vig, 0.25, 1.0);

      // Ultra-subtle film grain to kill gradient banding in golden skies
      float grain = fract(sin(dot(vUv * 512.0 + fract(uTime) * 17.3, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      graded += grain * 0.011;

      gl_FragColor = vec4(max(graded, 0.0), col.a);
    }
  `,
};

/**
 * Pooled zero-allocation particle system (THREE.Points, max = 260).
 */
function createParticlePool(scene, smokeTexture, maxCount = 260) {
  const positions = new Float32Array(maxCount * 3);
  const colors = new Float32Array(maxCount * 3);
  const sizes = new Float32Array(maxCount);
  const alphas = new Float32Array(maxCount);

  const velX = new Float32Array(maxCount);
  const velY = new Float32Array(maxCount);
  const velZ = new Float32Array(maxCount);
  const lifeLeft = new Float32Array(maxCount);
  const lifeMax = new Float32Array(maxCount);
  const baseSize = new Float32Array(maxCount);

  for (let i = 0; i < maxCount; i++) {
    positions[i * 3 + 1] = -9999;
    lifeLeft[i] = 0;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: smokeTexture },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.25) },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aAlpha;
      varying vec3 vColor;
      varying float vAlpha;
      uniform float uPixelRatio;
      void main() {
        vColor = color;
        vAlpha = aAlpha;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPos;
        gl_PointSize = clamp(aSize * uPixelRatio * (260.0 / max(-mvPos.z, 0.5)), 0.0, 220.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        if (vAlpha <= 0.004) discard;
        vec4 tex = texture2D(uMap, gl_PointCoord);
        float a = tex.a * vAlpha;
        if (a <= 0.004) discard;
        gl_FragColor = vec4(vColor * tex.rgb, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    vertexColors: true,
  });

  const mesh = new THREE.Points(geo, mat);
  mesh.frustumCulled = false; // particle bounds vary dynamically
  mesh.renderOrder = 6;
  scene.add(mesh);

  const tmpColor = new THREE.Color();
  let cursor = 0;

  return {
    mesh,
    spawn(pos, vel, size = 1.6, life = 1.2, hexColor = 0xe8ecf2) {
      const i = cursor;
      cursor = (cursor + 1) % maxCount;
      const i3 = i * 3;

      positions[i3] = pos.isVector3 ? pos.x : (pos[0] ?? pos.x ?? 0);
      positions[i3 + 1] = pos.isVector3 ? pos.y : (pos[1] ?? pos.y ?? 0);
      positions[i3 + 2] = pos.isVector3 ? pos.z : (pos[2] ?? pos.z ?? 0);

      velX[i] = vel.isVector3 ? vel.x : (vel[0] ?? vel.x ?? 0);
      velY[i] = vel.isVector3 ? vel.y : (vel[1] ?? vel.y ?? 0);
      velZ[i] = vel.isVector3 ? vel.z : (vel[2] ?? vel.z ?? 0);

      tmpColor.set(hexColor);
      colors[i3] = tmpColor.r;
      colors[i3 + 1] = tmpColor.g;
      colors[i3 + 2] = tmpColor.b;

      const clampedLife = Math.max(life, 0.05);
      lifeMax[i] = clampedLife;
      lifeLeft[i] = clampedLife;
      baseSize[i] = size;
      sizes[i] = size * 0.6;
      alphas[i] = 0.01;
    },
    update(dt) {
      let dirty = false;
      for (let i = 0; i < maxCount; i++) {
        if (lifeLeft[i] <= 0) continue;
        dirty = true;
        lifeLeft[i] -= dt;
        const i3 = i * 3;
        if (lifeLeft[i] <= 0) {
          alphas[i] = 0;
          sizes[i] = 0;
          positions[i3 + 1] = -9999;
          continue;
        }
        const age = 1 - lifeLeft[i] / lifeMax[i];
        positions[i3] += velX[i] * dt;
        positions[i3 + 1] += velY[i] * dt;
        positions[i3 + 2] += velZ[i] * dt;
        // Soft aerodynamic drag + gentle buoyant curl
        velX[i] *= 0.985;
        velZ[i] *= 0.985;
        velY[i] += 0.35 * dt;

        sizes[i] = baseSize[i] * (0.65 + age * 2.15);
        alphas[i] = Math.sin(Math.min(age / 0.16, 1) * Math.PI * 0.5) * Math.pow(1 - age, 1.35) * 0.68;
      }
      if (dirty) {
        geo.attributes.position.needsUpdate = true;
        geo.attributes.color.needsUpdate = true;
        geo.attributes.aSize.needsUpdate = true;
        geo.attributes.aAlpha.needsUpdate = true;
      }
    },
    setPixelRatio(pr) {
      mat.uniforms.uPixelRatio.value = pr;
    },
    clear() {
      for (let i = 0; i < maxCount; i++) {
        lifeLeft[i] = 0;
        alphas[i] = 0;
        sizes[i] = 0;
        positions[i * 3 + 1] = -9999;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.aSize.needsUpdate = true;
      geo.attributes.aAlpha.needsUpdate = true;
    },
  };
}

/**
 * Pooled expanding ring shockwaves (max = 8, zero per-frame allocations).
 */
function createShockwavePool(scene, maxCount = 8) {
  const group = new THREE.Group();
  group.name = 'shockwave_pool';
  scene.add(group);

  const ringGeo = new THREE.RingGeometry(0.84, 1.0, 48);
  const pool = [];
  const zAxis = new THREE.Vector3(0, 0, 1);
  const lookVec = new THREE.Vector3();

  for (let i = 0; i < maxCount; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.visible = false;
    mesh.renderOrder = 8;
    group.add(mesh);
    pool.push({ mesh, mat, age: 0, duration: 0.75, maxRadius: 2.0, active: false });
  }

  let cursor = 0;

  return {
    group,
    trigger(pos, quatOrLookVec = null, hexColor = 0xf59e0b, maxRadius = 2.0, duration = 0.75) {
      const slot = pool[cursor];
      cursor = (cursor + 1) % maxCount;

      toVec3(pos, slot.mesh.position);
      if (quatOrLookVec) {
        if (quatOrLookVec.isQuaternion) {
          slot.mesh.quaternion.copy(quatOrLookVec);
        } else {
          toVec3(quatOrLookVec, lookVec);
          if (lookVec.lengthSq() > 1e-6) {
            lookVec.normalize();
            slot.mesh.quaternion.setFromUnitVectors(zAxis, lookVec);
          }
        }
      } else {
        slot.mesh.quaternion.identity();
      }

      // HDR multiply (>1.0) so selective UnrealBloom catches shockwaves cleanly
      slot.mat.color.set(hexColor).multiplyScalar(1.45);
      slot.mat.opacity = 0.92;
      slot.maxRadius = maxRadius;
      slot.duration = Math.max(duration, 0.1);
      slot.age = 0;
      slot.active = true;
      slot.mesh.scale.setScalar(0.08);
      slot.mesh.visible = true;
    },
    update(dt) {
      for (let i = 0; i < maxCount; i++) {
        const s = pool[i];
        if (!s.active) continue;
        s.age += dt;
        const t = s.age / s.duration;
        if (t >= 1) {
          s.active = false;
          s.mesh.visible = false;
          s.mat.opacity = 0;
          continue;
        }
        const eased = 1 - Math.pow(1 - t, 3);
        s.mesh.scale.setScalar(0.08 + eased * s.maxRadius);
        s.mat.opacity = (1 - t) * (1 - t) * 0.92;
      }
    },
    clear() {
      for (const s of pool) {
        s.active = false;
        s.mesh.visible = false;
        s.mat.opacity = 0;
      }
    },
  };
}

/**
 * Golden-hour Subsurface Forward-Scattering (SSS) cloud shader material.
 */
function createSSSCloudMaterialFactory(sunDirRef) {
  return function createSSSCloudMaterial(opts = {}) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: (opts.sunDir ? opts.sunDir.clone() : sunDirRef.clone()).normalize() },
        uBaseColor: { value: new THREE.Color(opts.baseColor ?? 0xfff0dc) },
        uShadowColor: { value: new THREE.Color(opts.shadowColor ?? 0x5c4c63) },
        uScatterColor: { value: new THREE.Color(opts.scatterColor ?? 0xffb35c) },
        uOpacity: { value: opts.opacity ?? 0.92 },
        uTime: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDir;
        uniform vec3 uBaseColor;
        uniform vec3 uShadowColor;
        uniform vec3 uScatterColor;
        uniform float uOpacity;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPos;
        varying vec2 vUv;

        void main() {
          vec3 N = normalize(vWorldNormal);
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          vec3 sunDir = normalize(uSunDir);

          // Soft wrap diffuse lighting for fluffy cloud body
          float ndl = dot(N, sunDir) * 0.5 + 0.5;
          float heightMix = smoothstep(-0.35, 0.75, N.y) * 0.42 + ndl * 0.58;
          vec3 cloud = mix(uShadowColor, uBaseColor, smoothstep(0.16, 0.86, heightMix));

          // Wispy multi-frequency world-space breakup so spheres never read as hard ovals
          float w1 = sin(vWorldPos.x * 0.17 + vWorldPos.z * 0.11) * cos(vWorldPos.y * 0.23 - vWorldPos.x * 0.09);
          float w2 = sin(vWorldPos.z * 0.31 - vWorldPos.y * 0.19) * cos(vWorldPos.x * 0.27 + vWorldPos.z * 0.15);
          float wisp = clamp(0.78 + 0.22 * (w1 * 0.65 + w2 * 0.35), 0.35, 1.0);

          // Gaussian-like feathered silhouette edge alpha (0 at grazing rim -> soft cumulus puff)
          float facing = max(dot(N, viewDir), 0.0);
          float edgeSoft = pow(smoothstep(0.02, 0.72, facing), 1.65);

          // View-dependent subsurface forward scattering glowing through inner backlit cloud margins
          float forwardScatter = pow(max(dot(viewDir, -sunDir), 0.0), 3.6);
          float scatterBand = smoothstep(0.05, 0.48, facing) * (1.0 - smoothstep(0.55, 0.98, facing) * 0.55);
          float sss = forwardScatter * (0.4 + scatterBand * 0.85) + scatterBand * max(dot(N, sunDir), 0.0) * 0.28;

          vec3 col = cloud + uScatterColor * sss * 0.95;
          float alpha = uOpacity * edgeSoft * wisp * 0.62;
          if (alpha <= 0.004) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: opts.transparent ?? true,
      depthWrite: opts.depthWrite ?? false,
      fog: false, // custom GLSL shader omits Three fog uniforms/chunks
    });
  };
}

/**
 * Full-horizon GPU multi-octave FBM volumetric raymarched golden-hour cloud-sea GLSL shader.
 * Matches twilight violet-plum cloud bellies (#241b2e), silver-gold backlit crests (#fff0c4),
 * diagonal crepuscular sun god-rays, and twilight purple-gold cirrus bands overhead.
 */
function createVolumetricCloudSeaMaterialFactory(sunDirRef, trackedMaterials) {
  return function createVolumetricCloudSeaMaterial(opts = {}) {
    const sunDir = (opts.sunDir ? opts.sunDir.clone() : sunDirRef.clone()).normalize();
    const opacity = opts.opacity ?? 1.0;
    const transparent = opts.transparent ?? opacity < 0.999;

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: opts.time ?? 0.0 },
        uSunDir: { value: sunDir },
        uShadowColor: { value: new THREE.Color(opts.shadowColor ?? 0x1c1428) },
        uMidColor: { value: new THREE.Color(opts.midColor ?? 0x4f3049) },
        uCrestColor: { value: new THREE.Color(opts.crestColor ?? 0xffefc0) },
        uSunColor: { value: new THREE.Color(opts.sunColor ?? 0xffa64d) },
        uZenithColor: { value: new THREE.Color(opts.zenithColor ?? 0x120f24) },
        uHorizonColor: { value: new THREE.Color(opts.horizonColor ?? 0xc4674a) },
        uDensity: { value: opts.cloudDensity ?? 1.0 },
        uRayStrength: { value: opts.rayStrength ?? 0.16 },
        uHorizonBias: { value: opts.horizonBias ?? 0.12 },
        uCloudSpeed: { value: opts.cloudSpeed ?? 0.016 },
        uOpacity: { value: opacity },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uShadowColor;
        uniform vec3 uMidColor;
        uniform vec3 uCrestColor;
        uniform vec3 uSunColor;
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        uniform float uDensity;
        uniform float uRayStrength;
        uniform float uHorizonBias;
        uniform float uCloudSpeed;
        uniform float uOpacity;
        varying vec3 vWorldPos;
        varying vec2 vUv;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        const mat2 OCT_ROT = mat2(0.80, -0.60, 0.60, 0.80);
        float fbm(vec2 p) {
          float s = 0.0;
          float a = 0.54;
          for (int i = 0; i < 4; i++) {
            s += a * vnoise(p);
            p = OCT_ROT * p * 2.06 + vec2(13.1, 7.7);
            a *= 0.47;
          }
          return s;
        }

        // Domain-warped billowing cumulus heightfield: broad round crests + deep plum troughs
        float cloudField(vec2 p, float drift) {
          vec2 q = p + vec2(drift * 0.55, drift * 0.18);
          vec2 warp = vec2(fbm(q * 0.65 + vec2(3.1, 1.7)), fbm(q * 0.65 + vec2(8.3, 4.2))) - 0.5;
          vec2 wq = q + warp * 1.15;
          float macro = fbm(wq * 0.92);
          float detail = fbm(wq * 2.15 - vec2(drift * 0.35, -drift * 0.14));
          // Sculpt puffed anvil crowns rather than flat ripples
          float crown = smoothstep(0.28, 0.86, macro * 0.72 + detail * 0.36);
          return clamp(crown * uDensity, 0.0, 1.0);
        }

        void main() {
          vec3 rd = normalize(vWorldPos - cameraPosition);
          vec3 sunDir = normalize(uSunDir);
          float elev = rd.y + uHorizonBias;
          float sunDot = max(dot(rd, sunDir), 0.0);
          float drift = uTime * uCloudSpeed * 10.0;

          // Rich twilight sky: deep indigo-violet zenith -> dusty rose-plum -> warm amber horizon
          float skyT = clamp(elev * 1.95, 0.0, 1.0);
          vec3 lowerSky = mix(uHorizonColor, uMidColor * 1.12, smoothstep(0.0, 0.42, skyT));
          vec3 skyCol = mix(lowerSky, uZenithColor, smoothstep(0.22, 0.95, skyT));

          // Restrained golden Mie glow + soft solar disc (no washout)
          float mieHalo = pow(sunDot, 7.0) * 0.38 + pow(sunDot, 28.0) * 0.52;
          float sunDisc = smoothstep(0.9965, 0.9993, sunDot) * 1.35;
          skyCol += uSunColor * mieHalo + uCrestColor * sunDisc;

          // Soft twilight purple-gold cirrus bands above the horizon
          if (elev > 0.01) {
            vec2 cirrusUv = rd.xz / (elev + 0.22) * 0.82;
            float band = fbm(vec2(cirrusUv.x * 1.4 + drift * 0.12, cirrusUv.y * 0.46 - drift * 0.03));
            float wisp = smoothstep(0.45, 0.82, band) * smoothstep(0.01, 0.18, elev) * (1.0 - smoothstep(0.50, 0.92, elev));
            vec3 cirrusCol = mix(uMidColor * 1.25, uCrestColor * 0.92, 0.25 + 0.75 * pow(sunDot, 2.4));
            skyCol = mix(skyCol, cirrusCol, wisp * 0.52);
          }

          // Subtle, wide, diagonal atmospheric crepuscular wash (no sharp starburst spokes or vertical clamping)
          vec3 sRight = normalize(cross(vec3(0.0, 1.0, 0.0), sunDir) + vec3(0.0001, 0.0, 0.0));
          vec3 sUp = cross(sunDir, sRight);
          vec2 sunPlane = vec2(dot(rd - sunDir, sRight), dot(rd - sunDir, sUp));
          float diagCoord = sunPlane.x * 0.82 + sunPlane.y * 0.57;
          float softShaft = smoothstep(0.32, 0.88, fbm(vec2(diagCoord * 6.5, drift * 0.04)));
          float rayEnv = pow(sunDot, 4.2) * exp(-length(sunPlane) * 2.4) * smoothstep(-0.28, 0.26, elev);
          vec3 godRays = mix(uSunColor, uCrestColor, 0.35) * softShaft * rayEnv * min(uRayStrength, 0.22);

          vec3 col = skyCol;

          // Deep sculpted cumulus cloud sea slab with smooth horizon blend
          if (elev < 0.24) {
            float seaMix = smoothstep(0.24, -0.08, elev);
            vec3 accCol = vec3(0.0);
            float trans = 1.0;

            vec2 sunStep = normalize(sunDir.xz + vec2(0.0001)) * 0.22;

            // ponytail: 8 smooth FBM steps keep lush violet-plum + silver-gold clouds at 2x speed
            for (int i = 0; i < 8; i++) {
              float fi = float(i) / 7.0;
              // Gently curved perspective projection across rolling cumulus deck
              float planeY = max(-elev + 0.065 + fi * 0.28, 0.055);
              float dist = clamp(1.12 / planeY, 1.2, 16.0);
              vec2 sampleUv = rd.xz * dist * 0.16;

              float dens = cloudField(sampleUv, drift * (0.88 + fi * 0.18));
              // Sculpt dramatic pillowy cloud tops against deep dark violet valleys
              float heightCut = fi * 0.62 + 0.12;
              float sliceMask = smoothstep(heightCut - 0.20, heightCut + 0.25, dens);
              float stepAlpha = sliceMask * (0.48 + 0.30 * (1.0 - fi));

              if (stepAlpha > 0.01) {
                float densSun = cloudField(sampleUv + sunStep, drift * (0.88 + fi * 0.18));
                // Strong directional backlighting contrast: deep plum shadowed undersides + silver-gold crests
                float sunSlope = clamp((dens - densSun) * 2.85 + 0.38, 0.0, 1.0);
                float topGlow = (1.0 - fi) * dens;
                float rimLight = pow(sunDot, 2.4) * smoothstep(0.32, 0.88, dens) * (0.45 + 0.55 * (1.0 - fi));

                vec3 sliceCol = mix(uShadowColor, uMidColor, smoothstep(0.08, 0.58, sunSlope * 0.65 + topGlow * 0.45));
                float goldCrest = smoothstep(0.56, 0.94, sunSlope * 0.58 + topGlow * 0.62);
                sliceCol = mix(sliceCol, uCrestColor * 0.94, goldCrest * (0.48 + 0.52 * pow(sunDot, 1.2)));
                sliceCol += uSunColor * rimLight * 0.42;

                // Soft distance atmospheric blend toward twilight horizon mist (never washed flat)
                float haze = smoothstep(7.5, 15.5, dist);
                vec3 mistCol = mix(uMidColor * 1.1, uHorizonColor * 0.88, pow(sunDot, 1.8) * 0.65);
                sliceCol = mix(sliceCol, mistCol, haze * 0.52);

                float contrib = stepAlpha * trans;
                accCol += sliceCol * contrib;
                trans *= (1.0 - stepAlpha);
                if (trans < 0.025) break;
              }
            }

            // Deep violet-plum valley shadow base beneath cumulus troughs
            vec3 valleyBase = mix(uShadowColor * 0.85, uMidColor * 0.72, pow(sunDot, 2.2) * 0.42);
            vec3 cloudSea = accCol + valleyBase * trans;

            // Smooth atmospheric blend right along the horizon so zero hard bowl line appears
            col = mix(skyCol, cloudSea, seaMix);
          }

          col += godRays;

          // During Beat 2 dive (uOpacity < 0.98), smoothly part lower cloud floor first
          float divePart = mix(1.0, smoothstep(-0.34, 0.08, elev), clamp((1.0 - uOpacity) * 1.45, 0.0, 1.0));
          float alpha = uOpacity * divePart;
          gl_FragColor = vec4(max(col, 0.0), alpha);
        }
      `,
      side: opts.side ?? THREE.DoubleSide,
      transparent,
      depthWrite: opts.depthWrite ?? !transparent,
      fog: false, // custom GLSL shader omits Three fog uniforms/chunks
    });

    trackedMaterials.push(mat);
    return mat;
  };
}

export function createIntroEngine(canvas, options = {}) {
  if (!canvas) {
    throw new Error('createIntroEngine: canvas element is required');
  }

  const width = canvas.clientWidth || window.innerWidth || 1440;
  const height = canvas.clientHeight || window.innerHeight || 900;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // crisp hard/defined directional shadows near hero craft
  const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
  renderer.setPixelRatio(dpr);
  renderer.setSize(width, height, false);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0e14);
  scene.fog = new THREE.FogExp2(0x1f1916, 0.0018);

  const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 2500);
  camera.position.set(0, 18, 42);
  camera.updateProjectionMatrix();

  // Dynamic Lighting (no slow GI): crisp hard/defined directional sun shadows near hero craft
  const sunLight = new THREE.DirectionalLight(0xffcb8c, 3.0);
  sunLight.position.set(-48, 22, -62);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 160;
  const sBounds = 34;
  sunLight.shadow.camera.left = -sBounds;
  sunLight.shadow.camera.right = sBounds;
  sunLight.shadow.camera.top = sBounds;
  sunLight.shadow.camera.bottom = -sBounds;
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.025;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const hemiLight = new THREE.HemisphereLight(0xffd7a3, 0x1b2434, 0.92);
  scene.add(hemiLight);

  const accentLight = new THREE.PointLight(0x38bdf8, 0, 32, 1.8);
  accentLight.position.set(0, 4, 4);
  scene.add(accentLight);

  // Post-Processing Pipeline: RenderPass -> selective UnrealBloom -> Golden/CAD Grade+DoF -> OutputPass
  const composer = new EffectComposer(renderer);
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(width, height),
    0.6,   // strength
    0.45,  // radius
    0.82   // selective threshold
  );
  composer.addPass(bloomPass);

  const gradePass = new ShaderPass(CinematicGradeShader);
  gradePass.uniforms.uResolution.value.set(width * dpr, height * dpr);
  composer.addPass(gradePass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const particles = createParticlePool(scene, pbr.createSmokeSpriteTexture(), 260);
  const shockwaves = createShockwavePool(scene, 8);
  const defaultSunDir = sunLight.position.clone().normalize();
  const volumetricCloudMats = [];
  const sfx = createIntroSFX();

  const camTarget = new THREE.Vector3();
  const camPos = new THREE.Vector3();
  let actSolutionRef = null;

  const ctx = {
    THREE,
    pbr,
    scene,
    camera,
    renderer,
    sunLight,
    hemiLight,
    accentLight,
    particles,
    shockwaves,
    sfx,
    createContactShadowTexture: pbr.createContactShadowTexture,
    createSSSCloudMaterial: createSSSCloudMaterialFactory(defaultSunDir),
    createVolumetricCloudSeaMaterial: createVolumetricCloudSeaMaterialFactory(defaultSunDir, volumetricCloudMats),
    setCamera(pos, target, fov) {
      toVec3(pos, camPos);
      camera.position.copy(camPos);
      if (target) {
        toVec3(target, camTarget);
        camera.lookAt(camTarget);
      }
      if (typeof fov === 'number' && Math.abs(camera.fov - fov) > 0.01) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
    },
    setGrade({ warmth, bloom, dofBlur, exposure, vignette } = {}) {
      if (typeof warmth === 'number') gradePass.uniforms.uWarmth.value = clamp(warmth, -1, 1);
      if (typeof bloom === 'number') bloomPass.strength = clamp(bloom, 0, 2.0);
      if (typeof dofBlur === 'number') gradePass.uniforms.uFocusBlur.value = clamp(dofBlur, 0, 1);
      if (typeof exposure === 'number') gradePass.uniforms.uExposure.value = clamp(exposure, 0.2, 2.5);
      if (typeof vignette === 'number') gradePass.uniforms.uVignette.value = clamp(vignette, 0, 1);
    },
    setHudOverlay(actId, localProgress = 0) {
      if (actSolutionRef && typeof actSolutionRef.setHudOverlay === 'function') {
        actSolutionRef.setHudOverlay(actId, localProgress);
      }
      if (typeof options.onHudOverlay === 'function') {
        options.onHudOverlay(actId, localProgress);
      }
    },
  };

  // Instantiate acts cleanly
  const actF1 = createActF1(ctx);
  if (actF1?.group) scene.add(actF1.group);

  const actJet = createActJet(ctx);
  if (actJet?.group) scene.add(actJet.group);

  const actSolution = createActSolution(ctx);
  actSolutionRef = actSolution;
  if (actSolution?.group) scene.add(actSolution.group);

  // Scroll & Animation State (direct animState.p tween eliminates ScrollTrigger/pan flicker)
  const animState = { p: 0 };
  let scrollProgress = 0;
  let targetProgress = 0;
  let currentBeat = 0;
  let manualOverride = false;
  let isSpaceTweening = false;
  let inProgrammaticScroll = false;
  let destroyed = false;
  let rafId = 0;
  let lastTs = performance.now();
  let elapsedTime = 0;

  function applyVisibilityCulling(p) {
    if (actF1?.group) actF1.group.visible = p <= 0.485;
    if (actJet?.group) actJet.group.visible = p >= 0.465 && p < 0.765;
  }

  function stepScene(p, dt, time) {
    applyVisibilityCulling(p);
    if (p >= 0.765) {
      shockwaves.clear();
      particles.clear();
    }
    for (let i = 0; i < volumetricCloudMats.length; i++) {
      volumetricCloudMats[i].uniforms.uTime.value = time;
    }
    if (actF1?.group?.visible && typeof actF1.update === 'function') {
      actF1.update(p, dt, time);
    }
    if (actJet?.group?.visible && typeof actJet.update === 'function') {
      actJet.update(p, dt, time);
    }
    if (actSolution && typeof actSolution.update === 'function') {
      actSolution.update(p, dt, time);
    }
    particles.update(dt);
    shockwaves.update(dt);
    gradePass.uniforms.uTime.value = time;
    sfx.setActBed(p);
  }

  function renderOnce() {
    composer.render();
  }

  // Zero-flicker Spacebar/Arrow glide: tween animState.p directly, sync window.scrollTo ONCE onComplete
  let spaceTween = null;
  function scrollToProgress(p, duration = 2.6) {
    const clamped = clamp(p, 0, 1);
    const maxScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 0);
    if (maxScroll <= 0) {
      manualOverride = true;
      isSpaceTweening = false;
      animState.p = clamped;
      scrollProgress = clamped;
      targetProgress = clamped;
      stepScene(clamped, 1 / 60, elapsedTime);
      renderOnce();
      return;
    }
    manualOverride = false;
    isSpaceTweening = true;
    animState.p = scrollProgress;
    if (spaceTween) spaceTween.kill();
    spaceTween = gsap.to(animState, {
      p: clamped,
      duration,
      ease: 'power2.inOut',
      overwrite: 'auto',
      onUpdate: () => {
        scrollProgress = animState.p;
        targetProgress = animState.p;
      },
      onComplete: () => {
        animState.p = clamped;
        scrollProgress = clamped;
        targetProgress = clamped;
        inProgrammaticScroll = true;
        window.scrollTo(0, clamped * maxScroll);
        inProgrammaticScroll = false;
        isSpaceTweening = false;
        spaceTween = null;
      },
    });
  }

  function findNearestBeatIndex(p) {
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < ACT_BEATS.length; i++) {
      const d = Math.abs(ACT_BEATS[i] - p);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  }

  function goToBeat(index, duration = 2.6) {
    const clampedIdx = clamp(index, 0, ACT_BEATS.length - 1);
    currentBeat = clampedIdx;
    sfx.unlock();
    sfx.playBeatCue(clampedIdx);
    scrollToProgress(ACT_BEATS[clampedIdx], duration);
  }

  // Wire ScrollTrigger to #scroll-runway
  const runway = document.getElementById('scroll-runway');
  let st = null;
  if (runway) {
    st = ScrollTrigger.create({
      trigger: runway,
      start: 'top top',
      end: 'bottom bottom',
      scrub: 0.85,
      onUpdate: (self) => {
        if (manualOverride || isSpaceTweening) return;
        targetProgress = self.progress;
        currentBeat = findNearestBeatIndex(self.progress);
      },
    });
  }

  const onUserScroll = () => {
    if (inProgrammaticScroll) return;
    if (manualOverride) manualOverride = false;
    if (isSpaceTweening) {
      if (spaceTween) {
        spaceTween.kill();
        spaceTween = null;
      }
      isSpaceTweening = false;
      const maxScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 0);
      if (maxScroll > 0) {
        targetProgress = clamp(window.scrollY / maxScroll, 0, 1);
        animState.p = scrollProgress;
        currentBeat = findNearestBeatIndex(targetProgress);
      }
    }
  };
  window.addEventListener('scroll', onUserScroll, { passive: true });

  const onFirstGesture = () => {
    sfx.unlock();
  };
  window.addEventListener('pointerdown', onFirstGesture, { passive: true });

  const muteBtn = document.getElementById('btnMute');
  const onMuteClick = () => {
    sfx.unlock();
    sfx.toggleMute();
  };
  if (muteBtn) muteBtn.addEventListener('click', onMuteClick);

  // Strict 1-beat Spacebar-only navigation (0.3x speed) + [M] mute toggle
  const onKeyDown = (e) => {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.key === 'm' || e.key === 'M') {
      sfx.unlock();
      sfx.toggleMute();
      return;
    }
    if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)) {
      e.preventDefault();
      if (e.repeat) return;
      goToBeat(currentBeat + 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)) {
      e.preventDefault();
      if (e.repeat) return;
      goToBeat(currentBeat - 1);
    }
  };
  window.addEventListener('keydown', onKeyDown);

  const onResize = () => {
    const w = canvas.clientWidth || window.innerWidth || 1440;
    const h = canvas.clientHeight || window.innerHeight || 900;
    const pr = Math.min(window.devicePixelRatio || 1, 1.25);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    bloomPass.resolution.set(w, h);
    gradePass.uniforms.uResolution.value.set(w * pr, h * pr);
    particles.setPixelRatio(pr);
    ScrollTrigger.refresh();
  };
  window.addEventListener('resize', onResize);

  const onContextLost = (e) => {
    e.preventDefault();
    cancelAnimationFrame(rafId);
  };
  canvas.addEventListener('webglcontextlost', onContextLost);

  // Deterministic QA / programmatic scrub hook (pauses rAF overrides while active)
  function setProgress(p, { syncScroll = false } = {}) {
    const clamped = clamp(Number(p) || 0, 0, 1);
    if (spaceTween) {
      spaceTween.kill();
      spaceTween = null;
    }
    isSpaceTweening = false;
    manualOverride = true;
    animState.p = clamped;
    scrollProgress = clamped;
    targetProgress = clamped;
    currentBeat = findNearestBeatIndex(clamped);
    if (syncScroll) {
      const maxScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 0);
      inProgrammaticScroll = true;
      window.scrollTo(0, clamped * maxScroll);
      inProgrammaticScroll = false;
    }
    // Warm up a couple fixed steps so drift particles/shockwaves appear cleanly on static jump
    stepScene(clamped, 1 / 60, elapsedTime + clamped * 10.0);
    stepScene(clamped, 1 / 60, elapsedTime + clamped * 10.0 + 1 / 60);
    renderOnce();
    return clamped;
  }

  window.__setIntroProgress = setProgress;

  // Initial synchronous frame at progress 0
  stepScene(0, 1 / 60, 0);
  renderOnce();

  function tick(ts) {
    if (destroyed) return;
    rafId = requestAnimationFrame(tick);
    if (manualOverride) {
      lastTs = ts;
      return;
    }
    const rawDt = (ts - lastTs) * 0.001;
    const dt = Number.isFinite(rawDt) ? clamp(rawDt, 0, 0.05) : 1 / 60;
    lastTs = ts;
    elapsedTime += dt;

    if (isSpaceTweening) {
      scrollProgress = animState.p;
    } else {
      scrollProgress += (targetProgress - scrollProgress) * Math.min(1, dt * 8.5);
      animState.p = scrollProgress;
    }
    stepScene(scrollProgress, dt, elapsedTime);
    renderOnce();
  }
  rafId = requestAnimationFrame(tick);

  return {
    beats: ACT_BEATS,
    ctx,
    sfx,
    setProgress,
    getProgress: () => scrollProgress,
    getCurrentBeat: () => currentBeat,
    goToBeat,
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
      if (spaceTween) spaceTween.kill();
      isSpaceTweening = false;
      if (st) st.kill();
      window.removeEventListener('scroll', onUserScroll);
      window.removeEventListener('pointerdown', onFirstGesture);
      if (muteBtn) muteBtn.removeEventListener('click', onMuteClick);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      if (window.__setIntroProgress === setProgress) {
        delete window.__setIntroProgress;
      }
      if (actSolutionRef && typeof actSolutionRef.destroy === 'function') {
        actSolutionRef.destroy();
      }
      sfx.dispose();
      composer.dispose();
      renderer.dispose();
    },
  };
}
