// server.js - Full-Stack Local Server for Vyaaptam Website
// Serves static frontend and routes /api/* to Netlify serverless functions
try { require('dotenv').config(); } catch(e) {}

// Polyfill WebSocket for Node.js 18 (Hostinger / cPanel)
if (typeof globalThis.WebSocket === 'undefined') {
  globalThis.WebSocket = class DummyWebSocket {
    constructor() {}
    addEventListener() {}
    removeEventListener() {}
    send() {}
    close() {}
  };
}

const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

const leadsHandler = require('./netlify/functions/leads').handler;
const adminLeadsHandler = require('./netlify/functions/admin-leads').handler;
const adminStatsHandler = require('./netlify/functions/admin-stats').handler;
const contentHandler = require('./netlify/functions/content').handler;
const uploadHandler = require('./netlify/functions/upload').handler;
const authOtpHandler = require('./netlify/functions/auth-otp').handler;
const { getTrackingConfig, injectTrackingTags } = require('./netlify/functions/_tracking');

// Pre-warm tracking config cache at startup
getTrackingConfig().catch(() => {});

const PORT = process.env.PORT || 3000;
const SITE_DIR = fs.existsSync(path.join(__dirname, 'dist')) ? path.join(__dirname, 'dist') : path.join(__dirname, 'site');

const RESOLVED_SITE_DIR = path.resolve(SITE_DIR) + path.sep;

const CSP_DIRECTIVES = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://www.google-analytics.com https://*.clarity.ms https://connect.facebook.net",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://www.google-analytics.com https://analytics.google.com https://*.google-analytics.com https://stats.g.doubleclick.net https://*.doubleclick.net https://www.google.com https://*.clarity.ms https://c.clarity.ms https://www.facebook.com https://*.supabase.co",
  "frame-src 'self' https://maps.google.com https://www.google.com https://*.google.com https://www.googletagmanager.com",
  "object-src 'none'",
  "base-uri 'self'",
  "frame-ancestors 'self'",
  "form-action 'self'"
];
if (process.env.NODE_ENV === 'production') {
  CSP_DIRECTIVES.push('upgrade-insecure-requests');
}

