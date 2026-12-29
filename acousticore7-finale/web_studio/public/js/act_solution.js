// AcoustiCore-7 /intro — 16-Beat Overlays, Detailed Master Hardware FSM, Swiss/Retro-Pixel Waveform & Core-7 Mascot

const BEAT_STOPS = [
  0.02, 0.09, 0.15, 0.22,
  0.28, 0.34, 0.40, 0.47,
  0.54, 0.61, 0.67, 0.73,
  0.79, 0.85, 0.91, 0.97,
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

// 4-frame procedural 16x16 Core-7 pixel sentinel sprite (cyan / amber / dark chassis)
const MASCOT_PALETTE = {
  '.': null,
  'd': '#0c1522', // dark bezel
  's': '#1f334a', // steel body
  'l': '#38bdf8', // cyan visor / LED
  'w': '#f4f6f9', // highlight
  'a': '#f59e0b', // amber sensor / antenna
  'g': '#22c55e', // healthy core dot
  'k': '#07090d', // deep screen
};

const MASCOT_FRAMES = [
  [
    '.......a........',
    '.......d........',
    '....dddddddd....',
    '...dssssssssd...',
    '..dsddddddddsd..',
    '..dsdklkklkdsd..',
    '..dsdkwkkwkdsd..',
    '..dsddddddddsd..',
    '...dssgsssgsd...',
    '..ddssllllssdd..',
    '.dssdsddddsdssd.',
    '.ds.dssssssd.sd.',
    '....dssssssd....',
    '....dss..ssd....',
    '...ddds..sddd...',
    '................',
  ],
  [
    '................',
    '.......w........',
    '.......d........',
    '....dddddddd....',
    '...dssssssssd...',
    '..dsddddddddsd..',
    '..dsdklkklkdsd..',
    '..dsdklkklkdsd..',
    '..dsddddddddsd..',
    '...dssgsssgsd...',
    '.dssdsllllsdssd.',
    '.ds.dsddddsd.sd.',
    '....dssssssd....',
    '....dss..ssd....',
    '...ddds..sddd...',
    '................',
  ],
  [
    '.......a........',
    '.......d........',
    '....dddddddd....',
    '...dssssssssd...',
    '..dsddddddddsd..',
    '..dsdklkklkdsd..',
    '..dsdwkklwkdsd..',
    '..dsddddddddsd..',
    '...dssasssasd...',
    '..ddssllllssdd..',
    '.ds.dsddddsd.sd.',
    '.dssdsddddsdssd.',
    '....dssssssd....',
    '...dss....ssd...',
    '..ddds....sddd..',
    '................',
  ],
  [
    '.......l........',
    '.......d........',
    '....dddddddd....',
    '...dssssssssd...',
    '..dsddddddddsd..',
    '..dsdkkkkkkdsd..',
    '..dsdklkklkdsd..',
    '..dsddddddddsd..',
    '...dssgsssgsd...',
    '.dssdsalllasdsd.',
    '..dddsddddsddd..',
    '....dssssssd....',
    '....dssssssd....',
    '....dss..ssd....',
    '...ddds..sddd...',
    '................',
  ],
];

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

  const waveCanvas = document.getElementById('waveform-canvas');
  const fftCanvas = document.getElementById('fft-canvas');
  const mascotCanvas = document.getElementById('core7-mascot');
  const waveCtx = waveCanvas?.getContext('2d');
  const fftCtx = fftCanvas?.getContext('2d');
  const mascotCtx = mascotCanvas?.getContext('2d');
  if (mascotCtx) mascotCtx.imageSmoothingEnabled = false;

  // Clickable 16-beat dot navigation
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

  function drawMascot(time) {
    if (!mascotCtx || !mascotCanvas) return;
    const frameIdx = Math.floor(time * 5.2) % MASCOT_FRAMES.length;
    const grid = MASCOT_FRAMES[frameIdx];
    mascotCtx.clearRect(0, 0, 16, 16);
    for (let y = 0; y < 16; y++) {
      const row = grid[y];
      for (let x = 0; x < 16; x++) {
        const hex = MASCOT_PALETTE[row[x]];
        if (!hex) continue;
        mascotCtx.fillStyle = hex;
        mascotCtx.fillRect(x, y, 1, 1);
      }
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
      const base = Math.sin(u * Math.PI * 10 - time * 4.8) * 18;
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
        const base = Math.sin(u * Math.PI * 10 - time * 4.8) * 18;
        const pulse = Math.exp(-Math.pow((u - burstCenter) * 11, 2));
        const spike = pulse * Math.sin(u * Math.PI * 92 - time * 22) * 36 * faultMix;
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
    const thY = h - 68;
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
      const baseFloor = 14 + Math.sin(i * 0.9 + time * 1.4) * 4;
      const fund = Math.exp(-Math.pow((u - 0.17) * 18, 2)) * 50;
      const healthyH = Math.max(4, baseFloor + fund);

      fftCtx.fillStyle = 'rgba(56,189,248,0.62)';
      fftCtx.fillRect(i * bw + 1, h - healthyH, bw - 2, healthyH);

      // Masked 500 Hz notch indicator band (subtle hatched grey-blue)
      if (i >= 18 && i <= 21) {
        fftCtx.fillStyle = 'rgba(244,246,249,0.08)';
        fftCtx.fillRect(i * bw, 0, bw, h);
      }

      // Emerging bearing peak around bin ~0.62
      const peak = Math.exp(-Math.pow((u - 0.62) * 16, 2)) * 88 * faultMix;
      const sideband = Math.exp(-Math.pow((u - 0.78) * 20, 2)) * 38 * faultMix;
      const anomaly = (peak + sideband) * (0.92 + 0.08 * Math.sin(time * 9 + i));
      if (anomaly > 2) {
        fftCtx.fillStyle = anomaly > 46 ? 'rgba(239,68,68,0.92)' : 'rgba(245,158,11,0.92)';
        fftCtx.fillRect(i * bw + 1, h - healthyH - anomaly, bw - 2, anomaly);
      }
    }
  }

  function setHudOverlay(/* actId, localP */) {
    // Deterministic beat ownership lives exclusively in update(p, dt, time).
  }

  function update(p, _dt, time = 0) {
    updateDots(p);

    // Solid obsidian scrim starts cleanly at p >= 0.76 (ZERO 3D bleed behind Beats 13-16)
    if (obsidianScrim) {
      const scrimAlpha = smoothstep(0.755, 0.768, p);
      obsidianScrim.style.opacity = scrimAlpha.toFixed(4);
    }

    // Beat 3 (p ~ 0.15): F1 Monogram + Specular Sweep
    const f1Alpha = bandEnvelope(p, 0.115, 0.135, 0.175, 0.195);
    setPanel(hudF1, f1Alpha, (1 - f1Alpha) * 16);
    if (f1SweepBar && f1Alpha > 0) {
      const local = clamp01((p - 0.115) / 0.08);
      f1SweepBar.setAttribute('x', (-160 + local * 540).toFixed(1));
    }

    // Beat 7 (0.38-0.44): Car CAD Blueprint Callout
    const carBpAlpha = bandEnvelope(p, 0.37, 0.386, 0.422, 0.44);
    setPanel(hudCarBp, carBpAlpha, (1 - carBpAlpha) * 10);

    // Beat 8 (0.44-0.51): Bearing Zoom Callout
    const bearingAlpha = bandEnvelope(p, 0.44, 0.456, 0.494, 0.512);
    setPanel(hudBearing, bearingAlpha, (1 - bearingAlpha) * 10);

    // Beat 11 (0.65-0.70): Turbofan CAD Blueprint Callout
    const jetBpAlpha = bandEnvelope(p, 0.642, 0.656, 0.688, 0.704);
    setPanel(hudJetBp, jetBpAlpha, (1 - jetBpAlpha) * 10);

    // Beat 12 (0.70-0.76): Fan Blade Micro-Fatigue Crack Callout
    const bladeAlpha = bandEnvelope(p, 0.704, 0.718, 0.746, 0.76);
    setPanel(hudBlade, bladeAlpha, (1 - bladeAlpha) * 10);

    // Beat 13 (0.76-0.82) & Beat 14 (0.82-0.88): Kinetic Typography Pivot
    const kineticAlpha = bandEnvelope(p, 0.76, 0.774, 0.87, 0.884);
    setPanel(hudKinetic, kineticAlpha);
    if (kineticAlpha > 0) {
      const aAlpha = bandEnvelope(p, 0.76, 0.774, 0.808, 0.822);
      const bAlpha = bandEnvelope(p, 0.818, 0.832, 0.87, 0.884);
      if (beatA) {
        beatA.style.opacity = aAlpha.toFixed(3);
        beatA.style.transform = `translate3d(0, ${((1 - aAlpha) * 20).toFixed(1)}px, 0)`;
      }
      if (amberSweep) {
        const sweepT = smoothstep(0.772, 0.794, p);
        amberSweep.style.transform = `scaleX(${sweepT.toFixed(3)})`;
      }
      if (beatB) {
        beatB.style.opacity = bAlpha.toFixed(3);
        beatB.style.transform = `translate3d(0, ${((1 - bAlpha) * 18).toFixed(1)}px, 0)`;
      }
      if (line1) {
        const l1 = smoothstep(0.818, 0.834, p);
        line1.style.opacity = l1.toFixed(3);
        line1.style.transform = `translate3d(0, ${((1 - l1) * 14).toFixed(1)}px, 0)`;
      }
      if (line2) {
        const l2 = smoothstep(0.828, 0.844, p);
        line2.style.opacity = l2.toFixed(3);
        line2.style.transform = `translate3d(0, ${((1 - l2) * 16).toFixed(1)}px, 0)`;
      }
    }

    // Beat 15 (0.88-0.94): Detailed Master Hardware FSM Model
    const fsmAlpha = bandEnvelope(p, 0.878, 0.892, 0.93, 0.944);
    setPanel(hudFsm, fsmAlpha, (1 - fsmAlpha) * 10);
    if (fsmAlpha > 0) {
      // Cycle subtle active highlight across real hardware states while keeping all legible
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

    // Beat 16 (0.94-1.00): Swiss / Retro-Pixel / HUD Waveform + FFT + Animated Pixel Mascot
    const portalAlpha = smoothstep(0.938, 0.956, p);
    setPanel(hudPortal, portalAlpha, (1 - portalAlpha) * 14);
    if (portalAlpha > 0) {
      const faultMix = clamp01(0.58 + 0.36 * Math.sin(time * 0.9));
      drawWaveform(time, faultMix);
      drawFFT(time, faultMix);
      drawMascot(time);

      const litCount = 1 + (Math.floor(time * 2.2) % 8);
      for (let i = 0; i < pbarCells.length; i++) {
        const on = i < litCount;
        pbarCells[i].classList.toggle('is-on', on && litCount < 8);
        pbarCells[i].classList.toggle('is-lock', on && litCount === 8);
      }
    }
  }

  return { update, setHudOverlay };
}
