// v9 interactive QA verifier: real mouse drag-to-mask in 2D (default 0x brush!) + real Shift+Drag in 3D Waves.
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
  const errors = [];
  const httpFails = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`[console.error] ${msg.text()}`);
  });
  page.on('pageerror', (err) => errors.push(`[pageerror] ${err.message}`));
  page.on('response', (res) => {
    if (res.status() >= 400) httpFails.push(`[http ${res.status()}] ${res.url()}`);
  });

  await page.goto(`${BASE_URL}/?sim=1`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await new Promise((r) => setTimeout(r, 1200));

  // Verify 0x is active by default (no brush button clicked!)
  const default0xActive = await page.evaluate(() =>
    document.querySelector('[data-w="0"]').classList.contains('active')
  );
  const crcBefore = await page.evaluate(() => document.getElementById('crcText').textContent);

  // Real mouse drag across 2D spectrogram from ~20% to ~35% width
  const specBox = await page.evaluate(() => {
    const r = document.getElementById('specCanvas').getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  });
  await page.mouse.move(specBox.x + specBox.w * 0.22, specBox.y + specBox.h * 0.5);
  await page.mouse.down();
  await page.mouse.move(specBox.x + specBox.w * 0.36, specBox.y + specBox.h * 0.5, { steps: 10 });
  await page.mouse.up();
  await new Promise((r) => setTimeout(r, 160));

  const drag2d = await page.evaluate(() => ({
    btnDirty: document.getElementById('btnApply').classList.contains('btn-dirty'),
    btnText: document.getElementById('btnApply').textContent.trim(),
    bubble: document.getElementById('mascotBubble').textContent.trim(),
    hover: document.getElementById('hoverInfo').textContent.trim(),
  }));
  await page.screenshot({ path: path.join(OUT_DIR, 'dash_v9_drag2d_pending.png'), fullPage: false });

  // Commit 2D drag mask via Apply Mask
  await page.click('#btnApply');
  await new Promise((r) => setTimeout(r, 500));
  const applied2d = await page.evaluate(() => ({
    crcAfter: document.getElementById('crcText').textContent,
    btnApplied: document.getElementById('btnApply').classList.contains('btn-applied'),
    bubble: document.getElementById('mascotBubble').textContent.trim(),
  }));
  await page.screenshot({ path: path.join(OUT_DIR, 'dash_v9_drag2d_applied.png'), fullPage: false });

  // Reset -> switch to 3D Waves -> real Shift+Drag across 3D mountain
  await page.click('#btnResetMask');
  await new Promise((r) => setTimeout(r, 100));
  await page.click('#tab3d');
  await new Promise((r) => setTimeout(r, 1400));

  const box3d = await page.evaluate(() => {
    const r = document.getElementById('spec3dMount').getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  });
  await page.keyboard.down('Shift');
  await page.mouse.move(box3d.x + box3d.w * 0.35, box3d.y + box3d.h * 0.65);
  await page.mouse.down();
  await page.mouse.move(box3d.x + box3d.w * 0.50, box3d.y + box3d.h * 0.65, { steps: 10 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await new Promise((r) => setTimeout(r, 250));

  const staged3d = await page.evaluate(() => {
    const badge = document.querySelector('.spec3d-mask-badge');
    return {
      btnDirty: document.getElementById('btnApply').classList.contains('btn-dirty'),
      badgeText: badge ? badge.textContent.trim() : null,
    };
  });

  await page.click('#btnApply');
  await new Promise((r) => setTimeout(r, 550));
  const applied3d = await page.evaluate(() => {
    const badge = document.querySelector('.spec3d-mask-badge');
    const a = document.querySelector('.analyzer-card').getBoundingClientRect();
    const s = document.querySelector('aside').getBoundingClientRect();
    return {
      badgeText: badge ? badge.textContent.trim() : null,
      row3DeltaTop: Math.round(Math.abs(a.top - s.top)),
      row3DeltaBottom: Math.round(Math.abs(a.bottom - s.bottom)),
    };
  });
  await page.screenshot({ path: path.join(OUT_DIR, 'dash_v9_shift3d.png'), fullPage: false });

  await browser.close();

  console.log('=== V9 DRAG QA ===');
  console.log(JSON.stringify({ default0xActive, crcBefore, drag2d, applied2d, staged3d, applied3d }, null, 2));
  console.log(`=== HTTP >=400 (${httpFails.length}) ===`);
  for (const h of httpFails) console.log(h);
  console.log(`=== ERRORS (${errors.length}) ===`);
  for (const e of errors) console.log(e);

  if (
    errors.length ||
    httpFails.length ||
    !default0xActive ||
    !drag2d.btnDirty ||
    drag2d.bubble !== 'MASK EDITED! APPLY?' ||
    applied2d.crcAfter === crcBefore ||
    !staged3d.btnDirty ||
    !staged3d.badgeText?.startsWith('STAGED MASK:') ||
    !applied3d.badgeText?.startsWith('MASK LAYER:') ||
    applied3d.row3DeltaTop > 0 ||
    applied3d.row3DeltaBottom > 0
  ) {
    process.exitCode = 1;
  }
}

run().catch((err) => {
  console.error(err.stack || err.message || err);
  process.exit(1);
});
