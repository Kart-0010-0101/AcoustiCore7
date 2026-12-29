// AcoustiCore-7 — 24×24 pixel-art dwarf acoustic engineer mascot (6-frame sprite sheet)
// Modes: 'wave' | 'healthy' | 'learning' | 'fault'

const SIZE = 24;
const FRAMES = 6;
const MODES = ['healthy', 'learning', 'fault'];

const PALETTE = {
  K: '#090c12', // crisp pixel outline
  H: '#1f2937', // hard-hat dark slate
  h: '#374151', // hard-hat mid slate
  s: '#64748b', // hard-hat highlight
  A: '#b45309', // amber lamp bezel
  L: '#f59e0b', // amber lamp glow
  Y: '#fef08a', // amber lamp bright core
  F: '#e8b48e', // warm skin base
  f: '#f7d2b4', // skin highlight / nose
  e: '#c98f68', // cheek shade
  G: '#0f172a', // goggle frame
  C: '#38bdf8', // cyan goggle lens
  c: '#bae6fd', // cyan specular
  O: '#f59e0b', // amber scan lens
  o: '#fef08a', // amber scan core
  B: '#431f0e', // dwarf beard dark
  b: '#6e3315', // dwarf beard auburn
  r: '#9a4a1e', // dwarf beard highlight
  T: '#1e293b', // steel-slate tunic dark
  t: '#334155', // steel-slate tunic mid
  D: '#26201b', // belt leather
  M: '#f59e0b', // belt brass buckle
  P: '#111827', // boots dark
  p: '#334155', // boot cuff highlight
  R: '#ef4444', // alert crimson
  X: '#fecaca', // alert highlight
};

// Base 24×24 friendly dwarf acoustic engineer (centered x=11.5, rows 3..23)
const BASE_SPRITE = [
  '........................', // 0
  '........................', // 1
  '........................', // 2
  '........KKKKKKKK........', // 3
  '......KKHhsAAsHHKK......', // 4
  '.....KHhssLYYLsshhK.....', // 5
  '....KHHHhhAAAAhhHHHK....', // 6
  '....KhhhhhhhhhhhhhhK....', // 7
  '....KKHGGGGGGGGGGHKK....', // 8
  '.....KFGCCcGGCCcGFK.....', // 9
  '.....KFGGGGffGGGGFK.....', // 10
  '.....KBFeFFFFFFeFBK.....', // 11
  '.....KBBbrbFFbrbBBK.....', // 12
  '......KBbbrrrrbbBK......', // 13
  '......KBBbbrrbbBBK......', // 14
  '.....KTKBBbbbbBBKTK.....', // 15
  '....KttKTTKBBKTTKttK....', // 16
  '....KttKttTTTTttKttK....', // 17
  '....KFFKDDDDMMDDKFFK....', // 18
  '....KK.KttttttttK.KK....', // 19
  '.......KPPK..KPPK.......', // 20
  '.......KPpK..KPpK.......', // 21
  '......KPPpK..KpPPK......', // 22
  '......KKKKK..KKKKK......', // 23
];

// Compact 19-row body for 'fault' mode so crimson '!' sits clearly above the hard-hat
const FAULT_BODY = [
  '........KKKKKKKK........', // 5
  '......KKHhsAAsHHKK......', // 6
  '.....KHhssLYYLsshhK.....', // 7
  '....KHHHhhAAAAhhHHHK....', // 8
  '....KhhhhhhhhhhhhhhK....', // 9
  '....KKHGGGGGGGGGGHKK....', // 10
  '.....KFGCCcGGCCcGFK.....', // 11
  '.....KFGGGGffGGGGFK.....', // 12
  '.....KBFeFFFFFFeFBK.....', // 13
  '.....KBBbrbFFbrbBBK.....', // 14
  '......KBbbrrrrbbBK......', // 15
  '.....KTKBBbbbbBBKTK.....', // 16
  '....KttKTTKBBKTTKttK....', // 17
  '....KFFKDDDDMMDDKFFK....', // 18
  '....KK.KttttttttK.KK....', // 19
  '.......KPPK..KPPK.......', // 20
  '......KPPpK..KpPPK......', // 21
  '......KKKKK..KKKKK......', // 22
];

