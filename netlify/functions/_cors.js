// netlify/functions/_cors.js - Strict Origin-Validated CORS Helper

const PRODUCTION_ORIGINS = [
  'https://vyaaptam.com',
  'https://www.vyaaptam.com'
];

const DEV_ORIGINS = [
  'http://localhost:3000',
  'http://127.0.0.1:3000'
];

function getAllowedOrigins() {
  const allowed = new Set(PRODUCTION_ORIGINS);
  if (process.env.NODE_ENV !== 'production') {
    DEV_ORIGINS.forEach(o => allowed.add(o));
  }
  const extra = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(o => o.trim())
    .filter(Boolean);
  extra.forEach(o => allowed.add(o));
  return allowed;
}

function getCorsHeaders(event, allowedMethods = 'GET, POST, OPTIONS') {
  const headers = event?.headers || {};
  const origin = String(headers.origin || headers.Origin || '').trim();
  const allowed = getAllowedOrigins();

  const cors = {
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': allowedMethods,
    'Vary': 'Origin'
  };

  if (!origin) {
    cors['Access-Control-Allow-Origin'] = 'https://vyaaptam.com';
  } else if (allowed.has(origin)) {
    cors['Access-Control-Allow-Origin'] = origin;
  }

  return cors;
}

function handlePreflight(event, allowedMethods = 'GET, POST, OPTIONS') {
  const headers = event?.headers || {};
  const origin = String(headers.origin || headers.Origin || '').trim();
  const cors = getCorsHeaders(event, allowedMethods);

  if (origin && !cors['Access-Control-Allow-Origin']) {
    return {
      statusCode: 403,
      headers: cors,
      body: JSON.stringify({ error: 'Origin not allowed by CORS policy.' })
    };
  }

  return {
    statusCode: 204,
    headers: cors,
    body: ''
  };
}

module.exports = {
  getAllowedOrigins,
  getCorsHeaders,
  handlePreflight
};
