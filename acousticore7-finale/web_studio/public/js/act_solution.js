// AcoustiCore-7 /intro — 17-Beat Overlays, 2-Tap Kinetic Pivot, Detailed Master Hardware FSM,
// Live Signal Preview, Top-Center Dwarf Engineer Mascot & DSP Split Modal integration.

import { createPixelMascot } from '/js/pixel_mascot.js';
import { openDspSplitModal } from '/js/dsp_split_modal.js';

const BEAT_STOPS = [
  0.02, 0.08, 0.14, 0.21,
  0.27, 0.33, 0.39, 0.46,
  0.53, 0.60, 0.66, 0.72,
  0.78, 0.83, 0.88, 0.93,
  0.98,
];

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const bandEnvelope = (p, start, fadeInEnd, fadeOutStart, end) => {
  if (p <= start || p >= end) return 0;
  if (p < fadeInEnd) return smoothstep(start, fadeInEnd, p);
  if (p > fadeOutStart) return 1 - smoothstep(fadeOutStart, end, p);
  return 1;
};

function setPanel(el, alpha, yPx = 0) {
  if (!el) return;
  const visible = alpha > 0.004;
  el.style.visibility = visible ? 'visible' : 'hidden';
  el.style.opacity = alpha.toFixed(4);
  el.style.transform = yPx !== 0 ? `translate3d(0, ${yPx.toFixed(2)}px, 0)` : '';
}

