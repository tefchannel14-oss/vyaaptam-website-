const { getSupabaseClient, getMockStore, isMockFallbackAllowed } = require('./_supabase');
const { getCorsHeaders, handlePreflight } = require('./_cors');
const { getSmtpFrom, createSmtpTransporter, escapeHtml, sanitizeHeaderText } = require('./_mailer');
const { getClientIp } = require('./_request');
const { safeJsonParse } = require('./_sanitize');
const {
  validateEmailSecurity,
  assessLeadSpamAndTiming,
  computeLeadPriority,
  sendVisitorAutoReply,
  syncToBrevo,
  dispatchCrmWebhook
} = require('./_automation');

const leadRateLimitStore = new Map();
const MAX_LEAD_REQUESTS = 8;
const LEAD_WINDOW_MS = 15 * 60 * 1000;

function checkLeadRateLimit(ip) {
  const now = Date.now();
  // Prune expired records periodically to keep memory bounded
  if (leadRateLimitStore.size > 500) {
    for (const [k, v] of leadRateLimitStore.entries()) {
      if (now > v.resetAt) leadRateLimitStore.delete(k);
    }
  }
  const existing = leadRateLimitStore.get(ip);
  const record = (!existing || now > existing.resetAt)
    ? { count: 0, resetAt: now + LEAD_WINDOW_MS }
    : existing;
  record.count += 1;
  leadRateLimitStore.set(ip, record);
  if (record.count > MAX_LEAD_REQUESTS) {
    const minutesLeft = Math.max(1, Math.ceil((record.resetAt - now) / 60000));
    return { allowed: false, minutesLeft };
  }
  return { allowed: true };
}

function cleanAttr(val, maxLen = 150) {
  const s = String(val || '').trim();
  return s ? s.slice(0, maxLen) : '';
}

function buildAttributionSummary(attr) {
  const entries = Object.entries(attr).filter(([, v]) => Boolean(v));
  if (!entries.length) return null;
  return '[Attribution] ' + entries.map(([k, v]) => `${k}=${v}`).join(' | ');
}

function getLeadNotificationRecipients() {
  const recipients = new Set(['hello@vyaaptam.com']);
  const adminEnv = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEnv)) {
    recipients.add(adminEnv);
  }
  return Array.from(recipients).join(', ');
}

