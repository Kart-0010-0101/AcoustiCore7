// AcoustiCore-7 — High-detail 32×32 pixel-art dwarf acoustic engineer mascot
// 6-frame × 3-mode offscreen sprite sheet (192×96), 100% transparent background.
// Modes: 'wave' | 'healthy' | 'learning' | 'fault'

const SIZE = 32;
const FRAMES = 6;
const MODES = ['healthy', 'learning', 'fault'];

const PALETTE = {
  K: '#070a10', // crisp dark pixel outline
  H: '#182230', // hard-hat shadow slate
  h: '#2d3c52', // hard-hat mid slate
  s: '#5c728f', // hard-hat specular rim
  w: '#94a3b8', // hard-hat bright rim edge
  A: '#92400e', // lamp bezel bronze
  a: '#d97706', // lamp bezel highlight
  L: '#f59e0b', // headlamp amber glow
  Y: '#fde047', // headlamp bright core
  W: '#ffffff', // pure white lens glint
  d: '#a66d48', // skin deep shade
  e: '#c98e64', // skin cheek shade
  F: '#eab58d', // warm peach skin base
  f: '#fae0c8', // skin / nose highlight
  G: '#0b1220', // goggle frame dark
  g: '#334155', // goggle metal rivet
  C: '#0ea5e9', // cyan visor mid
  c: '#38bdf8', // cyan visor bright
  x: '#bae6fd', // cyan visor highlight
  O: '#d97706', // amber scan mid
  o: '#fbbf24', // amber scan bright
  U: '#2d1308', // beard deepest chestnut
  B: '#4c210e', // beard dark brown
  b: '#7a3717', // beard rich auburn
  n: '#a85124', // beard warm copper highlight
  T: '#131d2d', // jacket dark shadow
  t: '#243449', // jacket steel slate
  l: '#475a75', // jacket collar / pocket highlight
  D: '#241b16', // leather belt
  M: '#d97706', // brass buckle / stud
  Q: '#171f2e', // work trousers
  q: '#263247', // trouser knee highlight
  P: '#0f141e', // sturdy boot dark
  p: '#2b3648', // boot leather highlight
  R: '#ef4444', // alert crimson
  r: '#b91c1c', // alert deep crimson
  X: '#fecaca', // alert highlight
};

// Base 32×32 friendly dwarf acoustic engineer (centered, feet grounded on row 31)
// Note: cols 24..31 are clear on resting pose except right sleeve edge so waving arm blends seamlessly.
const BASE_SPRITE = [
  '................................', // 0
  '................................', // 1
  '................................', // 2
  '............KKKKKKKK............', // 3
  '..........KKHhswwshHKK..........', // 4
  '........KKHhsHHaaHHshHKK........', // 5
  '.......KHhhHsAALLAsHhhhHK.......', // 6
  '......KHHHhhAsLYYLAsHhHHHK......', // 7
  '......KhhhhhhAaYYaAhhhhhhK......', // 8
  '.....KKHhhsssAAAAAAssshhHKK.....', // 9
  '.....KHHhhhhhhhhhhhhhhhhHHK.....', // 10
  '.....KKKsshhhhhhhhhhhhssKKK.....', // 11
  '......KGGGGGGGGGGGGGGGGGGK......', // 12
  '......KGFGccxWGGGGccxWGFGK......', // 13
  '......KGeGCcccgGGgCcccGeGK......', // 14
  '......KFeGGGGGFffFGGGGGeFK......', // 15
  '......KBBFdeeFFFFFFeedFBBK......', // 16
  '......KUBBbnnbFffFbnnbBBUK......', // 17
  '......KUBbnnbbBFFBbbnnbBUK......', // 18
  '.......KUBbbnnbbbbnnbbBUK.......', // 19
  '.......KUTBBbnnbbnnbBBTUK.......', // 20
  '........KUKUBBbbbbBBUKUK........', // 21
  '.......KtlTKUBBbbBBUKTltK.......', // 22
  '......KttTtlKUBbbBUKltTttK......', // 23
  '......KttTtltKTTTTKtlttTtK......', // 24
  '......KFFKtMltTTTTtlMtKFFK......', // 25
  '......KK.KDDDDMYMDDDDDK.KK......', // 26
  '.........KttttDDDDttttK.........', // 27
  '.........KQQQQK..KQQQQK.........', // 28
  '.........KQqqQK..KQqqQK.........', // 29
  '........KPPppPK..KPppPPK........', // 30
  '........KKKKKKK..KKKKKKK........', // 31
];

