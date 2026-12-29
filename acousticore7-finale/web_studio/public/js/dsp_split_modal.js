// AcoustiCore-7 — Dark Monochrome 3D Pixel-Bevel DSP Split Modal
// Live 60 fps animation: Noise vs Actual Motor Audio splitting pipeline
// Exports: openDspSplitModal(getStateFn), closeDspSplitModal()

const STYLE_ID = 'ac7-dsp-split-style';
const OVERLAY_ID = 'ac7-dsp-split-overlay';

const MODAL_CSS = /* css */ `
#${OVERLAY_ID} {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(5, 7, 11, 0.84);
  backdrop-filter: blur(6px);
  font-family: 'Space Grotesk', system-ui, sans-serif;
  color: #f4f6f9;
  opacity: 0;
  transition: opacity 0.16s ease;
}
#${OVERLAY_ID}.is-open {
  opacity: 1;
}
.ac7-dsp-dialog {
  width: min(1160px, 100%);
  background: #0c1017;
  border: 2px solid #2b3546;
  box-shadow:
    inset 0 2px 0 #3f4c63,
    inset 2px 0 0 #263041,
    inset 0 -3px 0 #07090d,
    0 6px 0 #05070a,
    0 24px 64px rgba(0, 0, 0, 0.78);
  padding: 18px 20px 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  position: relative;
  transform: translateY(6px);
  transition: transform 0.16s ease;
}
#${OVERLAY_ID}.is-open .ac7-dsp-dialog {
  transform: translateY(0);
}
.ac7-dsp-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  border-bottom: 2px solid #1a212e;
  padding-bottom: 10px;
}
.ac7-dsp-kicker {
  font-family: 'Silkscreen', monospace;
  font-size: 10px;
  letter-spacing: 0.08em;
  color: #38bdf8;
  text-transform: uppercase;
  margin-bottom: 4px;
}
.ac7-dsp-title {
  margin: 0;
  font-size: 20px;
  font-weight: 700;
  letter-spacing: -0.02em;
  color: #f4f6f9;
  line-height: 1.15;
}
.ac7-dsp-sub {
  margin: 3px 0 0;
  font-size: 12px;
  color: #94a3b8;
}
.ac7-dsp-metrics {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
  align-items: center;
}
.ac7-dsp-kpi {
  background: #11161f;
  border: 2px solid #1e2736;
  box-shadow: inset 0 2px 0 #283345, inset 0 -2px 0 #07090d;
  padding: 5px 10px;
  min-width: 92px;
  text-align: right;
}
.ac7-dsp-kpi-lbl {
  font-family: 'Silkscreen', monospace;
  font-size: 9px;
  color: #64748b;
  letter-spacing: 0.04em;
  display: block;
}
.ac7-dsp-kpi-val {
  font-family: 'Space Grotesk', sans-serif;
  font-variant-numeric: tabular-nums;
  font-size: 14px;
  font-weight: 700;
  color: #e2e8f0;
  line-height: 1.25;
}
.ac7-dsp-kpi-val.is-cyan { color: #38bdf8; }
.ac7-dsp-kpi-val.is-amber { color: #f59e0b; }
.ac7-dsp-kpi-val.is-red { color: #ef4444; }
.ac7-dsp-canvas-wrap {
  position: relative;
  width: 100%;
  aspect-ratio: 1120 / 470;
  max-height: 58vh;
  background: #07090d;
  border: 2px solid #1e2736;
  box-shadow: inset 0 2px 0 #030407, inset 0 -2px 0 #18202c;
  overflow: hidden;
}
.ac7-dsp-canvas {
  display: block;
  width: 100%;
  height: 100%;
}
.ac7-dsp-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-top: 2px;
}
.ac7-dsp-btn-group {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}
.ac7-px-btn {
  appearance: none;
  cursor: pointer;
  font-family: 'Silkscreen', monospace;
  font-size: 11px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #e2e8f0;
  background: #1a212e;
  border: 2px solid #05070a;
  padding: 8px 14px 9px;
  box-shadow:
    inset 0 2px 0 #3a465c,
    inset 2px 0 0 #2b3546,
    inset -2px 0 0 #11161f,
    0 4px 0 #0c1017,
    0 5px 0 #05070a;
  transform: translateY(0);
  transition: background 0.1s ease, color 0.1s ease, transform 0.06s ease, box-shadow 0.06s ease;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  user-select: none;
}
.ac7-px-btn:hover {
  background: #232c3d;
  color: #f4f6f9;
}
.ac7-px-btn:active {
  transform: translateY(2px);
  box-shadow:
    inset 0 2px 0 #2b3546,
    inset 2px 0 0 #1f2735,
    inset -2px 0 0 #11161f,
    0 2px 0 #0c1017,
    0 3px 0 #05070a;
}
.ac7-px-btn.is-active {
  background: #172330;
  color: #38bdf8;
  box-shadow:
    inset 0 2px 0 #38bdf8,
    inset 2px 0 0 #1e3a52,
    inset -2px 0 0 #0e1a26,
    0 4px 0 #07131d,
    0 5px 0 #05070a;
}
.ac7-px-btn.is-fault {
  background: #271519;
  color: #ef4444;
  box-shadow:
    inset 0 2px 0 #ef4444,
    inset 2px 0 0 #4f1c20,
    inset -2px 0 0 #1a0c0e,
    0 4px 0 #16090b,
    0 5px 0 #05070a;
}
.ac7-px-btn.is-amber {
  background: #251d11;
  color: #f59e0b;
  box-shadow:
    inset 0 2px 0 #f59e0b,
    inset 2px 0 0 #523b16,
    inset -2px 0 0 #17120a,
    0 4px 0 #140f08,
    0 5px 0 #05070a;
}
.ac7-px-dot {
  width: 6px;
  height: 6px;
  background: currentColor;
  display: inline-block;
  flex-shrink: 0;
}
.ac7-dsp-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  align-items: center;
  font-family: 'Silkscreen', monospace;
  font-size: 9px;
  color: #94a3b8;
  letter-spacing: 0.03em;
}
.ac7-dsp-legend span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.ac7-dsp-swatch {
  width: 8px;
  height: 8px;
  display: inline-block;
  border: 1px solid #05070a;
}
@media (max-width: 860px) {
  .ac7-dsp-head { flex-direction: column; }
  .ac7-dsp-metrics { width: 100%; justify-content: flex-start; flex-wrap: wrap; }
  .ac7-dsp-canvas-wrap { aspect-ratio: 1120 / 560; }
}
`;