async function sendNewLeadNotification({ leadId, leadRecord, attributionSummary, priority }) {
  if (String(process.env.NOTIFY_NEW_LEADS || 'true').toLowerCase() !== 'true') {
    return { skipped: true, reason: 'NOTIFY_NEW_LEADS disabled' };
  }

  const transporter = createSmtpTransporter();
  if (!transporter) {
    console.warn('[LEADS] Notification skipped: SMTP_PASS is not configured.');
    return { skipped: true, reason: 'SMTP_PASS missing' };
  }

  const safeName = sanitizeHeaderText(leadRecord.name, 80);
  const safeService = sanitizeHeaderText(leadRecord.service || 'General Enquiry', 60);
  const priorityLabel = priority ? `${priority.tier} (${priority.score})` : 'WARM';
  const cleanDigits = String(leadRecord.phone || '').replace(/[^0-9]/g, '');
  const waNumber = cleanDigits.length === 10 ? `91${cleanDigits}` : cleanDigits;
  const smtpFrom = getSmtpFrom();
  const toRecipients = getLeadNotificationRecipients();
  const consentLabel = leadRecord.consent_accepted
    ? `Granted (${leadRecord.consent_version || 'dpdp-gdpr-2026.12'})`
    : 'Submitted via API';

  const html = `
  <!DOCTYPE html>
  <html>
  <head><meta charset="utf-8"><title>New Website Enquiry — Vyaaptam</title></head>
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#f7f5f0; margin:0; padding:24px; color:#1b1533;">
    <div style="max-width:580px; margin:0 auto; background:#ffffff; border-radius:18px; border:1px solid #e7e2d7; overflow:hidden;">
      <div style="background:linear-gradient(135deg,#1b1533 0%,#2f2052 100%); padding:24px 28px;">
        <p style="margin:0; color:#ef7a2d; font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:2px;">Vyaaptam Lead Alert</p>
        <h1 style="margin:6px 0 0; color:#ffffff; font-size:20px; font-weight:700;">New Enquiry from ${escapeHtml(leadRecord.name)}</h1>
      </div>
      <div style="padding:24px 28px; font-size:14px; line-height:1.6;">
        <table style="width:100%; border-collapse:collapse;">
          <tr><td style="padding:6px 0; color:#7f7a8c; width:130px;">Name</td><td style="padding:6px 0; font-weight:600;">${escapeHtml(leadRecord.name)}</td></tr>
          ${leadRecord.company ? `<tr><td style="padding:6px 0; color:#7f7a8c;">Company</td><td style="padding:6px 0;">${escapeHtml(leadRecord.company)}</td></tr>` : ''}
          <tr><td style="padding:6px 0; color:#7f7a8c;">Email</td><td style="padding:6px 0;"><a href="mailto:${escapeHtml(leadRecord.email)}" style="color:#6b36c8;">${escapeHtml(leadRecord.email)}</a></td></tr>
          <tr><td style="padding:6px 0; color:#7f7a8c;">Phone / WA</td><td style="padding:6px 0;"><a href="tel:${escapeHtml(leadRecord.phone)}" style="color:#1b1533; font-weight:600;">${escapeHtml(leadRecord.phone)}</a>${waNumber ? ` · <a href="https://wa.me/${waNumber}" style="color:#059669; font-weight:600;">WhatsApp Chat ↗</a>` : ''}</td></tr>
          <tr><td style="padding:6px 0; color:#7f7a8c;">Service</td><td style="padding:6px 0;">${escapeHtml(leadRecord.service || 'General Enquiry')}</td></tr>
          ${leadRecord.budget ? `<tr><td style="padding:6px 0; color:#7f7a8c;">Budget</td><td style="padding:6px 0;">${escapeHtml(leadRecord.budget)}</td></tr>` : ''}
          <tr><td style="padding:6px 0; color:#7f7a8c;">Priority</td><td style="padding:6px 0; font-weight:700;">${escapeHtml(priorityLabel)}</td></tr>
          <tr><td style="padding:6px 0; color:#7f7a8c;">Source Page</td><td style="padding:6px 0;"><code>${escapeHtml(leadRecord.source_page || '/')}</code></td></tr>
          <tr><td style="padding:6px 0; color:#7f7a8c;">DPDP Consent</td><td style="padding:6px 0; font-size:12px;">${escapeHtml(consentLabel)}</td></tr>
          ${attributionSummary ? `<tr><td style="padding:6px 0; color:#7f7a8c;">Attribution</td><td style="padding:6px 0; font-size:12px;">${escapeHtml(attributionSummary)}</td></tr>` : ''}
        </table>
        <div style="margin-top:16px; padding:14px 16px; background:#faf8f5; border-left:3px solid #ef7a2d; border-radius:8px;">
          <p style="margin:0 0 4px; font-size:11px; text-transform:uppercase; letter-spacing:1px; color:#7f7a8c; font-weight:700;">Message / Goals</p>
          <p style="margin:0; white-space:pre-wrap;">${escapeHtml(leadRecord.message)}</p>
        </div>
        <div style="margin-top:20px; text-align:center;">
          <a href="https://vyaaptam.com/admin" style="display:inline-block; background:#1b1533; color:#ffffff; text-decoration:none; padding:10px 20px; border-radius:999px; font-size:13px; font-weight:600;">Open Admin Studio CRM →</a>
        </div>
      </div>
      <div style="background:#faf8f5; padding:12px 24px; font-size:11px; color:#7f7a8c; border-top:1px solid #f0ecdf; text-align:center;">
        Lead ID: ${escapeHtml(String(leadId || ''))} · ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
      </div>
    </div>
  </body>
  </html>`;

  const mailPromise = transporter.sendMail({
    from: `"Vyaaptam Lead Alerts" <${smtpFrom}>`,
    to: toRecipients,
    replyTo: sanitizeHeaderText(leadRecord.email, 120),
    subject: `[${priority ? priority.tier : 'WARM'}] New Lead: ${safeName} (${safeService}) — Vyaaptam`,
    html
  });

  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error('SMTP notification timeout after 4000ms')), 4000)
  );

  await Promise.race([mailPromise, timeoutPromise]);
  return { sent: true, to: toRecipients };
}