const SECURITY_HEADERS = {
  'Content-Security-Policy': CSP_DIRECTIVES.join('; '),
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'X-XSS-Protection': '1; mode=block'
};
if (process.env.NODE_ENV === 'production') {
  SECURITY_HEADERS['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff'
};

async function handleApi(req, res, handler) {
  const parsedUrl = url.parse(req.url, true);
  const isUpload = parsedUrl.pathname === '/api/upload' || parsedUrl.pathname === '/.netlify/functions/upload';
  const maxBytes = isUpload ? 12 * 1024 * 1024 : 1 * 1024 * 1024; // 12MB uploads, 1MB standard APIs

  const chunks = [];
  let receivedBytes = 0;
  let aborted = false;

  req.on('data', chunk => {
    if (aborted) return;
    receivedBytes += chunk.length;
    if (receivedBytes > maxBytes) {
      aborted = true;
      res.writeHead(413, { ...SECURITY_HEADERS, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Request payload exceeds maximum allowed size.' }));
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });

  req.on('end', async () => {
    if (aborted) return;
    const body = Buffer.concat(chunks).toString('utf8');
    const event = {
      httpMethod: req.method,
      path: parsedUrl.pathname,
      headers: req.headers,
      ip: req.socket?.remoteAddress || null,
      queryStringParameters: parsedUrl.query || {},
      body: body
    };

    try {
      const result = await handler(event, {});
      const headers = { ...SECURITY_HEADERS, ...(result.headers || {}) };
      res.writeHead(result.statusCode || 200, headers);
      res.end(result.body || '');
    } catch (err) {
      console.error('API Error:', err);
      res.writeHead(500, { ...SECURITY_HEADERS, 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Internal server error.' }));
    }
  });
}

const AGENT_LINK_HEADER = '</llms.txt>; rel="alternate"; type="text/plain", </.well-known/mcp/server-card.json>; rel="mcp-server-card"; type="application/json", </sitemap.xml>; rel="sitemap"; type="application/xml"';

function wantsMarkdown(req, pathname) {
  const lower = String(pathname || '').toLowerCase();
  if (lower.includes('admin')) return false;
  const accept = String(req.headers['accept'] || '').toLowerCase();
  if (!accept.includes('text/markdown')) return false;
  if (!accept.includes('text/html')) return true;
  return accept.indexOf('text/markdown') < accept.indexOf('text/html');
}

function htmlToAgentMarkdown(html, reqPath) {
  const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
  const descMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]*?)["']/i);
  const canonMatch = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([\s\S]*?)["']/i);
  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  const decode = (s) => String(s || '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ');

  let body = (mainMatch ? mainMatch[1] : html)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<svg[\s\S]*?<\/svg>/gi, '')
    .replace(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi, '\n\n# $1\n')
    .replace(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi, '\n\n## $1\n')
    .replace(/<h3\b[^>]*>([\s\S]*?)<\/h3>/gi, '\n\n### $1\n')
    .replace(/<summary\b[^>]*>([\s\S]*?)<\/summary>/gi, '\n\n### $1\n')
    .replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, '\n- $1')
    .replace(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)')
    .replace(/<p\b[^>]*>([\s\S]*?)<\/p>/gi, '\n\n$1\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  body = decode(body).replace(/[ \t]+/g, ' ').replace(/\n[ \t]+/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  const title = decode(titleMatch ? titleMatch[1].trim() : 'Vyaaptam');
  const desc = decode(descMatch ? descMatch[1].trim() : '');
  const urlStr = canonMatch ? canonMatch[1].trim() : `https://vyaaptam.com${reqPath}`;

  return [
    `# ${title}`,
    desc ? `\n> ${desc}` : '',
    `\nCanonical: ${urlStr}`,
    `\n---\n\n${body}`,
    `\n\n---\nResources: [llms.txt](/llms.txt) | [MCP Server Card](/.well-known/mcp/server-card.json) | [Book Strategy Call](/contact)`
  ].filter(Boolean).join('');
}

function handleMcp(req, res) {
  const mcpCors = {
    ...SECURITY_HEADERS,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    'Content-Type': 'application/json; charset=utf-8'
  };

  if (req.method === 'OPTIONS') {
    res.writeHead(204, mcpCors);
    return res.end();
  }

  const cardPath = path.join(SITE_DIR, '.well-known', 'mcp', 'server-card.json');
  const readCard = () => {
    try {
      return JSON.parse(fs.readFileSync(cardPath, 'utf8'));
    } catch (e) {
      return { name: 'vyaaptam-agency-mcp', version: '1.0.0', endpoint: 'https://vyaaptam.com/api/mcp', tools: [], resources: [] };
    }
  };

  if (req.method === 'GET' || req.method === 'HEAD') {
    const payload = JSON.stringify(readCard());
    res.writeHead(200, { ...mcpCors, 'Content-Length': Buffer.byteLength(payload, 'utf8') });
    if (req.method === 'HEAD') return res.end();
    return res.end(payload);
  }

  if (req.method !== 'POST') {
    res.writeHead(405, mcpCors);
    return res.end(JSON.stringify({ error: 'Method Not Allowed' }));
  }

  let body = '';
  let size = 0;
  req.on('data', c => {
    size += c.length;
    if (size <= 16384) body += c.toString('utf8');
  });
  req.on('end', () => {
    if (size > 16384) {
      res.writeHead(413, mcpCors);
      return res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Payload too large' } }));
    }
    let rpc;
    try {
      rpc = JSON.parse(body || '{}');
    } catch (e) {
      res.writeHead(400, mcpCors);
      return res.end(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }));
    }

    const id = rpc.id !== undefined ? rpc.id : null;
    const method = rpc.method;
    const card = readCard();
    let result = null;

    if (method === 'initialize') {
      result = { protocolVersion: '2025-06-18', capabilities: card.capabilities || { tools: {} }, serverInfo: card.serverInfo || { name: card.name, version: card.version } };
    } else if (method === 'notifications/initialized') {
      res.writeHead(202, mcpCors);
      return res.end();
    } else if (method === 'tools/list') {
      result = { tools: card.tools || [] };
    } else if (method === 'resources/list') {
      result = { resources: card.resources || [] };
    } else if (method === 'resources/read') {
      const llmsPath = path.join(SITE_DIR, 'llms.txt');
      const text = fs.existsSync(llmsPath) ? fs.readFileSync(llmsPath, 'utf8') : 'Vyaaptam Digital Growth, Web & Legal Agency — https://vyaaptam.com';
      result = { contents: [{ uri: 'https://vyaaptam.com/llms.txt', mimeType: 'text/plain', text }] };
    } else if (method === 'tools/call') {
      const toolName = rpc.params && rpc.params.name;
      if (toolName === 'get_vyaaptam_services_and_pricing') {
        const llmsPath = path.join(SITE_DIR, 'llms.txt');
        const text = fs.existsSync(llmsPath) ? fs.readFileSync(llmsPath, 'utf8') : 'https://vyaaptam.com/services';
        result = { content: [{ type: 'text', text }] };
      } else if (toolName === 'submit_strategy_enquiry') {
        result = { content: [{ type: 'text', text: 'Submit consultation enquiries via POST https://vyaaptam.com/api/leads with { name, email, phone, message, consent_accepted: true } or https://vyaaptam.com/contact' }] };
      } else {
        res.writeHead(200, mcpCors);
        return res.end(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${toolName}` } }));
      }
    } else {
      res.writeHead(200, mcpCors);
      return res.end(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } }));
    }

    const out = JSON.stringify({ jsonrpc: '2.0', id, result });
    res.writeHead(200, { ...mcpCors, 'Content-Length': Buffer.byteLength(out, 'utf8') });
    return res.end(out);
  });
}

const LEGACY_301_MAP = {
  '/about-us': '/about',
  '/about-us.html': '/about',
  '/about-us.php': '/about',
  '/contact-us': '/contact',
  '/contact-us.html': '/contact',
  '/contact-us.php': '/contact',
  '/our-services': '/services',
  '/our-services.html': '/services',
  '/our-team': '/about',
  '/team': '/about',
  '/case-studies': '/portfolio',
  '/work': '/portfolio',
  '/careers': '/career',
  '/jobs': '/career',
  '/seo-calculator': '/portfolio',
  '/digital-marketing': '/services/seo',
  '/digital-marketing-services': '/services',
  '/seo-services': '/services/seo',
  '/social-media-marketing-agency': '/services/social-media-marketing',
  '/web-development': '/services/custom-web-development',
  '/website-development': '/services/custom-web-development',
  '/gst-filing': '/services/gst-itr',
  '/company-incorporation': '/services/company-registration',
  '/feed': '/blog',
  '/rss': '/blog',
  '/blog/7-proven-secrets-to-hiring-the-right-marketing-agency': '/blog/how-to-choose-a-digital-marketing-company-in-ahmedabad',
  '/ahmedabad': '/digital-marketing-agency-in-ahmedabad',
  '/ahmedabad.html': '/digital-marketing-agency-in-ahmedabad',
  '/delhi': '/digital-marketing-agency-in-delhi',
  '/delhi.html': '/digital-marketing-agency-in-delhi',
  '/amroha': '/digital-marketing-agency-in-amroha',
  '/amroha.html': '/digital-marketing-agency-in-amroha',
  '/services/marketing-automation': '/services/marketing-automation-services',
  '/services/marketing-automation.html': '/services/marketing-automation-services',
  '/marketing-automation': '/services/marketing-automation-services',
  '/automation': '/services/marketing-automation-services',
  '/privacy': '/privacy-policy',
  '/terms-and-conditions': '/terms',
  '/terms-of-service': '/terms',
  '/refund-policy': '/terms#refund',
  '/disclaimer': '/terms#disclaimer',
  '/home': '/',
  '/private-limited-registration': '/services/company-registration',
  '/legal-drafting-compliance': '/services/business-licences',
  '/ngo-society-registration': '/services/ngo-registration',
  '/iso-trademark-registration': '/services/trademark-iso',
  '/itr-filing': '/services/gst-itr',
  '/digital-tech-insider-blog': '/blog',
  '/web-app-development': '/services/custom-web-development',
  '/legal-solution': '/services/business-licences',
  '/our-services/digital-marketing': '/services/seo',
  '/7-proven-secrets-to-hiring-the-right-marketing-agency': '/blog/how-to-choose-a-digital-marketing-company-in-ahmedabad',
  '/local-seo-india-2026': '/blog/local-seo-checklist-for-small-businesses',
  '/google-ads-costs-2026': '/services/performance-marketing',
  '/whatsapp-marketing-for-businesses-in-india': '/blog/whatsapp-marketing-india-guide',
  '/meta-click-to-whatsapp-ads-india-2027': '/blog/meta-click-to-whatsapp-ads-india-2027',
  '/seo-checklist-2025-free-download': '/resources/seo-checklist-2027',
  '/resources/seo-checklist-2026': '/resources/seo-checklist-2027',
  '/downloads/vyaaptam-seo-checklist-2026.xlsx': '/downloads/vyaaptam-seo-checklist-2027.xlsx',
  '/how-to-rank-in-google-sge-seo-tips-for-2026': '/blog/how-to-rank-in-google-ai-overviews-sge-2026',
  '/seo-in-2026-new-google-ranking-factors-explained': '/blog/how-to-rank-in-google-ai-overviews-sge-2026',
  '/b2b-lead-generation-strategies': '/services/performance-marketing',
  '/ai-in-digital-marketing-india-2026': '/blog/how-to-rank-in-google-ai-overviews-sge-2026',
  '/2026-ai-powered-digital-marketing-glossary': '/blog',
  '/2025-digital-marketing-trends-to-act-upon-today': '/blog',
  '/digital-marketing-not-working-7-reasons-agencies-fail-businesses': '/blog/how-to-choose-a-digital-marketing-company-in-ahmedabad',
  '/end-user-license-agreement': '/eula',
  '/dpdp': '/privacy-policy',
  '/gdpr': '/privacy-policy',
  '/cookies': '/privacy-policy#cookies',
  '/index.html': '/'
};

const CANONICAL_ORIGIN = 'https://vyaaptam.com';

const server = http.createServer((req, res) => {
  const parsedUrl = url.parse(req.url, true);
  const host = String(req.headers['host'] || '').trim();
  let pathname = (parsedUrl.pathname || '/').replace(/^\/{2,}/, '/');
  const cleanPath = (pathname.length > 1 && pathname.endsWith('/'))
    ? (pathname.replace(/\/+$/, '') || '/')
    : pathname;
  const lowerPath = cleanPath.toLowerCase();
  const search = parsedUrl.search || '';
  const isWwwHost = /^www\.vyaaptam\.com(?::\d+)?$/i.test(host);

  let redirectTargetPath = null;
  if (LEGACY_301_MAP[lowerPath]) {
    const [destPath, destHash] = LEGACY_301_MAP[lowerPath].split('#');
    redirectTargetPath = destPath + search + (destHash ? '#' + destHash : '');
  } else if (pathname.length > 1 && pathname.endsWith('/') && !pathname.startsWith('/api/')) {
    redirectTargetPath = cleanPath + search;
  }

  if (isWwwHost || redirectTargetPath) {
    const finalPath = redirectTargetPath || ((pathname.startsWith('/api/') ? pathname : cleanPath) + search);
    const location = isWwwHost ? `${CANONICAL_ORIGIN}${finalPath}` : redirectTargetPath;
    res.writeHead(301, {
      'Location': location,
      'Cache-Control': 'public, max-age=31536000'
    });
    return res.end();
  }

  // 1. API Route Handling
  if (pathname === '/api/leads' || pathname === '/.netlify/functions/leads') {
    return handleApi(req, res, leadsHandler);
  }
  if (pathname === '/api/admin-leads' || pathname === '/.netlify/functions/admin-leads') {
    return handleApi(req, res, adminLeadsHandler);
  }
  if (pathname === '/api/admin-stats' || pathname === '/.netlify/functions/admin-stats') {
    return handleApi(req, res, adminStatsHandler);
  }
  if (pathname === '/api/content' || pathname === '/.netlify/functions/content') {
    return handleApi(req, res, contentHandler);
  }
  if (pathname === '/api/upload' || pathname === '/.netlify/functions/upload') {
    return handleApi(req, res, uploadHandler);
  }
  if (pathname === '/api/auth-otp' || pathname === '/.netlify/functions/auth-otp') {
    return handleApi(req, res, authOtpHandler);
  }
  if (pathname === '/api/mcp') {
    return handleMcp(req, res);
  }

  // 1b. Intercept Netlify image transform requests and serve local WebP images
  if (pathname === '/.netlify/images') {
    const rawUrl = parsedUrl.query.url || '';
    if (rawUrl) {
      const cleanImg = rawUrl.split('?')[0];
      const webpTarget = path.join(SITE_DIR, cleanImg.replace(/\.(png|jpg|jpeg)$/i, '.webp'));
      const directTarget = path.join(SITE_DIR, cleanImg);
      const target = fs.existsSync(webpTarget) ? webpTarget : directTarget;
      if (fs.existsSync(target)) {
        const imgStat = fs.statSync(target);
        const ext = path.extname(target).toLowerCase();
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          'Content-Type': MIME_TYPES[ext] || 'image/webp',
          'Content-Length': imgStat.size,
          'Cache-Control': 'public, max-age=31536000'
        });
        if (req.method === 'HEAD') return res.end();
        return fs.createReadStream(target).pipe(res);
      }
    }
  }

  // 2. Static File Resolution with Clean URLs
  if (pathname === '/') {
    pathname = '/index.html';
  } else if (!path.extname(pathname)) {
    // Try file.html or file/index.html
    const directHtml = path.join(SITE_DIR, pathname + '.html');
    const indexHtml = path.join(SITE_DIR, pathname, 'index.html');
    if (fs.existsSync(directHtml)) {
      pathname = pathname + '.html';
    } else if (fs.existsSync(indexHtml)) {
      pathname = path.join(pathname, 'index.html');
    }
  }

  const filePath = path.resolve(SITE_DIR, pathname.replace(/^[\/\\]+/, ''));

  // Security check: ensure resolved path strictly stays within SITE_DIR and block hidden dotfiles (.htaccess, .env)
  const fileBase = path.basename(filePath);
  if (!filePath.startsWith(RESOLVED_SITE_DIR) || (fileBase.startsWith('.') && !pathname.startsWith('/.well-known/'))) {
    res.writeHead(403, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain' });
    return res.end('Forbidden');
  }

  fs.stat(filePath, (err, stats) => {
    if (err || !stats.isFile()) {
      // Fallback for any missing legacy JS module chunk
      if (pathname.startsWith('/assets/') && pathname.endsWith('.js')) {
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'no-cache'
        });
        return res.end('// Vyaaptam chunk fallback\nexport default {};\nexport const Route = () => null;\n');
      }

      // 404 Fallback
      const notFoundPath = path.join(SITE_DIR, '404.html');
      if (fs.existsSync(notFoundPath)) {
        const notFoundStat = fs.statSync(notFoundPath);
        res.writeHead(404, {
          ...SECURITY_HEADERS,
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Length': notFoundStat.size
        });
        if (req.method === 'HEAD') return res.end();
        return fs.createReadStream(notFoundPath).pipe(res);
      }
      res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/html; charset=utf-8' });
      if (req.method === 'HEAD') return res.end();
      return res.end('<h1>404 Not Found</h1><p>The page requested was not found.</p><a href="/">Return Home</a>');
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';

    if (ext === '.html') {
      fs.readFile(filePath, 'utf8', async (readErr, html) => {
        if (readErr) {
          res.writeHead(500, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain' });
          return res.end('Internal Server Error');
        }
        const isPublic = !String(pathname || '').toLowerCase().includes('admin');
        const extraHeaders = isPublic
          ? { 'Link': AGENT_LINK_HEADER, 'Vary': 'Accept' }
          : { 'Cache-Control': 'no-store' };

        if (wantsMarkdown(req, pathname)) {
          const md = htmlToAgentMarkdown(html, pathname);
          res.writeHead(200, {
            ...SECURITY_HEADERS,
            ...extraHeaders,
            'Content-Type': 'text/markdown; charset=utf-8',
            'Content-Length': Buffer.byteLength(md, 'utf8'),
            'Cache-Control': isPublic ? 'no-cache' : 'no-store'
          });
          if (req.method === 'HEAD') return res.end();
          return res.end(md);
        }

        try {
          const cfg = await getTrackingConfig();
          const finalHtml = injectTrackingTags(html, pathname, cfg);
          res.writeHead(200, {
            ...SECURITY_HEADERS,
            ...extraHeaders,
            'Content-Type': contentType,
            'Content-Length': Buffer.byteLength(finalHtml, 'utf8'),
            'Cache-Control': isPublic ? 'no-cache' : 'no-store'
          });
          if (req.method === 'HEAD') return res.end();
          return res.end(finalHtml);
        } catch (injErr) {
          res.writeHead(200, {
            ...SECURITY_HEADERS,
            ...extraHeaders,
            'Content-Type': contentType,
            'Content-Length': Buffer.byteLength(html, 'utf8'),
            'Cache-Control': isPublic ? 'no-cache' : 'no-store'
          });
          if (req.method === 'HEAD') return res.end();
          return res.end(html);
        }
      });
      return;
    }

    const isStaticAsset = ['.webp', '.png', '.jpg', '.jpeg', '.svg', '.ico', '.woff', '.woff2', '.css', '.js'].includes(ext);
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': contentType,
      'Content-Length': stats.size,
      'Cache-Control': isStaticAsset ? 'public, max-age=86400' : 'no-cache'
    });

    if (req.method === 'HEAD') return res.end();
    const stream = fs.createReadStream(filePath);
    stream.pipe(res);
  });
});

const serverCallback = () => {
  console.log(`=======================================================`);
  console.log(`🚀 Vyaaptam Full-Stack Server Running Successfully!`);
  console.log(`📡 Local Website: http://localhost:${PORT}`);
  console.log(`💼 Admin Studio:  http://localhost:${PORT}/admin`);
  console.log(`🔗 API Endpoints: http://localhost:${PORT}/api/leads`);
  console.log(`=======================================================`);
};

if (process.env.PORT) {
  server.listen(PORT, serverCallback);
} else {
  server.listen(PORT, '0.0.0.0', serverCallback);
}
