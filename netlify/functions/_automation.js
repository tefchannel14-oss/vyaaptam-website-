// netlify/functions/_automation.js - Anti-Spam Email Verification, Lead Scoring & Safe Phase-1 Automation
const dns = require('dns').promises;
const { escapeHtml, sanitizeHeaderText } = require('./_mailer');

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  'mailinator.com', 'yopmail.com', 'yopmail.fr', 'yopmail.net', 'tempmail.com', 'temp-mail.org',
  '10minutemail.com', '10minutemail.net', 'guerrillamail.com', 'guerrillamail.info', 'guerrillamail.biz',
  'sharklasers.com', 'grr.la', 'trashmail.com', 'trash-mail.com', 'dispostable.com', 'maildrop.cc',
  'getnada.com', 'mohmal.com', 'throwawaymail.com', 'fakeinbox.com', 'mintemail.com', 'burnermail.io',
  'emailondeck.com', 'spamgourmet.com', 'mailnesia.com', 'tempail.com', 'tempr.email', 'discard.email',
  'mailcatch.com', 'mytemp.email', 'tmpmail.org', 'tmpmail.net', 'moakt.com', 'linshi.email'
]);

const DOMAIN_TYPO_SUGGESTIONS = {
  'gamil.com': 'gmail.com',
  'gmial.com': 'gmail.com',
  'gmai.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com',
  'outlok.com': 'outlook.com',
  'outllok.com': 'outlook.com',
  'hotmal.com': 'hotmail.com',
  'hotmial.com': 'hotmail.com'
};

const RESERVED_FAKE_TLDS = ['.example', '.invalid', '.test', '.localhost', '.local'];

const ROLE_LOCAL_PARTS = new Set([
  'noreply', 'no-reply', 'donotreply', 'do-not-reply', 'mailer-daemon', 'postmaster', 'abuse', 'bounce'
]);

const SPAM_PHRASE_PATTERNS = [
  /\b(buy\s+backlinks?|seo\s+package|domain\s+rating|domain\s+authority|guest\s+post(?:ing)?\s+service|link\s+exchange)\b/i,
  /\b(first\s+page\s+of\s+google\s+guaranteed|rank\s+#?1\s+on\s+google|cheap\s+seo\s+services?)\b/i,
  /\b(casino|gambling|viagra|cialis|porn|escort|betting\s+app)\b/i,
  /\b(crypto\s+recovery|bitcoin\s+investment|forex\s+signals?|binary\s+options)\b/i,
  /\b(eric\s+jones|talk\s+with\s+web\s+visitors|get\s+free\s+traffic|whatsapp\s+group\s+join)\b/i
];

const URL_IN_TEXT_REGEX = /\b(?:https?:\/\/|www\.)[^\s]+/gi;
const SHORTENER_URL_REGEX = /\b(?:bit\.ly|tinyurl\.com|t\.me|rb\.gy|cutt\.ly|is\.gd|goo\.gl)\//i;

// Bounded in-memory caches (serverless warm container safe)
const mxDomainCache = new Map();
const MX_CACHE_TTL_MS = 60 * 60 * 1000;
const autoReplyCooldownMap = new Map();
const AUTO_REPLY_COOLDOWN_MS = 24 * 60 * 60 * 1000;

function pruneBoundedMap(map, maxEntries, ttlMs) {
  const now = Date.now();
  if (map.size <= maxEntries) return;
  for (const [k, v] of map.entries()) {
    if (now - v.ts > ttlMs) map.delete(k);
  }
  if (map.size > maxEntries) {
    const excess = map.size - maxEntries;
    let i = 0;
    for (const k of map.keys()) {
      map.delete(k);
      if (++i >= excess) break;
    }
  }
}

async function resolveWithTimeout(fn, timeoutMs = 1500) {
  return Promise.race([
    fn(),
    new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error('DNS timeout'), { code: 'ETIMEOUT' })), timeoutMs))
  ]);
}

