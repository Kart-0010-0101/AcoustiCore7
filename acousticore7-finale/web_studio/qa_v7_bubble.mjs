// v7 QA verifier: 2D default tab order, mascot speech bubble behavior & overlap check, 3D switch sanity.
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

  const check = await page.evaluate(async () => {
    await document.fonts.ready;
    const tab2d = document.getElementById('tab2d');
    const tab3d = document.getElementById('tab3d');
    const r2d = tab2d.getBoundingClientRect();
    const r3d = tab3d.getBoundingClientRect();
    const wrap2d = document.getElementById('spec2dWrap');
    const mount3d = document.getElementById('spec3dMount');

    const title = document.querySelector('.console-head .panel-title').getBoundingClientRect();
    const bubble = document.getElementById('mascotBubble');
    const rBub = bubble.getBoundingClientRect();
    const mascot = document.getElementById('mascotCanvas').getBoundingClientRect();
    const analyzer = document.querySelector('.analyzer-card').getBoundingClientRect();
    const aside = document.querySelector('aside').getBoundingClientRect();

    const initBubble = bubble.textContent.trim();

    // Test preset -> staged bubble
    document.querySelector('[data-preset="notch500"]').click();
    await new Promise((r) => setTimeout(r, 80));
    const stagedBubble = bubble.textContent.trim();

    // Test apply -> committed bubble
    document.getElementById('btnApply').click();
    await new Promise((r) => setTimeout(r, 100));
    const appliedBubble = bubble.textContent.trim();

    return {
      tab2dLeftOfTab3d: r2d.left < r3d.left,
      tab2dActive: tab2d.classList.contains('active'),
      tab3dActive: tab3d.classList.contains('active'),
      spec2dVisible: !wrap2d.hidden,
      spec3dHidden: mount3d.hidden,
      bubbleFitsBetweenTitleAndMascot: rBub.left >= title.right + 4 && rBub.right <= mascot.left - 4,
      bubbleClipped: bubble.scrollWidth > bubble.clientWidth + 1,
      row3DeltaTop: Math.round(Math.abs(analyzer.top - aside.top)),
      row3DeltaBottom: Math.round(Math.abs(analyzer.bottom - aside.bottom)),
      initBubble,
      stagedBubble,
      appliedBubble,
    };
  });

  await page.screenshot({ path: path.join(OUT_DIR, 'dash_v7_bubble.png'), fullPage: false });

  // Also test switching to 3D Waves cleanly
  const switch3d = await page.evaluate(async () => {
    document.getElementById('tab3d').click();
    await new Promise((r) => setTimeout(r, 1400));
    const bubble = document.getElementById('mascotBubble').textContent.trim();
    const mount3d = document.getElementById('spec3dMount');
    const canvas3d = mount3d.querySelector('canvas');
    return {
      spec3dVisible: !mount3d.hidden,
      has3dCanvas: Boolean(canvas3d),
      bubbleAfter3d: bubble,
    };
  });

  await browser.close();

  console.log('=== V7 CHECK ===');
  console.log(JSON.stringify({ ...check, switch3d }, null, 2));
  console.log(`=== HTTP >=400 (${httpFails.length}) ===`);
  for (const h of httpFails) console.log(h);
  console.log(`=== ERRORS (${errors.length}) ===`);
  for (const e of errors) console.log(e);

  if (
    errors.length ||
    httpFails.length ||
    !check.tab2dLeftOfTab3d ||
    !check.tab2dActive ||
    !check.spec2dVisible ||
    !check.spec3dHidden ||
    !check.bubbleFitsBetweenTitleAndMascot ||
    check.stagedBubble !== 'STAGED! HIT APPLY' ||
    check.appliedBubble !== 'MASK COMMITTED!' ||
    !switch3d.spec3dVisible ||
    !switch3d.has3dCanvas
  ) {
    process.exitCode = 1;
  }
}

run().catch((err) => {
  console.error(err.stack || err.message || err);
  process.exit(1);
});
