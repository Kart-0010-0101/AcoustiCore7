import * as THREE from 'three';

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

function applyPBR(target, pbr) {
  if (!pbr) return target;
  if (pbr.map) target.map = pbr.map;
  if (pbr.normalMap) target.normalMap = pbr.normalMap;
  if (pbr.roughnessMap) target.roughnessMap = pbr.roughnessMap;
  if (pbr.metalnessMap) target.metalnessMap = pbr.metalnessMap;
  if (pbr.displacementMap) target.displacementMap = pbr.displacementMap;
  if (pbr.emissiveMap) target.emissiveMap = pbr.emissiveMap;
  if (pbr.alphaMap) target.alphaMap = pbr.alphaMap;
  return target;
}

function makeAirfoilShape(chord, thickness) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(chord * 0.15, thickness * 0.95, chord * 0.45, thickness * 0.85, chord, thickness * 0.04);
  s.lineTo(chord, -thickness * 0.04);
  s.bezierCurveTo(chord * 0.45, -thickness * 0.48, chord * 0.15, -thickness * 0.52, 0, 0);
  return s;
}

function makeFanBladeGeometry(length = 0.72, rootWidth = 0.16, tipWidth = 0.25) {
  const shape = new THREE.Shape();
  shape.moveTo(-rootWidth * 0.5, 0.08);
  shape.quadraticCurveTo(-tipWidth * 0.52, length * 0.55, -tipWidth * 0.42, length);
  shape.quadraticCurveTo(0, length + 0.04, tipWidth * 0.46, length * 0.96);
  shape.quadraticCurveTo(tipWidth * 0.56, length * 0.48, rootWidth * 0.5, 0.08);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.translate(0, 0, -0.012);

  // Subtle aerodynamic twist from root to tip
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = clamp01(y / length);
    const angle = lerp(0.58, 0.24, t);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    pos.setX(i, x * c - z * s);
    pos.setZ(i, x * s + z * c);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createActJet(ctx = {}) {
  const pbr = ctx.pbr || {};
  const group = new THREE.Group();
  group.name = 'act-jet-root';

  const aircraft = new THREE.Group();
  aircraft.name = 'boeing-737-700';
  group.add(aircraft);

  // --- Shared Materials ---
  const hullMat = new THREE.MeshPhysicalMaterial({
    color: 0xeef2f7,
    metalness: 0.35,
    roughness: 0.24,
    clearcoat: 0.85,
    clearcoatRoughness: 0.14,
  });

  const liveryBlueMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e40af,
    metalness: 0.32,
    roughness: 0.26,
    clearcoat: 0.8,
  });

  const liveryAmberMat = new THREE.MeshPhysicalMaterial({
    color: 0xf59e0b,
    metalness: 0.25,
    roughness: 0.28,
    clearcoat: 0.75,
  });

  const liveryRedMat = new THREE.MeshPhysicalMaterial({
    color: 0xdc2626,
    metalness: 0.28,
    roughness: 0.26,
    clearcoat: 0.75,
  });

  const wingMat = new THREE.MeshPhysicalMaterial({
    color: 0xd4dae2,
    metalness: 0.42,
    roughness: 0.3,
    clearcoat: 0.65,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xdbe4ee,
    metalness: 0.96,
    roughness: 0.12,
  });

  const cockpitGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x8cc2e8,
    metalness: 0.05,
    roughness: 0.06,
    transmission: 0.9,
    ior: 1.5,
    thickness: 0.18,
    transparent: true,
    opacity: 0.95,
  });

  const titaniumPBR = pbr.createBrushedTitaniumPBR ? pbr.createBrushedTitaniumPBR(false) : null;
  const titaniumMat = applyPBR(
    new THREE.MeshStandardMaterial({
      color: 0xbac4d1,
      metalness: 0.88,
      roughness: 0.28,
    }),
    titaniumPBR
  );

  const heroTitaniumPBR = pbr.createBrushedTitaniumPBR ? pbr.createBrushedTitaniumPBR(true) : titaniumPBR;
  const heroBladeMat = applyPBR(
    new THREE.MeshStandardMaterial({
      color: 0xc8d2de,
      metalness: 0.86,
      roughness: 0.26,
      emissive: new THREE.Color(0x120604),
      emissiveIntensity: 0.6,
    }),
    heroTitaniumPBR
  );

  // --- Fuselage (40 radial segs LatheGeometry, nose toward +Z) ---
  const fusePts = [
    new THREE.Vector2(0.001, -9.2),
    new THREE.Vector2(0.18, -8.8),
    new THREE.Vector2(0.55, -7.8),
    new THREE.Vector2(0.95, -6.2),
    new THREE.Vector2(1.24, -4.6),
    new THREE.Vector2(1.32, -3.5),
    new THREE.Vector2(1.32, 3.8),
    new THREE.Vector2(1.24, 4.9),
    new THREE.Vector2(1.06, 5.85),
    new THREE.Vector2(0.76, 6.55),
    new THREE.Vector2(0.36, 7.05),
    new THREE.Vector2(0.001, 7.25),
  ];
  const fuseGeo = new THREE.LatheGeometry(fusePts, 40);
  fuseGeo.rotateX(Math.PI / 2);
  const fuselage = new THREE.Mesh(fuseGeo, hullMat);
  fuselage.castShadow = true;
  fuselage.receiveShadow = true;
  fuselage.frustumCulled = true;
  aircraft.add(fuselage);

  // Subtle aerospace cheatline rings (smooth full-circumference, no hard seam)
  const stripeBlueGeo = new THREE.TorusGeometry(1.326, 0.055, 10, 48);
  const stripeBlue = new THREE.Mesh(stripeBlueGeo, liveryBlueMat);
  stripeBlue.position.set(0, 0, -2.4);
  stripeBlue.frustumCulled = true;
  aircraft.add(stripeBlue);

  const stripeAmberGeo = new THREE.TorusGeometry(1.325, 0.04, 8, 40);
  const stripeAmber = new THREE.Mesh(stripeAmberGeo, liveryAmberMat);
  stripeAmber.position.set(0, -0.05, 3.55);
  stripeAmber.rotation.x = 0.08;
  stripeAmber.frustumCulled = true;
  aircraft.add(stripeAmber);

  // Cockpit Windshield (recessed cleanly into nose brow)
  const windshieldGeo = new THREE.SphereGeometry(0.92, 24, 16, -Math.PI * 0.36, Math.PI * 0.72, Math.PI * 0.28, Math.PI * 0.2);
  windshieldGeo.rotateY(Math.PI / 2);
  windshieldGeo.scale(1.12, 0.72, 1.0);
  const windshield = new THREE.Mesh(windshieldGeo, cockpitGlassMat);
  windshield.position.set(0, 0.32, 5.58);
  windshield.rotation.x = 0.24;
  windshield.frustumCulled = true;
  aircraft.add(windshield);

  // Dark cockpit interior backdrop behind glass
  const cockpitBackMat = new THREE.MeshStandardMaterial({ color: 0x0b1118, roughness: 0.9, metalness: 0.1 });
  const cockpitBack = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.42, 0.75), cockpitBackMat);
  cockpitBack.position.set(0, 0.38, 5.5);
  cockpitBack.frustumCulled = true;
  aircraft.add(cockpitBack);

  // Multi-pane cockpit windshield dark mullion frame bars
  const mullionMat = new THREE.MeshStandardMaterial({ color: 0x111827, metalness: 0.55, roughness: 0.35 });
  for (const ang of [0, -0.34, 0.34, -0.66, 0.66]) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.34, 0.05), mullionMat);
    const r = 0.98;
    bar.position.set(Math.sin(ang) * r * 0.95, 0.44, 5.66 + Math.cos(ang) * 0.62);
    bar.rotation.y = ang * 0.9;
    bar.rotation.x = 0.38;
    bar.frustumCulled = true;
    aircraft.add(bar);
  }
  const browBar = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.04, 0.06), mullionMat);
  browBar.position.set(0, 0.58, 6.08);
  browBar.rotation.x = 0.25;
  aircraft.add(browBar);

  // Aerodynamic wing-root fairing belly blend
  const fairingGeo = new THREE.SphereGeometry(1.42, 24, 16);
  fairingGeo.scale(1.06, 0.46, 3.15);
  const fairing = new THREE.Mesh(fairingGeo, hullMat);
  fairing.position.set(0, -0.78, -0.45);
  fairing.castShadow = true;
  fairing.receiveShadow = true;
  fairing.frustumCulled = true;
  aircraft.add(fairing);

  // Dorsal VHF blade antennas along upper fuselage spine
  const antennaShape = new THREE.Shape();
  antennaShape.moveTo(0, 0);
  antennaShape.lineTo(0.28, 0);
  antennaShape.lineTo(0.14, 0.34);
  antennaShape.lineTo(-0.04, 0.34);
  antennaShape.closePath();
  const antennaGeo = new THREE.ExtrudeGeometry(antennaShape, { depth: 0.028, bevelEnabled: false });
  antennaGeo.rotateY(Math.PI / 2);
  antennaGeo.translate(-0.014, 0, 0);
  for (const az of [2.6, -1.8, -4.1]) {
    const ant = new THREE.Mesh(antennaGeo, mullionMat);
    ant.position.set(0, az < -3.5 ? 1.18 : 1.3, az);
    ant.scale.setScalar(az < -3.5 ? 0.72 : 1.0);
    ant.castShadow = true;
    ant.frustumCulled = true;
    aircraft.add(ant);
  }

  // Cabin window row (instanced dark glass pills on both sides)
  const winGeo = new THREE.CapsuleGeometry(0.065, 0.09, 4, 8);
  winGeo.rotateZ(Math.PI / 2);
  const winMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6, roughness: 0.2 });
  const winCount = 22;
  const windows = new THREE.InstancedMesh(winGeo, winMat, winCount * 2);
  const dummy = new THREE.Object3D();
  let wi = 0;
  for (let side of [-1, 1]) {
    for (let i = 0; i < winCount; i++) {
      dummy.position.set(side * 1.29, 0.18, -3.6 + i * 0.36);
      dummy.rotation.set(0, Math.PI / 2, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      windows.setMatrixAt(wi++, dummy.matrix);
    }
  }
  windows.instanceMatrix.needsUpdate = true;
  windows.frustumCulled = true;
  aircraft.add(windows);

  // --- Swept Wings, Blended Winglets & Empennage ---
  function buildWing(side) {
    const wg = new THREE.Group();
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(side * 8.4, -4.1);
    shape.lineTo(side * 8.4, -4.95);
    shape.lineTo(0, -3.15);
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.26,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.05,
      bevelSegments: 4,
    });
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, wingMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = true;
    wg.add(mesh);

    // Subtle dihedral
    wg.position.set(side * 0.9, -0.42, 1.35);
    wg.rotation.z = side * 0.065;

    // Blended Winglet (note: geo.rotateX(-PI/2) maps shape y=-4.1 -> local z=+4.1)
    const wlShape = new THREE.Shape();
    wlShape.moveTo(0, 0);
    wlShape.lineTo(side * 0.32, 1.35);
    wlShape.lineTo(side * 0.32, 1.55);
    wlShape.lineTo(0, 0.72);
    wlShape.closePath();
    const wlGeo = new THREE.ExtrudeGeometry(wlShape, {
      depth: 0.08,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 3,
    });
    wlGeo.rotateY(Math.PI / 2);
    const winglet = new THREE.Mesh(wlGeo, side > 0 ? liveryRedMat : liveryBlueMat);
    winglet.position.set(side * 8.38, 0.06, 4.15);
    winglet.rotation.z = -side * 0.14;
    winglet.castShadow = true;
    winglet.frustumCulled = true;
    wg.add(winglet);

    // Navigation strobe (Port +X = RED, Starboard -X = GREEN)
    const strobeColor = side > 0 ? 0xff2a2a : 0x22ff66;
    const strobeMat = new THREE.MeshBasicMaterial({ color: strobeColor });
    const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 10), strobeMat);
    strobe.position.set(side * 8.45, 0.18, 4.2);
    strobe.frustumCulled = true;
    wg.add(strobe);

    // 4 flap-track canoes underneath swept wing trailing edge
    const canoeGeo = new THREE.CapsuleGeometry(0.085, 0.85, 6, 12);
    canoeGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const u = 0.2 + i * 0.19;
      const cx = side * (u * 8.2);
      const cz = 2.65 + u * 2.15;
      const canoe = new THREE.Mesh(canoeGeo, wingMat);
      canoe.position.set(cx, -0.09, cz);
      canoe.scale.set(1, 0.78, 1.0 - i * 0.1);
      canoe.castShadow = true;
      canoe.frustumCulled = true;
      wg.add(canoe);
    }

    return { wg, strobeMat };
  }

  const leftWing = buildWing(1); // Port (+X)
  const rightWing = buildWing(-1); // Starboard (-X)
  aircraft.add(leftWing.wg, rightWing.wg);

  // Horizontal Stabilizers
  const hStabShape = new THREE.Shape();
  hStabShape.moveTo(0, 0);
  hStabShape.lineTo(3.6, -1.8);
  hStabShape.lineTo(3.6, -2.45);
  hStabShape.lineTo(0, -1.65);
  hStabShape.closePath();
  const hStabGeo = new THREE.ExtrudeGeometry(hStabShape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 3,
  });
  hStabGeo.rotateX(-Math.PI / 2);
  for (const side of [-1, 1]) {
    const stab = new THREE.Mesh(hStabGeo, wingMat);
    stab.scale.x = side;
    stab.position.set(side * 0.35, 0.25, -6.5);
    stab.rotation.z = side * 0.08;
    stab.castShadow = true;
    stab.frustumCulled = true;
    aircraft.add(stab);
  }

  // Vertical Tail Fin
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(-2.55, 0);
  finShape.lineTo(-3.95, 3.65);
  finShape.lineTo(-2.85, 3.65);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 3,
  });
  finGeo.rotateY(Math.PI / 2);
  finGeo.translate(-0.11, 0, 0);
  const fin = new THREE.Mesh(finGeo, liveryBlueMat);
  fin.position.set(0, 0.72, -5.8);
  fin.castShadow = true;
  fin.frustumCulled = true;
  aircraft.add(fin);

  const tailBeaconMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const tailBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), tailBeaconMat);
  tailBeacon.position.set(0, 0.1, -9.2);
  tailBeacon.frustumCulled = true;
  aircraft.add(tailBeacon);

  // --- Twin Under-Wing Turbofan Nacelles ---
  function buildTurbofan(side, isLeftHero) {
    const ng = new THREE.Group();
    ng.position.set(side * 2.55, -1.08, 0.55);

    // Sculpted airfoil-fairing pylon connecting nacelle cleanly to wing
    const pylonShape = new THREE.Shape();
    pylonShape.moveTo(-1.15, -0.15);
    pylonShape.quadraticCurveTo(-0.35, 0.72, 0.82, 0.62);
    pylonShape.lineTo(1.05, 0.18);
    pylonShape.lineTo(0.85, -0.15);
    pylonShape.closePath();
    const pylonGeo = new THREE.ExtrudeGeometry(pylonShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.02,
      bevelSegments: 2,
    });
    pylonGeo.rotateY(Math.PI / 2);
    pylonGeo.translate(-0.11, 0, 0);
    const pylon = new THREE.Mesh(pylonGeo, wingMat);
    pylon.position.set(0, 0.42, -0.2);
    pylon.castShadow = true;
    pylon.receiveShadow = true;
    pylon.frustumCulled = true;
    ng.add(pylon);

    // Smooth lathed aerodynamic cowling
    const cowlPts = [
      new THREE.Vector2(0.56, -1.55),
      new THREE.Vector2(0.76, -1.2),
      new THREE.Vector2(0.96, -0.4),
      new THREE.Vector2(1.02, 0.35),
      new THREE.Vector2(0.99, 1.05),
      new THREE.Vector2(0.88, 1.48),
      new THREE.Vector2(0.81, 1.48),
      new THREE.Vector2(0.84, 1.02),
      new THREE.Vector2(0.84, -0.8),
      new THREE.Vector2(0.52, -1.55),
    ];
    const cowlGeo = new THREE.LatheGeometry(cowlPts, 36);
    cowlGeo.rotateX(Math.PI / 2);

    const cowlMat = hullMat.clone();
    cowlMat.transparent = true;
    cowlMat.opacity = 1.0;

    const cowl = new THREE.Mesh(cowlGeo, cowlMat);
    cowl.castShadow = true;
    cowl.receiveShadow = true;
    cowl.frustumCulled = true;
    ng.add(cowl);

    // Chrome Intake Lip
    const lipGeo = new THREE.TorusGeometry(0.86, 0.068, 16, 40);
    const lipMat = chromeMat.clone();
    lipMat.transparent = true;
    lipMat.opacity = 1.0;
    const lip = new THREE.Mesh(lipGeo, lipMat);
    lip.position.set(0, 0, 1.46);
    lip.frustumCulled = true;
    ng.add(lip);

    // Intake acoustic liner ring (dark ribbed matte inner barrel)
    const linerMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      metalness: 0.35,
      roughness: 0.85,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.92,
    });
    const liner = new THREE.Mesh(new THREE.CylinderGeometry(0.835, 0.835, 0.56, 32, 1, true), linerMat);
    liner.rotation.x = Math.PI / 2;
    liner.position.set(0, 0, 1.24);
    liner.frustumCulled = true;
    ng.add(liner);

    // Core exhaust nozzle & plug cone at rear of nacelle
    const nozzleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.88, roughness: 0.34 });
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.38, 0.55, 24), nozzleMat);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(0, 0, -1.68);
    nozzle.castShadow = true;
    nozzle.frustumCulled = true;
    ng.add(nozzle);

    const plug = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.65, 20), nozzleMat);
    plug.rotation.x = -Math.PI / 2;
    plug.position.set(0, 0, -2.08);
    plug.frustumCulled = true;
    ng.add(plug);

    // CAD Blueprint Wireframe Overlay (for Left Engine Act 6)
    let blueprintGroup = null;
    let bpShellMat = null;
    let bpEdgesMat = null;
    if (isLeftHero) {
      blueprintGroup = new THREE.Group();
      bpShellMat = new THREE.MeshBasicMaterial({
        color: 0x0ea5e9,
        transparent: true,
        opacity: 0.0,
        wireframe: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const bpShell = new THREE.Mesh(cowlGeo, bpShellMat);
      bpShell.scale.setScalar(1.008);
      bpShell.frustumCulled = true;
      blueprintGroup.add(bpShell);

      const edgesGeo = new THREE.EdgesGeometry(cowlGeo, 12);
      bpEdgesMat = new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthTest: true,
      });
      const bpLines = new THREE.LineSegments(edgesGeo, bpEdgesMat);
      bpLines.scale.setScalar(1.016);
      bpLines.frustumCulled = true;
      blueprintGroup.add(bpLines);

      ng.add(blueprintGroup);
    }

    // Fan Rotor Assembly (24 InstancedMesh twisted beveled titanium blades + spinner)
    const rotor = new THREE.Group();
    rotor.position.set(0, 0, 1.12);
    ng.add(rotor);

    // Front-axis cool-silver intake fill light (active during Beat 12 crack inspection)
    let intakeFillLight = null;
    if (isLeftHero) {
      intakeFillLight = new THREE.PointLight(0xe2e8f0, 0, 12);
      intakeFillLight.position.set(0, 0.12, 2.6);
      ng.add(intakeFillLight);
    }

    const spinnerGeo = new THREE.ConeGeometry(0.24, 0.62, 24);
    spinnerGeo.rotateX(Math.PI / 2);
    const spinner = new THREE.Mesh(spinnerGeo, new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.35, roughness: 0.48 }));
    spinner.position.set(0, 0, 0.25);
    spinner.frustumCulled = true;
    rotor.add(spinner);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.32, 24), titaniumMat);
    hub.rotation.x = Math.PI / 2;
    hub.frustumCulled = true;
    rotor.add(hub);

    const bladeGeo = makeFanBladeGeometry(0.68, 0.14, 0.22);
    const bladeCount = 24;
    const bladesInst = new THREE.InstancedMesh(bladeGeo, titaniumMat, bladeCount);
    const d = new THREE.Object3D();
    for (let i = 0; i < bladeCount; i++) {
      if (isLeftHero && i === 0) {
        d.scale.set(0, 0, 0);
      } else {
        const ang = (i / bladeCount) * Math.PI * 2;
        d.position.set(0, 0, 0);
        d.rotation.set(0, 0, ang);
        d.scale.set(1, 1, 1);
      }
      d.updateMatrix();
      bladesInst.setMatrixAt(i, d.matrix);
    }
    bladesInst.instanceMatrix.needsUpdate = true;
    bladesInst.frustumCulled = true;
    rotor.add(bladesInst);

    // Dedicated Hero Blade with Jagged Glowing Fatigue Crack (on Left Engine, index 0 = top vertical!)
    let heroBladeGroup = null;
    let crackMat = null;
    if (isLeftHero) {
      heroBladeGroup = new THREE.Group();
      const heroBlade = new THREE.Mesh(bladeGeo, heroBladeMat);
      heroBlade.castShadow = true;
      heroBlade.frustumCulled = true;
      heroBladeGroup.add(heroBlade);

      // Jagged glowing amber/red micro-fatigue crack near blade root (proud of front face)
      const crackPts = [
        new THREE.Vector3(-0.085, 0.16, 0.09),
        new THREE.Vector3(-0.036, 0.20, 0.092),
        new THREE.Vector3(0.008, 0.18, 0.092),
        new THREE.Vector3(0.054, 0.225, 0.092),
        new THREE.Vector3(0.088, 0.21, 0.09),
      ];
      const crackCurve = new THREE.CatmullRomCurve3(crackPts);
      const crackGeo = new THREE.TubeGeometry(crackCurve, 18, 0.014, 6, false);
      crackMat = new THREE.MeshBasicMaterial({
        color: 0xff5500,
        transparent: true,
        opacity: 0.0,
        depthTest: false,
      });
      const crackMesh = new THREE.Mesh(crackGeo, crackMat);
      crackMesh.renderOrder = 10;
      crackMesh.frustumCulled = true;
      heroBladeGroup.add(crackMesh);

      // Slightly offset mirror crack on rear face so visible from any close angle
      const crackRear = crackMesh.clone();
      crackRear.position.z = -0.05;
      heroBladeGroup.add(crackRear);

      rotor.add(heroBladeGroup);
    }

    return { ng, cowlMat, lipMat, bpShellMat, bpEdgesMat, rotor, heroBladeGroup, crackMat, intakeFillLight };
  }

  const leftEngine = buildTurbofan(1, true); // Port side (+X)
  const rightEngine = buildTurbofan(-1, false); // Starboard (-X)
  aircraft.add(leftEngine.ng, rightEngine.ng);

  // --- Retractable Landing Gear ---
  const gearGroup = new THREE.Group();
  const strutMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.28 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.92, metalness: 0.05 });

  function buildGearLeg(x, z, wheelRadius = 0.24, isNose = false) {
    const leg = new THREE.Group();
    leg.position.set(x, -1.05, z);

    // Upper outer oleo barrel + lower chrome piston strut
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.062, 0.52, 12), strutMat);
    barrel.position.set(0, -0.26, 0);
    barrel.castShadow = true;
    leg.add(barrel);

    const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.46, 12), chromeMat);
    piston.position.set(0, -0.68, 0);
    piston.castShadow = true;
    leg.add(piston);

    // Oleo torque-link collar
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 0.16), strutMat);
    collar.position.set(0, -0.52, -0.08);
    collar.rotation.x = 0.45;
    leg.add(collar);

    // Open gear bay door
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.52, isNose ? 0.68 : 0.92), hullMat);
    door.position.set(x === 0 ? 0.28 : Math.sign(x) * 0.34, -0.18, 0);
    door.rotation.z = x === 0 ? -0.18 : Math.sign(x) * -0.24;
    door.castShadow = true;
    leg.add(door);

    for (const side of [-0.15, 0.15]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.14, 18), tireMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(side, -0.92, 0);
      wheel.castShadow = true;
      leg.add(wheel);

      const hub = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius * 0.45, wheelRadius * 0.45, 0.155, 12), chromeMat);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(side, -0.92, 0);
      leg.add(hub);
    }
    return leg;
  }

  const noseGear = buildGearLeg(0, 4.9, 0.18, true);
  const leftGear = buildGearLeg(1.75, -0.65, 0.28, false);
  const rightGear = buildGearLeg(-1.75, -0.65, 0.28, false);
  gearGroup.add(noseGear, leftGear, rightGear);
  aircraft.add(gearGroup);

  // --- Runway Environment (for Act 5C Landing & Act 6 Inspection) ---
  const runwayGroup = new THREE.Group();
  const runwayY = -2.25;

  const tarmacPBR = pbr.createRunwayTarmacPBR ? pbr.createRunwayTarmacPBR() : null;
  if (tarmacPBR && tarmacPBR.map) {
    tarmacPBR.map.wrapS = tarmacPBR.map.wrapT = THREE.RepeatWrapping;
    tarmacPBR.map.repeat.set(1, 14);
  }
  const runwayMat = applyPBR(
    new THREE.MeshStandardMaterial({
      color: 0x1b222c,
      roughness: 0.42,
      metalness: 0.25,
    }),
    tarmacPBR
  );
  const runwayGeo = new THREE.PlaneGeometry(24, 240);
  runwayGeo.rotateX(-Math.PI / 2);
  const runwayMesh = new THREE.Mesh(runwayGeo, runwayMat);
  runwayMesh.position.set(0, runwayY, 0);
  runwayMesh.receiveShadow = true;
  runwayMesh.frustumCulled = true;
  runwayGroup.add(runwayMesh);

  // Animated Wet-Sheen Planar Reflection Overlay
  const waterNormal = pbr.createAnimatedWaterNormal ? pbr.createAnimatedWaterNormal() : null;
  if (waterNormal) {
    waterNormal.wrapS = waterNormal.wrapT = THREE.RepeatWrapping;
    waterNormal.repeat.set(6, 40);
  }
  const sheenMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.88,
    roughness: 0.16,
    normalMap: waterNormal || null,
    normalScale: new THREE.Vector2(0.15, 0.15),
    transparent: true,
    opacity: 0.34,
  });
  const sheenMesh = new THREE.Mesh(runwayGeo, sheenMat);
  sheenMesh.position.set(0, runwayY + 0.02, 0);
  sheenMesh.frustumCulled = true;
  runwayGroup.add(sheenMesh);

  // Instanced Glowing Runway Edge & Centerline Approach Lights
  const lightGeo = new THREE.BoxGeometry(0.28, 0.12, 0.55);
  const edgeLightMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });
  const centerLightMat = new THREE.MeshBasicMaterial({ color: 0xfffbeb });
  const pairs = 28;
  const edgeLights = new THREE.InstancedMesh(lightGeo, edgeLightMat, pairs * 2);
  const centerLights = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.08, 1.4), centerLightMat, pairs);
  for (let i = 0; i < pairs; i++) {
    const z = -90 + i * 7.2;
    dummy.position.set(-9.5, runwayY + 0.08, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    edgeLights.setMatrixAt(i * 2, dummy.matrix);

    dummy.position.set(9.5, runwayY + 0.08, z);
    dummy.updateMatrix();
    edgeLights.setMatrixAt(i * 2 + 1, dummy.matrix);

    dummy.position.set(0, runwayY + 0.05, z);
    dummy.updateMatrix();
    centerLights.setMatrixAt(i, dummy.matrix);
  }
  edgeLights.instanceMatrix.needsUpdate = true;
  centerLights.instanceMatrix.needsUpdate = true;
  runwayGroup.add(edgeLights, centerLights);

  // Soft contact shadow planes under fuselage & landing gear
  const contactTex = ctx.createContactShadowTexture ? ctx.createContactShadowTexture() : null;
  const contactShadowMat = new THREE.MeshBasicMaterial({
    color: 0x000000,
    map: contactTex || null,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  const fuseShadow = new THREE.Mesh(new THREE.PlaneGeometry(15.5, 16.5), contactShadowMat);
  fuseShadow.rotation.x = -Math.PI / 2;
  fuseShadow.position.set(0, runwayY + 0.032, -0.4);
  runwayGroup.add(fuseShadow);

  const gearShadowGeo = new THREE.PlaneGeometry(1.4, 1.4);
  gearShadowGeo.rotateX(-Math.PI / 2);
  const gearShadowMat = contactShadowMat.clone();
  for (const [gx, gz] of [[0, 4.9], [1.75, -0.65], [-1.75, -0.65]]) {
    const gs = new THREE.Mesh(gearShadowGeo, gearShadowMat);
    gs.position.set(gx, runwayY + 0.038, gz);
    runwayGroup.add(gs);
  }
  group.add(runwayGroup);

  // --- Golden-Hour Sky Backdrop Dome (Act 5) ---
  const skyDomeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    transparent: true,
    uniforms: {
      uOpacity: { value: 1.0 },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      varying vec3 vWorldDir;
      void main() {
        float h = clamp(vWorldDir.y * 0.5 + 0.5, 0.0, 1.0);
        vec3 horizon = vec3(0.95, 0.62, 0.28);
        vec3 mid = vec3(0.55, 0.42, 0.48);
        vec3 zenith = vec3(0.10, 0.14, 0.24);
        vec3 col = mix(horizon, mid, smoothstep(0.32, 0.58, h));
        col = mix(col, zenith, smoothstep(0.58, 0.92, h));
        gl_FragColor = vec4(col, uOpacity);
      }
    `,
  });
  const skyDome = new THREE.Mesh(new THREE.SphereGeometry(450, 24, 16), skyDomeMat);
  skyDome.frustumCulled = false;
  group.add(skyDome);

  // --- Golden-Hour Soft Cloud Wisps (Beat 9) ---
  const cloudGroup = new THREE.Group();
  const cloudMat = ctx.createSSSCloudMaterial
    ? ctx.createSSSCloudMaterial()
    : new THREE.MeshStandardMaterial({
        color: 0xfce7c8,
        emissive: 0xd97706,
        emissiveIntensity: 0.18,
        transparent: true,
        opacity: 0.42,
        roughness: 1.0,
      });
  const cloudGeo = new THREE.SphereGeometry(6.5, 14, 10);
  cloudGeo.scale(1.9, 0.36, 1.3);
  for (let i = 0; i < 14; i++) {
    const c = new THREE.Mesh(cloudGeo, cloudMat);
    c.position.set(
      ((i % 5) - 2) * 14 + Math.sin(i * 2.1) * 5,
      -5.5 - (i % 3) * 2.2,
      -40 + i * 7.5
    );
    c.scale.setScalar(0.75 + (i % 4) * 0.25);
    c.frustumCulled = true;
    cloudGroup.add(c);
  }
  group.add(cloudGroup);

  // --- Animation State ---
  let rotorAngle = 0;
  let lastShockTime = -10;
  let touchdownPuffed = false;
  const tmpCamPos = new THREE.Vector3();
  const tmpCamTarget = new THREE.Vector3();
  const tmpWorldPos = new THREE.Vector3();

  function update(p, dt = 0.016, time = 0) {
    const active = p >= 0.465 && p < 0.765;
    group.visible = active;
    if (!active) return;

    // Reset touchdown puff flag if user scrolls back before landing
    if (p < 0.628) touchdownPuffed = false;

    // --- Runway / Clouds visibility (hide cloud backdrop for p > 0.62!) ---
    const tRunway = smoothstep(0.590, 0.638, p);
    runwayGroup.visible = tRunway > 0.01;
    cloudGroup.visible = p <= 0.62;
    const skyFade = 1.0 - smoothstep(0.585, 0.62, p);
    skyDome.visible = p <= 0.62 && skyFade > 0.01;
    skyDomeMat.uniforms.uOpacity.value = skyFade;

    // Scroll runway texture & animated wet-sheen normals
    if (runwayGroup.visible) {
      const groundSpeed = lerp(1.0, 0.06, smoothstep(0.652, 0.710, p));
      if (tarmacPBR && tarmacPBR.map) tarmacPBR.map.offset.y -= dt * 3.8 * groundSpeed;
      if (waterNormal) {
        waterNormal.offset.y -= dt * 4.6 * groundSpeed;
        waterNormal.offset.x += dt * 0.15;
      }
      // Drift edge & centerline lights past the plane
      const zShift = (time * 32 * groundSpeed) % 7.2;
      edgeLights.position.z = -zShift;
      centerLights.position.z = -zShift;
    }

    // Drift clouds gently backward during cruise
    if (cloudGroup.visible) {
      cloudGroup.position.z = -((time * 9.0) % 28.0);
    }

    // --- Aircraft Motion, Gear & Pitch Choreography ---
    const tLanding = smoothstep(0.594, 0.646, p);
    const tGear = smoothstep(0.590, 0.618, p);
    const gearScale = Math.max(0.001, tGear);
    gearGroup.visible = tGear > 0.01;
    gearGroup.scale.set(1, gearScale, 1);

    // Update contact shadow opacity on runway
    contactShadowMat.opacity = contactTex ? tLanding * 0.42 : tLanding * 0.18;
    gearShadowMat.opacity = contactTex ? tLanding * 0.58 : tLanding * 0.25;

    // Subtle airborne altitude -> smooth runway touchdown
    const cruiseY = 1.6 + Math.sin(time * 1.4) * 0.08;
    const altY = lerp(cruiseY, 0.0, tLanding);
    // Anticipation flare nose-up right before touchdown, then level on tarmac
    const flare = Math.sin(clamp01((p - 0.606) / 0.038) * Math.PI) * -0.095;
    const roll = Math.sin(time * 0.9) * 0.025 * (1 - tLanding);
    aircraft.position.set(0, altY, 0);
    aircraft.rotation.set(flare, 0, roll);

    // Brief tire-touch smoke puff right at touchdown (p ~ 0.638)
    if (!touchdownPuffed && p >= 0.638 && ctx.particles?.spawn) {
      touchdownPuffed = true;
      for (const sx of [-1.75, 1.75]) {
        for (let k = 0; k < 10; k++) {
          ctx.particles.spawn(
            new THREE.Vector3(sx + (Math.random() - 0.5) * 0.3, runwayY + 0.15, -0.65),
            new THREE.Vector3((Math.random() - 0.5) * 1.4, 0.4 + Math.random() * 0.6, -2.5 - Math.random() * 1.5),
            1.1 + Math.random() * 0.8,
            0.9 + Math.random() * 0.5,
            0xdbe4ee
          );
        }
      }
    }

    // --- Rotor Spin & Separate Blueprint (Beat 12) vs Blade Crack (Beat 13) ---
    const tBlueprint = smoothstep(0.652, 0.684, p);
    const tInspect = smoothstep(0.708, 0.738, p);

    // High RPM in flight, decelerates cleanly to slow-motion inspection in Beat 13
    const rotorSpeed = lerp(18.0, 0.32, tBlueprint);
    rotorAngle += dt * rotorSpeed;
    // Gently lock hero blade near top (angle 0) during deep crack inspection
    if (tInspect > 0.2) {
      const targetAngle = Math.round(rotorAngle / (Math.PI * 2)) * (Math.PI * 2);
      rotorAngle = lerp(rotorAngle, targetAngle, dt * 3.0 * tInspect);
    }
    leftEngine.rotor.rotation.z = rotorAngle;
    rightEngine.rotor.rotation.z = -rotorAngle * 0.96;

    // Cross-fade left nacelle into cyan CAD wireframe blueprint (Beat 12)
    hullMat.roughness = lerp(0.24, 0.58, tBlueprint);
    hullMat.clearcoat = lerp(0.85, 0.15, tBlueprint);
    leftEngine.cowlMat.opacity = lerp(1.0, 0.08, tBlueprint);
    leftEngine.cowlMat.depthWrite = tBlueprint < 0.25;
    leftEngine.lipMat.opacity = lerp(1.0, 0.22, tBlueprint);
    leftEngine.lipMat.depthWrite = tBlueprint < 0.25;
    if (leftEngine.bpShellMat) leftEngine.bpShellMat.opacity = tBlueprint * 0.22;
    if (leftEngine.bpEdgesMat) leftEngine.bpEdgesMat.opacity = tBlueprint * 0.98;
    if (leftEngine.intakeFillLight) leftEngine.intakeFillLight.intensity = lerp(0, 3.0, tInspect);

    // Hero Blade Fatigue Crack Illumination & Acoustic Vibration (Beat 13)
    const crackIntensity = smoothstep(0.708, 0.735, p);
    const pulse = 0.7 + 0.3 * Math.sin(time * 8.5);
    if (leftEngine.crackMat) {
      leftEngine.crackMat.opacity = crackIntensity;
      leftEngine.crackMat.color.setHex(pulse > 0.82 ? 0xff5500 : 0xff2222);
    }
    if (leftEngine.heroBladeGroup) {
      const vib = crackIntensity * Math.sin(time * 42.0) * 0.008;
      leftEngine.heroBladeGroup.rotation.z = vib;
    }

    // Periodic expanding acoustic shockwave rings synced to blade crack
    if (crackIntensity > 0.55 && ctx.shockwaves?.trigger && time - lastShockTime > 1.15) {
      lastShockTime = time;
      tmpWorldPos.set(2.55, altY - 0.88, 1.72);
      ctx.shockwaves.trigger(tmpWorldPos, new THREE.Vector3(0, 0, 1), 0xff4d2e, 1.25, 0.95);
    }

    // Navigation strobes blink
    const strobeOn = Math.sin(time * 9.0) > 0.7;
    tailBeaconMat.color.setHex(strobeOn ? 0xffffff : 0x334155);

    // --- Camera Choreography (18-Beat Sync: Beats 9..13 at 0.50, 0.56, 0.62, 0.68, 0.74) ---
    if (p < 0.535) {
      // Beat 9 (p = 0.50): Top-Down -> Front Airborne Hero Pan over golden-hour clouds
      const t = smoothstep(0.465, 0.535, p);
      tmpCamPos.set(lerp(1.5, 9.2, t), lerp(34.0, 4.4, t), lerp(-4.0, 26.8, t));
      tmpCamTarget.set(0, altY, 0.4);
      ctx.setGrade?.({ warmth: 0.75, bloom: 0.35, dofBlur: 0.0, exposure: 1.08 });
      ctx.accentLight?.color?.setHex(0xffb454);
      ctx.setHudOverlay?.('boeing-logo', 0);
      ctx.setHudOverlay?.('blade-callout', 0);
    } else if (p < 0.592) {
      // Beat 10 (p = 0.56): Boeing Logo Reveal! Hold smooth airborne hero pan & fire HUD logo
      const t = smoothstep(0.535, 0.592, p);
      tmpCamPos.set(lerp(9.2, 10.6, t), lerp(4.4, 3.6, t), lerp(26.8, 25.0, t));
      tmpCamTarget.set(0, altY + 0.15, 0.4);
      ctx.setGrade?.({ warmth: 0.72, bloom: 0.34, dofBlur: 0.0, exposure: 1.08 });
      ctx.accentLight?.color?.setHex(0x60a5fa);
      ctx.setHudOverlay?.('boeing-logo', t);
      ctx.setHudOverlay?.('blade-callout', 0);
    } else if (p < 0.652) {
      // Beat 11 (p = 0.62): Gear Extend, Flare & Slow Runway Landing
      const t = smoothstep(0.592, 0.652, p);
      tmpCamPos.set(lerp(10.6, 11.2, t), lerp(3.6, 0.9, t), lerp(25.0, 14.5, t));
      tmpCamTarget.set(0, lerp(altY, -0.35, t), 0.2);
      ctx.setGrade?.({ warmth: lerp(0.72, 0.35, t), bloom: 0.36, dofBlur: 0.02, exposure: 1.06 });
      ctx.setHudOverlay?.('boeing-logo', 0);
      ctx.setHudOverlay?.('blade-callout', 0);
    } else if (p < 0.710) {
      // Beat 12 (p = 0.68): SEPARATE Left Turbofan CAD Wireframe Blueprint
      const t = smoothstep(0.652, 0.695, p);
      tmpCamPos.set(lerp(11.2, 5.8, t), lerp(0.9, altY - 0.95, t), lerp(14.5, 4.4, t));
      tmpCamTarget.set(lerp(0.0, 2.55, t), lerp(-0.35, altY - 1.02, t), lerp(0.2, 0.65, t));
      ctx.setGrade?.({
        warmth: lerp(0.35, -0.5, t),
        bloom: 0.22,
        dofBlur: 0.01 * t,
        exposure: 1.08,
      });
      if (ctx.accentLight) {
        ctx.accentLight.color.setHex(0x38bdf8);
        ctx.accentLight.position.set(5.2, altY - 1.6, 3.6);
      }
      ctx.setHudOverlay?.('boeing-logo', 0);
      ctx.setHudOverlay?.('blade-callout', 0);
    } else {
      // Beat 13 (p = 0.74): SEPARATE Blade Root Micro-Fatigue Crack Zoom
      const lp = smoothstep(0.710, 0.742, p);
      tmpCamPos.set(
        lerp(5.8, 2.82, lp),
        lerp(altY - 0.95, altY - 1.12, lp),
        lerp(4.4, 4.35, lp)
      );
      tmpCamTarget.set(2.55, altY - 0.92, lerp(0.65, 1.45, lp));
      ctx.setGrade?.({
        warmth: -0.35,
        bloom: lerp(0.22, 0.16, lp),
        dofBlur: 0.015 * lp,
        exposure: 1.08,
      });
      if (ctx.accentLight) {
        ctx.accentLight.color.setHex(0xffe0c2);
        ctx.accentLight.position.set(3.8, altY - 0.2, 4.0);
      }
      ctx.setHudOverlay?.('boeing-logo', 0);
      ctx.setHudOverlay?.('blade-callout', lp);
    }

    ctx.setCamera?.(tmpCamPos, tmpCamTarget, p > 0.710 ? 40 : p > 0.652 ? 42 : 46);
  }

  return { group, update };
}
