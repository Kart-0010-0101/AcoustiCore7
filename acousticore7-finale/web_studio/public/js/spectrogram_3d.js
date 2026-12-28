import * as THREE from 'three';

const TIME_SLICES = 64;
const FREQ_BINS = 128;
const MAX_FREQ_KHZ = 12.0;
const MAX_TIME_S = 4.0;
const MIN_DBV = -90.0;
const MAX_DBV = 0.0;

const CAGE_W = 10.0; // X axis: Frequency 0..12 kHz
const CAGE_H = 4.2;  // Y axis: Amplitude -90..0 dBV
const CAGE_D = 7.6;  // Z axis: Time 0..-4 s

const CAMERA_PRESETS = {
  rightHigh: { theta: 0.72, phi: 0.92, radius: 16.5 },
  top: { theta: 0.01, phi: 0.22, radius: 17.2 },
  front: { theta: 0.0, phi: 1.32, radius: 16.2 }
};

function thermalColor(norm, out) {
  const t = Math.max(0, Math.min(1, norm));
  if (t < 0.25) {
    const k = t / 0.25;
    out[0] = 0.04 + 0.02 * k;
    out[1] = 0.14 + 0.56 * k;
    out[2] = 0.45 + 0.48 * k;
  } else if (t < 0.5) {
    const k = (t - 0.25) / 0.25;
    out[0] = 0.06 + 0.07 * k;
    out[1] = 0.70 + 0.18 * k;
    out[2] = 0.93 - 0.51 * k;
  } else if (t < 0.75) {
    const k = (t - 0.5) / 0.25;
    out[0] = 0.13 + 0.85 * k;
    out[1] = 0.88 - 0.03 * k;
    out[2] = 0.42 - 0.34 * k;
  } else {
    const k = (t - 0.75) / 0.25;
    out[0] = 0.98 - 0.04 * k;
    out[1] = 0.85 - 0.62 * k;
    out[2] = 0.08 + 0.08 * k;
  }
}

function makeTextSprite(text, color = '#94a3b8', scale = 0.55) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = 256;
  canvas.height = 64;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = '500 28px "Space Grotesk"';
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale * 2.4, scale * 0.6, 1);
  return sprite;
}

