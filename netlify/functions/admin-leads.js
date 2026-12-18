const { getSupabaseClient, getMockStore, isMockFallbackAllowed } = require('./_supabase');
const { verifyAdminRequest } = require('./_auth');
const { getCorsHeaders, handlePreflight } = require('./_cors');
const { safeJsonParse, sanitizePostgrestSearch } = require('./_sanitize');
const { dispatchCrmWebhook } = require('./_automation');

const ALLOWED_LEAD_STATUSES = new Set(['new', 'contacted', 'proposal_sent', 'won', 'lost']);

exports.handler = async (event) => {
  const corsHeaders = getCorsHeaders(event, 'GET, PATCH, DELETE, OPTIONS');

  if (event.httpMethod === 'OPTIONS') {
    return handlePreflight(event, 'GET, PATCH, DELETE, OPTIONS');
  }

  const supabase = getSupabaseClient();

  // Strictly verify signed Admin Studio token or authorized Supabase admin JWT
  const auth = await verifyAdminRequest(event, supabase);
  if (!auth.authenticated) {
    return {
      statusCode: auth.statusCode || 401,
      headers: corsHeaders,
      body: JSON.stringify({ error: auth.error || 'Unauthorized. Please sign in to Vyaaptam Studio.' })
    };
  }

  if (!supabase && !isMockFallbackAllowed()) {
    return {
      statusCode: 503,
      headers: corsHeaders,
      body: JSON.stringify({ error: 'Database connection is unavailable.' })
    };
  }

  try {
    const mockStore = getMockStore();

    // -------------------------------------------------------------
    // GET: Fetch Leads
    // -------------------------------------------------------------
    if (event.httpMethod === 'GET') {
      const { status, search } = event.queryStringParameters || {};

      if (supabase) {
        let query = supabase.from('leads').select('*').order('created_at', { ascending: false });

        if (status && status !== 'all' && ALLOWED_LEAD_STATUSES.has(status)) {
          query = query.eq('status', status);
        }

        const safeSearch = sanitizePostgrestSearch(search);
        if (safeSearch) {
          query = query.or(`name.ilike.%${safeSearch}%,company.ilike.%${safeSearch}%,email.ilike.%${safeSearch}%,phone.ilike.%${safeSearch}%,service.ilike.%${safeSearch}%`);
        }

        const { data: leads, error } = await query;
        if (error) throw error;

        return {
          statusCode: 200,
          headers: corsHeaders,
          body: JSON.stringify({ leads })
        };
      } else {
        // Local dev/test fallback store
        let results = [...mockStore];
        if (status && status !== 'all') {
          results = results.filter(l => l.status === status);
        }
        if (search) {
          const s = search.toLowerCase();
          results = results.filter(l =>
            (l.name && l.name.toLowerCase().includes(s)) ||
            (l.company && l.company.toLowerCase().includes(s)) ||
            (l.email && l.email.toLowerCase().includes(s)) ||
            (l.phone && l.phone.toLowerCase().includes(s)) ||
            (l.service && l.service.toLowerCase().includes(s))
          );
        }
        return {
          statusCode: 200,
          headers: corsHeaders,
          body: JSON.stringify({ leads: results })
        };
      }
    }

    // -------------------------------------------------------------
    // PATCH: Update Status / Notes
    // -------------------------------------------------------------
    if (event.httpMethod === 'PATCH') {
      const body = safeJsonParse(event.body || '{}');
      const { id, status, notes } = body;

      if (!id) {
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ error: 'Lead ID is required.' })
        };
      }

      const updates = {};
      if (status !== undefined) {
        if (!ALLOWED_LEAD_STATUSES.has(String(status))) {
          return {
            statusCode: 400,
            headers: corsHeaders,
            body: JSON.stringify({ error: 'Invalid lead status value.' })
          };
        }
        updates.status = String(status);
      }
      if (notes !== undefined) updates.notes = String(notes).slice(0, 5000);
      updates.updated_at = new Date().toISOString();

      if (supabase) {
        const { data: updated, error } = await supabase
          .from('leads')
          .update(updates)
          .eq('id', id)
          .select()
          .single();

        if (error) throw error;

        if (status) {
          const { error: logError } = await supabase.from('lead_activity_log').insert([{
            lead_id: id,
            action: 'STATUS_UPDATED',
            details: `Status changed to '${status}' by ${auth.user.email}`
          }]);
          if (logError) {
            console.error('[ADMIN-LEADS] Activity log insert error:', logError.code || '', logError.message || logError);
          }
          await dispatchCrmWebhook('lead.status_updated', {
            lead_id: id,
            status,
            updated_by: auth.user.email,
            lead: updated
          }).catch(() => {});
        }

        return {
          statusCode: 200,
          headers: corsHeaders,
          body: JSON.stringify({ success: true, lead: updated })
        };
      } else {
        const lead = mockStore.find(l => l.id === id);
        if (lead) {
          if (status !== undefined) lead.status = status;
          if (notes !== undefined) lead.notes = notes;
          lead.updated_at = updates.updated_at;
          return {
            statusCode: 200,
            headers: corsHeaders,
            body: JSON.stringify({ success: true, lead })
          };
        } else {
          return {
            statusCode: 404,
            headers: corsHeaders,
            body: JSON.stringify({ error: 'Lead not found.' })
          };
        }
      }
    }

    // -------------------------------------------------------------
    // DELETE: Delete / Archive Lead
    // -------------------------------------------------------------
    if (event.httpMethod === 'DELETE') {
      const { id } = event.queryStringParameters || {};
      if (!id) {
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ error: 'Lead ID is required.' })
        };
      }

      if (supabase) {
        const { error } = await supabase.from('leads').delete().eq('id', id);
        if (error) throw error;
        return {
          statusCode: 200,
          headers: corsHeaders,
          body: JSON.stringify({ success: true, message: 'Lead deleted.' })
        };
      } else {
        const index = mockStore.findIndex(l => l.id === id);
        if (index !== -1) {
          mockStore.splice(index, 1);
          return {
            statusCode: 200,
            headers: corsHeaders,
            body: JSON.stringify({ success: true, message: 'Lead deleted from local store.' })
          };
        } else {
          return {
            statusCode: 404,
            headers: corsHeaders,
            body: JSON.stringify({ error: 'Lead not found.' })
          };
        }
      }
    }

    return {
      statusCode: 405,
      headers: corsHeaders,
      body: JSON.stringify({ error: 'Method Not Allowed' })
    };
  } catch (err) {
    console.error('Admin leads API error:', err.message || err);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ error: 'Internal server error processing leads request.' })
    };
  }
};
