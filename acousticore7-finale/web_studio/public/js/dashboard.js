(() => {
  'use strict';

  // 512 FFT bins -> 128 visual bars (4 bins/bar = 93.75 Hz/bar, 0..12 kHz)
  const BARS = 128;
  const draftMaskW = new Uint8Array(BARS).fill(1);
  draftMaskW[0] = 0; // DC bins ignored by default
  const appliedMaskW = new Uint8Array(BARS).fill(1);
  appliedMaskW[0] = 0;
  let activePreset = 'default';
  let applyFlashTimer = null;
  let maskCommitFlashUntil = 0;
  const spec = new Uint8Array(BARS);
  const peak = new Float32Array(BARS);
  const simHistory = [];

  let brush = 0;
  let dragging = false;
  let lastDragIdx = -1;
  let dragStartIdx = -1;
  let lastPaintAnchor = -1;
  let hoverIdx = -1;
  let maskDirty = false;
  let expectedCrc = 0xa5;
  let fpgaCrc = 0xa5;
  let activeView = '2d'; // Default active tab: 2D Mask EQ
  let prevFault = false;
  let paintAnnounced = false;
  let mascotPopTimer = null;
  let spec3d = null;
  let spec3dLoading = false;

  const params = new URLSearchParams(location.search);
  const forceSim = params.get('sim') === '1' || location.protocol === 'file:';

  // Source mode: 'fpga' | 'mic' | 'sim'
  let sourceMode = forceSim ? 'sim' : 'fpga';

  // Web Audio Mic state
  let micStream = null;
  let micCtx = null;
  let micAnalyser = null;
  let micData = null;
  let micError = '';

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
  const W_NAMES = ['IGNORE 0X', 'NORMAL 1X', 'WATCH 2X', 'CRITICAL 4X'];
  const STEER_LBL = ['0°', '-40°', '+40°', '-20°'];

  const el = (id) => document.getElementById(id);
  const ledEls = Array.from(el('ledStrip').children);
  const micEls = Array.from(el('micDots').children);
  const persistBlocks = Array.from(el('persistMeter').children);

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
      const w = draftMaskW[i] & 3;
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

  function syncMaskTo3D(preview = false) {
    if (spec3d && typeof spec3d.setMask === 'function') {
      spec3d.setMask(preview ? draftMaskW : appliedMaskW, { staged: preview });
    }
  }

  function setApplyBtnState(mode, label) {
    const btn = el('btnApply');
    if (!btn) return;
    if (applyFlashTimer) {
      clearTimeout(applyFlashTimer);
      applyFlashTimer = null;
    }
    btn.classList.remove('btn-dirty', 'btn-applied');
    if (mode === 'dirty') {
      btn.classList.add('btn-dirty');
      btn.textContent = label || 'Apply Mask *';
    } else if (mode === 'applied') {
      btn.classList.add('btn-applied');
      btn.textContent = label || 'Applied';
      applyFlashTimer = setTimeout(() => {
        btn.classList.remove('btn-applied');
        btn.textContent = maskDirty ? 'Apply Mask *' : 'Apply Mask';
        if (maskDirty) btn.classList.add('btn-dirty');
        applyFlashTimer = null;
      }, 1400);
    } else {
      btn.textContent = label || 'Apply Mask';
    }
  }

  function syncPresetHighlight() {
    document.querySelectorAll('[data-preset]').forEach((b) => {
      b.classList.toggle('active', b.dataset.preset === activePreset);
    });
  }

  function maskVisualScale(w) {
    if (w === 0) return 0.15;
    if (w === 2) return 1.15;
    if (w === 3) return 1.3;
    return 1.0;
  }

  function getContiguousBands(arr) {
    const bands = [];
    let i = 1; // skip DC bin 0 so left edge stays uncluttered
    while (i < BARS) {
      const w = arr[i];
      if (w === 1) {
        i++;
        continue;
      }
      const start = i;
      while (i + 1 < BARS && arr[i + 1] === w) i++;
      bands.push({ start, end: i, w });
      i++;
    }
    return bands;
  }

  function getDiffBands(draftArr, appliedArr) {
    const bands = [];
    let i = 1;
    while (i < BARS) {
      if (draftArr[i] === appliedArr[i]) {
        i++;
        continue;
      }
      const w = draftArr[i];
      const start = i;
      while (i + 1 < BARS && draftArr[i + 1] === w && draftArr[i + 1] !== appliedArr[i + 1]) i++;
      bands.push({ start, end: i, w });
      i++;
    }
    return bands;
  }

  function sayMascot(text, tone = 'cyan') {
    const bubble = el('mascotBubble');
    if (!bubble) return;
    bubble.textContent = text;
    bubble.classList.remove('tone-cyan', 'tone-amber', 'tone-ok', 'tone-err', 'pop');
    bubble.classList.add('tone-' + tone);
    if (mascotPopTimer) clearTimeout(mascotPopTimer);
    void bubble.offsetWidth;
    bubble.classList.add('pop');
    mascotPopTimer = setTimeout(() => {
      bubble.classList.remove('pop');
      mascotPopTimer = null;
    }, 180);
  }

  // =========================================================================
  // WebSocket binary client (proxied via server.js /ws -> ws://192.168.4.1/ws)
  // =========================================================================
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

  function clearReconnectTimer() {
    if (wsReconnectTimer) {
      clearTimeout(wsReconnectTimer);
      wsReconnectTimer = null;
    }
  }

  function closeWS() {
    clearSimTimer();
    clearReconnectTimer();
    if (ws) {
      try {
        ws.onopen = null;
        ws.onclose = null;
        ws.onerror = null;
        ws.onmessage = null;
        ws.close();
      } catch (_) {}
      ws = null;
    }
    st.connected = false;
  }

  function connectWS() {
    if (sourceMode !== 'fpga') return;
    clearReconnectTimer();
    const proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
    const url = proto + (location.host || '192.168.4.1') + '/ws';

    clearSimTimer();
    simFallbackTimer = setTimeout(() => {
      if (!st.connected && sourceMode === 'fpga') {
        setSource('sim', true);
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
        if (sourceMode === 'fpga') {
          wsReconnectTimer = setTimeout(connectWS, 1500);
        }
      };
      ws.onerror = () => {
        try { ws.close(); } catch (_) {}
      };
      ws.onmessage = (ev) => {
        if (sourceMode !== 'fpga') return;
        if (!(ev.data instanceof ArrayBuffer)) return;
        const d = new Uint8Array(ev.data);
        if (d.length !== 144 || d[0] !== 0xaa || d[1] !== 0x55) return;
        if (crc8(d.subarray(2, 143)) !== d[143]) return;
        st.simMode = false;
        clearSimTimer();
        parseFrame(d);
      };
    } catch (_) {
      wsReconnectTimer = setTimeout(connectWS, 2000);
    }
  }

  // =========================================================================
  // Live Microphone Input (Web Audio AnalyserNode fftSize=256 -> 128 bins)
  // =========================================================================
  function stopMic() {
    if (micStream) {
      try { micStream.getTracks().forEach((t) => t.stop()); } catch (_) {}
      micStream = null;
    }
    if (micCtx) {
      try { micCtx.close(); } catch (_) {}
      micCtx = null;
    }
    micAnalyser = null;
    micData = null;
  }

  async function startMic() {
    micError = '';
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      micError = 'MIC.NA';
  updateHeader();
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (sourceMode !== 'mic') {
        stream.getTracks().forEach((t) => t.stop());
        return false;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      const ctx = new AC();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256; // exact 128 frequency bins
      analyser.smoothingTimeConstant = 0.72;
      src.connect(analyser);

      micStream = stream;
      micCtx = ctx;
      micAnalyser = analyser;
      micData = new Uint8Array(analyser.frequencyBinCount);
      if (ctx.state === 'suspended') {
        try { await ctx.resume(); } catch (_) {}
      }
      st.baseValid = true;
      st.fault = false;
      st.learn = false;
      st.persist = 0;
      updateUI();
      return true;
    } catch (_) {
      micError = 'MIC.ERR';
  updateHeader();
      return false;
    }
  }

  function stepMic() {
    if (!micAnalyser || !micData) return;
    micAnalyser.getByteFrequencyData(micData);
    let maxV = 0;
    let maxI = 1;
    let sumEnergy = 0;
    for (let i = 0; i < BARS; i++) {
      const v = micData[i] || 0;
      spec[i] = v;
      if (v > peak[i]) peak[i] = v;
      const w = appliedMaskW[i] === 0 ? 0 : (appliedMaskW[i] === 3 ? 4 : appliedMaskW[i]);
      sumEnergy += v * w;
      if (i > 0 && w > 0 && v > maxV) {
        maxV = v;
        maxI = i;
      }
    }
    const sr = (micCtx && micCtx.sampleRate) ? micCtx.sampleRate : 48000;
    const hz = Math.round((maxI / BARS) * (sr * 0.5));
    st.hz = maxV > 12 ? hz : 0;
    st.rpm = maxV > 12 ? Math.min(24000, Math.round(hz * 6)) : 0;
    st.l1 = Math.round(sumEnergy * 0.45);
    const over = st.l1 > 3400;
    if (over) st.persist = Math.min(8, st.persist + 1);
    else st.persist = Math.max(0, st.persist - 1);
    st.fault = st.persist >= 8;
    st.faultType = st.fault ? (maxI > 20 ? 4 : 1) : 0;
    st.angle = Math.round(Math.sin(performance.now() * 0.0012) * (maxV > 18 ? 14 : 3));
    st.lag = Math.round((st.angle / 40) * 9);
    pushToHistoryAnd3D();
    updateUI();
  }

  function setSource(nextSrc, fromAutoFallback) {
    if (nextSrc === sourceMode && !fromAutoFallback) return;
    const prev = sourceMode;
    sourceMode = nextSrc;

    if (prev === 'mic' && nextSrc !== 'mic') stopMic();
    if (prev === 'fpga' && nextSrc !== 'fpga') closeWS();

    st.simMode = nextSrc === 'sim';
    micError = '';

    if (nextSrc === 'sim') {
      if (simHistory.length < 24) {
        for (let i = 0; i < 32; i++) stepSim();
        st.smoothAngle = st.angle;
      } else {
        stepSim();
      }
      if (!fromAutoFallback) sayMascot('DEMO SIGNAL LIVE!', 'amber');
    } else if (nextSrc === 'mic') {
      startMic();
      sayMascot('MIC CAPTURE LIVE!', 'cyan');
    } else {
      connectWS();
      sayMascot('SYNCING ARTIX-7...', 'ok');
    }
    updateHeader();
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
    document.querySelectorAll('[data-src]').forEach((b) => {
      const isActive = b.dataset.src === sourceMode;
      b.classList.toggle('active', isActive);
      b.setAttribute('aria-pressed', String(isActive));
    });

    const dot = el('linkDot');
    const txt = el('linkText');
    if (sourceMode === 'sim') {
      dot.className = 'px-dot warn';
      txt.textContent = 'DEMO.SIM';
    } else if (sourceMode === 'mic') {
      if (micError) {
        dot.className = 'px-dot err';
        txt.textContent = micError;
      } else if (micAnalyser) {
        dot.className = 'px-dot acc';
        txt.textContent = 'MIC.LIVE';
      } else {
        dot.className = 'px-dot warn';
        txt.textContent = 'MIC.INIT';
      }
    } else if (st.connected) {
      dot.className = 'px-dot ok';
      txt.textContent = 'FPGA.LIVE';
    } else {
      dot.className = 'px-dot err';
      txt.textContent = 'LNK.SYNC';
    }

    const sysTag = el('sysTag');
    if (st.fault) {
      sysTag.className = 'hud-tag err';
      sysTag.textContent = 'SYS.ALM';
    } else if (st.learn) {
      sysTag.className = 'hud-tag warn';
      sysTag.textContent = 'SYS.LRN';
    } else if (st.baseValid) {
      sysTag.className = 'hud-tag ok';
      sysTag.textContent = 'SYS.OK';
    } else {
      sysTag.className = 'hud-tag';
      sysTag.textContent = 'SYS.IDLE';
    }
  }

  function updateUI() {
  updateHeader();

    const card = el('cardState');
    const cls = st.learn ? ' learning' : (st.fault ? ' fault' : (st.baseValid ? ' healthy' : ''));
    card.className = 'stat-card' + cls;
    el('modeTag').textContent = sourceMode === 'mic'
      ? 'MIC.FFT'
      : (st.fallback ? 'DDS.8.3' : (st.oneMic ? '1M.BYP' : '4M.DAS'));

    if (st.learn) {
      el('valState').textContent = 'Learning';
      el('metaState').textContent = 'Averaging 64 frames into BRAM';
    } else if (!st.baseValid) {
      el('valState').textContent = 'Unlearned';
      el('metaState').textContent = 'Press Learn [A] on healthy motor';
    } else if (st.fault) {
      el('valState').textContent = FAULT_NAMES[st.faultType] || 'Bearing fault';
      el('metaState').textContent = 'Alarm latched · press Ack [D]';
    } else {
      el('valState').textContent = 'Healthy match';
      el('metaState').textContent = 'Within learned baseline envelope';
    }

    el('valRpm').textContent = st.rpm + ' RPM';
    el('valHz').textContent = st.hz + ' HZ';
    const f1 = Math.round(st.rpm / 60);
    el('metaHarm').textContent = `1x ${f1} Hz · 2x ${f1 * 2} Hz · 3x ${f1 * 3} Hz`;
    el('valL1').textContent = st.l1.toLocaleString('en-US');

    const pCount = Math.min(8, Math.max(0, st.persist));
    el('valPersist').textContent = pCount >= 8 ? 'LOCK.F8 · 8/8' : `GATE · ${pCount}/8`;
    persistBlocks.forEach((blk, idx) => {
      const lit = idx < pCount;
      blk.className = 'p-blk' + (lit ? (pCount >= 8 ? ' on-err' : (idx >= 4 ? ' on-warn' : ' on-cyan')) : '');
    });

    el('cardDist').className = 'stat-card stat-amber' + (pCount >= 8 ? ' fault' : '');
    el('valAngle').textContent = (st.angle > 0 ? '+' : '') + st.angle + ' deg';
    el('valLag').textContent = 'LAG ' + (st.lag > 0 ? '+' : '') + st.lag;
    el('steerBadge').textContent = 'BEAM ' + (STEER_LBL[st.steer] || '0°');

    const hex = fpgaCrc.toString(16).toUpperCase().padStart(2, '0');
    const cDot = el('crcDot');
    const cTxt = el('crcText');
    if (maskDirty) {
      cDot.className = 'px-dot warn';
      cTxt.textContent = `CRC.${hex}*`;
    } else if (st.customMask) {
      cDot.className = 'px-dot ok';
      cTxt.textContent = `CRC.${hex}`;
    } else {
      cDot.className = 'px-dot acc';
      cTxt.textContent = `CRC.${hex}`;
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
    ledEls.forEach((d, i) => {
      const on = !!(maskLed & (1 << i));
      d.className = 'hw-led' + (on ? (st.fault ? ' on fault-led' : ' on') : '');
    });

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

    // Live fault rising-edge alert bubble
    if (!prevFault && st.fault) {
      sayMascot('FAULT DETECTED!', 'err');
    }
    prevFault = st.fault;

    // Frameless waving dwarf-engineer sprite mode (no box/label)
    let mascotMode = 'healthy';
    if (st.fault) mascotMode = 'fault';
    else if (st.learn) mascotMode = 'learning';
    if (pixelMascot && typeof pixelMascot.setMode === 'function') {
      pixelMascot.setMode(mascotMode);
    }
  }

  // =========================================================================
  // Canvases (HiDPI crisp rendering)
  // =========================================================================
  const specCanvas = el('specCanvas');
  const sCtx = specCanvas.getContext('2d');
  const radarCanvas = el('radarCanvas');
  const rCtx = radarCanvas.getContext('2d');

  // Shared 32x32 frameless transparent dwarf-engineer pixel mascot (fallback for standalone ESP32)
  const mascotCanvas = el('mascotCanvas');
  const mCtx = mascotCanvas.getContext('2d');
  mCtx.imageSmoothingEnabled = false;
  let pixelMascot = null;
  let mascotFallbackActive = false;

  (async () => {
    try {
      const mod = await import('/js/pixel_mascot.js');
      if (typeof mod.createPixelMascot !== 'function') throw new Error('Missing export');
      const initMode = st.fault ? 'fault' : (st.learn ? 'learning' : 'healthy');
      pixelMascot = mod.createPixelMascot(mascotCanvas, { scale: 2, mode: initMode });
      mascotFallbackActive = false;
    } catch (_) {
      mascotFallbackActive = true;
      mascotCanvas.width = 32;
      mascotCanvas.height = 32;
    }
  })();

  function drawMascotFallback(nowMs) {
    if (!mascotFallbackActive) return;
    const f = Math.floor(nowMs / 240) % 4;
    const rim = st.fault ? '#ef4444' : (st.learn ? '#f59e0b' : '#38bdf8');
    const dy = f === 1 || f === 2 ? -1 : 0;
    const px = (x, y, w, h, c) => { mCtx.fillStyle = c; mCtx.fillRect(x, y + dy, w, h); };
    mCtx.clearRect(0, 0, 32, 32);
    px(9, 4, 14, 5, '#374151'); // hard hat
    px(8, 8, 16, 2, '#1f2937'); // brim
    px(14, 5, 4, 3, '#f59e0b'); // lamp
    px(9, 10, 14, 5, '#e8b48e'); // face
    px(10, 11, 5, 3, rim); px(17, 11, 5, 3, rim); // goggles
    px(9, 15, 14, 6, '#6e3315'); // beard
    px(8, 21, 16, 6, '#334155'); // tunic
    px(14, 24, 4, 2, '#f59e0b'); // belt buckle
    px(25, f % 2 === 0 ? 15 : 17, 4, 4, '#e8b48e'); // wave hand
    mCtx.fillStyle = '#111827';
    mCtx.fillRect(10, 27, 5, 4);
    mCtx.fillRect(17, 27, 5, 4);
  }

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
    const lo = Math.max(1, Math.min(a, b));
    const hi = Math.min(BARS - 1, Math.max(a, b));
    if (lo > hi) return;
    for (let i = lo; i <= hi; i++) draftMaskW[i] = brush;
    lastPaintAnchor = b;
    activePreset = '';
    maskDirty = true;
    syncPresetHighlight();
    setApplyBtnState('dirty', 'Apply Mask *');
    if (activeView === '3d') syncMaskTo3D(true);
    if (!paintAnnounced) {
      paintAnnounced = true;
      sayMascot('MASK EDITED! APPLY?', 'amber');
    }
    updateUI();
  }

  specCanvas.addEventListener('pointerdown', (e) => {
    specCanvas.setPointerCapture(e.pointerId);
    dragging = true;
    const idx = clientXToBar(e.clientX);
    const startIdx = (e.shiftKey && lastPaintAnchor >= 1) ? lastPaintAnchor : idx;
    dragStartIdx = startIdx;
    lastDragIdx = idx;
    hoverIdx = idx;
    paintRange(startIdx, idx);
    const lo = Math.min(startIdx, idx);
    const hi = Math.max(startIdx, idx);
    const hzLo = Math.round(lo * 93.75).toLocaleString('en-US');
    const hzHi = Math.round((hi + 1) * 93.75).toLocaleString('en-US');
    el('hoverInfo').textContent = `MASKING ${hzLo}-${hzHi} HZ · ${W_NAMES[brush]} -> HIT APPLY`;
  });

  specCanvas.addEventListener('pointermove', (e) => {
    const idx = clientXToBar(e.clientX);
    hoverIdx = idx;
    if (dragging) {
      paintRange(lastDragIdx < 0 ? idx : lastDragIdx, idx);
      lastDragIdx = idx;
      const lo = Math.max(1, Math.min(dragStartIdx >= 0 ? dragStartIdx : idx, idx));
      const hi = Math.max(lo, Math.max(dragStartIdx >= 0 ? dragStartIdx : idx, idx));
      const hzLo = Math.round(lo * 93.75).toLocaleString('en-US');
      const hzHi = Math.round((hi + 1) * 93.75).toLocaleString('en-US');
      el('hoverInfo').textContent = `MASKING ${hzLo}-${hzHi} HZ · ${W_NAMES[brush]} -> HIT APPLY`;
    } else {
      const hz = Math.round((idx + 0.5) * 93.75);
      el('hoverInfo').textContent = `${hz} HZ · BINS ${idx * 4}-${idx * 4 + 3} · ${W_NAMES[draftMaskW[idx]]}`;
    }
  });

  const endDrag = () => {
    dragging = false;
    paintAnnounced = false;
    lastDragIdx = -1;
    dragStartIdx = -1;
  };
  specCanvas.addEventListener('pointerup', endDrag);
  specCanvas.addEventListener('pointercancel', endDrag);
  specCanvas.addEventListener('pointerleave', () => {
    if (!dragging) {
      hoverIdx = -1;
      el('hoverInfo').textContent = 'DRAG TO MASK (0X) · SHIFT+DRAG IN 3D';
    }
  });

  // =========================================================================
  // View Switcher (Default: 3D Waves | 2D Mask EQ)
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
        spec3d = mod.createSpectrogram3D(el('spec3dMount'), {
          onPaintMask: (a, b) => paintRange(a, b),
          onPaintEnd: () => { paintAnnounced = false; },
        });
        syncMaskTo3D(maskDirty);
        // Pre-seed rolling waterfall so the 3D mountain looks rich on first frame
        for (let i = 0; i < simHistory.length; i++) {
          spec3d.pushSpectrum(simHistory[i]);
        }
      } catch (err) {
        // Standalone ESP32 build gracefully falls back to 2D Mask EQ
        statusEl.hidden = false;
        statusEl.textContent = '3D Waves offline · using 2D Mask EQ';
        spec3dLoading = false;
        if (activeView === '3d') {
          activeView = '2d';
          el('tab2d').classList.add('active');
          el('tab2d').setAttribute('aria-selected', 'true');
          el('tab3d').classList.remove('active');
          el('tab3d').setAttribute('aria-selected', 'false');
          el('spec2dWrap').hidden = false;
          el('spec3dMount').hidden = true;
          resizeCanvases();
        }
        return;
      } finally {
        spec3dLoading = false;
      }
    }

    if (spec3d && activeView === '3d') {
      syncMaskTo3D(maskDirty);
      spec3d.setVisible(true);
      spec3d.resize();
    }
  }

  el('tab2d').addEventListener('click', () => {
    setView('2d');
    sayMascot('2D MASK EDITOR!', 'cyan');
  });
  el('tab3d').addEventListener('click', () => {
    setView('3d');
    sayMascot('3D WAVE WATERFALL!', 'cyan');
  });

  document.querySelectorAll('[data-src]').forEach((btn) => {
    btn.addEventListener('click', () => setSource(btn.dataset.src, false));
  });

  document.querySelectorAll('[data-w]').forEach((btn) => {
    btn.addEventListener('click', () => {
      brush = Number(btn.dataset.w);
      document.querySelectorAll('[data-w]').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  document.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = btn.dataset.preset;
      draftMaskW.fill(1);
      draftMaskW[0] = 0;
      if (p === 'notch50') {
        draftMaskW[0] = 0;
        draftMaskW[1] = 0;
      } else if (p === 'notch500') {
        for (let i = 4; i <= 7; i++) draftMaskW[i] = 0;
      } else if (p === 'shaft') {
        for (let i = 1; i <= 16; i++) draftMaskW[i] = 2;
        for (let i = 17; i < BARS; i++) draftMaskW[i] = 0;
      } else if (p === 'bearing') {
        for (let i = 0; i < 21; i++) draftMaskW[i] = 0;
        for (let i = 21; i <= 106; i++) draftMaskW[i] = 3;
      }
      activePreset = p;
      maskDirty = true;
      syncPresetHighlight();
      setApplyBtnState('dirty', 'Apply Mask *');
      sayMascot('STAGED! HIT APPLY', 'amber');
      updateUI();
    });
  });

  function applyMask() {
    const { pkt, crc } = buildMaskPacket();
    const hex = crc.toString(16).toUpperCase().padStart(2, '0');
    appliedMaskW.set(draftMaskW);
    expectedCrc = crc;
    st.customMask = true;
    maskDirty = false;
    maskCommitFlashUntil = performance.now() + 420;
    syncMaskTo3D();

    if (sourceMode !== 'fpga') {
      fpgaCrc = crc;
      if (sourceMode === 'sim') stepSim();
      else if (sourceMode === 'mic' && micAnalyser) stepMic();
      else updateUI();
      setApplyBtnState('applied', `Applied · ${hex}`);
      sayMascot('MASK COMMITTED!', 'ok');
    } else if (ws && ws.readyState === 1) {
      sendBinary(pkt);
      updateUI();
      setApplyBtnState('applied', `Applied · ${hex}`);
      sayMascot('MASK COMMITTED!', 'ok');
    } else {
      fpgaCrc = crc;
      updateUI();
      setApplyBtnState('applied', 'OFFLINE · LOCAL');
      sayMascot('LOCAL PREVIEW SET!', 'amber');
    }
  }

  function resetMask() {
    draftMaskW.fill(1);
    draftMaskW[0] = 0;
    appliedMaskW.fill(1);
    appliedMaskW[0] = 0;
    activePreset = 'default';
    expectedCrc = 0xa5;
    maskDirty = false;
    syncPresetHighlight();
    setApplyBtnState('idle', 'Apply Mask');
    syncMaskTo3D();
    sayMascot('MASK RESET TO 1X!', 'cyan');
    if (sourceMode !== 'fpga') {
      fpgaCrc = 0xa5;
      st.customMask = false;
      if (sourceMode === 'sim') stepSim();
      else if (sourceMode === 'mic' && micAnalyser) stepMic();
      else updateUI();
    } else {
      sendBinary(buildShortCmd(0x03, 0));
      updateUI();
    }
  }

  function sendAction(a) {
    if (a === 1) sayMascot('LEARNING 64 FRAMES...', 'amber');
    else if (a === 2) sayMascot('ALARM CLEARED!', 'ok');
    else if (a === 3) sayMascot('BASELINE WIPED!', 'amber');
    else if (a === 4) sayMascot('DUMPING 2S TO SD!', 'cyan');
    else if (a === 5) sayMascot('SENSITIVITY +25%!', 'amber');
    else if (a === 6) sayMascot('THRESHOLD +25%!', 'cyan');

    if (sourceMode !== 'fpga') {
      if (a === 1) {
        st.learn = true;
        st.fault = false;
        st.faultType = 0;
        st.persist = 0;
        updateUI();
        setTimeout(() => {
          if (st.learn) {
            st.learn = false;
            st.baseValid = true;
            sayMascot('BASELINE LOCKED!', 'ok');
            updateUI();
          }
        }, 1200);
      } else if (a === 2) {
        st.fault = false;
        st.learn = false;
        st.sramFrozen = false;
        st.persist = 0;
      } else if (a === 3) {
        st.baseValid = false;
        st.learn = false;
        st.fault = false;
        st.persist = 0;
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

  const btnDspSplit = el('btnDspSplit');
  if (btnDspSplit) {
    btnDspSplit.addEventListener('click', async () => {
      sayMascot('SPLITTING NOISE!', 'cyan');
      try {
        const mod = await import('/js/dsp_split_modal.js');
        if (typeof mod.openDspSplitModal === 'function') {
          mod.openDspSplitModal(() => ({
            notched500: appliedMaskW[5] === 0,
            fault: st.fault,
            rpm: st.rpm,
            hz: st.hz,
            l1: st.l1,
            persist: st.persist,
          }));
        }
      } catch (_) {
        // Standalone ESP32 SoftAP build omits optional modal module
        const info = el('hoverInfo');
        if (info) info.textContent = 'DSP SPLIT MODAL AVAILABLE IN WEB STUDIO';
      }
    });
  }

  document.querySelectorAll('[data-steer]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = Number(btn.dataset.steer);
      st.steer = s;
      sayMascot('BEAM STEERED ' + (STEER_LBL[s] || '0°'), 'cyan');
      if (sourceMode === 'fpga') sendBinary(buildShortCmd(0x02, s));
      updateUI();
    });
  });

  document.querySelectorAll('[data-act]').forEach((btn) => {
    btn.addEventListener('click', () => sendAction(Number(btn.dataset.act)));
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
  // 2D Spectrum Renderer (Space Grotesk only, hairline Swiss grid)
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
    sCtx.strokeStyle = 'rgba(255,255,255,0.07)';
    sCtx.lineWidth = Math.max(1, dpr * 0.75);
    sCtx.font = `500 ${11 * dpr}px 'Space Grotesk'`;
    sCtx.fillStyle = '#64748b';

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

    // 1. Committed visual mask layers (hatched 0X red notch, 2X amber boost, 4X rose crit)
    const committedBands = getContiguousBands(appliedMaskW);
    committedBands.forEach((b) => {
      const x = padL + b.start * bw;
      const wPx = Math.max(bw, (b.end - b.start + 1) * bw);
      const isZero = b.w === 0;
      const isBoost = b.w === 2;
      const fillCol = isZero ? 'rgba(239,68,68,0.24)' : (isBoost ? 'rgba(255,159,28,0.18)' : 'rgba(251,113,133,0.22)');
      const edgeCol = isZero ? 'rgba(239,68,68,0.82)' : (isBoost ? 'rgba(255,159,28,0.78)' : 'rgba(251,113,133,0.84)');
      const capCol = isZero ? '#ef4444' : (isBoost ? '#ff9f1c' : '#fb7185');
      const shortLbl = isZero ? '0X' : (isBoost ? '2X' : '4X');
      const fullLbl = isZero ? '0X MASK' : (isBoost ? '2X BOOST' : '4X CRIT');

      sCtx.fillStyle = fillCol;
      sCtx.fillRect(x, padT, wPx, ph);

      // Diagonal 45-degree hazard hatch inside 0X ignored mask zone
      if (isZero) {
        sCtx.save();
        sCtx.beginPath();
        sCtx.rect(x, padT, wPx, ph);
        sCtx.clip();
        sCtx.strokeStyle = 'rgba(239,68,68,0.34)';
        sCtx.lineWidth = Math.max(1, 1.4 * dpr);
        const step = 10 * dpr;
        sCtx.beginPath();
        for (let hx = x - ph; hx < x + wPx + ph; hx += step) {
          sCtx.moveTo(hx, padT + ph);
          sCtx.lineTo(hx + ph, padT);
        }
        sCtx.stroke();
        sCtx.restore();
      }

      // Solid top cap bar & vertical side borders
      sCtx.fillStyle = capCol;
      sCtx.fillRect(x, padT, wPx, 3 * dpr);
      sCtx.strokeStyle = edgeCol;
      sCtx.lineWidth = Math.max(1, 1.5 * dpr);
      sCtx.beginPath();
      sCtx.moveTo(x + 0.5, padT);
      sCtx.lineTo(x + 0.5, padT + ph);
      sCtx.moveTo(x + wPx - 0.5, padT);
      sCtx.lineTo(x + wPx - 0.5, padT + ph);
      sCtx.stroke();

      // Compact pixel pill label at top of mask band
      const label = wPx >= 52 * dpr ? fullLbl : (wPx >= 18 * dpr ? shortLbl : '');
      if (label) {
        sCtx.font = `700 ${9 * dpr}px 'Silkscreen', 'Space Grotesk', monospace`;
        const tw = sCtx.measureText(label).width;
        const pwTag = tw + 10 * dpr;
        const phTag = 16 * dpr;
        const pxTag = Math.min(Math.max(padL + 2 * dpr, x + (wPx - pwTag) / 2), padL + pw - pwTag - 2 * dpr);
        const pyTag = padT + 7 * dpr;
        sCtx.fillStyle = '#07090d';
        sCtx.fillRect(pxTag, pyTag, pwTag, phTag);
        sCtx.strokeStyle = capCol;
        sCtx.lineWidth = Math.max(1, dpr);
        sCtx.strokeRect(pxTag + 0.5, pyTag + 0.5, pwTag - 1, phTag - 1);
        sCtx.fillStyle = capCol;
        sCtx.textAlign = 'center';
        sCtx.fillText(label, pxTag + pwTag / 2, pyTag + 11.5 * dpr);
      }
    });

    // 1b. Staged draft diff bands (every bin where draftMaskW != appliedMaskW, incl. 1x unmask)
    if (maskDirty) {
      getDiffBands(draftMaskW, appliedMaskW).forEach((b) => {
        const x = padL + b.start * bw;
        const wPx = Math.max(bw, (b.end - b.start + 1) * bw);
        const fillCol = b.w === 0 ? 'rgba(239,68,68,0.22)' : (b.w === 2 ? 'rgba(255,159,28,0.20)' : (b.w === 3 ? 'rgba(251,113,133,0.24)' : 'rgba(56,189,248,0.16)'));
        const borderCol = b.w === 0 ? '#ff9f1c' : (b.w === 2 ? '#ffb74d' : (b.w === 3 ? '#fb7185' : '#38bdf8'));
        const pFull = b.w === 0 ? '0X · APPLY' : (b.w === 2 ? '2X · APPLY' : (b.w === 3 ? '4X · APPLY' : '1X UNMASK'));
        const pShort = b.w === 0 ? '0X*' : (b.w === 2 ? '2X*' : (b.w === 3 ? '4X*' : '1X*'));

        sCtx.fillStyle = fillCol;
        sCtx.fillRect(x, padT, wPx, ph);

        if (b.w === 0) {
          sCtx.save();
          sCtx.beginPath();
          sCtx.rect(x, padT, wPx, ph);
          sCtx.clip();
          sCtx.strokeStyle = 'rgba(239,68,68,0.36)';
          sCtx.lineWidth = Math.max(1, 1.3 * dpr);
          const step = 10 * dpr;
          sCtx.beginPath();
          for (let hx = x - ph; hx < x + wPx + ph; hx += step) {
            sCtx.moveTo(hx, padT + ph);
            sCtx.lineTo(hx + ph, padT);
          }
          sCtx.stroke();
          sCtx.restore();
        }

        sCtx.save();
        sCtx.setLineDash([4 * dpr, 4 * dpr]);
        sCtx.strokeStyle = borderCol;
        sCtx.lineWidth = Math.max(1.2, 1.8 * dpr);
        sCtx.strokeRect(x + 1, padT + 1, Math.max(1, wPx - 2), ph - 2);
        sCtx.restore();

        const pLabel = wPx >= 76 * dpr ? pFull : (wPx >= 24 * dpr ? pShort : '');
        if (pLabel) {
          sCtx.font = `700 ${8.5 * dpr}px 'Silkscreen', 'Space Grotesk', monospace`;
          const tw = sCtx.measureText(pLabel).width;
          const pwTag = tw + 10 * dpr;
          const phTag = 15 * dpr;
          const pxTag = Math.min(Math.max(padL + 2 * dpr, x + (wPx - pwTag) / 2), padL + pw - pwTag - 2 * dpr);
          const pyTag = padT + 27 * dpr;
          sCtx.fillStyle = '#0c1017';
          sCtx.fillRect(pxTag, pyTag, pwTag, phTag);
          sCtx.strokeStyle = borderCol;
          sCtx.lineWidth = Math.max(1, dpr);
          sCtx.strokeRect(pxTag + 0.5, pyTag + 0.5, pwTag - 1, phTag - 1);
          sCtx.fillStyle = borderCol;
          sCtx.textAlign = 'center';
          sCtx.fillText(pLabel, pxTag + pwTag / 2, pyTag + 10.5 * dpr);
        }
      });
    }

    // 2. Live spectrum bars scaled by committed appliedMaskW
    for (let i = 0; i < BARS; i++) {
      const x = padL + i * bw;
      const w = appliedMaskW[i];
      const dispAmp = Math.min(255, spec[i] * maskVisualScale(w));
      const bh = (dispAmp / 255) * ph;
      if (w === 0) sCtx.fillStyle = 'rgba(91,102,120,0.34)';
      else if (w === 2) sCtx.fillStyle = '#f59e0b';
      else if (w === 3) sCtx.fillStyle = '#fb7185';
      else sCtx.fillStyle = '#38bdf8';

      sCtx.fillRect(x + 0.5 * dpr, padT + ph - bh, Math.max(1, bw - 1 * dpr), bh);
      peak[i] = Math.max(dispAmp, peak[i] - 0.55);
    }

    // 3. Peak-hold hairline trace
    sCtx.beginPath();
    sCtx.strokeStyle = 'rgba(244,246,249,0.68)';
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
      sCtx.strokeStyle = 'rgba(244,246,249,0.45)';
      sCtx.lineWidth = 1 * dpr;
      sCtx.beginPath();
      sCtx.moveTo(hx, padT);
      sCtx.lineTo(hx, padT + ph);
      sCtx.stroke();
    }

    // 5. Commit confirmation scan sweep on Apply Mask
    const nowSweep = performance.now();
    if (nowSweep < maskCommitFlashUntil) {
      const prog = 1 - (maskCommitFlashUntil - nowSweep) / 420;
      const sx = padL + prog * pw;
      const sw = 48 * dpr;
      const grad = sCtx.createLinearGradient(sx - sw, 0, sx + sw * 0.4, 0);
      grad.addColorStop(0, 'rgba(34,197,94,0)');
      grad.addColorStop(0.6, 'rgba(34,197,94,0.22)');
      grad.addColorStop(0.88, 'rgba(255,159,28,0.38)');
      grad.addColorStop(1, 'rgba(255,159,28,0)');
      sCtx.save();
      sCtx.beginPath();
      sCtx.rect(padL, padT, pw, ph);
      sCtx.clip();
      sCtx.fillStyle = grad;
      sCtx.fillRect(sx - sw, padT, sw * 1.4, ph);
      sCtx.restore();
    }
  }

  // =========================================================================
  // Polar TDOA Bearing Radar with Rotating Phosphor Sweep
  // =========================================================================
  function drawRadar(nowMs) {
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
    rCtx.strokeStyle = 'rgba(255,255,255,0.09)';
    rCtx.lineWidth = Math.max(1, dpr * 0.75);
    [0.33, 0.66, 1].forEach((f) => {
      rCtx.beginPath();
      rCtx.arc(cx, cy, R * f, deg2rad(-65), deg2rad(65));
      rCtx.stroke();
    });

    // Spokes & degree ticks
    rCtx.font = `500 ${10 * dpr}px 'Space Grotesk'`;
    rCtx.fillStyle = '#64748b';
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

    // Rotating phosphor sweep line oscillating across -65..+65 deg
    const sweepPhase = (nowMs * 0.00055) % 1;
    const sweepDeg = -65 + sweepPhase * 130;
    const sweepRad = deg2rad(sweepDeg);
    const trailStart = deg2rad(Math.max(-65, sweepDeg - 22));
    const sweepCol = st.fault ? '239,68,68' : '56,189,248';

    rCtx.fillStyle = `rgba(${sweepCol},0.09)`;
    rCtx.beginPath();
    rCtx.moveTo(cx, cy);
    rCtx.arc(cx, cy, R, trailStart, sweepRad);
    rCtx.closePath();
    rCtx.fill();

    rCtx.strokeStyle = `rgba(${sweepCol},0.55)`;
    rCtx.lineWidth = 1.4 * dpr;
    rCtx.beginPath();
    rCtx.moveTo(cx, cy);
    rCtx.lineTo(cx + Math.cos(sweepRad) * R, cy + Math.sin(sweepRad) * R);
    rCtx.stroke();

    // Beamformer steer guide marker (dashed)
    const steerDeg = st.steer === 1 ? -40 : st.steer === 2 ? 40 : 0;
    const sRad = deg2rad(steerDeg);
    rCtx.save();
    rCtx.setLineDash([3 * dpr, 4 * dpr]);
    rCtx.strokeStyle = 'rgba(148,163,184,0.42)';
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

    rCtx.fillStyle = st.fault ? 'rgba(239,68,68,0.16)' : 'rgba(56,189,248,0.14)';
    rCtx.beginPath();
    rCtx.moveTo(cx, cy);
    rCtx.arc(cx, cy, R, rad - 0.12, rad + 0.12);
    rCtx.closePath();
    rCtx.fill();

    rCtx.strokeStyle = col;
    rCtx.lineWidth = 2 * dpr;
    rCtx.beginPath();
    rCtx.moveTo(cx, cy);
    rCtx.lineTo(cx + Math.cos(rad) * (R * 0.94), cy + Math.sin(rad) * (R * 0.94));
    rCtx.stroke();

    // Sharp pixel target blip
    const bx = cx + Math.cos(rad) * (R * 0.94);
    const by = cy + Math.sin(rad) * (R * 0.94);
    rCtx.fillStyle = col;
    rCtx.fillRect(bx - 3.5 * dpr, by - 3.5 * dpr, 7 * dpr, 7 * dpr);

    // 10 cm 4-Mic ULA physical reference bar
    const barW = 56 * dpr;
    rCtx.strokeStyle = '#94a3b8';
    rCtx.lineWidth = 2 * dpr;
    rCtx.beginPath();
    rCtx.moveTo(cx - barW / 2, cy);
    rCtx.lineTo(cx + barW / 2, cy);
    rCtx.stroke();

    for (let i = 0; i < 4; i++) {
      const mx = cx - barW / 2 + (i * barW) / 3;
      rCtx.fillStyle = (st.micFault & (1 << i)) ? '#ef4444' : '#f4f6f9';
      rCtx.fillRect(mx - 2.5 * dpr, cy - 2.5 * dpr, 5 * dpr, 5 * dpr);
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
    const has500 = appliedMaskW[5] !== 0;
    const hasBrg = appliedMaskW[29] !== 0;
    const faultOn = Math.sin(simT * 0.35 + 1.0) > -0.1;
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
    st.persist = st.fault ? 8 : (has500 ? 3 : 0);
    st.hz = faultOn ? 2812 : 515;
    pushToHistoryAnd3D();
    updateUI();
  }

  // Pre-seed 32 frames on startup in sim mode so 3D Waves + 2D peak trace look rich immediately
  if (sourceMode === 'sim') {
    for (let i = 0; i < 32; i++) stepSim();
    st.smoothAngle = st.angle;
  }

  let simTick = 0;
  function frame(now) {
    const t = typeof now === 'number' ? now : performance.now();
    if (sourceMode === 'sim' && ++simTick % 4 === 0) stepSim();
    else if (sourceMode === 'mic' && micAnalyser) stepMic();
    drawSpectrum();
    drawRadar(t);
    drawMascotFallback(t);
    requestAnimationFrame(frame);
  }

  syncPresetHighlight();
  updateHeader();
  // Default active tab = 2D Mask EQ immediately on load
  setView('2d');
  sayMascot('2D EQ READY! TRY PRESET', 'cyan');
  if (sourceMode === 'fpga') connectWS();
  requestAnimationFrame(frame);
})();
