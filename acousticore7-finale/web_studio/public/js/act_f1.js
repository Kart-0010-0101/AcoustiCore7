import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

// ponytail: lightweight deterministic PRNG so circuit scenery & crowd stay reproducible across runs
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpVec3(out, a, b, t) {
  out.x = a.x + (b.x - a.x) * t;
  out.y = a.y + (b.y - a.y) * t;
  out.z = a.z + (b.z - a.z) * t;
  return out;
}

// ---------------------------------------------------------------------------
// Golden Hour Sky Dome + Sun Disc Shader (zero texture cost, crisp bloom)
// ---------------------------------------------------------------------------
function createGoldenSkyDome(sunDir) {
  const geo = new THREE.SphereGeometry(540, 40, 24);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uSunDir: { value: sunDir.clone().normalize() },
      uBlueprint: { value: 0.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uBlueprint;
      uniform float uTime;
      varying vec3 vWorldDir;

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
        float up = clamp(d.y, 0.0, 1.0);

        // Warm golden-hour gradient
        vec3 zenithWarm = vec3(0.08, 0.14, 0.30);
        vec3 midWarm    = vec3(0.48, 0.27, 0.20);
        vec3 horizWarm  = vec3(1.00, 0.54, 0.20);
        vec3 groundWarm = vec3(0.09, 0.07, 0.08);

        vec3 warmSky = mix(horizWarm, midWarm, pow(up, 0.42));
        warmSky = mix(warmSky, zenithWarm, pow(up, 1.05));
        if (d.y < 0.0) {
          warmSky = mix(horizWarm * 0.48, groundWarm, smoothstep(0.0, -0.35, d.y));
        }

        // Solar halo + balanced HDR sun disc (cinematic golden bloom without whiteout)
        float sunCos = max(dot(d, normalize(uSunDir)), 0.0);
        float wideGlow = pow(sunCos, 6.0) * 0.34;
        float tightGlow = pow(sunCos, 42.0) * 0.58;
        float sunDisc = smoothstep(0.9968, 0.9988, sunCos) * 1.45;
        warmSky += vec3(1.0, 0.66, 0.28) * wideGlow;
        warmSky += vec3(1.0, 0.84, 0.52) * tightGlow;
        warmSky += vec3(1.4, 1.12, 0.76) * sunDisc;

        // Cold CAD blueprint studio dome
        vec3 zenithCad = vec3(0.015, 0.035, 0.075);
        vec3 horizCad  = vec3(0.03, 0.10, 0.18);
        vec3 cadSky = mix(horizCad, zenithCad, pow(h, 0.7));
        float gridRing = smoothstep(0.96, 1.0, abs(sin(d.y * 28.0))) * 0.035;
        cadSky += vec3(0.12, 0.55, 0.82) * gridRing;

        vec3 col = mix(warmSky, cadSky, uBlueprint);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, mat };
}