function drawGrid(ctx, ox, oy, rows, dy = 0, overrides = null) {
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    const py = oy + y + dy;
    if (py < oy || py >= oy + SIZE) continue;
    for (let x = 0; x < row.length; x++) {
      let ch = row[x];
      if (overrides) {
        const rep = overrides(x, y, ch);
        if (rep !== null) ch = rep;
      }
      const color = ch === '.' ? null : PALETTE[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(ox + x, py, 1, 1);
    }
  }
}

function px(ctx, ox, oy, x, y, color) {
  if (x < 0 || x >= SIZE || y < 0 || y >= SIZE) return;
  ctx.fillStyle = color;
  ctx.fillRect(ox + x, oy + y, 1, 1);
}

// Crisp floating pixel sound-wave arcs on the left side of the engineer
function drawSoundWaves(ctx, ox, oy, frame, mode, dy) {
  const colors = mode === 'learning'
    ? ['#f59e0b', '#fef08a', '#b45309']
    : mode === 'fault'
      ? ['#ef4444', '#fca5a5', '#991b1b']
      : ['#38bdf8', '#bae6fd', '#0369a1'];

  const phase = frame % 3;
  // Inner arc (x=2..3)
  const innerCol = phase === 0 ? colors[1] : phase === 1 ? colors[0] : colors[2];
  const outerCol = phase === 1 ? colors[1] : phase === 2 ? colors[0] : null;
  const baseY = 10 + Math.min(0, dy);

  px(ctx, ox, oy, 3, baseY - 1, innerCol);
  px(ctx, ox, oy, 2, baseY, innerCol);
  px(ctx, ox, oy, 2, baseY + 1, innerCol);
  px(ctx, ox, oy, 2, baseY + 2, innerCol);
  px(ctx, ox, oy, 3, baseY + 3, innerCol);

  if (outerCol) {
    px(ctx, ox, oy, 1, baseY - 2, outerCol);
    px(ctx, ox, oy, 0, baseY - 1, outerCol);
    px(ctx, ox, oy, 0, baseY, outerCol);
    px(ctx, ox, oy, 0, baseY + 1, outerCol);
    px(ctx, ox, oy, 0, baseY + 2, outerCol);
    px(ctx, ox, oy, 0, baseY + 3, outerCol);
    px(ctx, ox, oy, 1, baseY + 4, outerCol);
  }
}

// Raised right-side waving arm across 3 angles (viewer's right, cols 17..23)
function drawWaveArm(ctx, ox, oy, frame, dy) {
  const poses = [
    // 0: up-inward
    [
      [17, 15, 'K'], [18, 15, 't'], [19, 15, 'K'],
      [18, 14, 'K'], [19, 14, 't'], [20, 14, 'K'],
      [18, 13, 'K'], [19, 13, 't'], [20, 13, 'K'],
      [18, 12, 'K'], [19, 12, 'F'], [20, 12, 'K'],
      [17, 11, 'K'], [18, 11, 'f'], [19, 11, 'F'], [20, 11, 'K'],
      [18, 10, 'K'], [19, 10, 'F'], [20, 10, 'K'],
      [18, 9, 'K'], [19, 9, 'K'],
    ],
    // 1: upright-neutral
    [
      [17, 15, 'K'], [18, 15, 't'], [19, 15, 'K'],
      [18, 14, 'K'], [19, 14, 't'], [20, 14, 'K'],
      [19, 13, 'K'], [20, 13, 't'], [21, 13, 'K'],
      [19, 12, 'K'], [20, 12, 'F'], [21, 12, 'K'],
      [18, 11, 'K'], [19, 11, 'f'], [20, 11, 'F'], [21, 11, 'K'],
      [19, 10, 'K'], [20, 10, 'F'], [21, 10, 'K'],
      [19, 9, 'K'], [20, 9, 'K'],
    ],
    // 2: tilted-outward
    [
      [17, 15, 'K'], [18, 15, 't'], [19, 15, 'K'],
      [18, 14, 'K'], [19, 14, 't'], [20, 14, 'K'],
      [20, 13, 'K'], [21, 13, 't'], [22, 13, 'K'],
      [20, 12, 'K'], [21, 12, 'F'], [22, 12, 'K'],
      [19, 11, 'K'], [20, 11, 'f'], [21, 11, 'F'], [22, 11, 'F'], [23, 11, 'K'],
      [20, 10, 'K'], [21, 10, 'F'], [22, 10, 'K'],
      [21, 9, 'K'],
    ],
  ];
  const pose = poses[[0, 1, 2, 1, 0, 1][frame]];
  for (const [x, y, ch] of pose) {
    px(ctx, ox, oy, x, y + dy, PALETTE[ch]);
  }
}

