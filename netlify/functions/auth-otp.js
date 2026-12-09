const crypto = require('crypto');
try { require('dotenv').config(); } catch (e) {}

const {
  TOKEN_TTL_SECONDS,
  isAuthorizedAdminEmail,
  getSessionSecret,
  timingSafeEqualStrings,
  signAdminToken,
  revokeToken,
  extractAdminToken,
  verifyAdminRequest
} = require('./_auth');
const { getCorsHeaders, handlePreflight } = require('./_cors');
const { getSmtpFrom, createSmtpTransporter, escapeHtml } = require('./_mailer');
const {
  getClientIp,
  isHttpsRequest,
  buildAdminSessionCookie,
  buildClearAdminCookie
} = require('./_request');
const { safeJsonParse } = require('./_sanitize');

// Rate Limiting & OTP Stores
const rateLimitStore = new Map(); // ip -> { count: number, resetAt: number }
const emailFailLimitStore = new Map(); // email -> { count: number, resetAt: number }
const otpSendLimitStore = new Map(); // ip -> { count: number, resetAt: number }
const emailSendLimitStore = new Map(); // email -> { count: number, resetAt: number }
const otpStore = new Map(); // email -> { otp: string, expiresAt: number, tries: number, lastSentAt: number }

const MAX_ATTEMPTS = 5;
const MAX_OTP_SENDS_PER_WINDOW = 5;
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes
const OTP_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
const RESEND_COOLDOWN_MS = 45 * 1000; // 45 seconds

function pruneExpiredMap(store, now = Date.now()) {
  if (store.size < 500) return;
  for (const [k, v] of store.entries()) {
    if ((v.resetAt && now > v.resetAt) || (v.expiresAt && now > v.expiresAt)) {
      store.delete(k);
    }
  }
}

function checkRateLimit(store, key, maxCount) {
  const now = Date.now();
  pruneExpiredMap(store, now);
  const record = store.get(key);
  if (!record) return { allowed: true, remaining: maxCount };

  if (now > record.resetAt) {
    store.delete(key);
    return { allowed: true, remaining: maxCount };
  }

  if (record.count >= maxCount) {
    const minutesLeft = Math.max(1, Math.ceil((record.resetAt - now) / 60000));
    return { allowed: false, minutesLeft };
  }

  return { allowed: true, remaining: maxCount - record.count };
}

function recordAttempt(store, key, maxCount) {
  const now = Date.now();
  pruneExpiredMap(store, now);
  const existing = store.get(key);
  const record = (!existing || now > existing.resetAt)
    ? { count: 0, resetAt: now + LOCKOUT_MS }
    : existing;
  record.count += 1;
  store.set(key, record);
  return Math.max(0, maxCount - record.count);
}

function clearRateLimits(ip, email) {
  if (ip) {
    rateLimitStore.delete(ip);
    otpSendLimitStore.delete(ip);
  }
  if (email) {
    emailFailLimitStore.delete(email);
    emailSendLimitStore.delete(email);
  }
}

function maskEmailAddress(email) {
  const parts = String(email || '').split('@');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return '***';
  return parts[0][0] + '***@' + parts[1];
}

