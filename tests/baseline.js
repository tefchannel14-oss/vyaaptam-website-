'use strict';

/**
 * Local SEO & API Baseline Recorder / Regression Checker
 * Zero external dependencies (Node built-in modules + global fetch).
 *
 * Usage:
 *   Record baseline:    node tests/baseline.js
 *   Compare regression: node tests/baseline.js --compare
 */

const fs = require('fs');
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '..');
const SITEMAP_PATH = path.join(ROOT_DIR, 'site', 'sitemap.xml');
const BASELINE_PATH = path.join(__dirname, 'baseline.json');
const MAX_HOPS = 5;

const LEGACY_URLS = [
  '/about-us',
  '/contact-us',
  '/digital-tech-insider-blog',
  '/whatsapp-marketing-for-businesses-in-india',
  '/seo-checklist-2025-free-download',
  '/how-to-rank-in-google-sge-seo-tips-for-2026',
  '/blog/fake-random-xyz',
  '/about.html',
  '/?p=3685'
];

const API_GET_ENDPOINTS = [
  '/api/content?type=settings',
  '/api/content?type=team',
  '/api/content?type=brands',
  '/api/content?type=seo&route=/',
  '/api/leads',
  '/api/admin-leads',
  '/api/admin-stats',
  '/api/upload',
  '/api/auth-otp',
  '/api/mcp'
];

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
    srv.on('error', reject);
  });
}

function readSitemapPaths() {
  const xml = fs.readFileSync(SITEMAP_PATH, 'utf8');
  const matches = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)];
  const paths = [];
  for (const m of matches) {
    try {
      const u = new URL(m[1].trim());
      paths.push(u.pathname + (u.search || ''));
    } catch (_) {
      // Ignore malformed loc entry
    }
  }
  return paths;
}

async function waitForServer(baseUrl, timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      await fetch(`${baseUrl}/`, { method: 'GET', redirect: 'manual' });
      return;
    } catch (_) {
      await new Promise((r) => setTimeout(r, 150));
    }
  }
  throw new Error(`Timed out waiting for local server at ${baseUrl}`);
}

function normalizeToLocal(location, currentUrl, baseUrl) {
  const resolved = new URL(location, currentUrl);
  // Keep hash/search intact; rewrite host to local server only when following vyaaptam.com/localhost hops
  if (resolved.hostname === 'vyaaptam.com' || resolved.hostname === 'www.vyaaptam.com') {
    return `${baseUrl}${resolved.pathname}${resolved.search}${resolved.hash}`;
  }
  return resolved.toString();
}

function stripOrigin(targetUrl, baseUrl) {
  if (!targetUrl) return targetUrl;
  return targetUrl.startsWith(baseUrl) ? targetUrl.slice(baseUrl.length) || '/' : targetUrl;
}

async function traceUrl(baseUrl, requestPath) {
  let currentUrl = `${baseUrl}${requestPath}`;
  const hops = [];
  let finalStatus = null;
  let finalLocation = null;
  let loopDetected = false;
  const seen = new Set();

  for (let i = 0; i <= MAX_HOPS; i++) {
    if (seen.has(currentUrl)) {
      loopDetected = true;
      break;
    }
    seen.add(currentUrl);

    const res = await fetch(currentUrl, {
      method: 'GET',
      redirect: 'manual',
      headers: { 'Accept': 'text/html,application/json;q=0.9,*/*;q=0.8' }
    });
    const status = res.status;
    const rawLocation = res.headers.get('location');
    finalStatus = status;
    finalLocation = rawLocation || null;

    // Drain body so sockets close cleanly
    try { await res.arrayBuffer(); } catch (_) {}

    hops.push({
      url: stripOrigin(currentUrl, baseUrl),
      status,
      location: rawLocation || null
    });

    if (status >= 300 && status < 400 && rawLocation && i < MAX_HOPS) {
      currentUrl = normalizeToLocal(rawLocation, currentUrl, baseUrl);
      continue;
    }
    break;
  }

  return {
    path: requestPath,
    status: hops[0] ? hops[0].status : finalStatus,
    location: hops[0] ? hops[0].location : finalLocation,
    finalStatus,
    finalUrl: stripOrigin(currentUrl, baseUrl),
    hopCount: Math.max(0, hops.length - 1),
    loopDetected,
    hops
  };
}