export function createActSolution(/* ctx */) {
  const obsidianScrim = document.getElementById('obsidian-scrim');
  const hudF1 = document.getElementById('hud-f1');
  const f1SweepBar = document.getElementById('f1-sweep-bar');
  const hudCarBp = document.getElementById('hud-car-bp');
  const hudBearing = document.getElementById('hud-bearing');
  const hudJetBp = document.getElementById('hud-jet-bp');
  const hudBlade = document.getElementById('hud-blade');

  const hudKinetic = document.getElementById('hud-kinetic');
  const beatA = hudKinetic?.querySelector('.kinetic-beat-a');
  const amberSweep = hudKinetic?.querySelector('.amber-sweep');
  const beatB = hudKinetic?.querySelector('.kinetic-beat-b');
  const line1 = hudKinetic?.querySelector('.kinetic-line-1');
  const line2 = hudKinetic?.querySelector('.kinetic-line-2');

  const hudFsm = document.getElementById('hud-fsm');
  const fsmNodes = Array.from(document.querySelectorAll('#hud-fsm .fsm-node'));
  const fsmPackets = Array.from(document.querySelectorAll('#fsm-packets .fsm-pkt')).map((el) => {
    const pathEl = document.getElementById(el.dataset.path || '');
    const length = pathEl && typeof pathEl.getTotalLength === 'function' ? pathEl.getTotalLength() : 0;
    return {
      el,
      pathEl,
      length,
      offset: parseFloat(el.dataset.offset || '0'),
      speed: parseFloat(el.dataset.speed || '0.4'),
    };
  });

  const hudPortal = document.getElementById('hud-portal');
  const pbarCells = Array.from(document.querySelectorAll('.pbar-cell'));
  const actDots = Array.from(document.querySelectorAll('.act-dot'));
  const btnDspSplit = document.getElementById('btnDspSplitIntro');

  const waveCanvas = document.getElementById('waveform-canvas');
  const fftCanvas = document.getElementById('fft-canvas');
  const mascotCanvas = document.getElementById('core7-mascot');
  const waveCtx = waveCanvas?.getContext('2d');
  const fftCtx = fftCanvas?.getContext('2d');

  // Shared 24x24 waving human-ish / dwarf-ish pixel engineer mascot (Beat 17 top-center)
  const mascot = mascotCanvas ? createPixelMascot(mascotCanvas, { scale: 3, mode: 'wave' }) : null;

  // Wire DSP Split View modal directly inside /intro Beat 17
  if (btnDspSplit) {
    btnDspSplit.addEventListener('click', () => {
      openDspSplitModal(() => ({
        status: 'HEALTHY',
        faultActive: true,
        notch500: true,
        persistCnt: 6,
      }));
    });
  }

  // Clickable 17-beat dot navigation
  for (const dot of actDots) {
    dot.addEventListener('click', () => {
      const stop = parseFloat(dot.dataset.stop || '0');
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      if (maxScroll > 0) {
        window.scrollTo({ top: stop * maxScroll, behavior: 'smooth' });
      }
    });
  }

  function updateDots(p) {
    let activeIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < BEAT_STOPS.length; i++) {
      const d = Math.abs(p - BEAT_STOPS[i]);
      if (d < bestDist) {
        bestDist = d;
        activeIdx = i;
      }
    }
    for (let i = 0; i < actDots.length; i++) {
      actDots[i].classList.toggle('is-active', i === activeIdx);
    }
  }

  function drawWaveform(time, faultMix) {
    if (!waveCtx || !waveCanvas) return;
    const w = waveCanvas.width;
    const h = waveCanvas.height;
    waveCtx.clearRect(0, 0, w, h);

    // Crisp Swiss reticle grid
    waveCtx.strokeStyle = 'rgba(244,246,249,0.06)';
    waveCtx.lineWidth = 1;
    for (let x = 1; x < 8; x++) {
      const gx = (w / 8) * x;
      waveCtx.beginPath();
      waveCtx.moveTo(gx, 0);
      waveCtx.lineTo(gx, h);
      waveCtx.stroke();
    }
    waveCtx.strokeStyle = 'rgba(244,246,249,0.12)';
    waveCtx.beginPath();
    waveCtx.moveTo(0, h / 2);
    waveCtx.lineTo(w, h / 2);
    waveCtx.stroke();

    // Healthy baseline wave (cyan)
    waveCtx.strokeStyle = 'rgba(56,189,248,0.88)';
    waveCtx.lineWidth = 1.6;
    waveCtx.beginPath();
    for (let x = 0; x <= w; x += 2) {
      const u = x / w;
      const base = Math.sin(u * Math.PI * 10 - time * 4.8) * 17;
      const harm = Math.sin(u * Math.PI * 22 - time * 7.1) * 5;
      const y = h / 2 + base + harm;
      if (x === 0) waveCtx.moveTo(x, y);
      else waveCtx.lineTo(x, y);
    }
    waveCtx.stroke();

    // Bearing fault burst overlay (amber)
    if (faultMix > 0.04) {
      waveCtx.strokeStyle = `rgba(245,158,11,${(0.95 * faultMix).toFixed(3)})`;
      waveCtx.lineWidth = 1.85;
      waveCtx.beginPath();
      const burstCenter = (time * 0.36 + 0.32) % 1;
      for (let x = 0; x <= w; x += 2) {
        const u = x / w;
        const base = Math.sin(u * Math.PI * 10 - time * 4.8) * 17;
        const pulse = Math.exp(-Math.pow((u - burstCenter) * 11, 2));
        const spike = pulse * Math.sin(u * Math.PI * 92 - time * 22) * 34 * faultMix;
        const y = h / 2 + base + spike;
        if (x === 0) waveCtx.moveTo(x, y);
        else waveCtx.lineTo(x, y);
      }
      waveCtx.stroke();
    }
  }

  function drawFFT(time, faultMix) {
    if (!fftCtx || !fftCanvas) return;
    const w = fftCanvas.width;
    const h = fftCanvas.height;
    fftCtx.clearRect(0, 0, w, h);

    // Horizontal Swiss dB lines
    fftCtx.strokeStyle = 'rgba(244,246,249,0.08)';
    fftCtx.lineWidth = 1;
    for (let g = 1; g <= 3; g++) {
      const gy = (h / 4) * g;
      fftCtx.beginPath();
      fftCtx.moveTo(0, gy);
      fftCtx.lineTo(w, gy);
      fftCtx.stroke();
    }

    // Threshold hairline (dashed amber)
    const thY = h - 62;
    fftCtx.save();
    fftCtx.setLineDash([4, 4]);
    fftCtx.strokeStyle = 'rgba(245,158,11,0.58)';
    fftCtx.beginPath();
    fftCtx.moveTo(0, thY);
    fftCtx.lineTo(w, thY);
    fftCtx.stroke();
    fftCtx.restore();

    const bins = 64;
    const bw = w / bins;
    for (let i = 0; i < bins; i++) {
      const u = i / bins;
      const baseFloor = 13 + Math.sin(i * 0.9 + time * 1.4) * 4;
      const fund = Math.exp(-Math.pow((u - 0.17) * 18, 2)) * 46;
      const healthyH = Math.max(4, baseFloor + fund);

      fftCtx.fillStyle = 'rgba(56,189,248,0.62)';
      fftCtx.fillRect(i * bw + 1, h - healthyH, bw - 2, healthyH);

      // Masked 500 Hz notch indicator band (subtle grey-blue strip)
      if (i >= 18 && i <= 21) {
        fftCtx.fillStyle = 'rgba(244,246,249,0.08)';
        fftCtx.fillRect(i * bw, 0, bw, h);
      }

      // Emerging bearing peak around bin ~0.62
      const peak = Math.exp(-Math.pow((u - 0.62) * 16, 2)) * 80 * faultMix;
      const sideband = Math.exp(-Math.pow((u - 0.78) * 20, 2)) * 34 * faultMix;
      const anomaly = (peak + sideband) * (0.92 + 0.08 * Math.sin(time * 9 + i));
      if (anomaly > 2) {
        fftCtx.fillStyle = anomaly > 44 ? 'rgba(239,68,68,0.92)' : 'rgba(245,158,11,0.92)';
        fftCtx.fillRect(i * bw + 1, h - healthyH - anomaly, bw - 2, anomaly);
      }
    }
  }

  function setHudOverlay(/* actId, localP */) {
    // Deterministic beat ownership lives exclusively in update(p, dt, time).
  }

  function update(p, _dt, time = 0) {
    updateDots(p);

    // Solid obsidian scrim starts cleanly at p >= 0.758 (ZERO 3D bleed behind Beats 13-17)
    if (obsidianScrim) {
      const scrimAlpha = smoothstep(0.746, 0.758, p);
      obsidianScrim.style.opacity = scrimAlpha.toFixed(4);
    }

    // Beat 3 (0.14): F1 Monogram + Specular Sweep
    const f1Alpha = bandEnvelope(p, 0.105, 0.125, 0.165, 0.185);
    setPanel(hudF1, f1Alpha, (1 - f1Alpha) * 16);
    if (f1SweepBar && f1Alpha > 0) {
      const local = clamp01((p - 0.105) / 0.08);
      f1SweepBar.setAttribute('x', (-160 + local * 540).toFixed(1));
    }

    // Beat 7 (0.39): Car CAD Blueprint Callout
    const carBpAlpha = bandEnvelope(p, 0.36, 0.376, 0.412, 0.43);
    setPanel(hudCarBp, carBpAlpha, (1 - carBpAlpha) * 10);

    // Beat 8 (0.46): Bearing Zoom Callout
    const bearingAlpha = bandEnvelope(p, 0.43, 0.446, 0.484, 0.502);
    setPanel(hudBearing, bearingAlpha, (1 - bearingAlpha) * 10);

    // Beat 11 (0.66): Turbofan CAD Blueprint Callout
    const jetBpAlpha = bandEnvelope(p, 0.632, 0.646, 0.678, 0.694);
    setPanel(hudJetBp, jetBpAlpha, (1 - jetBpAlpha) * 10);

    // Beat 12 (0.72): Fan Blade Micro-Fatigue Crack Callout
    const bladeAlpha = bandEnvelope(p, 0.694, 0.708, 0.736, 0.750);
    setPanel(hudBlade, bladeAlpha, (1 - bladeAlpha) * 10);

    // Beat 13 (0.78), Beat 14 (0.83 Tap 1) & Beat 15 (0.88 Tap 2): Kinetic Typography Pivot
    const kineticAlpha = bandEnvelope(p, 0.756, 0.768, 0.896, 0.908);
    setPanel(hudKinetic, kineticAlpha);
    if (kineticAlpha > 0) {
      // Beat 13: "What is the solution?"
      const aAlpha = bandEnvelope(p, 0.756, 0.768, 0.796, 0.808);
      if (beatA) {
        beatA.style.opacity = aAlpha.toFixed(3);
        beatA.style.transform = `translate3d(0, ${((1 - aAlpha) * 20).toFixed(1)}px, 0)`;
      }
      if (amberSweep) {
        const sweepT = smoothstep(0.764, 0.784, p);
        amberSweep.style.transform = `scaleX(${sweepT.toFixed(3)})`;
      }

      // Beat 14 (Tap 1, p=0.83): Line 1 ALONE in full white (#f4f6f9)
      // Beat 15 (Tap 2, p=0.88): Line 1 dims smoothly to muted grey + Line 2 bright (#f4f6f9)
      const bAlpha = bandEnvelope(p, 0.806, 0.818, 0.896, 0.908);
      if (beatB) {
        beatB.style.opacity = bAlpha.toFixed(3);
        beatB.style.transform = `translate3d(0, ${((1 - bAlpha) * 14).toFixed(1)}px, 0)`;
      }
      if (line1) {
        const l1In = smoothstep(0.806, 0.820, p);
        const dimT = smoothstep(0.852, 0.870, p);
        const l1Opacity = l1In * (1 - 0.56 * dimT); // 1.00 white at p=0.83 -> 0.44 muted grey at p=0.88
        line1.style.opacity = l1Opacity.toFixed(3);
        line1.style.transform = `translate3d(0, ${((1 - l1In) * 14).toFixed(1)}px, 0)`;
      }
      if (line2) {
        const l2In = smoothstep(0.854, 0.868, p); // 0.00 hidden at p=0.83 -> 1.00 bright at p=0.88
        line2.style.opacity = l2In.toFixed(3);
        line2.style.transform = `translate3d(0, ${((1 - l2In) * 16).toFixed(1)}px, 0)`;
      }
    }

    // Beat 16 (0.93): Detailed Master Hardware FSM Model
    const fsmAlpha = bandEnvelope(p, 0.904, 0.916, 0.946, 0.958);
    setPanel(hudFsm, fsmAlpha, (1 - fsmAlpha) * 10);
    if (fsmAlpha > 0) {
      const activeCycle = Math.floor(time * 0.95) % 5;
      for (const node of fsmNodes) {
        const idx = parseInt(node.dataset.node || '-1', 10);
        const isLit = idx === activeCycle || (idx >= 5 && activeCycle === 2);
        node.classList.toggle('is-active', isLit);
      }
      for (const pkt of fsmPackets) {
        if (!pkt.pathEl || pkt.length <= 0) continue;
        const t = (pkt.offset + time * pkt.speed) % 1;
        const pt = pkt.pathEl.getPointAtLength(t * pkt.length);
        pkt.el.setAttribute('cx', pt.x.toFixed(1));
        pkt.el.setAttribute('cy', pt.y.toFixed(1));
      }
    }

    // Beat 17 (0.98): Live Signal Preview + Top-Center Dwarf Mascot + Dark Pixel-Bevel Buttons
    const portalAlpha = smoothstep(0.954, 0.968, p);
    setPanel(hudPortal, portalAlpha, (1 - portalAlpha) * 14);
    if (portalAlpha > 0) {
      const faultMix = clamp01(0.58 + 0.36 * Math.sin(time * 0.9));
      drawWaveform(time, faultMix);
      drawFFT(time, faultMix);
      if (mascot) mascot.setMode('wave');

      const litCount = 1 + (Math.floor(time * 2.2) % 8);
      for (let i = 0; i < pbarCells.length; i++) {
        const on = i < litCount;
        pbarCells[i].classList.toggle('is-on', on && litCount < 8);
        pbarCells[i].classList.toggle('is-lock', on && litCount === 8);
      }
    }
  }

  return {
    update,
    setHudOverlay,
    destroy() {
      if (mascot && typeof mascot.destroy === 'function') mascot.destroy();
    },
  };
}