function ensureStyles() {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = MODAL_CSS;
  document.head.appendChild(style);
}

let activeSession = null;

export function closeDspSplitModal() {
  if (!activeSession) return;
  const { overlay, onKey, onResize, stop } = activeSession;
  activeSession = null;
  stop();
  document.removeEventListener('keydown', onKey);
  window.removeEventListener('resize', onResize);
  overlay.classList.remove('is-open');
  setTimeout(() => {
    overlay.remove();
  }, 160);
}

export function openDspSplitModal(getStateFn) {
  ensureStyles();
  if (activeSession) {
    closeDspSplitModal();
  }

  const ext = typeof getStateFn === 'function' ? (getStateFn() || {}) : {};
  const sim = {
    notch500: ext.notched500 !== undefined ? Boolean(ext.notched500) : true,
    fault: Boolean(ext.fault),
    clapEnergy: 0,
    clapTimer: 0,
    persistCount: ext.fault ? 8 : 0,
    time: 0,
  };

  const overlay = document.createElement('div');
  overlay.id = OVERLAY_ID;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'AcoustiCore-7 DSP Signal Separation');

  overlay.innerHTML = `
    <div class="ac7-dsp-dialog">
      <div class="ac7-dsp-head">
        <div>
          <div class="ac7-dsp-kicker">PIPELINE // NOISE VS MOTOR AUDIO</div>
          <h2 class="ac7-dsp-title">AcoustiCore-7 Live DSP Signal Split</h2>
          <p class="ac7-dsp-sub">4&times; INMP441 Spatial DAS &rarr; 1024-pt FFT &amp; 512&times;2b Mask &rarr; F1..F8 Persistence Gate</p>
        </div>
        <div class="ac7-dsp-metrics">
          <div class="ac7-dsp-kpi">
            <span class="ac7-dsp-kpi-lbl">SNR GAIN</span>
            <span class="ac7-dsp-kpi-val is-cyan" id="ac7KpiSnr">+14.2 dB</span>
          </div>
          <div class="ac7-dsp-kpi">
            <span class="ac7-dsp-kpi-lbl">500 HZ</span>
            <span class="ac7-dsp-kpi-val" id="ac7KpiNotch">0x CUT</span>
          </div>
          <div class="ac7-dsp-kpi">
            <span class="ac7-dsp-kpi-lbl">F8 GATE</span>
            <span class="ac7-dsp-kpi-val" id="ac7KpiGate">CLEAR</span>
          </div>
        </div>
      </div>

      <div class="ac7-dsp-canvas-wrap">
        <canvas class="ac7-dsp-canvas" id="ac7DspCanvas"></canvas>
      </div>

      <div class="ac7-dsp-controls">
        <div class="ac7-dsp-btn-group">
          <button type="button" class="ac7-px-btn" id="ac7BtnClap">
            <span class="ac7-px-dot"></span>Inject Clap
          </button>
          <button type="button" class="ac7-px-btn is-active" id="ac7BtnNotch">
            <span class="ac7-px-dot"></span>Notch 500 Hz
          </button>
          <button type="button" class="ac7-px-btn" id="ac7BtnFault">
            <span class="ac7-px-dot"></span>Toggle Fault
          </button>
        </div>
        <div class="ac7-dsp-legend">
          <span><i class="ac7-dsp-swatch" style="background:#38bdf8"></i>1x+2x Motor</span>
          <span><i class="ac7-dsp-swatch" style="background:#f59e0b"></i>2-10 kHz Bearing</span>
          <span><i class="ac7-dsp-swatch" style="background:#ef4444"></i>Rejected Noise / Clap</span>
        </div>
        <button type="button" class="ac7-px-btn" id="ac7BtnClose">Close [ESC]</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('is-open'));

  const canvas = overlay.querySelector('#ac7DspCanvas');
  const ctx = canvas.getContext('2d');
  const btnClap = overlay.querySelector('#ac7BtnClap');
  const btnNotch = overlay.querySelector('#ac7BtnNotch');
  const btnFault = overlay.querySelector('#ac7BtnFault');
  const btnClose = overlay.querySelector('#ac7BtnClose');
  const kpiSnr = overlay.querySelector('#ac7KpiSnr');
  const kpiNotch = overlay.querySelector('#ac7KpiNotch');
  const kpiGate = overlay.querySelector('#ac7KpiGate');

  function syncUi() {
    btnNotch.classList.toggle('is-active', sim.notch500);
    btnFault.classList.toggle('is-fault', sim.fault);
    btnClap.classList.toggle('is-amber', sim.clapEnergy > 0.15);

    const snr = (sim.notch500 ? 14.2 : 6.4) + (sim.clapEnergy > 0.15 ? 4.1 : 0) - (sim.fault ? 0.6 : 0);
    kpiSnr.textContent = `+${snr.toFixed(1)} dB`;

    kpiNotch.textContent = sim.notch500 ? '0x CUT' : '1x PASS';
    kpiNotch.className = `ac7-dsp-kpi-val ${sim.notch500 ? 'is-cyan' : 'is-amber'}`;

    if (sim.fault && sim.persistCount >= 7.5) {
      kpiGate.textContent = 'F8 LOCK';
      kpiGate.className = 'ac7-dsp-kpi-val is-red';
    } else if (sim.clapEnergy > 0.25) {
      kpiGate.textContent = 'F2 DROP';
      kpiGate.className = 'ac7-dsp-kpi-val is-amber';
    } else {
      kpiGate.textContent = 'CLEAR';
      kpiGate.className = 'ac7-dsp-kpi-val is-cyan';
    }
  }

  btnClap.addEventListener('click', () => {
    sim.clapEnergy = 1.0;
    sim.clapTimer = 0.72;
    spawnClapBurst();
    syncUi();
  });
  btnNotch.addEventListener('click', () => {
    sim.notch500 = !sim.notch500;
    syncUi();
  });
  btnFault.addEventListener('click', () => {
    sim.fault = !sim.fault;
    if (!sim.fault) sim.persistCount = Math.min(sim.persistCount, 2);
    syncUi();
  });
  btnClose.addEventListener('click', closeDspSplitModal);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeDspSplitModal();
  });

  const onKey = (e) => {
    if (e.key === 'Escape') closeDspSplitModal();
  };
  document.addEventListener('keydown', onKey);

  // Flowing signal particles: kind = 'motor' (cyan) | 'fault' (amber) | 'noise' (crimson) | 'clap' (crimson bright)
  const particles = [];
  function spawnParticle(kind, speedMul = 1) {
    const laneJitter = (Math.random() - 0.5) * 26;
    particles.push({
      kind,
      t: 0,
      speed: (0.42 + Math.random() * 0.22) * speedMul,
      laneJitter,
      size: kind === 'clap' ? 4 : kind === 'fault' ? 3 : 3,
      life: 1,
    });
  }
  function spawnClapBurst() {
    for (let i = 0; i < 16; i++) {
      spawnParticle('clap', 1.2 + Math.random() * 0.6);
    }
  }
  // Seed initial particles so frame 1 already looks alive
  for (let i = 0; i < 28; i++) {
    const p = {
      kind: i % 3 === 0 ? 'noise' : (i % 5 === 0 && sim.fault ? 'fault' : 'motor'),
      t: Math.random(),
      speed: 0.42 + Math.random() * 0.18,
      laneJitter: (Math.random() - 0.5) * 26,
      size: 3,
      life: 1,
    };
    particles.push(p);
  }

  let W = 1120;
  let H = 470;
  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(320, Math.floor(rect.width));
    H = Math.max(220, Math.floor(rect.height));
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  resize();
  const onResize = () => resize();
  window.addEventListener('resize', onResize);

  function drawBox(x, y, w, h, title, badge, accentColor) {
    ctx.fillStyle = '#0e131b';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#242f42';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    // Top stepped bevel highlight
    ctx.fillStyle = accentColor;
    ctx.fillRect(x + 2, y + 2, w - 4, 2);

    ctx.font = '700 10px Silkscreen, monospace';
    ctx.fillStyle = accentColor;
    ctx.textBaseline = 'top';
    ctx.fillText(badge, x + 12, y + 12);

    ctx.font = '600 13px "Space Grotesk", sans-serif';
    ctx.fillStyle = '#f4f6f9';
    ctx.fillText(title, x + 12, y + 28);
  }

  function drawWaveform(x, y, w, h, fn, color, lineWidth = 2, fillAlpha = 0.08) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    // Faint midline + grid
    const mid = y + h * 0.5;
    ctx.strokeStyle = 'rgba(148,163,184,0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, mid);
    ctx.lineTo(x + w, mid);
    for (let gx = x; gx <= x + w; gx += 40) {
      ctx.moveTo(gx, y);
      ctx.lineTo(gx, y + h);
    }
    ctx.stroke();

    ctx.beginPath();
    const steps = Math.max(80, Math.floor(w / 2.2));
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const px = x + u * w;
      const py = mid + fn(u) * (h * 0.39);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.stroke();

    if (fillAlpha > 0) {
      ctx.lineTo(x + w, mid);
      ctx.lineTo(x, mid);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.globalAlpha = fillAlpha;
      ctx.fill();
    }
    ctx.restore();
  }

  function drawGateStrip(x, y, w, h, activeCount, isFaultLock) {
    const gap = 4;
    const cellW = (w - gap * 7) / 8;
    for (let i = 0; i < 8; i++) {
      const cx = x + i * (cellW + gap);
      const lit = i < Math.floor(activeCount);
      ctx.fillStyle = lit
        ? (isFaultLock && i === 7 ? '#ef4444' : isFaultLock ? '#f59e0b' : '#ef4444')
        : '#141b26';
      ctx.fillRect(cx, y, cellW, h);
      ctx.strokeStyle = lit ? '#07090d' : '#263143';
      ctx.lineWidth = 1;
      ctx.strokeRect(cx, y, cellW, h);
      ctx.font = '400 8px Silkscreen, monospace';
      ctx.fillStyle = lit ? '#07090d' : '#64748b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`F${i + 1}`, cx + cellW * 0.5, y + h * 0.5 + 0.5);
    }
    ctx.textAlign = 'left';
  }

  let rafId = 0;
  let lastTs = 0;
  let spawnAcc = 0;

  function render(ts) {
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    sim.time += dt;

    // Poll external state gently if caller provides live values (without overriding user clicks)
    if (sim.clapEnergy > 0) {
      sim.clapEnergy = Math.max(0, sim.clapEnergy - dt * 1.15);
      sim.clapTimer = Math.max(0, sim.clapTimer - dt);
    }
    if (sim.fault) {
      sim.persistCount = Math.min(8, sim.persistCount + dt * 3.8);
    } else if (sim.clapEnergy > 0.1) {
      sim.persistCount = Math.min(2.6, sim.clapEnergy * 2.8);
    } else {
      sim.persistCount = Math.max(0, sim.persistCount - dt * 4.0);
    }

    spawnAcc += dt;
    if (spawnAcc > 0.06) {
      spawnAcc = 0;
      spawnParticle('motor');
      spawnParticle('noise', sim.notch500 ? 1.0 : 0.72);
      if (sim.fault) spawnParticle('fault', 1.1);
    }

    syncUi();

    // Background obsidian + subtle technical dot matrix
    ctx.fillStyle = '#07090d';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(100,116,139,0.14)';
    for (let gx = 16; gx < W; gx += 24) {
      for (let gy = 16; gy < H; gy += 24) {
        ctx.fillRect(gx, gy, 1, 1);
      }
    }

    const pad = Math.max(14, Math.min(22, W * 0.02));
    const colGap = Math.max(18, W * 0.032);
    const s1W = W * 0.275;
    const s2W = W * 0.245;
    const s3W = W - pad * 2 - colGap * 2 - s1W - s2W;

    const s1X = pad;
    const s2X = s1X + s1W + colGap;
    const s3X = s2X + s2W + colGap;

    const boxH = H - pad * 2;
    const s3Gap = 14;
    const s3BH = (boxH - s3Gap) * 0.52;
    const s3AH = boxH - s3Gap - s3BH;
    const s3BY = pad; // Upper-right: clean motor + fault flows straight right
    const s3AY = pad + s3BH + s3Gap; // Lower-right: rejected noise drops down

    // Routing conduits behind boxes
    const s1OutY = pad + boxH * 0.5;
    const s2InY = pad + boxH * 0.5;
    const s2OutBY = s3BY + s3BH * 0.5;
    const s2OutAY = s3AY + s3AH * 0.5;

    ctx.strokeStyle = '#1e2736';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(s1X + s1W, s1OutY);
    ctx.lineTo(s2X, s2InY);
    ctx.stroke();

    // Branch B (Clean Motor + Fault -> 3B upper right)
    ctx.beginPath();
    ctx.moveTo(s2X + s2W, s2OutBY);
    ctx.lineTo(s3X, s2OutBY);
    ctx.stroke();

    // Branch A (Rejected Noise -> 3A lower right)
    ctx.beginPath();
    ctx.moveTo(s2X + s2W, s2OutAY);
    ctx.lineTo(s3X, s2OutAY);
    ctx.stroke();

    // Subtle colored centerline conduits
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 5]);
    ctx.lineDashOffset = -sim.time * 28;
    ctx.strokeStyle = 'rgba(148,163,184,0.35)';
    ctx.beginPath();
    ctx.moveTo(s1X + s1W, s1OutY);
    ctx.lineTo(s2X, s2InY);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(56,189,248,0.55)';
    ctx.beginPath();
    ctx.moveTo(s2X + s2W, s2OutBY);
    ctx.lineTo(s3X, s2OutBY);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(239,68,68,0.45)';
    ctx.beginPath();
    ctx.moveTo(s2X + s2W, s2OutAY);
    ctx.lineTo(s3X, s2OutAY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Stage 1: Raw Mixed Input (4x INMP441)
    drawBox(s1X, pad, s1W, boxH, 'Raw Mixed Input (4× INMP441)', 'STAGE 01 // MIXED', '#94a3b8');
    const t = sim.time;
    const rawWave = (u) => {
      const motor = 0.28 * Math.sin(u * 14 - t * 6.5) + 0.14 * Math.sin(u * 28 - t * 13);
      const hum = 0.18 * Math.sin(u * 6 + t * 2.1);
      const tone500 = 0.24 * Math.sin(u * 42 - t * 15.0);
      const fault = sim.fault ? 0.24 * Math.sin(u * 96 - t * 26.0) * (0.55 + 0.45 * Math.sin(u * 12 - t * 5)) : 0;
      const clapPos = 0.52;
      const clap = sim.clapEnergy * 0.72 * Math.exp(-Math.pow((u - clapPos) * 14, 2)) * Math.sin(u * 140 - t * 40);
      return Math.max(-0.98, Math.min(0.98, motor + hum + tone500 + fault + clap));
    };
    drawWaveform(s1X + 12, pad + 64, s1W - 24, boxH - 126, rawWave, '#cbd5e1', 1.8, 0.08);
    ctx.font = '400 9px Silkscreen, monospace';
    ctx.fillStyle = '#64748b';
    ctx.fillText('1X+2X + 500HZ + ROOM NOISE', s1X + 12, pad + boxH - 42);
    ctx.fillStyle = sim.clapEnergy > 0.15 ? '#ef4444' : '#475569';
    ctx.fillText(sim.clapEnergy > 0.15 ? '!! CLAP TRANSIENT DETECTED' : '4X I2S STREAM · 24 KHZ', s1X + 12, pad + boxH - 25);

    // Stage 2: Spatial DAS + 1024-pt FFT & 512×2b Mask
    drawBox(s2X, pad, s2W, boxH, 'DAS + 1024-pt FFT & 512×2b', 'STAGE 02 // SPLIT', '#38bdf8');

    // Internal schematic splitter grid (vertical FFT bars + mask weights)
    const specX = s2X + 14;
    const specY = pad + 62;
    const specW = s2W - 28;
    const specH = boxH - 134;
    ctx.fillStyle = '#07090d';
    ctx.fillRect(specX, specY, specW, specH);
    ctx.strokeStyle = '#1d2635';
    ctx.lineWidth = 1;
    ctx.strokeRect(specX, specY, specW, specH);

    const bars = 24;
    const bw = (specW - 12) / bars;
    for (let i = 0; i < bars; i++) {
      const f = i / (bars - 1);
      const isHum = i <= 1;
      const is500 = i === 4 || i === 5;
      const isMotor = i >= 2 && i <= 3;
      const isBearing = i >= 13 && i <= 19;
      let amp = 0.12 + 0.08 * Math.sin(t * 4 + i * 0.9);
      let col = '#475569';

      if (isHum) {
        amp = 0.44 + 0.08 * Math.sin(t * 5);
        col = '#ef4444';
      } else if (isMotor) {
        amp = 0.62 + 0.1 * Math.sin(t * 7 + i);
        col = '#38bdf8';
      } else if (is500) {
        amp = sim.notch500 ? 0.18 : 0.72;
        col = sim.notch500 ? '#ef4444' : '#f59e0b';
      } else if (isBearing && sim.fault) {
        amp = 0.78 + 0.14 * Math.sin(t * 11 + i * 1.4);
        col = '#f59e0b';
      }
      if (sim.clapEnergy > 0.08) {
        amp = Math.min(0.96, amp + sim.clapEnergy * 0.48 * (0.6 + 0.4 * Math.sin(i * 1.7 + t * 18)));
        if (!isMotor && !(isBearing && sim.fault)) col = '#ef4444';
      }

      const bh = amp * (specH - 22);
      ctx.fillStyle = col;
      ctx.fillRect(specX + 6 + i * bw + 1, specY + specH - 12 - bh, Math.max(2, bw - 2), bh);
      // 0x notch hatch line over 500 Hz
      if (is500 && sim.notch500) {
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(specX + 6 + i * bw, specY + 8);
        ctx.lineTo(specX + 6 + (i + 1) * bw, specY + specH - 12);
        ctx.stroke();
      }
    }

    ctx.font = '400 9px Silkscreen, monospace';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('▲ MOTOR -> 3B (1x/4x)', s2X + 14, pad + boxH - 48);
    ctx.fillStyle = '#ef4444';
    ctx.fillText('▼ NOISE -> 3A (0x)', s2X + 14, pad + boxH - 30);

    // Stage 3A: Stripped Noise Stream
    drawBox(s3X, s3AY, s3W, s3AH, 'Stripped Noise & Transients', 'STAGE 03A // REJECTED', '#ef4444');
    const noiseWave = (u) => {
      const hum = 0.24 * Math.sin(u * 6 + t * 2.1);
      const tone = sim.notch500 ? 0.28 * Math.sin(u * 42 - t * 15) : 0.03 * Math.sin(u * 42 - t * 15);
      const clap = sim.clapEnergy * 0.72 * Math.exp(-Math.pow((u - 0.52) * 14, 2)) * Math.sin(u * 140 - t * 40);
      return Math.max(-0.95, Math.min(0.95, hum + tone + clap));
    };
    drawWaveform(s3X + 12, s3AY + 52, s3W - 24, s3AH - 98, noiseWave, '#ef4444', 1.7, 0.1);
    drawGateStrip(s3X + 12, s3AY + s3AH - 34, s3W - 24, 20, sim.clapEnergy > 0.1 ? Math.min(3, sim.clapEnergy * 3.4) : 1, false);

    // Stage 3B: Isolated Clean Motor + Fault Audio
    const bAccent = sim.fault ? '#f59e0b' : '#38bdf8';
    drawBox(s3X, s3BY, s3W, s3BH, 'Isolated Clean Motor + Fault', 'STAGE 03B // EXTRACTED', bAccent);
    const cleanWave = (u) => {
      const motor = 0.42 * Math.sin(u * 14 - t * 6.5) + 0.2 * Math.sin(u * 28 - t * 13);
      const leak500 = sim.notch500 ? 0 : 0.22 * Math.sin(u * 42 - t * 15);
      const bearing = sim.fault ? 0.34 * Math.sin(u * 96 - t * 26) * (0.55 + 0.45 * Math.sin(u * 12 - t * 5)) : 0;
      return Math.max(-0.96, Math.min(0.96, motor + leak500 + bearing));
    };
    drawWaveform(s3X + 12, s3BY + 52, s3W - 24, s3BH - 98, cleanWave, sim.fault ? '#f59e0b' : '#38bdf8', 2.0, 0.12);
    drawGateStrip(s3X + 12, s3BY + s3BH - 34, s3W - 24, 20, sim.fault ? sim.persistCount : 0, sim.fault);

    // Update & render flowing particles across conduits
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.t += dt * p.speed;
      if (p.t >= 1) {
        particles.splice(i, 1);
        continue;
      }
      let px = 0;
      let py = 0;
      const toNoise = p.kind === 'noise' || p.kind === 'clap';
      if (p.t < 0.42) {
        // Stage 1 -> Stage 2 entry
        const u = p.t / 0.42;
        px = s1X + s1W * 0.85 + u * (s2X + 14 - (s1X + s1W * 0.85));
        py = s1OutY + p.laneJitter * (1 - u * 0.5);
      } else if (p.t < 0.62) {
        // Split inside Stage 2 toward upper 3A or lower 3B
        const u = (p.t - 0.42) / 0.2;
        px = s2X + 14 + u * (s2W - 14);
        const targetY = toNoise ? s2OutAY : s2OutBY;
        py = s2InY + (targetY - s2InY) * (u * u * (3 - 2 * u));
      } else {
        // Stage 2 -> Stage 3A / 3B
        const u = (p.t - 0.62) / 0.38;
        px = s2X + s2W + u * (s3X + 16 - (s2X + s2W));
        py = (toNoise ? s2OutAY : s2OutBY) + Math.sin(u * Math.PI) * (p.laneJitter * 0.15);
      }

      ctx.fillStyle = p.kind === 'motor'
        ? '#38bdf8'
        : p.kind === 'fault'
          ? '#f59e0b'
          : p.kind === 'clap'
            ? '#fca5a5'
            : '#ef4444';
      const sz = p.size;
      ctx.fillRect(px - sz * 0.5, py - sz * 0.5, sz, sz);
    }

    // Center subtle arrow glyph between stages
    ctx.font = '700 10px Silkscreen, monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('>>', s1X + s1W + colGap * 0.5, s1OutY - 14);
    ctx.fillStyle = '#ef4444';
    ctx.fillText('NOISE', s2X + s2W + colGap * 0.5, s2OutAY - 14);
    ctx.fillStyle = sim.fault ? '#f59e0b' : '#38bdf8';
    ctx.fillText(sim.fault ? 'FAULT' : 'CLEAN', s2X + s2W + colGap * 0.5, s2OutBY - 14);
    ctx.textAlign = 'left';

    rafId = requestAnimationFrame(render);
  }

  syncUi();
  rafId = requestAnimationFrame(render);

  activeSession = {
    overlay,
    onKey,
    onResize,
    stop() {
      if (rafId) cancelAnimationFrame(rafId);
    },
  };

  return { close: closeDspSplitModal };
}