// Slightly tighter 25-row body for 'fault' mode so pulsing crimson '!' clears the hard-hat
const FAULT_BODY = [
  '............KKKKKKKK............', // 0
  '..........KKHhswwshHKK..........', // 1
  '........KKHhsAALLAAshHKK........', // 2
  '.......KHhhHAsLYYLAsHhhhHK......', // 3
  '......KHHHhhhAAAAAAhhhHHHK......', // 4
  '.....KKHhhssshhhhhhssshhHKK.....', // 5
  '.....KKKhhhhhhhhhhhhhhhhKKK.....', // 6
  '......KGGGGGGGGGGGGGGGGGGK......', // 7
  '......KGFGccxWGGGGccxWGFGK......', // 8
  '......KGeGCcccgGGgCcccGeGK......', // 9
  '......KFeGGGGGFffFGGGGGeFK......', // 10
  '......KBBFdeeFFFFFFeedFBBK......', // 11
  '......KUBBbnnbFffFbnnbBBUK......', // 12
  '.......KUBbnnbbbbnnbbBUK........', // 13
  '.......KUTBBbnnbbnnbBBTUK.......', // 14
  '........KUKUBBbbbbBBUKUK........', // 15
  '.......KtlTKUBBbbBBUKTltK.......', // 16
  '......KttTtlKUBbbBUKltTttK......', // 17
  '......KFFKtMltTTTTtlMtKFFK......', // 18
  '......KK.KDDDDMYMDDDDDK.KK......', // 19
  '.........KttttDDDDttttK.........', // 20
  '.........KQQQQK..KQQQQK.........', // 21
  '.........KQqqQK..KQqqQK.........', // 22
  '........KPPppPK..KPppPPK........', // 23
  '........KKKKKKK..KKKKKKK........', // 24
];

function px(ctx, ox, oy, x, y, color) {
  if (x < 0 || x >= SIZE || y < 0 || y >= SIZE) return;
  ctx.fillStyle = color;
  ctx.fillRect(ox + x, oy + y, 1, 1);
}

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

// Crisp floating pixel sound-wave arcs on the left side of the engineer
function drawSoundWaves(ctx, ox, oy, frame, mode, dy) {
  const palette = mode === 'learning'
    ? ['#fbbf24', '#fef08a', '#92400e']
    : mode === 'fault'
      ? ['#ef4444', '#fecaca', '#7f1d1d']
      : ['#38bdf8', '#e0f2fe', '#0369a1'];

  const phase = frame % 3;
  const innerCol = phase === 0 ? palette[1] : phase === 1 ? palette[0] : palette[2];
  const outerCol = phase === 1 ? palette[1] : phase === 2 ? palette[0] : null;
  const baseY = 13 + Math.min(0, dy);

  // Inner acoustic arc (x=3..4)
  px(ctx, ox, oy, 4, baseY - 2, innerCol);
  px(ctx, ox, oy, 3, baseY - 1, innerCol);
  px(ctx, ox, oy, 3, baseY, innerCol);
  px(ctx, ox, oy, 3, baseY + 1, innerCol);
  px(ctx, ox, oy, 3, baseY + 2, innerCol);
  px(ctx, ox, oy, 4, baseY + 3, innerCol);

  // Outer acoustic arc (x=0..2)
  if (outerCol) {
    px(ctx, ox, oy, 2, baseY - 4, outerCol);
    px(ctx, ox, oy, 1, baseY - 3, outerCol);
    px(ctx, ox, oy, 1, baseY - 2, outerCol);
    px(ctx, ox, oy, 0, baseY - 1, outerCol);
    px(ctx, ox, oy, 0, baseY, outerCol);
    px(ctx, ox, oy, 0, baseY + 1, outerCol);
    px(ctx, ox, oy, 0, baseY + 2, outerCol);
    px(ctx, ox, oy, 1, baseY + 3, outerCol);
    px(ctx, ox, oy, 1, baseY + 4, outerCol);
    px(ctx, ox, oy, 2, baseY + 5, outerCol);
  }
}

