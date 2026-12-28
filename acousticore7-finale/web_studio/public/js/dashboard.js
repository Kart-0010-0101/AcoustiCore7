(() => {
  'use strict';

  // 512 FFT bins -> 128 visual bars (4 bins/bar = 93.75 Hz/bar, 0..12 kHz)
  const BARS = 128;
  const maskW = new Uint8Array(BARS).fill(1);
  maskW[0] = 0; // DC bins ignored by default
  const spec = new Uint8Array(BARS);
  const peak = new Float32Array(BARS);
  const simHistory = [];

  let brush = 1;
  let dragging = false;
  let lastDragIdx = -1;
  let hoverIdx = -1;
  let maskDirty = false;
  let expectedCrc = 0xa5;
  let fpgaCrc = 0xa5;
  let activeView = '2d';
  let spec3d = null;
  let spec3dLoading = false;

  const params = new URLSearchParams(location.search);
  const forceSim = params.get('sim') === '1' || location.protocol === 'file:';

  const st = {
    connected: false,
    simMode: forceSim,
    fault: false,
    learn: false,
    baseValid: false,
    oneMic: false,
    fallback: false,
    sramFrozen: false,
    sramPost: false,
    sdBusy: false,
    sdErr: false,
    customMask: false,
    steer: 0,
    faultType: 0,
    rpm: 0,
    l1: 0,
    hz: 0,
    angle: 0,
    smoothAngle: 0,
    lag: 0,
    persist: 0,
    micFault: 0,
  };

  const FAULT_NAMES = [
    'Healthy match',
    'Imbalance (1x)',
    'Misalignment (2x)',
    'Rub / Looseness',
    'Bearing fault',
    'Broadband fault',
  ];
  const W_NAMES = ['Ignore 0x', 'Normal 1x', 'Watch 2x', 'Critical 4x'];
  const STEER_LBL = ['0°', '-40°', '+40°', '-20°'];

  const el = (id) => document.getElementById(id);
  const ledEls = Array.from(el('ledStrip').children);
  const micEls = Array.from(el('micDots').children);

  // CRC-8-ATM (poly 0x07) matching Artix-7 spim_esp32_adc_arbiter.sv
  function crc8(bytes) {
    let c = 0;
    for (let i = 0; i < bytes.length; i++) {
      c ^= bytes[i];
      for (let b = 0; b < 8; b++) {
        c = (c & 0x80) ? (((c << 1) ^ 0x07) & 0xff) : ((c << 1) & 0xff);
      }
    }
    return c;
  }

  function buildMaskPacket() {
    const pkt = new Uint8Array(132);
    pkt[0] = 0x55;
    pkt[1] = 0xaa;
    pkt[2] = 0x01;
    for (let i = 0; i < BARS; i++) {
      const w = maskW[i] & 3;
      pkt[3 + i] = w | (w << 2) | (w << 4) | (w << 6);
    }
    const c = crc8(pkt.subarray(2, 131));
    pkt[131] = c;
    return { pkt, crc: c };
  }

  function buildShortCmd(cmdId, arg0) {
    const pkt = new Uint8Array(5);
    pkt[0] = 0x55;
    pkt[1] = 0xaa;
    pkt[2] = cmdId;
    pkt[3] = arg0 & 0xff;
    pkt[4] = crc8(pkt.subarray(2, 4));
    return pkt;
  }

  // WebSocket binary client (proxied via server.js /ws -> ws://192.168.4.1/ws)
  let ws = null;
  let simFallbackTimer = null;
  let wsReconnectTimer = null;

  function sendBinary(pkt) {
    if (ws && ws.readyState === 1) ws.send(pkt);
  }

  function clearSimTimer() {
    if (simFallbackTimer) {
      clearTimeout(simFallbackTimer);
      simFallbackTimer = null;
    }
  }

  function connectWS() {
    if (st.simMode) return;
    if (wsReconnectTimer) {
      clearTimeout(wsReconnectTimer);
      wsReconnectTimer = null;
    }
    const proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
    const url = proto + (location.host || '192.168.4.1') + '/ws';

    clearSimTimer();
    simFallbackTimer = setTimeout(() => {
      if (!st.connected && !st.simMode) {
        st.simMode = true;
        stepSim();
        updateHeader();
      }
    }, 2000);

    try {
      ws = new WebSocket(url);
      ws.binaryType = 'arraybuffer';
      ws.onopen = () => {
        st.connected = true;
        clearSimTimer();
        updateHeader();
      };
      ws.onclose = () => {
        st.connected = false;
        updateHeader();
        if (!st.simMode) {
          wsReconnectTimer = setTimeout(connectWS, 1500);
        }
      };
      ws.onerror = () => {
        try { ws.close(); } catch (_) {}
      };
      ws.onmessage = (ev) => {
        if (!(ev.data instanceof ArrayBuffer)) return;
        const d = new Uint8Array(ev.data);
        if (d.length !== 144 || d[0] !== 0xaa || d[1] !== 0x55) return;
        if (crc8(d.subarray(2, 143)) !== d[143]) return;
        if (st.simMode) {
          st.simMode = false;
        }
        clearSimTimer();
        parseFrame(d);
      };
    } catch (_) {
      wsReconnectTimer = setTimeout(connectWS, 2000);
    }
  }

  function pushToHistoryAnd3D() {
    const snap = new Uint8Array(spec);
    simHistory.push(snap);
    if (simHistory.length > 64) simHistory.shift();
    if (spec3d && activeView === '3d') {
      spec3d.pushSpectrum(snap);
    }
  }

  function parseFrame(d) {
    const fl = d[2];
    st.fault = !!(fl & 1);
    st.learn = !!(fl & 2);
    st.oneMic = !!(fl & 4);
    st.fallback = !!(fl & 8);
    st.sramFrozen = !!(fl & 16);
    st.customMask = !!(fl & 32);
    st.steer = (fl >> 6) & 3;
    st.faultType = d[3] & 7;
    st.rpm = d[4] | (d[5] << 8);
    st.l1 = d[6] | (d[7] << 8);
    st.angle = d[8] > 127 ? d[8] - 256 : d[8];
    st.lag = d[9] > 127 ? d[9] - 256 : d[9];
    st.persist = d[10] & 15;
    fpgaCrc = d[11];
    for (let i = 0; i < BARS; i++) {
      spec[i] = d[12 + i];
      if (spec[i] > peak[i]) peak[i] = spec[i];
    }
    st.hz = d[140] | (d[141] << 8);
    const aux = d[142];
    st.sdErr = !!(aux & 1);
    st.sdBusy = !!(aux & 2);
    st.baseValid = !!(aux & 4);
    st.sramPost = !!(aux & 8);
    st.micFault = (aux >> 4) & 15;
    if (fpgaCrc === expectedCrc) maskDirty = false;
    pushToHistoryAnd3D();
    updateUI();
  }

  function updateHeader() {
    const dot = el('linkDot');
    const txt = el('linkText');
    if (st.simMode) {
      dot.className = 'dot warn';
      txt.textContent = 'Sim preview';
    } else if (st.connected) {
      dot.className = 'dot ok';
      txt.textContent = 'FPGA link live';
    } else {
      dot.className = 'dot err';
      txt.textContent = 'Reconnecting';
    }
    el('btnSim').textContent = st.simMode ? 'Exit sim' : 'Sim preview';
  }

  function updateUI() {
    updateHeader();

    const card = el('cardState');
    card.className = 'stat-card' + (st.fault ? ' fault' : (st.baseValid ? ' healthy' : ''));
    el('modeTag').textContent = st.fallback ? 'Sec 8.3 DDS' : (st.oneMic ? '1-Mic bypass' : '4-Mic DAS');

    if (st.learn) {
      el('valState').textContent = 'Learning';
      el('metaState').textContent = 'Averaging 64 frames into BRAM';
    } else if (!st.baseValid) {
      el('valState').textContent = 'Unlearned';
      el('metaState').textContent = 'Press Learn [A] on healthy motor';
    } else if (st.fault) {
      el('valState').textContent = FAULT_NAMES[st.faultType] || 'Bearing fault';
      el('metaState').textContent = 'Alarm latched · press Ack [D] to clear';
    } else {
      el('valState').textContent = 'Healthy match';
      el('metaState').textContent = 'Within learned baseline envelope';
    }

    el('valRpm').textContent = st.rpm + ' RPM';
    el('valHz').textContent = st.hz + ' Hz peak';
    const f1 = Math.round(st.rpm / 60);
    el('metaHarm').textContent = `1x ${f1} Hz · 2x ${f1 * 2} Hz · 3x ${f1 * 3} Hz`;
    el('valL1').textContent = st.l1.toLocaleString('en-US');
    el('valPersist').textContent = `Persist ${Math.min(st.persist, 8)}/8`;
    el('valAngle').textContent = (st.angle > 0 ? '+' : '') + st.angle + ' deg';
    el('valLag').textContent = 'Lag ' + (st.lag > 0 ? '+' : '') + st.lag;
    el('steerBadge').textContent = 'Beam ' + (STEER_LBL[st.steer] || '0°');

    const hex = '0x' + fpgaCrc.toString(16).toUpperCase().padStart(2, '0');
    const cDot = el('crcDot');
    const cTxt = el('crcText');
    if (maskDirty) {
      cDot.className = 'dot warn';
      cTxt.textContent = `Mask CRC pending (${hex})`;
    } else if (st.customMask) {
      cDot.className = 'dot ok';
      cTxt.textContent = `Mask CRC ${hex} · Custom`;
    } else {
      cDot.className = 'dot acc';
      cTxt.textContent = `Mask CRC ${hex} · Factory`;
    }

    document.querySelectorAll('[data-steer]').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.steer) === st.steer);
    });

    // Exact 8-LED hardware mirror matching tdoa_angle_led_lut.sv
    let maskLed = 0;
    const a = st.angle;
    if (a <= -45) maskLed = 1;
    else if (a <= -30) maskLed = 2;
    else if (a <= -15) maskLed = 4;
    else if (a < 0) maskLed = 8;
    else if (a === 0) maskLed = 24;
    else if (a <= 15) maskLed = 16;
    else if (a <= 30) maskLed = 32;
    else if (a <= 45) maskLed = 64;
    else maskLed = 128;
    ledEls.forEach((d, i) => d.classList.toggle('on', !!(maskLed & (1 << i))));

    el('sramStatus').textContent = st.sdBusy
      ? 'Dumping to microSD'
      : st.sramFrozen
      ? (st.sdErr ? 'Frozen · no SD card' : 'Frozen · SD saved')
      : st.sramPost
      ? 'Capturing 0.5 s post'
      : 'Recording 2.0 s ring';

    micEls.forEach((m, i) => m.classList.toggle('bad', !!(st.micFault & (1 << i))));

    const avg = (a0, b0) => {
      let sum = 0;
      for (let i = a0; i <= b0; i++) sum += spec[i];
      return Math.min(100, Math.round((sum / ((b0 - a0 + 1) * 255)) * 100));
    };
    const bVals = [avg(0, 2), avg(3, 16), avg(21, 64), avg(65, 127)];
    bVals.forEach((v, i) => {
      el(`b${i}Val`).textContent = v + '%';
      el(`b${i}Fill`).style.width = v + '%';
    });
  }

  // =========================================================================
  // Canvases (HiDPI crisp rendering)
  // =========================================================================
  const specCanvas = el('specCanvas');
  const sCtx = specCanvas.getContext('2d');
  const radarCanvas = el('radarCanvas');
  const rCtx = radarCanvas.getContext('2d');

  function resizeCanvases() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    [specCanvas, radarCanvas].forEach((cv) => {
      const parent = cv.parentElement;
      if (!parent) return;
      const r = parent.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        cv.width = Math.max(1, Math.floor(r.width * dpr));
        cv.height = Math.max(1, Math.floor(r.height * dpr));
      }
    });
    if (spec3d && activeView === '3d') {
      spec3d.resize();
    }
  }

  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(resizeCanvases) : null;
  if (ro) {
    ro.observe(specCanvas.parentElement);
    ro.observe(radarCanvas.parentElement);
  }
  window.addEventListener('resize', resizeCanvases);
  resizeCanvases();

  function clientXToBar(clientX) {
    const rect = specCanvas.getBoundingClientRect();
    const padL = 48;
    const padR = 28;
    const x = clientX - rect.left - padL;
    const w = Math.max(1, rect.width - padL - padR);
    return Math.max(0, Math.min(BARS - 1, Math.floor((x / w) * BARS)));
  }

  function paintRange(a, b) {
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    for (let i = lo; i <= hi; i++) maskW[i] = brush;
    maskDirty = true;
    updateUI();
  }

  specCanvas.addEventListener('pointerdown', (e) => {
    specCanvas.setPointerCapture(e.pointerId);
    dragging = true;
    const idx = clientXToBar(e.clientX);
    lastDragIdx = idx;
    hoverIdx = idx;
    paintRange(idx, idx);
  });

  specCanvas.addEventListener('pointermove', (e) => {
    const idx = clientXToBar(e.clientX);
    hoverIdx = idx;
    const hz = Math.round((idx + 0.5) * 93.75);
    el('hoverInfo').textContent = `${hz} Hz · Bins ${idx * 4}-${idx * 4 + 3} · ${W_NAMES[maskW[idx]]}`;
    if (dragging) {
      paintRange(lastDragIdx < 0 ? idx : lastDragIdx, idx);
      lastDragIdx = idx;
    }
  });

  const endDrag = () => {
    dragging = false;
    lastDragIdx = -1;
  };
  specCanvas.addEventListener('pointerup', endDrag);
  specCanvas.addEventListener('pointercancel', endDrag);
  specCanvas.addEventListener('pointerleave', () => {
    if (!dragging) {
      hoverIdx = -1;
      el('hoverInfo').textContent = 'Drag bars to paint 512 × 2-bit mask';
    }
  });

  // =========================================================================
  // Controls & Tab Switcher (2D Spectrum vs 3D Spectrogram)
  // =========================================================================
  async function setView(nextView) {
    activeView = nextView;
    const is3d = nextView === '3d';

    el('tab2d').classList.toggle('active', !is3d);
    el('tab2d').setAttribute('aria-selected', String(!is3d));
    el('tab3d').classList.toggle('active', is3d);
    el('tab3d').setAttribute('aria-selected', String(is3d));

    el('spec2dWrap').hidden = is3d;
    el('spec3dMount').hidden = !is3d;

    if (!is3d) {
      if (spec3d) spec3d.setVisible(false);
      resizeCanvases();
      return;
    }

    if (!spec3d && !spec3dLoading) {
      spec3dLoading = true;
      const statusEl = el('spec3dStatus');
      try {
        const mod = await import('/js/spectrogram_3d.js');
        if (typeof mod.createSpectrogram3D !== 'function') {
          throw new Error('Missing createSpectrogram3D export');
        }
        statusEl.hidden = true;
        spec3d = mod.createSpectrogram3D(el('spec3dMount'));
        // Pre-seed rolling waterfall so the 3D view renders rich data immediately
        for (let i = 0; i < simHistory.length; i++) {
          spec3d.pushSpectrum(simHistory[i]);
        }
      } catch (err) {
        statusEl.hidden = false;
        statusEl.textContent = '3D Spectrogram unavailable · ' + (err && err.message ? err.message : 'WebGL error');
      } finally {
        spec3dLoading = false;
      }
    }

    if (spec3d) {
      spec3d.setVisible(true);
      spec3d.resize();
    }
  }

  el('tab2d').addEventListener('click', () => setView('2d'));
  el('tab3d').addEventListener('click', () => setView('3d'));

  document.querySelectorAll('[data-w]').forEach((btn) => {
    btn.addEventListener('click', () => {
      brush = Number(btn.dataset.w);
      document.querySelectorAll('[data-w]').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  document.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = btn.dataset.preset;
      maskW.fill(1);
      maskW[0] = 0;
      if (p === 'notch50') {
        maskW[0] = 0;
        maskW[1] = 0;
      } else if (p === 'notch500') {
        for (let i = 4; i <= 7; i++) maskW[i] = 0;
      } else if (p === 'shaft') {
        for (let i = 1; i <= 16; i++) maskW[i] = 2;
        for (let i = 17; i < BARS; i++) maskW[i] = 0;
      } else if (p === 'bearing') {
        for (let i = 0; i < 21; i++) maskW[i] = 0;
        for (let i = 21; i <= 106; i++) maskW[i] = 3;
      }
      maskDirty = true;
      updateUI();
    });
  });

  function applyMask() {
    const { pkt, crc } = buildMaskPacket();
    expectedCrc = crc;
    if (st.simMode) {
      fpgaCrc = crc;
      st.customMask = true;
      maskDirty = false;
      updateUI();
    } else {
      sendBinary(pkt);
      updateUI();
    }
  }

  function resetMask() {
    maskW.fill(1);
    maskW[0] = 0;
    expectedCrc = 0xa5;
    if (st.simMode) {
      fpgaCrc = 0xa5;
      st.customMask = false;
      maskDirty = false;
      updateUI();
    } else {
      sendBinary(buildShortCmd(0x03, 0));
      maskDirty = false;
      updateUI();
    }
  }

  function sendAction(a) {
    if (st.simMode) {
      if (a === 1) {
        st.baseValid = true;
        st.fault = false;
        st.faultType = 0;
        st.persist = 0;
      } else if (a === 2) {
        st.fault = false;
        st.sramFrozen = false;
        st.persist = 0;
      } else if (a === 3) {
        st.baseValid = false;
        st.fault = false;
      } else if (a === 4) {
        st.sramFrozen = true;
      }
      updateUI();
    } else {
      sendBinary(buildShortCmd(0x04, a));
    }
  }

  el('btnApply').addEventListener('click', applyMask);
  el('btnResetMask').addEventListener('click', resetMask);

  document.querySelectorAll('[data-steer]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = Number(btn.dataset.steer);
      st.steer = s;
      if (!st.simMode) sendBinary(buildShortCmd(0x02, s));
      updateUI();
    });
  });

  document.querySelectorAll('[data-act]').forEach((btn) => {
    btn.addEventListener('click', () => sendAction(Number(btn.dataset.act)));
  });

  el('btnSim').addEventListener('click', () => {
    st.simMode = !st.simMode;
    clearSimTimer();
    if (!st.simMode) connectWS();
    else stepSim();
    updateHeader();
  });

  // Physical keycap shortcuts matching hardware bench console
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    const k = e.key.toLowerCase();
    if (k === 'a') sendAction(1);
    else if (k === 'd') sendAction(2);
    else if (k === '3') sendAction(3);
    else if (k === 'c') sendAction(4);
    else if (k === '1') sendAction(5);
    else if (k === '2') sendAction(6);
    else if (k === 'b') resetMask();
  });

  // =========================================================================
  // 2D Spectrum Renderer (single Space Grotesk font, hairline grid)
  // =========================================================================
  function drawSpectrum() {
    if (activeView !== '2d') return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = specCanvas.width;
    const H = specCanvas.height;
    if (W < 4 || H < 4) return;

    const padL = 48 * dpr;
    const padR = 28 * dpr;
    const padT = 36 * dpr;
    const padB = 28 * dpr;
    const pw = Math.max(1, W - padL - padR);
    const ph = Math.max(1, H - padT - padB);

    sCtx.clearRect(0, 0, W, H);

    // Subtle dB & kHz reference grid
    sCtx.strokeStyle = 'rgba(255,255,255,0.06)';
    sCtx.lineWidth = Math.max(1, dpr * 0.75);
    sCtx.font = `400 ${11 * dpr}px 'Space Grotesk'`;
    sCtx.fillStyle = '#5b6678';

    for (let g = 0; g <= 4; g++) {
      const y = Math.round(padT + (ph * g) / 4) + 0.5;
      sCtx.beginPath();
      sCtx.moveTo(padL, y);
      sCtx.lineTo(W - padR, y);
      sCtx.stroke();
      sCtx.textAlign = 'right';
      sCtx.fillText(`${-g * 12} dB`, padL - 8 * dpr, y + 4 * dpr);
    }

    sCtx.textAlign = 'center';
    [0, 2, 4, 6, 8, 10, 12].forEach((k) => {
      const x = Math.round(padL + (k / 12) * pw) + 0.5;
      sCtx.beginPath();
      sCtx.moveTo(x, padT);
      sCtx.lineTo(x, padT + ph);
      sCtx.stroke();
      sCtx.fillText(`${k} kHz`, x, H - 8 * dpr);
    });

    const bw = pw / BARS;

    // 1. Mask band tints behind bars
    for (let i = 0; i < BARS; i++) {
      const x = padL + i * bw;
      const w = maskW[i];
      if (w === 0) {
        sCtx.fillStyle = 'rgba(239,68,68,0.12)';
        sCtx.fillRect(x, padT, bw + 0.5, ph);
      } else if (w === 2) {
        sCtx.fillStyle = 'rgba(245,158,11,0.10)';
        sCtx.fillRect(x, padT, bw + 0.5, ph);
      } else if (w === 3) {
        sCtx.fillStyle = 'rgba(251,113,133,0.16)';
        sCtx.fillRect(x, padT, bw + 0.5, ph);
      }
    }

    // 2. Live spectrum bars
    for (let i = 0; i < BARS; i++) {
      const x = padL + i * bw;
      const bh = (spec[i] / 255) * ph;
      const w = maskW[i];
      if (w === 0) sCtx.fillStyle = 'rgba(91,102,120,0.34)';
      else if (w === 2) sCtx.fillStyle = '#f59e0b';
      else if (w === 3) sCtx.fillStyle = '#fb7185';
      else sCtx.fillStyle = '#38bdf8';

      sCtx.fillRect(x + 0.5 * dpr, padT + ph - bh, Math.max(1, bw - 1 * dpr), bh);
      peak[i] = Math.max(spec[i], peak[i] - 0.55);
    }

    // 3. Peak-hold hairline trace
    sCtx.beginPath();
    sCtx.strokeStyle = 'rgba(244,246,249,0.62)';
    sCtx.lineWidth = 1.2 * dpr;
    for (let i = 0; i < BARS; i++) {
      const x = padL + (i + 0.5) * bw;
      const y = padT + ph - (peak[i] / 255) * ph;
      if (i === 0) sCtx.moveTo(x, y);
      else sCtx.lineTo(x, y);
    }
    sCtx.stroke();

    // 4. Hover cursor hairline
    if (hoverIdx >= 0) {
      const hx = padL + (hoverIdx + 0.5) * bw;
      sCtx.strokeStyle = 'rgba(244,246,249,0.4)';
      sCtx.lineWidth = 1 * dpr;
      sCtx.beginPath();
      sCtx.moveTo(hx, padT);
      sCtx.lineTo(hx, padT + ph);
      sCtx.stroke();
    }
  }

  // =========================================================================
  // Polar TDOA Bearing Radar Renderer
  // =========================================================================
  function drawRadar() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = radarCanvas.width;
    const H = radarCanvas.height;
    if (W < 4 || H < 4) return;

    rCtx.clearRect(0, 0, W, H);

    const cx = W / 2;
    const cy = H - 22 * dpr;
    const R = Math.max(24 * dpr, Math.min(W * 0.43, H - 44 * dpr));
    const deg2rad = (deg) => ((deg - 90) * Math.PI) / 180;

    // Concentric sector arcs
    rCtx.strokeStyle = 'rgba(255,255,255,0.08)';
    rCtx.lineWidth = Math.max(1, dpr * 0.75);
    [0.33, 0.66, 1].forEach((f) => {
      rCtx.beginPath();
      rCtx.arc(cx, cy, R * f, deg2rad(-65), deg2rad(65));
      rCtx.stroke();
    });

    // Spokes & calibrated degree labels
    rCtx.font = `400 ${10 * dpr}px 'Space Grotesk'`;
    rCtx.fillStyle = '#5b6678';
    rCtx.textAlign = 'center';
    [-60, -40, -20, 0, 20, 40, 60].forEach((deg) => {
      const rad = deg2rad(deg);
      rCtx.beginPath();
      rCtx.moveTo(cx, cy);
      rCtx.lineTo(cx + Math.cos(rad) * R, cy + Math.sin(rad) * R);
      rCtx.stroke();
      const lx = cx + Math.cos(rad) * (R + 13 * dpr);
      const ly = cy + Math.sin(rad) * (R + 13 * dpr) + 3 * dpr;
      rCtx.fillText(`${deg > 0 ? '+' : ''}${deg}°`, lx, ly);
    });

    // Beamformer steer guide marker (dashed)
    const steerDeg = st.steer === 1 ? -40 : st.steer === 2 ? 40 : 0;
    const sRad = deg2rad(steerDeg);
    rCtx.save();
    rCtx.setLineDash([3 * dpr, 4 * dpr]);
    rCtx.strokeStyle = 'rgba(148,163,184,0.38)';
    rCtx.lineWidth = 1.2 * dpr;
    rCtx.beginPath();
    rCtx.moveTo(cx, cy);
    rCtx.lineTo(cx + Math.cos(sRad) * R, cy + Math.sin(sRad) * R);
    rCtx.stroke();
    rCtx.restore();

    // Smoothed bearing needle
    st.smoothAngle += (st.angle - st.smoothAngle) * 0.22;
    const rad = deg2rad(st.smoothAngle);
    const col = st.fault ? '#ef4444' : '#38bdf8';

    rCtx.fillStyle = st.fault ? 'rgba(239,68,68,0.14)' : 'rgba(56,189,248,0.12)';
    rCtx.beginPath();
    rCtx.moveTo(cx, cy);
    rCtx.arc(cx, cy, R, rad - 0.13, rad + 0.13);
    rCtx.closePath();
    rCtx.fill();

    rCtx.strokeStyle = col;
    rCtx.lineWidth = 2 * dpr;
    rCtx.beginPath();
    rCtx.moveTo(cx, cy);
    rCtx.lineTo(cx + Math.cos(rad) * (R * 0.94), cy + Math.sin(rad) * (R * 0.94));
    rCtx.stroke();

    rCtx.fillStyle = col;
    rCtx.beginPath();
    rCtx.arc(cx + Math.cos(rad) * (R * 0.94), cy + Math.sin(rad) * (R * 0.94), 4 * dpr, 0, Math.PI * 2);
    rCtx.fill();

    // 10 cm 4-Mic ULA physical reference bar
    const barW = 54 * dpr;
    rCtx.strokeStyle = '#94a3b8';
    rCtx.lineWidth = 2.5 * dpr;
    rCtx.beginPath();
    rCtx.moveTo(cx - barW / 2, cy);
    rCtx.lineTo(cx + barW / 2, cy);
    rCtx.stroke();

    for (let i = 0; i < 4; i++) {
      const mx = cx - barW / 2 + (i * barW) / 3;
      rCtx.fillStyle = (st.micFault & (1 << i)) ? '#ef4444' : '#f4f6f9';
      rCtx.beginPath();
      rCtx.arc(mx, cy, 2.8 * dpr, 0, Math.PI * 2);
      rCtx.fill();
    }
  }

  // =========================================================================
  // Deterministic Sim Telemetry (auto-on for ?sim=1 or offline after 2s)
  // =========================================================================
  let simT = 0;
  function stepSim() {
    simT += 0.08;
    st.baseValid = true;
    st.rpm = 3600 + Math.round(Math.sin(simT * 0.6) * 42);
    const has500 = maskW[5] !== 0;
    const hasBrg = maskW[29] !== 0;
    const faultOn = Math.sin(simT * 0.35 + 1.0) > -0.1; // Shows live bearing fault right away
    st.angle = faultOn ? -36 : Math.round(Math.sin(simT * 0.45) * 6);
    st.lag = Math.round((st.angle / 40) * 9);

    for (let i = 0; i < BARS; i++) {
      const ripple = 18 + Math.sin(simT * 2.1 + i * 0.37) * 7 + Math.random() * 10;
      let v = ripple;
      if (i === 1) v += 135; // 1x shaft
      if (i === 2) v += 78;  // 2x shaft
      if (i === 5) v += 160; // 500 Hz external tone
      if (i === 12) v += 52;
      if (faultOn && (i >= 28 && i <= 31)) {
        v += (i === 29 || i === 30) ? 188 : 96; // 2.8 kHz bearing race defect
      }
      if (faultOn && (i === 58 || i === 59)) v += 118; // harmonic ridge
      spec[i] = Math.min(255, Math.max(0, Math.round(v)));
      if (spec[i] > peak[i]) peak[i] = spec[i];
    }

    st.l1 = (has500 ? 1820 : 120) + (faultOn && hasBrg ? 4180 : 0);
    st.fault = faultOn && hasBrg;
    st.faultType = st.fault ? 4 : 0;
    st.persist = st.fault ? 8 : (has500 ? 2 : 0);
    st.hz = faultOn ? 2812 : 515;
    pushToHistoryAnd3D();
    updateUI();
  }

  // Pre-seed 32 frames on startup in sim mode so 2D peak trace + 3D waterfall look rich immediately
  if (st.simMode) {
    for (let i = 0; i < 32; i++) stepSim();
    st.smoothAngle = st.angle;
  }

  let simTick = 0;
  function frame() {
    if (st.simMode && ++simTick % 4 === 0) stepSim();
    drawSpectrum();
    drawRadar();
    requestAnimationFrame(frame);
  }

  updateHeader();
  if (!st.simMode) connectWS();
  requestAnimationFrame(frame);
})();