async function validateEmailSecurity(rawEmail) {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!email || email.length > 254) {
    return { valid: false, error: 'Please enter a valid email address.' };
  }

  const parts = email.split('@');
  if (parts.length !== 2) {
    return { valid: false, error: 'Please enter a valid email address.' };
  }

  const [localPart, domain] = parts;
  if (!localPart || localPart.length > 64 || !domain || domain.length > 253) {
    return { valid: false, error: 'Please enter a valid email address.' };
  }
  if (localPart.startsWith('.') || localPart.endsWith('.') || localPart.includes('..')) {
    return { valid: false, error: 'Please enter a valid email address.' };
  }
  if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(domain)) {
    return { valid: false, error: 'Please enter a valid email domain.' };
  }

  if (DOMAIN_TYPO_SUGGESTIONS[domain]) {
    return {
      valid: false,
      error: `Did you mean @${DOMAIN_TYPO_SUGGESTIONS[domain]}? Please check your email spelling.`
    };
  }

  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) {
    return {
      valid: false,
      error: 'Temporary or disposable email addresses are not accepted. Please use a real work or personal email.'
    };
  }

  if (RESERVED_FAKE_TLDS.some(tld => domain.endsWith(tld)) && process.env.NODE_ENV !== 'test') {
    return { valid: false, error: 'Please enter a real email domain.' };
  }

  if (process.env.NODE_ENV === 'test' || process.env.SKIP_MX_CHECK === 'true') {
    return { valid: true, email, domain, isRoleAddress: ROLE_LOCAL_PARTS.has(localPart) };
  }

  pruneBoundedMap(mxDomainCache, 500, MX_CACHE_TTL_MS);
  const cached = mxDomainCache.get(domain);
  if (cached && (Date.now() - cached.ts) < MX_CACHE_TTL_MS) {
    if (!cached.ok) {
      return { valid: false, error: 'This email domain cannot receive emails. Please double-check your email address.' };
    }
    return { valid: true, email, domain, isRoleAddress: ROLE_LOCAL_PARTS.has(localPart) };
  }

  try {
    const mxRecords = await resolveWithTimeout(() => dns.resolveMx(domain), 1500);
    const hasMx = Array.isArray(mxRecords) && mxRecords.length > 0 && mxRecords.some(r => r && r.exchange);
    if (hasMx) {
      mxDomainCache.set(domain, { ok: true, ts: Date.now() });
      return { valid: true, email, domain, isRoleAddress: ROLE_LOCAL_PARTS.has(localPart) };
    }
    // RFC 5321 fallback: check if A record exists when no MX is published
    const aRecords = await resolveWithTimeout(() => dns.resolve4(domain), 1200);
    const hasA = Array.isArray(aRecords) && aRecords.length > 0;
    mxDomainCache.set(domain, { ok: hasA, ts: Date.now() });
    if (!hasA) {
      return { valid: false, error: 'This email domain does not appear to accept emails. Please verify your email.' };
    }
    return { valid: true, email, domain, isRoleAddress: ROLE_LOCAL_PARTS.has(localPart) };
  } catch (err) {
    const code = err && err.code;
    if (code === 'ENOTFOUND' || code === 'ENODATA' || code === 'ESERVFAIL') {
      // Check A record once before rejecting on ENODATA from MX
      if (code === 'ENODATA') {
        try {
          const aRecords = await resolveWithTimeout(() => dns.resolve4(domain), 1000);
          if (Array.isArray(aRecords) && aRecords.length > 0) {
            mxDomainCache.set(domain, { ok: true, ts: Date.now() });
            return { valid: true, email, domain, isRoleAddress: ROLE_LOCAL_PARTS.has(localPart) };
          }
        } catch (_) {}
      }
      mxDomainCache.set(domain, { ok: false, ts: Date.now() });
      return { valid: false, error: 'This email domain cannot receive emails. Please double-check your email address.' };
    }
    // Fail-open on transient DNS network timeout/offline so legitimate enquiries are never lost
    return { valid: true, email, domain, dnsSkipped: true, isRoleAddress: ROLE_LOCAL_PARTS.has(localPart) };
  }
}

