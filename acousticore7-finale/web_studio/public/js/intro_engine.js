import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import gsap from 'gsap';
import ScrollTrigger from 'gsap/ScrollTrigger';
import * as pbr from './textures_pbr.js';
import { createActF1 } from './act_f1.js';
import { createActJet } from './act_jet.js';
import { createActSolution } from './act_solution.js';

gsap.registerPlugin(ScrollTrigger);

export const ACT_BEATS = [0.04, 0.18, 0.30, 0.45, 0.58, 0.72, 0.81, 0.94];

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
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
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
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(width, height, false);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0e14);
  scene.fog = new THREE.FogExp2(0x1f1916, 0.0018);

  const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 2500);
  camera.position.set(0, 18, 42);
  camera.updateProjectionMatrix();

  // Dynamic Lighting (no slow GI)
  const sunLight = new THREE.DirectionalLight(0xffcb8c, 3.0);
  sunLight.position.set(-48, 22, -62);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 170;
  const sBounds = 40;
  sunLight.shadow.camera.left = -sBounds;
  sunLight.shadow.camera.right = sBounds;
  sunLight.shadow.camera.top = sBounds;
  sunLight.shadow.camera.bottom = -sBounds;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.03;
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
    createSSSCloudMaterial: createSSSCloudMaterialFactory(defaultSunDir),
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

  // Scroll & Animation State
  let scrollProgress = 0;
  let targetProgress = 0;
  let manualOverride = false;
  let destroyed = false;
  let rafId = 0;
  let lastTs = performance.now();
  let elapsedTime = 0;

  function applyVisibilityCulling(p) {
    if (actF1?.group) actF1.group.visible = p <= 0.545;
    if (actJet?.group) actJet.group.visible = p >= 0.495 && p < 0.785;
  }

  function stepScene(p, dt, time) {
    applyVisibilityCulling(p);
    if (p >= 0.78) {
      shockwaves.clear();
      particles.clear();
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
  }

  function renderOnce() {
    composer.render();
  }

  // Smooth scroll-to-beat navigation via GSAP (no ScrollToPlugin needed)
  let scrollTween = null;
  function scrollToProgress(p, duration = 0.95) {
    const clamped = clamp(p, 0, 1);
    const maxScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 0);
    if (maxScroll <= 0) {
      manualOverride = true;
      scrollProgress = clamped;
      targetProgress = clamped;
      stepScene(clamped, 1 / 60, elapsedTime);
      renderOnce();
      return;
    }
    manualOverride = false;
    if (scrollTween) scrollTween.kill();
    const proxy = { y: window.scrollY };
    scrollTween = gsap.to(proxy, {
      y: clamped * maxScroll,
      duration,
      ease: 'power3.inOut',
      onUpdate: () => window.scrollTo(0, proxy.y),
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

  function goToBeat(index, duration = 0.95) {
    const clampedIdx = clamp(index, 0, ACT_BEATS.length - 1);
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
        if (!manualOverride) {
          targetProgress = self.progress;
        }
      },
    });
  }

  const onUserScroll = () => {
    if (manualOverride) manualOverride = false;
  };
  window.addEventListener('scroll', onUserScroll, { passive: true });

  // Keyboard beat navigation (ArrowRight/Left, Space, PageUp/PageDown)
  const onKeyDown = (e) => {
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const cur = findNearestBeatIndex(scrollProgress);
    if (e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey)) {
      e.preventDefault();
      goToBeat(cur + 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey)) {
      e.preventDefault();
      goToBeat(cur - 1);
    }
  };
  window.addEventListener('keydown', onKeyDown);

  const onResize = () => {
    const w = canvas.clientWidth || window.innerWidth || 1440;
    const h = canvas.clientHeight || window.innerHeight || 900;
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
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

  // Deterministic QA / programmatic scrub hook
  function setProgress(p, { syncScroll = false } = {}) {
    const clamped = clamp(Number(p) || 0, 0, 1);
    manualOverride = true;
    scrollProgress = clamped;
    targetProgress = clamped;
    if (syncScroll) {
      const maxScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 0);
      window.scrollTo(0, clamped * maxScroll);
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
    const dt = Math.min((ts - lastTs) * 0.001, 0.05);
    lastTs = ts;
    elapsedTime += dt;

    scrollProgress += (targetProgress - scrollProgress) * Math.min(1, dt * 8.5);
    stepScene(scrollProgress, dt, elapsedTime);
    renderOnce();
  }
  rafId = requestAnimationFrame(tick);

  return {
    beats: ACT_BEATS,
    ctx,
    setProgress,
    getProgress: () => scrollProgress,
    goToBeat,
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
      if (scrollTween) scrollTween.kill();
      if (st) st.kill();
      window.removeEventListener('scroll', onUserScroll);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      if (window.__setIntroProgress === setProgress) {
        delete window.__setIntroProgress;
      }
      composer.dispose();
      renderer.dispose();
    },
  };
}
