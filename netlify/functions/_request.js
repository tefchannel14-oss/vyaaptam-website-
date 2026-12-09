// netlify/functions/_request.js - Shared Client IP, Cookie & Protocol Helpers
const net = require('net');

const ADMIN_SESSION_COOKIE = 'vyaaptam_admin_session';

function normalizeIp(raw) {
  let ip = String(raw || '').trim();
  if (!ip) return '';
  if (ip.startsWith('::ffff:')) {
    ip = ip.slice(7);
  }
  // Strip port on IPv4:port if present
  if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(ip)) {
    ip = ip.split(':')[0];
  }
  return net.isIP(ip) ? ip : '';
}

function isPrivateOrLoopbackIp(ip) {
  const norm = normalizeIp(ip);
  if (!norm) return true;
  if (norm === '::1' || norm === '127.0.0.1' || norm.startsWith('127.')) return true;
  if (norm.startsWith('10.') || norm.startsWith('192.168.')) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(norm)) return true;
  if (norm.startsWith('fc') || norm.startsWith('fd') || norm.startsWith('fe80:')) return true;
  return false;
}

/**
 * Safely determine the caller IP.
 * Trusts proxy headers only when the direct TCP peer (event.ip) is a reverse proxy/loopback,
 * and reads the rightmost non-private IP in X-Forwarded-For (set by our edge proxy, not client spoofed left-side entries).
 */
function getClientIp(event) {
  const h = event?.headers || {};
  const directIp = normalizeIp(event?.ip);

  if (directIp && !isPrivateOrLoopbackIp(directIp)) {
    return directIp;
  }

  const singleProxyCandidates = [
    h['x-nf-client-connection-ip'],
    h['cf-connecting-ip'],
    h['x-real-ip'],
    h['true-client-ip']
  ];
  for (const candidate of singleProxyCandidates) {
    const valid = normalizeIp(candidate);
    if (valid && !isPrivateOrLoopbackIp(valid)) return valid;
  }

  const xff = String(h['x-forwarded-for'] || '');
  if (xff) {
    const parts = xff.split(',').map(p => normalizeIp(p)).filter(Boolean);
    for (let i = parts.length - 1; i >= 0; i--) {
      if (!isPrivateOrLoopbackIp(parts[i])) {
        return parts[i];
      }
    }
    if (parts.length > 0) return parts[parts.length - 1];
  }

  return directIp || 'unknown-ip';
}

function parseCookies(event) {
  const header = event?.headers?.cookie || event?.headers?.Cookie || '';
  const cookies = Object.create(null);
  if (!header) return cookies;
  for (const pair of String(header).split(';')) {
    const idx = pair.indexOf('=');
    if (idx <= 0) continue;
    const key = pair.slice(0, idx).trim();
    const val = pair.slice(idx + 1).trim();
    if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    try {
      cookies[key] = decodeURIComponent(val);
    } catch {
      cookies[key] = val;
    }
  }
  return cookies;
}

function isHttpsRequest(event) {
  const h = event?.headers || {};
  const proto = String(h['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (proto === 'https') return true;
  if (String(h['x-forwarded-ssl'] || '').toLowerCase() === 'on') return true;
  return process.env.NODE_ENV === 'production';
}

function buildAdminSessionCookie(token, maxAgeSeconds, secure) {
  const attrs = [
    `${ADMIN_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
    'HttpOnly',
    'SameSite=Strict'
  ];
  if (secure) attrs.push('Secure');
  return attrs.join('; ');
}

function buildClearAdminCookie(secure) {
  const attrs = [
    `${ADMIN_SESSION_COOKIE}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
    'SameSite=Strict'
  ];
  if (secure) attrs.push('Secure');
  return attrs.join('; ');
}

module.exports = {
  ADMIN_SESSION_COOKIE,
  getClientIp,
  parseCookies,
  isHttpsRequest,
  buildAdminSessionCookie,
  buildClearAdminCookie
};
