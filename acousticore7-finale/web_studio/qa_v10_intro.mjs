// v10 QA verifier & exporter: 19-beat /intro FSM (Beat 17), Hierarchical Verilog RTL (Beat 18), Portal (Beat 19)
// Also exports high-res 13_top_level_module_hierarchy.png into verification/THEORETICAL_WAVEFORMS_COMPARE/.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const puppeteer = require('C:\\Users\\lapto\\Desktop\\demo\\BEN\\tools\\video-studio\\node_modules\\puppeteer-core');

const BASE_URL = process.argv[2] || 'http://127.0.0.1:3099';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const OUT_DIR = 'C:\\Users\\lapto\\.gemini\\antigravity\\brain\\d8af45da-86f0-4265-aa4a-c2a2a732d4a9\\qa_shots';
const COMPARE_PNG = 'c:\\Users\\lapto\\Desktop\\demo\\synthesize-fpga-hackathon\\acousticore7-finale\\verification\\THEORETICAL_WAVEFORMS_COMPARE\\13_top_level_module_hierarchy.png';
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
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[console.error] ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[pageerror] ${e.message}`));
  page.on('response', (r) => { if (r.status() >= 400) httpFails.push(`[http ${r.status()}] ${r.url()}`); });

  await page.goto(`${BASE_URL}/intro`, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await new Promise((r) => setTimeout(r, 2000));

  const meta = await page.evaluate(async () => {
    await document.fonts.ready;
    return {
      dotCount: document.querySelectorAll('#act-dots .act-dot').length,
      runwayHeight: document.getElementById('scroll-runway')?.style.height,
    };
  });

  const checks = {};
  for (const b of [
    { p: 0.925, name: 'intro_v5_b17_fsm.png', id: 'hud-fsm' },
    { p: 0.960, name: 'intro_v5_b18_arch.png', id: 'hud-arch' },
    { p: 0.990, name: 'intro_v5_b19_portal.png', id: 'hud-portal' },
  ]) {
    await page.evaluate((p) => window.__setIntroProgress(p), b.p);
    await new Promise((r) => setTimeout(r, 700));
    checks[b.name] = await page.evaluate((id) => {
      const el = document.getElementById(id);
      const others = ['hud-fsm', 'hud-arch', 'hud-portal'].filter((x) => x !== id).map((x) => ({
        id: x,
        opacity: Number(getComputedStyle(document.getElementById(x)).opacity),
      }));
      return {
        opacity: el ? Number(getComputedStyle(el).opacity) : 0,
        otherMaxOpacity: Math.max(...others.map((o) => o.opacity)),
        fitsViewport: el ? el.scrollHeight <= window.innerHeight + 2 : false,
      };
    }, b.id);
    await page.screenshot({ path: path.join(OUT_DIR, b.name), fullPage: false });
  }

  // Export clean high-res 13_top_level_module_hierarchy.png at 1920x1080 (deviceScaleFactor 1 -> razor sharp)
  await page.setViewport({ width: 1600, height: 900, deviceScaleFactor: 1.5 });
  await page.evaluate(() => window.__setIntroProgress(0.960));
  await new Promise((r) => setTimeout(r, 500));
  const archFrame = await page.$('#hud-arch .fsm-stage');
  await archFrame.screenshot({ path: COMPARE_PNG });

  await browser.close();

  console.log('=== V10 INTRO CHECK ===');
  console.log(JSON.stringify({ meta, checks, comparePngBytes: fs.statSync(COMPARE_PNG).size }, null, 2));
  console.log(`=== HTTP >=400 (${httpFails.length}) ===`);
  for (const h of httpFails) console.log(h);
  console.log(`=== ERRORS (${errors.length}) ===`);
  for (const e of errors) console.log(e);

  if (
    errors.length ||
    httpFails.length ||
    meta.dotCount !== 19 ||
    checks['intro_v5_b17_fsm.png'].opacity < 0.99 ||
    checks['intro_v5_b18_arch.png'].opacity < 0.99 ||
    checks['intro_v5_b19_portal.png'].opacity < 0.99 ||
    checks['intro_v5_b17_fsm.png'].otherMaxOpacity > 0.01 ||
    checks['intro_v5_b18_arch.png'].otherMaxOpacity > 0.01 ||
    checks['intro_v5_b19_portal.png'].otherMaxOpacity > 0.01
  ) {
    process.exitCode = 1;
  }
}

run().catch((err) => { console.error(err); process.exit(1); });
