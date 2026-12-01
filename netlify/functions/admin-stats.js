const { getSupabaseClient, getKeyRoleType, getMockStore, isMockFallbackAllowed } = require('./_supabase');
const { verifyAdminRequest } = require('./_auth');
const { getCorsHeaders, handlePreflight } = require('./_cors');

exports.handler = async (event) => {
  const corsHeaders = getCorsHeaders(event, 'GET, OPTIONS');

  if (event.httpMethod === 'OPTIONS') {
    return handlePreflight(event, 'GET, OPTIONS');
  }

  if (event.httpMethod !== 'GET') {
    return { statusCode: 405, headers: corsHeaders, body: JSON.stringify({ error: 'Method Not Allowed' }) };
  }

  const supabase = getSupabaseClient();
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
    let leads = [];

    if (supabase) {
      const { data, error } = await supabase
        .from('leads')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      leads = data || [];
    } else {
      leads = getMockStore();
    }

    // Compute metrics
    const totalLeads = leads.length;
    const counts = {
      new: 0,
      contacted: 0,
      proposal_sent: 0,
      won: 0,
      lost: 0
    };

    const serviceCounts = {};

    leads.forEach(l => {
      const st = l.status || 'new';
      if (counts[st] !== undefined) counts[st]++;
      else counts.new++;

      const srv = l.service || 'General Enquiry';
      serviceCounts[srv] = (serviceCounts[srv] || 0) + 1;
    });

    const awaitingReply = counts.new;
    const wonDeals = counts.won;
    const activePipeline = counts.new + counts.contacted + counts.proposal_sent;
    const winRate = totalLeads > 0 ? Math.round((wonDeals / totalLeads) * 100) : 0;

    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        totalLeads,
        awaitingReply,
        activePipeline,
        wonDeals,
        winRate,
        counts,
        serviceCounts,
        recentLeads: leads.slice(0, 5),
        isLiveDb: !!supabase,
        keyPrivilege: getKeyRoleType()
      })
    };
  } catch (err) {
    console.error('Admin stats error:', err.message || err);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ error: err.message || 'Failed to aggregate statistics.' })
    };
  }
};
