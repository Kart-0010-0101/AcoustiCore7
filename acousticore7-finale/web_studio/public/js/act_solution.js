// AcoustiCore-7 /intro — 18-Beat Overlays (modern F1 red emblem, Boeing #0052cc emblem,
// 2-Tap Kinetic Pivot, Game-HUD Master Hardware FSM, Live Signal Preview, Big Frameless Dwarf Mascot).

import { createPixelMascot } from '/js/pixel_mascot.js';
import { openDspSplitModal } from '/js/dsp_split_modal.js';

const BEAT_STOPS = [
  0.02, 0.08, 0.14, 0.20, 0.26, 0.32,
  0.38, 0.44, 0.50, 0.56, 0.62, 0.68,
  0.74, 0.79, 0.84, 0.89, 0.925, 0.960, 0.990,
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
  const hudBoeing = document.getElementById('hud-boeing');
  const boeingSweepBar = document.getElementById('boeing-sweep-bar');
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

  const hudArch = document.getElementById('hud-arch');
  const archNodes = Array.from(document.querySelectorAll('#hud-arch .arch-node'));
  const archPackets = Array.from(document.querySelectorAll('#arch-packets .arch-pkt')).map((el) => {
    const pathEl = document.getElementById(el.dataset.path || '');
    const length = pathEl && typeof pathEl.getTotalLength === 'function' ? pathEl.getTotalLength() : 0;
    return {
      el,
      pathEl,
      length,
      offset: parseFloat(el.dataset.offset || '0'),
      speed: parseFloat(el.dataset.speed || '0.5'),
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

  // Shared 32x32 waving dwarf engineer mascot (scale 4 = 128px backing, styled cleanly at 112x112 frameless)
  const mascot = mascotCanvas ? createPixelMascot(mascotCanvas, { scale: 4, mode: 'wave' }) : null;

  // Live Boeing overlay signal from act_jet.js setHudOverlay('boeing-logo', lp)
  let boeingOverlayLp = -1;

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

    fftCtx.strokeStyle = 'rgba(244,246,249,0.08)';
    fftCtx.lineWidth = 1;
    for (let g = 1; g <= 3; g++) {
      const gy = (h / 4) * g;
      fftCtx.beginPath();
      fftCtx.moveTo(0, gy);
      fftCtx.lineTo(w, gy);
      fftCtx.stroke();
    }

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

      if (i >= 18 && i <= 21) {
        fftCtx.fillStyle = 'rgba(244,246,249,0.08)';
        fftCtx.fillRect(i * bw, 0, bw, h);
      }

      const peak = Math.exp(-Math.pow((u - 0.62) * 16, 2)) * 80 * faultMix;
      const sideband = Math.exp(-Math.pow((u - 0.78) * 20, 2)) * 34 * faultMix;
      const anomaly = (peak + sideband) * (0.92 + 0.08 * Math.sin(time * 9 + i));
      if (anomaly > 2) {
        fftCtx.fillStyle = anomaly > 44 ? 'rgba(239,68,68,0.92)' : 'rgba(245,158,11,0.92)';
        fftCtx.fillRect(i * bw + 1, h - healthyH - anomaly, bw - 2, anomaly);
      }
    }
  }

  function setHudOverlay(actId, localP = 0) {
    if (actId === 'boeing-logo') {
      boeingOverlayLp = clamp01(localP);
    }
  }

  function update(p, _dt, time = 0) {
    updateDots(p);

    // Solid obsidian scrim starts cleanly at p >= 0.758 (ZERO 3D bleed behind Beats 14-18)
    if (obsidianScrim) {
      const scrimAlpha = smoothstep(0.756, 0.768, p);
      obsidianScrim.style.opacity = scrimAlpha.toFixed(4);
    }

    // Beat 3 (0.14): Modern Sweeping F1 Emblem (#e10600) + Specular Sweep
    const f1Alpha = bandEnvelope(p, 0.105, 0.124, 0.158, 0.178);
    setPanel(hudF1, f1Alpha, (1 - f1Alpha) * 14);
    if (f1SweepBar && f1Alpha > 0) {
      const local = clamp01((p - 0.105) / 0.073);
      f1SweepBar.setAttribute('x', (-160 + local * 560).toFixed(1));
    }

    // Beat 7 (0.38): Car CAD Blueprint Callout
    const carBpAlpha = bandEnvelope(p, 0.348, 0.364, 0.396, 0.412);
    setPanel(hudCarBp, carBpAlpha, (1 - carBpAlpha) * 10);

    // Beat 8 (0.44): Bearing Zoom Callout
    const bearingAlpha = bandEnvelope(p, 0.412, 0.428, 0.458, 0.474);
    setPanel(hudBearing, bearingAlpha, (1 - bearingAlpha) * 10);

    // Beat 10 (0.56): Boeing Emblem (#0052cc) + Specular Sweep
    // Uses act_jet.js setHudOverlay('boeing-logo', lp) when active, otherwise deterministic band envelope
    const boeingBand = bandEnvelope(p, 0.525, 0.542, 0.578, 0.595);
    const boeingLpAlpha = boeingOverlayLp >= 0
      ? Math.sin(clamp01(boeingOverlayLp) * Math.PI)
      : 0;
    const boeingAlpha = boeingBand > 0 ? Math.max(boeingBand, boeingLpAlpha) : 0;
    setPanel(hudBoeing, boeingAlpha, (1 - boeingAlpha) * 14);
    if (boeingSweepBar && boeingAlpha > 0) {
      const local = boeingOverlayLp > 0
        ? clamp01(boeingOverlayLp)
        : clamp01((p - 0.525) / 0.070);
      boeingSweepBar.setAttribute('x', (-180 + local * 720).toFixed(1));
    }
    boeingOverlayLp = -1;

    // Beat 12 (0.68): Turbofan CAD Blueprint Callout
    const jetBpAlpha = bandEnvelope(p, 0.648, 0.664, 0.696, 0.710);
    setPanel(hudJetBp, jetBpAlpha, (1 - jetBpAlpha) * 10);

    // Beat 13 (0.74): Fan Blade Micro-Fatigue Crack Callout
    const bladeAlpha = bandEnvelope(p, 0.710, 0.724, 0.750, 0.764);
    setPanel(hudBlade, bladeAlpha, (1 - bladeAlpha) * 10);

    // Beat 14 (0.79), Beat 15 (0.84) & Beat 16 (0.89): Kinetic Typography Pivot
    const kineticAlpha = bandEnvelope(p, 0.766, 0.776, 0.906, 0.916);
    setPanel(hudKinetic, kineticAlpha);
    if (kineticAlpha > 0) {
      const aAlpha = bandEnvelope(p, 0.766, 0.776, 0.806, 0.816);
      if (beatA) {
        beatA.style.opacity = aAlpha.toFixed(3);
        beatA.style.transform = `translate3d(0, ${((1 - aAlpha) * 20).toFixed(1)}px, 0)`;
      }
      if (amberSweep) {
        const sweepT = smoothstep(0.774, 0.794, p);
        amberSweep.style.transform = `scaleX(${sweepT.toFixed(3)})`;
      }

      const bAlpha = bandEnvelope(p, 0.816, 0.826, 0.906, 0.916);
      if (beatB) {
        beatB.style.opacity = bAlpha.toFixed(3);
        beatB.style.transform = `translate3d(0, ${((1 - bAlpha) * 14).toFixed(1)}px, 0)`;
      }
      if (line1) {
        const l1In = smoothstep(0.816, 0.830, p);
        const dimT = smoothstep(0.862, 0.880, p);
        const l1Opacity = l1In * (1 - 0.56 * dimT);
        line1.style.opacity = l1Opacity.toFixed(3);
        line1.style.transform = `translate3d(0, ${((1 - l1In) * 14).toFixed(1)}px, 0)`;
      }
      if (line2) {
        const l2In = smoothstep(0.864, 0.878, p);
        line2.style.opacity = l2In.toFixed(3);
        line2.style.transform = `translate3d(0, ${((1 - l2In) * 16).toFixed(1)}px, 0)`;
      }
    }

    // Beat 17 (0.925): Animated 8-State Master Hardware FSM (from 12_master_fsm_diagram.png)
    const fsmAlpha = bandEnvelope(p, 0.906, 0.916, 0.936, 0.945);
    setPanel(hudFsm, fsmAlpha, (1 - fsmAlpha) * 10);
    if (fsmAlpha > 0) {
      const activeCycle = Math.floor(time * 0.9) % 8;
      for (const node of fsmNodes) {
        const idx = parseInt(node.dataset.node || '-1', 10);
        node.classList.toggle('is-active', idx === activeCycle);
      }
      for (const pkt of fsmPackets) {
        if (!pkt.pathEl || pkt.length <= 0) continue;
        const t = (pkt.offset + time * pkt.speed) % 1;
        const pt = pkt.pathEl.getPointAtLength(t * pkt.length);
        pkt.el.setAttribute('cx', pt.x.toFixed(1));
        pkt.el.setAttribute('cy', pt.y.toFixed(1));
      }
    }

    // Beat 18 (0.960): Animated Hierarchical Top-Level Verilog Block Module Diagram
    const archAlpha = bandEnvelope(p, 0.943, 0.952, 0.972, 0.980);
    setPanel(hudArch, archAlpha, (1 - archAlpha) * 10);
    if (archAlpha > 0) {
      const activeStage = Math.floor(time * 1.1) % 10;
      for (const node of archNodes) {
        const idx = parseInt(node.dataset.arch || '-1', 10);
        node.classList.toggle('is-active', idx === activeStage);
      }
      for (const pkt of archPackets) {
        if (!pkt.pathEl || pkt.length <= 0) continue;
        const t = (pkt.offset + time * pkt.speed) % 1;
        const pt = pkt.pathEl.getPointAtLength(t * pkt.length);
        pkt.el.setAttribute('cx', pt.x.toFixed(1));
        pkt.el.setAttribute('cy', pt.y.toFixed(1));
      }
    }

    // Beat 19 (0.990): Live Signal Preview + Big 112x112 Frameless Dwarf Mascot
    const portalAlpha = smoothstep(0.978, 0.986, p);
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