function isDummyPhone(phone, isNewsletter) {
  if (isNewsletter) return false;
  const digits = String(phone || '').replace(/[^0-9]/g, '');
  if (digits.length < 8) return true;
  const last10 = digits.slice(-10);
  if (/^(\d)\1{7,}$/.test(last10)) return true;
  if (last10 === '1234567890' || last10 === '0123456789' || last10 === '9876543210') return true;
  return false;
}

function assessLeadSpamAndTiming({ name, company, phone, service, message, formLoadedAt }) {
  const reasons = [];
  const isNewsletter = service === 'Daily Blog Newsletter' || name === 'Newsletter Reader';

  // 1. Instant bot timing trap (< 1.2s from form mount to submit)
  if (formLoadedAt !== undefined && formLoadedAt !== null && formLoadedAt !== '') {
    const loadedNum = Number(formLoadedAt);
    if (Number.isFinite(loadedNum) && loadedNum > 0) {
      const elapsed = Date.now() - loadedNum;
      if (elapsed >= 0 && elapsed < 1200) {
        reasons.push(`bot_fast_submit_${elapsed}ms`);
      }
    }
  }

  // 2. URLs inside Name or Company fields are strong bot spam signals
  if (URL_IN_TEXT_REGEX.test(name || '') || URL_IN_TEXT_REGEX.test(company || '')) {
    reasons.push('url_in_name_or_company');
  }
  URL_IN_TEXT_REGEX.lastIndex = 0;

  // 3. Message spam links / shorteners / unsolicited promo phrases
  const msg = String(message || '');
  const urlsInMsg = msg.match(URL_IN_TEXT_REGEX) || [];
  if (urlsInMsg.length >= 2) {
    reasons.push(`multiple_urls_${urlsInMsg.length}`);
  }
  if (SHORTENER_URL_REGEX.test(msg)) {
    reasons.push('shortener_url');
  }
  for (const pat of SPAM_PHRASE_PATTERNS) {
    if (pat.test(msg) || pat.test(name || '')) {
      reasons.push('spam_phrase_match');
      break;
    }
  }

  // 4. Dummy phone numbers on real enquiry forms
  if (isDummyPhone(phone, isNewsletter)) {
    reasons.push('dummy_phone_number');
  }

  return {
    isSpam: reasons.length > 0,
    isNewsletter,
    reasons
  };
}

function computeLeadPriority({ company, service, budget, message, source_page }) {
  const svc = String(service || '').toLowerCase();
  const bud = String(budget || '').toLowerCase();
  const src = String(source_page || '').toLowerCase();
  const isNewsletter = svc.includes('newsletter');

  if (isNewsletter) {
    return { tier: 'NURTURE', score: 25, reason: 'Blog newsletter subscriber' };
  }

  let score = 50;
  if (company && String(company).trim().length >= 2) score += 10;
  if (/(50,000|50k|1,00,000|1l|2l|5l|retainer|enterprise|monthly|usd|\$)/i.test(bud)) score += 25;
  else if (bud.trim().length > 0) score += 10;

  if (/(automation|seo|performance|ahmedabad|web development|shopify|branding)/i.test(svc)) score += 15;
  if (src.includes('seo-checklist-2027') || src.includes('ahmedabad') || src.includes('services/')) score += 10;
  if (String(message || '').trim().length >= 40) score += 5;

  const clamped = Math.min(100, score);
  const tier = clamped >= 75 ? 'HOT' : 'WARM';
  return { tier, score: clamped, reason: tier === 'HOT' ? 'High-intent budget/service enquiry' : 'Standard consultation enquiry' };
}

function validateSafeHttpsUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  if (!s) return null;
  try {
    const parsed = new URL(s);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return null;
    }
    return parsed.toString();
  } catch (_) {
    return null;
  }
}

