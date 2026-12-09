// netlify/functions/content.js - Dynamic CMS & SEO API for Vyaaptam Website
const fs = require('fs');
const path = require('path');
const { getSupabaseClient, getServicesStore, getBlogStore, getSeoStore, getSettingsStore } = require('./_supabase');
const { invalidateTrackingCache, mergeTrackingFields, TRACKING_KEYS } = require('./_tracking');
const { verifyAdminRequest } = require('./_auth');
const { getCorsHeaders, handlePreflight } = require('./_cors');

const TEAM_FILE = path.join(__dirname, '../../site/data/team.json');
const SETTINGS_FILE = path.join(__dirname, '../../site/data/settings.json');
const BRANDS_FILE = path.join(__dirname, '../../site/data/brands.json');
const TEAM_ROW_ID = '00000000-0000-0000-0000-000000000098';
const BRANDS_ROW_ID = '00000000-0000-0000-0000-000000000097';

const DIST_ROOT = path.join(__dirname, '../../dist');

function saveJsonSync(siteFile, distRelPath, data, label) {
  try {
    const dir = path.dirname(siteFile);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const serialized = JSON.stringify(data, null, 2);
    fs.writeFileSync(siteFile, serialized, 'utf8');
    if (fs.existsSync(DIST_ROOT)) {
      const distTarget = path.join(DIST_ROOT, distRelPath);
      const distDir = path.dirname(distTarget);
      if (!fs.existsSync(distDir)) fs.mkdirSync(distDir, { recursive: true });
      fs.writeFileSync(distTarget, serialized, 'utf8');
    }
  } catch (e) {
    console.error(`Failed to save ${label} file:`, e);
  }
}

function getBrandsStore() {
  try {
    if (fs.existsSync(BRANDS_FILE)) {
      return JSON.parse(fs.readFileSync(BRANDS_FILE, 'utf8'));
    }
  } catch (e) { }
  return [];
}

function saveBrandsStore(data) {
  saveJsonSync(BRANDS_FILE, 'data/brands.json', data, 'brands');
}

function getTeamStore() {
  try {
    if (fs.existsSync(TEAM_FILE)) {
      return JSON.parse(fs.readFileSync(TEAM_FILE, 'utf8'));
    }
  } catch (e) { }
  return [];
}

function saveTeamStore(data) {
  saveJsonSync(TEAM_FILE, 'data/team.json', data, 'team');
}

async function loadConfigList(supabase, rowId, getFallback) {
  const diskList = getFallback();
  if (supabase) {
    try {
      const { data } = await supabase.from('site_settings').select('announcement_text').eq('id', rowId).single();
      if (data && data.announcement_text) {
        const parsed = JSON.parse(data.announcement_text);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) { }
  }
  return diskList;
}

async function persistConfigList(supabase, rowId, tagName, saveFn, list) {
  saveFn(list);
  if (supabase) {
    try {
      await supabase.from('site_settings').upsert({
        id: rowId,
        agency_name: tagName,
        announcement_text: JSON.stringify(list)
      });
    } catch (e) { }
  }
}

function loadTeamList(supabase) {
  return loadConfigList(supabase, TEAM_ROW_ID, getTeamStore);
}

function persistTeamList(supabase, team) {
  return persistConfigList(supabase, TEAM_ROW_ID, '__TEAM_CONFIG__', saveTeamStore, team);
}

function loadBrandsList(supabase) {
  return loadConfigList(supabase, BRANDS_ROW_ID, getBrandsStore);
}

function persistBrandsList(supabase, brands) {
  return persistConfigList(supabase, BRANDS_ROW_ID, '__BRANDS_CONFIG__', saveBrandsStore, brands);
}

function getDiskSettingsStore() {
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      return JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
    }
  } catch (e) { }
  return null;
}

function saveDiskSettingsStore(data) {
  saveJsonSync(SETTINGS_FILE, 'data/settings.json', data, 'settings');
}

