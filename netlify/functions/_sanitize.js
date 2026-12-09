// netlify/functions/_sanitize.js - Shared Input, Prototype Pollution & Filter Sanitization

const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Recursively strips prototype-pollution keys from parsed JSON values.
 */
function stripDangerousKeys(value, depth = 0) {
  if (depth > 8 || value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(item => stripDangerousKeys(item, depth + 1));
  }
  const clean = {};
  for (const [k, v] of Object.entries(value)) {
    if (DANGEROUS_KEYS.has(k)) continue;
    clean[k] = stripDangerousKeys(v, depth + 1);
  }
  return clean;
}

function safeJsonParse(rawBody) {
  const parsed = JSON.parse(rawBody || '{}');
  return stripDangerousKeys(parsed);
}

/**
 * Returns a plain object containing only keys explicitly present in allowedKeys.
 */
function pickAllowedFields(source, allowedKeys) {
  const src = stripDangerousKeys(source || {});
  const out = {};
  for (const key of allowedKeys) {
    if (Object.prototype.hasOwnProperty.call(src, key) && src[key] !== undefined) {
      out[key] = src[key];
    }
  }
  return out;
}

/**
 * Removes PostgREST filter control characters before interpolating into `.or(...)`.
 */
function sanitizePostgrestSearch(raw) {
  return String(raw || '')
    .trim()
    .slice(0, 100)
    .replace(/[,()*%\\'"`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Validates URLs for rendered href/src fields (allows http(s) and same-origin paths).
 */
function sanitizePublicUrl(raw, fallback = '') {
  const val = String(raw || '').trim();
  if (!val) return fallback;
  if (val.startsWith('/') && !val.startsWith('//')) {
    return val;
  }
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return fallback;
  }
  return fallback;
}

function sanitizeTrackingId(type, raw) {
  const val = String(raw || '').trim();
  if (!val) return '';
  if (type === 'gtm_id') return /^GTM-[A-Z0-9]{4,16}$/i.test(val) ? val : '';
  if (type === 'ga4_id') return /^G-[A-Z0-9]{4,20}$/i.test(val) ? val : '';
  if (type === 'meta_pixel_id') return /^\d{6,20}$/.test(val) ? val : '';
  if (type === 'clarity_id') return /^[a-z0-9]{6,20}$/i.test(val) ? val : '';
  if (type === 'gsc_verification') return /^[a-zA-Z0-9_-]{12,120}$/.test(val) ? val : '';
  return '';
}

module.exports = {
  stripDangerousKeys,
  safeJsonParse,
  pickAllowedFields,
  sanitizePostgrestSearch,
  sanitizePublicUrl,
  sanitizeTrackingId
};
