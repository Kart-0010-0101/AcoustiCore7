// v5 QA screenshot verifier for AcoustiCore-7 `/` (Signal Amber accent) and `/reports`.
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

  // 1) Dashboard /?sim=1
  await page.goto(`${BASE_URL}/?sim=1`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await new Promise((r) => setTimeout(r, 2200));

  const dashMetrics = await page.evaluate(async () => {
    await document.fonts.ready;
    const loadedFonts = [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family}:${f.weight}`))];
    const row3Left = document.querySelector('.analyzer-card');
    const row3Right = document.querySelector('aside');
    const lRect = row3Left ? row3Left.getBoundingClientRect() : null;
    const rRect = row3Right ? row3Right.getBoundingClientRect() : null;
    const topbar = document.querySelector('.topbar');
    const reportsLink = document.querySelector('a[href="/reports"]');
    const applyBtn = document.getElementById('btnApply');
    return {
      loadedFonts,
      topbarHeight: topbar ? Math.round(topbar.getBoundingClientRect().height) : null,
      topbarBorderTopColor: topbar ? getComputedStyle(topbar).borderTopColor : null,
      hasReportsLink: Boolean(reportsLink),
      applyBtnBg: applyBtn ? getComputedStyle(applyBtn).backgroundColor : null,
      scrollOverflow: document.documentElement.scrollHeight > window.innerHeight + 2,
      row3DeltaTop: lRect && rRect ? Math.round(Math.abs(lRect.top - rRect.top)) : null,
      row3DeltaBottom: lRect && rRect ? Math.round(Math.abs(lRect.bottom - rRect.bottom)) : null,
    };
  });

  const pDash = path.join(OUT_DIR, 'dash_v5_amber.png');
  await page.screenshot({ path: pDash, fullPage: false });

  // 2) Reports /reports
  await page.goto(`${BASE_URL}/reports`, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await new Promise((r) => setTimeout(r, 1000));

  const reportsMetrics = await page.evaluate(async () => {
    await document.fonts.ready;
    const cards = [...document.querySelectorAll('.stage-card')];
    const rects = cards.map((c) => {
      const r = c.getBoundingClientRect();
      return { slot: c.dataset.slot, top: Math.round(r.top), bottom: Math.round(r.bottom), width: Math.round(r.width) };
    });
    const placeholders = [...document.querySelectorAll('.placeholder')].filter((p) => !p.hidden).length;
    return {
      loadedFonts: [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => `${f.family}:${f.weight}`))],
      cardCount: cards.length,
      rects,
      visiblePlaceholders: placeholders,
      docHeight: document.documentElement.scrollHeight,
      viewportHeight: window.innerHeight,
      horizOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    };
  });

  const pReports = path.join(OUT_DIR, 'reports_v5.png');
  await page.screenshot({ path: pReports, fullPage: true });

  await browser.close();

  console.log('=== DASH V5 METRICS ===');
  console.log(JSON.stringify(dashMetrics, null, 2));
  console.log('=== REPORTS V5 METRICS ===');
  console.log(JSON.stringify(reportsMetrics, null, 2));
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
