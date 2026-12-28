// Auto-generated from esp32_ui/preview_dashboard.html (Task 4.2.2 - Unslop Offline UI)
#pragma once
#include <pgmspace.h>
static const char INDEX_HTML[] PROGMEM = R"AC7HTML(
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>AcoustiCore-7 · Artix-7 Acoustic Diagnostic Workbench</title>
<style>
:root{
  --bg:#0c0e11;
  --surf:#13161b;
  --surf2:#191d24;
  --surf3:#20252e;
  --line:rgba(255,255,255,0.08);
  --line-hi:rgba(255,255,255,0.16);
  --t1:#eef1f5;
  --t2:#9aa3b2;
  --t3:#636d7e;
  --acc:#38bdf8;
  --ok:#22c55e;
  --warn:#f59e0b;
  --err:#ef4444;
  --sans:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
  --mono:ui-monospace,"Cascadia Mono","JetBrains Mono",Consolas,monospace;
}
*{box-sizing:border-box}
html,body{margin:0;background:var(--bg);color:var(--t1);font:400 14px/1.45 var(--sans);-webkit-font-smoothing:antialiased}
button,a{font:inherit;color:inherit}
.shell{max-width:1480px;margin:0 auto;padding:16px 24px 28px;display:flex;flex-direction:column;gap:16px}