// Smooth articulated waving arm & open hand across all 6 frames (viewer's right, cols 23..31)
function drawWaveArm(ctx, ox, oy, frame, dy) {
  // 4 distinct hand tilt poses mapped cleanly into a fluid 6-frame pendulum wave
  const poses = [
    // 0: tucked inward
    [
      [23, 22, 'K'], [24, 22, 't'], [25, 22, 'K'],
      [24, 21, 'K'], [25, 21, 't'], [26, 21, 'K'],
      [24, 20, 'K'], [25, 20, 'l'], [26, 20, 'K'],
      [24, 19, 'K'], [25, 19, 't'], [26, 19, 'K'],
      [24, 18, 'K'], [25, 18, 'D'], [26, 18, 'K'], // cuff
      [23, 17, 'K'], [24, 17, 'F'], [25, 17, 'F'], [26, 17, 'K'], // palm + thumb
      [23, 16, 'K'], [24, 16, 'f'], [25, 16, 'F'], [26, 16, 'K'],
      [23, 15, 'K'], [24, 15, 'f'], [25, 15, 'F'], [26, 15, 'K'],
      [24, 14, 'K'], [25, 14, 'K'],
    ],
    // 1: upright-left
    [
      [23, 22, 'K'], [24, 22, 't'], [25, 22, 'K'],
      [24, 21, 'K'], [25, 21, 't'], [26, 21, 'K'],
      [25, 20, 'K'], [26, 20, 'l'], [27, 20, 'K'],
      [25, 19, 'K'], [26, 19, 't'], [27, 19, 'K'],
      [25, 18, 'K'], [26, 18, 'D'], [27, 18, 'K'],
      [24, 17, 'K'], [25, 17, 'F'], [26, 17, 'F'], [27, 17, 'K'],
      [24, 16, 'K'], [25, 16, 'f'], [26, 16, 'F'], [27, 16, 'K'],
      [25, 15, 'K'], [26, 15, 'f'], [27, 15, 'F'], [28, 15, 'K'],
      [25, 14, 'K'], [26, 14, 'K'], [27, 14, 'K'],
    ],
    // 2: upright-right
    [
      [23, 22, 'K'], [24, 22, 't'], [25, 22, 'K'],
      [24, 21, 'K'], [25, 21, 't'], [26, 21, 'K'],
      [25, 20, 'K'], [26, 20, 'l'], [27, 20, 'K'],
      [26, 19, 'K'], [27, 19, 't'], [28, 19, 'K'],
      [26, 18, 'K'], [27, 18, 'D'], [28, 18, 'K'],
      [25, 17, 'K'], [26, 17, 'F'], [27, 17, 'F'], [28, 17, 'K'],
      [25, 16, 'K'], [26, 16, 'f'], [27, 16, 'F'], [28, 16, 'F'], [29, 16, 'K'],
      [26, 15, 'K'], [27, 15, 'f'], [28, 15, 'F'], [29, 15, 'K'],
      [26, 14, 'K'], [27, 14, 'K'], [28, 14, 'K'],
    ],
    // 3: tilted wide outward
    [
      [23, 22, 'K'], [24, 22, 't'], [25, 22, 'K'],
      [24, 21, 'K'], [25, 21, 't'], [26, 21, 'K'],
      [26, 20, 'K'], [27, 20, 'l'], [28, 20, 'K'],
      [26, 19, 'K'], [27, 19, 't'], [28, 19, 'K'],
      [27, 18, 'K'], [28, 18, 'D'], [29, 18, 'K'],
      [26, 17, 'K'], [27, 17, 'F'], [28, 17, 'F'], [29, 17, 'K'],
      [26, 16, 'K'], [27, 16, 'f'], [28, 16, 'F'], [29, 16, 'F'], [30, 16, 'K'],
      [27, 15, 'K'], [28, 15, 'f'], [29, 15, 'F'], [30, 15, 'K'],
      [28, 14, 'K'], [29, 14, 'K'],
    ],
  ];
  const poseIdx = [0, 1, 2, 3, 2, 1][frame];
  const pose = poses[poseIdx];
  for (const [x, y, ch] of pose) {
    px(ctx, ox, oy, x, y + dy, PALETTE[ch]);
  }
}

// Raised alert hand for 'fault' mode
function drawFaultArm(ctx, ox, oy, frame, dy) {
  const lift = frame % 2 === 0 ? 0 : -1;
  const pixels = [
    [23, 18, 'K'], [24, 18, 't'], [25, 18, 'K'],
    [24, 17, 'K'], [25, 17, 't'], [26, 17, 'K'],
    [25, 16, 'K'], [26, 16, 'D'], [27, 16, 'K'],
    [24, 15, 'K'], [25, 15, 'F'], [26, 15, 'F'], [27, 15, 'K'],
    [25, 14, 'K'], [26, 14, 'f'], [27, 14, 'F'], [28, 14, 'K'],
    [25, 13, 'K'], [26, 13, 'K'], [27, 13, 'K'],
  ];
  for (const [x, y, ch] of pixels) {
    px(ctx, ox, oy, x, y + dy + lift, PALETTE[ch]);
  }
}

