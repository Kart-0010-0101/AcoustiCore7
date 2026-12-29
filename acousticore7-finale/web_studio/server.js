'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const ESP32_WS_URL = process.env.ESP32_WS_URL || 'ws://192.168.4.1/ws';
const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const NODE_MODULES = path.join(ROOT_DIR, 'node_modules');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.map': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
};

const REPORTS_MEDIA_DIR = path.join(PUBLIC_DIR, 'assets', 'reports');
const REPORT_CANDIDATES = {
  theory: ['theory_wiring.svg', 'theory_wiring.png', 'theory_wiring.jpg', 'theory_wiring.jpeg', 'theory_wiring.webp'],
  prototype: ['prototype_breadboard.jpg', 'prototype_breadboard.png', 'prototype_breadboard.jpeg', 'prototype_breadboard.webp', 'prototype_breadboard.mp4', 'prototype_breadboard.webm'],
  perfboard: ['perfboard_array.jpg', 'perfboard_array.png', 'perfboard_array.jpeg', 'perfboard_array.webp'],
  mvp: ['mvp_hardware.jpg', 'mvp_hardware.png', 'mvp_hardware.jpeg', 'mvp_hardware.webp', 'mvp_hardware.mp4'],
  mvpStudio: ['mvp_studio.jpg', 'mvp_studio.png', 'mvp_studio.jpeg', 'mvp_studio.webp'],
};

function findReportMedia(key) {
  for (const name of REPORT_CANDIDATES[key]) {
    const full = path.join(REPORTS_MEDIA_DIR, name);
    if (fs.existsSync(full) && fs.statSync(full).isFile()) {
      return `/assets/reports/${name}`;
    }
  }
  return null;
}

function safeJoin(base, relPath) {
  const clean = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
  const full = path.join(base, clean);
  if (!full.startsWith(base)) return null;
  return full;
}

function serveFile(res, filePath) {
  if (!filePath) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
    });
    fs.createReadStream(filePath).pipe(res);
  });
}

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);

  if (urlPath === '/favicon.ico') {
    res.writeHead(204);
    res.end();
    return;
  }
  if (urlPath === '/' || urlPath === '/index.html') {
    return serveFile(res, path.join(PUBLIC_DIR, 'index.html'));
  }
  if (urlPath === '/intro' || urlPath === '/intro.html') {
    return serveFile(res, path.join(PUBLIC_DIR, 'intro.html'));
  }
  if (urlPath === '/reports' || urlPath === '/reports.html') {
    return serveFile(res, path.join(PUBLIC_DIR, 'reports.html'));
  }
  if (urlPath === '/api/reports-media') {
    const payload = {
      theory: findReportMedia('theory'),
      prototype: findReportMedia('prototype'),
      perfboard: findReportMedia('perfboard'),
      mvp: findReportMedia('mvp'),
      mvpStudio: findReportMedia('mvpStudio'),
    };
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-cache',
    });
    res.end(JSON.stringify(payload));
    return;
  }
  if (urlPath.startsWith('/vendor/three/')) {
    return serveFile(res, safeJoin(path.join(NODE_MODULES, 'three'), urlPath.slice('/vendor/three/'.length)));
  }
  if (urlPath.startsWith('/vendor/gsap/')) {
    return serveFile(res, safeJoin(path.join(NODE_MODULES, 'gsap'), urlPath.slice('/vendor/gsap/'.length)));
  }
  if (urlPath.startsWith('/vendor/fonts/')) {
    return serveFile(
      res,
      safeJoin(path.join(NODE_MODULES, '@fontsource', 'space-grotesk'), urlPath.slice('/vendor/fonts/'.length))
    );
  }
  if (urlPath.startsWith('/vendor/fonts-pixel/')) {
    return serveFile(
      res,
      safeJoin(path.join(NODE_MODULES, '@fontsource', 'silkscreen'), urlPath.slice('/vendor/fonts-pixel/'.length))
    );
  }
  if (urlPath.startsWith('/css/') || urlPath.startsWith('/js/')) {
    return serveFile(res, safeJoin(PUBLIC_DIR, urlPath.slice(1)));
  }

  // Fallback for any other asset inside public/
  return serveFile(res, safeJoin(PUBLIC_DIR, urlPath.slice(1)));
});

// Graceful optional WebSocket proxy to ESP32-C3 (ws://192.168.4.1/ws)
let WebSocketLib = null;
try {
  WebSocketLib = require('ws');
} catch (_) {
  console.warn('[ws] Optional "ws" package not installed; HTTP server running without WS proxy.');
}

if (WebSocketLib) {
  const wss = new WebSocketLib.WebSocketServer({ server, path: '/ws' });
  const browserClients = new Set();
  let upstream = null;
  let retryTimer = null;

  function scheduleReconnect() {
    if (retryTimer || browserClients.size === 0) return;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      connectUpstream();
    }, 2000);
  }

  function connectUpstream() {
    if (upstream && (upstream.readyState === WebSocketLib.OPEN || upstream.readyState === WebSocketLib.CONNECTING)) {
      return;
    }
    try {
      const ws = new WebSocketLib(ESP32_WS_URL, { handshakeTimeout: 2000 });
      ws.binaryType = 'nodebuffer';
      upstream = ws;

      ws.on('open', () => {
        console.log(`[ws] Connected upstream to ${ESP32_WS_URL}`);
      });

      ws.on('message', (data, isBinary) => {
        for (const client of browserClients) {
          if (client.readyState === WebSocketLib.OPEN) {
            client.send(data, { binary: isBinary });
          }
        }
      });

      ws.on('error', () => {
        // ESP32 offline or unreachable; silently wait and retry.
      });

      ws.on('close', () => {
        if (upstream === ws) upstream = null;
        scheduleReconnect();
      });
    } catch (_) {
      upstream = null;
      scheduleReconnect();
    }
  }

  wss.on('connection', (client) => {
    browserClients.add(client);
    connectUpstream();

    client.on('message', (data, isBinary) => {
      if (upstream && upstream.readyState === WebSocketLib.OPEN) {
        upstream.send(data, { binary: isBinary });
      }
    });

    client.on('close', () => {
      browserClients.delete(client);
      if (browserClients.size === 0 && retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
    });

    client.on('error', () => {});
  });
}

server.listen(PORT, '127.0.0.1', () => {
  console.log(`AcoustiCore-7 Web Studio listening at http://localhost:${PORT}`);
  console.log(`  Dashboard : http://localhost:${PORT}/`);
  console.log(`  3D Intro  : http://localhost:${PORT}/intro`);
  console.log(`  Reports   : http://localhost:${PORT}/reports`);
  console.log(`  WS Proxy  : ws://localhost:${PORT}/ws -> ${ESP32_WS_URL}`);
});
