// v4 QA screenshot verifier for AcoustiCore-7 `/` Dashboard and 18-beat `/intro`.
// Captures the 5 exact v4 1440x900 Chrome screenshots using puppeteer-core + SwiftShader WebGL.

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const puppeteer = require('C:\\Users\\lapto\\Desktop\\demo\\BEN\\tools\\video-studio\\node_modules\\puppeteer-core');

const BASE_URL = process.argv[2] || 'http://127.0.0.1:3099';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const OUT_DIR = 'C:\\Users\\lapto\\.gemini\\antigravity\\brain\\d8af45da-86f0-4265-aa4a-c2a2a732d4a9\\qa_shots';

fs.mkdirSync(OUT_DIR, { recursive: true });

async function run() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--use-gl=angle',
      '--use-angle=swiftshader-webgl',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
    ],
    defaultViewport: { width: 1440, height: 900 },
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });

  const errors = [];
  const httpFails = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`[console.error] ${msg.text()}`);
  });
  page.on('pageerror', (err) => {
    errors.push(`[pageerror] ${err.message}`);
  });
  page.on('response', (res) => {
    if (res.status() >= 400) {
      httpFails.push(`[http ${res.status()}] ${res.url()}`);
    }
  });

  const saved = [];

  // 1) dash_v4_game.png — /?sim=1 game-HUD cards, no top-left brand/numbers, prominent Demo|Laptop Mic|FPGA Live, frameless dwarf mascot
  console.log('[qa-v4] Loading dashboard /?sim=1 ...');
  await page.goto(`${BASE_URL}/?sim=1`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await new Promise((r) => setTimeout(r, 2400));

  const dashMetrics = await page.evaluate(async () => {
    await document.fonts.ready;
    const loadedFonts = [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family}:${f.weight}`))];
    const row3Left = document.querySelector('.col-spectrum, .panel-spectrum, .analyzer-card, #spec3dWrap');
    const row3Right = document.querySelector('.col-right, .right-col, aside');
    const lRect = row3Left ? row3Left.getBoundingClientRect() : null;
    const rRect = row3Right ? row3Right.getBoundingClientRect() : null;
    const mascot = document.querySelector('canvas#mascotCanvas, canvas#core7-mascot, canvas[id*="mascot"]');
    const topLeftBrand = document.querySelector('.brand, .app-brand');
    const buttons = [...document.querySelectorAll('button')].map((b) => b.textContent.trim()).filter(Boolean);
    return {
      loadedFonts,
      topLeftBrandText: topLeftBrand ? topLeftBrand.textContent.trim() : null,
      mascotPresent: Boolean(mascot),
      mascotBacking: mascot ? `${mascot.width}x${mascot.height}` : null,
      mascotRendered: mascot ? `${Math.round(mascot.getBoundingClientRect().width)}x${Math.round(mascot.getBoundingClientRect().height)}` : null,
      hasDemoBtn: buttons.some((t) => /^demo$/i.test(t)),
      hasLaptopMicBtn: buttons.some((t) => /laptop\s*mic/i.test(t)),
      hasFpgaLiveBtn: buttons.some((t) => /fpga\s*live/i.test(t)),
      scrollOverflow: document.documentElement.scrollHeight > window.innerHeight + 2,
      docHeight: document.documentElement.scrollHeight,
      row3Left: lRect ? { top: Math.round(lRect.top), bottom: Math.round(lRect.bottom), height: Math.round(lRect.height) } : null,
      row3Right: rRect ? { top: Math.round(rRect.top), bottom: Math.round(rRect.bottom), height: Math.round(rRect.height) } : null,
      row3DeltaTop: lRect && rRect ? Math.round(Math.abs(lRect.top - rRect.top)) : null,
      row3DeltaBottom: lRect && rRect ? Math.round(Math.abs(lRect.bottom - rRect.bottom)) : null,
    };
  });

  const pDash = path.join(OUT_DIR, 'dash_v4_game.png');
  await page.screenshot({ path: pDash, fullPage: false });
  saved.push({ path: pDash, desc: 'Dashboard v4 game-HUD cards, no top-left brand/numbers, Demo | Laptop Mic | FPGA Live, frameless dwarf mascot (1440x900)' });

  // 2-5) /intro 18-beat v4 shots
  console.log('[qa-v4] Loading /intro ...');
  await page.goto(`${BASE_URL}/intro`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await new Promise((r) => setTimeout(r, 2400));

  const introBase = await page.evaluate(async () => {
    await document.fonts.ready;
    const loadedFonts = [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family}:${f.weight}`))];
    const dotCount = document.querySelectorAll('#act-dots .act-dot').length;
    const runway = document.getElementById('scroll-runway');
    const brand = document.querySelector('#top-chrome .brand');
    const dotsRect = document.getElementById('act-dots')?.getBoundingClientRect();
    return {
      loadedFonts,
      dotCount,
      runwayHeightStyle: runway ? runway.style.height : null,
      topLeftBrandRemoved: !brand,
      dotsCenterX: dotsRect ? Math.round(dotsRect.left + dotsRect.width / 2) : null,
      viewportCenterX: Math.round(window.innerWidth / 2),
    };
  });

  const beats = [
    { p: 0.14, name: 'intro_v4_b03_f1.png', desc: 'Intro v4 Beat 3 (p=0.14): Modern sweeping red F1 logo + Sepang' },
    { p: 0.56, name: 'intro_v4_b10_boeing.png', desc: 'Intro v4 Beat 10 (p=0.56): Boeing #0052cc emblem over airborne 737' },
    { p: 0.94, name: 'intro_v4_b17_fsm.png', desc: 'Intro v4 Beat 17 (p=0.94): Game-HUD Master Hardware FSM (no top-left brand / no 03 title)' },
    { p: 0.985, name: 'intro_v4_b18_mascot.png', desc: 'Intro v4 Beat 18 (p=0.985): Big 112x112 frameless transparent dwarf mascot + game-HUD cards (no top-left / no 04 title)' },
  ];

  const beatChecks = {};
  for (const b of beats) {
    const ok = await page.evaluate((p) => {
      if (typeof window.__setIntroProgress === 'function') {
        window.__setIntroProgress(p);
        return true;
      }
      return false;
    }, b.p);
    if (!ok) {
      errors.push(`[qa-v4] window.__setIntroProgress missing for p=${b.p}`);
      break;
    }
    await new Promise((r) => setTimeout(r, 700));

    beatChecks[b.name] = await page.evaluate((p) => {
      if (Math.abs(p - 0.14) < 0.01) {
        const el = document.getElementById('hud-f1');
        return { opacity: el ? getComputedStyle(el).opacity : null };
      }
      if (Math.abs(p - 0.56) < 0.01) {
        const el = document.getElementById('hud-boeing');
        return { opacity: el ? getComputedStyle(el).opacity : null };
      }
      if (Math.abs(p - 0.94) < 0.01) {
        const el = document.getElementById('hud-fsm');
        const kicker = document.querySelector('.fsm-kicker');
        return { opacity: el ? getComputedStyle(el).opacity : null, kickerRemoved: !kicker };
      }
      const topChrome = document.getElementById('top-chrome')?.getBoundingClientRect();
      const mascot = document.getElementById('core7-mascot');
      const mRect = mascot?.getBoundingClientRect();
      const signalGrid = document.querySelector('.signal-grid')?.getBoundingClientRect();
      const ctaRow = document.querySelector('.portal-cta-row')?.getBoundingClientRect();
      const topline = document.querySelector('.portal-topline');
      return {
        mascotBacking: mascot ? `${mascot.width}x${mascot.height}` : null,
        mascotRendered: mRect ? `${Math.round(mRect.width)}x${Math.round(mRect.height)}` : null,
        mascotBg: mascot ? getComputedStyle(mascot).backgroundColor : null,
        mascotBorder: mascot ? getComputedStyle(mascot).borderWidth : null,
        portalToplineRemoved: !topline,
        topChromeBottom: topChrome ? Math.round(topChrome.bottom) : null,
        mascotTop: mRect ? Math.round(mRect.top) : null,
        mascotBottom: mRect ? Math.round(mRect.bottom) : null,
        signalGridTop: signalGrid ? Math.round(signalGrid.top) : null,
        mascotAboveGrid: mRect && signalGrid ? mRect.bottom <= signalGrid.top : false,
        ctaBottom: ctaRow ? Math.round(ctaRow.bottom) : null,
        fitsViewport: ctaRow ? ctaRow.bottom <= window.innerHeight : false,
      };
    }, b.p);

    const outPath = path.join(OUT_DIR, b.name);
    await page.screenshot({ path: outPath, fullPage: false });
    saved.push({ path: outPath, desc: b.desc });
  }

  await browser.close();

  console.log('=== DASH METRICS ===');
  console.log(JSON.stringify(dashMetrics, null, 2));
  console.log('=== INTRO METRICS ===');
  console.log(JSON.stringify({ ...introBase, beatChecks }, null, 2));
  console.log('=== SCREENSHOTS ===');
  for (const s of saved) {
    console.log(`Screenshot: ${s.path} | ${s.desc}`);
  }
  console.log(`=== HTTP >=400 (${httpFails.length}) ===`);
  for (const h of httpFails) console.log(h);
  console.log(`=== ERRORS (${errors.length}) ===`);
  for (const e of errors) console.log(e);
  if (errors.length || httpFails.length) process.exitCode = 1;
}

run().catch((err) => {
  console.error(err.stack || err.message || err);
  process.exit(1);
});
