const { getSupabaseClient, getMockStore, isMockFallbackAllowed } = require('./_supabase');
const { getCorsHeaders, handlePreflight } = require('./_cors');

const leadRateLimitStore = new Map();
const MAX_LEAD_REQUESTS = 8;
const LEAD_WINDOW_MS = 15 * 60 * 1000;

function getClientIp(event) {
  const h = event.headers || {};
  return (
    h['client-ip'] ||
    h['x-forwarded-for']?.split(',')[0].trim() ||
    h['x-real-ip'] ||
    event.ip ||
    'unknown-ip'
  );
}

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
      data = JSON.parse(event.body || '{}');
    } else {
      // URL-encoded form data
      const params = new URLSearchParams(event.body || '');
      data = {};
      params.forEach((value, key) => { data[key] = value; });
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

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!email || !emailRegex.test(email)) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ error: 'Please enter a valid email address.' })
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

    const baseLeadRecord = {
      name,
      company,
      email,
      phone,
      service,
      budget,
      message,
      status: 'new',
      source_page,
      notes: null,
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
          notes: attributionSummary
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
        details: `New enquiry received from ${name} (${company || 'Individual'}) via ${source_page}${attributionSummary ? ' | ' + attributionSummary : ''}`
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
        notes: attributionSummary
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