// Raised alert arms for 'fault' mode
function drawFaultArms(ctx, ox, oy, frame, dy) {
  const lift = frame % 2 === 0 ? 0 : -1;
  const pixels = [
    // Right raised alert hand
    [18, 15, 'K'], [19, 15, 't'], [20, 15, 'K'],
    [19, 14, 'K'], [20, 14, 'F'], [21, 14, 'K'],
    [19, 13, 'K'], [20, 13, 'f'], [21, 13, 'K'],
    [20, 12, 'K'],
  ];
  for (const [x, y, ch] of pixels) {
    px(ctx, ox, oy, x, y + dy + lift, PALETTE[ch]);
  }
}

// Pulsing crimson '!' indicator directly above hard-hat in 'fault' mode
function drawAlertBang(ctx, ox, oy, frame, dy) {
  const bright = frame % 2 === 0;
  const c = bright ? PALETTE.R : '#b91c1c';
  const hi = bright ? PALETTE.X : PALETTE.R;
  const y0 = Math.max(0, 0 + (dy < 0 ? 0 : 0));
  // Dark outline halo
  for (let y = y0; y <= y0 + 4; y++) {
    px(ctx, ox, oy, 10, y, PALETTE.K);
    px(ctx, ox, oy, 13, y, PALETTE.K);
  }
  px(ctx, ox, oy, 11, y0, hi);
  px(ctx, ox, oy, 12, y0, c);
  px(ctx, ox, oy, 11, y0 + 1, c);
  px(ctx, ox, oy, 12, y0 + 1, c);
  px(ctx, ox, oy, 11, y0 + 2, PALETTE.K);
  px(ctx, ox, oy, 12, y0 + 2, PALETTE.K);
  px(ctx, ox, oy, 11, y0 + 3, hi);
  px(ctx, ox, oy, 12, y0 + 3, c);
  px(ctx, ox, oy, 11, y0 + 4, PALETTE.K);
  px(ctx, ox, oy, 12, y0 + 4, PALETTE.K);
}

