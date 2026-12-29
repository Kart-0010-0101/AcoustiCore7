// v3 QA screenshot verifier for AcoustiCore-7 `/` Dashboard and 17-beat `/intro`.
// Captures the 5 exact v3 1440x900 Chrome screenshots using puppeteer-core + SwiftShader WebGL.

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

  // 1) dash_v3_waves.png — /?sim=1 default Chrome Music Lab curtain view + dark pixel-bevel UI + dwarf mascot
  console.log('[qa-v3] Loading dashboard /?sim=1 ...');
  await page.goto(`${BASE_URL}/?sim=1`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await new Promise((r) => setTimeout(r, 2400));

  const dashMetrics = await page.evaluate(async () => {
    await document.fonts.ready;
    const loadedFonts = [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family}:${f.weight}`))];
    const analyzer = document.querySelector('#spec3dWrap, .analyzer-card, main section.panel, main section');
    const rightCol = document.querySelector('.right-col, aside');
    // Match exact Row 3 left/right columns if classes exist
    const row3Left = document.querySelector('.col-spectrum, .panel-spectrum, .analyzer-card') || analyzer;
    const row3Right = document.querySelector('.col-right, .right-col, aside') || rightCol;
    const lRect = row3Left ? row3Left.getBoundingClientRect() : null;
    const rRect = row3Right ? row3Right.getBoundingClientRect() : null;
    const mascot = document.querySelector('canvas#mascotCanvas, canvas#core7-mascot, canvas[id*="mascot"]');
    const activeTab = document.querySelector('.tab-btn.is-active, button.is-active, button.active, [aria-selected="true"]');
    return {
      loadedFonts,
      activeTab: activeTab ? activeTab.textContent.trim() : null,
      mascotPresent: Boolean(mascot),
      mascotSize: mascot ? `${mascot.width}x${mascot.height}` : null,
      scrollOverflow: document.documentElement.scrollHeight > window.innerHeight + 2,
      docHeight: document.documentElement.scrollHeight,
      row3Left: lRect ? { top: Math.round(lRect.top), bottom: Math.round(lRect.bottom), height: Math.round(lRect.height) } : null,
      row3Right: rRect ? { top: Math.round(rRect.top), bottom: Math.round(rRect.bottom), height: Math.round(rRect.height) } : null,
      row3DeltaTop: lRect && rRect ? Math.round(Math.abs(lRect.top - rRect.top)) : null,
      row3DeltaBottom: lRect && rRect ? Math.round(Math.abs(lRect.bottom - rRect.bottom)) : null,
    };
  });

  const pWaves = path.join(OUT_DIR, 'dash_v3_waves.png');
  await page.screenshot({ path: pWaves, fullPage: false });
  saved.push({ path: pWaves, desc: 'Dashboard v3 default Music Lab 3D Waves + dark pixel-bevel UI + dwarf mascot (1440x900)' });

  // 2) dash_v3_modal.png — click "DSP Split" button to capture animated Noise vs Audio popup
  console.log('[qa-v3] Opening DSP Split modal ...');
  const clickedModal = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('button')];
    const target = btns.find((b) => /DSP\s*Split/i.test(b.textContent || ''));
    if (target) {
      target.click();
      return target.textContent.trim();
    }
    return null;
  });
  if (clickedModal) {
    await new Promise((r) => setTimeout(r, 900));
    const pModal = path.join(OUT_DIR, 'dash_v3_modal.png');
    await page.screenshot({ path: pModal, fullPage: false });
    saved.push({ path: pModal, desc: `Dashboard v3 "${clickedModal}" Noise vs Audio animated popup (1440x900)` });
  } else {
    errors.push('[qa-v3] Could not find "DSP Split" button on /?sim=1');
  }

  // 3-5) /intro 17-beat v3 shots
  console.log('[qa-v3] Loading /intro ...');
  await page.goto(`${BASE_URL}/intro`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await new Promise((r) => setTimeout(r, 2400));

  const introBase = await page.evaluate(async () => {
    await document.fonts.ready;
    const loadedFonts = [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family}:${f.weight}`))];
    const dotCount = document.querySelectorAll('#act-dots .act-dot').length;
    const runway = document.getElementById('scroll-runway');
    return {
      loadedFonts,
      dotCount,
      runwayHeightStyle: runway ? runway.style.height : null,
    };
  });

  const beats = [
    { p: 0.83, name: 'intro_v3_b14_line1.png', desc: 'Intro v3 Beat 14 (Tap 1, p=0.83): Line 1 only in crisp white' },
    { p: 0.88, name: 'intro_v3_b15_line2.png', desc: 'Intro v3 Beat 15 (Tap 2, p=0.88): Line 1 dimmed + Line 2 bright (Image 3)' },
    { p: 0.98, name: 'intro_v3_b17_mascot.png', desc: 'Intro v3 Beat 17 (p=0.98): Dwarf mascot top-center above 04 / LIVE SIGNAL PREVIEW + dark pixel-bevel buttons' },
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
      errors.push(`[qa-v3] window.__setIntroProgress missing for p=${b.p}`);
      break;
    }
    await new Promise((r) => setTimeout(r, 650));

    beatChecks[b.name] = await page.evaluate((p) => {
      if (p < 0.9) {
        const l1 = document.querySelector('.kinetic-line-1');
        const l2 = document.querySelector('.kinetic-line-2');
        return {
          l1Text: l1?.textContent.trim(),
          l1Opacity: l1 ? getComputedStyle(l1).opacity : null,
          l2Text: l2?.textContent.trim(),
          l2Opacity: l2 ? getComputedStyle(l2).opacity : null,
        };
      }
      const topChrome = document.getElementById('top-chrome')?.getBoundingClientRect();
      const mascot = document.querySelector('.mascot-hero-dock')?.getBoundingClientRect();
      const topline = document.querySelector('.portal-topline')?.getBoundingClientRect();
      const ctaRow = document.querySelector('.portal-cta-row')?.getBoundingClientRect();
      const mascotCanvas = document.getElementById('core7-mascot');
      return {
        mascotSize: mascotCanvas ? `${mascotCanvas.width}x${mascotCanvas.height}` : null,
        topChromeBottom: topChrome ? Math.round(topChrome.bottom) : null,
        mascotTop: mascot ? Math.round(mascot.top) : null,
        mascotBottom: mascot ? Math.round(mascot.bottom) : null,
        toplineTop: topline ? Math.round(topline.top) : null,
        mascotAboveTopline: mascot && topline ? mascot.bottom <= topline.top : false,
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
