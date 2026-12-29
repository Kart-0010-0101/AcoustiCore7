import * as THREE from 'three';

const FREQ_BINS = 128;
const TIME_SLICES = 180;
const MAX_FREQ_KHZ = 12.0;
const MAX_TIME_S = 6.0;
const ROW_RATE = TIME_SLICES / MAX_TIME_S; // 30 rows/s -> exact 6.0 s depth window

const PLANE_W = 18.0;
const PLANE_D = 20.0;
const MAX_HEIGHT = 4.65;
const BASE_Y = -1.65;
const FREQ_WARP_EXP = 1.75; // pow(uv.x, 1.75): wide organic 50-600 Hz, crisp 2-10 kHz ridges

const BG_HEX = '#07090d';

const CAMERA_PRESETS = {
  musicLab: { theta: 0.06, phi: 1.14, radius: 24.4, targetY: 0.55 },
  rightHigh: { theta: 0.44, phi: 0.96, radius: 22.8, targetY: 0.15 },
  top: { theta: 0.0, phi: 0.15, radius: 25.2, targetY: -0.6 },
};

const WEIGHT_ENCODE = [0, 85, 170, 255];

const VERTEX_SHADER = /* glsl */ `
  uniform sampler2D uSpecTex;
  uniform sampler2D uMaskTex;
  uniform float uScrollFrac;
  uniform float uMaxHeight;
  uniform float uFreqWarp;
  uniform float uInvBins;
  uniform float uInvSlices;
  uniform float uPlaneW;
  uniform float uPlaneD;

  varying vec2 vUv;
  varying float vFreqUv;
  varying float vTimeUv;
  varying float vAmp;
  varying float vMaskNorm;
  varying float vGain;
  varying float vHeightNorm;
  varying vec3 vNormalW;
  varying vec3 vWorldPos;

  float getMaskGain(float m) {
    // 0 (0x) -> 0.08 (flattened valley), 85 (1x) -> 1.0, 170 (2x) -> 1.18, 255 (4x) -> 1.38
    float g01 = mix(0.08, 1.00, smoothstep(0.06, 0.27, m));
    float g12 = mix(g01,  1.18, smoothstep(0.40, 0.60, m));
    float g23 = mix(g12,  1.38, smoothstep(0.73, 0.93, m));
    return g23;
  }

  float sampleSmoothAmp(float fUv, float tUv) {
    float c = texture2D(uSpecTex, vec2(fUv, tUv)).r;
    float l = texture2D(uSpecTex, vec2(clamp(fUv - uInvBins, 0.0, 1.0), tUv)).r;
    float r = texture2D(uSpecTex, vec2(clamp(fUv + uInvBins, 0.0, 1.0), tUv)).r;
    return c * 0.68 + (l + r) * 0.16;
  }

  float heightAt(vec2 uvCoord) {
    float fUv = pow(clamp(uvCoord.x, 0.0, 1.0), uFreqWarp);
    float tUv = clamp(uvCoord.y - uScrollFrac * uInvSlices, 0.0, 1.0);
    float a = sampleSmoothAmp(fUv, tUv);
    float m = texture2D(uMaskTex, vec2(fUv, 0.5)).r;
    float g = getMaskGain(m);
    // Gentle soft-knee curve keeps low motor waves lush without clipping peaks
    return pow(clamp(a, 0.0, 1.0), 1.08) * g * uMaxHeight;
  }

  void main() {
    float fUv = pow(clamp(uv.x, 0.0, 1.0), uFreqWarp);
    float tUv = clamp(uv.y - uScrollFrac * uInvSlices, 0.0, 1.0);

    float amp = sampleSmoothAmp(fUv, tUv);
    float maskNorm = texture2D(uMaskTex, vec2(fUv, 0.5)).r;
    float gain = getMaskGain(maskNorm);
    float h = pow(clamp(amp, 0.0, 1.0), 1.08) * gain * uMaxHeight;

    vec3 pos = position;
    pos.y += h;

    // Finite-difference normal on the GPU (zero CPU computeVertexNormals cost)
    float epsX = uInvBins;
    float epsZ = uInvSlices;
    float hL = heightAt(vec2(clamp(uv.x - epsX, 0.0, 1.0), uv.y));
    float hR = heightAt(vec2(clamp(uv.x + epsX, 0.0, 1.0), uv.y));
    float hN = heightAt(vec2(uv.x, clamp(uv.y - epsZ, 0.0, 1.0))); // nearer (+Z)
    float hF = heightAt(vec2(uv.x, clamp(uv.y + epsZ, 0.0, 1.0))); // farther (-Z)

    float stepX = 2.0 * epsX * uPlaneW;
    float stepZ = 2.0 * epsZ * uPlaneD;
    vec3 localN = normalize(vec3(hL - hR, stepX * 0.55 + stepZ * 0.45, hF - hN));

    vec4 worldPos = modelMatrix * vec4(pos, 1.0);
    vUv = uv;
    vFreqUv = fUv;
    vTimeUv = tUv;
    vAmp = amp;
    vMaskNorm = maskNorm;
    vGain = gain;
    vHeightNorm = clamp(h / (uMaxHeight * 1.38), 0.0, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * localN);
    vWorldPos = worldPos.xyz;

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uBgColor;
  uniform float uScrollFrac;
  uniform float uInvSlices;
  uniform float uCommitFlash;

  varying vec2 vUv;
  varying float vFreqUv;
  varying float vTimeUv;
  varying float vAmp;
  varying float vMaskNorm;
  varying float vGain;
  varying float vHeightNorm;
  varying vec3 vNormalW;
  varying vec3 vWorldPos;

  // Chrome Music Lab perceptual thermal colormap:
  // #07090d -> #260b3d -> #1c2668 -> #1358a8 -> #06b6d4 -> #10b981 -> #84cc16 -> #facc15 -> #f59e0b
  vec3 thermalRamp(float t) {
    vec3 c0 = vec3(0.027, 0.035, 0.051); // #07090d
    vec3 c1 = vec3(0.149, 0.043, 0.239); // #260b3d deep plum
    vec3 c2 = vec3(0.110, 0.149, 0.408); // #1c2668 indigo
    vec3 c3 = vec3(0.075, 0.345, 0.659); // #1358a8 cobalt
    vec3 c4 = vec3(0.024, 0.714, 0.831); // #06b6d4 cyan
    vec3 c5 = vec3(0.063, 0.725, 0.506); // #10b981 emerald
    vec3 c6 = vec3(0.518, 0.800, 0.086); // #84cc16 lime
    vec3 c7 = vec3(0.980, 0.800, 0.082); // #facc15 molten yellow
    vec3 c8 = vec3(0.961, 0.620, 0.043); // #f59e0b amber

    vec3 col = mix(c0, c1, smoothstep(0.00, 0.12, t));
    col = mix(col, c2, smoothstep(0.12, 0.25, t));
    col = mix(col, c3, smoothstep(0.25, 0.39, t));
    col = mix(col, c4, smoothstep(0.39, 0.53, t));
    col = mix(col, c5, smoothstep(0.53, 0.67, t));
    col = mix(col, c6, smoothstep(0.67, 0.80, t));
    col = mix(col, c7, smoothstep(0.80, 0.92, t));
    col = mix(col, c8, smoothstep(0.92, 1.00, t));
    return col;
  }

  void main() {
    float crit = smoothstep(0.75, 0.95, vMaskNorm);     // 4x critical band
    float watch = smoothstep(0.45, 0.65, vMaskNorm) * (1.0 - crit); // 2x watch band
    float activeMask = smoothstep(0.06, 0.27, vMaskNorm); // 0 when 0x ignored

    // Perceptual energy mapped with mask weighting
    float energy = clamp(pow(clamp(vAmp, 0.0, 1.0), 0.86) * (0.28 + 0.72 * activeMask), 0.0, 1.0);
    energy = clamp(energy + watch * vAmp * 0.08 + crit * vAmp * 0.16, 0.0, 1.0);

    vec3 col = thermalRamp(energy);

    // Subtle crimson-amber hot rim on 4x critical peaks
    vec3 critHot = mix(vec3(0.937, 0.267, 0.267), vec3(0.961, 0.620, 0.043), smoothstep(0.45, 0.92, vAmp));
    col = mix(col, critHot, crit * smoothstep(0.28, 0.82, vAmp) * 0.42);

    // Dim & mark 0x masked valleys with unmistakable crimson hazard stripes
    float nonDc = smoothstep(0.008, 0.014, vFreqUv);
    float ignored = (1.0 - activeMask) * nonDc;
    float stripe = smoothstep(0.42, 0.58, sin((vUv.x * 78.0 + vUv.y * 42.0) * 6.2831853));
    vec3 redMask = mix(vec3(0.24, 0.04, 0.06), vec3(0.58, 0.09, 0.12), stripe);
    vec3 mutedDc = vec3(0.045, 0.055, 0.075);
    col = mix(col, mix(mutedDc, redMask, nonDc), 1.0 - activeMask);

    // Subtle warm Signal Amber floor tint on 2x boost & vivid rose tint on 4x critical lanes
    col = mix(col, vec3(0.45, 0.25, 0.04), watch * 0.36);
    col = mix(col, vec3(0.52, 0.14, 0.22), crit * 0.36);

    // Velvet directional shading & subtle crest specular glint
    vec3 N = normalize(vNormalW);
    vec3 L = normalize(vec3(-0.35, 0.86, 0.55));
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 H = normalize(L + V);

    float diff = clamp(dot(N, L), 0.0, 1.0);
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.8);
    float spec = pow(max(dot(N, H), 0.0), 26.0) * smoothstep(0.10, 0.55, vAmp) * activeMask;

    col *= 0.64 + 0.54 * diff;
    col += col * fresnel * 0.34 * smoothstep(0.08, 0.60, vHeightNorm);
    col += vec3(0.98, 0.95, 0.88) * spec * 0.24;

    // Delicate Chrome Music Lab horizontal wave-slice ribbons (zero chunky wireframe)
    float slicePhase = (vUv.y - uScrollFrac * uInvSlices) * 45.0;
    float ribbonLine = smoothstep(0.84, 0.97, abs(sin(slicePhase * 3.14159265)));
    float ribbonStrength = ribbonLine * smoothstep(0.05, 0.52, vAmp) * mix(0.05, 0.24, activeMask);
    col += mix(col, vec3(0.95, 0.98, 1.0), 0.45) * ribbonStrength;

    // Live incoming front-edge wave crest glow (makes the 0 s Music Lab silhouette pop)
    float frontBand = 1.0 - smoothstep(0.0, 0.045, vUv.y);
    float frontGlow = (1.0 - smoothstep(0.0, 0.032, vUv.y)) * smoothstep(0.03, 0.36, vAmp);
    col += mix(vec3(0.024, 0.714, 0.831), vec3(0.98, 0.82, 0.18), clamp(vAmp * 1.18, 0.0, 1.0)) * frontGlow * 0.68 * activeMask;
    col += critHot * frontGlow * crit * 0.38;

    // Unmistakable front-edge colored strips on active mask lanes (0x red, 2x amber, 4x rose)
    col += frontBand * ignored * vec3(0.94, 0.27, 0.27) * 0.95;
    col += frontBand * watch * vec3(1.0, 0.62, 0.11) * 0.62;
    col += frontBand * crit * vec3(0.98, 0.44, 0.52) * 0.78;

    // Commit flash pulse across masked lanes when Apply Mask fires
    col += (ignored * vec3(0.94, 0.27, 0.27) + watch * vec3(1.0, 0.62, 0.11) + crit * vec3(0.98, 0.44, 0.52)) * uCommitFlash * 0.45;

    // Subtle deep plum/indigo horizon mist before melting into #07090d
    float mistZone = smoothstep(0.38, 0.78, vUv.y) * (1.0 - smoothstep(0.78, 0.99, vUv.y));
    vec3 mistCol = vec3(0.115, 0.055, 0.245); // deep plum-indigo glow
    col = mix(col, mistCol, mistZone * (0.28 + 0.18 * (1.0 - clamp(vAmp, 0.0, 1.0))));

    // Smooth organic fade into #07090d horizon & gentle edge feathering
    float horizonFade = 1.0 - smoothstep(0.60, 0.985, vUv.y);
    float sideFade = smoothstep(0.0, 0.018, vUv.x) * smoothstep(0.0, 0.018, 1.0 - vUv.x);
    float visibilityFade = horizonFade * mix(0.52, 1.0, sideFade);

    col = mix(uBgColor, col, visibilityFade);

    gl_FragColor = vec4(col, 1.0);
  }
`;