function canSendAutoReplyToEmail(email) {
  pruneBoundedMap(autoReplyCooldownMap, 500, AUTO_REPLY_COOLDOWN_MS);
  const key = String(email || '').toLowerCase();
  const prev = autoReplyCooldownMap.get(key);
  if (prev && (Date.now() - prev.ts) < AUTO_REPLY_COOLDOWN_MS) {
    return false;
  }
  autoReplyCooldownMap.set(key, { ts: Date.now() });
  return true;
}

async function sendVisitorAutoReply({ transporter, smtpFrom, leadRecord, isNewsletter, isRoleAddress }) {
  if (String(process.env.AUTO_REPLY_LEADS || 'true').toLowerCase() !== 'true') {
    return { skipped: true, reason: 'AUTO_REPLY_LEADS disabled' };
  }
  if (!transporter) {
    return { skipped: true, reason: 'SMTP transporter unavailable' };
  }
  if (isRoleAddress) {
    return { skipped: true, reason: 'Role email skipped' };
  }
  if (!canSendAutoReplyToEmail(leadRecord.email)) {
    return { skipped: true, reason: '24h cooldown active' };
  }

  const bookingUrl = validateSafeHttpsUrl(process.env.BOOKING_URL) || 'https://cal.com/vyaaptam/15min';
  const checklistUrl = 'https://vyaaptam.com/resources/seo-checklist-2027';
  const safeFirstName = escapeHtml(
    sanitizeHeaderText(
      isNewsletter ? 'Reader' : (String(leadRecord.name || '').trim().split(/\s+/)[0] || 'there'),
      40
    )
  );
  const safeService = escapeHtml(sanitizeHeaderText(leadRecord.service || 'Digital Growth Consultation', 60));

  const subject = isNewsletter
    ? 'Welcome to Vyaaptam Insights + Your 2027 SEO Checklist (.xlsx)'
    : `We Received Your ${sanitizeHeaderText(leadRecord.service || 'Strategy', 40)} Enquiry — Vyaaptam`;

  const bodyHtml = isNewsletter
    ? `
      <p>Hi ${safeFirstName},</p>
      <p>Thank you for subscribing to <strong>Vyaaptam Insights</strong>! Here are the resources promised so you can start improving rankings and automation today:</p>
      <ul style="padding-left:18px; line-height:1.7;">
        <li><a href="${checklistUrl}" style="color:#6b36c8; font-weight:600;">Download The 2027 On-Page &amp; Technical SEO Checklist (.xlsx)</a></li>
        <li><a href="https://vyaaptam.com/blog/best-marketing-automation-tools-india" style="color:#6b36c8; font-weight:600;">7 Best Marketing Automation Tools in India (2027)</a></li>
        <li><a href="https://vyaaptam.com/blog/meta-click-to-whatsapp-ads-india-2027" style="color:#6b36c8; font-weight:600;">Meta Click-to-WhatsApp Ads India (2027 Guide)</a></li>
      </ul>
      <p>Have a specific growth question? Simply reply to this email or message us on WhatsApp.</p>
    `
    : `
      <p>Hi ${safeFirstName},</p>
      <p>Thank you for reaching out to <strong>Vyaaptam</strong> regarding <strong>${safeService}</strong>. Our strategy team has received your enquiry and will respond within 24 business hours.</p>
      <div style="margin:18px 0; padding:16px; background:#faf8f5; border-radius:12px; border:1px solid #e7e2d7;">
        <p style="margin:0 0 10px; font-weight:600;">Want to fast-track your growth audit?</p>
        <a href="${escapeHtml(bookingUrl)}" style="display:inline-block; background:#ef7a2d; color:#ffffff; text-decoration:none; padding:10px 18px; border-radius:999px; font-size:13px; font-weight:600; margin-right:8px;">Book Strategy Slot ↗</a>
        <a href="https://wa.me/916396716516" style="display:inline-block; background:#1b1533; color:#ffffff; text-decoration:none; padding:10px 18px; border-radius:999px; font-size:13px; font-weight:600;">Chat on WhatsApp</a>
      </div>
      <p style="font-size:13px; color:#5e586d;">Bonus resource while you wait: <a href="${checklistUrl}" style="color:#6b36c8;">Free 2027 On-Page &amp; Technical SEO Checklist (.xlsx)</a></p>
    `;

  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif; background:#f7f5f0; margin:0; padding:24px; color:#1b1533;"><div style="max-width:560px; margin:0 auto; background:#ffffff; border-radius:18px; border:1px solid #e7e2d7; overflow:hidden;"><div style="background:#1b1533; padding:20px 24px;"><p style="margin:0; color:#ef7a2d; font-size:11px; font-weight:700; letter-spacing:2px; text-transform:uppercase;">Vyaaptam Digital &amp; Automation</p></div><div style="padding:24px; font-size:14px; line-height:1.6;">${bodyHtml}</div><div style="background:#faf8f5; padding:12px 24px; font-size:11px; color:#7f7a8c; border-top:1px solid #f0ecdf; text-align:center;">Vyaaptam · Ahmedabad (HQ) · Delhi NCR · Amroha · <a href="https://vyaaptam.com/privacy-policy" style="color:#7f7a8c;">Privacy Policy</a></div></div></body></html>`;

  const mailPromise = transporter.sendMail({
    from: `"Vyaaptam" <${smtpFrom}>`,
    to: sanitizeHeaderText(leadRecord.email, 254),
    replyTo: 'hello@vyaaptam.com',
    subject: sanitizeHeaderText(subject, 120),
    html
  });

  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error('Auto-reply SMTP timeout after 4000ms')), 4000)
  );

  await Promise.race([mailPromise, timeoutPromise]);
  return { sent: true };
}

