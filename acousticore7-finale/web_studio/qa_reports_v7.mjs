// Verify /reports layout has zero photo cropping and zero bottom clipping at 1440x900 and 1280x720.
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
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
    defaultViewport: { width: 1440, height: 900 },
  });

  const page = await browser.newPage();
  const errors = [];
  const httpFails = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => { if (r.status() >= 400) httpFails.push(`${r.status()} ${r.url()}`); });

  const results = {};
  for (const vp of [{ w: 1440, h: 900, out: 'reports_v7_1440.png' }, { w: 1280, h: 720, out: 'reports_v7_1280.png' }]) {
    await page.setViewport({ width: vp.w, height: vp.h });
    await page.goto(`${BASE_URL}/reports`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await new Promise((r) => setTimeout(r, 900));
    results[`${vp.w}x${vp.h}`] = await page.evaluate(() => {
      const imgs = [...document.querySelectorAll('.media-well img')].map((img) => {
        const ir = img.getBoundingClientRect();
        const wr = img.closest('.media-well').getBoundingClientRect();
        return {
          src: img.getAttribute('src'),
          objectFit: getComputedStyle(img).objectFit,
          ok: img.complete && img.naturalWidth > 0,
          imgH: Math.round(ir.height),
          wellH: Math.round(wr.height),
          imgW: Math.round(ir.width),
          wellW: Math.round(wr.width),
          fitsInside: ir.height <= wr.height + 0.5 && ir.width <= wr.width + 0.5,
        };
      });
      const ev = document.querySelector('.evidence-panel').getBoundingClientRect();
      return {
        allContain: imgs.every((i) => i.objectFit === 'contain'),
        allFitInside: imgs.every((i) => i.fitsInside),
        allOk: imgs.length === 4 && imgs.every((i) => i.ok),
        docHeight: document.documentElement.scrollHeight,
        evBottom: Math.round(ev.bottom),
        horizOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        imgs,
      };
    });
    await page.screenshot({ path: path.join(OUT_DIR, vp.out), fullPage: true });
  }

  await browser.close();
  console.log(JSON.stringify({ results, errors, httpFails }, null, 2));
  if (errors.length || httpFails.length) process.exitCode = 1;
}

run().catch((err) => { console.error(err); process.exit(1); });
