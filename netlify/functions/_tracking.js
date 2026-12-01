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
    gsc_verification: cleanId(raw.gsc_verification, /^[A-Za-z0-9_-]{10,80}$/)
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
          Object.assign(merged, parsed);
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

  if (cfg.gtm_id) {
    parts.push(
      `<script id="gtm-script">(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${cfg.gtm_id}');</script>`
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
      `<script id="fb-pixel-script">!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${cfg.meta_pixel_id}');fbq('track','PageView');</script>`
    );
  }

  if (cfg.clarity_id) {
    parts.push(
      `<script id="clarity-script">(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script","${cfg.clarity_id}");</script>`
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
  getTrackingConfig,
  invalidateTrackingCache,
  injectTrackingTags,
  sanitizeTrackingConfig
};
