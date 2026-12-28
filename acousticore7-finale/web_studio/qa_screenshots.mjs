// QA screenshot verifier for AcoustiCore-7 `/` Dashboard and `/intro` 3D Cinema.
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
  { p: 0.05, name: 'intro_05.png', desc: 'Golden-hour clouds (p=0.05)' },
  { p: 0.18, name: 'intro_18.png', desc: 'Sepang circuit + F1 logo (p=0.18)' },
  { p: 0.30, name: 'intro_30.png', desc: 'Drifting F1 cars (p=0.30)' },
  { p: 0.45, name: 'intro_45.png', desc: 'Blueprint bearing (p=0.45)' },
  { p: 0.58, name: 'intro_58.png', desc: 'Jet airborne (p=0.58)' },
  { p: 0.72, name: 'intro_72.png', desc: 'Rotor blade crack (p=0.72)' },
  { p: 0.80, name: 'intro_80.png', desc: 'Solution text (p=0.80)' },
  { p: 0.92, name: 'intro_92.png', desc: 'FSM flow (p=0.92)' }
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
      '--ignore-gpu-blocklist'
    ],
    defaultViewport: { width: 1440, height: 900 }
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

  // 1) Dashboard 2D Spectrum & Mask EQ
  await page.goto(`${BASE_URL}/?sim=1`, { waitUntil: 'networkidle2', timeout: 30000 });
  await new Promise((r) => setTimeout(r, 900));

  const dashMetrics = await page.evaluate(async () => {
    await document.fonts.ready;
    const loadedFonts = [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family}:${f.weight}`))];
    const row2Cards = [...document.querySelectorAll('.kpi-card, .metric-card, [class*="kpi"]')]
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.width > 100 && r.height > 40);
    const analyzer = document.querySelector('#spec2dWrap, .analyzer-card, main section');
    const rightCol = document.querySelector('.right-col, aside');
    return {
      loadedFonts,
      row2Count: row2Cards.length,
      row2Tops: row2Cards.map((r) => Math.round(r.top)),
      row2Heights: row2Cards.map((r) => Math.round(r.height)),
      scrollOverflow: document.documentElement.scrollHeight > window.innerHeight + 2,
      bodySize: `${window.innerWidth}x${window.innerHeight}`,
      docHeight: document.documentElement.scrollHeight,
      analyzerRect: analyzer ? analyzer.getBoundingClientRect().toJSON() : null,
      rightColRect: rightCol ? rightCol.getBoundingClientRect().toJSON() : null
    };
  });

  const p2d = path.join(OUT_DIR, 'dash_2d.png');
  await page.screenshot({ path: p2d, fullPage: false });
  saved.push({ path: p2d, desc: 'Dashboard 2D Spectrum & Mask EQ (1440x900)' });

  // 2) Dashboard 3D Spectrogram tab
  const clicked3d = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('button')];
    const target = btns.find((b) => /3D\s*Spectrogram/i.test(b.textContent || ''));
    if (target) {
      target.click();
      return true;
    }
    return false;
  });
  if (clicked3d) {
    await new Promise((r) => setTimeout(r, 1400));
    const p3d = path.join(OUT_DIR, 'dash_3dspec.png');
    await page.screenshot({ path: p3d, fullPage: false });
    saved.push({ path: p3d, desc: 'Dashboard 3D Spectrogram tab (1440x900)' });
  } else {
    errors.push('[qa] Could not find "3D Spectrogram" tab button');
  }

  // 3) Intro 3D Cinema scroll beats
  await page.goto(`${BASE_URL}/intro`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await new Promise((r) => setTimeout(r, 2500));

  const introFonts = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family}:${f.weight}`))];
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
    await new Promise((r) => setTimeout(r, 600));
    const outPath = path.join(OUT_DIR, beat.name);
    await page.screenshot({ path: outPath, fullPage: false });
    saved.push({ path: outPath, desc: beat.desc });
  }

  await browser.close();

  console.log('=== DASH METRICS ===');
  console.log(JSON.stringify(dashMetrics, null, 2));
  console.log('=== INTRO FONTS ===');
  console.log(JSON.stringify(introFonts));
  console.log('=== SCREENSHOTS ===');
  for (const s of saved) {
    console.log(`Screenshot: ${s.path} | ${s.desc}`);
  }
  console.log(`=== ERRORS (${errors.length}) ===`);
  for (const e of errors) console.log(e);
  if (errors.length) process.exitCode = 1;
}

run().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