// Build single offscreen 144×72 sprite sheet (6 frames × 3 mode rows)
let cachedSheet = null;
function getSpriteSheet() {
  if (cachedSheet) return cachedSheet;
  const sheet = document.createElement('canvas');
  sheet.width = SIZE * FRAMES;
  sheet.height = SIZE * MODES.length;
  const sctx = sheet.getContext('2d');
  sctx.imageSmoothingEnabled = false;

  // Row 0: healthy / wave
  for (let f = 0; f < FRAMES; f++) {
    const ox = f * SIZE;
    const oy = 0;
    const dy = (f === 1 || f === 2 || f === 4) ? -1 : 0; // gentle 1px breathing bob
    const blink = f === 4;

    drawGrid(sctx, ox, oy, BASE_SPRITE, dy, (x, y, ch) => {
      // Remove resting right arm so raised waving arm replaces it cleanly
      if (x >= 17 && y >= 15 && y <= 19) return '.';
      if (x === 16 && y === 15) return 'K';
      if (x === 16 && y === 16) return 'K';
      // Keep boots grounded on last row during gentle bob
      if (dy < 0 && y === 23) return null;
      // Periodic eye blink
      if (blink && y === 9 && x >= 8 && x <= 15 && (ch === 'C' || ch === 'c')) {
        return ch === 'c' ? 'F' : 'e';
      }
      // Subtle headlamp pulse
      if ((f === 2 || f === 5) && ch === 'Y') return 'L';
      return null;
    });
    // Anchor bottom sole line so character never appears to float during breathing bob
    if (dy < 0) {
      for (const bx of [6, 7, 8, 9, 10, 13, 14, 15, 16, 17]) {
        px(sctx, ox, oy, bx, 23, PALETTE.K);
      }
    }
    drawWaveArm(sctx, ox, oy, f, dy);
    drawSoundWaves(sctx, ox, oy, f, 'healthy', dy);
  }

  // Row 1: learning (amber scanning goggles + subtle nod)
  const scanCols = [8, 9, 10, 13, 14, 15];
  for (let f = 0; f < FRAMES; f++) {
    const ox = f * SIZE;
    const oy = SIZE;
    const dy = (f === 2 || f === 3) ? 0 : -1;
    const scanX = scanCols[f];

    drawGrid(sctx, ox, oy, BASE_SPRITE, dy, (x, y, ch) => {
      if (y === 9 && (ch === 'C' || ch === 'c')) {
        if (x === scanX) return 'o';
        if (Math.abs(x - scanX) === 1) return 'O';
        return 'A';
      }
      if (ch === 'L' || ch === 'Y') return f % 2 === 0 ? 'Y' : 'L';
      return null;
    });
    if (dy < 0) {
      for (const bx of [6, 7, 8, 9, 10, 13, 14, 15, 16, 17]) {
        px(sctx, ox, oy, bx, 23, PALETTE.K);
      }
    }
    // Small glowing amber tuning dot above left hand
    px(sctx, ox, oy, 20, 16 + dy, f % 2 === 0 ? PALETTE.Y : PALETTE.L);
    px(sctx, ox, oy, 20, 17 + dy, PALETTE.A);
    drawSoundWaves(sctx, ox, oy, f, 'learning', dy);
  }

  // Row 2: fault (energetic alert hop + pulsing crimson '!')
  for (let f = 0; f < FRAMES; f++) {
    const ox = f * SIZE;
    const oy = SIZE * 2;
    const dy = [6, 5, 6, 5, 6, 5][f]; // 18-row body sits grounded on row 23, hops to 22

    drawGrid(sctx, ox, oy, FAULT_BODY, dy, (x, y, ch) => {
      // Remove resting right arm so raised alert arm replaces it
      if (x >= 17 && y >= 11 && y <= 14) return '.';
      if (x === 16 && (y === 11 || y === 12)) return 'K';
      if (y === 6 && (ch === 'C' || ch === 'c')) {
        return f % 2 === 0 ? 'R' : 'O';
      }
      if (ch === 'L' || ch === 'Y') return f % 2 === 0 ? 'R' : 'L';
      return null;
    });
    drawFaultArms(sctx, ox, oy, f, dy - 4);
    drawAlertBang(sctx, ox, oy, f, dy - 6);
    drawSoundWaves(sctx, ox, oy, f, 'fault', dy - 6);
  }

  cachedSheet = sheet;
  return sheet;
}

function normalizeMode(m) {
  if (m === 'learning' || m === 'fault') return m;
  return 'healthy';
}

export function createPixelMascot(canvas, { scale = 3, mode = 'wave' } = {}) {
  if (!canvas) return { setMode() {}, destroy() {} };

  const s = Math.max(1, Math.round(scale));
  canvas.width = SIZE * s;
  canvas.height = SIZE * s;
  canvas.style.imageRendering = 'pixelated';

  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  const sheet = getSpriteSheet();
  let curMode = normalizeMode(mode);
  let frame = 0;
  let lastTick = 0;
  let rafId = 0;
  let destroyed = false;

  const drawFrame = () => {
    const rowIdx = MODES.indexOf(curMode);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      sheet,
      frame * SIZE,
      rowIdx * SIZE,
      SIZE,
      SIZE,
      0,
      0,
      SIZE * s,
      SIZE * s
    );
  };

  const loop = (ts) => {
    if (destroyed) return;
    const interval = curMode === 'fault' ? 115 : curMode === 'learning' ? 175 : 195;
    if (!lastTick || ts - lastTick >= interval) {
      lastTick = ts;
      frame = (frame + 1) % FRAMES;
      drawFrame();
    }
    rafId = requestAnimationFrame(loop);
  };

  drawFrame();
  rafId = requestAnimationFrame(loop);

  return {
    setMode(nextMode) {
      const n = normalizeMode(nextMode);
      if (n !== curMode) {
        curMode = n;
        lastTick = 0;
        drawFrame();
      }
    },
    destroy() {
      destroyed = true;
      if (rafId) cancelAnimationFrame(rafId);
    },
  };
}
