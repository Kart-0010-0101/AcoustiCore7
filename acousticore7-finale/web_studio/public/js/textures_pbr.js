import * as THREE from 'three';

// Shared offscreen canvas cache so Sobel normal generation runs once per texture type.
// Each returned THREE.CanvasTexture is lightweight so callers can mutate .repeat/.offset safely.
const canvasCache = new Map();

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

// Fast tileable integer-period value noise for seamless PBR maps.
function makeTileableNoise(periodX, periodY, seed) {
  const rand = mulberry32(seed);
  const grid = new Float32Array(periodX * periodY);
  for (let i = 0; i < grid.length; i++) grid[i] = rand();

  return function sample(u, v) {
    let x = ((u % 1) + 1) % 1 * periodX;
    let y = ((v % 1) + 1) % 1 * periodY;
    const x0 = Math.floor(x) % periodX;
    const y0 = Math.floor(y) % periodY;
    const x1 = (x0 + 1) % periodX;
    const y1 = (y0 + 1) % periodY;
    const fx = smoothstep(x - Math.floor(x));
    const fy = smoothstep(y - Math.floor(y));
    const v00 = grid[y0 * periodX + x0];
    const v10 = grid[y0 * periodX + x1];
    const v01 = grid[y1 * periodX + x0];
    const v11 = grid[y1 * periodX + x1];
    return lerp(lerp(v00, v10, fx), lerp(v01, v11, fx), fy);
  };
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// Sobel heightfield -> tangent-space normal map canvas (wrappable edges).
function heightToNormalCanvas(heights, w, h, strength = 2.6, wrap = true) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  const data = img.data;

  const at = (x, y) => {
    if (wrap) {
      x = ((x % w) + w) % w;
      y = ((y % h) + h) % h;
    } else {
      x = x < 0 ? 0 : x >= w ? w - 1 : x;
      y = y < 0 ? 0 : y >= h ? h - 1 : y;
    }
    return heights[y * w + x];
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = at(x - 1, y - 1);
      const t = at(x, y - 1);
      const tr = at(x + 1, y - 1);
      const l = at(x - 1, y);
      const r = at(x + 1, y);
      const bl = at(x - 1, y + 1);
      const b = at(x, y + 1);
      const br = at(x + 1, y + 1);

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1.0;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function grayscaleCanvas(values, w, h) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  const data = img.data;
  for (let i = 0; i < w * h; i++) {
    const v = Math.round(clamp01(values[i]) * 255);
    const idx = i * 4;
    data[idx] = v;
    data[idx + 1] = v;
    data[idx + 2] = v;
    data[idx + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function makeTex(canvas, { repeatX = 1, repeatY = 1, srgb = false, wrap = THREE.RepeatWrapping } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function getOrBuild(key, builder) {
  let entry = canvasCache.get(key);
  if (!entry) {
    entry = builder();
    canvasCache.set(key, entry);
  }
  return entry;
}

function wrapPBRSet(canvases, { repeatX = 1, repeatY = 1, wrap = THREE.RepeatWrapping } = {}) {
  const out = {
    map: makeTex(canvases.albedo, { repeatX, repeatY, srgb: true, wrap }),
    normalMap: makeTex(canvases.normal, { repeatX, repeatY, srgb: false, wrap }),
    roughnessMap: makeTex(canvases.roughness, { repeatX, repeatY, srgb: false, wrap }),
    metalnessMap: makeTex(canvases.metalness, { repeatX, repeatY, srgb: false, wrap }),
    displacementMap: makeTex(canvases.displacement, { repeatX, repeatY, srgb: false, wrap }),
  };
  out.bumpMap = out.displacementMap;
  if (canvases.emissive) {
    out.emissiveMap = makeTex(canvases.emissive, { repeatX, repeatY, srgb: true, wrap });
  }
  if (canvases.alpha) {
    out.alphaMap = makeTex(canvases.alpha, { repeatX, repeatY, srgb: false, wrap });
  }
  return out;
}

/**
 * Granular dark racing asphalt with subtle rubber groove streaks, normal & displacement maps.
 */
export function createAsphaltPBR(options = {}) {
  const canvases = getOrBuild('asphalt', () => {
    const w = 512;
    const h = 512;
    const n1 = makeTileableNoise(8, 8, 101);
    const n2 = makeTileableNoise(24, 24, 202);
    const n3 = makeTileableNoise(64, 64, 303);
    const rand = mulberry32(404);

    const heights = new Float32Array(w * h);
    const rough = new Float32Array(w * h);
    const metal = new Float32Array(w * h);
    const albedo = makeCanvas(w, h);
    const actx = albedo.getContext('2d');
    const aImg = actx.createImageData(w, h);
    const ad = aImg.data;

    for (let y = 0; y < h; y++) {
      const v = y / h;
      for (let x = 0; x < w; x++) {
        const u = x / w;
        const idx = y * w + x;

        // Dual racing-line rubber groove tracks along V (U ~ 0.28 and 0.72)
        const trackA = Math.exp(-Math.pow((u - 0.28) / 0.11, 2));
        const trackB = Math.exp(-Math.pow((u - 0.72) / 0.11, 2));
        const groove = Math.max(trackA, trackB);
        const streak = 0.5 + 0.5 * Math.sin(u * Math.PI * 18 + n1(u, v) * 2.2);

        const macro = n1(u, v) * 0.5 + n2(u, v) * 0.32 + n3(u, v) * 0.18;
        const grit = rand();
        const pebble = grit > 0.96 ? 0.24 : grit > 0.86 ? 0.1 : -0.05 * grit;

        const hVal = clamp01(0.46 + (macro - 0.5) * 0.42 + pebble - groove * 0.08);
        heights[idx] = hVal;

        // Rubberized grooves are slightly darker and glossier (lower roughness).
        const base = 30 + macro * 26 + (grit > 0.975 ? 40 : (grit - 0.5) * 14);
        const darkFactor = 1.0 - groove * (0.28 + 0.12 * streak);
        const p = idx * 4;
        ad[p] = Math.round(clamp01((base * darkFactor) / 255) * 255);
        ad[p + 1] = Math.round(clamp01(((base + 1) * darkFactor) / 255) * 255);
        ad[p + 2] = Math.round(clamp01(((base + 5) * darkFactor) / 255) * 255);
        ad[p + 3] = 255;

        rough[idx] = clamp01(0.84 - groove * (0.26 + 0.08 * streak) + (rand() - 0.5) * 0.12);
        metal[idx] = grit > 0.97 ? 0.22 : 0.04;
      }
    }
    actx.putImageData(aImg, 0, 0);

    return {
      albedo,
      normal: heightToNormalCanvas(heights, w, h, 3.8, true),
      roughness: grayscaleCanvas(rough, w, h),
      metalness: grayscaleCanvas(metal, w, h),
      displacement: grayscaleCanvas(heights, w, h),
    };
  });

  return wrapPBRSet(canvases, {
    repeatX: options.repeatX ?? 4,
    repeatY: options.repeatY ?? 18,
  });
}

/**
 * Diagonal 2x2 twill carbon-fiber weave PBR set for F1 chassis & aero.
 */
export function createCarbonWeavePBR(options = {}) {
  const canvases = getOrBuild('carbon_weave', () => {
    const w = 256;
    const h = 256;
    const cells = 16; // 16x16 threads per tile -> crisp 2x2 twill
    const heights = new Float32Array(w * h);
    const rough = new Float32Array(w * h);
    const metal = new Float32Array(w * h);
    const albedo = makeCanvas(w, h);
    const actx = albedo.getContext('2d');
    const aImg = actx.createImageData(w, h);
    const ad = aImg.data;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const cx = (x / w) * cells;
        const cy = (y / h) * cells;
        const ix = Math.floor(cx);
        const iy = Math.floor(cy);
        const fx = cx - ix;
        const fy = cy - iy;

        // 2x2 diagonal twill weave pattern
        const phase = (ix + iy) % 4;
        const isWarp = phase < 2;

        // Thread cross-section crown + fine micro-filament striations
        const arch = isWarp ? Math.sin(fx * Math.PI) : Math.sin(fy * Math.PI);
        const filament = isWarp
          ? 0.5 + 0.5 * Math.sin(fy * Math.PI * 10)
          : 0.5 + 0.5 * Math.sin(fx * Math.PI * 10);
        const seam = Math.pow(Math.max(0.0, arch), 0.55);

        const idx = y * w + x;
        const hVal = clamp01(0.18 + seam * 0.65 + (filament - 0.5) * 0.08 + (isWarp ? 0.06 : 0.0));
        heights[idx] = hVal;

        // Optical anisotropy look: warp vs weft bands catch light differently
        const lum = isWarp ? lerp(18, 52, seam) : lerp(12, 34, seam);
        const p = idx * 4;
        ad[p] = Math.round(lum + filament * 4);
        ad[p + 1] = Math.round(lum + 2 + filament * 5);
        ad[p + 2] = Math.round(lum + 7 + filament * 6);
        ad[p + 3] = 255;

        // Clearcoated carbon resin has low-medium roughness with alternating sheen
        rough[idx] = clamp01((isWarp ? 0.24 : 0.36) + (1 - seam) * 0.24);
        metal[idx] = clamp01((isWarp ? 0.35 : 0.22) * seam + 0.08);
      }
    }
    actx.putImageData(aImg, 0, 0);

    return {
      albedo,
      normal: heightToNormalCanvas(heights, w, h, 3.2, true),
      roughness: grayscaleCanvas(rough, w, h),
      metalness: grayscaleCanvas(metal, w, h),
      displacement: grayscaleCanvas(heights, w, h),
    };
  });

  return wrapPBRSet(canvases, {
    repeatX: options.repeatX ?? 4,
    repeatY: options.repeatY ?? 4,
  });
}

/**
 * Radially-turned bearing steel. When withWear=true, adds amber/crimson
 * fatigue scoring grooves, micro-spalling pits, and emissive wear mask.
 */
export function createMachinedSteelPBR(withWear = false) {
  const key = withWear ? 'machined_steel_wear' : 'machined_steel_clean';
  const canvases = getOrBuild(key, () => {
    const w = 512;
    const h = 512;
    const n1 = makeTileableNoise(12, 12, 515);
    const n2 = makeTileableNoise(48, 8, 616);
    const n3 = makeTileableNoise(96, 96, 717);
    const rand = mulberry32(withWear ? 888 : 777);

    const heights = new Float32Array(w * h);
    const rough = new Float32Array(w * h);
    const metal = new Float32Array(w * h);
    const albedo = makeCanvas(w, h);
    const actx = albedo.getContext('2d');
    const aImg = actx.createImageData(w, h);
    const ad = aImg.data;

    const emissive = makeCanvas(w, h);
    const ectx = emissive.getContext('2d');
    const eImg = ectx.createImageData(w, h);
    const ed = eImg.data;

    for (let y = 0; y < h; y++) {
      const v = y / h;
      const dy = v - 0.5;
      for (let x = 0; x < w; x++) {
        const u = x / w;
        const dx = u - 0.5;
        const r = Math.sqrt(dx * dx + dy * dy);
        const angle = Math.atan2(dy, dx);
        const angU = (angle + Math.PI) / (Math.PI * 2);

        // Concentric lathe turning rings + subtle radial sheen variation
        const ringFine = Math.sin(r * 220.0 + n1(u, v) * 1.4);
        const ringMicro = Math.sin(r * 620.0);
        const sheen = 0.5 + 0.5 * Math.cos(angle * 2.0 - 0.6);

        let hVal = 0.58 + ringFine * 0.055 + ringMicro * 0.025 + (n3(u, v) - 0.5) * 0.04;
        let lum = 170 + sheen * 44 + ringFine * 14 + (rand() - 0.5) * 8;
        let rVal = 0.22 + (0.5 - sheen) * 0.08 + Math.abs(ringFine) * 0.06;
        let mVal = 0.94;
        let er = 0;
        let eg = 0;
        let eb = 0;

        let rc = lum * 0.96;
        let gc = lum * 0.98;
        let bc = lum * 1.03;

        if (withWear) {
          // Primary fatigue scoring race band around r ~ 0.34, localized hot arc
          const bandDist = Math.abs(r - 0.34 + Math.sin(angle * 7.0) * 0.008);
          const arcWindow = Math.exp(-Math.pow(((angU - 0.28 + 1.5) % 1) - 0.5, 2) / 0.028);
          const groove = Math.exp(-Math.pow(bandDist / 0.032, 2)) * (0.45 + 0.55 * arcWindow);
          const scoreLine = Math.exp(-Math.pow(Math.abs(r - 0.34 - (n2(angU, 0.2) - 0.5) * 0.028) / 0.009, 2)) * arcWindow;
          const spallNoise = n3(u * 2.5, v * 2.5);
          const pit = groove > 0.35 && spallNoise > 0.68 ? (spallNoise - 0.68) * 3.0 : 0;

          const scar = clamp01(groove * 0.8 + scoreLine * 1.1 + pit * 0.85);
          if (scar > 0.04) {
            hVal -= scar * 0.42 + pit * 0.24;
            rVal = lerp(rVal, 0.78, scar);
            mVal = lerp(mVal, 0.42, scar);

            // Heat-tarnished bronze/crimson steel tint on scored wear patch
            rc = lerp(rc, 215, scar * 0.78);
            gc = lerp(gc, 96, scar * 0.82);
            bc = lerp(bc, 36, scar * 0.88);

            // Emissive hot-spot glow peaking in deepest scoring groove & pits
            const glow = Math.pow(clamp01(scoreLine * 1.1 + pit * 0.9 + groove * 0.55), 1.35);
            er = clamp01(glow * 1.25) * 255;
            eg = clamp01(glow * 0.42 + scoreLine * 0.28) * 255;
            eb = clamp01(glow * 0.06) * 255;
          }
        }

        const idx = y * w + x;
        heights[idx] = clamp01(hVal);
        rough[idx] = clamp01(rVal);
        metal[idx] = clamp01(mVal);

        const p = idx * 4;
        ad[p] = Math.round(clamp01(rc / 255) * 255);
        ad[p + 1] = Math.round(clamp01(gc / 255) * 255);
        ad[p + 2] = Math.round(clamp01(bc / 255) * 255);
        ad[p + 3] = 255;

        ed[p] = Math.round(er);
        ed[p + 1] = Math.round(eg);
        ed[p + 2] = Math.round(eb);
        ed[p + 3] = 255;
      }
    }
    actx.putImageData(aImg, 0, 0);
    ectx.putImageData(eImg, 0, 0);

    return {
      albedo,
      normal: heightToNormalCanvas(heights, w, h, 3.6, true),
      roughness: grayscaleCanvas(rough, w, h),
      metalness: grayscaleCanvas(metal, w, h),
      displacement: grayscaleCanvas(heights, w, h),
      emissive,
    };
  });

  return wrapPBRSet(canvases, { repeatX: 1, repeatY: 1, wrap: THREE.RepeatWrapping });
}

/**
 * Fine brushed aero-titanium for turbofan blades.
 * When withCrack=true, adds high-contrast emissive + alpha-masked jagged fatigue crack at blade root!
 */
export function createBrushedTitaniumPBR(withCrack = false) {
  const key = withCrack ? 'brushed_titanium_crack' : 'brushed_titanium_clean';
  const canvases = getOrBuild(key, () => {
    const w = 512;
    const h = 512;
    const n1 = makeTileableNoise(6, 48, 901);
    const n2 = makeTileableNoise(14, 128, 902);
    const n3 = makeTileableNoise(40, 40, 903);
    const rand = mulberry32(withCrack ? 955 : 944);

    const heights = new Float32Array(w * h);
    const rough = new Float32Array(w * h);
    const metal = new Float32Array(w * h);
    const alpha = new Float32Array(w * h);

    const albedo = makeCanvas(w, h);
    const actx = albedo.getContext('2d');
    const aImg = actx.createImageData(w, h);
    const ad = aImg.data;

    const emissive = makeCanvas(w, h);
    const ectx = emissive.getContext('2d');
    const eImg = ectx.createImageData(w, h);
    const ed = eImg.data;

    // Precompute jagged fatigue crack polyline starting from leading root edge (u=0, v=0.22)
    const crackPts = [];
    if (withCrack) {
      const segs = 28;
      let u = 0.0;
      let v = 0.20;
      const crand = mulberry32(1380);
      for (let i = 0; i <= segs; i++) {
        crackPts.push({ u, v, t: i / segs });
        u += 0.025 + crand() * 0.012;
        v += (crand() - 0.36) * 0.048;
        v = Math.max(0.08, Math.min(0.42, v));
      }
    }

    const distToCrack = (u, v) => {
      let minD = 999;
      let minT = 0;
      for (let i = 0; i < crackPts.length - 1; i++) {
        const a = crackPts[i];
        const b = crackPts[i + 1];
        const abx = b.u - a.u;
        const aby = b.v - a.v;
        const len2 = abx * abx + aby * aby || 1e-6;
        const proj = clamp01(((u - a.u) * abx + (v - a.v) * aby) / len2);
        const px = a.u + abx * proj;
        const py = a.v + aby * proj;
        const d = Math.hypot(u - px, v - py);
        if (d < minD) {
          minD = d;
          minT = lerp(a.t, b.t, proj);
        }
      }
      return { d: minD, t: minT };
    };

    for (let y = 0; y < h; y++) {
      const v = y / h;
      for (let x = 0; x < w; x++) {
        const u = x / w;
        const idx = y * w + x;

        // Longitudinal brushed titanium streaks along blade chord/span
        const brush = n1(u, v) * 0.55 + n2(u, v) * 0.45;
        const edgeWear = Math.exp(-Math.pow(u / 0.08, 2)) * 0.14; // leading-edge polish
        const baseLum = 158 + brush * 46 + edgeWear * 48 + (rand() - 0.5) * 8;

        let rc = baseLum * 0.96;
        let gc = baseLum * 0.98;
        let bc = baseLum * 1.05;
        let hVal = 0.56 + (brush - 0.5) * 0.14 + (n3(u, v) - 0.5) * 0.04;
        let rVal = clamp01(0.30 - edgeWear * 0.65 + (0.5 - brush) * 0.14);
        let mVal = 0.92;
        let aVal = 1.0;
        let er = 0;
        let eg = 0;
        let eb = 0;

        if (withCrack && u < 0.85 && v < 0.55) {
          const { d, t } = distToCrack(u, v);
          // Wider mouth at root edge tapering into fine stress tip
          const coreWidth = lerp(0.014, 0.0022, t);
          const haloWidth = lerp(0.068, 0.022, t);

          if (d < haloWidth) {
            const halo = Math.exp(-Math.pow(d / (haloWidth * 0.52), 2));
            const rim = Math.exp(-Math.pow((d - coreWidth * 1.35) / 0.009, 2));
            const core = d < coreWidth ? 1.0 - d / coreWidth : 0.0;

            hVal = clamp01(hVal - core * 0.55 + rim * 0.24);
            rVal = clamp01(lerp(rVal, 0.92, core * 0.9 + halo * 0.25));
            mVal = clamp01(lerp(mVal, 0.18, core));

            // Darken fracture canyon + heat tint adjacent stress zone
            rc = lerp(rc, 240, halo * 0.62);
            gc = lerp(gc, 88, halo * 0.68);
            bc = lerp(bc, 28, halo * 0.72);
            if (core > 0.2) {
              rc = lerp(rc, 255, core * 0.65);
              gc = lerp(gc, 52, core * 0.45);
              bc = lerp(bc, 12, core * 0.35);
            }

            // Sharp glowing amber/crimson fatigue fracture for selective bloom
            const glow = Math.pow(clamp01(core * 1.2 + rim * 0.9 + halo * 0.42), 1.15);
            er = clamp01(glow * 1.45) * 255;
            eg = clamp01(rim * 0.58 + core * 0.45 + halo * 0.16) * 255;
            eb = clamp01(core * 0.16 + rim * 0.08) * 255;

            // Hairline crack alpha mask cutout inside deepest root fissure
            if (d < coreWidth * 0.58 && t < 0.78) {
              aVal = 0.08 + 0.35 * (d / (coreWidth * 0.58));
            }
          }
        }

        heights[idx] = clamp01(hVal);
        rough[idx] = clamp01(rVal);
        metal[idx] = clamp01(mVal);
        alpha[idx] = clamp01(aVal);

        const p = idx * 4;
        ad[p] = Math.round(clamp01(rc / 255) * 255);
        ad[p + 1] = Math.round(clamp01(gc / 255) * 255);
        ad[p + 2] = Math.round(clamp01(bc / 255) * 255);
        ad[p + 3] = 255;

        ed[p] = Math.round(er);
        ed[p + 1] = Math.round(eg);
        ed[p + 2] = Math.round(eb);
        ed[p + 3] = 255;
      }
    }
    actx.putImageData(aImg, 0, 0);
    ectx.putImageData(eImg, 0, 0);

    return {
      albedo,
      normal: heightToNormalCanvas(heights, w, h, 3.8, false),
      roughness: grayscaleCanvas(rough, w, h),
      metalness: grayscaleCanvas(metal, w, h),
      displacement: grayscaleCanvas(heights, w, h),
      emissive,
      alpha: grayscaleCanvas(alpha, w, h),
    };
  });

  return wrapPBRSet(canvases, { repeatX: 1, repeatY: 1, wrap: THREE.ClampToEdgeWrapping });
}

/**
 * Textured concrete airport runway with white threshold/centerline stripes
 * and damp wet-sheen puddle roughness + normal variation.
 */
export function createRunwayTarmacPBR(options = {}) {
  const canvases = getOrBuild('runway_tarmac', () => {
    const w = 512;
    const h = 512;
    const n1 = makeTileableNoise(6, 6, 1101);
    const n2 = makeTileableNoise(18, 18, 1102);
    const n3 = makeTileableNoise(64, 64, 1103);
    const puddleNoise = makeTileableNoise(5, 5, 1109);
    const rand = mulberry32(1111);

    const heights = new Float32Array(w * h);
    const rough = new Float32Array(w * h);
    const metal = new Float32Array(w * h);
    const albedo = makeCanvas(w, h);
    const actx = albedo.getContext('2d');
    const aImg = actx.createImageData(w, h);
    const ad = aImg.data;

    for (let y = 0; y < h; y++) {
      const v = y / h;
      const jointY = (y % 128) < 2 ? 1.0 : 0.0;
      for (let x = 0; x < w; x++) {
        const u = x / w;
        const jointX = (x % 128) < 2 ? 1.0 : 0.0;
        const joint = Math.max(jointX, jointY);

        const tex = n1(u, v) * 0.45 + n2(u, v) * 0.35 + n3(u, v) * 0.2;
        const wet = smoothstep(clamp01((puddleNoise(u, v) - 0.50) * 3.4));
        const skid = Math.exp(-Math.pow((Math.abs(u - 0.5) - 0.09) / 0.065, 2)) * (0.35 + 0.65 * n2(u * 2, v * 0.5));

        let lum = 56 + tex * 28 + (rand() - 0.5) * 10;
        lum *= 1.0 - skid * 0.34;
        lum *= 1.0 - wet * 0.24;
        lum *= 1.0 - joint * 0.45;

        let rc = lum * 0.98;
        let gc = lum * 1.0;
        let bc = lum * 1.04;

        // Edge lines
        const isEdgeLine = Math.abs(u - 0.07) < 0.012 || Math.abs(u - 0.93) < 0.012;
        // Centerline dashes
        const isCenterDash = Math.abs(u - 0.5) < 0.014 && (v % 0.25) < 0.14;
        // Threshold piano-key stripes
        const isThreshold = v < 0.14 && v > 0.025 && (
          (u > 0.12 && u < 0.44 && ((u * 24) % 1) < 0.52) ||
          (u > 0.56 && u < 0.88 && ((u * 24) % 1) < 0.52)
        );
        const paint = (isEdgeLine || isCenterDash || isThreshold) ? 0.88 - (1 - tex) * 0.18 - skid * 0.35 : 0;

        let hVal = 0.52 + (tex - 0.5) * 0.26 - joint * 0.28 + (wet > 0.2 ? -wet * 0.08 : 0);
        let rVal = 0.82 - wet * 0.62 - skid * 0.12 + (rand() - 0.5) * 0.06;

        if (paint > 0) {
          const pAlpha = clamp01(paint);
          rc = lerp(rc, 224, pAlpha);
          gc = lerp(gc, 228, pAlpha);
          bc = lerp(bc, 232, pAlpha);
          hVal += pAlpha * 0.06;
          rVal = lerp(rVal, 0.48 - wet * 0.3, pAlpha);
        }

        const idx = y * w + x;
        heights[idx] = clamp01(hVal);
        rough[idx] = clamp01(rVal);
        metal[idx] = wet * 0.28 + 0.04;

        const p = idx * 4;
        ad[p] = Math.round(clamp01(rc / 255) * 255);
        ad[p + 1] = Math.round(clamp01(gc / 255) * 255);
        ad[p + 2] = Math.round(clamp01(bc / 255) * 255);
        ad[p + 3] = 255;
      }
    }
    actx.putImageData(aImg, 0, 0);

    return {
      albedo,
      normal: heightToNormalCanvas(heights, w, h, 2.4, true),
      roughness: grayscaleCanvas(rough, w, h),
      metalness: grayscaleCanvas(metal, w, h),
      displacement: grayscaleCanvas(heights, w, h),
    };
  });

  return wrapPBRSet(canvases, {
    repeatX: options.repeatX ?? 1,
    repeatY: options.repeatY ?? 6,
  });
}

/**
 * Crisp alpha-cutout tropical palm/tree card (use with alphaTest: 0.5) for Sepang circuit.
 */
export function createFoliageAlphaTexture() {
  const canvas = getOrBuild('foliage_alpha', () => {
    const size = 512;
    const c = makeCanvas(size, size);
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, size, size);

    const rand = mulberry32(2016);
    const cx = size * 0.5;
    const baseY = size * 0.52;

    // Subtle palm crown trunk stub at bottom center
    ctx.strokeStyle = '#3b2c1e';
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, size * 0.94);
    ctx.quadraticCurveTo(cx - 4, size * 0.72, cx, baseY);
    ctx.stroke();

    // Draw 11 lush radiating palm fronds with sharp individual leaflets for clean alpha cutout
    const fronds = 11;
    for (let f = 0; f < fronds; f++) {
      const spread = (f / (fronds - 1)) * Math.PI * 1.92 - Math.PI * 0.96;
      const angle = -Math.PI / 2 + spread * 0.92;
      const len = size * (0.34 + 0.1 * rand());
      const droop = 0.25 + Math.abs(Math.sin(spread)) * 0.35;

      const tipX = cx + Math.cos(angle) * len;
      const tipY = baseY + Math.sin(angle) * len + len * droop * 0.22;
      const ctrlX = cx + Math.cos(angle) * len * 0.52;
      const ctrlY = baseY + Math.sin(angle) * len * 0.52 - size * 0.08;

      // Central rachis stem
      ctx.strokeStyle = '#2d4b24';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cx, baseY);
      ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
      ctx.stroke();

      // Leaflets along both sides of the quadratic curve
      const pairs = 20;
      for (let i = 2; i <= pairs; i++) {
        const t = i / pairs;
        const omt = 1 - t;
        const px = omt * omt * cx + 2 * omt * t * ctrlX + t * t * tipX;
        const py = omt * omt * baseY + 2 * omt * t * ctrlY + t * t * tipY;
        const tx = 2 * omt * (ctrlX - cx) + 2 * t * (tipX - ctrlX);
        const ty = 2 * omt * (ctrlY - baseY) + 2 * t * (tipY - ctrlY);
        const ta = Math.atan2(ty, tx);

        const bladeLen = Math.sin(t * Math.PI) * 58 + 10;
        const warmTint = rand();
        const rCol = Math.round(lerp(28, 76, warmTint));
        const gCol = Math.round(lerp(66, 118, warmTint));
        const bCol = Math.round(lerp(24, 42, warmTint));
        ctx.fillStyle = `rgb(${rCol},${gCol},${bCol})`;

        for (const side of [-1, 1]) {
          const la = ta + side * (1.02 - t * 0.28);
          const ex = px + Math.cos(la) * bladeLen;
          const ey = py + Math.sin(la) * bladeLen + 4;
          const nx = -Math.sin(la) * 6.5;
          const ny = Math.cos(la) * 6.5;

          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.quadraticCurveTo((px + ex) * 0.5 + nx, (py + ey) * 0.5 + ny, ex, ey);
          ctx.quadraticCurveTo((px + ex) * 0.5 - nx, (py + ey) * 0.5 - ny, px, py);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    return c;
  });

  return makeTex(canvas, { repeatX: 1, repeatY: 1, srgb: true, wrap: THREE.ClampToEdgeWrapping });
}

/**
 * Soft billowing radial smoke puff sprite texture for pooled particle systems.
 */
export function createSmokeSpriteTexture() {
  const canvas = getOrBuild('smoke_sprite', () => {
    const size = 256;
    const c = makeCanvas(size, size);
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, size, size);

    const rand = mulberry32(4444);
    // Layer soft overlapping radial clouds for organic billowing silhouette
    for (let i = 0; i < 16; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = i === 0 ? 0 : rand() * size * 0.20;
      const x = size * 0.5 + Math.cos(ang) * dist;
      const y = size * 0.5 + Math.sin(ang) * dist;
      const rad = size * (i === 0 ? 0.36 : 0.16 + rand() * 0.16);
      const g = ctx.createRadialGradient(x, y, rad * 0.08, x, y, rad);
      const peak = i === 0 ? 0.42 : 0.18 + rand() * 0.1;
      g.addColorStop(0.0, `rgba(255,255,255,${peak})`);
      g.addColorStop(0.45, `rgba(235,238,242,${peak * 0.52})`);
      g.addColorStop(1.0, 'rgba(220,224,230,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    return c;
  });

  return makeTex(canvas, { repeatX: 1, repeatY: 1, srgb: true, wrap: THREE.ClampToEdgeWrapping });
}

/**
 * Tileable multi-octave normal map for animated planar reflections (scroll offset.x/y per frame).
 */
export function createAnimatedWaterNormal(options = {}) {
  const canvas = getOrBuild('animated_water_normal', () => {
    const w = 256;
    const h = 256;
    const n1 = makeTileableNoise(6, 6, 3001);
    const n2 = makeTileableNoise(12, 12, 3002);
    const n3 = makeTileableNoise(24, 24, 3003);
    const n4 = makeTileableNoise(48, 48, 3004);
    const heights = new Float32Array(w * h);

    for (let y = 0; y < h; y++) {
      const v = y / h;
      for (let x = 0; x < w; x++) {
        const u = x / w;
        const ripple = Math.sin((u * 4 + v * 2) * Math.PI * 2) * 0.08;
        heights[y * w + x] = clamp01(
          n1(u, v) * 0.36 + n2(u, v) * 0.28 + n3(u, v) * 0.2 + n4(u, v) * 0.1 + ripple + 0.06
        );
      }
    }
    return heightToNormalCanvas(heights, w, h, 1.85, true);
  });

  return makeTex(canvas, {
    repeatX: options.repeatX ?? 6,
    repeatY: options.repeatY ?? 6,
    srgb: false,
    wrap: THREE.RepeatWrapping,
  });
}

/**
 * Soft radial alpha ambient-occlusion blob texture for grounding shadows
 * underneath wheels, chassis, and aircraft landing gear.
 */
export function createContactShadowTexture() {
  const canvas = getOrBuild('contact_shadow', () => {
    const size = 256;
    const c = makeCanvas(size, size);
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, size, size);

    const cx = size * 0.5;
    const g = ctx.createRadialGradient(cx, cx, size * 0.04, cx, cx, size * 0.49);
    g.addColorStop(0.0, 'rgba(0,0,0,0.82)');
    g.addColorStop(0.32, 'rgba(0,0,0,0.58)');
    g.addColorStop(0.64, 'rgba(0,0,0,0.22)');
    g.addColorStop(0.86, 'rgba(0,0,0,0.05)');
    g.addColorStop(1.0, 'rgba(0,0,0,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    return c;
  });

  return makeTex(canvas, {
    repeatX: 1,
    repeatY: 1,
    srgb: true,
    wrap: THREE.ClampToEdgeWrapping,
  });
}
