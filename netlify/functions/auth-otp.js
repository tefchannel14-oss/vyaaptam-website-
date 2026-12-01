const nodemailer = require('nodemailer');
const crypto = require('crypto');
try { require('dotenv').config(); } catch (e) {}

const {
  isAuthorizedAdminEmail,
  getSessionSecret,
  timingSafeEqualStrings,
  signAdminToken
} = require('./_auth');

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

// In-Memory Storage for Rate Limiting & OTPs
const rateLimitStore = new Map(); // ip -> { count: number, resetAt: number }
const otpSendLimitStore = new Map(); // ip -> { count: number, resetAt: number }
const otpStore = new Map(); // email -> { otp: string, expiresAt: number, tries: number, lastSentAt: number }

const MAX_ATTEMPTS = 5;
const MAX_OTP_SENDS_PER_WINDOW = 5;
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes
const OTP_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
const RESEND_COOLDOWN_MS = 45 * 1000; // 45 seconds

function getClientIp(event) {
  const h = event.headers || {};
  return (
    h['x-forwarded-for']?.split(',')[0].trim() ||
    h['client-ip'] ||
    h['x-real-ip'] ||
    event.ip ||
    'unknown-ip'
  );
}

function checkRateLimit(store, key, maxCount) {
  const now = Date.now();
  const record = store.get(key);
  if (!record) return { allowed: true, remaining: maxCount };

  if (now > record.resetAt) {
    store.delete(key);
    return { allowed: true, remaining: maxCount };
  }

  if (record.count >= maxCount) {
    const minutesLeft = Math.ceil((record.resetAt - now) / 60000);
    return { allowed: false, minutesLeft };
  }

  return { allowed: true, remaining: maxCount - record.count };
}

function recordAttempt(store, key, maxCount) {
  const now = Date.now();
  const existing = store.get(key);
  const record = (!existing || now > existing.resetAt)
    ? { count: 0, resetAt: now + LOCKOUT_MS }
    : existing;
  record.count += 1;
  store.set(key, record);
  return Math.max(0, maxCount - record.count);
}

function clearRateLimit(ip) {
  rateLimitStore.delete(ip);
}

// Create Nodemailer Transporter strictly from server environment variables
function createTransporter() {
  const host = (process.env.SMTP_HOST || 'smtp.hostinger.com').trim();
  const port = parseInt(process.env.SMTP_PORT || '465', 10);
  const user = (process.env.SMTP_USER || 'hello@vyaaptam.com').trim();
  const pass = process.env.SMTP_PASS || '';

  if (!pass) {
    return null;
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass }
  });
}