// ---------------------------------------------------------------------------
// Sepang Double-Hairpin Ribbon BufferGeometry builder
// ---------------------------------------------------------------------------
function buildTrackRibbon(curve, width, segments) {
  const positions = new Float32Array((segments + 1) * 3 * 3);
  const normals = new Float32Array((segments + 1) * 3 * 3);
  const uvs = new Float32Array((segments + 1) * 3 * 2);
  const indices = [];

  const up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3();
  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const length = curve.getLength();

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    curve.getPointAt(u, pt);
    curve.getTangentAt(u, tan).normalize();
    side.crossVectors(up, tan).normalize();

    const vCoord = (u * length) / 14.0;
    const hw = width * 0.5;
    const crown = 0.07;

    // Left, center (crowned), right vertices (raised cleanly above ground plane)
    const verts = [
      [pt.x - side.x * hw, pt.y + 0.08, pt.z - side.z * hw, 0.0],
      [pt.x, pt.y + 0.08 + crown, pt.z, 0.5],
      [pt.x + side.x * hw, pt.y + 0.08, pt.z + side.z * hw, 1.0],
    ];
    for (let j = 0; j < 3; j++) {
      const idx = i * 3 + j;
      positions[idx * 3 + 0] = verts[j][0];
      positions[idx * 3 + 1] = verts[j][1];
      positions[idx * 3 + 2] = verts[j][2];
      normals[idx * 3 + 0] = 0;
      normals[idx * 3 + 1] = 1;
      normals[idx * 3 + 2] = 0;
      uvs[idx * 2 + 0] = verts[j][3];
      uvs[idx * 2 + 1] = vCoord;
    }

    if (i < segments) {
      const a = i * 3;
      const b = (i + 1) * 3;
      // CCW winding facing +Y so track is never backface-culled!
      indices.push(a, b, a + 1, a + 1, b, b + 1);
      indices.push(a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Track-edge bevel strip (for white racing lines & shoulders)
function buildEdgeLine(curve, offset, lineWidth, yHeight, segments) {
  const positions = new Float32Array((segments + 1) * 2 * 3);
  const uvs = new Float32Array((segments + 1) * 2 * 2);
  const indices = [];
  const up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3();
  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    curve.getPointAt(u, pt);
    curve.getTangentAt(u, tan).normalize();
    side.crossVectors(up, tan).normalize();
    const i0 = i * 2;
    const oA = offset - lineWidth * 0.5;
    const oB = offset + lineWidth * 0.5;
    positions[i0 * 3 + 0] = pt.x + side.x * oA;
    positions[i0 * 3 + 1] = yHeight;
    positions[i0 * 3 + 2] = pt.z + side.z * oA;
    positions[(i0 + 1) * 3 + 0] = pt.x + side.x * oB;
    positions[(i0 + 1) * 3 + 1] = yHeight;
    positions[(i0 + 1) * 3 + 2] = pt.z + side.z * oB;
    uvs[i0 * 2 + 0] = 0;
    uvs[i0 * 2 + 1] = u * 40;
    uvs[(i0 + 1) * 2 + 0] = 1;
    uvs[(i0 + 1) * 2 + 1] = u * 40;
    if (i < segments) {
      // CCW winding facing +Y so white racing lines render cleanly from above!
      indices.push(i0, i0 + 2, i0 + 1, i0 + 1, i0 + 2, i0 + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------
// High-Craft Procedural Beveled F1 Car (+Z forward, +Y up)
// ---------------------------------------------------------------------------
function createF1Car(opts) {
  const {
    primaryColor,
    accentColor,
    helmetColor,
    visorTint,
    tCamColor,
    carbonPBR,
    steelWearPBR,
    withPowerUnit,
    tireStripeColor,
    contactShadowTex,
  } = opts;

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const wireGroup = new THREE.Group();
  wireGroup.visible = false;
  root.add(bodyGroup);
  root.add(wireGroup);

  const primaryMat = new THREE.MeshPhysicalMaterial({
    color: primaryColor,
    metalness: 0.86,
    roughness: 0.19,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });

  const accentMat = new THREE.MeshPhysicalMaterial({
    color: accentColor,
    metalness: 0.65,
    roughness: 0.24,
    clearcoat: 0.85,
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: carbonPBR.map,
    normalMap: carbonPBR.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: carbonPBR.roughnessMap,
    roughness: 0.65,
    metalness: 0.35,
  });

  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x11151c,
    metalness: 0.45,
    roughness: 0.55,
  });

  const bpShellMat = new THREE.MeshStandardMaterial({
    color: 0x0b3556,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.42,
    transparent: true,
    opacity: 0.13,
    roughness: 0.25,
    metalness: 0.2,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const bpWireMat = new THREE.LineBasicMaterial({
    color: 0x56d8ff,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });

  const blueprintTargets = [];

  function registerBodyMesh(geo, mat, pos, rot, scale, addWire = true) {
    const mesh = new THREE.Mesh(geo, mat);
    if (pos) mesh.position.set(pos[0], pos[1], pos[2]);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    if (scale) mesh.scale.set(scale[0], scale[1], scale[2]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = true;
    bodyGroup.add(mesh);

    if (withPowerUnit && addWire) {
      const edges = new THREE.EdgesGeometry(geo, 22);
      const line = new THREE.LineSegments(edges, bpWireMat);
      line.position.copy(mesh.position);
      line.rotation.copy(mesh.rotation);
      line.scale.copy(mesh.scale);
      line.frustumCulled = true;
      wireGroup.add(line);
      blueprintTargets.push({ mesh, origMat: mat, bpMat: bpShellMat });
    }
    return mesh;
  }

  // 1. Sculpted Carbon Floor & Rear Diffuser
  const floorShape = new THREE.Shape();
  floorShape.moveTo(-0.92, -1.9);
  floorShape.lineTo(0.92, -1.9);
  floorShape.lineTo(0.96, 0.4);
  floorShape.quadraticCurveTo(0.86, 1.15, 0.45, 1.48);
  floorShape.lineTo(-0.45, 1.48);
  floorShape.quadraticCurveTo(-0.86, 1.15, -0.96, 0.4);
  floorShape.closePath();
  const floorGeo = new THREE.ExtrudeGeometry(floorShape, {
    depth: 0.06,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 3,
    curveSegments: 20,
  });
  floorGeo.rotateX(Math.PI / 2);
  registerBodyMesh(floorGeo, carbonMat, [0, 0.14, 0.0]);

  // 2. Sculpted Tapered Nosecone (LatheGeometry, 32 radial segs, flattened F1 profile)
  const nosePts = [
    new THREE.Vector2(0.01, 2.75),
    new THREE.Vector2(0.11, 2.66),
    new THREE.Vector2(0.19, 2.35),
    new THREE.Vector2(0.26, 1.85),
    new THREE.Vector2(0.32, 1.25),
    new THREE.Vector2(0.38, 0.55),
    new THREE.Vector2(0.40, 0.0),
    new THREE.Vector2(0.34, -0.35),
  ];
  const noseGeo = new THREE.LatheGeometry(nosePts, 32);
  noseGeo.rotateX(Math.PI / 2);
  noseGeo.scale(1.06, 0.62, 1.0);
  registerBodyMesh(noseGeo, primaryMat, [0, 0.46, 0.15]);

  // Petronas / Accent top nose stripe
  const stripeGeo = new THREE.ExtrudeGeometry(
    (() => {
      const s = new THREE.Shape();
      s.moveTo(-0.075, -0.2);
      s.lineTo(0.075, -0.2);
      s.lineTo(0.055, 2.3);
      s.quadraticCurveTo(0, 2.48, -0.055, 2.3);
      s.closePath();
      return s;
    })(),
    { depth: 0.03, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 3, curveSegments: 16 }
  );
  stripeGeo.rotateX(Math.PI / 2);
  registerBodyMesh(stripeGeo, accentMat, [0, 0.64, 0.15], [0.06, 0, 0]);

  // 3. Monocoque Spine, Airbox Roll Hoop & Shark Fin Engine Cover
  const spineShape = new THREE.Shape();
  spineShape.moveTo(-0.25, 0.48); // cockpit rear
  spineShape.lineTo(-0.25, 0.96); // airbox base
  spineShape.quadraticCurveTo(-0.42, 1.15, -0.78, 1.08); // roll hoop crest
  spineShape.quadraticCurveTo(-1.35, 0.96, -2.18, 0.58); // sweeping coke-bottle spine
  spineShape.lineTo(-2.35, 0.36);
  spineShape.lineTo(-0.18, 0.24);
  spineShape.closePath();
  const spineGeo = new THREE.ExtrudeGeometry(spineShape, {
    depth: 0.36,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 4,
    curveSegments: 20,
  });
  spineGeo.translate(0, 0, -0.18);
  spineGeo.rotateY(Math.PI / 2);
  registerBodyMesh(spineGeo, primaryMat, [0, 0.0, 0.0]);

  // Accent dorsal fin stripe
  const finShape = new THREE.Shape();
  finShape.moveTo(-0.92, 0.98);
  finShape.lineTo(-2.05, 0.72);
  finShape.lineTo(-2.12, 0.52);
  finShape.lineTo(-0.92, 0.72);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.035,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 3,
    curveSegments: 16,
  });
  finGeo.translate(0, 0, -0.0175);
  finGeo.rotateY(Math.PI / 2);
  registerBodyMesh(finGeo, accentMat, [0, 0.0, 0.0]);

  // T-cam pod above airbox
  const tCamGeo = new THREE.ExtrudeGeometry(
    (() => {
      const s = new THREE.Shape();
      s.moveTo(-0.22, -0.04);
      s.lineTo(0.22, -0.04);
      s.quadraticCurveTo(0.26, 0.0, 0.22, 0.04);
      s.lineTo(-0.22, 0.04);
      s.quadraticCurveTo(-0.26, 0.0, -0.22, -0.04);
      return s;
    })(),
    { depth: 0.08, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 3, curveSegments: 12 }
  );
  const tCamMat = new THREE.MeshStandardMaterial({ color: tCamColor, roughness: 0.35, metalness: 0.2 });
  registerBodyMesh(tCamGeo, tCamMat, [0, 1.19, -0.45], null, null, false);

  // 4. Sculpted Undercut Sidepods (Left & Right)
  const podShape = new THREE.Shape();
  podShape.moveTo(-0.18, 0.56);
  podShape.quadraticCurveTo(0.22, 0.68, 0.58, 0.60);
  podShape.quadraticCurveTo(0.76, 0.54, 0.78, 0.34);
  podShape.quadraticCurveTo(0.72, 0.19, 0.32, 0.16);
  podShape.lineTo(-0.18, 0.16);
  podShape.closePath();

  const podGeo = new THREE.ExtrudeGeometry(podShape, {
    depth: 1.55,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.09,
    bevelSegments: 4,
    curveSegments: 20,
  });
  podGeo.rotateY(Math.PI); // sweep backward along -Z
  // Taper rear coke-bottle profile smoothly
  const pAttr = podGeo.attributes.position;
  for (let i = 0; i < pAttr.count; i++) {
    const vz = pAttr.getZ(i);
    if (vz < -0.5) {
      const k = clamp01((-vz - 0.5) / 1.25);
      pAttr.setX(i, pAttr.getX(i) * lerp(1.0, 0.44, k * k));
      pAttr.setY(i, pAttr.getY(i) * lerp(1.0, 0.68, k));
    }
  }
  podGeo.computeVertexNormals();
  registerBodyMesh(podGeo, primaryMat, [0.18, 0.02, 0.14]);
  const podGeoL = podGeo.clone();
  podGeoL.scale(-1, 1, 1);
  // Flip triangle winding after negative X scale (ExtrudeGeometry is non-indexed)
  const idx = podGeoL.index;
  if (idx) {
    for (let i = 0; i < idx.count; i += 3) {
      const b = idx.getX(i + 1);
      idx.setX(i + 1, idx.getX(i + 2));
      idx.setX(i + 2, b);
    }
  } else {
    const pos = podGeoL.attributes.position;
    const uv = podGeoL.attributes.uv;
    for (let i = 0; i < pos.count; i += 3) {
      for (const attr of [pos, uv]) {
        if (!attr) continue;
        const size = attr.itemSize;
        for (let k = 0; k < size; k++) {
          const i1 = i + 1, i2 = i + 2;
          const tmp = attr.array[i1 * size + k];
          attr.array[i1 * size + k] = attr.array[i2 * size + k];
          attr.array[i2 * size + k] = tmp;
        }
        attr.needsUpdate = true;
      }
    }
  }
  podGeoL.computeVertexNormals();
  registerBodyMesh(podGeoL, primaryMat, [-0.18, 0.02, 0.14]);

  // Accent sidepod sweeping boomerang slash
  const slashGeo = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.84, 0.48, 0.18),
      new THREE.Vector3(0.88, 0.36, -0.42),
      new THREE.Vector3(0.62, 0.28, -1.25),
      new THREE.Vector3(0.32, 0.27, -1.85),
    ]),
    24,
    0.045,
    12,
    false
  );
  registerBodyMesh(slashGeo, accentMat, [0, 0, 0], null, null, false);
  const slashGeoL = slashGeo.clone();
  slashGeoL.scale(-1, 1, 1);
  if (slashGeoL.index) {
    for (let i = 0; i < slashGeoL.index.count; i += 3) {
      const b = slashGeoL.index.getX(i + 1);
      slashGeoL.index.setX(i + 1, slashGeoL.index.getX(i + 2));
      slashGeoL.index.setX(i + 2, b);
    }
    slashGeoL.index.needsUpdate = true;
  }
  slashGeoL.computeVertexNormals();
  registerBodyMesh(slashGeoL, accentMat, [0, 0, 0], null, null, false);

  // Dark recessed radiator intakes + sculpted sidepod intake vanes & mirrors
  const intakeGeo = new THREE.CylinderGeometry(0.18, 0.16, 0.18, 24);
  intakeGeo.scale(1.35, 0.85, 1.0);
  intakeGeo.rotateX(Math.PI / 2);
  registerBodyMesh(intakeGeo, darkTrimMat, [0.58, 0.43, 0.26], null, null, false);
  registerBodyMesh(intakeGeo, darkTrimMat, [-0.58, 0.43, 0.26], null, null, false);

  // Horizontal splitter vane & outer bargeboard fin flanking each sidepod intake
  const vaneGeo = new THREE.BoxGeometry(0.46, 0.02, 0.28);
  const bargeGeo = new THREE.BoxGeometry(0.025, 0.34, 0.52);
  for (const sgn of [-1, 1]) {
    registerBodyMesh(vaneGeo, carbonMat, [sgn * 0.58, 0.43, 0.34], null, null, false);
    registerBodyMesh(bargeGeo, carbonMat, [sgn * 0.90, 0.33, 0.48], [0, sgn * 0.12, 0], null, true);
    // Wing mirror housing + aero stalk
    const stalk = new THREE.BoxGeometry(0.24, 0.022, 0.05);
    registerBodyMesh(stalk, carbonMat, [sgn * 0.42, 0.67, 0.32], [0, 0, sgn * 0.18], null, false);
    const mirror = new THREE.BoxGeometry(0.16, 0.068, 0.10);
    registerBodyMesh(mirror, primaryMat, [sgn * 0.55, 0.70, 0.32], null, null, false);
  }

  // Sculpted Rear Carbon Diffuser + 7 Vertical Strake Fins
  const diffuserGroup = new THREE.Group();
  const diffRoof = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.035, 0.62), carbonMat);
  diffRoof.position.set(0, 0.23, -1.96);
  diffRoof.rotation.x = 0.24;
  diffRoof.castShadow = true;
  diffuserGroup.add(diffRoof);
  const finDiffGeo = new THREE.BoxGeometry(0.024, 0.22, 0.60);
  for (let fi = -3; fi <= 3; fi++) {
    const fin = new THREE.Mesh(finDiffGeo, carbonMat);
    fin.position.set(fi * 0.17, 0.17, -1.96);
    fin.castShadow = true;
    diffuserGroup.add(fin);
  }
  root.add(diffuserGroup);

  // 5. Front Multi-Element Beveled Wing + Diveplanes + Nose Pylons
  const wingPlaneGeo = new THREE.ExtrudeGeometry(
    (() => {
      const s = new THREE.Shape();
      s.moveTo(-0.22, -0.025);
      s.quadraticCurveTo(0.0, 0.05, 0.24, -0.015);
      s.lineTo(0.24, -0.045);
      s.quadraticCurveTo(0.0, 0.01, -0.22, -0.055);
      s.closePath();
      return s;
    })(),
    { depth: 2.04, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.012, bevelSegments: 3, curveSegments: 16 }
  );
  wingPlaneGeo.translate(0, 0, -1.02);
  wingPlaneGeo.rotateY(Math.PI / 2);
  registerBodyMesh(wingPlaneGeo, carbonMat, [0, 0.17, 2.52]);
  registerBodyMesh(wingPlaneGeo, accentMat, [0, 0.25, 2.40], [-0.18, 0, 0], [0.96, 0.85, 0.72], false);
  registerBodyMesh(wingPlaneGeo, primaryMat, [0, 0.33, 2.28], [-0.30, 0, 0], [0.92, 0.8, 0.62], false);

  // Front wing nose mounting pylons + upper element strakes
  const pylonGeo = new THREE.BoxGeometry(0.032, 0.24, 0.36);
  const strakeGeo = new THREE.BoxGeometry(0.018, 0.12, 0.38);
  const diveplaneGeo = new THREE.BoxGeometry(0.11, 0.018, 0.34);
  for (const sgn of [-1, 1]) {
    registerBodyMesh(pylonGeo, carbonMat, [sgn * 0.15, 0.30, 2.44], [0.16, 0, 0], null, true);
    registerBodyMesh(strakeGeo, carbonMat, [sgn * 0.62, 0.26, 2.40], [0, sgn * 0.08, 0], null, false);
    // Outer endplate sculpted diveplanes (canards)
    registerBodyMesh(diveplaneGeo, accentMat, [sgn * 1.07, 0.27, 2.44], [-0.26, 0, sgn * 0.14], null, true);
    registerBodyMesh(diveplaneGeo, primaryMat, [sgn * 1.07, 0.36, 2.34], [-0.34, 0, sgn * 0.16], [0.85, 1, 0.8], false);
  }

  // Front wing endplates
  const epShape = new THREE.Shape();
  epShape.moveTo(-0.28, -0.06);
  epShape.lineTo(0.28, -0.06);
  epShape.lineTo(0.24, 0.22);
  epShape.quadraticCurveTo(-0.08, 0.30, -0.28, 0.18);
  epShape.closePath();
  const frontEpGeo = new THREE.ExtrudeGeometry(epShape, {
    depth: 0.035,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 3,
    curveSegments: 14,
  });
  frontEpGeo.rotateY(Math.PI / 2);
  registerBodyMesh(frontEpGeo, carbonMat, [1.02, 0.19, 2.42]);
  registerBodyMesh(frontEpGeo, carbonMat, [-1.05, 0.19, 2.42]);

  // 6. Rear Wing + Endplates + Swan-Neck Pillars + DRS Actuator + Glowing Rain Light
  const rWingGeo = new THREE.ExtrudeGeometry(
    (() => {
      const s = new THREE.Shape();
      s.moveTo(-0.22, 0.0);
      s.quadraticCurveTo(0.02, 0.075, 0.24, 0.065);
      s.lineTo(0.22, 0.025);
      s.quadraticCurveTo(0.0, 0.028, -0.22, -0.035);
      s.closePath();
      return s;
    })(),
    { depth: 1.04, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.01, bevelSegments: 3, curveSegments: 16 }
  );
  rWingGeo.translate(0, 0, -0.52);
  rWingGeo.rotateY(Math.PI / 2);
  registerBodyMesh(rWingGeo, carbonMat, [0, 0.88, -2.28], [0.12, 0, 0]);
  registerBodyMesh(rWingGeo, primaryMat, [0, 1.02, -2.35], [0.22, 0, 0], [1.0, 0.88, 0.8]);

  // Twin rear swan-neck support pillars + central DRS actuator pod
  const rPillarGeo = new THREE.BoxGeometry(0.036, 0.56, 0.18);
  registerBodyMesh(rPillarGeo, carbonMat, [0.11, 0.64, -2.18], [-0.22, 0, 0], null, true);
  registerBodyMesh(rPillarGeo, carbonMat, [-0.11, 0.64, -2.18], [-0.22, 0, 0], null, true);
  const drsPod = new THREE.CylinderGeometry(0.034, 0.030, 0.28, 12);
  drsPod.rotateX(Math.PI / 2);
  registerBodyMesh(drsPod, carbonMat, [0, 0.96, -2.28], null, null, false);

  const rearEpShape = new THREE.Shape();
  rearEpShape.moveTo(-0.34, 0.26);
  rearEpShape.lineTo(0.18, 0.26);
  rearEpShape.lineTo(0.28, 1.08);
  rearEpShape.quadraticCurveTo(0.05, 1.15, -0.34, 1.06);
  rearEpShape.closePath();
  const rearEpGeo = new THREE.ExtrudeGeometry(rearEpShape, {
    depth: 0.038,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 3,
    curveSegments: 16,
  });
  rearEpGeo.rotateY(Math.PI / 2);
  registerBodyMesh(rearEpGeo, primaryMat, [0.51, 0.02, -2.32]);
  registerBodyMesh(rearEpGeo, primaryMat, [-0.55, 0.02, -2.32]);

  // FIA pulsing crimson rain light
  const rainLightMat = new THREE.MeshStandardMaterial({
    color: 0xff2222,
    emissive: 0xff2200,
    emissiveIntensity: 3.4,
    roughness: 0.2,
  });
  const rainLight = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.14, 16), rainLightMat);
  rainLight.rotation.x = Math.PI / 2;
  rainLight.position.set(0, 0.34, -2.44);
  rainLight.frustumCulled = true;
  root.add(rainLight);

  // Exhaust tailpipe ring + twin wastegate mini-pipes
  const exhaustMat = new THREE.MeshStandardMaterial({
    color: 0x3b4048,
    emissive: 0xff6b00,
    emissiveIntensity: 0.25,
    metalness: 0.9,
    roughness: 0.3,
  });
  const exhaustGroup = new THREE.Group();
  const exhaustPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.088, 0.38, 24, 1, true), exhaustMat);
  exhaustPipe.rotation.x = Math.PI / 2;
  exhaustPipe.position.set(0, 0.44, -2.34);
  exhaustGroup.add(exhaustPipe);
  for (const sgn of [-1, 1]) {
    const wg = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.32, 14, 1, true), exhaustMat);
    wg.rotation.x = Math.PI / 2;
    wg.position.set(sgn * 0.12, 0.41, -2.33);
    exhaustGroup.add(wg);
  }
  root.add(exhaustGroup);

  // 7. Cockpit Opening + Halo Hoop (TubeGeometry) + Driver Helmet with Glass Visor
  const cockpitRecess = new THREE.Mesh(
    new THREE.CylinderGeometry(0.28, 0.26, 0.32, 24),
    darkTrimMat
  );
  cockpitRecess.scale.set(0.95, 1.0, 1.55);
  cockpitRecess.position.set(0, 0.56, 0.10);
  bodyGroup.add(cockpitRecess);

  // Driver HANS collar / shoulders inside cockpit
  const hansCollar = new THREE.Mesh(
    new THREE.TorusGeometry(0.17, 0.055, 10, 20, Math.PI * 1.15),
    carbonMat
  );
  hansCollar.rotation.set(Math.PI / 2, 0, Math.PI * 0.92);
  hansCollar.position.set(0, 0.62, 0.04);
  root.add(hansCollar);

  // Iconic titanium/carbon Halo safety hoop + front central pylon
  const haloCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.29, 0.72, -0.22),
    new THREE.Vector3(-0.31, 0.89, 0.12),
    new THREE.Vector3(-0.21, 0.93, 0.46),
    new THREE.Vector3(0.0, 0.94, 0.57),
    new THREE.Vector3(0.21, 0.93, 0.46),
    new THREE.Vector3(0.31, 0.89, 0.12),
    new THREE.Vector3(0.29, 0.72, -0.22),
  ]);
  const haloGeo = new THREE.TubeGeometry(haloCurve, 32, 0.036, 12, false);
  registerBodyMesh(haloGeo, carbonMat, [0, 0, 0], null, null, true);
  const haloPylonCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.935, 0.56),
    new THREE.Vector3(0, 0.82, 0.76),
    new THREE.Vector3(0, 0.65, 0.86),
  ]);
  const haloPylonGeo = new THREE.TubeGeometry(haloPylonCurve, 12, 0.030, 10, false);
  registerBodyMesh(haloPylonGeo, carbonMat, [0, 0, 0], null, null, true);

  const helmetMat = new THREE.MeshPhysicalMaterial({
    color: helmetColor,
    metalness: 0.35,
    roughness: 0.16,
    clearcoat: 1.0,
  });
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.165, 28, 20), helmetMat);
  helmet.scale.set(0.94, 0.96, 1.12);
  helmet.position.set(0, 0.77, 0.02);
  helmet.castShadow = true;
  root.add(helmet);

  // Transmission glass visor (MeshPhysicalMaterial)
  const visorMat = new THREE.MeshPhysicalMaterial({
    color: visorTint,
    transmission: 0.9,
    ior: 1.5,
    thickness: 0.14,
    roughness: 0.05,
    metalness: 0.1,
    clearcoat: 1.0,
  });
  const visor = new THREE.Mesh(
    new THREE.SphereGeometry(0.172, 24, 16, -Math.PI * 0.36, Math.PI * 0.72, Math.PI * 0.34, Math.PI * 0.26),
    visorMat
  );
  visor.position.set(0, 0.77, 0.04);
  visor.rotation.y = Math.PI * 0.5;
  visor.scale.set(1.06, 0.95, 0.96);
  root.add(visor);

  // Soft Grounding Contact Shadow Plane (underneath floor & wheels)
  let contactShadow = null;
  if (contactShadowTex) {
    contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.9, 6.2),
      new THREE.MeshBasicMaterial({
        map: contactShadowTex,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      })
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.set(0, 0.015, 0.12);
    root.add(contactShadow);
  }

  // 8. 4x Pirelli-ring Lathe Wheels + Multi-Spoke Rims + Glowing Brake Discs
  const wheelMeshes = [];
  const frontSteerGroups = [];
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.86, metalness: 0.05 });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: tireStripeColor,
    emissive: tireStripeColor,
    emissiveIntensity: 0.25,
    roughness: 0.35,
  });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd0d6de, metalness: 0.92, roughness: 0.22 });
  const brakeDiscMat = new THREE.MeshStandardMaterial({
    color: 0x3a2620,
    emissive: 0xff4500,
    emissiveIntensity: 0.55,
    metalness: 0.7,
    roughness: 0.4,
  });

  function buildWheel(radius, width) {
    const g = new THREE.Group();
    const hw = width * 0.5;
    const pts = [
      new THREE.Vector2(radius * 0.58, -hw),
      new THREE.Vector2(radius * 0.94, -hw),
      new THREE.Vector2(radius, -hw * 0.72),
      new THREE.Vector2(radius, hw * 0.72),
      new THREE.Vector2(radius * 0.94, hw),
      new THREE.Vector2(radius * 0.58, hw),
    ];
    const tireGeo = new THREE.LatheGeometry(pts, 32);
    tireGeo.rotateZ(Math.PI / 2);
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    tire.receiveShadow = true;
    tire.frustumCulled = true;
    g.add(tire);

    // Sidewall Pirelli color ring (both sides)
    const ringGeo = new THREE.TorusGeometry(radius * 0.79, 0.016, 8, 32);
    ringGeo.rotateY(Math.PI / 2);
    for (const sx of [-1, 1]) {
      const ring = new THREE.Mesh(ringGeo, stripeMat);
      ring.position.x = sx * (hw + 0.002);
      g.add(ring);
    }

    // Metallic rim barrel + spokes
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width * 0.88, 24), rimMat);
    barrel.rotation.z = Math.PI / 2;
    g.add(barrel);

    const spokeGeo = new THREE.CylinderGeometry(0.018, 0.018, radius * 1.12, 8);
    for (let s = 0; s < 5; s++) {
      const sp = new THREE.Mesh(spokeGeo, rimMat);
      sp.position.x = width * 0.36;
      sp.rotation.x = (s / 5) * Math.PI;
      g.add(sp);
      const sp2 = sp.clone();
      sp2.position.x = -width * 0.36;
      g.add(sp2);
    }

    // Hot carbon-ceramic brake disc peeking inside spokes + dark caliper
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.48, radius * 0.48, 0.06, 24), brakeDiscMat);
    disc.rotation.z = Math.PI / 2;
    g.add(disc);
    const caliper = new THREE.Mesh(new THREE.BoxGeometry(0.09, radius * 0.28, radius * 0.22), darkTrimMat);
    caliper.position.set(0, 0, radius * 0.42);
    g.add(caliper);
    return g;
  }

  const wheelCoords = [
    { x: 0.88, y: 0.35, z: 1.56, r: 0.35, w: 0.38, front: true },
    { x: -0.88, y: 0.35, z: 1.56, r: 0.35, w: 0.38, front: true },
    { x: 0.90, y: 0.38, z: -1.58, r: 0.38, w: 0.48, front: false },
    { x: -0.90, y: 0.38, z: -1.58, r: 0.38, w: 0.48, front: false },
  ];

  const wishboneMat = carbonMat;
  for (const wc of wheelCoords) {
    const steerG = new THREE.Group();
    steerG.position.set(wc.x, wc.y, wc.z);
    const spinG = buildWheel(wc.r, wc.w);
    steerG.add(spinG);
    root.add(steerG);
    wheelMeshes.push(spinG);
    if (wc.front) frontSteerGroups.push(steerG);

    // Sculpted inboard brake duct scoop
    const duct = new THREE.Mesh(new THREE.BoxGeometry(0.11, wc.r * 0.56, wc.r * 0.42), carbonMat);
    duct.position.set(wc.x > 0 ? wc.x - wc.w * 0.58 : wc.x + wc.w * 0.58, wc.y + 0.02, wc.z + 0.08);
    root.add(duct);

    // Dual sculpted double-wishbone arms + diagonal pushrod/pullrod strut
    for (const dy of [-0.07, 0.09]) {
      for (const dz of [-0.14, 0.14]) {
        const start = new THREE.Vector3(wc.x > 0 ? 0.28 : -0.28, wc.y + dy, wc.z + dz);
        const end = new THREE.Vector3(wc.x > 0 ? wc.x - 0.14 : wc.x + 0.14, wc.y + dy * 0.5, wc.z);
        const len = start.distanceTo(end);
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, len, 10), wishboneMat);
        arm.position.copy(start).add(end).multiplyScalar(0.5);
        arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().sub(start).normalize());
        root.add(arm);
      }
    }
    const rodStart = new THREE.Vector3(wc.x > 0 ? 0.24 : -0.24, wc.y + 0.28, wc.z + (wc.front ? -0.04 : 0.06));
    const rodEnd = new THREE.Vector3(wc.x > 0 ? wc.x - 0.18 : wc.x + 0.18, wc.y - 0.04, wc.z);
    const rodLen = rodStart.distanceTo(rodEnd);
    const pushrod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, rodLen, 8), wishboneMat);
    pushrod.position.copy(rodStart).add(rodEnd).multiplyScalar(0.5);
    pushrod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), rodEnd.clone().sub(rodStart).normalize());
    root.add(pushrod);
  }

  // -------------------------------------------------------------------------
  // 9. Procedural V6 Turbo-Hybrid Power Unit + Big-End Bearing (Hero #44 ONLY)
  // -------------------------------------------------------------------------
  let powerUnit = null;
  let crankGroup = null;
  let rollerInst = null;
  let wearPatchMat = null;
  let bearingAnchor = null;
  let rollerDummy = new THREE.Object3D();
  const ROLLER_COUNT = 18;
  const ROLLER_ORBIT_R = 0.255;

  if (withPowerUnit) {
    powerUnit = new THREE.Group();
    powerUnit.position.set(0, 0.50, -1.10);
    powerUnit.visible = false;
    root.add(powerUnit);

    const aluMat = new THREE.MeshStandardMaterial({
      color: 0xb9c6d6,
      metalness: 0.88,
      roughness: 0.28,
      emissive: 0x0b2c44,
      emissiveIntensity: 0.22,
    });
    const headerMat = new THREE.MeshStandardMaterial({
      color: 0xd0925c,
      metalness: 0.9,
      roughness: 0.25,
      emissive: 0xff5a1a,
      emissiveIntensity: 0.45,
    });
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xd6e0ec,
      map: steelWearPBR.map,
      normalMap: steelWearPBR.normalMap,
      roughnessMap: steelWearPBR.roughnessMap,
      metalnessMap: steelWearPBR.metalnessMap,
      emissive: steelWearPBR.emissiveMap ? 0xff7733 : 0x000000,
      emissiveMap: steelWearPBR.emissiveMap || null,
      emissiveIntensity: steelWearPBR.emissiveMap ? 1.8 : 0.0,
      metalness: 0.92,
      roughness: 0.22,
    });

    // Beveled V6 Engine Block
    const blockShape = new THREE.Shape();
    blockShape.moveTo(-0.24, -0.18);
    blockShape.lineTo(0.24, -0.18);
    blockShape.lineTo(0.38, 0.24);
    blockShape.lineTo(0.20, 0.30);
    blockShape.lineTo(0.0, 0.08);
    blockShape.lineTo(-0.20, 0.30);
    blockShape.lineTo(-0.38, 0.24);
    blockShape.closePath();
    const blockGeo = new THREE.ExtrudeGeometry(blockShape, {
      depth: 0.62,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.025,
      bevelSegments: 3,
    });
    blockGeo.translate(0, 0, -0.31);
    const block = new THREE.Mesh(blockGeo, aluMat);
    block.position.set(0, 0.0, 0.22);
    powerUnit.add(block);

    // 6 Cylinder Heads + Spark Coil Towers + Swept Exhaust Headers merging into Turbo
    const cylGeo = new THREE.CylinderGeometry(0.068, 0.072, 0.16, 20);
    for (const sideSign of [-1, 1]) {
      for (let c = 0; c < 3; c++) {
        const cz = 0.42 - c * 0.20;
        const head = new THREE.Mesh(cylGeo, aluMat);
        head.position.set(sideSign * 0.24, 0.24, cz);
        head.rotation.z = -sideSign * 0.785; // 90 deg V-angle
        powerUnit.add(head);

        const coil = new THREE.Mesh(
          new THREE.CylinderGeometry(0.022, 0.024, 0.09, 12),
          new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.1 })
        );
        coil.position.set(sideSign * 0.31, 0.31, cz);
        coil.rotation.z = -sideSign * 0.785;
        powerUnit.add(coil);

        // Swept exhaust header tube
        const hdrCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(sideSign * 0.28, 0.16, cz),
          new THREE.Vector3(sideSign * 0.42, 0.10, cz - 0.10),
          new THREE.Vector3(sideSign * 0.34, 0.05, -0.30),
          new THREE.Vector3(sideSign * 0.14, 0.08, -0.62),
        ]);
        const hdr = new THREE.Mesh(new THREE.TubeGeometry(hdrCurve, 18, 0.026, 10, false), headerMat);
        powerUnit.add(hdr);
      }
    }

    // Rear Turbocharger / MGU-H Scroll (LatheGeometry)
    const turboPts = [
      new THREE.Vector2(0.05, -0.10),
      new THREE.Vector2(0.14, -0.09),
      new THREE.Vector2(0.17, 0.0),
      new THREE.Vector2(0.14, 0.09),
      new THREE.Vector2(0.05, 0.10),
    ];
    const turboGeo = new THREE.LatheGeometry(turboPts, 32);
    turboGeo.rotateX(Math.PI / 2);
    const turbo = new THREE.Mesh(turboGeo, headerMat);
    turbo.position.set(0, 0.24, -0.58);
    powerUnit.add(turbo);

    // -----------------------------------------------------------------------
    // HERO Big-End Bearing Cutaway Assembly (facing trailing zoom camera!)
    // -----------------------------------------------------------------------
    bearingAnchor = new THREE.Group();
    bearingAnchor.position.set(0, -0.02, -0.44);
    powerUnit.add(bearingAnchor);

    // Lathed Outer Steel Race (precision chamfered cross-section)
    const outerPts = [
      new THREE.Vector2(0.295, -0.11),
      new THREE.Vector2(0.36, -0.11),
      new THREE.Vector2(0.38, -0.09),
      new THREE.Vector2(0.38, 0.09),
      new THREE.Vector2(0.36, 0.11),
      new THREE.Vector2(0.295, 0.11),
      new THREE.Vector2(0.295, -0.11),
    ];
    const outerGeo = new THREE.LatheGeometry(outerPts, 48);
    outerGeo.rotateX(Math.PI / 2);
    const outerRace = new THREE.Mesh(outerGeo, steelMat);
    outerRace.frustumCulled = true;
    bearingAnchor.add(outerRace);

    // Outer race glowing cyan CAD outline ring
    const outerRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.385, 0.008, 12, 64),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    outerRim.position.z = -0.105;
    bearingAnchor.add(outerRim);

    // Lathed Inner Steel Race + Forged Crank Journal
    const innerPts = [
      new THREE.Vector2(0.11, -0.12),
      new THREE.Vector2(0.20, -0.12),
      new THREE.Vector2(0.215, -0.10),
      new THREE.Vector2(0.215, 0.10),
      new THREE.Vector2(0.20, 0.12),
      new THREE.Vector2(0.11, 0.12),
      new THREE.Vector2(0.11, -0.12),
    ];
    const innerGeo = new THREE.LatheGeometry(innerPts, 48);
    innerGeo.rotateX(Math.PI / 2);
    const innerRace = new THREE.Mesh(innerGeo, steelMat);
    bearingAnchor.add(innerRace);

    // InstancedMesh 18 Cylindrical Bearing Rollers
    const rollerGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.175, 20);
    rollerGeo.rotateX(Math.PI / 2);
    const rollerMat = new THREE.MeshStandardMaterial({
      color: 0xe6edf5,
      metalness: 0.96,
      roughness: 0.14,
      emissive: 0x164e63,
      emissiveIntensity: 0.25,
    });
    rollerInst = new THREE.InstancedMesh(rollerGeo, rollerMat, ROLLER_COUNT);
    rollerInst.frustumCulled = true;
    bearingAnchor.add(rollerInst);

    // Glowing Amber/Crimson Scored Fatigue Wear Patch on the Outer Race Load Zone!
    wearPatchMat = new THREE.MeshStandardMaterial({
      color: 0xff3b1f,
      emissive: 0xff5a1f,
      emissiveIntensity: 3.2,
      roughness: 0.45,
      metalness: 0.4,
      transparent: true,
      opacity: 0.95,
      side: THREE.DoubleSide,
    });
    const wearArc = new THREE.Mesh(
      new THREE.TorusGeometry(0.296, 0.028, 16, 36, Math.PI * 0.42),
      wearPatchMat
    );
    wearArc.rotation.z = -Math.PI * 0.71; // lower-right load zone facing camera!
    wearArc.position.z = -0.02;
    bearingAnchor.add(wearArc);

    const wearRim = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.011, 12, 32, Math.PI * 0.48),
      new THREE.MeshBasicMaterial({ color: 0xffb020 })
    );
    wearRim.rotation.z = -Math.PI * 0.74;
    wearRim.position.z = -0.115;
    bearingAnchor.add(wearRim);

    // Forged Spinning Crankshaft Web + Connecting Rod Throw
    crankGroup = new THREE.Group();
    bearingAnchor.add(crankGroup);
    const webShape = new THREE.Shape();
    webShape.absarc(0, 0, 0.14, Math.PI, Math.PI * 2, false);
    webShape.lineTo(0.11, 0.24);
    webShape.absarc(0, 0.24, 0.10, 0, Math.PI, false);
    webShape.closePath();
    const webGeo = new THREE.ExtrudeGeometry(webShape, {
      depth: 0.06,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.012,
      bevelSegments: 3,
    });
    webGeo.translate(0, 0, -0.22);
    const webMesh = new THREE.Mesh(webGeo, aluMat);
    crankGroup.add(webMesh);

    const pinGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.26, 20);
    pinGeo.rotateX(Math.PI / 2);
    const pinMesh = new THREE.Mesh(pinGeo, steelMat);
    pinMesh.position.set(0, 0.20, -0.06);
    crankGroup.add(pinMesh);

    const rodGeo = new THREE.CylinderGeometry(0.028, 0.042, 0.46, 16);
    const rodMesh = new THREE.Mesh(rodGeo, aluMat);
    rodMesh.position.set(0, 0.44, -0.06);
    crankGroup.add(rodMesh);

    // Sculpted Connecting-Rod Big-End Cap + Parting Flange + Twin ARP Bolts
    const capGeo = new THREE.CylinderGeometry(0.115, 0.115, 0.14, 24, 1, false, Math.PI, Math.PI);
    capGeo.rotateX(Math.PI / 2);
    const capMesh = new THREE.Mesh(capGeo, aluMat);
    capMesh.position.set(0, 0.20, -0.06);
    crankGroup.add(capMesh);

    const boltGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.08, 6);
    const boltMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.96,
      roughness: 0.18,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.35,
    });
    for (const bs of [-1, 1]) {
      const flange = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.042, 0.12), aluMat);
      flange.position.set(bs * 0.115, 0.20, -0.06);
      crankGroup.add(flange);
      const bolt = new THREE.Mesh(boltGeo, boltMat);
      bolt.position.set(bs * 0.118, 0.165, -0.06);
      crankGroup.add(bolt);
    }

    // Rear piston crown + wrist pin visible at top of cutaway
    const piston = new THREE.Mesh(
      new THREE.CylinderGeometry(0.10, 0.10, 0.12, 24),
      steelMat
    );
    piston.position.set(0, 0.68, -0.06);
    crankGroup.add(piston);
    const wristPin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.024, 0.18, 16),
      boltMat
    );
    wristPin.rotation.z = Math.PI / 2;
    wristPin.position.set(0, 0.68, -0.06);
    crankGroup.add(wristPin);
  }

  let bpActive = false;

  function setBlueprint(factor, cutawayClear = 0) {
    const f = clamp01(factor);
    const shouldBp = f > 0.08;
    if (shouldBp !== bpActive) {
      bpActive = shouldBp;
      for (const t of blueprintTargets) {
        t.mesh.material = bpActive ? t.bpMat : t.origMat;
        t.mesh.castShadow = !bpActive;
      }
      if (wireGroup) wireGroup.visible = bpActive;
    }
    if (bpActive) {
      bpWireMat.opacity = clamp01((f - 0.05) * 1.15) * 0.92;
      bpShellMat.opacity = clamp01((f - 0.05) * 1.1) * 0.14;
    }
    if (contactShadow) {
      contactShadow.visible = f < 0.35;
      contactShadow.material.opacity = 0.62 * (1 - clamp01(f * 3.0));
    }
    if (powerUnit) {
      powerUnit.visible = f > 0.04;
    }
    // Keep full car silhouette in Beat 7 (cutawayClear = 0); clear rear pieces in Beat 8 bearing zoom!
    const hideRear = cutawayClear > 0.25;
    exhaustGroup.visible = !hideRear;
    rainLight.visible = !hideRear;
    diffuserGroup.visible = !hideRear;
  }

  function setBrakeHeat(heat) {
    const h = clamp01(heat);
    brakeDiscMat.emissive.setHex(h > 0.65 ? 0xff6b1a : 0xff3b00);
    brakeDiscMat.emissiveIntensity = 0.35 + h * 4.4;
  }

  function updateRollers(angle, wearPulse) {
    if (!rollerInst) return;
    for (let i = 0; i < ROLLER_COUNT; i++) {
      const a = angle + (i / ROLLER_COUNT) * Math.PI * 2;
      rollerDummy.position.set(Math.cos(a) * ROLLER_ORBIT_R, Math.sin(a) * ROLLER_ORBIT_R, -0.005);
      rollerDummy.rotation.set(0, 0, -a * 2.2);
      rollerDummy.updateMatrix();
      rollerInst.setMatrixAt(i, rollerDummy.matrix);
    }
    rollerInst.instanceMatrix.needsUpdate = true;
    if (wearPatchMat) {
      wearPatchMat.emissiveIntensity = 2.4 + wearPulse * 3.2;
    }
  }

  return {
    root,
    wheelMeshes,
    frontSteerGroups,
    rainLightMat,
    exhaustMat,
    powerUnit,
    bearingAnchor,
    crankGroup,
    setBlueprint,
    setBrakeHeat,
    updateRollers,
  };
}