// Pulsing crimson '!' indicator directly above hard-hat in 'fault' mode
function drawAlertBang(ctx, ox, oy, frame) {
  const bright = frame % 2 === 0;
  const c = bright ? PALETTE.R : PALETTE.r;
  const hi = bright ? PALETTE.X : PALETTE.R;
  const y0 = 0;
  // Crisp dark border around exclamation mark
  for (let y = y0; y <= y0 + 5; y++) {
    px(ctx, ox, oy, 14, y, PALETTE.K);
    px(ctx, ox, oy, 17, y, PALETTE.K);
  }
  px(ctx, ox, oy, 15, y0, hi);
  px(ctx, ox, oy, 16, y0, c);
  px(ctx, ox, oy, 15, y0 + 1, c);
  px(ctx, ox, oy, 16, y0 + 1, c);
  px(ctx, ox, oy, 15, y0 + 2, c);
  px(ctx, ox, oy, 16, y0 + 2, c);
  px(ctx, ox, oy, 15, y0 + 3, PALETTE.K);
  px(ctx, ox, oy, 16, y0 + 3, PALETTE.K);
  px(ctx, ox, oy, 15, y0 + 4, hi);
  px(ctx, ox, oy, 16, y0 + 4, c);
  px(ctx, ox, oy, 15, y0 + 5, PALETTE.K);
  px(ctx, ox, oy, 16, y0 + 5, PALETTE.K);
}

// Anchor bottom boot sole row so bob never makes character float
function anchorBoots(ctx, ox, oy) {
  for (let bx = 8; bx <= 14; bx++) px(ctx, ox, oy, bx, 31, PALETTE.K);
  for (let bx = 17; bx <= 23; bx++) px(ctx, ox, oy, bx, 31, PALETTE.K);
}

// Build single offscreen 192×96 sprite sheet (6 frames × 3 modes)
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
      // Clear resting right arm so raised articulated waving arm blends cleanly
      if (x >= 23 && y >= 22 && y <= 26) return '.';
      if (x === 22 && (y === 22 || y === 23)) return 'K';
      if (dy < 0 && y === 31) return null;
      // Periodic eye blink
      if (blink && (y === 13 || y === 14) && (ch === 'C' || ch === 'c' || ch === 'x' || ch === 'W')) {
        return y === 13 ? 'G' : 'F';
      }
      // Subtle headlamp heartbeat pulse
      if ((f === 2 || f === 5) && ch === 'Y') return 'L';
      return null;
    });
    if (dy < 0) anchorBoots(sctx, ox, oy);
    drawWaveArm(sctx, ox, oy, f, dy);
    drawSoundWaves(sctx, ox, oy, f, 'healthy', dy);
  }

  // Row 1: learning (amber scanning visor goggles + tuning glow + subtle nod)
  const scanCols = [10, 11, 12, 18, 19, 20];
  for (let f = 0; f < FRAMES; f++) {
    const ox = f * SIZE;
    const oy = SIZE;
    const dy = (f === 2 || f === 3) ? 0 : -1;
    const scanX = scanCols[f];

    drawGrid(sctx, ox, oy, BASE_SPRITE, dy, (x, y, ch) => {
      if ((y === 13 || y === 14) && (ch === 'C' || ch === 'c' || ch === 'x' || ch === 'W')) {
        if (x === scanX && y === 13) return 'W';
        if (Math.abs(x - scanX) <= 1) return 'o';
        return 'O';
      }
      if (ch === 'L' || ch === 'Y') return f % 2 === 0 ? 'Y' : 'L';
      return null;
    });
    if (dy < 0) anchorBoots(sctx, ox, oy);
    // Tiny glowing amber tuning indicator above left hand
    px(sctx, ox, oy, 26, 22 + dy, f % 2 === 0 ? PALETTE.Y : PALETTE.L);
    px(sctx, ox, oy, 26, 23 + dy, PALETTE.A);
    drawSoundWaves(sctx, ox, oy, f, 'learning', dy);
  }

  // Row 2: fault (energetic alert hop + pulsing crimson '!' above hard-hat)
  for (let f = 0; f < FRAMES; f++) {
    const ox = f * SIZE;
    const oy = SIZE * 2;
    const dy = [7, 6, 7, 6, 7, 6][f]; // 25-row body sits grounded on row 31, hops to 30

    drawGrid(sctx, ox, oy, FAULT_BODY, dy, (x, y, ch) => {
      if (x >= 23 && y >= 16 && y <= 19) return '.';
      if (x === 22 && (y === 16 || y === 17)) return 'K';
      if ((y === 8 || y === 9) && (ch === 'C' || ch === 'c' || ch === 'x' || ch === 'W')) {
        return f % 2 === 0 ? (ch === 'W' ? 'X' : 'R') : 'O';
      }
      if (ch === 'L' || ch === 'Y') return f % 2 === 0 ? 'R' : 'L';
      return null;
    });
    drawFaultArm(sctx, ox, oy, f, dy - 6);
    drawAlertBang(sctx, ox, oy, f);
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
    const interval = curMode === 'fault' ? 115 : curMode === 'learning' ? 165 : 185;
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