function generateOtpEmailHtml(otp, clientIp, email) {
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
          A login attempt for <strong>${email}</strong> was requested on Vyaaptam Admin Studio. Use the one-time code below to authenticate:
        </p>
        <div style="background: #faf8f5; border: 2px dashed #ef7a2d; border-radius: 16px; padding: 20px; text-align: center; margin-bottom: 24px;">
          <span style="font-family: monospace; font-size: 38px; font-weight: 800; letter-spacing: 8px; color: #1b1533;">${otp}</span>
          <p style="font-size: 12px; color: #7f7a8c; margin: 8px 0 0;">Valid for 10 minutes · Single use only</p>
        </div>
        <div style="border-top: 1px solid #f0ecdf; padding-top: 20px; font-size: 12px; color: #7f7a8c; line-height: 1.6;">
          <p style="margin: 0 0 6px;"><strong>Request Details:</strong></p>
          <p style="margin: 0;">• Timestamp: ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST</p>
          <p style="margin: 0;">• Device IP: ${clientIp}</p>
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
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers: CORS_HEADERS, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: CORS_HEADERS, body: JSON.stringify({ error: 'Method Not Allowed' }) };
  }

  const clientIp = getClientIp(event);
  const rateLimit = checkRateLimit(rateLimitStore, clientIp, MAX_ATTEMPTS);

  if (!rateLimit.allowed) {
    return {
      statusCode: 429,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        error: `Security Lockout Active: Too many failed login attempts. Please wait ${rateLimit.minutesLeft} minutes before trying again.`
      })
    };
  }

  let body = {};
  try {
    body = JSON.parse(event.body || '{}');
  } catch (e) {
    return { statusCode: 400, headers: CORS_HEADERS, body: JSON.stringify({ error: 'Invalid JSON request payload' }) };
  }

  const action = body.action; // 'send_otp' | 'forgot_password' | 'verify_otp'
  const email = (body.email || '').trim().toLowerCase();

  // Fail closed if server auth secrets are not configured
  if (!getSessionSecret()) {
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        error: 'Server authentication configuration incomplete: SESSION_SECRET must be set in environment variables.'
      })
    };
  }

  // --------------------------------------------------------------------------
  // ACTION 1: SEND OTP or FORGOT PASSWORD
  // --------------------------------------------------------------------------
  if (action === 'send_otp' || action === 'forgot_password') {
    const password = String(body.password || '');

    if (!isAuthorizedAdminEmail(email)) {
      const remaining = recordAttempt(rateLimitStore, clientIp, MAX_ATTEMPTS);
      return {
        statusCode: 401,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          error: `Unauthorized email address. Access is restricted to authorized administrators. (${remaining} attempts remaining)`
        })
      };
    }

    if (action === 'send_otp') {
      const configuredPasscode = process.env.ADMIN_PASSCODE || '';
      if (!configuredPasscode) {
        return {
          statusCode: 500,
          headers: CORS_HEADERS,
          body: JSON.stringify({
            error: 'Server authentication configuration incomplete: ADMIN_PASSCODE must be set in environment variables.'
          })
        };
      }

      if (!timingSafeEqualStrings(password, configuredPasscode)) {
        const remaining = recordAttempt(rateLimitStore, clientIp, MAX_ATTEMPTS);
        return {
          statusCode: 401,
          headers: CORS_HEADERS,
          body: JSON.stringify({
            error: `Invalid admin credentials. Please verify your password. (${remaining} attempts remaining)`
          })
        };
      }
    }

    // Limit OTP generation frequency per IP to prevent inbox flooding
    const sendLimit = checkRateLimit(otpSendLimitStore, clientIp, MAX_OTP_SENDS_PER_WINDOW);
    if (!sendLimit.allowed) {
      return {
        statusCode: 429,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          error: `Too many verification code requests. Please wait ${sendLimit.minutesLeft} minutes before requesting another code.`
        })
      };
    }

    const existingOtp = otpStore.get(email);
    const now = Date.now();
    if (existingOtp && (now - existingOtp.lastSentAt) < RESEND_COOLDOWN_MS) {
      const waitSeconds = Math.ceil((RESEND_COOLDOWN_MS - (now - existingOtp.lastSentAt)) / 1000);
      return {
        statusCode: 429,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          error: `Please wait ${waitSeconds} seconds before requesting a new code.`
        })
      };
    }

    const transporter = createTransporter();
    if (!transporter) {
      return {
        statusCode: 500,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          error: 'SMTP credentials missing. Configure SMTP_PASS in Hostinger Environment Variables to dispatch OTP emails.'
        })
      };
    }

    const otp = Math.floor(100000 + crypto.randomInt(0, 900000)).toString();
    otpStore.set(email, {
      otp,
      expiresAt: now + OTP_EXPIRY_MS,
      tries: 0,
      lastSentAt: now
    });
    recordAttempt(otpSendLimitStore, clientIp, MAX_OTP_SENDS_PER_WINDOW);

    const smtpFrom = (process.env.SMTP_USER || 'hello@vyaaptam.com').trim();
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
        headers: CORS_HEADERS,
        body: JSON.stringify({
          error: 'Failed to dispatch OTP email via Hostinger SMTP. Please verify SMTP_PASS in Hostinger.'
        })
      };
    }

    const parts = email.split('@');
    const masked = parts[0][0] + '***@' + parts[1];

    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        success: true,
        message: `Verification code sent from ${smtpFrom} to ${masked}`,
        maskedEmail: masked,
        emailSent: true
      })
    };
  }

  // --------------------------------------------------------------------------
  // ACTION 2: VERIFY OTP
  // --------------------------------------------------------------------------
  if (action === 'verify_otp') {
    if (!isAuthorizedAdminEmail(email)) {
      const remaining = recordAttempt(rateLimitStore, clientIp, MAX_ATTEMPTS);
      return {
        statusCode: 401,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          error: `Unauthorized email address. (${remaining} attempts remaining)`
        })
      };
    }

    const inputOtp = (body.otp || '').trim();
    const record = otpStore.get(email);
    const now = Date.now();

    if (!record) {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: 'No verification code requested for this email. Please sign in again.' })
      };
    }

    if (now > record.expiresAt) {
      otpStore.delete(email);
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: 'Verification code has expired (10 min limit). Please request a new code.' })
      };
    }

    record.tries += 1;
    if (record.tries > 5) {
      otpStore.delete(email);
      recordAttempt(rateLimitStore, clientIp, MAX_ATTEMPTS);
      return {
        statusCode: 429,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: 'Too many incorrect code entries. Please sign in again.' })
      };
    }

    if (!inputOtp || !timingSafeEqualStrings(record.otp, inputOtp)) {
      const remainingTries = 5 - record.tries;
      recordAttempt(rateLimitStore, clientIp, MAX_ATTEMPTS);
      return {
        statusCode: 401,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          error: `Incorrect verification code. Please check your email and try again. (${remainingTries} tries remaining)`
        })
      };
    }

    // Success! Clear OTP and Rate Limits and mint signed session token
    otpStore.delete(email);
    clearRateLimit(clientIp);
    otpSendLimitStore.delete(clientIp);

    const displayName = email === 'hello@vyaaptam.com' ? 'Vyaaptam Agency Admin' : 'Admin';
    const token = signAdminToken({ email, name: displayName });

    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        success: true,
        token,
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
    headers: CORS_HEADERS,
    body: JSON.stringify({ error: 'Invalid action specified. Must be send_otp, forgot_password, or verify_otp.' })
  };
};
