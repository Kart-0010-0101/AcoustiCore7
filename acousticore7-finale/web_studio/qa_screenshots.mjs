// QA screenshot verifier for AcoustiCore-7 v2 `/` Dashboard and 16-beat `/intro` 3D Cinema.
// Uses locally installed puppeteer-core + system Chrome with SwiftShader WebGL.

import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const puppeteer = require('C:\\Users\\lapto\\Desktop\\demo\\BEN\\tools\\video-studio\\node_modules\\puppeteer-core');

const BASE_URL = process.argv[2] || 'http://localhost:3000';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const OUT_DIR = 'C:\\Users\\lapto\\.gemini\\antigravity\\brain\\d8af45da-86f0-4265-aa4a-c2a2a732d4a9\\qa_shots';

const INTRO_BEATS = [
  { p: 0.02, name: 'intro_b01_clouds.png', desc: 'Beat 1: Volumetric golden-hour clouds (p=0.02)' },
  { p: 0.28, name: 'intro_b05_drift.png', desc: 'Beat 5: Twin F1 apex drift (p=0.28)' },
  { p: 0.40, name: 'intro_b07_car_bp.png', desc: 'Beat 7: Mercedes W07 CAD blueprint (p=0.40)' },
  { p: 0.47, name: 'intro_b08_bearing.png', desc: 'Beat 8: Big-end bearing zoom (p=0.47)' },
  { p: 0.54, name: 'intro_b09_jet.png', desc: 'Beat 9: Boeing 737 airborne pan (p=0.54)' },
  { p: 0.67, name: 'intro_b11_jet_bp.png', desc: 'Beat 11: Left turbofan CAD blueprint (p=0.67)' },
  { p: 0.73, name: 'intro_b12_crack.png', desc: 'Beat 12: Fan blade micro-fatigue crack (p=0.73)' },
  { p: 0.79, name: 'intro_b13_q.png', desc: 'Beat 13: What is the solution? (p=0.79)' },
  { p: 0.85, name: 'intro_b14_a.png', desc: 'Beat 14: Identify it before it breaks (p=0.85)' },
  { p: 0.91, name: 'intro_b15_fsm.png', desc: 'Beat 15: Detailed Master Hardware FSM (p=0.91)' },
  { p: 0.97, name: 'intro_b16_wave_mascot.png', desc: 'Beat 16: Swiss/Pixel Waveform + Core-7 Mascot (p=0.97)' },
];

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
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`[console.error] ${msg.text()}`);
  });
  page.on('pageerror', (err) => {
    errors.push(`[pageerror] ${err.message}`);
  });

  const saved = [];

  // 1) Dashboard default tab = 3D Waves (Chrome Music Lab 3D spectrogram + Swiss/Retro/HUD + Pixel Mascot)
  console.log('[qa] Loading dashboard /?sim=1 ...');
  await page.goto(`${BASE_URL}/?sim=1`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await new Promise((r) => setTimeout(r, 2200));
  console.log('[qa] Capturing dash_3dwaves.png ...');

  const dashMetrics = await page.evaluate(async () => {
    await document.fonts.ready;
    const loadedFonts = [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family}:${f.weight}`))];
    const row2Cards = [...document.querySelectorAll('.kpi-card, .metric-card, [class*="kpi"]')]
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 100 && r.height > 40);
    const analyzer = document.querySelector('#spec3dWrap, #spec2dWrap, .analyzer-card, main section');
    const rightCol = document.querySelector('.right-col, aside');
    const mascot = document.querySelector('canvas#mascotCanvas, canvas#core7-mascot, canvas[id*="mascot"]');
    const activeTab = document.querySelector('button.is-active, button.active, [aria-selected="true"]');
    return {
      loadedFonts,
      activeTab: activeTab ? activeTab.textContent.trim() : null,
      mascotPresent: Boolean(mascot),
      row2Count: row2Cards.length,
      row2Tops: row2Cards.map((r) => Math.round(r.top)),
      row2Heights: row2Cards.map((r) => Math.round(r.height)),
      scrollOverflow: document.documentElement.scrollHeight > window.innerHeight + 2,
      bodySize: `${window.innerWidth}x${window.innerHeight}`,
      docHeight: document.documentElement.scrollHeight,
      analyzerRect: analyzer ? analyzer.getBoundingClientRect().toJSON() : null,
      rightColRect: rightCol ? rightCol.getBoundingClientRect().toJSON() : null,
    };
  });

  const p3d = path.join(OUT_DIR, 'dash_3dwaves.png');
  await page.screenshot({ path: p3d, fullPage: false });
  saved.push({ path: p3d, desc: 'Dashboard default 3D Waves + Swiss/Retro/HUD + Mascot (1440x900)' });

  // 2) Dashboard 2D Mask EQ tab
  const clicked2d = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('button')];
    const target = btns.find((b) => /2D\s*Mask\s*EQ|2D\s*Spectrum/i.test(b.textContent || ''));
    if (target) {
      target.click();
      return target.textContent.trim();
    }
    return null;
  });
  if (clicked2d) {
    await new Promise((r) => setTimeout(r, 900));
    const p2d = path.join(OUT_DIR, 'dash_2d_hud.png');
    await page.screenshot({ path: p2d, fullPage: false });
    saved.push({ path: p2d, desc: `Dashboard ${clicked2d} tab (1440x900)` });
  } else {
    errors.push('[qa] Could not find "2D Mask EQ" tab button');
  }

  // 3) Intro 16-beat 3D Cinema
  await page.goto(`${BASE_URL}/intro`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await new Promise((r) => setTimeout(r, 2600));

  const introMetrics = await page.evaluate(async () => {
    await document.fonts.ready;
    const loadedFonts = [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family}:${f.weight}`))];
    const dotCount = document.querySelectorAll('#act-dots .act-dot').length;
    const runway = document.getElementById('scroll-runway');
    const muteBtn = document.getElementById('btnMute');
    return {
      loadedFonts,
      dotCount,
      runwayHeightStyle: runway ? runway.style.height : null,
      muteBtnPresent: Boolean(muteBtn),
    };
  });

  for (const beat of INTRO_BEATS) {
    const ok = await page.evaluate((p) => {
      if (typeof window.__setIntroProgress === 'function') {
        window.__setIntroProgress(p);
        return true;
      }
      return false;
    }, beat.p);
    if (!ok) {
      errors.push(`[qa] window.__setIntroProgress missing for p=${beat.p}`);
      break;
    }
    await new Promise((r) => setTimeout(r, 650));
    const outPath = path.join(OUT_DIR, beat.name);
    await page.screenshot({ path: outPath, fullPage: false });
    saved.push({ path: outPath, desc: beat.desc });
  }

  await browser.close();

  console.log('=== DASH METRICS ===');
  console.log(JSON.stringify(dashMetrics, null, 2));
  console.log('=== INTRO METRICS ===');
  console.log(JSON.stringify(introMetrics, null, 2));
  console.log('=== SCREENSHOTS ===');
  for (const s of saved) {
    console.log(`Screenshot: ${s.path} | ${s.desc}`);
  }
  console.log(`=== ERRORS (${errors.length}) ===`);
  for (const e of errors) console.log(e);
  if (errors.length) process.exitCode = 1;
}

run().catch((err) => {
  console.error(err.stack || err.message || err);
  process.exit(1);
});
