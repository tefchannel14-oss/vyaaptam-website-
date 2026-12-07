// netlify/functions/_tracking.js - Shared Server-Side Tracking Config & HTML Head Injector
const fs = require('fs');
const path = require('path');
const { getSupabaseClient } = require('./_supabase');

const TRACKING_ID = '00000000-0000-0000-0000-000000000099';
const SETTINGS_FILE = path.join(__dirname, '../../site/data/settings.json');
const CACHE_TTL_MS = 60 * 1000;

let cachedConfig = null;
let cacheExpiresAt = 0;
let inflightPromise = null;

const TRACKING_KEYS = ['gtm_id', 'ga4_id', 'meta_pixel_id', 'clarity_id', 'gsc_verification'];

function mergeTrackingFields(base = {}, incoming = {}, { allowExplicitClear = false } = {}) {
  const out = { ...base };
  const isExplicit = Boolean(allowExplicitClear && incoming && incoming._explicit === true);
  for (const k of TRACKING_KEYS) {
    if (!incoming || !Object.prototype.hasOwnProperty.call(incoming, k)) continue;
    const val = String(incoming[k] || '').trim();
    if (val) {
      out[k] = val;
    } else if (isExplicit) {
      out[k] = '';
    }
  }
  return out;
}

function readLocalTrackingDefaults() {
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      const raw = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
      return {
        gtm_id: raw.gtm_id || '',
        ga4_id: raw.ga4_id || '',
        meta_pixel_id: raw.meta_pixel_id || '',
        clarity_id: raw.clarity_id || '',
        gsc_verification: raw.gsc_verification || ''
      };
    }
  } catch (e) {}
  return { gtm_id: '', ga4_id: '', meta_pixel_id: '', clarity_id: '', gsc_verification: '' };
}

function normalizeGscToken(val) {
  let str = String(val || '').trim();
  const metaMatch = str.match(/content=["']([^"']+)["']/i);
  if (metaMatch) str = metaMatch[1].trim();
  str = str.replace(/^google-site-verification=/i, '').trim();
  return str;
}

function sanitizeTrackingConfig(raw = {}) {
  const cleanId = (val, regex) => {
    const str = String(val || '').trim();
    return regex.test(str) ? str : '';
  };
  return {
    gtm_id: cleanId(raw.gtm_id, /^GTM-[A-Z0-9]{4,12}$/i),
    ga4_id: cleanId(raw.ga4_id, /^G-[A-Z0-9]{6,14}$/i),
    meta_pixel_id: cleanId(raw.meta_pixel_id, /^[0-9]{8,20}$/),
    clarity_id: cleanId(raw.clarity_id, /^[a-z0-9]{6,16}$/i),
    gsc_verification: cleanId(normalizeGscToken(raw.gsc_verification), /^[A-Za-z0-9_-]{10,80}$/)
  };
}

function invalidateTrackingCache(nextConfig = null) {
  if (nextConfig) {
    cachedConfig = sanitizeTrackingConfig(nextConfig);
    cacheExpiresAt = Date.now() + CACHE_TTL_MS;
  } else {
    cacheExpiresAt = 0;
  }
}

async function getTrackingConfig() {
  const now = Date.now();
  if (cachedConfig && now < cacheExpiresAt) {
    return cachedConfig;
  }
  if (inflightPromise) return inflightPromise;

  inflightPromise = (async () => {
    const defaults = readLocalTrackingDefaults();
    let merged = { ...defaults };

    try {
      const supabase = getSupabaseClient();
      if (supabase) {
        const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1500));
        const query = supabase.from('site_settings').select('announcement_text').eq('id', TRACKING_ID).single();
        const { data } = await Promise.race([query, timeout]);
        if (data && data.announcement_text) {
          const parsed = JSON.parse(data.announcement_text);
          merged = mergeTrackingFields(merged, parsed, { allowExplicitClear: true });
        }
      }
    } catch (e) {
      // Fall back gracefully to defaults / previous cache
      if (cachedConfig) return cachedConfig;
    }

    cachedConfig = sanitizeTrackingConfig(merged);
    cacheExpiresAt = Date.now() + CACHE_TTL_MS;
    return cachedConfig;
  })().finally(() => {
    inflightPromise = null;
  });

  return inflightPromise;
}

