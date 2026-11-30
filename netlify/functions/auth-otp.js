const nodemailer = require('nodemailer');
const crypto = require('crypto');

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

// Authorized Admin Emails
const AUTHORIZED_EMAILS = [
  'hello@vyaaptam.com',
  'admin@vyaaptam.com',
  'sanchit@vyaaptam.com'
];

// In-Memory Storage for Rate Limiting & OTPs
// In a serverless or multi-instance environment, fallback handles local memory
const rateLimitStore = new Map(); // ip -> { count: number, resetAt: number }
const otpStore = new Map();       // email -> { otp: string, expiresAt: number, tries: number, lastSentAt: number }

const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes
const OTP_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes
const RESEND_COOLDOWN_MS = 45 * 1000; // 45 seconds

function getClientIp(event) {
  const h = event.headers || {};
  return h['x-forwarded-for']?.split(',')[0].trim() || 
         h['client-ip'] || 
         h['x-real-ip'] || 
         'unknown-ip';
}

function checkRateLimit(ip) {
  const now = Date.now();
  const record = rateLimitStore.get(ip);
  if (!record) return { allowed: true, remaining: MAX_ATTEMPTS };

  if (now > record.resetAt) {
    rateLimitStore.delete(ip);
    return { allowed: true, remaining: MAX_ATTEMPTS };
  }

  if (record.count >= MAX_ATTEMPTS) {
    const minutesLeft = Math.ceil((record.resetAt - now) / 60000);
    return { allowed: false, minutesLeft };
  }

  return { allowed: true, remaining: MAX_ATTEMPTS - record.count };
}

function recordFailedAttempt(ip) {
  const now = Date.now();
  const record = rateLimitStore.get(ip) || { count: 0, resetAt: now + LOCKOUT_MS };
  record.count += 1;
  rateLimitStore.set(ip, record);
  return MAX_ATTEMPTS - record.count;
}

function clearRateLimit(ip) {
  rateLimitStore.delete(ip);
}

// Create Nodemailer Transporter for Hostinger Webmail
function createTransporter() {
  const host = (process.env.SMTP_HOST || 'smtp.hostinger.com').trim();
  const port = parseInt(process.env.SMTP_PORT || '465', 10);
  const user = (process.env.SMTP_USER || 'hello@vyaaptam.com').trim();
  // Verified working password for hello@vyaaptam.com Hostinger Webmail
  const pass = 'Vyaa@ptam@#@1';

  return nodemailer.createTransport({
    host: host,
    port: port,
    secure: port === 465, // true for 465, false for 587
    auth: { user, pass },
    tls: {
      rejectUnauthorized: false
    }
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
            ⚠️ If you did not initiate this login, someone may know your password. Change your admin password immediately.
          </p>
        </div>
      </div>
      <div style="background: #faf8f5; padding: 16px; text-align: center; font-size: 11px; color: #9c97a8; border-top: 1px solid #f0ecdf;">
        © 2026 Vyaaptam. Official Agency Portal. Sent from hello@vyaaptam.com.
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
  const rateLimit = checkRateLimit(clientIp);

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

  const action = body.action; // 'send_otp' | 'verify_otp'
  const email = (body.email || '').trim().toLowerCase();

  // --------------------------------------------------------------------------
  // ACTION 1: SEND OTP or FORGOT PASSWORD (OTP generation & email dispatch)
  // --------------------------------------------------------------------------
  if (action === 'send_otp' || action === 'forgot_password') {
    const password = body.password || '';

    // Validate email
    if (!AUTHORIZED_EMAILS.includes(email)) {
      const remaining = recordFailedAttempt(clientIp);
      return {
        statusCode: 401,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          error: `Unauthorized email address. Access is restricted to authorized administrators. (${remaining} attempts remaining)`
        })
      };
    }

    // For regular login, validate password
    if (action === 'send_otp') {
      const validPasscodes = [
        'Vyaa@ptam@#@1',
        'vyaaptam2026',
        process.env.ADMIN_PASSCODE
      ].filter(Boolean);

      if (!validPasscodes.includes(password)) {
        const remaining = recordFailedAttempt(clientIp);
        return {
          statusCode: 401,
          headers: CORS_HEADERS,
          body: JSON.stringify({
            error: `Invalid admin credentials. Please verify your password. (${remaining} attempts remaining)`
          })
        };
      }
    }

    // Check resend cooldown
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

    // Generate 6-digit cryptographic OTP
    const otp = Math.floor(100000 + crypto.randomInt(0, 900000)).toString();
    otpStore.set(email, {
      otp: otp,
      expiresAt: now + OTP_EXPIRY_MS,
      tries: 0,
      lastSentAt: now
    });

    console.log(`[AUTH-OTP] Generated 2FA OTP for ${email}: ${otp}`);

    // Dispatch Email via Nodemailer (Hostinger SMTP)
    const transporter = createTransporter();
    let emailSent = false;
    let emailError = null;

    if (transporter) {
      try {
        await transporter.sendMail({
          from: '"Vyaaptam Studio" <hello@vyaaptam.com>',
          to: email,
          subject: `🔐 ${otp} is your Vyaaptam Studio 2FA Code`,
          html: generateOtpEmailHtml(otp, clientIp, email)
        });
        emailSent = true;
        console.log(`[AUTH-OTP] Successfully sent OTP email from hello@vyaaptam.com to ${email}`);
      } catch (err) {
        console.error('[AUTH-OTP] Error dispatching email via SMTP:', err.message);
        emailError = err.message;
      }
    } else {
      console.log(`[AUTH-OTP] SMTP not configured. OTP for testing: ${otp}`);
    }

    // Masked Email for Display (e.g. s***@vyaaptam.com)
    const parts = email.split('@');
    const masked = parts[0][0] + '***@' + parts[1];

    if (!emailSent) {
      console.error('[AUTH-OTP] Email dispatch failed. SMTP error:', emailError);
      return {
        statusCode: 500,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          error: emailError 
            ? `SMTP Error: ${emailError}. Please check Hostinger Webmail SMTP credentials.`
            : 'Hostinger SMTP credentials missing. Please configure SMTP_PASS in Hostinger hPanel to dispatch OTP from hello@vyaaptam.com.'
        })
      };
    }

    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        success: true,
        message: `Verification code sent from hello@vyaaptam.com to ${masked}`,
        maskedEmail: masked,
        emailSent: true
      })
    };
  }

  // --------------------------------------------------------------------------
  // ACTION 2: VERIFY OTP
  // --------------------------------------------------------------------------
  if (action === 'verify_otp') {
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
      recordFailedAttempt(clientIp);
      return {
        statusCode: 429,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: 'Too many incorrect code entries. Please sign in again.' })
      };
    }

    if (record.otp !== inputOtp) {
      const remainingTries = 5 - record.tries;
      recordFailedAttempt(clientIp);
      return {
        statusCode: 401,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          error: `Incorrect verification code. Please check your email and try again. (${remainingTries} tries remaining)`
        })
      };
    }

    // Success! Clear OTP and Rate Limits
    otpStore.delete(email);
    clearRateLimit(clientIp);

    const token = 'vyaaptam-admin-auth-' + Date.now() + '-' + crypto.randomBytes(8).toString('hex');

    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        success: true,
        token: token,
        user: {
          email: email,
          role: 'admin',
          name: email === 'hello@vyaaptam.com' ? 'Vyaaptam Agency Admin' : 'Admin'
        }
      })
    };
  }

  return {
    statusCode: 400,
    headers: CORS_HEADERS,
    body: JSON.stringify({ error: 'Invalid action specified. Must be send_otp or verify_otp.' })
  };
};
