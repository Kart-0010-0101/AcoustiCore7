// v8 QA verifier: unmistakable visual mask layers on both 2D Mask EQ and 3D Waves.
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

  // Click Notch 500 Hz -> Apply Mask -> capture 2D hatched mask layer
  await page.evaluate(async () => {
    document.querySelector('[data-preset="notch500"]').click();
    await new Promise((r) => setTimeout(r, 80));
    document.getElementById('btnApply').click();
    await new Promise((r) => setTimeout(r, 160));
  });
  await page.screenshot({ path: path.join(OUT_DIR, 'dash_v8_mask2d.png'), fullPage: false });

  // Also test staged dashed pending preview on Bearing 2-10k (without applying yet)
  await page.evaluate(async () => {
    document.querySelector('[data-preset="bearing"]').click();
    await new Promise((r) => setTimeout(r, 120));
  });
  await page.screenshot({ path: path.join(OUT_DIR, 'dash_v8_pending2d.png'), fullPage: false });

  // Apply Bearing 2-10k (has both 0x red notch AND 4x rose critical!) and switch to 3D Waves
  await page.evaluate(async () => {
    document.getElementById('btnApply').click();
    await new Promise((r) => setTimeout(r, 100));
    document.getElementById('tab3d').click();
  });
  await new Promise((r) => setTimeout(r, 1700));

  const check3d = await page.evaluate(() => {
    const badge = document.querySelector('.spec3d-mask-badge');
    const a = document.querySelector('.analyzer-card').getBoundingClientRect();
    const s = document.querySelector('aside').getBoundingClientRect();
    return {
      badgeVisible: badge ? getComputedStyle(badge).display !== 'none' : false,
      badgeText: badge ? badge.textContent.trim() : null,
      row3DeltaTop: Math.round(Math.abs(a.top - s.top)),
      row3DeltaBottom: Math.round(Math.abs(a.bottom - s.bottom)),
    };
  });
  await page.screenshot({ path: path.join(OUT_DIR, 'dash_v8_mask3d.png'), fullPage: false });

  await browser.close();

  console.log('=== V8 MASK CHECK ===');
  console.log(JSON.stringify(check3d, null, 2));
  console.log(`=== HTTP >=400 (${httpFails.length}) ===`);
  for (const h of httpFails) console.log(h);
  console.log(`=== ERRORS (${errors.length}) ===`);
  for (const e of errors) console.log(e);

  if (errors.length || httpFails.length || !check3d.badgeVisible || check3d.row3DeltaTop > 0 || check3d.row3DeltaBottom > 0) {
    process.exitCode = 1;
  }
}

run().catch((err) => {
  console.error(err.stack || err.message || err);
  process.exit(1);
});