exports.handler = async (event) => {
  const corsHeaders = getCorsHeaders(event, 'GET, POST, PATCH, DELETE, OPTIONS');

  if (event.httpMethod === 'OPTIONS') {
    return handlePreflight(event, 'GET, POST, PATCH, DELETE, OPTIONS');
  }

  const supabase = getSupabaseClient();
  const query = event.queryStringParameters || {};
  const type = (query.type || 'services').toLowerCase();

  const servicesStore = getServicesStore();
  const blogStore = getBlogStore();
  const seoStore = getSeoStore();
  const settingsStore = getSettingsStore();

  try {
    // -------------------------------------------------------------
    // 1. GET: Fetch Services, Blogs, or SEO Pages
    // -------------------------------------------------------------
    if (event.httpMethod === 'GET') {
      if (type === 'services') {
        if (query.slug) {
          if (supabase) {
            const { data, error } = await supabase.from('services').select('*').eq('slug', query.slug).single();
            if (error) throw error;
            return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ item: data }) };
          }
          const item = servicesStore.find(s => s.slug === query.slug);
          return { statusCode: item ? 200 : 404, headers: corsHeaders, body: JSON.stringify({ item }) };
        }

        if (supabase) {
          const { data, error } = await supabase.from('services').select('*').order('created_at', { ascending: true });
          if (error) throw error;
          return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ items: data || [] }) };
        }
        return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ items: servicesStore }) };
      }

      if (type === 'blogs') {
        if (query.slug) {
          if (supabase) {
            const { data, error } = await supabase.from('blog_posts').select('*').eq('slug', query.slug).single();
            if (error) throw error;
            return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ item: data }) };
          }
          const item = blogStore.find(b => b.slug === query.slug);
          return { statusCode: item ? 200 : 404, headers: corsHeaders, body: JSON.stringify({ item }) };
        }

        if (supabase) {
          const { data, error } = await supabase.from('blog_posts').select('*').order('created_at', { ascending: false });
          if (error) throw error;
          return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ items: data || [] }) };
        }
        return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ items: blogStore }) };
      }

      if (type === 'seo') {
        if (query.route) {
          if (supabase) {
            const { data, error } = await supabase.from('seo_pages').select('*').eq('route', query.route).single();
            if (error) throw error;
            return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ item: data }) };
          }
          const item = seoStore.find(s => s.route === query.route);
          return { statusCode: item ? 200 : 404, headers: corsHeaders, body: JSON.stringify({ item }) };
        }

        if (supabase) {
          const { data, error } = await supabase.from('seo_pages').select('*').order('route', { ascending: true });
          if (error) throw error;
          return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ items: data || [] }) };
        }
        return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ items: seoStore }) };
      }

      if (type === 'settings') {
        const TRACKING_ID = '00000000-0000-0000-0000-000000000099';
        const diskSettings = getDiskSettingsStore() || settingsStore || {};
        let merged = { ...diskSettings };

        if (supabase) {
          try {
            const { data: mainData } = await supabase.from('site_settings').select('*').neq('id', TRACKING_ID).neq('id', TEAM_ROW_ID).neq('id', BRANDS_ROW_ID).limit(1).single();
            if (mainData) {
              const nonTrackingMain = { ...mainData };
              TRACKING_KEYS.forEach(k => delete nonTrackingMain[k]);
              Object.assign(merged, nonTrackingMain);
              merged = mergeTrackingFields(merged, mainData);
            }

            const { data: trackData } = await supabase.from('site_settings').select('*').eq('id', TRACKING_ID).single();
            if (trackData && trackData.announcement_text) {
              try {
                const parsedTrack = JSON.parse(trackData.announcement_text);
                merged = mergeTrackingFields(merged, parsedTrack, { allowExplicitClear: true });
              } catch (e) { }
            }
          } catch (e) { }
        }
        return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ item: merged }) };
      }

      if (type === 'team') {
        const team = await loadTeamList(supabase);
        return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ items: team }) };
      }

      if (type === 'brands') {
        const brands = await loadBrandsList(supabase);
        return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ items: brands }) };
      }

      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ error: 'Invalid content type requested.' })
      };
    }

    // -------------------------------------------------------------
    // Enforce Admin Studio Authentication for ALL Write Operations
    // -------------------------------------------------------------
    if (event.httpMethod === 'POST' || event.httpMethod === 'PATCH' || event.httpMethod === 'DELETE') {
      const auth = await verifyAdminRequest(event, supabase);
      if (!auth.authenticated) {
        return {
          statusCode: auth.statusCode || 401,
          headers: corsHeaders,
          body: JSON.stringify({ error: auth.error || 'Unauthorized. Please sign in to Vyaaptam Studio.' })
        };
      }
    }

    // -------------------------------------------------------------
    // 2. POST: Create New Service or Blog Post
    // -------------------------------------------------------------
    if (event.httpMethod === 'POST') {
      const data = JSON.parse(event.body || '{}');

      if (type === 'services') {
        const newService = {
          id: 'srv-' + Date.now(),
          slug: data.slug || data.title.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          title: data.title,
          category: data.category || 'Digital Marketing',
          tagline: data.tagline || '',
          price_from: data.price_from || 'Custom quote',
          description: data.description || '',
          meta_title: data.meta_title || `${data.title} | Vyaaptam`,
          meta_description: data.meta_description || data.tagline || '',
          is_active: data.is_active !== undefined ? data.is_active : true
        };

        if (supabase) {
          const { data: inserted, error } = await supabase.from('services').insert([newService]).select().single();
          if (error) throw error;
          return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ success: true, item: inserted }) };
        }

        servicesStore.push(newService);
        return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ success: true, item: newService }) };
      }

      if (type === 'blogs') {
        const newBlog = {
          id: 'blg-' + Date.now(),
          slug: data.slug || data.title.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          title: data.title,
          category: data.category || 'Marketing',
          author: data.author || 'Sanchit Khandelwal',
          published_date: data.published_date || new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
          read_time: data.read_time || '5 min read',
          excerpt: data.excerpt || '',
          content: data.content || '',
          meta_title: data.meta_title || `${data.title} | Vyaaptam`,
          meta_description: data.meta_description || data.excerpt || '',
          is_published: data.is_published !== undefined ? data.is_published : true
        };

        if (supabase) {
          const { data: inserted, error } = await supabase.from('blog_posts').insert([newBlog]).select().single();
          if (error) throw error;
          return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ success: true, item: inserted }) };
        }

        blogStore.unshift(newBlog);
        return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ success: true, item: newBlog }) };
      }

      if (type === 'team') {
        const team = await loadTeamList(supabase);
        const newMember = {
          id: 'team-' + Date.now(),
          name: data.name || 'Team Member',
          role: data.role || 'Growth Strategist',
          bio: data.bio || '',
          initials: data.initials || (data.name ? data.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase() : 'VM'),
          image: data.image || '',
          linkedin: data.linkedin || 'https://www.linkedin.com/company/vyaaptam/',
          is_founder: Boolean(data.is_founder)
        };
        team.push(newMember);
        await persistTeamList(supabase, team);
        return { statusCode: 201, headers: corsHeaders, body: JSON.stringify({ success: true, item: newMember }) };
      }

      if (type === 'brands') {
        const brands = await loadBrandsList(supabase);
        const newBrand = {
          id: 'brand-' + Date.now(),
          name: data.name || 'New Brand',
          category: data.category || 'Growth Client',
          url: data.url || '',
          color: data.color || 'brand',
          show_in_transformations: data.show_in_transformations !== false,
          filter_cat: data.filter_cat || 'web',
          badge_metric: data.badge_metric || data.category || 'Verified Growth',
          description: data.description || `Engineered custom growth architecture, digital positioning, and conversion infrastructure for ${data.name || 'this brand'}.`,
          metric1_value: data.metric1_value || 'Live',
          metric1_label: data.metric1_label || 'Production Project',
          metric2_value: data.metric2_value || '100%',
          metric2_label: data.metric2_label || 'Verified Delivery',
          cta_label: data.cta_label || 'Explore Work →',
          cta_url: data.cta_url || '/services'
        };
        brands.push(newBrand);
        await persistBrandsList(supabase, brands);
        return { statusCode: 201, headers: corsHeaders, body: JSON.stringify({ success: true, item: newBrand }) };
      }
    }

    // -------------------------------------------------------------
    // 3. PATCH: Update Service, Blog, or SEO Page Metadata
    // -------------------------------------------------------------
    if (event.httpMethod === 'PATCH') {
      const data = JSON.parse(event.body || '{}');

      if (type === 'services') {
        if (supabase) {
          const { data: updated, error } = await supabase.from('services').update(data).eq('id', data.id).select().single();
          if (error) throw error;
          return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ success: true, item: updated }) };
        }

        const idx = servicesStore.findIndex(s => s.id === data.id || s.slug === data.slug);
        if (idx !== -1) {
          servicesStore[idx] = { ...servicesStore[idx], ...data };
          return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ success: true, item: servicesStore[idx] }) };
        }
        return { statusCode: 404, headers: corsHeaders, body: JSON.stringify({ error: 'Service not found.' }) };
      }

      if (type === 'blogs') {
        if (supabase) {
          const { data: updated, error } = await supabase.from('blog_posts').update(data).eq('id', data.id).select().single();
          if (error) throw error;
          return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ success: true, item: updated }) };
        }

        const idx = blogStore.findIndex(b => b.id === data.id || b.slug === data.slug);
        if (idx !== -1) {
          blogStore[idx] = { ...blogStore[idx], ...data };
          return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ success: true, item: blogStore[idx] }) };
        }
        return { statusCode: 404, headers: corsHeaders, body: JSON.stringify({ error: 'Blog not found.' }) };
      }

      if (type === 'seo') {
        if (supabase) {
          const { data: updated, error } = await supabase.from('seo_pages').update(data).eq('route', data.route).select().single();
          if (error) throw error;
          return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ success: true, item: updated }) };
        }

        const idx = seoStore.findIndex(s => s.route === data.route);
        if (idx !== -1) {
          seoStore[idx] = { ...seoStore[idx], ...data };
          return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ success: true, item: seoStore[idx] }) };
        }
        return { statusCode: 404, headers: corsHeaders, body: JSON.stringify({ error: 'SEO page not found.' }) };
      }

      if (type === 'settings') {
        const TRACKING_ID = '00000000-0000-0000-0000-000000000099';
        const diskSettings = getDiskSettingsStore() || settingsStore || {};
        const hasTrackingUpdate = TRACKING_KEYS.some(k => Object.prototype.hasOwnProperty.call(data, k));
        const trackingPayload = hasTrackingUpdate ? {
          gtm_id: data.gtm_id !== undefined ? String(data.gtm_id || '').trim() : (diskSettings.gtm_id || ''),
          ga4_id: data.ga4_id !== undefined ? String(data.ga4_id || '').trim() : (diskSettings.ga4_id || ''),
          meta_pixel_id: data.meta_pixel_id !== undefined ? String(data.meta_pixel_id || '').trim() : (diskSettings.meta_pixel_id || ''),
          clarity_id: data.clarity_id !== undefined ? String(data.clarity_id || '').trim() : (diskSettings.clarity_id || ''),
          gsc_verification: data.gsc_verification !== undefined ? String(data.gsc_verification || '').trim() : (diskSettings.gsc_verification || ''),
          _explicit: true
        } : null;

        // Filter out non-column keys for the main site_settings table to prevent PGRST204 error
        const mainPayload = {
          agency_name: data.agency_name,
          phone: data.phone,
          email: data.email,
          whatsapp: data.whatsapp,
          office_hours: data.office_hours,
          primary_address: data.primary_address,
          social_facebook: data.social_facebook,
          social_instagram: data.social_instagram,
          social_linkedin: data.social_linkedin,
          announcement_text: data.announcement_text,
          announcement_active: data.announcement_active
        };
        // Remove undefined fields
        Object.keys(mainPayload).forEach(k => mainPayload[k] === undefined && delete mainPayload[k]);

        if (supabase) {
          if (Object.keys(mainPayload).length > 0) {
            try {
              await supabase.from('site_settings').update(mainPayload).neq('id', TRACKING_ID).neq('id', TEAM_ROW_ID).neq('id', BRANDS_ROW_ID);
            } catch (e) { }
          }

          if (trackingPayload) {
            try {
              await supabase.from('site_settings').upsert({
                id: TRACKING_ID,
                agency_name: '__TRACKING_CONFIG__',
                announcement_text: JSON.stringify(trackingPayload)
              });
            } catch (e) { }
          }
        }

        Object.assign(diskSettings, data);
        saveDiskSettingsStore(diskSettings);
        Object.assign(settingsStore, data);
        if (trackingPayload) {
          invalidateTrackingCache(trackingPayload);
        }

        const finalMerged = { ...diskSettings, ...mainPayload, ...(trackingPayload || {}) };
        return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ success: true, item: finalMerged }) };
      }

      if (type === 'team') {
        const team = await loadTeamList(supabase);
        const idx = team.findIndex(t => String(t.id) === String(data.id));
        if (idx !== -1) {
          team[idx] = { ...team[idx], ...data };
          await persistTeamList(supabase, team);
          return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ success: true, item: team[idx] }) };
        }
        return { statusCode: 404, headers: corsHeaders, body: JSON.stringify({ error: 'Team member not found.' }) };
      }

      if (type === 'brands') {
        const brands = await loadBrandsList(supabase);
        const idx = brands.findIndex(b => String(b.id) === String(data.id));
        if (idx !== -1) {
          brands[idx] = { ...brands[idx], ...data };
          await persistBrandsList(supabase, brands);
          return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ success: true, item: brands[idx] }) };
        }
        return { statusCode: 404, headers: corsHeaders, body: JSON.stringify({ error: 'Brand not found.' }) };
      }
    }

    // -------------------------------------------------------------
    // 4. DELETE: Remove Service, Blog, or Team
    // -------------------------------------------------------------
    if (event.httpMethod === 'DELETE') {
      const { id } = query;
      if (!id) {
        return { statusCode: 400, headers: corsHeaders, body: JSON.stringify({ error: 'Item ID is required.' }) };
      }

      if (type === 'brands') {
        const targetId = id || (event.body ? (typeof event.body === 'string' ? JSON.parse(event.body).id : event.body.id) : null);
        let brands = await loadBrandsList(supabase);
        brands = brands.filter(b => String(b.id) !== String(targetId));
        await persistBrandsList(supabase, brands);
        return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ success: true, message: 'Brand removed.' }) };
      }

      if (type === 'team') {
        const targetId = id || (event.body ? (typeof event.body === 'string' ? JSON.parse(event.body).id : event.body.id) : null);
        let team = await loadTeamList(supabase);
        team = team.filter(t => String(t.id) !== String(targetId));
        await persistTeamList(supabase, team);
        return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ success: true, message: 'Team member removed.' }) };
      }

      if (type === 'services') {
        if (supabase) {
          const { error } = await supabase.from('services').delete().eq('id', id);
          if (error) throw error;
          return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ success: true, message: 'Service removed.' }) };
        }
        const idx = servicesStore.findIndex(s => s.id === id);
        if (idx !== -1) servicesStore.splice(idx, 1);
        return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ success: true, message: 'Service removed.' }) };
      }

      if (type === 'blogs') {
        if (supabase) {
          const { error } = await supabase.from('blog_posts').delete().eq('id', id);
          if (error) throw error;
          return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ success: true, message: 'Blog post removed.' }) };
        }
        const idx = blogStore.findIndex(b => b.id === id);
        if (idx !== -1) blogStore.splice(idx, 1);
        return { statusCode: 200, headers: corsHeaders, body: JSON.stringify({ success: true, message: 'Blog post removed.' }) };
      }
    }

    return { statusCode: 405, headers: corsHeaders, body: JSON.stringify({ error: 'Method Not Allowed' }) };
  } catch (err) {
    console.error('Content API error:', err);
    return { statusCode: 500, headers: corsHeaders, body: JSON.stringify({ error: err.message }) };
  }
};
