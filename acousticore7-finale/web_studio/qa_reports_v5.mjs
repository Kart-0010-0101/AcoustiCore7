// v6 interactive QA verifier for AcoustiCore-7 `/` Apply Mask flow and 4-column game-HUD `/reports`.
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

  // 1) Dashboard /?sim=1 — interactive Apply Mask workflow verification
  await page.goto(`${BASE_URL}/?sim=1`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await new Promise((r) => setTimeout(r, 1800));

  const applyTest = await page.evaluate(async () => {
    const parseL1 = () => Number((document.getElementById('valL1')?.textContent || '0').replace(/,/g, ''));
    const getCrc = () => document.getElementById('crcText')?.textContent || '';
    const btn = document.getElementById('btnApply');
    const notchBtn = document.querySelector('[data-preset="notch500"]');

    const beforeL1 = parseL1();
    const beforeCrc = getCrc();

    // Step A: Click preset -> should stage draft only (dirty button, L1 unchanged)
    notchBtn.click();
    await new Promise((r) => setTimeout(r, 80));
    const afterPresetDirty = btn.classList.contains('btn-dirty');
    const afterPresetText = btn.textContent.trim();
    const afterPresetL1 = parseL1();
    const afterPresetCrc = getCrc();

    // Step B: Click Apply Mask -> should commit, update CRC, flash green Applied, drop L1
    btn.click();
    await new Promise((r) => setTimeout(r, 100));
    const afterApplyClass = btn.classList.contains('btn-applied');
    const afterApplyText = btn.textContent.trim();
    const afterApplyL1 = parseL1();
    const afterApplyCrc = getCrc();

    return {
      beforeL1,
      beforeCrc,
      afterPresetDirty,
      afterPresetText,
      afterPresetL1,
      afterPresetCrc,
      afterApplyClass,
      afterApplyText,
      afterApplyL1,
      afterApplyCrc,
      l1DroppedOnApply: afterApplyL1 < afterPresetL1,
      crcChangedOnApply: afterApplyCrc !== beforeCrc,
    };
  });

  const pDash = path.join(OUT_DIR, 'dash_v6_apply.png');
  await page.screenshot({ path: pDash, fullPage: false });

  // 2) Reports /reports — 4-column game-HUD + all real images + toggle + lightbox
  await page.goto(`${BASE_URL}/reports`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await new Promise((r) => setTimeout(r, 1400));

  const reportsMetrics = await page.evaluate(async () => {
    await document.fonts.ready;
    const imgs = [...document.querySelectorAll('.media-well img')].map((img) => ({
      src: img.getAttribute('src'),
      complete: img.complete,
      naturalWidth: img.naturalWidth,
      naturalHeight: img.naturalHeight,
    }));
    const cards = [...document.querySelectorAll('.stage-card')].map((c) => {
      const r = c.getBoundingClientRect();
      return { slot: c.dataset.slot, top: Math.round(r.top), bottom: Math.round(r.bottom), width: Math.round(r.width) };
    });
    const mascot = document.getElementById('reportsMascot');
    return {
      loadedFonts: [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family}:${f.weight}`))],
      mascotPresent: Boolean(mascot),
      cardCount: cards.length,
      cards,
      imgs,
      allImgsLoaded: imgs.length === 4 && imgs.every((i) => i.complete && i.naturalWidth > 0),
      docHeight: document.documentElement.scrollHeight,
      viewportHeight: window.innerHeight,
      horizOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    };
  });

  const pReports = path.join(OUT_DIR, 'reports_v6_game.png');
  await page.screenshot({ path: pReports, fullPage: false });

  // Test Bench | Studio toggle + Lightbox
  const interactions = await page.evaluate(async () => {
    const studioBtn = document.querySelector('[data-mvp-view="studio"]');
    studioBtn.click();
    await new Promise((r) => setTimeout(r, 250));
    const mvpImg = document.querySelector('#well-mvp img');
    const swappedSrc = mvpImg ? mvpImg.getAttribute('src') : null;

    const inspectBtn = document.querySelector('[data-inspect="mvp"]');
    inspectBtn.click();
    await new Promise((r) => setTimeout(r, 150));
    const lbOpen = !document.getElementById('lightbox').hidden;
    const lbTitle = document.getElementById('lbTitle').textContent;
    document.getElementById('lbClose').click();
    const lbClosed = document.getElementById('lightbox').hidden;
    return { swappedSrc, lbOpen, lbTitle, lbClosed };
  });

  await browser.close();

  console.log('=== APPLY MASK TEST ===');
  console.log(JSON.stringify(applyTest, null, 2));
  console.log('=== REPORTS V6 METRICS ===');
  console.log(JSON.stringify({ ...reportsMetrics, interactions }, null, 2));
  console.log(`=== HTTP >=400 (${httpFails.length}) ===`);
  for (const h of httpFails) console.log(h);
  console.log(`=== ERRORS (${errors.length}) ===`);
  for (const e of errors) console.log(e);

  if (
    errors.length ||
    httpFails.length ||
    !applyTest.afterPresetDirty ||
    !applyTest.afterApplyClass ||
    !applyTest.l1DroppedOnApply ||
    !applyTest.crcChangedOnApply ||
    !reportsMetrics.allImgsLoaded ||
    reportsMetrics.horizOverflow ||
    reportsMetrics.docHeight > 900 ||
    !interactions.swappedSrc?.includes('mvp_studio.jpg') ||
    !interactions.lbOpen ||
    !interactions.lbClosed
  ) {
    process.exitCode = 1;
  }
}

run().catch((err) => {
  console.error(err.stack || err.message || err);
  process.exit(1);
});
