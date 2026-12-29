// Zero-asset procedural Web Audio SFX engine for AcoustiCore-7 /intro.
// Unlocks cleanly on first user gesture and safely no-ops if audio is unavailable.

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function createIntroSFX() {
  let ctx = null;
  let masterGain = null;
  let compressor = null;
  let noiseBuffer = null;
  let bedWindSource = null;
  let bedWindFilter = null;
  let bedWindGain = null;
  let bedHumOsc = null;
  let bedHumOsc2 = null;
  let bedHumFilter = null;
  let bedHumGain = null;
  let muted = false;
  let disposed = false;
  let unlocked = false;
  const timers = new Set();

  function syncMuteButton() {
    const btn = typeof document !== 'undefined' ? document.getElementById('btnMute') : null;
    if (!btn) return;
    btn.classList.toggle('is-muted', muted);
    btn.setAttribute('aria-pressed', String(muted));
    btn.setAttribute('data-muted', String(muted));
    btn.setAttribute('title', muted ? 'Unmute SFX (M)' : 'Mute SFX (M)');
  }

  function buildNoiseBuffer(ac) {
    const len = ac.sampleRate * 2;
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    // Soft pink-ish filtered noise via 3-pole accumulator
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = clamp((b0 + b1 + b2 + white * 0.08) * 1.6, -1, 1);
    }
    return buf;
  }

  function initGraph() {
    if (ctx || disposed) return ctx;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      ctx = new AudioCtx();
      compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.008;
      compressor.release.value = 0.16;

      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : 0.62;
      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);

      noiseBuffer = buildNoiseBuffer(ctx);

      // Continuous ambient wind bed (clouds, dive, high-altitude jet)
      bedWindSource = ctx.createBufferSource();
      bedWindSource.buffer = noiseBuffer;
      bedWindSource.loop = true;
      bedWindFilter = ctx.createBiquadFilter();
      bedWindFilter.type = 'bandpass';
      bedWindFilter.frequency.value = 420;
      bedWindFilter.Q.value = 0.7;
      bedWindGain = ctx.createGain();
      bedWindGain.gain.value = 0;
      bedWindSource.connect(bedWindFilter);
      bedWindFilter.connect(bedWindGain);
      bedWindGain.connect(compressor);
      bedWindSource.start();

      // Continuous tonal airframe / V6 / room-tone harmonic bed
      bedHumOsc = ctx.createOscillator();
      bedHumOsc.type = 'sawtooth';
      bedHumOsc.frequency.value = 92;
      bedHumOsc2 = ctx.createOscillator();
      bedHumOsc2.type = 'triangle';
      bedHumOsc2.frequency.value = 184;
      bedHumFilter = ctx.createBiquadFilter();
      bedHumFilter.type = 'lowpass';
      bedHumFilter.frequency.value = 260;
      bedHumFilter.Q.value = 1.6;
      bedHumGain = ctx.createGain();
      bedHumGain.gain.value = 0;
      bedHumOsc.connect(bedHumFilter);
      bedHumOsc2.connect(bedHumFilter);
      bedHumFilter.connect(bedHumGain);
      bedHumGain.connect(compressor);
      bedHumOsc.start();
      bedHumOsc2.start();
    } catch {
      ctx = null;
    }
    return ctx;
  }

  function unlock() {
    if (disposed) return;
    const ac = initGraph();
    if (!ac) return;
    if (ac.state === 'suspended') {
      ac.resume().catch(() => {});
    }
    unlocked = true;
    syncMuteButton();
  }

  function setMuted(next) {
    muted = Boolean(next);
    if (ctx && masterGain) {
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.62, ctx.currentTime, 0.04);
    }
    syncMuteButton();
    return muted;
  }

  function toggleMute() {
    if (!ctx) unlock();
    return setMuted(!muted);
  }

  function isMuted() {
    return muted;
  }

  function schedule(ms, fn) {
    if (disposed) return;
    const id = setTimeout(() => {
      timers.delete(id);
      if (!disposed) fn();
    }, ms);
    timers.add(id);
  }

  // Helper: quick filtered noise burst / sweep
  function playNoise({ start = 0, dur = 0.6, gain = 0.14, freqStart = 800, freqEnd = 300, type = 'bandpass', q = 1.4, attack = 0.03 } = {}) {
    if (!ctx || !noiseBuffer || !compressor) return;
    const t0 = ctx.currentTime + start;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;

    const filt = ctx.createBiquadFilter();
    filt.type = type;
    filt.Q.value = q;
    filt.frequency.setValueAtTime(Math.max(40, freqStart), t0);
    filt.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), t0 + Math.max(dur, 0.04));

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + Math.min(attack, dur * 0.45));
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    src.connect(filt);
    filt.connect(env);
    env.connect(compressor);
    src.start(t0);
    src.stop(t0 + dur + 0.04);
  }

  // Helper: shaped oscillator tone / chirp / swell
  function playTone({ start = 0, dur = 0.4, freqStart = 440, freqEnd = 440, type = 'sine', gain = 0.12, attack = 0.01, q = 0 } = {}) {
    if (!ctx || !compressor) return;
    const t0 = ctx.currentTime + start;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freqStart), t0);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + Math.max(dur, 0.02));
    }

    let outNode = osc;
    if (q > 0) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(Math.max(40, freqStart), t0);
      bp.Q.value = q;
      osc.connect(bp);
      outNode = bp;
    }

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(gain, t0 + Math.min(attack, dur * 0.45));
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    outNode.connect(env);
    env.connect(compressor);
    osc.start(t0);
    osc.stop(t0 + dur + 0.04);
  }

  function setActBed(p) {
    if (!ctx || !unlocked || disposed || !bedWindGain || !bedHumGain) return;
    const t = ctx.currentTime;
    const v = clamp(Number(p) || 0, 0, 1);

    let windLvl = 0.0;
    let windFreq = 420;
    let humLvl = 0.0;
    let humFreq = 90;
    let humCutoff = 260;

    if (v < 0.14) {
      // Beats 1-2: Golden-hour high-altitude wind rush
      windLvl = 0.11;
      windFreq = 480 + v * 1200;
      humLvl = 0.018;
      humFreq = 64;
      humCutoff = 160;
    } else if (v < 0.37) {
      // Beats 3-6: Sepang race track distant V6 drone + aero rush
      const raceAmt = v > 0.19 && v < 0.33 ? 1.0 : 0.4;
      windLvl = 0.045 * raceAmt;
      windFreq = 620;
      humLvl = 0.048 * raceAmt;
      humFreq = v > 0.32 ? 128 : 168 + Math.sin(v * 35) * 18;
      humCutoff = v > 0.32 ? 320 : 540;
    } else if (v < 0.51) {
      // Beats 7-8: Clean quiet CAD blueprint room tone
      windLvl = 0.008;
      windFreq = 980;
      humLvl = 0.022;
      humFreq = 72;
      humCutoff = 180;
    } else if (v < 0.64) {
      // Beats 9-10: Airborne jet wind + twin-turbofan spool bed
      windLvl = 0.095;
      windFreq = 560;
      humLvl = 0.05;
      humFreq = v < 0.58 ? 112 : 94;
      humCutoff = 440;
    } else if (v < 0.77) {
      // Beats 11-12: Quiet nacelle inspection hum
      windLvl = 0.016;
      windFreq = 760;
      humLvl = 0.028;
      humFreq = 82;
      humCutoff = 220;
    } else {
      // Beats 13-16: Obsidian studio near-silence
      windLvl = 0.0;
      humLvl = 0.008;
      humFreq = 55;
      humCutoff = 130;
    }

    bedWindGain.gain.setTargetAtTime(windLvl, t, 0.25);
    bedWindFilter.frequency.setTargetAtTime(windFreq, t, 0.25);
    bedHumGain.gain.setTargetAtTime(humLvl, t, 0.25);
    bedHumOsc.frequency.setTargetAtTime(humFreq, t, 0.25);
    bedHumOsc2.frequency.setTargetAtTime(humFreq * 2.005, t, 0.25);
    bedHumFilter.frequency.setTargetAtTime(humCutoff, t, 0.25);
  }

  function playBeatCue(beatIdx) {
    if (disposed || muted) return;
    if (!ctx) return; // only play after user gesture unlocked AudioContext
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    switch (beatIdx) {
      case 0: // Beat 1: Clouds wind swell
        playNoise({ dur: 1.5, gain: 0.14, freqStart: 320, freqEnd: 780, q: 0.65, attack: 0.4 });
        break;

      case 1: // Beat 2: Dive through clouds
        playNoise({ dur: 1.35, gain: 0.18, freqStart: 1200, freqEnd: 240, q: 0.9, attack: 0.12 });
        playTone({ dur: 1.1, freqStart: 130, freqEnd: 62, type: 'triangle', gain: 0.09, attack: 0.08 });
        break;

      case 2: // Beat 3: F1 logo bass swell + metallic glint
        playTone({ dur: 1.4, freqStart: 55, freqEnd: 48, type: 'sine', gain: 0.24, attack: 0.18 });
        playTone({ start: 0.06, dur: 0.95, freqStart: 110, freqEnd: 110, type: 'triangle', gain: 0.07, attack: 0.12 });
        playTone({ start: 0.22, dur: 0.65, freqStart: 1320, freqEnd: 1180, type: 'sine', gain: 0.032, attack: 0.02 });
        break;

      case 3: // Beat 4: V6 harmonic whine + subtle Doppler pass
        playTone({ dur: 1.15, freqStart: 390, freqEnd: 265, type: 'sawtooth', gain: 0.065, attack: 0.14, q: 2.2 });
        playTone({ dur: 1.15, freqStart: 780, freqEnd: 530, type: 'triangle', gain: 0.04, attack: 0.16, q: 2.8 });
        playNoise({ dur: 0.95, gain: 0.09, freqStart: 1100, freqEnd: 380, q: 1.2, attack: 0.1 });
        break;

      case 4: // Beat 5: Twin apex drift tire screech + V6 bark
        playNoise({ dur: 1.1, gain: 0.12, freqStart: 1850, freqEnd: 1420, type: 'bandpass', q: 5.5, attack: 0.08 });
        playNoise({ start: 0.18, dur: 0.95, gain: 0.085, freqStart: 2250, freqEnd: 1620, type: 'bandpass', q: 6.2, attack: 0.09 });
        playTone({ dur: 0.85, freqStart: 310, freqEnd: 440, type: 'sawtooth', gain: 0.055, attack: 0.08, q: 2.0 });
        break;

      case 5: // Beat 6: Engine blowout pop + turbo wind-down + rival Doppler pass
        playTone({ dur: 0.24, freqStart: 155, freqEnd: 38, type: 'sine', gain: 0.24, attack: 0.006 });
        playNoise({ dur: 0.55, gain: 0.2, freqStart: 620, freqEnd: 160, type: 'lowpass', q: 1.1, attack: 0.01 });
        playTone({ start: 0.08, dur: 1.2, freqStart: 980, freqEnd: 210, type: 'triangle', gain: 0.045, attack: 0.04 });
        // Rival Doppler whoosh past
        playTone({ start: 0.42, dur: 0.72, freqStart: 610, freqEnd: 270, type: 'sawtooth', gain: 0.05, attack: 0.12, q: 2.5 });
        playNoise({ start: 0.42, dur: 0.68, gain: 0.09, freqStart: 1400, freqEnd: 340, q: 1.4, attack: 0.1 });
        break;

      case 6: // Beat 7: Car CAD blueprint chime
        playTone({ dur: 0.55, freqStart: 660, freqEnd: 660, type: 'sine', gain: 0.065, attack: 0.015 });
        playTone({ start: 0.08, dur: 0.75, freqStart: 990, freqEnd: 990, type: 'sine', gain: 0.04, attack: 0.02 });
        playNoise({ dur: 0.4, gain: 0.035, freqStart: 2400, freqEnd: 900, q: 3.0, attack: 0.02 });
        break;

      case 7: // Beat 8: Metallic bearing-wear rhythmic tick sequence
        for (let i = 0; i < 4; i++) {
          const offset = i * 0.24;
          playTone({ start: offset, dur: 0.065, freqStart: 2240 + (i % 2) * 180, freqEnd: 1480, type: 'triangle', gain: 0.075, attack: 0.002, q: 6.5 });
          playTone({ start: offset, dur: 0.09, freqStart: 420, freqEnd: 180, type: 'sine', gain: 0.055, attack: 0.003 });
        }
        break;

      case 8: // Beat 9: Twin-turbofan spool + airborne breeze
        playTone({ dur: 1.5, freqStart: 190, freqEnd: 460, type: 'triangle', gain: 0.05, attack: 0.35, q: 2.4 });
        playTone({ dur: 1.5, freqStart: 382, freqEnd: 924, type: 'sine', gain: 0.03, attack: 0.38 });
        playNoise({ dur: 1.4, gain: 0.14, freqStart: 420, freqEnd: 860, q: 0.75, attack: 0.28 });
        break;

      case 9: // Beat 10: Slow runway landing tire chirp + soft reverse-thrust breath
        playNoise({ start: 0.35, dur: 0.16, gain: 0.14, freqStart: 2150, freqEnd: 1450, type: 'bandpass', q: 5.8, attack: 0.008 });
        playNoise({ start: 0.52, dur: 0.14, gain: 0.11, freqStart: 1920, freqEnd: 1280, type: 'bandpass', q: 5.0, attack: 0.01 });
        playNoise({ start: 0.62, dur: 1.15, gain: 0.11, freqStart: 540, freqEnd: 220, type: 'lowpass', q: 0.9, attack: 0.15 });
        break;

      case 10: // Beat 11: Plane CAD blueprint scan ping
        playTone({ dur: 0.6, freqStart: 528, freqEnd: 528, type: 'sine', gain: 0.065, attack: 0.015 });
        playTone({ start: 0.09, dur: 0.85, freqStart: 792, freqEnd: 792, type: 'sine', gain: 0.038, attack: 0.025 });
        break;

      case 11: // Beat 12: High-Q titanium blade crack ping
        playTone({ dur: 0.9, freqStart: 2740, freqEnd: 2680, type: 'sine', gain: 0.075, attack: 0.002 });
        playTone({ dur: 0.55, freqStart: 4120, freqEnd: 3980, type: 'sine', gain: 0.032, attack: 0.002 });
        schedule(460, () => {
          playTone({ dur: 0.55, freqStart: 2740, freqEnd: 2700, type: 'sine', gain: 0.045, attack: 0.002 });
        });
        break;

      case 12: // Beat 13: Sentence 1 — crisp UI step tick + warm glass resonance
        playTone({ dur: 0.04, freqStart: 920, freqEnd: 620, type: 'triangle', gain: 0.05, attack: 0.002 });
        playTone({ start: 0.03, dur: 0.75, freqStart: 220, freqEnd: 220, type: 'sine', gain: 0.055, attack: 0.06 });
        break;

      case 13: // Beat 14: Sentence 2 — soft UI step tick + harmonic fifth
        playTone({ dur: 0.04, freqStart: 1040, freqEnd: 720, type: 'triangle', gain: 0.05, attack: 0.002 });
        playTone({ start: 0.03, dur: 0.65, freqStart: 330, freqEnd: 330, type: 'sine', gain: 0.042, attack: 0.05 });
        break;

      case 14: // Beat 15: Detailed Master FSM — subtle digital relay triad
        playTone({ dur: 0.045, freqStart: 660, freqEnd: 660, type: 'square', gain: 0.022, attack: 0.002, q: 4.5 });
        playTone({ start: 0.09, dur: 0.045, freqStart: 880, freqEnd: 880, type: 'square', gain: 0.022, attack: 0.002, q: 4.5 });
        playTone({ start: 0.18, dur: 0.065, freqStart: 1175, freqEnd: 1175, type: 'sine', gain: 0.04, attack: 0.004 });
        break;

      case 15: // Beat 16: Swiss/pixel waveform + mascot — clean bright resolution chord
        playTone({ dur: 0.9, freqStart: 440, freqEnd: 440, type: 'sine', gain: 0.05, attack: 0.02 });
        playTone({ start: 0.05, dur: 0.95, freqStart: 554.37, freqEnd: 554.37, type: 'sine', gain: 0.042, attack: 0.02 });
        playTone({ start: 0.1, dur: 1.05, freqStart: 659.25, freqEnd: 659.25, type: 'sine', gain: 0.036, attack: 0.03 });
        break;

      default:
        playTone({ dur: 0.04, freqStart: 840, freqEnd: 600, type: 'triangle', gain: 0.045, attack: 0.002 });
        break;
    }
  }

  function dispose() {
    disposed = true;
    for (const id of timers) clearTimeout(id);
    timers.clear();
    try { bedWindSource?.stop(); } catch {}
    try { bedHumOsc?.stop(); } catch {}
    try { bedHumOsc2?.stop(); } catch {}
    try { ctx?.close(); } catch {}
    ctx = null;
    masterGain = null;
    compressor = null;
    bedWindSource = null;
    bedHumOsc = null;
    bedHumOsc2 = null;
  }

  syncMuteButton();

  return {
    unlock,
    toggleMute,
    isMuted,
    setActBed,
    playBeatCue,
    dispose,
  };
}