function generateOtpEmailHtml(otp, clientIp, email) {
  const safeOtp = escapeHtml(otp);
  const safeEmail = escapeHtml(email);
  const safeIp = escapeHtml(clientIp);
  const safeTimestamp = escapeHtml(new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }));

  return `
  <!DOCTYPE html>
  <html>
  <head>
    <meta charset="utf-8">
    <title>Your Vyaaptam Studio 2FA Code</title>
  </head>
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #f7f5f0; margin: 0; padding: 24px; color: #1b1533;">
    <div style="max-width: 520px; margin: 0 auto; background: #ffffff; border-radius: 20px; border: 1px solid #e7e2d7; overflow: hidden; box-shadow: 0 10px 30px rgba(27,21,51,0.08);">
      <div style="background: linear-gradient(135deg, #1b1533 0%, #2f2052 100%); padding: 32px 24px; text-align: center;">
        <h1 style="color: #ffffff; margin: 0; font-size: 24px; font-weight: 700; letter-spacing: -0.5px;">VYAAPTAM STUDIO</h1>
        <p style="color: #ef7a2d; margin: 6px 0 0; font-size: 13px; font-weight: 600; text-transform: uppercase; letter-spacing: 2px;">Two-Factor Authentication</p>
      </div>
      <div style="padding: 32px 28px;">
        <h2 style="font-size: 18px; color: #1b1533; margin: 0 0 12px; font-weight: 700;">Admin Verification Code</h2>
        <p style="font-size: 14px; line-height: 1.6; color: #5d586c; margin: 0 0 24px;">
          A login attempt for <strong>${safeEmail}</strong> was requested on Vyaaptam Admin Studio. Use the one-time code below to authenticate:
        </p>
        <div style="background: #faf8f5; border: 2px dashed #ef7a2d; border-radius: 16px; padding: 20px; text-align: center; margin-bottom: 24px;">
          <span style="font-family: monospace; font-size: 38px; font-weight: 800; letter-spacing: 8px; color: #1b1533;">${safeOtp}</span>
          <p style="font-size: 12px; color: #7f7a8c; margin: 8px 0 0;">Valid for 10 minutes · Single use only</p>
        </div>
        <div style="border-top: 1px solid #f0ecdf; padding-top: 20px; font-size: 12px; color: #7f7a8c; line-height: 1.6;">
          <p style="margin: 0 0 6px;"><strong>Request Details:</strong></p>
          <p style="margin: 0;">• Timestamp: ${safeTimestamp} IST</p>
          <p style="margin: 0;">• Device IP: ${safeIp}</p>
          <p style="margin: 14px 0 0; color: #ef4444; font-weight: 600;">
            ⚠️ If you did not initiate this login, someone may know your password. Rotate your admin passcode immediately.
          </p>
        </div>
      </div>
      <div style="background: #faf8f5; padding: 16px; text-align: center; font-size: 11px; color: #9c97a8; border-top: 1px solid #f0ecdf;">
        © 2026 Vyaaptam. Official Agency Portal.
      </div>
    </div>
  </body>
  </html>
  `;
}