async function fetchJsonWithTimeout(url, options, timeoutMs = 3000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    return { ok: res.ok, status: res.status };
  } finally {
    clearTimeout(timer);
  }
}

async function syncToBrevo(leadRecord, priority, isNewsletter) {
  const apiKey = String(process.env.BREVO_API_KEY || '').trim();
  if (!apiKey) return { skipped: true, reason: 'BREVO_API_KEY not configured' };

  const rawListId = isNewsletter
    ? process.env.BREVO_LIST_ID_NEWSLETTER
    : process.env.BREVO_LIST_ID_LEADS;
  const listIdNum = parseInt(String(rawListId || ''), 10);

  const payload = {
    email: leadRecord.email,
    updateEnabled: true,
    attributes: {
      FIRSTNAME: String(leadRecord.name || '').trim().split(/\s+/)[0].slice(0, 60),
      COMPANY: String(leadRecord.company || '').slice(0, 100),
      SERVICE: String(leadRecord.service || '').slice(0, 80),
      LEAD_TIER: priority ? priority.tier : 'WARM',
      SOURCE_PAGE: String(leadRecord.source_page || '/').slice(0, 150)
    }
  };
  if (Number.isFinite(listIdNum) && listIdNum > 0) {
    payload.listIds = [listIdNum];
  }

  return fetchJsonWithTimeout('https://api.brevo.com/v3/contacts', {
    method: 'POST',
    headers: {
      'accept': 'application/json',
      'content-type': 'application/json',
      'api-key': apiKey
    },
    body: JSON.stringify(payload)
  }, 3000);
}

async function dispatchCrmWebhook(eventType, payload) {
  const webhookUrl = validateSafeHttpsUrl(process.env.CRM_WEBHOOK_URL);
  if (!webhookUrl) return { skipped: true, reason: 'CRM_WEBHOOK_URL not configured or invalid' };

  return fetchJsonWithTimeout(webhookUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      event: eventType,
      timestamp: new Date().toISOString(),
      ...payload
    })
  }, 3000);
}

module.exports = {
  validateEmailSecurity,
  assessLeadSpamAndTiming,
  computeLeadPriority,
  validateSafeHttpsUrl,
  sendVisitorAutoReply,
  syncToBrevo,
  dispatchCrmWebhook
};