function buildHeadSnippets(cfg) {
  const parts = [];

  if (cfg.gsc_verification) {
    parts.push(`<meta name="google-site-verification" content="${cfg.gsc_verification}"/>`);
  }

  // Google Consent Mode v2 + EU/UK Opt-In / India DPDP Opt-Out initializer (runs before any tag)
  parts.push(
    `<script id="vyaaptam-consent-init">(function(){` +
    `window.dataLayer=window.dataLayer||[];` +
    `function gtag(){dataLayer.push(arguments);}` +
    `window.gtag=window.gtag||gtag;` +
    `var KEY='vyaaptam_cookie_consent_v1';` +
    `var tz='';try{tz=Intl.DateTimeFormat().resolvedOptions().timeZone||'';}catch(e){}` +
    `var qs='';try{qs=window.location.search||'';}catch(e){}` +
    `var isEu=/^Europe\\//.test(tz)||/^(Atlantic\\/(Reykjavik|Azores|Canary|Madeira)|Arctic\\/Longyearbyen)$/.test(tz)||/[?&]consent_region=eu/i.test(qs);` +
    `var saved=null;try{var raw=localStorage.getItem(KEY);if(raw)saved=JSON.parse(raw);}catch(e){}` +
    `var hasChoice=Boolean(saved&&typeof saved.analytics==='boolean');` +
    `var analytics=hasChoice?Boolean(saved.analytics):!isEu;` +
    `var marketing=hasChoice?Boolean(saved.marketing):!isEu;` +
    `window.__vyaaptamConsentState={isEu:isEu,hasChoice:hasChoice,analytics:analytics,marketing:marketing,version:'2026.12'};` +
    `window.__vyaaptamConsentAllowAnalytics=function(){return Boolean(window.__vyaaptamConsentState&&window.__vyaaptamConsentState.analytics);};` +
    `window.__vyaaptamConsentAllowMarketing=function(){return Boolean(window.__vyaaptamConsentState&&window.__vyaaptamConsentState.marketing);};` +
    `gtag('consent','default',{ad_storage:marketing?'granted':'denied',analytics_storage:analytics?'granted':'denied',ad_user_data:marketing?'granted':'denied',ad_personalization:marketing?'granted':'denied',functionality_storage:'granted',security_storage:'granted',wait_for_update:500});` +
    `window.__vyaaptamTrackingCfg=${JSON.stringify({ gtm_id: cfg.gtm_id || '', ga4_id: cfg.ga4_id || '', meta_pixel_id: cfg.meta_pixel_id || '', clarity_id: cfg.clarity_id || '' })};` +
    `})();</script>`
  );

  if (cfg.gtm_id) {
    parts.push(
      `<script id="gtm-script">if(window.__vyaaptamConsentAllowAnalytics()){(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${cfg.gtm_id}');}</script>`
    );
  }

  if (cfg.ga4_id) {
    parts.push(
      `<script id="ga4-script" async src="https://www.googletagmanager.com/gtag/js?id=${cfg.ga4_id}"></script>` +
      `<script id="ga4-config">window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag('js',new Date());gtag('config','${cfg.ga4_id}',{send_page_view:true});</script>`
    );
  }

  if (cfg.meta_pixel_id) {
    parts.push(
      `<script id="fb-pixel-script">if(window.__vyaaptamConsentAllowMarketing()){!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${cfg.meta_pixel_id}');fbq('track','PageView');}</script>`
    );
  }

  if (cfg.clarity_id) {
    parts.push(
      `<script id="clarity-script">if(window.__vyaaptamConsentAllowAnalytics()){(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script","${cfg.clarity_id}");if(typeof window.clarity==='function'){window.clarity('consent',true);}}</script>`
    );
  }

  return parts.join('');
}

function injectTrackingTags(html, pathname, cfg) {
  if (!html || !cfg) return html;
  // Never inject marketing analytics inside Admin Studio
  const lower = String(pathname || '').toLowerCase();
  if (lower.startsWith('/admin') || lower.includes('admin.html')) {
    return html;
  }

  let output = html;
  const headSnippets = buildHeadSnippets(cfg);
  if (headSnippets && output.includes('</head>')) {
    output = output.replace('</head>', headSnippets + '</head>');
  }

  if (cfg.gtm_id) {
    const noscript = `<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=${cfg.gtm_id}" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>`;
    if (output.includes('<body>')) {
      output = output.replace('<body>', '<body>' + noscript);
    }
  }

  return output;
}

module.exports = {
  TRACKING_KEYS,
  mergeTrackingFields,
  getTrackingConfig,
  invalidateTrackingCache,
  injectTrackingTags,
  sanitizeTrackingConfig
};