exports.handler = async (event) => {
  const corsHeaders = {
    ...getCorsHeaders(event, 'GET, POST, OPTIONS'),
    'Cache-Control': 'no-store'
  };

  if (event.httpMethod === 'OPTIONS') {
    return handlePreflight(event, 'GET, POST, OPTIONS');
  }

  // Session inspection endpoint (returns 200 with authenticated:false so unauth /admin load logs zero console errors)
  if (event.httpMethod === 'GET') {
    const auth = await verifyAdminRequest(event, null);
    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify(
        auth.authenticated
          ? { authenticated: true, user: auth.user }
          : { authenticated: false, user: null }
      )
    };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: corsHeaders, body: JSON.stringify({ error: 'Method Not Allowed' }) };
  }

  let body = {};
  try {
    body = safeJsonParse(event.body || '{}');
  } catch (e) {
    return { statusCode: 400, headers: corsHeaders, body: JSON.stringify({ error: 'Invalid JSON request payload' }) };
  }

  const action = body.action; // 'send_otp' | 'forgot_password' | 'verify_otp' | 'session' | 'logout'
  const secureCookie = isHttpsRequest(event);

  if (action === 'session') {
    const auth = await verifyAdminRequest(event, null);
    return {
      statusCode: auth.authenticated ? 200 : 401,
      headers: corsHeaders,
      body: JSON.stringify(
        auth.authenticated
          ? { authenticated: true, user: auth.user }
          : { authenticated: false }
      )
    };
  }

  if (action === 'logout') {
    const existingToken = extractAdminToken(event);
    if (existingToken) {
      revokeToken(existingToken);
    }
    return {
      statusCode: 200,
      headers: {
        ...corsHeaders,
        'Set-Cookie': buildClearAdminCookie(secureCookie)
      },
      body: JSON.stringify({ success: true })
    };
  }

  const clientIp = getClientIp(event);
  const email = String(body.email || '').trim().toLowerCase();

  // Enforce BOTH IP-level and email-level lockout against credential/OTP brute force
  const ipRateLimit = checkRateLimit(rateLimitStore, clientIp, MAX_ATTEMPTS);
  const emailRateLimit = email ? checkRateLimit(emailFailLimitStore, email, MAX_ATTEMPTS) : { allowed: true };

  if (!ipRateLimit.allowed || !emailRateLimit.allowed) {
    const waitMinutes = Math.max(ipRateLimit.minutesLeft || 1, emailRateLimit.minutesLeft || 1);
    return {
      statusCode: 429,
      headers: corsHeaders,
      body: JSON.stringify({
        error: `Security Lockout Active: Too many failed login attempts. Please wait ${waitMinutes} minutes before trying again.`
      })
    };
  }

  // Fail closed if server auth secrets are not configured
  if (!getSessionSecret()) {
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({
        error: 'Server authentication configuration is incomplete.'
      })
    };
  }

  // --------------------------------------------------------------------------
  // ACTION 1: SEND OTP or FORGOT PASSWORD
  // --------------------------------------------------------------------------
  if (action === 'send_otp' || action === 'forgot_password') {
    const password = String(body.password || '');
    const emailAuthorized = isAuthorizedAdminEmail(email);

    if (action === 'send_otp') {
      const configuredPasscode = process.env.ADMIN_PASSCODE || '';
      if (!configuredPasscode) {
        return {
          statusCode: 500,
          headers: corsHeaders,
          body: JSON.stringify({
            error: 'Server authentication configuration is incomplete.'
          })
        };
      }

      if (!emailAuthorized || !timingSafeEqualStrings(password, configuredPasscode)) {
        const ipRem = recordAttempt(rateLimitStore, clientIp, MAX_ATTEMPTS);
        if (email) recordAttempt(emailFailLimitStore, email, MAX_ATTEMPTS);
        return {
          statusCode: 401,
          headers: corsHeaders,
          body: JSON.stringify({
            error: `Invalid email or passcode. Please check your credentials. (${ipRem} attempts remaining)`
          })
        };
      }
    }

    // Check IP + email OTP send caps to prevent inbox flooding & enumeration
    const ipSendLimit = checkRateLimit(otpSendLimitStore, clientIp, MAX_OTP_SENDS_PER_WINDOW);
    const emailSendLimit = email ? checkRateLimit(emailSendLimitStore, email, MAX_OTP_SENDS_PER_WINDOW) : { allowed: true };
    if (!ipSendLimit.allowed || !emailSendLimit.allowed) {
      const waitMinutes = Math.max(ipSendLimit.minutesLeft || 1, emailSendLimit.minutesLeft || 1);
      return {
        statusCode: 429,
        headers: corsHeaders,
        body: JSON.stringify({
          error: `Too many verification code requests. Please wait ${waitMinutes} minutes before requesting another code.`
        })
      };
    }

    if (action === 'forgot_password' && !emailAuthorized) {
      // Prevent admin email enumeration while blocking unauthenticated email spam
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ error: 'Please enter a valid email address.' })
        };
      }
      recordAttempt(otpSendLimitStore, clientIp, MAX_OTP_SENDS_PER_WINDOW);
      recordAttempt(emailSendLimitStore, email, MAX_OTP_SENDS_PER_WINDOW);
      return {
        statusCode: 200,
        headers: corsHeaders,
        body: JSON.stringify({
          success: true,
          message: `If this email is authorized, a verification code has been sent.`,
          maskedEmail: maskEmailAddress(email),
          emailSent: true
        })
      };
    }

    const existingOtp = otpStore.get(email);
    const now = Date.now();
    if (existingOtp && (now - existingOtp.lastSentAt) < RESEND_COOLDOWN_MS) {
      const waitSeconds = Math.ceil((RESEND_COOLDOWN_MS - (now - existingOtp.lastSentAt)) / 1000);
      return {
        statusCode: 429,
        headers: corsHeaders,
        body: JSON.stringify({
          error: `Please wait ${waitSeconds} seconds before requesting a new code.`
        })
      };
    }

    const transporter = createSmtpTransporter();
    if (!transporter) {
      return {
        statusCode: 500,
        headers: corsHeaders,
        body: JSON.stringify({
          error: 'Email verification service is temporarily unavailable.'
        })
      };
    }

    const otp = crypto.randomInt(100000, 1000000).toString();
    otpStore.set(email, {
      otp,
      expiresAt: now + OTP_EXPIRY_MS,
      tries: 0,
      lastSentAt: now
    });
    recordAttempt(otpSendLimitStore, clientIp, MAX_OTP_SENDS_PER_WINDOW);
    recordAttempt(emailSendLimitStore, email, MAX_OTP_SENDS_PER_WINDOW);

    const smtpFrom = getSmtpFrom();
    try {
      await transporter.sendMail({
        from: `"Vyaaptam Studio" <${smtpFrom}>`,
        to: email,
        subject: `🔐 ${otp} is your Vyaaptam Studio 2FA Code`,
        html: generateOtpEmailHtml(otp, clientIp, email)
      });
    } catch (err) {
      otpStore.delete(email);
      console.error('[AUTH-OTP] Error dispatching email via SMTP:', err.message);
      return {
        statusCode: 500,
        headers: corsHeaders,
        body: JSON.stringify({
          error: 'Failed to dispatch OTP email. Please try again shortly.'
        })
      };
    }

    const masked = maskEmailAddress(email);

    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        success: true,
        message: `Verification code sent to ${masked}`,
        maskedEmail: masked,
        emailSent: true
      })
    };
  }

  // --------------------------------------------------------------------------
  // ACTION 2: VERIFY OTP
  // --------------------------------------------------------------------------
  if (action === 'verify_otp') {
    const inputOtp = String(body.otp || '').trim();

    if (!isAuthorizedAdminEmail(email)) {
      recordAttempt(rateLimitStore, clientIp, MAX_ATTEMPTS);
      if (email) recordAttempt(emailFailLimitStore, email, MAX_ATTEMPTS);
      return {
        statusCode: 401,
        headers: corsHeaders,
        body: JSON.stringify({
          error: 'Invalid or expired verification code.'
        })
      };
    }

    const record = otpStore.get(email);
    const now = Date.now();

    if (!record) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ error: 'No verification code requested for this email. Please sign in again.' })
      };
    }

    if (now > record.expiresAt) {
      otpStore.delete(email);
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ error: 'Verification code has expired (10 min limit). Please request a new code.' })
      };
    }

    record.tries += 1;
    if (record.tries > MAX_ATTEMPTS) {
      otpStore.delete(email);
      recordAttempt(rateLimitStore, clientIp, MAX_ATTEMPTS);
      recordAttempt(emailFailLimitStore, email, MAX_ATTEMPTS);
      return {
        statusCode: 429,
        headers: corsHeaders,
        body: JSON.stringify({ error: 'Too many incorrect code entries. Please sign in again.' })
      };
    }

    if (!/^\d{6}$/.test(inputOtp) || !timingSafeEqualStrings(record.otp, inputOtp)) {
      const remainingTries = Math.max(0, MAX_ATTEMPTS - record.tries);
      recordAttempt(rateLimitStore, clientIp, MAX_ATTEMPTS);
      recordAttempt(emailFailLimitStore, email, MAX_ATTEMPTS);
      return {
        statusCode: 401,
        headers: corsHeaders,
        body: JSON.stringify({
          error: `Incorrect verification code. Please check your email and try again. (${remainingTries} tries remaining)`
        })
      };
    }

    // Success! Clear OTP and Rate Limits and mint signed session token + HttpOnly cookie
    otpStore.delete(email);
    clearRateLimits(clientIp, email);

    const displayName = email === 'hello@vyaaptam.com' ? 'Vyaaptam Agency Admin' : 'Admin';
    const token = signAdminToken({ email, name: displayName });

    return {
      statusCode: 200,
      headers: {
        ...corsHeaders,
        'Set-Cookie': buildAdminSessionCookie(token, TOKEN_TTL_SECONDS, secureCookie)
      },
      body: JSON.stringify({
        success: true,
        user: {
          email,
          role: 'admin',
          name: displayName
        }
      })
    };
  }

  return {
    statusCode: 400,
    headers: corsHeaders,
    body: JSON.stringify({ error: 'Invalid action specified.' })
  };
};