/* Top Navigation Bar */
.topbar{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:12px 16px;background:var(--surf);border:1px solid var(--line);border-radius:12px;flex-wrap:wrap}
.brand{display:flex;align-items:center;gap:12px}
.mark{width:28px;height:28px;border-radius:6px;background:var(--surf2);border:1px solid var(--line-hi);display:grid;place-items:center;color:var(--acc)}
.brand-title{font-size:15px;font-weight:500;letter-spacing:-0.01em}
.brand-sub{font-size:12px;color:var(--t3);margin-left:8px;font-family:var(--mono)}
.nav-right{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.pill{display:inline-flex;align-items:center;gap:8px;padding:6px 10px;border-radius:8px;background:var(--surf2);border:1px solid var(--line);font-size:12px;color:var(--t2);font-family:var(--mono);font-variant-numeric:tabular-nums}
.dot{width:8px;height:8px;border-radius:50%;background:var(--t3);flex:none}
.dot.ok{background:var(--ok)}
.dot.err{background:var(--err)}
.dot.warn{background:var(--warn)}
.dot.acc{background:var(--acc)}
.link-quiet{font-size:13px;color:var(--t2);text-decoration:none;padding:6px 10px;border-radius:8px;transition:color .15s,background-color .15s}
.link-quiet:hover{color:var(--t1);background:var(--surf2)}

/* Stat Row (4 Asymmetric Instruments) */
.stats{display:grid;grid-template-columns:1.3fr 1fr 1fr 1fr;gap:12px}
.stat{padding:16px 20px;background:var(--surf);border:1px solid var(--line);border-radius:12px;display:flex;flex-direction:column;gap:6px}
.stat-lbl{font-size:12px;color:var(--t2);display:flex;align-items:center;justify-content:space-between}
.stat-val{font-size:26px;font-weight:500;letter-spacing:-0.02em;font-family:var(--mono);font-variant-numeric:tabular-nums;line-height:1.15}
.stat-meta{font-size:12px;color:var(--t3);font-family:var(--mono);font-variant-numeric:tabular-nums}
.stat.fault{border-color:rgba(239,68,68,0.45);background:linear-gradient(180deg,rgba(239,68,68,0.08),var(--surf))}
.stat.fault .stat-val{color:#fca5a5}
.stat.healthy .stat-val{color:#86efac}

/* Main Workbench Split: 66% Spectrum Hero / 34% Polar TDOA & Controls */
.grid{display:grid;grid-template-columns:minmax(0,1.9fr) minmax(320px,1fr);gap:16px;align-items:start}
.panel{background:var(--surf);border:1px solid var(--line);border-radius:12px;padding:20px;display:flex;flex-direction:column;gap:16px}
.panel-hdr{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.panel-title{font-size:15px;font-weight:500;color:var(--t1)}
.panel-sub{font-size:12px;color:var(--t3);margin-top:2px}
.mono{font-family:var(--mono);font-variant-numeric:tabular-nums}

/* Brush & Preset Controls */
.toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.seg{display:inline-flex;background:var(--bg);padding:4px;border-radius:10px;border:1px solid var(--line);gap:4px}
.btn{appearance:none;border:1px solid var(--line);background:var(--surf2);color:var(--t2);padding:7px 12px;border-radius:8px;font-size:13px;font-weight:500;cursor:pointer;display:inline-flex;align-items:center;gap:6px;transition:background-color .15s,border-color .15s,color .15s,transform .08s}
.btn:hover{background:var(--surf3);color:var(--t1);border-color:var(--line-hi)}
.btn:active{transform:scale(0.98)}
.btn:focus-visible{outline:2px solid var(--acc);outline-offset:2px}
.btn-seg{border-color:transparent;background:transparent;padding:6px 10px;font-size:12px}
.btn-seg.active{background:var(--surf2);color:var(--t1);border-color:var(--line-hi)}
.btn-primary{background:var(--t1);color:#0c0e11;border-color:var(--t1)}
.btn-primary:hover{background:#ffffff;color:#0c0e11;border-color:#ffffff}
.btn-sm{padding:5px 10px;font-size:12px}
.sw-dot{width:8px;height:8px;border-radius:2px;flex:none}

/* Primary Spectrum Canvas Frame */
.canvas-wrap{position:relative;width:100%;height:340px;background:#0a0c0f;border:1px solid var(--line);border-radius:8px;overflow:hidden;touch-action:none;user-select:none}
.canvas-wrap canvas{display:block;width:100%;height:100%;cursor:crosshair}
.hover-readout{position:absolute;top:10px;right:12px;padding:4px 8px;border-radius:6px;background:rgba(12,14,17,0.88);border:1px solid var(--line);font:12px/1.3 var(--mono);color:var(--t2);pointer-events:none;font-variant-numeric:tabular-nums}
.presets{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.preset-list{display:flex;align-items:center;gap:6px;flex-wrap:wrap}

/* Band Energy Breakdown Table */
.bands{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;padding-top:4px;border-top:1px solid var(--line)}
.band{padding:10px 12px;background:var(--surf2);border:1px solid var(--line);border-radius:8px;display:flex;flex-direction:column;gap:6px}
.band-top{display:flex;justify-content:space-between;font-size:12px;color:var(--t2)}
.track{height:4px;border-radius:2px;background:var(--bg);overflow:hidden}
.fill{height:100%;background:var(--acc);width:0%;transition:width .12s linear}

/* Side Panel: Polar TDOA Radar & Hardware Console */
.side-col{display:flex;flex-direction:column;gap:16px}
.radar-wrap{width:100%;height:220px;background:#0a0c0f;border:1px solid var(--line);border-radius:8px;overflow:hidden}
.radar-wrap canvas{display:block;width:100%;height:100%}
.led-strip{display:grid;grid-template-columns:repeat(8,1fr);gap:6px}
.hw-led{height:24px;border-radius:6px;background:var(--surf2);border:1px solid var(--line);display:grid;place-items:center;font:11px var(--mono);color:var(--t3);transition:background-color .12s,color .12s,border-color .12s}
.hw-led.on{background:rgba(56,189,248,0.18);border-color:rgba(56,189,248,0.6);color:var(--acc)}

/* Hardware Remote Action Grid */
.actions{display:grid;grid-template-columns:repeat(2,1fr);gap:8px}
.kbd{display:inline-block;padding:1px 5px;border-radius:4px;background:var(--bg);border:1px solid var(--line-hi);font:11px/1.3 var(--mono);color:var(--t2);margin-left:auto}
.kv-list{display:flex;flex-direction:column;gap:8px;font-size:13px}
.kv{display:flex;align-items:center;justify-content:space-between;padding:8px 12px;background:var(--surf2);border:1px solid var(--line);border-radius:8px}
.kv span:first-child{color:var(--t2)}
.kv span:last-child{font-family:var(--mono);font-variant-numeric:tabular-nums;color:var(--t1)}
.mic-dots{display:inline-flex;gap:6px;align-items:center}
.mic-tag{padding:2px 6px;border-radius:4px;font:11px var(--mono);background:rgba(34,197,94,0.12);color:#86efac;border:1px solid rgba(34,197,94,0.28)}
.mic-tag.bad{background:rgba(239,68,68,0.14);color:#fca5a5;border-color:rgba(239,68,68,0.35)}

@media(max-width:1024px){
  .stats{grid-template-columns:repeat(2,1fr)}
  .grid{grid-template-columns:1fr}
}
@media(max-width:600px){
  .shell{padding:12px}
  .stats{grid-template-columns:1fr}
  .bands{grid-template-columns:repeat(2,1fr)}
}
</style>
</head>
<body>
<div class="shell">
  <!-- Top Bar -->
  <header class="topbar">
    <div class="brand">
      <div class="mark" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round">
          <path d="M4 14v-4M8 18V6M12 20V4M16 16V8M20 13v-2"/>
        </svg>
      </div>
      <div>
        <span class="brand-title">AcoustiCore-7</span>
        <span class="brand-sub">XC7A15T · 100 MHz · 4x INMP441</span>
      </div>
    </div>
    <div class="nav-right">
      <a class="link-quiet" href="/intro">3D Intro</a>
      <button class="btn btn-sm" id="btnSim" title="Toggle local demo stream when disconnected">Sim preview</button>
      <div class="pill" id="crcPill"><span class="dot acc" id="crcDot"></span><span id="crcText">Mask CRC 0xA5 · Factory</span></div>
      <div class="pill"><span class="dot" id="linkDot"></span><span id="linkText">Connecting</span></div>
    </div>
  </header>

  <!-- Primary Telemetry Stat Row -->
  <section class="stats">
    <div class="stat" id="cardState">
      <div class="stat-lbl"><span>Diagnostic state</span><span class="mono" id="modeTag">4-Mic DAS</span></div>
      <div class="stat-val" id="valState">Unlearned</div>
      <div class="stat-meta" id="metaState">Press Learn [A] on healthy motor</div>
    </div>
    <div class="stat">
      <div class="stat-lbl"><span>Shaft speed</span><span class="mono" id="valHz">0 Hz peak</span></div>
      <div class="stat-val" id="valRpm">0 RPM</div>
      <div class="stat-meta" id="metaHarm">1x 0 Hz · 2x 0 Hz · 3x 0 Hz</div>
    </div>
    <div class="stat">
      <div class="stat-lbl"><span>Spectral distance (L1)</span><span class="mono" id="valPersist">Persist 0/8</span></div>
      <div class="stat-val" id="valL1">0</div>
      <div class="stat-meta" id="metaL1">Layer 3 persistence latches at F8 (170 ms)</div>
    </div>
    <div class="stat">
      <div class="stat-lbl"><span>Source bearing (TDOA)</span><span class="mono" id="valLag">Lag 0</span></div>
      <div class="stat-val" id="valAngle">0 deg</div>
      <div class="stat-meta" id="metaAngle">10 cm ULA · 48 kHz · 7.15 mm/lag</div>
    </div>
  </section>

  <!-- Main Workbench Grid -->
  <main class="grid">
    <!-- Left Hero: Interactive Spectrum Analyzer & Drag-to-Mask EQ -->
    <section class="panel">
      <div class="panel-hdr">
        <div>
          <div class="panel-title">Live FFT spectrum &amp; hardware frequency mask</div>
          <div class="panel-sub">Drag across the spectrum to paint 512 x 2-bit weights (0–12 kHz, 23.44 Hz/bin), then apply to FPGA BRAM</div>
        </div>
        <div class="toolbar">
          <div class="seg" role="group" aria-label="Mask brush">
            <button class="btn btn-seg" data-w="0"><span class="sw-dot" style="background:#ef4444"></span>Ignore 0x</button>
            <button class="btn btn-seg active" data-w="1"><span class="sw-dot" style="background:#64748b"></span>Normal 1x</button>
            <button class="btn btn-seg" data-w="2"><span class="sw-dot" style="background:#f59e0b"></span>Watch 2x</button>
            <button class="btn btn-seg" data-w="3"><span class="sw-dot" style="background:#fb7185"></span>Critical 4x</button>
          </div>
          <button class="btn btn-primary" id="btnApply">Apply mask to FPGA</button>
        </div>
      </div>

      <div class="canvas-wrap" id="specWrap">
        <canvas id="specCanvas"></canvas>
        <div class="hover-readout" id="hoverInfo">Hover or drag to paint mask</div>
      </div>

      <div class="presets">
        <div class="preset-list">
          <span style="font-size:12px;color:var(--t3);margin-right:4px">Presets</span>
          <button class="btn btn-sm" data-preset="default">Full band (1x)</button>
          <button class="btn btn-sm" data-preset="notch50">Notch 50/60 Hz</button>
          <button class="btn btn-sm" data-preset="notch500">Notch 500 Hz tone</button>
          <button class="btn btn-sm" data-preset="shaft">Shaft only (0–1.5 kHz)</button>
          <button class="btn btn-sm" data-preset="bearing">Bearing focus (2–10 kHz)</button>
        </div>
        <button class="btn btn-sm" id="btnResetMask">Reset FPGA mask <span class="kbd">B</span></button>
      </div>

      <!-- 4 Acoustic Band Energy Bars -->
      <div class="bands">
        <div class="band">
          <div class="band-top"><span>Sub / Mains</span><span class="mono" id="b0Val">0%</span></div>
          <div class="track"><div class="fill" id="b0Fill"></div></div>
        </div>
        <div class="band">
          <div class="band-top"><span>Shaft (0.1–1.5 kHz)</span><span class="mono" id="b1Val">0%</span></div>
          <div class="track"><div class="fill" id="b1Fill"></div></div>
        </div>
        <div class="band">
          <div class="band-top"><span>Bearing (2–6 kHz)</span><span class="mono" id="b2Val">0%</span></div>
          <div class="track"><div class="fill" id="b2Fill" style="background:var(--warn)"></div></div>
        </div>
        <div class="band">
          <div class="band-top"><span>High (6–12 kHz)</span><span class="mono" id="b3Val">0%</span></div>
          <div class="track"><div class="fill" id="b3Fill"></div></div>
        </div>
      </div>
    </section>

    <!-- Right Column: Polar TDOA Radar + Multi-Motor Steer + Hardware Console -->
    <div class="side-col">
      <section class="panel">
        <div class="panel-hdr">
          <div>
            <div class="panel-title">TDOA acoustic bearing radar</div>
            <div class="panel-sub">Mirrors onboard LED1–LED8 across -60 to +60 deg</div>
          </div>
          <span class="mono" style="font-size:12px;color:var(--t2)" id="steerBadge">Beam 0 deg</span>
        </div>

        <div class="radar-wrap"><canvas id="radarCanvas"></canvas></div>

        <div class="led-strip" id="ledStrip" aria-label="Onboard 8 LED mirror">
          <div class="hw-led">L1</div><div class="hw-led">L2</div><div class="hw-led">L3</div><div class="hw-led">L4</div>
          <div class="hw-led">L5</div><div class="hw-led">L6</div><div class="hw-led">L7</div><div class="hw-led">L8</div>
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <span style="font-size:12px;color:var(--t2)">Beamformer focus</span>
          <div class="seg">
            <button class="btn btn-seg" data-steer="1">-40 deg</button>
            <button class="btn btn-seg active" data-steer="0">0 deg</button>
            <button class="btn btn-seg" data-steer="2">+40 deg</button>
          </div>
        </div>
      </section>

      <section class="panel">
        <div class="panel-hdr">
          <div>
            <div class="panel-title">Hardware bench console</div>
            <div class="panel-sub">Commands execute inside Artix-7 via 2 MHz SPI</div>
          </div>
        </div>

        <div class="actions">
          <button class="btn" data-act="1">Learn healthy <span class="kbd">A</span></button>
          <button class="btn" data-act="2">Ack / Clear <span class="kbd">D</span></button>
          <button class="btn" data-act="3">Unlearn base <span class="kbd">3</span></button>
          <button class="btn" data-act="4">Dump SRAM -> SD <span class="kbd">C</span></button>
          <button class="btn" data-act="5">Threshold -25% <span class="kbd">1</span></button>
          <button class="btn" data-act="6">Threshold +25% <span class="kbd">2</span></button>
        </div>

        <div class="kv-list">
          <div class="kv"><span>2.0 s SRAM black-box</span><span id="sramStatus">Recording ring</span></div>
          <div class="kv"><span>4x INMP441 array</span><span class="mic-dots" id="micDots">
            <span class="mic-tag">M0</span><span class="mic-tag">M1</span><span class="mic-tag">M2</span><span class="mic-tag">M3</span>
          </span></div>
          <div class="kv"><span>DSP boundary</span><span>100% Artix-7 FPGA</span></div>
        </div>
      </section>
    </div>
  </main>
</div>

<script>
(() => {
  // 512 FFT bins -> 128 visual bars (4 bins per bar = 93.75 Hz/bar, 0..12000 Hz)
  const BARS = 128;
  const maskW = new Uint8Array(BARS).fill(1);
  maskW[0] = 0; // DC bins ignored by default
  const spec = new Uint8Array(BARS);
  const peak = new Float32Array(BARS);

  let brush = 1;
  let dragging = false;
  let lastDragIdx = -1;
  let hoverIdx = -1;
  let maskDirty = false;
  let expectedCrc = 0xA5;
  let fpgaCrc = 0xA5;

  // Live telemetry state
  const st = {
    connected: false,
    simMode: location.protocol === 'file:',
    fault: false, learn: false, baseValid: false,
    oneMic: false, fallback: false, sramFrozen: false, sramPost: false,
    sdBusy: false, sdErr: false, customMask: false,
    steer: 0, faultType: 0, rpm: 0, l1: 0, hz: 0,
    angle: 0, smoothAngle: 0, lag: 0, persist: 0, micFault: 0
  };

  const FAULT_NAMES = ['Healthy', 'Imbalance (1x)', 'Misalignment (2x)', 'Rub / Looseness (3x)', 'Bearing fault', 'Broadband anomaly'];
  const W_NAMES = ['Ignore 0x', 'Normal 1x', 'Watch 2x', 'Critical 4x'];
  const STEER_LBL = ['0 deg', '-40 deg', '+40 deg', '-20 deg'];

  // Exact CRC-8-ATM (poly 0x07) matching Artix-7 spim_esp32_adc_arbiter.sv
  function crc8(bytes) {
    let c = 0;
    for (let i = 0; i < bytes.length; i++) {
      c ^= bytes[i];
      for (let b = 0; b < 8; b++) c = (c & 0x80) ? (((c << 1) ^ 0x07) & 0xFF) : ((c << 1) & 0xFF);
    }
    return c;
  }

  // Pack 128 bars (each = 4 adjacent bins) into 132-byte FPGA CMD_SET_FREQ_MASK
  function buildMaskPacket() {
    const pkt = new Uint8Array(132);
    pkt[0] = 0x55; pkt[1] = 0xAA; pkt[2] = 0x01;
    for (let i = 0; i < 128; i++) {
      const w = maskW[i] & 3;
      pkt[3 + i] = w | (w << 2) | (w << 4) | (w << 6);
    }
    const c = crc8(pkt.subarray(2, 131));
    pkt[131] = c;
    return { pkt, crc: c };
  }

  function buildShortCmd(cmdId, arg0) {
    const pkt = new Uint8Array(5);
    pkt[0] = 0x55; pkt[1] = 0xAA; pkt[2] = cmdId; pkt[3] = arg0 & 0xFF;
    pkt[4] = crc8(pkt.subarray(2, 4));
    return pkt;
  }

  // WebSocket client (auto-reconnects to ws://192.168.4.1/ws)
  let ws = null;
  function sendBinary(pkt) {
    if (ws && ws.readyState === 1) ws.send(pkt);
  }

  function connectWS() {
    if (st.simMode) return;
    const proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
    const url = proto + (location.host || '192.168.4.1') + '/ws';
    try {
      ws = new WebSocket(url);
      ws.binaryType = 'arraybuffer';
      ws.onopen = () => { st.connected = true; updateHeader(); };
      ws.onclose = () => { st.connected = false; updateHeader(); setTimeout(connectWS, 1500); };
      ws.onerror = () => { try { ws.close(); } catch (e) {} };
      ws.onmessage = (ev) => {
        if (!(ev.data instanceof ArrayBuffer)) return;
        const d = new Uint8Array(ev.data);
        if (d.length !== 144 || d[0] !== 0xAA || d[1] !== 0x55) return;
        if (crc8(d.subarray(2, 143)) !== d[143]) return;
        parseFrame(d);
      };
    } catch (e) {
      setTimeout(connectWS, 2000);
    }
  }

  function parseFrame(d) {
    const fl = d[2];
    st.fault      = !!(fl & 1);
    st.learn      = !!(fl & 2);
    st.oneMic     = !!(fl & 4);
    st.fallback   = !!(fl & 8);
    st.sramFrozen = !!(fl & 16);
    st.customMask = !!(fl & 32);
    st.steer      = (fl >> 6) & 3;
    st.faultType  = d[3] & 7;
    st.rpm        = d[4] | (d[5] << 8);
    st.l1         = d[6] | (d[7] << 8);
    st.angle      = d[8] > 127 ? d[8] - 256 : d[8];
    st.lag        = d[9] > 127 ? d[9] - 256 : d[9];
    st.persist    = d[10] & 15;
    fpgaCrc       = d[11];
    for (let i = 0; i < BARS; i++) {
      spec[i] = d[12 + i];
      if (spec[i] > peak[i]) peak[i] = spec[i];
    }
    st.hz         = d[140] | (d[141] << 8);
    const aux     = d[142];
    st.sdErr      = !!(aux & 1);
    st.sdBusy     = !!(aux & 2);
    st.baseValid  = !!(aux & 4);
    st.sramPost   = !!(aux & 8);
    st.micFault   = (aux >> 4) & 15;
    if (fpgaCrc === expectedCrc) maskDirty = false;
    updateUI();
  }

  // DOM refs
  const el = (id) => document.getElementById(id);
  const ledEls = Array.from(el('ledStrip').children);
  const micEls = Array.from(el('micDots').children);

  function updateHeader() {
    const dot = el('linkDot'), txt = el('linkText');
    if (st.simMode) {
      dot.className = 'dot warn'; txt.textContent = 'Sim preview';
    } else if (st.connected) {
      dot.className = 'dot ok'; txt.textContent = 'FPGA link live';
    } else {
      dot.className = 'dot err'; txt.textContent = 'Reconnecting';
    }
    el('btnSim').textContent = st.simMode ? 'Exit sim' : 'Sim preview';
  }

  function updateUI() {
    updateHeader();
    // Diagnostic state card
    const card = el('cardState');
    card.className = 'stat' + (st.fault ? ' fault' : (st.baseValid ? ' healthy' : ''));
    el('modeTag').textContent = st.fallback ? 'Sec 8.3 DDS' : (st.oneMic ? '1-Mic bypass' : '4-Mic DAS');
    if (st.learn) {
      el('valState').textContent = 'Learning';
      el('metaState').textContent = 'Averaging 64 frames into BRAM';
    } else if (!st.baseValid) {
      el('valState').textContent = 'Unlearned';
      el('metaState').textContent = 'Press Learn [A] on healthy motor';
    } else if (st.fault) {
      el('valState').textContent = FAULT_NAMES[st.faultType] || 'Fault';
      el('metaState').textContent = 'Alarm latched · press Ack [D] to clear';
    } else {
      el('valState').textContent = 'Healthy match';
      el('metaState').textContent = 'Within learned baseline envelope';
    }

    // RPM / Hz / L1 / TDOA
    el('valRpm').textContent = st.rpm + ' RPM';
    el('valHz').textContent = st.hz + ' Hz peak';
    const f1 = Math.round(st.rpm / 60);
    el('metaHarm').textContent = `1x ${f1} Hz · 2x ${f1*2} Hz · 3x ${f1*3} Hz`;
    el('valL1').textContent = st.l1.toLocaleString();
    el('valPersist').textContent = `Persist ${Math.min(st.persist,8)}/8`;
    el('valAngle').textContent = (st.angle > 0 ? '+' : '') + st.angle + ' deg';
    el('valLag').textContent = 'Lag ' + (st.lag > 0 ? '+' : '') + st.lag;
    el('steerBadge').textContent = 'Beam ' + (STEER_LBL[st.steer] || '0 deg');

    // CRC ACK badge
    const hex = '0x' + fpgaCrc.toString(16).toUpperCase().padStart(2, '0');
    const cDot = el('crcDot'), cTxt = el('crcText');
    if (maskDirty) {
      cDot.className = 'dot warn'; cTxt.textContent = `Pending apply (FPGA ${hex})`;
    } else if (st.customMask) {
      cDot.className = 'dot ok'; cTxt.textContent = `FPGA ACK ${hex} · Custom`;
    } else {
      cDot.className = 'dot acc'; cTxt.textContent = `FPGA ACK ${hex} · Factory`;
    }

    // Steer active button
    document.querySelectorAll('[data-steer]').forEach(b => {
      b.classList.toggle('active', Number(b.dataset.steer) === st.steer);
    });

    // 8-LED Mirror (matches tdoa_angle_led_lut.sv exact thresholds)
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

    // SRAM & Mic health
    el('sramStatus').textContent = st.sdBusy ? 'Dumping to microSD'
      : (st.sramFrozen ? (st.sdErr ? 'Frozen (no SD card)' : 'Frozen · SD saved')
      : (st.sramPost ? 'Capturing 0.5 s post' : 'Recording 2.0 s ring'));
    micEls.forEach((m, i) => m.classList.toggle('bad', !!(st.micFault & (1 << i))));

    // 4 Acoustic Band Energy Averages
    const avg = (a, b) => { let s = 0; for (let i = a; i <= b; i++) s += spec[i]; return Math.min(100, Math.round((s / ((b - a + 1) * 255)) * 100)); };
    const bVals = [avg(0, 2), avg(3, 16), avg(21, 64), avg(65, 127)];
    bVals.forEach((v, i) => { el(`b${i}Val`).textContent = v + '%'; el(`b${i}Fill`).style.width = v + '%'; });
  }

  // Spectrum Canvas Setup & Drag-to-Mask Painting
  const specCanvas = el('specCanvas'), sCtx = specCanvas.getContext('2d');
  const radarCanvas = el('radarCanvas'), rCtx = radarCanvas.getContext('2d');

  function resizeCanvases() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    [specCanvas, radarCanvas].forEach(cv => {
      const r = cv.parentElement.getBoundingClientRect();
      cv.width = Math.max(1, Math.floor(r.width * dpr));
      cv.height = Math.max(1, Math.floor(r.height * dpr));
    });
  }
  window.addEventListener('resize', resizeCanvases);
  resizeCanvases();

  function clientXToBar(clientX) {
    const rect = specCanvas.getBoundingClientRect();
    const padL = 44, padR = 14;
    const x = clientX - rect.left - padL;
    const w = Math.max(1, rect.width - padL - padR);
    return Math.max(0, Math.min(BARS - 1, Math.floor((x / w) * BARS)));
  }

  function paintRange(a, b) {
    const lo = Math.min(a, b), hi = Math.max(a, b);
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
    el('hoverInfo').textContent = `${hz} Hz · Bins ${idx*4}–${idx*4+3} · ${W_NAMES[maskW[idx]]}`;
    if (dragging) {
      paintRange(lastDragIdx < 0 ? idx : lastDragIdx, idx);
      lastDragIdx = idx;
    }
  });
  const endDrag = () => { dragging = false; lastDragIdx = -1; };
  specCanvas.addEventListener('pointerup', endDrag);
  specCanvas.addEventListener('pointercancel', endDrag);
  specCanvas.addEventListener('pointerleave', () => { if (!dragging) { hoverIdx = -1; el('hoverInfo').textContent = 'Hover or drag to paint mask'; } });

  // Brush Buttons
  document.querySelectorAll('[data-w]').forEach(btn => {
    btn.addEventListener('click', () => {
      brush = Number(btn.dataset.w);
      document.querySelectorAll('[data-w]').forEach(b => b.classList.toggle('active', b === btn));
    });
  });

  // One-Tap Presets
  document.querySelectorAll('[data-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      const p = btn.dataset.preset;
      maskW.fill(1); maskW[0] = 0;
      if (p === 'notch50') { maskW[0] = 0; maskW[1] = 0; }
      else if (p === 'notch500') { for (let i = 4; i <= 7; i++) maskW[i] = 0; } // 375..750 Hz
      else if (p === 'shaft') { for (let i = 17; i < BARS; i++) maskW[i] = 0; for (let i = 1; i <= 16; i++) maskW[i] = 2; }
      else if (p === 'bearing') { for (let i = 0; i < 21; i++) maskW[i] = 0; for (let i = 21; i <= 106; i++) maskW[i] = 3; }
      maskDirty = true;
      updateUI();
    });
  });

  // Apply Mask to FPGA
  el('btnApply').addEventListener('click', () => {
    const { pkt, crc } = buildMaskPacket();
    expectedCrc = crc;
    if (st.simMode) { fpgaCrc = crc; st.customMask = true; maskDirty = false; updateUI(); }
    else { sendBinary(pkt); updateUI(); }
  });

  el('btnResetMask').addEventListener('click', () => {
    maskW.fill(1); maskW[0] = 0;
    expectedCrc = 0xA5;
    if (st.simMode) { fpgaCrc = 0xA5; st.customMask = false; maskDirty = false; updateUI(); }
    else { sendBinary(buildShortCmd(0x03, 0)); maskDirty = false; updateUI(); }
  });

  // Beam Steer Buttons
  document.querySelectorAll('[data-steer]').forEach(btn => {
    btn.addEventListener('click', () => {
      const s = Number(btn.dataset.steer);
      st.steer = s;
      if (!st.simMode) sendBinary(buildShortCmd(0x02, s));
      updateUI();
    });
  });

  // Remote Bench Actions
  document.querySelectorAll('[data-act]').forEach(btn => {
    btn.addEventListener('click', () => {
      const a = Number(btn.dataset.act);
      if (st.simMode) {
        if (a === 1) { st.baseValid = true; st.fault = false; }
        if (a === 2) { st.fault = false; st.sramFrozen = false; }
        if (a === 3) { st.baseValid = false; st.fault = false; }
        if (a === 4) { st.sramFrozen = true; }
        updateUI();
      } else {
        sendBinary(buildShortCmd(0x04, a));
      }
    });
  });

  // Sim Toggle
  el('btnSim').addEventListener('click', () => {
    st.simMode = !st.simMode;
    if (!st.simMode) connectWS();
    updateHeader();
  });

  // 60 fps Render Loop: Spectrum Analyzer + Polar TDOA Radar
  function drawSpectrum() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = specCanvas.width, H = specCanvas.height;
    const padL = 44 * dpr, padR = 14 * dpr, padT = 22 * dpr, padB = 28 * dpr;
    const pw = W - padL - padR, ph = H - padT - padB;

    sCtx.clearRect(0, 0, W, H);

    // Subtle dB & kHz Grid
    sCtx.strokeStyle = 'rgba(255,255,255,0.06)';
    sCtx.lineWidth = 1;
    sCtx.font = `${11*dpr}px ${getComputedStyle(document.body).getPropertyValue('--mono')}`;
    sCtx.fillStyle = '#636d7e';
    for (let g = 0; g <= 4; g++) {
      const y = padT + (ph * g) / 4;
      sCtx.beginPath(); sCtx.moveTo(padL, y); sCtx.lineTo(W - padR, y); sCtx.stroke();
      sCtx.textAlign = 'right';
      sCtx.fillText(`${-g*12} dB`, padL - 6 * dpr, y + 4 * dpr);
    }
    const freqs = [0, 2, 4, 6, 8, 10, 12];
    sCtx.textAlign = 'center';
    freqs.forEach(k => {
      const x = padL + (k / 12) * pw;
      sCtx.beginPath(); sCtx.moveTo(x, padT); sCtx.lineTo(x, padT + ph); sCtx.stroke();
      sCtx.fillText(`${k} kHz`, x, H - 8 * dpr);
    });

    const bw = pw / BARS;

    // 1. Paint Mask Region Overlays Underneath Bars
    for (let i = 0; i < BARS; i++) {
      const x = padL + i * bw;
      const w = maskW[i];
      if (w === 0) {
        sCtx.fillStyle = 'rgba(239,68,68,0.13)';
        sCtx.fillRect(x, padT, bw + 0.5, ph);
      } else if (w === 2) {
        sCtx.fillStyle = 'rgba(245,158,11,0.12)';
        sCtx.fillRect(x, padT, bw + 0.5, ph);
      } else if (w === 3) {
        sCtx.fillStyle = 'rgba(251,113,133,0.18)';
        sCtx.fillRect(x, padT, bw + 0.5, ph);
      }
    }

    // 2. Live Spectrum Bars (Muted when masked to 0x!)
    for (let i = 0; i < BARS; i++) {
      const x = padL + i * bw;
      const val = spec[i] / 255;
      const bh = val * ph;
      const w = maskW[i];
      if (w === 0) sCtx.fillStyle = 'rgba(100,116,139,0.28)';
      else if (w === 3) sCtx.fillStyle = '#fb7185';
      else if (w === 2) sCtx.fillStyle = '#f59e0b';
      else sCtx.fillStyle = '#38bdf8';
      sCtx.fillRect(x + 0.5 * dpr, padT + ph - bh, Math.max(1, bw - 1 * dpr), bh);
      peak[i] = Math.max(spec[i], peak[i] - 0.65);
    }

    // 3. Peak-Hold Hairline Trace
    sCtx.beginPath();
    sCtx.strokeStyle = 'rgba(238,241,245,0.65)';
    sCtx.lineWidth = 1.25 * dpr;
    for (let i = 0; i < BARS; i++) {
      const x = padL + (i + 0.5) * bw;
      const y = padT + ph - (peak[i] / 255) * ph;
      if (i === 0) sCtx.moveTo(x, y); else sCtx.lineTo(x, y);
    }
    sCtx.stroke();

    // 4. Hover Crosshair
    if (hoverIdx >= 0) {
      const hx = padL + (hoverIdx + 0.5) * bw;
      sCtx.strokeStyle = 'rgba(255,255,255,0.35)';
      sCtx.lineWidth = 1 * dpr;
      sCtx.beginPath(); sCtx.moveTo(hx, padT); sCtx.lineTo(hx, padT + ph); sCtx.stroke();
    }
  }

  function drawRadar() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = radarCanvas.width, H = radarCanvas.height;
    rCtx.clearRect(0, 0, W, H);

    const cx = W / 2, cy = H - 28 * dpr;
    const R = Math.min(W * 0.44, H - 46 * dpr);

    // Concentric Arcs (-60..+60 deg active sector)
    const deg2rad = (deg) => ((deg - 90) * Math.PI) / 180;
    rCtx.strokeStyle = 'rgba(255,255,255,0.08)';
    rCtx.lineWidth = 1 * dpr;
    [0.33, 0.66, 1.0].forEach(f => {
      rCtx.beginPath();
      rCtx.arc(cx, cy, R * f, deg2rad(-65), deg2rad(65));
      rCtx.stroke();
    });

    // Angle Spokes & Calibrated Labels
    rCtx.font = `${10*dpr}px ${getComputedStyle(document.body).getPropertyValue('--mono')}`;
    rCtx.fillStyle = '#636d7e';
    rCtx.textAlign = 'center';
    [-60, -40, -20, 0, 20, 40, 60].forEach(deg => {
      const rad = deg2rad(deg);
      rCtx.beginPath(); rCtx.moveTo(cx, cy); rCtx.lineTo(cx + Math.cos(rad) * R, cy + Math.sin(rad) * R); rCtx.stroke();
      const lx = cx + Math.cos(rad) * (R + 14 * dpr);
      const ly = cy + Math.sin(rad) * (R + 14 * dpr) + 3 * dpr;
      rCtx.fillText(`${deg > 0 ? '+' : ''}${deg}`, lx, ly);
    });

    // Smoothed TDOA Bearing Needle
    st.smoothAngle += (st.angle - st.smoothAngle) * 0.22;
    const rad = deg2rad(st.smoothAngle);
    const col = st.fault ? '#ef4444' : '#38bdf8';

    // Subtle sector wedge around bearing
    rCtx.fillStyle = st.fault ? 'rgba(239,68,68,0.14)' : 'rgba(56,189,248,0.12)';
    rCtx.beginPath();
    rCtx.moveTo(cx, cy);
    rCtx.arc(cx, cy, R, rad - 0.14, rad + 0.14);
    rCtx.closePath();
    rCtx.fill();

    // Bearing vector line & tip dot
    rCtx.strokeStyle = col;
    rCtx.lineWidth = 2 * dpr;
    rCtx.beginPath();
    rCtx.moveTo(cx, cy);
    rCtx.lineTo(cx + Math.cos(rad) * (R * 0.94), cy + Math.sin(rad) * (R * 0.94));
    rCtx.stroke();

    rCtx.fillStyle = col;
    rCtx.beginPath();
    rCtx.arc(cx + Math.cos(rad) * (R * 0.94), cy + Math.sin(rad) * (R * 0.94), 4.5 * dpr, 0, Math.PI * 2);
    rCtx.fill();

    // Physical 10 cm 4-Mic ULA Bar at Origin
    const barW = 54 * dpr;
    rCtx.strokeStyle = '#9aa3b2';
    rCtx.lineWidth = 3 * dpr;
    rCtx.beginPath(); rCtx.moveTo(cx - barW / 2, cy); rCtx.lineTo(cx + barW / 2, cy); rCtx.stroke();
    for (let i = 0; i < 4; i++) {
      const mx = cx - barW / 2 + (i * barW) / 3;
      rCtx.fillStyle = (st.micFault & (1 << i)) ? '#ef4444' : '#eef1f5';
      rCtx.beginPath(); rCtx.arc(mx, cy, 3 * dpr, 0, Math.PI * 2); rCtx.fill();
    }
  }

  // Offline Demo Simulator (Only runs when Sim Preview is enabled)
  let simT = 0;
  function stepSim() {
    simT += 0.05;
    st.baseValid = true;
    st.rpm = 3600 + Math.round(Math.sin(simT * 0.6) * 45);
    const has500 = maskW[5] !== 0; // Notch 500 Hz demo!
    const hasBrg = maskW[29] !== 0;
    const faultOn = Math.sin(simT * 0.25) > 0.1;
    st.angle = faultOn ? -40 : Math.round(Math.sin(simT * 0.4) * 6);
    st.lag = Math.round((st.angle / 40) * 9);
    for (let i = 0; i < BARS; i++) {
      let v = 22 + Math.random() * 14;
      if (i === 1) v += 130; // 1x shaft
      if (i === 2) v += 75;  // 2x shaft
      if (i === 5) v += 165; // 500 Hz external interference tone!
      if (faultOn && (i === 29 || i === 30)) v += 185; // 2.8 kHz bearing fault
      spec[i] = Math.min(255, Math.round(v));
      if (spec[i] > peak[i]) peak[i] = spec[i];
    }
    st.l1 = (has500 ? 1850 : 120) + (faultOn && hasBrg ? 4200 : 0);
    st.fault = faultOn && hasBrg;
    st.faultType = st.fault ? 4 : 0;
    st.persist = st.fault ? 8 : (has500 ? 2 : 0);
    st.hz = faultOn ? 2812 : 515;
    updateUI();
  }

  let simTick = 0;
  function frame() {
    if (st.simMode && (++simTick % 4 === 0)) stepSim();
    drawSpectrum();
    drawRadar();
    requestAnimationFrame(frame);
  }

  updateHeader();
  connectWS();
  requestAnimationFrame(frame);
})();
</script>
</body>
</html>

)AC7HTML";