async function run() {
  const isCompare = process.argv.includes('--compare');
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  const child = spawn(process.execPath, [path.join(ROOT_DIR, 'server.js')], {
    cwd: ROOT_DIR,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  try {
    await waitForServer(baseUrl);

    const sitemapPaths = readSitemapPaths();
    const groups = [
      { category: 'sitemap', paths: sitemapPaths },
      { category: 'legacy', paths: LEGACY_URLS },
      { category: 'api', paths: API_GET_ENDPOINTS }
    ];

    const results = {
      generatedAt: new Date().toISOString(),
      maxHops: MAX_HOPS,
      summary: { sitemap: 0, legacy: 0, api: 0, total: 0 },
      entries: {}
    };

    for (const g of groups) {
      results.entries[g.category] = [];
      for (const p of g.paths) {
        const entry = await traceUrl(baseUrl, p);
        results.entries[g.category].push(entry);
      }
      results.summary[g.category] = results.entries[g.category].length;
      results.summary.total += results.entries[g.category].length;
    }

    if (isCompare) {
      if (!fs.existsSync(BASELINE_PATH)) {
        throw new Error(`No baseline found at ${BASELINE_PATH}. Run "node tests/baseline.js" first.`);
      }
      const baseline = JSON.parse(fs.readFileSync(BASELINE_PATH, 'utf8'));
      const diffs = [];

      for (const cat of ['sitemap', 'legacy', 'api']) {
        const oldMap = new Map((baseline.entries[cat] || []).map((e) => [e.path, e]));
        const newMap = new Map((results.entries[cat] || []).map((e) => [e.path, e]));

        for (const [p, oldE] of oldMap.entries()) {
          const newE = newMap.get(p);
          if (!newE) {
            diffs.push(`[REMOVED] ${cat} ${p}`);
            continue;
          }
          if (
            oldE.status !== newE.status ||
            oldE.location !== newE.location ||
            oldE.finalStatus !== newE.finalStatus ||
            oldE.finalUrl !== newE.finalUrl
          ) {
            diffs.push(
              `[CHANGED] ${cat} ${p} | ` +
              `before: ${oldE.status} -> ${oldE.finalStatus} (${oldE.finalUrl}, loc=${oldE.location}) | ` +
              `after: ${newE.status} -> ${newE.finalStatus} (${newE.finalUrl}, loc=${newE.location})`
            );
          }
        }
        for (const p of newMap.keys()) {
          if (!oldMap.has(p)) {
            const newE = newMap.get(p);
            diffs.push(`[ADDED] ${cat} ${p} | ${newE.status} -> ${newE.finalStatus} (${newE.finalUrl})`);
          }
        }
      }

      if (diffs.length === 0) {
        console.log(`BASELINE_COMPARE_OK: 0 regressions across ${results.summary.total} URLs.`);
        process.exitCode = 0;
      } else {
        console.log(`BASELINE_COMPARE_DIFFS (${diffs.length}):`);
        for (const d of diffs) console.log('  ' + d);
        process.exitCode = 1;
      }
    } else {
      fs.writeFileSync(BASELINE_PATH, JSON.stringify(results, null, 2) + '\n', 'utf8');
      console.log(`BASELINE_SAVED: ${BASELINE_PATH}`);
      console.log(
        `SUMMARY: sitemap=${results.summary.sitemap}, legacy=${results.summary.legacy}, ` +
        `api=${results.summary.api}, total=${results.summary.total}`
      );
    }
  } finally {
    child.kill('SIGTERM');
  }
}

run().catch((err) => {
  console.error('BASELINE_FAILED:', err.message);
  process.exit(1);
});