export function createSpectrogram3D(container) {
  if (!container) {
    throw new Error('createSpectrogram3D requires a container element');
  }

  // Ensure container positioning for floating HUD and tooltip
  const compPos = getComputedStyle(container).position;
  if (compPos === 'static') container.style.position = 'relative';

  // Scene & Renderer
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#07090d');

  const initW = Math.max(container.clientWidth || 640, 200);
  const initH = Math.max(container.clientHeight || 360, 160);

  const camera = new THREE.PerspectiveCamera(40, initW / initH, 0.1, 120);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(initW, initH);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  // Orbit state
  const target = new THREE.Vector3(0, 0.35, 0);
  const orbit = { ...CAMERA_PRESETS.rightHigh };
  const goalOrbit = { ...CAMERA_PRESETS.rightHigh };

  function applyCamera() {
    const sinPhi = Math.sin(orbit.phi);
    camera.position.set(
      target.x + orbit.radius * sinPhi * Math.sin(orbit.theta),
      target.y + orbit.radius * Math.cos(orbit.phi),
      target.z + orbit.radius * sinPhi * Math.cos(orbit.theta)
    );
    camera.lookAt(target);
  }
  applyCamera();

  // Lighting
  const hemi = new THREE.HemisphereLight('#c7d9ed', '#0a0f18', 1.15);
  scene.add(hemi);
  const dir = new THREE.DirectionalLight('#ffffff', 0.9);
  dir.position.set(8, 14, 10);
  scene.add(dir);

  // Dynamic Surface Geometry (64 time slices x 128 frequency bins)
  const history = new Float32Array(TIME_SLICES * FREQ_BINS);
  const geom = new THREE.PlaneGeometry(CAGE_W, CAGE_D, FREQ_BINS - 1, TIME_SLICES - 1);
  geom.rotateX(-Math.PI / 2);

  const posAttr = geom.attributes.position;
  const colArray = new Float32Array(posAttr.count * 3);
  const colorAttr = new THREE.BufferAttribute(colArray, 3);
  geom.setAttribute('color', colorAttr);

  const surfaceMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.42,
    metalness: 0.12,
    side: THREE.DoubleSide
  });

  const surfaceMesh = new THREE.Mesh(geom, surfaceMat);
  surfaceMesh.frustumCulled = true;
  surfaceMesh.position.y = -CAGE_H / 2;
  scene.add(surfaceMesh);

  // Subtle floor base plane
  const floorGeo = new THREE.PlaneGeometry(CAGE_W, CAGE_D);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshBasicMaterial({ color: '#0c1118', transparent: true, opacity: 0.9 });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.y = -CAGE_H / 2 - 0.02;
  floorMesh.frustumCulled = true;
  scene.add(floorMesh);

  // Wireframe Axis Cage + Tick Labels
  const cageGroup = new THREE.Group();
  const boxGeo = new THREE.BoxGeometry(CAGE_W, CAGE_H, CAGE_D);
  const edgesGeo = new THREE.EdgesGeometry(boxGeo);
  const edgesMat = new THREE.LineBasicMaterial({ color: '#334155', transparent: true, opacity: 0.72 });
  const cageLines = new THREE.LineSegments(edgesGeo, edgesMat);
  cageGroup.add(cageLines);

  // Inner grid lines (floor + back walls)
  const gridVerts = [];
  const xTicks = 6;
  const zTicks = 4;
  const yTicks = 3;
  const y0 = -CAGE_H / 2;
  const x0 = -CAGE_W / 2;
  const z0 = -CAGE_D / 2;

  for (let i = 1; i < xTicks; i++) {
    const x = x0 + (CAGE_W * i) / xTicks;
    gridVerts.push(x, y0, -CAGE_D / 2, x, y0, CAGE_D / 2);
    gridVerts.push(x, y0, z0, x, CAGE_H / 2, z0);
  }
  for (let j = 1; j < zTicks; j++) {
    const z = z0 + (CAGE_D * j) / zTicks;
    gridVerts.push(-CAGE_W / 2, y0, z, CAGE_W / 2, y0, z);
    gridVerts.push(x0, y0, z, x0, CAGE_H / 2, z);
  }
  for (let k = 1; k < yTicks; k++) {
    const y = y0 + (CAGE_H * k) / yTicks;
    gridVerts.push(x0, y, z0, CAGE_W / 2, y, z0);
    gridVerts.push(x0, y, z0, x0, y, CAGE_D / 2);
  }
  const innerGridGeo = new THREE.BufferGeometry();
  innerGridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridVerts, 3));
  const innerGridMat = new THREE.LineBasicMaterial({ color: '#1e293b', transparent: true, opacity: 0.55 });
  const innerGrid = new THREE.LineSegments(innerGridGeo, innerGridMat);
  cageGroup.add(innerGrid);

  // Frequency axis ticks (0..12 kHz along front bottom edge)
  [0, 3, 6, 9, 12].forEach((khz) => {
    const x = x0 + (khz / MAX_FREQ_KHZ) * CAGE_W;
    const sp = makeTextSprite(`${khz} kHz`, '#94a3b8', 0.42);
    sp.position.set(x, y0 - 0.36, CAGE_D / 2 + 0.38);
    cageGroup.add(sp);
  });
  const freqTitle = makeTextSprite('Frequency (kHz)', '#cbd5e1', 0.46);
  freqTitle.position.set(0, y0 - 0.78, CAGE_D / 2 + 0.65);
  cageGroup.add(freqTitle);

  // Time axis ticks (0..-4 s along right bottom edge)
  [0, 1, 2, 3, 4].forEach((sec) => {
    const z = CAGE_D / 2 - (sec / MAX_TIME_S) * CAGE_D;
    const sp = makeTextSprite(sec === 0 ? '0 s' : `-${sec} s`, '#94a3b8', 0.42);
    sp.position.set(CAGE_W / 2 + 0.55, y0 - 0.25, z);
    cageGroup.add(sp);
  });
  const timeTitle = makeTextSprite('Time (s)', '#cbd5e1', 0.46);
  timeTitle.position.set(CAGE_W / 2 + 1.15, y0 - 0.58, 0);
  cageGroup.add(timeTitle);

  // Amplitude axis ticks (0 to -90 dBV along front-left vertical edge)
  [
    { db: 0, label: '0 dBV' },
    { db: -30, label: '-30 dBV' },
    { db: -60, label: '-60 dBV' },
    { db: -90, label: '-90 dBV' }
  ].forEach(({ db, label }) => {
    const norm = (db - MIN_DBV) / (MAX_DBV - MIN_DBV);
    const y = y0 + norm * CAGE_H;
    const sp = makeTextSprite(label, '#94a3b8', 0.4);
    sp.position.set(x0 - 0.68, y, CAGE_D / 2 + 0.12);
    cageGroup.add(sp);
  });

  scene.add(cageGroup);

  // Hover highlight dot
  const markerGeo = new THREE.SphereGeometry(0.11, 12, 12);
  const markerMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
  const hoverMarker = new THREE.Mesh(markerGeo, markerMat);
  hoverMarker.visible = false;
  scene.add(hoverMarker);

  // Floating top-right compact control strip
  const hud = document.createElement('div');
  hud.style.cssText = [
    'position:absolute', 'top:10px', 'right:10px', 'z-index:10',
    'display:flex', 'align-items:center', 'gap:4px',
    'background:rgba(15,19,26,0.88)', 'border:1px solid rgba(255,255,255,0.1)',
    'border-radius:6px', 'padding:4px 6px',
    'font-family:"Space Grotesk"', 'font-size:11px', 'color:#cbd5e1',
    'backdrop-filter:blur(6px)'
  ].join(';');

  const btnStyle = [
    'background:transparent', 'border:1px solid rgba(255,255,255,0.08)',
    'color:#cbd5e1', 'border-radius:4px', 'padding:3px 7px',
    'font-family:"Space Grotesk"', 'font-size:11px', 'cursor:pointer',
    'transition:background 120ms, color 120ms'
  ].join(';');

  const hudLabel = document.createElement('span');
  hudLabel.textContent = 'Camera:';
  hudLabel.style.cssText = 'color:#64748b;padding:0 3px 0 2px;';
  hud.appendChild(hudLabel);

  const presetButtons = [];
  [
    { key: 'rightHigh', label: 'Right high' },
    { key: 'top', label: 'Top' },
    { key: 'front', label: 'Front' }
  ].forEach(({ key, label }, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = label;
    btn.style.cssText = btnStyle;
    if (idx === 0) {
      btn.style.background = 'rgba(56,189,248,0.18)';
      btn.style.color = '#38bdf8';
      btn.style.borderColor = 'rgba(56,189,248,0.45)';
    }
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      Object.assign(goalOrbit, CAMERA_PRESETS[key]);
      presetButtons.forEach((b) => {
        b.style.background = 'transparent';
        b.style.color = '#cbd5e1';
        b.style.borderColor = 'rgba(255,255,255,0.08)';
      });
      btn.style.background = 'rgba(56,189,248,0.18)';
      btn.style.color = '#38bdf8';
      btn.style.borderColor = 'rgba(56,189,248,0.45)';
    });
    presetButtons.push(btn);
    hud.appendChild(btn);
  });

  let showGrid = true;
  const gridBtn = document.createElement('button');
  gridBtn.type = 'button';
  gridBtn.textContent = 'Grid';
  gridBtn.style.cssText = btnStyle + ';margin-left:3px;color:#38bdf8;border-color:rgba(56,189,248,0.4);background:rgba(56,189,248,0.12);';
  gridBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    showGrid = !showGrid;
    cageGroup.visible = showGrid;
    gridBtn.style.color = showGrid ? '#38bdf8' : '#64748b';
    gridBtn.style.background = showGrid ? 'rgba(56,189,248,0.12)' : 'transparent';
    gridBtn.style.borderColor = showGrid ? 'rgba(56,189,248,0.4)' : 'rgba(255,255,255,0.08)';
  });
  hud.appendChild(gridBtn);
  container.appendChild(hud);

  // Hover tooltip
  const tooltip = document.createElement('div');
  tooltip.style.cssText = [
    'position:absolute', 'pointer-events:none', 'display:none', 'z-index:11',
    'background:rgba(10,14,20,0.92)', 'border:1px solid rgba(56,189,248,0.45)',
    'color:#f4f6f9', 'border-radius:4px', 'padding:4px 8px',
    'font-family:"Space Grotesk"', 'font-variant-numeric:tabular-nums',
    'font-size:11px', 'white-space:nowrap'
  ].join(';');
  container.appendChild(tooltip);

  // Sync vertex heights & colors from rolling history buffer
  const tmpRgb = [0, 0, 0];
  let dirtySurface = true;

  function updateSurface() {
    const pos = posAttr.array;
    for (let t = 0; t < TIME_SLICES; t++) {
      for (let f = 0; f < FREQ_BINS; f++) {
        const vIdx = t * FREQ_BINS + f;
        const val = history[vIdx]; // 0..1
        pos[vIdx * 3 + 1] = val * (CAGE_H - 0.12);
        thermalColor(val, tmpRgb);
        colArray[vIdx * 3] = tmpRgb[0];
        colArray[vIdx * 3 + 1] = tmpRgb[1];
        colArray[vIdx * 3 + 2] = tmpRgb[2];
      }
    }
    posAttr.needsUpdate = true;
    colorAttr.needsUpdate = true;
    geom.computeVertexNormals();
    dirtySurface = false;
  }

  // Initial subtle baseline seed so the 3D view looks crisp before first live packet
  updateSurface();

  // Pointer Orbit & Wheel Zoom & Raycast Hover
  let isDragging = false;
  let lastX = 0;
  let lastY = 0;
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  function onPointerDown(e) {
    isDragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    tooltip.style.display = 'none';
    hoverMarker.visible = false;
  }

  function onPointerMove(e) {
    if (isDragging) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      goalOrbit.theta -= dx * 0.008;
      goalOrbit.phi = Math.max(0.18, Math.min(1.48, goalOrbit.phi - dy * 0.007));
      return;
    }
    if (!visible) return;
    const rect = renderer.domElement.getBoundingClientRect();
    ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObject(surfaceMesh, false);
    if (hits.length > 0) {
      const p = hits[0].point;
      const freqNorm = Math.max(0, Math.min(1, (p.x + CAGE_W / 2) / CAGE_W));
      const timeNorm = Math.max(0, Math.min(1, (CAGE_D / 2 - p.z) / CAGE_D));
      const ampNorm = Math.max(0, Math.min(1, (p.y - surfaceMesh.position.y) / (CAGE_H - 0.12)));
      const khz = freqNorm * MAX_FREQ_KHZ;
      const sec = -timeNorm * MAX_TIME_S;
      const dbv = MIN_DBV + ampNorm * (MAX_DBV - MIN_DBV);

      tooltip.textContent = `(${khz.toFixed(3)} kHz, ${sec.toFixed(2)} s): ${dbv.toFixed(1)} dBV`;
      tooltip.style.display = 'block';
      tooltip.style.left = `${Math.min(rect.width - 170, Math.max(8, e.clientX - rect.left + 12))}px`;
      tooltip.style.top = `${Math.max(8, e.clientY - rect.top - 28)}px`;
      hoverMarker.position.copy(p);
      hoverMarker.visible = true;
    } else {
      tooltip.style.display = 'none';
      hoverMarker.visible = false;
    }
  }

  function onPointerUp() {
    isDragging = false;
  }

  function onPointerLeave() {
    isDragging = false;
    tooltip.style.display = 'none';
    hoverMarker.visible = false;
  }

  function onWheel(e) {
    e.preventDefault();
    goalOrbit.radius = Math.max(8.5, Math.min(28.0, goalOrbit.radius + e.deltaY * 0.01));
  }

  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('pointerleave', onPointerLeave);
  renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

  // Render loop (strictly paused when visible === false -> 0% GPU on 2D tab)
  let visible = false;
  let rafId = 0;
  let disposed = false;

  function renderFrame() {
    if (disposed || !visible) {
      rafId = 0;
      return;
    }
    orbit.theta += (goalOrbit.theta - orbit.theta) * 0.12;
    orbit.phi += (goalOrbit.phi - orbit.phi) * 0.12;
    orbit.radius += (goalOrbit.radius - orbit.radius) * 0.12;
    applyCamera();

    if (dirtySurface) {
      updateSurface();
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
    if (visible) renderer.render(scene, camera);
  }

  function pushSpectrum(uint8Array128) {
    if (!uint8Array128 || uint8Array128.length === 0) return;
    // Shift older rows backward (row 0 = newest at front z=+CAGE_D/2)
    history.copyWithin(FREQ_BINS, 0, (TIME_SLICES - 1) * FREQ_BINS);
    const len = Math.min(FREQ_BINS, uint8Array128.length);
    for (let i = 0; i < len; i++) {
      history[i] = uint8Array128[i] / 255;
    }
    dirtySurface = true;
  }

  function setVisible(bool) {
    const next = Boolean(bool);
    if (next === visible) return;
    visible = next;
    hud.style.display = visible ? 'flex' : 'none';
    if (!visible) {
      tooltip.style.display = 'none';
      hoverMarker.visible = false;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      return;
    }
    resize();
    if (!rafId && !disposed) {
      rafId = requestAnimationFrame(renderFrame);
    }
  }

  function dispose() {
    disposed = true;
    visible = false;
    if (rafId) cancelAnimationFrame(rafId);
    renderer.domElement.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
    renderer.domElement.removeEventListener('wheel', onWheel);

    geom.dispose();
    surfaceMat.dispose();
    floorGeo.dispose();
    floorMat.dispose();
    boxGeo.dispose();
    edgesGeo.dispose();
    edgesMat.dispose();
    innerGridGeo.dispose();
    innerGridMat.dispose();
    markerGeo.dispose();
    markerMat.dispose();
    cageGroup.traverse((obj) => {
      if (obj.isSprite) {
        if (obj.material.map) obj.material.map.dispose();
        obj.material.dispose();
      }
    });
    renderer.dispose();
    hud.remove();
    tooltip.remove();
    renderer.domElement.remove();
  }

  // Start hidden by default so 2D tab pays 0% GPU until setVisible(true)
  hud.style.display = 'none';

  return {
    pushSpectrum,
    resize,
    setVisible,
    dispose
  };
}