// ---------------------------------------------------------------------------
// Main Export: createActF1(ctx)
// ---------------------------------------------------------------------------
export function createActF1(ctx) {
  const group = new THREE.Group();
  const rng = mulberry32(442016);

  const sunDir = new THREE.Vector3(0.42, 0.22, -0.88).normalize();

  // 1. Sky Dome + Full-Horizon Volumetric Golden-Hour Cloud Sea Backdrop
  const sky = createGoldenSkyDome(sunDir);
  group.add(sky.mesh);

  const cloudSeaMat =
    typeof ctx.createVolumetricCloudSeaMaterial === 'function'
      ? ctx.createVolumetricCloudSeaMaterial({
          sunDir,
          side: THREE.BackSide,
          transparent: true,
          opacity: 1.0,
          depthWrite: false,
          cloudDensity: 1.12,
          rayStrength: 0.18,
          horizonBias: 0.02,
        })
      : null;
  let cloudSeaMesh = null;
  if (cloudSeaMat) {
    cloudSeaMesh = new THREE.Mesh(new THREE.SphereGeometry(510, 48, 32), cloudSeaMat);
    cloudSeaMesh.frustumCulled = false;
    cloudSeaMesh.renderOrder = -9;
    group.add(cloudSeaMesh);
  }

  // 2. Ground terrain apron (lowered cleanly beneath track ribbon & runoff!)
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0x1b2318,
    roughness: 0.96,
    metalness: 0.04,
  });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(460, 64), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.22;
  ground.receiveShadow = true;
  ground.frustumCulled = false;
  group.add(ground);

  // Subtle cyan CAD blueprint ground grid revealed in Act 4 around #44
  const bpGridGroup = new THREE.Group();
  const bpGrid = new THREE.GridHelper(48, 32, 0x38bdf8, 0x0c4a6e);
  bpGrid.position.y = 0.05;
  bpGrid.material.transparent = true;
  bpGrid.material.opacity = 0.0;
  bpGridGroup.add(bpGrid);
  const bpRing = new THREE.Mesh(
    new THREE.RingGeometry(4.2, 4.35, 64),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.0 })
  );
  bpRing.rotation.x = -Math.PI / 2;
  bpRing.position.y = 0.06;
  bpGridGroup.add(bpRing);
  group.add(bpGridGroup);

  // 3. Sepang-Inspired Double-Hairpin Track Curve
  const trackPoints = [
    new THREE.Vector3(-56, 0, 52),   // start of main straight
    new THREE.Vector3(0, 0, 52),     // finish gantry center
    new THREE.Vector3(62, 0, 52),    // end of main straight
    new THREE.Vector3(88, 0, 44),    // Turn 1 braking entry
    new THREE.Vector3(96, 0, 26),    // Turn 1–2 apex
    new THREE.Vector3(78, 0, 12),    // Turn 2 exit
    new THREE.Vector3(92, 0, -14),   // fast sweep east
    new THREE.Vector3(70, 0, -44),   // Turn 5–6
    new THREE.Vector3(28, 0, -56),   // north sweeper
    new THREE.Vector3(-12, 0, -46),  // back loop entry
    new THREE.Vector3(-2, 0, -16),   // inner hairpin 1
    new THREE.Vector3(34, 0, -12),   // inner double hairpin apex
    new THREE.Vector3(38, 0, 10),    // inner return
    new THREE.Vector3(-18, 0, 14),   // parallel inner straight
    new THREE.Vector3(-54, 0, 16),   // Turn 14 exit
    new THREE.Vector3(-82, 0, 22),   // final approach
    new THREE.Vector3(-92, 0, 38),   // Turn 15 drift hairpin apex!
    new THREE.Vector3(-76, 0, 51),   // exit onto main straight
  ];
  const trackCurve = new THREE.CatmullRomCurve3(trackPoints, true, 'centripetal', 0.5);
  const TRACK_WIDTH = 14.0;
  const TRACK_SEGS = 360;

  const asphaltPBR = ctx.pbr.createAsphaltPBR();
  if (asphaltPBR.map) {
    asphaltPBR.map.repeat.set(1, 2);
  }
  const trackMat = new THREE.MeshStandardMaterial({
    color: 0xc2c8d2,
    map: asphaltPBR.map,
    normalMap: asphaltPBR.normalMap,
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughnessMap: asphaltPBR.roughnessMap,
    displacementMap: asphaltPBR.displacementMap,
    displacementScale: 0.02,
    roughness: 0.68,
    metalness: 0.16,
    side: THREE.DoubleSide,
  });

  const trackMesh = new THREE.Mesh(buildTrackRibbon(trackCurve, TRACK_WIDTH, TRACK_SEGS), trackMat);
  trackMesh.receiveShadow = true;
  trackMesh.frustumCulled = true;
  group.add(trackMesh);

  // White racing boundary lines
  const whiteLineMat = new THREE.MeshStandardMaterial({
    color: 0xe6e9ef,
    roughness: 0.58,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  for (const sgn of [-1, 1]) {
    const lineMesh = new THREE.Mesh(buildEdgeLine(trackCurve, sgn * (TRACK_WIDTH * 0.44), 0.30, 0.16, TRACK_SEGS), whiteLineMat);
    lineMesh.receiveShadow = true;
    lineMesh.frustumCulled = true;
    group.add(lineMesh);
  }

  // Planar Reflection wet-sheen strip along main straight & pit lane
  const wetReflectorGeo = new THREE.PlaneGeometry(132, 16.0);
  const wetReflector = new Reflector(wetReflectorGeo, {
    clipBias: 0.004,
    textureWidth: 512,
    textureHeight: 512,
    color: 0x3b414c,
  });
  wetReflector.rotation.x = -Math.PI / 2;
  wetReflector.position.set(2, 0.135, 52);
  wetReflector.frustumCulled = true;
  group.add(wetReflector);

  const waterNormal = ctx.pbr.createAnimatedWaterNormal();
  waterNormal.repeat.set(14, 3);
  const wetOverlay = new THREE.Mesh(
    new THREE.PlaneGeometry(132, 16.0),
    new THREE.MeshStandardMaterial({
      color: 0x0b0e13,
      normalMap: waterNormal,
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughness: 0.16,
      metalness: 0.52,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    })
  );
  wetOverlay.rotation.x = -Math.PI / 2;
  wetOverlay.position.set(2, 0.165, 52);
  wetOverlay.receiveShadow = true;
  group.add(wetOverlay);

  // Checkered Finish Line strip at x = 0, z = 52
  const chkCanvas = document.createElement('canvas');
  chkCanvas.width = 64;
  chkCanvas.height = 512;
  const cctx = chkCanvas.getContext('2d');
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 4; x++) {
      cctx.fillStyle = (x + y) % 2 === 0 ? '#f4f6f9' : '#0f1216';
      cctx.fillRect(x * 16, y * 16, 16, 16);
    }
  }
  const chkTex = new THREE.CanvasTexture(chkCanvas);
  chkTex.colorSpace = THREE.SRGBColorSpace;
  const finishStrip = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, TRACK_WIDTH * 0.90),
    new THREE.MeshStandardMaterial({ map: chkTex, roughness: 0.52, polygonOffset: true, polygonOffsetFactor: -2 })
  );
  finishStrip.rotation.x = -Math.PI / 2;
  finishStrip.position.set(0, 0.185, 52);
  finishStrip.receiveShadow = true;
  group.add(finishStrip);

  // Outer gravel runoff trap where #44 retires (outside Turn 15 exit / main straight +Z side)
  const gravelMat = new THREE.MeshStandardMaterial({
    color: 0x8b7b62,
    roughness: 0.96,
    metalness: 0.02,
  });
  const gravelShape = new THREE.Shape();
  gravelShape.moveTo(-64, 59);
  gravelShape.lineTo(-14, 59);
  gravelShape.quadraticCurveTo(-4, 62, -6, 74);
  gravelShape.quadraticCurveTo(-36, 80, -68, 72);
  gravelShape.quadraticCurveTo(-76, 65, -64, 59);
  const gravelGeo = new THREE.ExtrudeGeometry(gravelShape, { depth: 0.10, bevelEnabled: false });
  gravelGeo.rotateX(Math.PI / 2);
  const gravel = new THREE.Mesh(gravelGeo, gravelMat);
  gravel.position.y = 0.05;
  gravel.receiveShadow = true;
  group.add(gravel);

  // 4. InstancedMesh Red/White Beveled Curbs along corners
  const curbGeo = new THREE.ExtrudeGeometry(
    (() => {
      const s = new THREE.Shape();
      s.moveTo(-0.55, 0);
      s.lineTo(0.55, 0);
      s.lineTo(0.45, 0.24);
      s.lineTo(-0.45, 0.24);
      s.closePath();
      return s;
    })(),
    { depth: 1.55, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.03, bevelSegments: 2 }
  );
  curbGeo.translate(0, 0, -0.775);

  const curbMat = new THREE.MeshStandardMaterial({ roughness: 0.65, metalness: 0.08 });
  const curbCount = 340;
  const curbInst = new THREE.InstancedMesh(curbGeo, curbMat, curbCount);
  curbInst.receiveShadow = true;
  curbInst.castShadow = true;
  curbInst.frustumCulled = true;
  const dummy = new THREE.Object3D();
  const cRed = new THREE.Color(0xdc2626);
  const cWhite = new THREE.Color(0xf1f5f9);
  const tmpP = new THREE.Vector3();
  const tmpT = new THREE.Vector3();
  const tmpS = new THREE.Vector3();
  const tmpT2 = new THREE.Vector3();
  const upVec = new THREE.Vector3(0, 1, 0);
  let ci = 0;

  for (let i = 0; i < 180 && ci < curbCount; i++) {
    const u = i / 180;
    const uNext = (i + 1) % 180 / 180;
    trackCurve.getPointAt(u, tmpP);
    trackCurve.getTangentAt(u, tmpT).normalize();
    trackCurve.getTangentAt(uNext, tmpT2).normalize();
    const curv = tmpT.distanceTo(tmpT2);
    if (curv < 0.022) continue; // curbs only on cornering segments!
    tmpS.crossVectors(upVec, tmpT).normalize();
    for (const sgn of [-1, 1]) {
      if (ci >= curbCount) break;
      dummy.position.set(
        tmpP.x + tmpS.x * sgn * (TRACK_WIDTH * 0.55),
        0.06,
        tmpP.z + tmpS.z * sgn * (TRACK_WIDTH * 0.55)
      );
      dummy.rotation.set(0, Math.atan2(tmpT.x, tmpT.z), 0);
      dummy.scale.set(0.92, 0.68, 0.92);
      dummy.updateMatrix();
      curbInst.setMatrixAt(ci, dummy.matrix);
      curbInst.setColorAt(ci, i % 2 === 0 ? cRed : cWhite);
      ci++;
    }
  }
  curbInst.count = ci;
  curbInst.instanceMatrix.needsUpdate = true;
  if (curbInst.instanceColor) curbInst.instanceColor.needsUpdate = true;
  group.add(curbInst);

  // 5. Sepang Manta-Ray Grandstands + Start Gantry + 720 Instanced Audience Crowd
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: 0xe6ecf5,
    metalness: 0.45,
    roughness: 0.32,
    clearcoat: 0.6,
  });
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x262c35, roughness: 0.88, metalness: 0.08 });
  const steelMastMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.28 });

  function buildGrandstand(x, z, rotY, len) {
    const gs = new THREE.Group();
    gs.position.set(x, 0, z);
    gs.rotation.y = rotY;

    // Stepped tiered seating profile (beveled ExtrudeGeometry)
    const seatProfile = new THREE.Shape();
    seatProfile.moveTo(0, 0);
    seatProfile.lineTo(14, 0);
    seatProfile.lineTo(14, 9.5);
    for (let s = 6; s >= 0; s--) {
      seatProfile.lineTo(s * 2 + 1.8, s * 1.35 + 1.2);
      seatProfile.lineTo(s * 2, s * 1.35 + 1.2);
    }
    seatProfile.closePath();
    const seatGeo = new THREE.ExtrudeGeometry(seatProfile, {
      depth: len,
      bevelEnabled: true,
      bevelThickness: 0.15,
      bevelSize: 0.12,
      bevelSegments: 2,
    });
    seatGeo.translate(0, 0, -len * 0.5);
    seatGeo.rotateY(-Math.PI / 2);
    const seating = new THREE.Mesh(seatGeo, concreteMat);
    seating.castShadow = true;
    seating.receiveShadow = true;
    gs.add(seating);

    // Sweeping Sepang "banana-leaf" roof canopy
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-4.5, 11.4);
    roofShape.quadraticCurveTo(4.5, 15.8, 16.5, 12.6);
    roofShape.lineTo(16.2, 11.9);
    roofShape.quadraticCurveTo(4.5, 14.9, -4.2, 10.9);
    roofShape.closePath();
    const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
      depth: len + 6,
      bevelEnabled: true,
      bevelThickness: 0.3,
      bevelSize: 0.25,
      bevelSegments: 4,
      curveSegments: 20,
    });
    roofGeo.translate(0, 0, -(len + 6) * 0.5);
    roofGeo.rotateY(-Math.PI / 2);
    const roof = new THREE.Mesh(roofGeo, canopyMat);
    roof.castShadow = true;
    roof.receiveShadow = true;
    gs.add(roof);

    // Steel support masts
    const mastGeo = new THREE.CylinderGeometry(0.28, 0.42, 13.5, 16);
    for (let m = -len * 0.42; m <= len * 0.42; m += 16) {
      const mast = new THREE.Mesh(mastGeo, steelMastMat);
      mast.position.set(m, 6.75, 12.5);
      mast.rotation.x = -0.18;
      mast.castShadow = true;
      gs.add(mast);
    }
    return gs;
  }

  group.add(buildGrandstand(4, 33, -Math.PI, 82)); // Main double-facing Sepang center stand (faces main straight + inner track)
  group.add(buildGrandstand(8, 72, 0, 72));         // Pit grandstand across main straight

  // 720 Instanced Audience Spectators across both grandstands (1 draw call!)
  const crowdGeo = new THREE.CapsuleGeometry(0.24, 0.48, 4, 8);
  const crowdMat = new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0.08 });
  const CROWD_COUNT = 720;
  const crowdInst = new THREE.InstancedMesh(crowdGeo, crowdMat, CROWD_COUNT);
  crowdInst.frustumCulled = true;
  const jerseyPalette = [0x00d2be, 0xef4444, 0xf8fafc, 0xf59e0b, 0x3b82f6, 0x1e293b, 0x22c55e];
  const tmpCol = new THREE.Color();
  for (let i = 0; i < CROWD_COUNT; i++) {
    const stand = i < 380 ? 0 : 1;
    const row = Math.floor(rng() * 7);
    const localX = (rng() - 0.5) * (stand === 0 ? 74 : 66);
    const localZ = row * 1.9 + 0.9;
    const localY = row * 1.35 + 1.65;
    if (stand === 0) {
      dummy.position.set(4 - localX, localY, 33 - localZ);
    } else {
      dummy.position.set(8 + localX, localY, 72 + localZ);
    }
    dummy.rotation.set(0, rng() * Math.PI * 2, 0);
    const sc = 0.85 + rng() * 0.3;
    dummy.scale.set(sc, sc, sc);
    dummy.updateMatrix();
    crowdInst.setMatrixAt(i, dummy.matrix);
    tmpCol.setHex(jerseyPalette[Math.floor(rng() * jerseyPalette.length)]);
    crowdInst.setColorAt(i, tmpCol);
  }
  crowdInst.instanceMatrix.needsUpdate = true;
  if (crowdInst.instanceColor) crowdInst.instanceColor.needsUpdate = true;
  group.add(crowdInst);

  // Start / Finish Beveled Light Gantry over main straight
  const gantry = new THREE.Group();
  gantry.position.set(0, 0, 52);
  const archCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, -9.8),
    new THREE.Vector3(0, 7.6, -9.2),
    new THREE.Vector3(0, 9.2, 0),
    new THREE.Vector3(0, 7.6, 9.2),
    new THREE.Vector3(0, 0, 9.8),
  ]);
  const arch = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 32, 0.55, 16, false), steelMastMat);
  arch.castShadow = true;
  gantry.add(arch);

  const lightPodMat = new THREE.MeshStandardMaterial({ color: 0x0f141c, roughness: 0.4, metalness: 0.5 });
  const startBulbMat = new THREE.MeshStandardMaterial({
    color: 0xff2222,
    emissive: 0xff2020,
    emissiveIntensity: 3.0,
  });
  for (let l = -2; l <= 2; l++) {
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.8, 16), lightPodMat);
    pod.position.set(0.35, 8.2, l * 2.2);
    pod.rotation.z = Math.PI / 2;
    gantry.add(pod);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), startBulbMat);
    bulb.position.set(-0.1, 8.2, l * 2.2);
    gantry.add(bulb);
  }
  group.add(gantry);

  // Perimeter Floodlight Towers (set well back so NO pole blocks Beats 4, 5, or 6!)
  const towerPoleGeo = new THREE.CylinderGeometry(0.22, 0.48, 20, 12);
  const floodLampMat = new THREE.MeshStandardMaterial({
    color: 0xfff3d4,
    emissive: 0xffb857,
    emissiveIntensity: 2.6,
  });
  const towerCoords = [
    [-66, 94], [58, 92], [118, 28], [98, -56], [-22, -74], [-124, 14], [56, -16],
  ];
  for (const [tx, tz] of towerCoords) {
    const pole = new THREE.Mesh(towerPoleGeo, steelMastMat);
    pole.position.set(tx, 10, tz);
    pole.castShadow = true;
    group.add(pole);
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 1.8, 1.1, 6), lightPodMat);
    head.position.set(tx, 20.2, tz);
    head.lookAt(0, 0, 18);
    group.add(head);
    const face = new THREE.Mesh(new THREE.CircleGeometry(1.5, 16), floodLampMat);
    face.position.set(tx, 20.0, tz);
    face.lookAt(0, 0, 18);
    group.add(face);
  }

  // 6. Alpha-Cutout Tropical Palm Foliage Cards (InstancedMesh, alphaTest: 0.5)
  const palmTex = ctx.pbr.createFoliageAlphaTexture();
  const palmMat = new THREE.MeshStandardMaterial({
    map: palmTex,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
    roughness: 0.82,
    metalness: 0.04,
  });
  const palmGeo = new THREE.PlaneGeometry(7.2, 8.8);
  palmGeo.translate(0, 4.2, 0);
  const PALM_COUNT = 160;
  const palmInst = new THREE.InstancedMesh(palmGeo, palmMat, PALM_COUNT);
  palmInst.frustumCulled = true;
  let pi = 0;
  for (let tries = 0; tries < 900 && pi < PALM_COUNT; tries++) {
    const rx = (rng() - 0.5) * 290;
    const rz = (rng() - 0.5) * 230;
    // Reject spots too close to track or grandstands
    let near = false;
    for (let s = 0; s < 48; s++) {
      trackCurve.getPointAt(s / 48, tmpP);
      if (Math.hypot(rx - tmpP.x, rz - tmpP.z) < 16.5) {
        near = true;
        break;
      }
    }
    if (near || (Math.abs(rx - 4) < 50 && Math.abs(rz - 52) < 34)) continue;
    const sc = 0.72 + rng() * 0.75;
    // Two crossed planes per palm look volumetric from every angle
    for (let cross = 0; cross < 2 && pi < PALM_COUNT; cross++) {
      dummy.position.set(rx, -0.1, rz);
      dummy.rotation.set(0, rng() * Math.PI + cross * (Math.PI * 0.5), 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      palmInst.setMatrixAt(pi++, dummy.matrix);
    }
  }
  palmInst.count = pi;
  palmInst.instanceMatrix.needsUpdate = true;
  group.add(palmInst);

  // 7. Golden-Hour Subsurface-Scattering Cloud Strata + Dive Veil Corridor
  const cloudGroup = new THREE.Group();
  const sssMat = ctx.createSSSCloudMaterial({ opacity: 0.56, depthWrite: false });
  if (sssMat?.uniforms?.uSunDir) {
    sssMat.uniforms.uSunDir.value.copy(sunDir);
  }
  const cloudPuffGeo = new THREE.SphereGeometry(1, 20, 14);
  const cloudPuffs = [];
  for (let i = 0; i < 64; i++) {
    const m = new THREE.Mesh(cloudPuffGeo, sssMat);
    const angle = rng() * Math.PI * 2;
    const dist = 78 + rng() * 195;
    const cx = Math.cos(angle) * dist;
    const cz = Math.sin(angle) * dist - 10;
    const cy = 44 + rng() * 26;
    const sx = 24 + rng() * 34;
    const sy = 3.2 + rng() * 4.8;
    const sz = 20 + rng() * 28;
    m.position.set(cx, cy, cz);
    m.scale.set(sx, sy, sz);
    m.frustumCulled = true;
    cloudGroup.add(m);
    cloudPuffs.push({ mesh: m, baseY: cy, driftPhase: rng() * Math.PI * 2, isCore: false });
  }
  // Low wispy dive-veil puffs camera plunges cleanly past in Beat 2 (p = 0.06..0.125)
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(cloudPuffGeo, sssMat);
    const sideSign = i % 2 === 0 ? -1 : 1;
    const cx = -34 + sideSign * (14 + rng() * 28);
    const cz = 82 + (rng() - 0.5) * 65;
    const cy = 50 + rng() * 22;
    m.position.set(cx, cy, cz);
    m.scale.set(22 + rng() * 20, 4.0 + rng() * 4.2, 18 + rng() * 18);
    m.frustumCulled = true;
    cloudGroup.add(m);
    cloudPuffs.push({ mesh: m, baseY: cy, driftPhase: rng() * Math.PI * 2, isCore: true });
  }
  group.add(cloudGroup);

  // 8. Twin Sculpted Beveled F1 Cars (NO duplicate 3D F1 emblem — Beat 3 uses crisp HUD SVG!)
  const carbonPBR = ctx.pbr.createCarbonWeavePBR();
  const steelWearPBR = ctx.pbr.createMachinedSteelPBR(true);
  const contactShadowTex =
    typeof ctx.createContactShadowTexture === 'function' ? ctx.createContactShadowTexture() : null;

  // Car 1: Lewis Hamilton #44 Mercedes W07-inspired
  const car44 = createF1Car({
    primaryColor: 0xcbd5df,
    accentColor: 0x00d2be,
    helmetColor: 0xfacc15,
    visorTint: 0x10b981,
    tCamColor: 0x111827,
    carbonPBR,
    steelWearPBR,
    withPowerUnit: true,
    tireStripeColor: 0xef4444, // Soft red Pirelli
    contactShadowTex,
  });
  group.add(car44.root);

  // Car 2: Rival F1 Car (deep crimson / midnight navy)
  const carRival = createF1Car({
    primaryColor: 0x9f1239,
    accentColor: 0x172554,
    helmetColor: 0xf8fafc,
    visorTint: 0x3b82f6,
    tCamColor: 0xfacc15,
    carbonPBR,
    steelWearPBR,
    withPowerUnit: false,
    tireStripeColor: 0xfacc15, // Medium yellow Pirelli
    contactShadowTex,
  });
  group.add(carRival.root);

  // Reusable temporaries (zero per-frame heap churn!)
  const camPos = new THREE.Vector3();
  const camTgt = new THREE.Vector3();
  const pos44 = new THREE.Vector3();
  const tan44 = new THREE.Vector3();
  const side44 = new THREE.Vector3();
  const posRiv = new THREE.Vector3();
  const tanRiv = new THREE.Vector3();
  const sideRiv = new THREE.Vector3();
  const wheelWorldL = new THREE.Vector3();
  const wheelWorldR = new THREE.Vector3();
  const exhaustWorld = new THREE.Vector3();
  const smokeVel = new THREE.Vector3();
  const bearingWorldPos = new THREE.Vector3();
  const shockQuat = new THREE.Quaternion();
  const lookDir = new THREE.Vector3();
  const warmSunCol = new THREE.Color(0xffb56b);
  const cadSunCol = new THREE.Color(0x7dd3fc);
  const warmHemiSky = new THREE.Color(0xffd2a1);
  const cadHemiSky = new THREE.Color(0x38bdf8);
  const warmAccent = new THREE.Color(0xff7722);
  const cadAccent = new THREE.Color(0x38bdf8);

  let smokeCooldown = 0;
  let shockCooldown = 0;
  let crankAngle = 0;
  let wheelAngle = 0;

  // -------------------------------------------------------------------------
  // update(p, dt, time) — 16-Beat Timeline: Beats 1..8 (p in [0.00, 0.515])
  //   Beat 1 (0.02): Golden-Hour Volumetric Cloud Sea
  //   Beat 2 (0.09): Dive Through Clouds -> Sepang Reveal
  //   Beat 3 (0.15): F1 Logo Pause (HUD overlay only)
  //   Beat 4 (0.22): Race 3A — Straight Chase behind both cars
  //   Beat 5 (0.28): Race 3B — Dramatic Turn 15 Apex Drift
  //   Beat 6 (0.34): Race 3C — #44 Blowout, Hot Brakes, Gravel Retirement
  //   Beat 7 (0.40): SEPARATE Car Blueprint Tap (full car silhouette)
  //   Beat 8 (0.47): SEPARATE Bearing Zoom Tap (V6 + 18 rollers + shockwaves)
  // -------------------------------------------------------------------------
  function update(p, dt, time) {
    const safeDt = Math.min(Math.max(dt || 0.016, 0.001), 0.05);

    // Animate wet-sheen planar reflection normal scroll
    waterNormal.offset.x = (time * 0.035) % 1;
    waterNormal.offset.y = (time * 0.018) % 1;

    // Cloud SSS & Volumetric Cloud Sea uniforms + dive parting
    if (sssMat?.uniforms?.uTime) sssMat.uniforms.uTime.value = time;
    if (sssMat?.uniforms?.uOpacity) {
      // Keep Beat 1 (p<=0.055) pure uninterrupted volumetric cloud sea; softly fade in wisps mid-dive
      sssMat.uniforms.uOpacity.value = smoothstep(0.055, 0.088, p) * 0.34;
    }
    if (cloudSeaMat?.uniforms) {
      if (cloudSeaMat.uniforms.uTime) cloudSeaMat.uniforms.uTime.value = time;
      if (cloudSeaMat.uniforms.uSunDir) cloudSeaMat.uniforms.uSunDir.value.copy(sunDir);
      // Dominant full-frame cloud sea in Beat 1, softening gracefully during Beat 2 dive
      if (cloudSeaMat.uniforms.uOpacity) {
        cloudSeaMat.uniforms.uOpacity.value = 1.0 - smoothstep(0.055, 0.145, p) * 0.72;
      }
    }
    for (let i = 0; i < cloudPuffs.length; i++) {
      const cp = cloudPuffs[i];
      cp.mesh.position.y = cp.baseY + Math.sin(time * 0.25 + cp.driftPhase) * 0.9;
      if (cp.isCore) {
        const lift = smoothstep(0.065, 0.125, p);
        cp.mesh.position.y += lift * 32.0;
        cp.mesh.visible = p > 0.06 && p < 0.135;
      }
    }

    // Separate Blueprint dissolves:
    //   bp: dissolves exterior cleanly at Beat 7 (p = 0.372..0.40)
    //   cutawayClear: opens rear exhaust/rain-light/diffuser strictly at Beat 8 (p = 0.435..0.455)
    const bp = smoothstep(0.370, 0.398, p);
    const cutawayClear = smoothstep(0.432, 0.452, p);
    sky.mat.uniforms.uBlueprint.value = bp;
    sky.mat.uniforms.uTime.value = time;
    if (cloudSeaMesh) cloudSeaMesh.visible = p < 0.385 && bp < 0.25;
    cloudGroup.visible = p > 0.055 && p < 0.385;
    wetReflector.visible = p < 0.385;
    wetOverlay.visible = p < 0.385;

    // Lighting & Post-Processing grade morph (Warm Golden Hour -> Crisp Cold CAD Cyan)
    ctx.sunLight.color.copy(warmSunCol).lerp(cadSunCol, bp);
    ctx.sunLight.intensity = lerp(2.85, 1.9, bp);
    ctx.hemiLight.color.copy(warmHemiSky).lerp(cadHemiSky, bp);
    ctx.hemiLight.intensity = lerp(1.32, 0.58, bp);
    ctx.accentLight.color.copy(warmAccent).lerp(cadAccent, bp);

    ctx.setGrade({
      warmth: lerp(0.75, -0.68, bp),
      bloom: p < 0.18 ? 0.36 : p >= 0.44 ? 0.72 : lerp(0.38, 0.58, bp),
      dofBlur: p >= 0.44 ? 0.22 : p < 0.06 ? 0.06 : 0.03,
      exposure: lerp(1.04, 1.12, bp),
    });

    // Darken ground smoothly into deep CAD obsidian during blueprint phase
    // Keep Beat 1 (p<=0.042) pure uninterrupted volumetric cloud sea with no dark ground hole
    ground.visible = p > 0.042;
    groundMat.color.setHex(0x1b2318).lerp(new THREE.Color(0x05080d), bp);
    bpGrid.material.opacity = bp * 0.45;
    bpRing.material.opacity = bp * 0.72;

    // -----------------------------------------------------------------------
    // Car Positions & Choreography (Verified against Sepang trackCurve)
    //   Back straight: u = 0.76..0.86 (z~14.5, tan=(-1,0))
    //   Turn 15 apex:  u = 0.90..0.95 (x~-90, z~30..42, curv=0.26..0.40)
    //   Main straight: u = 0.00..0.11 (z~52, tan=(+1,0), gravel trap z=59..74)
    // -----------------------------------------------------------------------
    let u44 = 0.805;
    let lat44 = 0.0;
    let slip44 = 0.0;
    let steer44 = 0.0;
    let brake44 = 0.12;

    let uRiv = 0.815;
    let latRiv = 1.6;
    let slipRiv = 0.0;
    let steerRiv = 0.0;
    let brakeRiv = 0.10;

    let engineFail = 0.0;
    let carSpeed44 = 18.0;

    if (p < 0.185) {
      // Rolling demo laps visible far below during Beats 1–3
      const safeTime = Number.isFinite(time) ? time : 0;
      u44 = (((0.01 + safeTime * 0.025) % 1) + 1) % 1;
      uRiv = ((u44 + 0.014) % 1 + 1) % 1;
      lat44 = -1.6;
      latRiv = 1.8;
    } else if (p < 0.252) {
      // Beat 4 (p=0.22): Straight Chase on wide dead-straight inner back straight (u = 0.78..0.84)
      const t = clamp01((p - 0.185) / (0.252 - 0.185));
      u44 = lerp(0.775, 0.845, t);
      uRiv = lerp(0.784, 0.858, t);
      lat44 = -1.8;
      latRiv = 2.0;
      slip44 = 0.0;
      steer44 = 0.0;
      brake44 = 0.22 + smoothstep(0.72, 1.0, t) * 0.45;
      brakeRiv = 0.20 + smoothstep(0.72, 1.0, t) * 0.42;
      carSpeed44 = 28.0;
    } else if (p < 0.312) {
      // Beat 5 (p=0.28): Dramatic Turn 15 Counter-Steer Apex Drift (u = 0.895..0.948)
      const t = clamp01((p - 0.252) / (0.312 - 0.252));
      u44 = lerp(0.892, 0.948, t);
      uRiv = lerp(0.901, 0.958, t);
      const driftBell = Math.sin(clamp01((t - 0.04) / 0.92) * Math.PI);
      lat44 = lerp(-1.5, 0.6, t);
      latRiv = lerp(2.2, 2.8, t);
      slip44 = -0.34 * (0.45 + 0.55 * driftBell);  // dramatic tail-out yaw!
      steer44 = 0.44 * (0.45 + 0.55 * driftBell);  // sharp counter-steer!
      slipRiv = -0.28 * (0.45 + 0.55 * driftBell);
      steerRiv = 0.36 * (0.45 + 0.55 * driftBell);
      brake44 = 0.55 + driftBell * 0.25;
      brakeRiv = 0.52 + driftBell * 0.22;
      carSpeed44 = 22.0;
    } else {
      // Beat 6 (p=0.34) & Beats 7–8 (p>=0.372): #44 Blowout -> Hot Brakes -> Gravel Runoff!
      const t = clamp01((p - 0.312) / (0.372 - 0.312));
      const decel = 1.0 - Math.pow(1.0 - t, 2.2);
      u44 = (0.985 + decel * 0.045) % 1; // wraps smoothly from x=-65 into x=-38 on main straight!
      lat44 = lerp(-1.2, -11.6, smoothstep(0.06, 0.88, t)); // +Z outer gravel runoff (side = -Z!)
      slip44 = Math.sin(t * Math.PI) * 0.14;
      steer44 = (1.0 - t) * 0.22;
      engineFail = smoothstep(0.312, 0.324, p);
      brake44 = p < 0.375 ? 0.96 : 0.35; // flaring hot orange brakes during blowout retirement!
      carSpeed44 = lerp(20.0, 0.0, t);

      // Rival rockets cleanly across checkered finish line (x = 0 -> u ~ 0.090)
      const tr = clamp01((p - 0.312) / (0.38 - 0.312));
      uRiv = (0.015 + tr * 0.155) % 1;
      latRiv = lerp(1.9, 1.7, tr);
      brakeRiv = 0.18;
    }

    // Guarantee strictly in [0, 1) before CatmullRomCurve3 lookup (prevents negative/NaN crash)
    u44 = Number.isFinite(u44) ? ((u44 % 1) + 1) % 1 : 0.01;
    uRiv = Number.isFinite(uRiv) ? ((uRiv % 1) + 1) % 1 : 0.024;

    // Apply #44 transform (seated cleanly on raised crowned track y = 0.16!)
    trackCurve.getPointAt(u44, pos44);
    trackCurve.getTangentAt(u44, tan44).normalize();
    side44.crossVectors(upVec, tan44).normalize();
    car44.root.position.set(pos44.x + side44.x * lat44, 0.16, pos44.z + side44.z * lat44);
    const yaw44 = Math.atan2(tan44.x, tan44.z) + slip44;
    car44.root.rotation.set(0, yaw44, slip44 * 0.08);
    car44.exhaustMat.emissiveIntensity = 0.25 + engineFail * 2.8 * (0.6 + 0.4 * Math.sin(time * 28));
    car44.rainLightMat.emissiveIntensity = 2.2 + Math.sin(time * 16) * 1.0;
    car44.setBrakeHeat(brake44);

    // Apply Rival transform
    trackCurve.getPointAt(uRiv, posRiv);
    trackCurve.getTangentAt(uRiv, tanRiv).normalize();
    sideRiv.crossVectors(upVec, tanRiv).normalize();
    carRival.root.position.set(posRiv.x + sideRiv.x * latRiv, 0.16, posRiv.z + sideRiv.z * latRiv);
    carRival.root.rotation.set(0, Math.atan2(tanRiv.x, tanRiv.z) + slipRiv, slipRiv * 0.08);
    carRival.setBrakeHeat(brakeRiv);

    // Wheel spin & counter-steer
    wheelAngle += safeDt * carSpeed44;
    for (const wm of car44.wheelMeshes) wm.rotation.x = wheelAngle;
    for (const fg of car44.frontSteerGroups) fg.rotation.y = steer44;
    for (const wm of carRival.wheelMeshes) wm.rotation.x = wheelAngle * 1.15;
    for (const fg of carRival.frontSteerGroups) fg.rotation.y = steerRiv;

    // Blueprint cross-fade + rear cutaway clear (separate Beat 7 vs Beat 8!)
    car44.setBlueprint(bp, cutawayClear);
    bpGridGroup.position.set(car44.root.position.x, 0.0, car44.root.position.z);

    // Tire smoke + Engine failure smoke plume via ctx.particles.spawn
    smokeCooldown -= safeDt;
    if (smokeCooldown <= 0 && p >= 0.252 && p < 0.388) {
      if (p < 0.312) {
        smokeCooldown = 0.022;
        for (const car of [car44, carRival]) {
          wheelWorldL.set(-0.92, 0.22, -1.65);
          wheelWorldR.set(0.92, 0.22, -1.65);
          car.root.localToWorld(wheelWorldL);
          car.root.localToWorld(wheelWorldR);
          smokeVel.set((rng() - 0.5) * 1.5, 1.1 + rng() * 1.3, (rng() - 0.5) * 1.5);
          ctx.particles.spawn(wheelWorldL, smokeVel, 2.5 + rng() * 1.2, 1.0 + rng() * 0.4, 0xf2ece1);
          ctx.particles.spawn(wheelWorldR, smokeVel, 2.5 + rng() * 1.2, 1.0 + rng() * 0.4, 0xf2ece1);
        }
      } else if (engineFail > 0.05) {
        smokeCooldown = 0.028;
        exhaustWorld.set(0, 0.62, -1.75);
        car44.root.localToWorld(exhaustWorld);
        smokeVel.set((rng() - 0.5) * 1.4, 2.9 + rng() * 2.2, (rng() - 0.5) * 1.4);
        const col = rng() > 0.72 ? 0xff7b29 : 0x8b929d;
        ctx.particles.spawn(exhaustWorld, smokeVel, 2.9 + rng() * 2.2, 1.45 + rng() * 0.6, col);
      }
    }

    // Beat 3 HUD F1 Light-Sweep (NO duplicate 3D emblem!)
    if (p >= 0.125 && p <= 0.185) {
      const lp = clamp01((p - 0.125) / (0.185 - 0.125));
      ctx.setHudOverlay?.('f1-logo', lp);
    }

    // -----------------------------------------------------------------------
    // Camera Choreography (1-Beat-Per-Spacebar, Zero Blocking Poles)
    // -----------------------------------------------------------------------
    let fov = 50;

    if (p < 0.06) {
      // BEAT 1 (p=0.02): Golden-Hour Volumetric Cloud Sea Hero Shot
      const t = clamp01(p / 0.06);
      camPos.set(lerp(-38, -42, t), lerp(112, 96, t), lerp(155, 138, t));
      camTgt.set(lerp(24, 18, t), lerp(112, 84, t), lerp(-45, -20, t));
      fov = 56;
    } else if (p < 0.125) {
      // BEAT 2 (p=0.09): Dive Through Clouds -> Reveal Illuminated Sepang Circuit
      const t = clamp01((p - 0.06) / 0.065);
      const dive = smoothstep(0.0, 0.92, t);
      camPos.set(lerp(-42, -52, dive), lerp(92, 34, dive), lerp(138, 108, dive));
      camTgt.set(lerp(18, 4, dive), lerp(72, 2, dive), lerp(-20, 24, dive));
      fov = lerp(56, 48, dive);
    } else if (p < 0.185) {
      // BEAT 3 (p=0.15): Sweeping Aerial Hero Angle + F1 Logo Pause
      const t = clamp01((p - 0.125) / 0.06);
      const ease = t * (2 - t);
      camPos.set(lerp(-52, -26, ease), lerp(34, 28, ease), lerp(108, 92, ease));
      camTgt.set(0, lerp(8, 10, ease), 38);
      fov = 46;
    } else if (p < 0.252) {
      // BEAT 4 (p=0.22): Race 3A — Low Dynamic 3rd-Person Straight Chase behind BOTH Cars
      const t = clamp01((p - 0.185) / (0.252 - 0.185));
      const blend = smoothstep(0.0, 0.25, t);
      const midX = (car44.root.position.x + carRival.root.position.x) * 0.5;
      const midZ = (car44.root.position.z + carRival.root.position.z) * 0.5;
      const backDist = lerp(14.0, 8.8, blend);
      camPos.set(
        midX - tan44.x * backDist + side44.x * 1.1,
        lerp(6.8, 2.35, blend),
        midZ - tan44.z * backDist + side44.z * 1.1
      );
      camTgt.set(midX + tan44.x * 6.5, 0.85, midZ + tan44.z * 6.5);
      ctx.accentLight.position.set(camPos.x + side44.x * 3, camPos.y + 3.2, camPos.z + side44.z * 3);
      ctx.accentLight.intensity = 2.6;
      fov = lerp(46, 54, blend);
    } else if (p < 0.312) {
      // BEAT 5 (p=0.28): Race 3B — Dramatic Side-Rear Apex Drift around Turn 15
      const t = clamp01((p - 0.252) / (0.312 - 0.252));
      const midX = (car44.root.position.x + carRival.root.position.x) * 0.5;
      const midZ = (car44.root.position.z + carRival.root.position.z) * 0.5;
      camPos.set(
        midX - tan44.x * 9.8 + side44.x * lerp(-3.8, -5.2, t),
        lerp(2.6, 2.15, t),
        midZ - tan44.z * 9.8 + side44.z * lerp(-3.8, -5.2, t)
      );
      camTgt.set(midX + tan44.x * 3.6, 0.85, midZ + tan44.z * 3.6);
      ctx.accentLight.position.set(camPos.x + side44.x * 4, camPos.y + 3.5, camPos.z + side44.z * 4);
      ctx.accentLight.intensity = 3.0;
      fov = 54;
    } else if (p < 0.372) {
      // BEAT 6 (p=0.34): #44 Blowout & Gravel Retirement + Rival Rockets Across Finish!
      const t = clamp01((p - 0.312) / (0.372 - 0.312));
      const shakeEnv = Math.exp(-t * 8.5) * Math.sin(t * 72.0) * 0.38;
      camPos.set(
        car44.root.position.x - tan44.x * lerp(8.8, 7.6, t) + side44.x * lerp(-2.4, -3.2, t) + shakeEnv,
        lerp(2.35, 2.15, t) + shakeEnv * 0.4,
        car44.root.position.z - tan44.z * lerp(8.8, 7.6, t) + side44.z * lerp(-2.4, -3.2, t)
      );
      camTgt.set(
        lerp(car44.root.position.x + 8.0, car44.root.position.x + 14.0, t),
        0.95,
        lerp(car44.root.position.z - 2.0, 56.0, t)
      );
      ctx.accentLight.position.set(camPos.x, camPos.y + 2.5, camPos.z + 2.0);
      ctx.accentLight.intensity = 2.8;
      fov = lerp(52, 48, t);
    } else if (p < 0.435) {
      // BEAT 7 (p=0.40): SEPARATE Car Blueprint Tap — Full Sculpted W07 Silhouette!
      const t = clamp01((p - 0.372) / (0.435 - 0.372));
      const orbitYaw = lerp(-0.85, -0.35, t);
      const dist = lerp(7.0, 5.9, smoothstep(0.0, 0.85, t));
      const elev = lerp(2.3, 1.85, t);
      lookDir.set(Math.sin(yaw44 + orbitYaw), 0, Math.cos(yaw44 + orbitYaw));
      camPos.set(
        car44.root.position.x - lookDir.x * dist,
        car44.root.position.y + elev,
        car44.root.position.z - lookDir.z * dist
      );
      camTgt.set(car44.root.position.x, 0.62, car44.root.position.z);
      ctx.accentLight.position.set(camPos.x + 2.0, camPos.y + 2.0, camPos.z + 2.0);
      ctx.accentLight.intensity = 2.4;
      fov = 42;

      // Gentle internal crankshaft idle visible inside translucent shell
      crankAngle += safeDt * 6.0;
      if (car44.crankGroup) car44.crankGroup.rotation.z = crankAngle;
      car44.updateRollers(crankAngle * 0.48, 0.2);

      if (p >= 0.382) {
        ctx.setHudOverlay?.('car-blueprint', clamp01((p - 0.382) / 0.05));
      }
    } else {
      // BEAT 8 (p=0.47): SEPARATE Bearing Zoom Tap — Macro V6 + 18 Rollers + Shockwaves!
      const t = clamp01((p - 0.435) / (0.515 - 0.435));
      const zoom = smoothstep(0.0, 0.55, t);

      if (car44.bearingAnchor) {
        car44.bearingAnchor.getWorldPosition(bearingWorldPos);
      } else {
        bearingWorldPos.copy(car44.root.position).add(new THREE.Vector3(0, 0.5, 0));
      }

      // Spin crankshaft & rollers in slow dramatic inspection speed
      crankAngle += safeDt * lerp(8.0, 2.4, zoom);
      if (car44.crankGroup) car44.crankGroup.rotation.z = crankAngle;
      const defectHit = Math.pow(Math.max(0, Math.sin(crankAngle * 4.5)), 8);
      car44.updateRollers(crankAngle * 0.48, defectHit);

      // Subtle mechanical vibration at wear contact pulse
      const vib = defectHit * 0.014 * zoom;
      if (car44.bearingAnchor) {
        car44.bearingAnchor.position.x = vib * Math.sin(time * 90);
        car44.bearingAnchor.position.y = -0.02 + vib * Math.cos(time * 110);
      }

      // Fire crisp expanding acoustic fault shockwave rings from the scored wear patch!
      shockCooldown -= safeDt;
      if (p >= 0.445 && shockCooldown <= 0) {
        shockCooldown = 0.48;
        shockQuat.copy(car44.root.quaternion);
        ctx.shockwaves.trigger(bearingWorldPos, shockQuat, 0xff5a1f, 1.45, 0.95);
      }

      // Tight unobstructed push behind rear cutaway straight onto big-end bearing
      const dist = lerp(2.8, 1.28, zoom);
      const yawOrbit = lerp(-0.18, 0.12, zoom);
      const elev = lerp(0.75, 0.16, zoom);
      lookDir.set(Math.sin(yaw44 + yawOrbit), 0, Math.cos(yaw44 + yawOrbit));

      camPos.set(
        bearingWorldPos.x - lookDir.x * dist,
        bearingWorldPos.y + elev,
        bearingWorldPos.z - lookDir.z * dist
      );
      camTgt.set(bearingWorldPos.x, bearingWorldPos.y - 0.02, bearingWorldPos.z);

      ctx.accentLight.position.set(
        bearingWorldPos.x - lookDir.x * 1.6,
        bearingWorldPos.y + 0.7,
        bearingWorldPos.z - lookDir.z * 1.6
      );
      ctx.accentLight.intensity = lerp(2.4, 4.4, zoom);
      fov = lerp(42, 36, zoom);

      if (p >= 0.44) {
        ctx.setHudOverlay?.('bearing-callout', clamp01((p - 0.44) / 0.075));
      }
    }

    ctx.setCamera(camPos, camTgt, fov);
  }

  return { group, update };
}