exports.handler = async (event) => {
  const corsHeaders = getCorsHeaders(event, 'POST, OPTIONS');

  // Handle CORS preflight
  if (event.httpMethod === 'OPTIONS') {
    return handlePreflight(event, 'POST, OPTIONS');
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: corsHeaders,
      body: JSON.stringify({ error: 'Method Not Allowed' })
    };
  }

  const clientIp = getClientIp(event);
  const rateCheck = checkLeadRateLimit(clientIp);
  if (!rateCheck.allowed) {
    return {
      statusCode: 429,
      headers: corsHeaders,
      body: JSON.stringify({
        error: `Too many enquiries submitted from your network. Please wait ${rateCheck.minutesLeft} minutes or call us directly at +91 63967 16516.`
      })
    };
  }

  try {
    let data;
    const contentType = event.headers['content-type'] || '';

    if (contentType.includes('application/json')) {
      data = safeJsonParse(event.body || '{}');
    } else {
      // URL-encoded form data (block prototype-pollution keys)
      const params = new URLSearchParams(event.body || '');
      data = Object.create(null);
      params.forEach((value, key) => {
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') return;
        data[key] = value;
      });
    }

    // 1. Honeypot Anti-Spam Check
    if (data['bot-field'] || data.bot_field) {
      console.warn('Bot submission dropped via honeypot.');
      return {
        statusCode: 200,
        headers: corsHeaders,
        body: JSON.stringify({ success: true, message: 'Received' })
      };
    }

    // 2. Field Validations
    const name = (data.name || '').trim();
    const email = (data.email || '').trim().toLowerCase();
    const phone = (data.phone || '').trim();
    const message = (data.message || '').trim();
    const company = (data.company || '').trim();
    const service = (data.service || '').trim();
    const budget = (data.budget || '').trim();
    const source_page = (data.source_page || '').trim() || '/';

    if (!name || name.length < 2) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ error: 'Please enter your full name.' })
      };
    }

    const emailCheck = await validateEmailSecurity(email);
    if (!emailCheck.valid) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ error: emailCheck.error || 'Please enter a valid email address.' })
      };
    }

    if (!phone || phone.length < 8) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ error: 'Please enter a valid phone number.' })
      };
    }

    if (!message || message.length < 5) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ error: 'Please enter a brief message describing your goals.' })
      };
    }

    if (data.consent_accepted === false || data.consent_accepted === 'false') {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ error: 'Please accept the Privacy Policy, Terms & EULA before submitting.' })
      };
    }

    // 2b. Multi-layer anti-spam & bot timing guard (silent drop so bots do not retry or abuse SMTP)
    const spamCheck = assessLeadSpamAndTiming({
      name,
      company,
      phone,
      service,
      message,
      formLoadedAt: data.form_loaded_at
    });
    if (spamCheck.isSpam) {
      console.warn('[LEADS] Spam submission silently dropped:', spamCheck.reasons.join(', '));
      return {
        statusCode: 200,
        headers: corsHeaders,
        body: JSON.stringify({ success: true, message: 'Received' })
      };
    }

    const priority = computeLeadPriority({ company, service, budget, message, source_page });
    const priorityTag = `[Priority: ${priority.tier} (${priority.score}/100)]`;

    const consentAccepted = data.consent_accepted === true || data.consent_accepted === 'true' || data.consent_accepted === 'on';
    const consentVersion = cleanAttr(data.consent_version, 40) || 'dpdp-gdpr-2026.12';
    const consentTimestamp = cleanAttr(data.consent_timestamp, 40) || new Date().toISOString();
    const consentSummary = consentAccepted ? `[Consent] ${consentVersion} @ ${consentTimestamp}` : null;

    // Extract Marketing Attribution Parameters (UTM / GCLID / FBCLID)
    const attribution = {
      utm_source: cleanAttr(data.utm_source, 120),
      utm_medium: cleanAttr(data.utm_medium, 120),
      utm_campaign: cleanAttr(data.utm_campaign, 150),
      utm_content: cleanAttr(data.utm_content, 150),
      utm_term: cleanAttr(data.utm_term, 150),
      gclid: cleanAttr(data.gclid, 255),
      fbclid: cleanAttr(data.fbclid, 255)
    };
    const hasAttribution = Object.values(attribution).some(Boolean);
    const attributionSummary = buildAttributionSummary(attribution);
    const combinedNotes = [priorityTag, attributionSummary, consentSummary].filter(Boolean).join(' | ') || null;

    const baseLeadRecord = {
      name,
      company,
      email: emailCheck.email,
      phone,
      service,
      budget,
      message,
      status: 'new',
      source_page,
      notes: [priorityTag, consentSummary].filter(Boolean).join(' | '),
      ip_address: clientIp !== 'unknown-ip' ? clientIp : null,
      user_agent: event.headers['user-agent'] || null
    };

    const supabase = getSupabaseClient();
    let leadId;

    if (supabase) {
      let insertPayload = hasAttribution ? { ...baseLeadRecord, ...attribution } : baseLeadRecord;
      let { data: inserted, error } = await supabase
        .from('leads')
        .insert([insertPayload])
        .select()
        .single();

      // Safe fallback if attribution columns have not yet been migrated in Supabase
      if (error && hasAttribution && (error.code === 'PGRST204' || error.code === '42703')) {
        console.warn('[LEADS] Attribution columns not yet present in DB schema; storing attribution in lead notes.');
        const fallbackRecord = {
          ...baseLeadRecord,
          notes: combinedNotes
        };
        const retry = await supabase
          .from('leads')
          .insert([fallbackRecord])
          .select()
          .single();
        inserted = retry.data;
        error = retry.error;
      }

      if (error) {
        console.error('[LEADS] Supabase insert error:', error.code || '', error.message || error);
        throw error;
      }

      if (!inserted || !inserted.id) {
        throw new Error('Supabase insert succeeded without returning a persisted lead record ID.');
      }

      leadId = inserted.id;

      // Log activity and explicitly check error
      const { error: logError } = await supabase.from('lead_activity_log').insert([{
        lead_id: leadId,
        action: 'CREATED',
        details: `New enquiry received from ${name} (${company || 'Individual'}) via ${source_page}${combinedNotes ? ' | ' + combinedNotes : ''}`
      }]);

      if (logError) {
        console.error('[LEADS] Activity log insert error:', logError.code || '', logError.message || logError);
      }
    } else if (isMockFallbackAllowed()) {
      // Explicitly opted-in local development / test mock storage
      const mockStore = getMockStore();
      leadId = 'lead-' + Date.now();
      mockStore.unshift({
        id: leadId,
        created_at: new Date().toISOString(),
        ...baseLeadRecord,
        ...attribution,
        consent_accepted: consentAccepted,
        consent_version: consentVersion,
        consent_timestamp: consentTimestamp,
        notes: combinedNotes
      });
    } else {
      console.error('[LEADS] CRITICAL: Database persistence unavailable (Supabase client not configured). Rejecting lead submission instead of using volatile memory.');
      return {
        statusCode: 503,
        headers: corsHeaders,
        body: JSON.stringify({
          error: 'Enquiry storage is temporarily unavailable. Please try again shortly or call us at +91 63967 16516.'
        })
      };
    }

    // Dispatch Admin Email, Safe Visitor Auto-Reply & Optional Brevo/Webhook (all fail-safe non-blocking)
    try {
      await sendNewLeadNotification({
        leadId,
        leadRecord: { ...baseLeadRecord, consent_accepted: consentAccepted, consent_version: consentVersion },
        attributionSummary,
        priority
      });
    } catch (notifyErr) {
      console.error('[LEADS] Notification email failed (lead still saved):', notifyErr.message || notifyErr);
    }

    try {
      const transporter = createSmtpTransporter();
      await sendVisitorAutoReply({
        transporter,
        smtpFrom: getSmtpFrom(),
        leadRecord: baseLeadRecord,
        isNewsletter: spamCheck.isNewsletter,
        isRoleAddress: Boolean(emailCheck.isRoleAddress)
      });
    } catch (autoErr) {
      console.error('[LEADS] Visitor auto-reply failed (lead still saved):', autoErr.message || autoErr);
    }

    await Promise.allSettled([
      syncToBrevo(baseLeadRecord, priority, spamCheck.isNewsletter),
      dispatchCrmWebhook('lead.created', {
        lead_id: leadId,
        priority,
        is_newsletter: spamCheck.isNewsletter,
        lead: {
          name: baseLeadRecord.name,
          company: baseLeadRecord.company,
          email: baseLeadRecord.email,
          phone: baseLeadRecord.phone,
          service: baseLeadRecord.service,
          budget: baseLeadRecord.budget,
          source_page: baseLeadRecord.source_page,
          ...attribution
        }
      })
    ]);

    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        success: true,
        id: leadId,
        message: 'Enquiry received successfully. A strategist will contact you within 24 hours.'
      })
    };
  } catch (err) {
    console.error('Leads handler error:', err.message || err);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({
        error: 'Failed to process enquiry. Please try again or call us at +91 63967 16516.'
      })
    };
  }
};
