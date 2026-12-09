// netlify/functions/_auth.js - Shared Cryptographic Admin Session Signer & Verifier
const crypto = require('crypto');
const { ADMIN_SESSION_COOKIE, parseCookies } = require('./_request');

const DEFAULT_AUTHORIZED_EMAILS = [
  'hello@vyaaptam.com',
  'admin@vyaaptam.com',
  'sanchit@vyaaptam.com'
];

const TOKEN_TTL_SECONDS = 12 * 60 * 60; // 12 hours
const revokedTokens = new Map(); // jti -> expiresAtMs

function pruneRevokedTokens(now = Date.now()) {
  if (revokedTokens.size < 200) return;
  for (const [jti, expMs] of revokedTokens.entries()) {
    if (now >= expMs) revokedTokens.delete(jti);
  }
}

function isTokenRevoked(jti) {
  if (!jti) return false;
  const expMs = revokedTokens.get(jti);
  if (!expMs) return false;
  if (Date.now() >= expMs) {
    revokedTokens.delete(jti);
    return false;
  }
  return true;
}

function getAuthorizedAdminEmails() {
  const configured = (process.env.AUTHORIZED_ADMIN_EMAILS || '').trim();
  if (!configured) return DEFAULT_AUTHORIZED_EMAILS;
  const list = configured
    .split(',')
    .map(e => e.trim().toLowerCase())
    .filter(Boolean);
  return list.length > 0 ? list : DEFAULT_AUTHORIZED_EMAILS;
}

function isAuthorizedAdminEmail(email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return false;
  return getAuthorizedAdminEmails().includes(normalized);
}

function getSessionSecret() {
  const secret = (process.env.SESSION_SECRET || '').trim();
  return secret.length >= 16 ? secret : null;
}

function timingSafeEqualStrings(a, b) {
  const bufA = crypto.createHash('sha256').update(String(a || '')).digest();
  const bufB = crypto.createHash('sha256').update(String(b || '')).digest();
  return crypto.timingSafeEqual(bufA, bufB);
}

function signAdminToken({ email, name }) {
  const secret = getSessionSecret();
  if (!secret) {
    throw new Error('SESSION_SECRET is not configured on the server (minimum 16 characters required).');
  }

  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!isAuthorizedAdminEmail(normalizedEmail)) {
    throw new Error('Unauthorized admin email.');
  }

  const now = Math.floor(Date.now() / 1000);
  const payload = {
    jti: crypto.randomBytes(16).toString('hex'),
    sub: normalizedEmail,
    role: 'admin',
    name: name || (normalizedEmail === 'hello@vyaaptam.com' ? 'Vyaaptam Agency Admin' : 'Admin'),
    iat: now,
    exp: now + TOKEN_TTL_SECONDS
  };

  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');

  return `${encodedPayload}.${signature}`;
}

function verifySignedToken(token) {
  const secret = getSessionSecret();
  if (!secret) {
    return { valid: false, reason: 'SESSION_SECRET_MISSING' };
  }

  const parts = String(token || '').trim().split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    return { valid: false, reason: 'MALFORMED_TOKEN' };
  }

  const [encodedPayload, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(encodedPayload)
    .digest('base64url');

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    return { valid: false, reason: 'INVALID_SIGNATURE' };
  }

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
    const now = Math.floor(Date.now() / 1000);

    if (!payload || typeof payload !== 'object') {
      return { valid: false, reason: 'INVALID_PAYLOAD' };
    }
    if (!payload.exp || now >= payload.exp) {
      return { valid: false, reason: 'TOKEN_EXPIRED' };
    }
    if (payload.role !== 'admin' || !isAuthorizedAdminEmail(payload.sub)) {
      return { valid: false, reason: 'FORBIDDEN_CLAIMS' };
    }
    if (payload.jti && isTokenRevoked(payload.jti)) {
      return { valid: false, reason: 'TOKEN_REVOKED' };
    }

    return {
      valid: true,
      jti: payload.jti || null,
      exp: payload.exp,
      user: {
        email: payload.sub,
        role: 'admin',
        name: payload.name || 'Admin'
      }
    };
  } catch (e) {
    return { valid: false, reason: 'INVALID_PAYLOAD_JSON' };
  }
}

function revokeToken(token) {
  const check = verifySignedToken(token);
  if (check.valid && check.jti) {
    pruneRevokedTokens();
    revokedTokens.set(check.jti, (check.exp || Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS) * 1000);
    return true;
  }
  return false;
}

function extractAdminToken(event) {
  const headers = event?.headers || {};
  const authHeader = headers.authorization || headers.Authorization || '';
  const match = String(authHeader).match(/^Bearer\s+(.+)$/i);
  if (match && match[1]) {
    return match[1].trim();
  }
  const cookies = parseCookies(event);
  return cookies[ADMIN_SESSION_COOKIE] ? String(cookies[ADMIN_SESSION_COOKIE]).trim() : '';
}

async function verifyAdminRequest(event, supabase = null) {
  const token = extractAdminToken(event);

  if (!token) {
    return {
      authenticated: false,
      statusCode: 401,
      error: 'Unauthorized. Missing session token.'
    };
  }

  // 1. Verify HMAC-signed Vyaaptam Admin Studio session token
  const signedCheck = verifySignedToken(token);
  if (signedCheck.valid) {
    return {
      authenticated: true,
      user: signedCheck.user
    };
  }

  // 2. Fallback: verify 3-part Supabase Auth JWT (strictly restricted to authorized admin emails)
  if (supabase && token.split('.').length === 3) {
    try {
      const { data, error } = await supabase.auth.getUser(token);
      if (!error && data?.user?.email && isAuthorizedAdminEmail(data.user.email)) {
        return {
          authenticated: true,
          user: {
            email: data.user.email.toLowerCase(),
            role: 'admin',
            name: data.user.user_metadata?.name || 'Admin'
          }
        };
      }
    } catch (e) {}
  }

  return {
    authenticated: false,
    statusCode: 401,
    error: signedCheck.reason === 'TOKEN_EXPIRED'
      ? 'Session expired. Please sign in to Vyaaptam Studio again.'
      : 'Unauthorized. Please sign in to Vyaaptam Studio.'
  };
}

module.exports = {
  TOKEN_TTL_SECONDS,
  getAuthorizedAdminEmails,
  isAuthorizedAdminEmail,
  getSessionSecret,
  timingSafeEqualStrings,
  signAdminToken,
  verifySignedToken,
  revokeToken,
  extractAdminToken,
  verifyAdminRequest
};
