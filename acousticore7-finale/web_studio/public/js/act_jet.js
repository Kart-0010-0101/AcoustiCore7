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

    // Pylon connecting nacelle to wing
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.72, 1.8), wingMat);
    pylon.position.set(0, 0.65, -0.35);
    pylon.rotation.x = 0.08;
    pylon.castShadow = true;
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
      bpShell.frustumCulled = true;
      blueprintGroup.add(bpShell);

      const edgesGeo = new THREE.EdgesGeometry(cowlGeo, 18);
      bpEdgesMat = new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
      });
      const bpLines = new THREE.LineSegments(edgesGeo, bpEdgesMat);
      bpLines.frustumCulled = true;
      blueprintGroup.add(bpLines);

      ng.add(blueprintGroup);
    }

    // Fan Rotor Assembly (24 InstancedMesh twisted beveled titanium blades + spinner)
    const rotor = new THREE.Group();
    rotor.position.set(0, 0, 1.12);
    ng.add(rotor);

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

      // Jagged glowing amber/red micro-fatigue crack near blade root
      const crackPts = [
        new THREE.Vector3(-0.075, 0.14, 0.025),
        new THREE.Vector3(-0.032, 0.17, 0.026),
        new THREE.Vector3(0.005, 0.155, 0.026),
        new THREE.Vector3(0.048, 0.195, 0.026),
        new THREE.Vector3(0.078, 0.185, 0.025),
      ];
      const crackCurve = new THREE.CatmullRomCurve3(crackPts);
      const crackGeo = new THREE.TubeGeometry(crackCurve, 18, 0.011, 6, false);
      crackMat = new THREE.MeshBasicMaterial({
        color: 0xff3b1f,
        transparent: true,
        opacity: 0.0,
      });
      const crackMesh = new THREE.Mesh(crackGeo, crackMat);
      crackMesh.frustumCulled = true;
      heroBladeGroup.add(crackMesh);

      // Slightly offset mirror crack on rear face so visible from any close angle
      const crackRear = crackMesh.clone();
      crackRear.position.z = -0.05;
      heroBladeGroup.add(crackRear);

      rotor.add(heroBladeGroup);
    }

    return { ng, cowlMat, lipMat, bpShellMat, bpEdgesMat, rotor, heroBladeGroup, crackMat };
  }

  const leftEngine = buildTurbofan(1, true); // Port side (+X)
  const rightEngine = buildTurbofan(-1, false); // Starboard (-X)
  aircraft.add(leftEngine.ng, rightEngine.ng);

  // --- Retractable Landing Gear ---
  const gearGroup = new THREE.Group();
  const strutMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.28 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.92, metalness: 0.05 });

  function buildGearLeg(x, z, wheelRadius = 0.24) {
    const leg = new THREE.Group();
    leg.position.set(x, -1.05, z);
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.92, 12), strutMat);
    strut.position.set(0, -0.46, 0);
    leg.add(strut);

    for (const side of [-0.14, 0.14]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(wheelRadius, wheelRadius, 0.14, 18), tireMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(side, -0.92, 0);
      wheel.castShadow = true;
      leg.add(wheel);
    }
    return leg;
  }

  const noseGear = buildGearLeg(0, 4.9, 0.18);
  const leftGear = buildGearLeg(1.75, -0.65, 0.28);
  const rightGear = buildGearLeg(-1.75, -0.65, 0.28);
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

  // --- Golden-Hour Cloud Wisps (Acts 5A-5B) ---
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
    const active = p >= 0.495 && p <= 0.795;
    group.visible = active;
    if (!active) return;

    // Reset touchdown puff flag if user scrolls back before landing
    if (p < 0.64) touchdownPuffed = false;

    // --- Runway / Clouds visibility ---
    const tRunway = smoothstep(0.59, 0.64, p);
    runwayGroup.visible = tRunway > 0.01;
    cloudGroup.visible = p < 0.66;
    const skyFade = 1.0 - smoothstep(0.60, 0.68, p);
    skyDome.visible = skyFade > 0.01;
    skyDomeMat.uniforms.uOpacity.value = skyFade;

    // Scroll runway texture & animated wet-sheen normals
    if (runwayGroup.visible) {
      const groundSpeed = lerp(1.0, 0.06, smoothstep(0.66, 0.72, p));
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
    const tLanding = smoothstep(0.61, 0.665, p);
    const tGear = smoothstep(0.605, 0.635, p);
    const gearScale = Math.max(0.001, tGear);
    gearGroup.visible = tGear > 0.01;
    gearGroup.scale.set(1, gearScale, 1);

    // Subtle airborne altitude -> smooth runway touchdown
    const cruiseY = 1.6 + Math.sin(time * 1.4) * 0.08;
    const altY = lerp(cruiseY, 0.0, tLanding);
    // Anticipation flare nose-up right before touchdown, then level on tarmac
    const flare = Math.sin(clamp01((p - 0.625) / 0.04) * Math.PI) * -0.095;
    const roll = Math.sin(time * 0.9) * 0.025 * (1 - tLanding);
    aircraft.position.set(0, altY, 0);
    aircraft.rotation.set(flare, 0, roll);

    // Brief tire-touch smoke puff right at touchdown (p ~ 0.655)
    if (!touchdownPuffed && p >= 0.652 && ctx.particles?.spawn) {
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

    // --- Rotor Spin & Blueprint Transition (Act 6) ---
    const tBlueprint = smoothstep(0.675, 0.725, p);
    const tInspect = smoothstep(0.71, 0.75, p);

    // High RPM in flight, decelerates cleanly to slow-motion inspection in Act 6
    const rotorSpeed = lerp(18.0, 0.35, tBlueprint);
    rotorAngle += dt * rotorSpeed;
    // Gently lock hero blade near top (angle 0) during deep crack inspection
    if (tInspect > 0.2) {
      const targetAngle = Math.round(rotorAngle / (Math.PI * 2)) * (Math.PI * 2);
      rotorAngle = lerp(rotorAngle, targetAngle, dt * 3.0 * tInspect);
    }
    leftEngine.rotor.rotation.z = rotorAngle;
    rightEngine.rotor.rotation.z = -rotorAngle * 0.96;

    // Cross-fade left nacelle into cyan CAD wireframe blueprint
    leftEngine.cowlMat.opacity = lerp(1.0, 0.14, tBlueprint);
    leftEngine.lipMat.opacity = lerp(1.0, 0.25, tBlueprint);
    if (leftEngine.bpShellMat) leftEngine.bpShellMat.opacity = tBlueprint * 0.16;
    if (leftEngine.bpEdgesMat) leftEngine.bpEdgesMat.opacity = tBlueprint * 0.92;

    // Hero Blade Fatigue Crack Illumination & Acoustic Vibration
    const crackIntensity = smoothstep(0.695, 0.735, p);
    const pulse = 0.7 + 0.3 * Math.sin(time * 8.5);
    if (leftEngine.crackMat) {
      leftEngine.crackMat.opacity = crackIntensity;
      leftEngine.crackMat.color.setHex(pulse > 0.82 ? 0xffaa00 : 0xff2a1a);
    }
    if (leftEngine.heroBladeGroup) {
      const vib = crackIntensity * Math.sin(time * 42.0) * 0.008;
      leftEngine.heroBladeGroup.rotation.z = vib;
    }

    // Periodic expanding acoustic shockwave rings synced to blade crack
    if (crackIntensity > 0.6 && ctx.shockwaves?.trigger && time - lastShockTime > 1.15) {
      lastShockTime = time;
      tmpWorldPos.set(2.55, altY - 0.88, 1.72);
      ctx.shockwaves.trigger(tmpWorldPos, new THREE.Vector3(0, 0, 1), 0xff4d2e, 1.25, 0.95);
    }

    // Navigation strobes blink
    const strobeOn = Math.sin(time * 9.0) > 0.7;
    tailBeaconMat.color.setHex(strobeOn ? 0xffffff : 0x334155);

    // --- Camera Choreography (Acts 5A, 5B, 5C, 6) ---
    if (p < 0.56) {
      // Act 5A: Top-down bird's-eye aerial transition (pulled back to frame full wingspan)
      const t = smoothstep(0.50, 0.56, p);
      tmpCamPos.set(lerp(1.5, 0.0, t), lerp(34.0, 26.0, t), lerp(-4.0, 6.0, t));
      tmpCamTarget.set(0, altY, 0.2);
      ctx.setGrade?.({ warmth: 0.75, bloom: 0.35, dofBlur: 0.0, exposure: 1.08 });
      ctx.accentLight?.color?.setHex(0xffb454);
    } else if (p < 0.61) {
      // Act 5B: Smooth orbital pan down to front-facing airborne hero shot (full silhouette)
      const t = smoothstep(0.56, 0.61, p);
      tmpCamPos.set(lerp(0.0, 9.5, t), lerp(26.0, 3.8, t), lerp(6.0, 26.5, t));
      tmpCamTarget.set(0, altY, 0.5);
      ctx.setGrade?.({ warmth: 0.75, bloom: 0.35, dofBlur: 0.0, exposure: 1.08 });
    } else if (p < 0.67) {
      // Act 5C: Slow runway landing side-front 3/4 shot
      const t = smoothstep(0.61, 0.67, p);
      tmpCamPos.set(lerp(9.5, 11.2, t), lerp(3.8, 0.9, t), lerp(26.5, 14.5, t));
      tmpCamTarget.set(0, lerp(altY, -0.35, t), 0.2);
      ctx.setGrade?.({ warmth: lerp(0.75, 0.35, t), bloom: 0.36, dofBlur: 0.02, exposure: 1.06 });
    } else {
      // Act 6: Tight blueprint zoom onto Left Engine (+X) -> Hero Blade Root Crack
      // Lower & slightly forward of wing leading edge so wing stays clear of upper frame
      const t = smoothstep(0.67, 0.76, p);
      tmpCamPos.set(
        lerp(11.2, 2.55, t),
        lerp(0.9, altY - 1.18, t),
        lerp(14.5, 3.85, t)
      );
      tmpCamTarget.set(
        lerp(0.0, 2.55, t),
        lerp(-0.35, altY - 0.95, t),
        lerp(0.2, 1.65, t)
      );
      ctx.setGrade?.({
        warmth: lerp(0.35, -0.55, tBlueprint),
        bloom: lerp(0.36, 0.38, tBlueprint),
        dofBlur: 0.02 * t,
        exposure: 1.04,
      });
      if (ctx.accentLight) {
        ctx.accentLight.color.setHex(crackIntensity > 0.4 ? 0xff4d2e : 0x38bdf8);
        ctx.accentLight.position.set(2.55, altY - 0.85, 3.2);
      }
    }

    ctx.setCamera?.(tmpCamPos, tmpCamTarget, p > 0.67 ? 42 : 46);
  }

  return { group, update };
}