function makeTextSprite(text, color = '#94a3b8', scale = 0.5) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = 256;
  canvas.height = 64;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = '500 26px "Space Grotesk"';
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    opacity: 0.88,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale * 2.5, scale * 0.62, 1);
  return sprite;
}

function makeDataTexture(data, width, height) {
  const tex = new THREE.DataTexture(data, width, height, THREE.RedFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

function seedAmbientWaves(specData) {
  // Pre-seed 60 gentle ambient wave slices (fading smoothly out to slice ~84)
  // so the mountain looks alive on the very first rendered frame.
  specData.fill(0);
  for (let row = 0; row < 86; row++) {
    const t = row * 0.14;
    const env = row < 60
      ? 0.78 + 0.22 * Math.cos((row / 60) * Math.PI * 0.5)
      : Math.max(0, 1 - (row - 60) / 26) * 0.78;
    const off = row * FREQ_BINS;

    for (let i = 0; i < FREQ_BINS; i++) {
      const f = i / (FREQ_BINS - 1);
      // Warm low motor harmonic wave + 2x + 3x + distant gentle bearing ridge
      const g1 = Math.exp(-Math.pow((f - 0.032) / 0.022, 2)) * (0.56 + 0.16 * Math.sin(t * 1.1));
      const g2 = Math.exp(-Math.pow((f - 0.085) / 0.028, 2)) * (0.34 + 0.12 * Math.sin(t * 0.8 + 1.1));
      const g3 = Math.exp(-Math.pow((f - 0.23) / 0.036, 2)) * (0.48 + 0.18 * Math.sin(t * 1.45 + 0.6));
      const g4 = Math.exp(-Math.pow((f - 0.46) / 0.042, 2)) * (0.28 + 0.11 * Math.cos(t * 1.2 + 2.0));
      const g5 = Math.exp(-Math.pow((f - 0.70) / 0.055, 2)) * (0.14 + 0.07 * Math.sin(t * 1.9 + 0.3));
      const ripple = 0.045 + 0.025 * Math.sin(f * 36.0 - t * 2.2) + 0.015 * Math.cos(f * 18.0 + t * 1.3);

      const v = Math.max(0, Math.min(1, (g1 + g2 + g3 + g4 + g5 + ripple) * env));
      specData[off + i] = Math.round(v * 255);
    }
  }
}

export function createSpectrogram3D(container, opts = {}) {
  if (!container) {
    throw new Error('createSpectrogram3D requires a container element');
  }

  if (getComputedStyle(container).position === 'static') {
    container.style.position = 'relative';
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG_HEX);

  const initW = Math.max(container.clientWidth || 640, 200);
  const initH = Math.max(container.clientHeight || 360, 160);

  const camera = new THREE.PerspectiveCamera(40, initW / initH, 0.1, 160);
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(initW, initH);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(BG_HEX, 1);
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  renderer.domElement.style.touchAction = 'none';
  renderer.domElement.style.cursor = 'grab';
  container.appendChild(renderer.domElement);

  // Smooth damped orbit camera state — default: iconic Music Lab front-elevated wave curtain
  const target = new THREE.Vector3(0, CAMERA_PRESETS.musicLab.targetY, 0.6);
  const orbit = { ...CAMERA_PRESETS.musicLab };
  const goalOrbit = { ...CAMERA_PRESETS.musicLab };

  function applyCamera() {
    const sinPhi = Math.sin(orbit.phi);
    target.y = orbit.targetY;
    camera.position.set(
      target.x + orbit.radius * sinPhi * Math.sin(orbit.theta),
      target.y + orbit.radius * Math.cos(orbit.phi),
      target.z + orbit.radius * sinPhi * Math.cos(orbit.theta)
    );
    camera.lookAt(target);
  }
  applyCamera();

  // Rolling 128 x 180 spectrum texture + 128 x 1 mask texture
  const specData = new Uint8Array(FREQ_BINS * TIME_SLICES);
  const maskData = new Uint8Array(FREQ_BINS);
  maskData.fill(WEIGHT_ENCODE[1]); // Default 1x normal across all bins
  seedAmbientWaves(specData);

  const specTex = makeDataTexture(specData, FREQ_BINS, TIME_SLICES);
  const maskTex = makeDataTexture(maskData, FREQ_BINS, 1);

  // Interpolation buffers (15 Hz FPGA -> silky 60 fps lerp, 60 fps Mic -> crisp direct)
  const prevRow = new Float32Array(FREQ_BINS);
  const targetRow = new Float32Array(FREQ_BINS);
  const displayRow = new Float32Array(FREQ_BINS);
  for (let i = 0; i < FREQ_BINS; i++) {
    prevRow[i] = specData[i];
    targetRow[i] = specData[i];
    displayRow[i] = specData[i];
  }

  let hasLivePush = false;
  let lastPushMs = 0;
  let avgPushMs = 66.7; // Assumes ~15 Hz FPGA initially; adapts instantly to 60 fps Mic
  let interpElapsed = 0;
  let scrollAccum = 0;
  let specTexDirty = false;
  let maskTexDirty = false;

  // High-res GPU-displaced spectrogram plane
  const geom = new THREE.PlaneGeometry(PLANE_W, PLANE_D, FREQ_BINS - 1, TIME_SLICES - 1);
  geom.rotateX(-Math.PI / 2);
  // Expand bounds for GPU vertex displacement so frustumCulled = true never clips peaks
  geom.boundingBox = new THREE.Box3(
    new THREE.Vector3(-PLANE_W / 2 - 0.5, -0.5, -PLANE_D / 2 - 0.5),
    new THREE.Vector3(PLANE_W / 2 + 0.5, MAX_HEIGHT * 1.45 + 0.5, PLANE_D / 2 + 0.5)
  );
  geom.boundingSphere = new THREE.Sphere(
    new THREE.Vector3(0, MAX_HEIGHT * 0.7, 0),
    Math.hypot(PLANE_W / 2 + 0.5, MAX_HEIGHT * 0.75 + 0.5, PLANE_D / 2 + 0.5)
  );

  const uniforms = {
    uSpecTex: { value: specTex },
    uMaskTex: { value: maskTex },
    uScrollFrac: { value: 0 },
    uMaxHeight: { value: MAX_HEIGHT },
    uFreqWarp: { value: FREQ_WARP_EXP },
    uInvBins: { value: 1 / (FREQ_BINS - 1) },
    uInvSlices: { value: 1 / (TIME_SLICES - 1) },
    uPlaneW: { value: PLANE_W },
    uPlaneD: { value: PLANE_D },
    uBgColor: { value: new THREE.Vector3(7 / 255, 9 / 255, 13 / 255) },
    uCommitFlash: { value: 0 },
  };

  const surfaceMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    side: THREE.DoubleSide,
  });

  const surfaceMesh = new THREE.Mesh(geom, surfaceMat);
  surfaceMesh.position.y = BASE_Y;
  surfaceMesh.frustumCulled = true;
  scene.add(surfaceMesh);

  // Optional minimal axis overlay (HIDDEN by default -> borderless clean viewport!)
  const axisGroup = new THREE.Group();
  axisGroup.visible = false;

  const x0 = -PLANE_W / 2;
  const x1 = PLANE_W / 2;
  const zNear = PLANE_D / 2;
  const zFar = -PLANE_D / 2;
  const y0 = BASE_Y;
  const yTop = BASE_Y + MAX_HEIGHT;

  const axisVerts = [
    // Front frequency baseline
    x0, y0, zNear, x1, y0, zNear,
    // Right time baseline
    x1, y0, zNear, x1, y0, zFar,
    // Front-left dB vertical stem
    x0, y0, zNear, x0, yTop, zNear,
  ];

  // Subtle log-warped frequency tick marks matching pow(uv.x, 1.75)
  const freqTicks = [
    { khz: 0.1, label: '0.1' },
    { khz: 0.5, label: '0.5' },
    { khz: 1, label: '1' },
    { khz: 2, label: '2' },
    { khz: 4, label: '4' },
    { khz: 6, label: '6' },
    { khz: 9, label: '9' },
    { khz: 12, label: '12 kHz' },
  ];
  freqTicks.forEach(({ khz, label }) => {
    const u = Math.pow(khz / MAX_FREQ_KHZ, 1 / FREQ_WARP_EXP);
    const x = x0 + u * PLANE_W;
    axisVerts.push(x, y0, zNear, x, y0, zNear + 0.35);
    const sp = makeTextSprite(label, '#94a3b8', 0.44);
    sp.position.set(x, y0 - 0.12, zNear + 0.95);
    axisGroup.add(sp);
  });

  // Time ticks: 0 to -6 s along right edge
  [0, 2, 4, 6].forEach((sec) => {
    const z = zNear - (sec / MAX_TIME_S) * PLANE_D;
    axisVerts.push(x1, y0, z, x1 + 0.38, y0, z);
    const sp = makeTextSprite(sec === 0 ? '0 s' : `-${sec} s`, '#94a3b8', 0.44);
    sp.position.set(x1 + 1.08, y0, z);
    axisGroup.add(sp);
  });

  // Amplitude ticks (dB) along front-left vertical stem
  [
    { norm: 1.0, label: '0 dB' },
    { norm: 0.66, label: '-24 dB' },
    { norm: 0.33, label: '-48 dB' },
    { norm: 0.0, label: '-72 dB' },
  ].forEach(({ norm, label }) => {
    const y = y0 + norm * MAX_HEIGHT;
    axisVerts.push(x0 - 0.32, y, zNear, x0, y, zNear);
    const sp = makeTextSprite(label, '#94a3b8', 0.42);
    sp.position.set(x0 - 1.12, y, zNear);
    axisGroup.add(sp);
  });

  const axisGeo = new THREE.BufferGeometry();
  axisGeo.setAttribute('position', new THREE.Float32BufferAttribute(axisVerts, 3));
  const axisMat = new THREE.LineBasicMaterial({
    color: '#64748b',
    transparent: true,
    opacity: 0.55,
  });
  axisGroup.add(new THREE.LineSegments(axisGeo, axisMat));
  scene.add(axisGroup);

  // Top-left dark game-HUD active mask layer pill (hidden when all bins 1..127 are 1x)
  const maskBadge = document.createElement('div');
  maskBadge.className = 'spec3d-mask-badge';
  maskBadge.style.cssText = [
    'position:absolute',
    'top:10px',
    'left:10px',
    'z-index:10',
    'display:none',
    'align-items:center',
    'gap:6px',
    'padding:4px 8px',
    'background:rgba(7,9,13,0.9)',
    'border:2px solid #263142',
    'border-top:2px solid #ef4444',
    'box-shadow:0 3px 0 #04060a',
    "font-family:'Silkscreen','Space Grotesk',monospace",
    'font-size:8px',
    'letter-spacing:0.03em',
    'color:#fecaca',
    'pointer-events:none',
  ].join(';');
  container.appendChild(maskBadge);

  // Subtle top-right dark monochrome pixel-bevel HUD buttons (Music Lab / Right high / Top / Axis)
  const hud = document.createElement('div');
  hud.style.cssText = [
    'position:absolute',
    'top:10px',
    'right:10px',
    'z-index:10',
    'display:flex',
    'align-items:center',
    'gap:4px',
    'background:rgba(7,9,13,0.86)',
    'border:2px solid #04060a',
    'box-shadow:inset 0 1px 0 #242c3b, 0 2px 0 rgba(0,0,0,0.65)',
    'border-radius:0px',
    'padding:3px',
    'font-family:"Silkscreen","Space Grotesk",monospace',
    'font-size:9px',
    'letter-spacing:0.04em',
  ].join(';');

  const basePillCss = [
    'background:#1a212e',
    'border:1px solid #05070b',
    'color:#94a3b8',
    'border-radius:0px',
    'padding:3px 7px 4px',
    'line-height:1.15',
    'font-family:"Silkscreen","Space Grotesk",monospace',
    'font-size:9px',
    'letter-spacing:0.03em',
    'cursor:pointer',
    'white-space:nowrap',
    'box-shadow:inset 0 1px 0 #334055, inset 0 -2px 0 #0c1018',
    'transition:background 90ms, color 90ms, transform 60ms linear, box-shadow 60ms linear',
  ].join(';');

  function setPillActive(btn, active) {
    btn.style.background = active ? '#242c3b' : '#11161f';
    btn.style.color = active ? '#f4f6f9' : '#94a3b8';
    btn.style.borderColor = active ? '#38bdf8' : '#05070b';
    btn.style.boxShadow = active
      ? 'inset 0 2px 0 rgba(56,189,248,0.35), inset 0 -2px 0 #0b1018'
      : 'inset 0 1px 0 #2b3547, inset 0 -2px 0 #090c12';
  }

  const presetButtons = [];
  [
    { key: 'musicLab', label: 'Music Lab' },
    { key: 'rightHigh', label: 'Right high' },
    { key: 'top', label: 'Top' },
  ].forEach(({ key, label }, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.style.cssText = basePillCss;
    setPillActive(btn, idx === 0);
    btn.addEventListener('pointerdown', () => {
      btn.style.transform = 'translateY(1px)';
    });
    btn.addEventListener('pointerup', () => {
      btn.style.transform = '';
    });
    btn.addEventListener('pointerleave', () => {
      btn.style.transform = '';
    });
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      Object.assign(goalOrbit, CAMERA_PRESETS[key]);
      presetButtons.forEach((b) => setPillActive(b, b === btn));
    });
    presetButtons.push(btn);
    hud.appendChild(btn);
  });

  const divider = document.createElement('span');
  divider.style.cssText = 'width:1px;height:14px;background:#242c3b;margin:0 1px;';
  hud.appendChild(divider);

  let showAxis = false;
  const axisBtn = document.createElement('button');
  axisBtn.type = 'button';
  axisBtn.textContent = 'Axis';
  axisBtn.setAttribute('aria-pressed', 'false');
  axisBtn.style.cssText = basePillCss;
  setPillActive(axisBtn, false);
  axisBtn.addEventListener('pointerdown', () => {
    axisBtn.style.transform = 'translateY(1px)';
  });
  axisBtn.addEventListener('pointerup', () => {
    axisBtn.style.transform = '';
  });
  axisBtn.addEventListener('pointerleave', () => {
    axisBtn.style.transform = '';
  });
  axisBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    showAxis = !showAxis;
    axisGroup.visible = showAxis;
    axisBtn.setAttribute('aria-pressed', String(showAxis));
    setPillActive(axisBtn, showAxis);
  });
  hud.appendChild(axisBtn);
  container.appendChild(hud);

  // Subtle bottom-left Shift+Drag mask hint chip
  const shiftHint = document.createElement('div');
  shiftHint.className = 'spec3d-shift-hint';
  shiftHint.textContent = 'SHIFT + DRAG TO MASK · DRAG TO ORBIT';
  shiftHint.style.cssText = [
    'position:absolute',
    'bottom:10px',
    'left:10px',
    'z-index:10',
    'display:none',
    'padding:3px 7px',
    'background:rgba(7,9,13,0.82)',
    'border:1px solid #263142',
    "font-family:'Silkscreen','Space Grotesk',monospace",
    'font-size:7.5px',
    'letter-spacing:0.03em',
    'color:#94a3b8',
    'pointer-events:none',
  ].join(';');
  container.appendChild(shiftHint);

  // Raycaster for Shift+Drag frequency-band mask painting directly on the 3D plane
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  const maskPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BASE_Y);
  const hitPt = new THREE.Vector3();

  function clientPosToBin(clientX, clientY) {
    const r = renderer.domElement.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return -1;
    pointerNdc.x = ((clientX - r.left) / r.width) * 2 - 1;
    pointerNdc.y = -((clientY - r.top) / r.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);
    const hit = raycaster.ray.intersectPlane(maskPlane, hitPt);
    const u = hit
      ? Math.max(0, Math.min(1, (hit.x + PLANE_W / 2) / PLANE_W))
      : Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    const fUv = Math.pow(u, FREQ_WARP_EXP);
    return Math.max(1, Math.min(FREQ_BINS - 1, Math.floor(fUv * (FREQ_BINS - 1))));
  }

  // Pointer drag orbit + Shift+Drag mask paint + wheel zoom
  let isDragging = false;
  let isMaskPainting = false;
  let lastPaintBin = -1;
  let lastX = 0;
  let lastY = 0;

  function onKeyChange(e) {
    if (e.key === 'Shift' && !isDragging && !isMaskPainting) {
      renderer.domElement.style.cursor = e.type === 'keydown' ? 'crosshair' : 'grab';
    }
  }

  function onPointerDown(e) {
    if (e.shiftKey && typeof opts.onPaintMask === 'function') {
      isMaskPainting = true;
      const b = clientPosToBin(e.clientX, e.clientY);
      if (b >= 1) {
        lastPaintBin = b;
        opts.onPaintMask(b, b);
      }
      renderer.domElement.style.cursor = 'crosshair';
      try { renderer.domElement.setPointerCapture(e.pointerId); } catch (_) {}
      e.preventDefault();
      return;
    }
    isDragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    renderer.domElement.style.cursor = 'grabbing';
  }

  function onPointerMove(e) {
    if (isMaskPainting && typeof opts.onPaintMask === 'function') {
      const b = clientPosToBin(e.clientX, e.clientY);
      if (b >= 1) {
        opts.onPaintMask(lastPaintBin >= 1 ? lastPaintBin : b, b);
        lastPaintBin = b;
      }
      return;
    }
    if (!isDragging) {
      renderer.domElement.style.cursor = e.shiftKey ? 'crosshair' : 'grab';
      return;
    }
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    goalOrbit.theta -= dx * 0.0075;
    goalOrbit.phi = Math.max(0.14, Math.min(1.48, goalOrbit.phi - dy * 0.0065));
  }

  function onPointerUp(e) {
    if (isMaskPainting) {
      isMaskPainting = false;
      lastPaintBin = -1;
      if (typeof opts.onPaintEnd === 'function') opts.onPaintEnd();
    }
    isDragging = false;
    renderer.domElement.style.cursor = (e && e.shiftKey) ? 'crosshair' : 'grab';
  }

  function onWheel(e) {
    e.preventDefault();
    goalOrbit.radius = Math.max(9.5, Math.min(34.0, goalOrbit.radius + e.deltaY * 0.012));
  }

  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  window.addEventListener('keydown', onKeyChange);
  window.addEventListener('keyup', onKeyChange);
  renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

  // Shift rolling buffer down by 1 time slice (row 0 = newest at front z=+10)
  function shiftHistoryRow(rowSource) {
    specData.copyWithin(FREQ_BINS, 0, (TIME_SLICES - 1) * FREQ_BINS);
    for (let i = 0; i < FREQ_BINS; i++) {
      specData[i] = Math.max(0, Math.min(255, Math.round(rowSource[i])));
    }
    specTexDirty = true;
  }

  // Render loop (paused cleanly when setVisible(false))
  let visible = false;
  let rafId = 0;
  let disposed = false;
  let lastFrameMs = 0;

  function renderFrame(now) {
    if (disposed || !visible) {
      rafId = 0;
      return;
    }

    const dt = lastFrameMs > 0 ? Math.min(0.06, Math.max(0.001, (now - lastFrameMs) / 1000)) : 1 / 60;
    lastFrameMs = now;

    if (uniforms.uCommitFlash.value > 0) {
      uniforms.uCommitFlash.value = Math.max(0, uniforms.uCommitFlash.value - dt * 2.4);
    }

    // Smooth camera orbit easing
    const camLerp = 1 - Math.exp(-dt * 9.0);
    orbit.theta += (goalOrbit.theta - orbit.theta) * camLerp;
    orbit.phi += (goalOrbit.phi - orbit.phi) * camLerp;
    orbit.radius += (goalOrbit.radius - orbit.radius) * camLerp;
    orbit.targetY += (goalOrbit.targetY - orbit.targetY) * camLerp;
    applyCamera();

    // Silky 60 fps interpolation for 15 Hz FPGA frames; direct crisp tracking for 60 fps Mic
    if (hasLivePush) {
      const highRateMic = avgPushMs < 26.0;
      if (highRateMic) {
        for (let i = 0; i < FREQ_BINS; i++) {
          displayRow[i] = targetRow[i];
          specData[i] = Math.max(0, Math.min(255, Math.round(displayRow[i])));
        }
        specTexDirty = true;
        uniforms.uScrollFrac.value = 0;
      } else {
        interpElapsed += dt;
        const span = Math.max(0.025, avgPushMs / 1000);
        const alpha = Math.min(1, interpElapsed / span);
        for (let i = 0; i < FREQ_BINS; i++) {
          const val = prevRow[i] + (targetRow[i] - prevRow[i]) * alpha;
          displayRow[i] = val;
          specData[i] = Math.max(0, Math.min(255, Math.round(val)));
        }
        specTexDirty = true;

        scrollAccum += dt * ROW_RATE;
        let shifts = 0;
        while (scrollAccum >= 1 && shifts < 3) {
          scrollAccum -= 1;
          shiftHistoryRow(displayRow);
          shifts++;
        }
        if (scrollAccum > 1) scrollAccum = 0;
        uniforms.uScrollFrac.value = scrollAccum;
      }
    }

    if (specTexDirty) {
      specTex.needsUpdate = true;
      specTexDirty = false;
    }
    if (maskTexDirty) {
      maskTex.needsUpdate = true;
      maskTexDirty = false;
    }

    renderer.render(scene, camera);
    rafId = requestAnimationFrame(renderFrame);
  }

  function resize() {
    if (disposed) return;
    const w = Math.max(container.clientWidth || 1, 1);
    const h = Math.max(container.clientHeight || 1, 1);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    if (visible) {
      if (specTexDirty) {
        specTex.needsUpdate = true;
        specTexDirty = false;
      }
      if (maskTexDirty) {
        maskTex.needsUpdate = true;
        maskTexDirty = false;
      }
      renderer.render(scene, camera);
    }
  }

  function pushSpectrum(uint8Array128) {
    if (disposed || !uint8Array128 || uint8Array128.length === 0) return;

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (lastPushMs > 0) {
      const dtMs = Math.max(8, Math.min(250, now - lastPushMs));
      avgPushMs = avgPushMs * 0.72 + dtMs * 0.28;
    }
    lastPushMs = now;

    const len = Math.min(FREQ_BINS, uint8Array128.length);
    for (let i = 0; i < FREQ_BINS; i++) {
      prevRow[i] = hasLivePush ? displayRow[i] : uint8Array128[Math.min(i, len - 1)];
      targetRow[i] = i < len ? uint8Array128[i] : 0;
    }
    interpElapsed = 0;

    // Immediately shift rows when hidden (pre-seeding) or on 60 fps Mic direct feed
    if (!visible || !rafId || avgPushMs < 26.0 || !hasLivePush) {
      for (let i = 0; i < FREQ_BINS; i++) {
        displayRow[i] = targetRow[i];
      }
      shiftHistoryRow(displayRow);
      uniforms.uScrollFrac.value = 0;
      scrollAccum = 0;
    }
    hasLivePush = true;
  }

  function setMask(uint8Array128, maskOpts = {}) {
    if (disposed || !uint8Array128 || uint8Array128.length === 0) return;
    const staged = Boolean(maskOpts && maskOpts.staged);
    const len = Math.min(FREQ_BINS, uint8Array128.length);
    let nZero = 0;
    let nBoost = 0;
    let nCrit = 0;
    for (let i = 0; i < FREQ_BINS; i++) {
      const w = i < len ? (uint8Array128[i] & 3) : 1;
      maskData[i] = WEIGHT_ENCODE[w];
      if (i >= 1) {
        if (w === 0) nZero++;
        else if (w === 2) nBoost++;
        else if (w === 3) nCrit++;
      }
    }
    const parts = [];
    if (nZero > 0) parts.push(`${nZero}B 0X NOTCH`);
    if (nBoost > 0) parts.push(`${nBoost}B 2X BOOST`);
    if (nCrit > 0) parts.push(`${nCrit}B 4X CRIT`);
    if (parts.length > 0) {
      if (staged) {
        maskBadge.style.borderTopColor = '#ff9f1c';
        maskBadge.style.color = '#fff4df';
        maskBadge.textContent = `STAGED MASK: ${parts.join(' · ')} · HIT APPLY`;
      } else {
        const topCol = nZero > 0 ? '#ef4444' : (nCrit > 0 ? '#fb7185' : '#ff9f1c');
        maskBadge.style.borderTopColor = topCol;
        maskBadge.style.color = nZero > 0 ? '#fecaca' : (nCrit > 0 ? '#ffe4e6' : '#fff4df');
        maskBadge.textContent = `MASK LAYER: ${parts.join(' · ')}`;
        if (hasLivePush) uniforms.uCommitFlash.value = 1.0;
      }
      maskBadge.style.display = visible ? 'inline-flex' : 'none';
    } else {
      maskBadge.textContent = '';
      maskBadge.style.display = 'none';
    }
    maskTexDirty = true;
    maskTex.needsUpdate = true;
  }

  function setVisible(bool) {
    const next = Boolean(bool);
    if (next === visible) return;
    visible = next;
    hud.style.display = visible ? 'flex' : 'none';
    shiftHint.style.display = visible ? 'block' : 'none';
    maskBadge.style.display = visible && maskBadge.textContent ? 'inline-flex' : 'none';
    if (!visible) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      lastFrameMs = 0;
      return;
    }
    resize();
    if (!rafId && !disposed) {
      lastFrameMs = 0;
      rafId = requestAnimationFrame(renderFrame);
    }
  }

  function dispose() {
    disposed = true;
    visible = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    renderer.domElement.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerUp);
    window.removeEventListener('keydown', onKeyChange);
    window.removeEventListener('keyup', onKeyChange);
    renderer.domElement.removeEventListener('wheel', onWheel);

    geom.dispose();
    surfaceMat.dispose();
    specTex.dispose();
    maskTex.dispose();
    axisGeo.dispose();
    axisMat.dispose();
    axisGroup.traverse((obj) => {
      if (obj.isSprite) {
        if (obj.material.map) obj.material.map.dispose();
        obj.material.dispose();
      }
    });
    renderer.dispose();
    hud.remove();
    shiftHint.remove();
    maskBadge.remove();
    renderer.domElement.remove();
  }

  hud.style.display = 'none';

  return {
    pushSpectrum,
    setMask,
    resize,
    setVisible,
    dispose,
  };
}
