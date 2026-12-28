// AcoustiCore-7 /intro — Acts 7–8 Kinetic Typography, Animated FSM Flow & Waveform/FFT Portal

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
  if (yPx !== 0) {
    el.style.transform = `translate3d(0, ${yPx.toFixed(2)}px, 0)`;
  } else {
    el.style.transform = '';
  }
}

export function createActSolution(/* ctx */) {
  const hudF1 = document.getElementById('hud-f1');
  const f1SweepBar = document.getElementById('f1-sweep-bar');
  const hudBearing = document.getElementById('hud-bearing');
  const hudBlade = document.getElementById('hud-blade');
  const hudKinetic = document.getElementById('hud-kinetic');
  const beatA = hudKinetic?.querySelector('.kinetic-beat-a');
  const amberSweep = hudKinetic?.querySelector('.amber-sweep');
  const beatB = hudKinetic?.querySelector('.kinetic-beat-b');
  const line1 = hudKinetic?.querySelector('.kinetic-line-1');
  const line2 = hudKinetic?.querySelector('.kinetic-line-2');
  const hudFsm = document.getElementById('hud-fsm');
  const fsmNodes = Array.from(document.querySelectorAll('.fsm-node'));
  const fsmPackets = Array.from(document.querySelectorAll('.fsm-packet'));
  const hudPortal = document.getElementById('hud-portal');
  const pbarCells = Array.from(document.querySelectorAll('.pbar-cell'));
  const actDots = Array.from(document.querySelectorAll('.act-dot'));

  const waveCanvas = document.getElementById('waveform-canvas');
  const fftCanvas = document.getElementById('fft-canvas');
  const waveCtx = waveCanvas?.getContext('2d');
  const fftCtx = fftCanvas?.getContext('2d');

  // Clickable act-dot navigation
  for (const dot of actDots) {
    dot.addEventListener('click', () => {
      const stop = parseFloat(dot.dataset.stop || '0');
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      window.scrollTo({ top: stop * maxScroll, behavior: 'smooth' });
    });
  }

  function updateDots(p) {
    let activeIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < actDots.length; i++) {
      const stop = parseFloat(actDots[i].dataset.stop || '0');
      const d = Math.abs(p - stop);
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

    // Subtle baseline grid
    waveCtx.strokeStyle = 'rgba(244,246,250,0.08)';
    waveCtx.lineWidth = 1;
    waveCtx.beginPath();
    waveCtx.moveTo(0, h / 2);
    waveCtx.lineTo(w, h / 2);
    waveCtx.stroke();

    // Healthy baseline wave (cyan)
    waveCtx.strokeStyle = 'rgba(56,189,248,0.85)';
    waveCtx.lineWidth = 1.6;
    waveCtx.beginPath();
    for (let x = 0; x <= w; x += 2) {
      const u = x / w;
      const base = Math.sin(u * Math.PI * 10 - time * 5.0) * 18;
      const harm = Math.sin(u * Math.PI * 22 - time * 7.2) * 5;
      const y = h / 2 + base + harm;
      if (x === 0) waveCtx.moveTo(x, y);
      else waveCtx.lineTo(x, y);
    }
    waveCtx.stroke();

    // Bearing fault burst overlay (amber)
    if (faultMix > 0.02) {
      waveCtx.strokeStyle = `rgba(245,158,11,${(0.95 * faultMix).toFixed(3)})`;
      waveCtx.lineWidth = 1.9;
      waveCtx.beginPath();
      for (let x = 0; x <= w; x += 2) {
        const u = x / w;
        const base = Math.sin(u * Math.PI * 10 - time * 5.0) * 18;
        const pulse = Math.exp(-Math.pow((u - ((time * 0.42) % 1)) * 12, 2));
        const spike = pulse * Math.sin(u * Math.PI * 96 - time * 24) * 34 * faultMix;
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

    // Subtle horizontal grid
    fftCtx.strokeStyle = 'rgba(244,246,250,0.08)';
    fftCtx.lineWidth = 1;
    for (let g = 1; g <= 3; g++) {
      const gy = (h / 4) * g;
      fftCtx.beginPath();
      fftCtx.moveTo(0, gy);
      fftCtx.lineTo(w, gy);
      fftCtx.stroke();
    }

    const bins = 64;
    const bw = w / bins;
    for (let i = 0; i < bins; i++) {
      const u = i / bins;
      const baseFloor = 14 + Math.sin(i * 0.9 + time * 1.4) * 4;
      const fund = Math.exp(-Math.pow((u - 0.18) * 18, 2)) * 52;
      const healthyH = Math.max(4, baseFloor + fund);

      fftCtx.fillStyle = 'rgba(56,189,248,0.55)';
      fftCtx.fillRect(i * bw + 1, h - healthyH, bw - 2, healthyH);

      // Emerging bearing peak around bin ~0.62
      const peak = Math.exp(-Math.pow((u - 0.62) * 16, 2)) * 96 * faultMix;
      const sideband = Math.exp(-Math.pow((u - 0.78) * 20, 2)) * 42 * faultMix;
      const anomaly = (peak + sideband) * (0.92 + 0.08 * Math.sin(time * 9 + i));
      if (anomaly > 2) {
        fftCtx.fillStyle = 'rgba(245,158,11,0.92)';
        fftCtx.fillRect(i * bw + 1, h - healthyH - anomaly, bw - 2, anomaly);
      }
    }
  }

  function setHudOverlay(/* actId, localP */) {
    // Kept as a hook for intro_engine.js; primary deterministic drive happens in update(p, dt, time).
  }

  function update(p, _dt, time = 0) {
    updateDots(p);

    // 1. Act 2 F1 Overlay (p = 0.14 .. 0.22)
    const f1Alpha = bandEnvelope(p, 0.14, 0.16, 0.20, 0.22);
    setPanel(hudF1, f1Alpha, (1 - f1Alpha) * 18);
    if (f1SweepBar && f1Alpha > 0) {
      const local = clamp01((p - 0.14) / 0.08);
      const sx = -160 + local * 540;
      f1SweepBar.setAttribute('x', sx.toFixed(1));
    }

    // 2. Act 4 Bearing Callout (p = 0.42 .. 0.52)
    const bearingAlpha = bandEnvelope(p, 0.42, 0.44, 0.50, 0.52);
    setPanel(hudBearing, bearingAlpha, (1 - bearingAlpha) * 12);

    // 3. Act 6 Rotor Blade Callout (p = 0.70 .. 0.77)
    const bladeAlpha = bandEnvelope(p, 0.70, 0.72, 0.755, 0.77);
    setPanel(hudBlade, bladeAlpha, (1 - bladeAlpha) * 12);

    // 4. Act 7 Kinetic Typography Pivot (p = 0.76 .. 0.85)
    const kineticAlpha = bandEnvelope(p, 0.76, 0.77, 0.838, 0.852);
    setPanel(hudKinetic, kineticAlpha);
    if (kineticAlpha > 0) {
      const aAlpha = bandEnvelope(p, 0.76, 0.772, 0.806, 0.818);
      const bAlpha = bandEnvelope(p, 0.812, 0.822, 0.84, 0.852);
      if (beatA) {
        beatA.style.opacity = aAlpha.toFixed(3);
        beatA.style.transform = `translate3d(0, ${((1 - aAlpha) * 26).toFixed(1)}px, 0)`;
      }
      if (amberSweep) {
        const sweepT = smoothstep(0.768, 0.798, p);
        amberSweep.style.transform = `scaleX(${sweepT.toFixed(3)})`;
      }
      if (beatB) {
        beatB.style.opacity = bAlpha.toFixed(3);
        beatB.style.transform = `translate3d(0, ${((1 - bAlpha) * 20).toFixed(1)}px, 0)`;
      }
      if (line1) {
        const l1 = smoothstep(0.812, 0.824, p);
        line1.style.opacity = l1.toFixed(3);
        line1.style.transform = `translate3d(0, ${((1 - l1) * 16).toFixed(1)}px, 0)`;
      }
      if (line2) {
        const l2 = smoothstep(0.822, 0.835, p);
        line2.style.opacity = l2.toFixed(3);
        line2.style.transform = `translate3d(0, ${((1 - l2) * 18).toFixed(1)}px, 0)`;
      }
    }

    // 5. Act 8A Animated 3-Layer FSM Flow (p = 0.85 .. 0.93)
    const fsmAlpha = bandEnvelope(p, 0.848, 0.862, 0.915, 0.932);
    setPanel(hudFsm, fsmAlpha);
    if (fsmAlpha > 0) {
      const local = clamp01((p - 0.85) / 0.08);
      for (let i = 0; i < fsmNodes.length; i++) {
        fsmNodes[i].classList.toggle('is-lit', local >= i * 0.17);
      }
      const edgeStarts = [202, 432, 662, 892];
      for (let i = 0; i < fsmPackets.length; i++) {
        const packetT = (time * 1.15 + i * 0.25) % 1;
        const cx = edgeStarts[i] + packetT * 46;
        fsmPackets[i].setAttribute('cx', cx.toFixed(1));
        fsmPackets[i].style.opacity = local >= i * 0.17 ? '1' : '0.18';
      }
    }

    // 6. Act 8B Live Waveform & FFT Portal (p = 0.925 .. 1.00)
    const portalAlpha = smoothstep(0.925, 0.945, p);
    setPanel(hudPortal, portalAlpha, (1 - portalAlpha) * 18);
    if (portalAlpha > 0) {
      const faultMix = clamp01(0.35 + 0.65 * Math.sin(time * 0.85) * 0.5 + 0.35);
      drawWaveform(time, faultMix);
      drawFFT(time, faultMix);

      const litCount = 1 + Math.floor(((time * 2.4) % 8));
      for (let i = 0; i < pbarCells.length; i++) {
        pbarCells[i].classList.toggle('is-on', i < litCount);
      }
    }
  }

  return { update, setHudOverlay };
}
