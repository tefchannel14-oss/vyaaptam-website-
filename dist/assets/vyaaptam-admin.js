/**
 * Vyaaptam Admin Studio Controller
 * Handles Supabase Auth, real-time KPI updates, CRM pipeline status changes,
 * lead filtering, internal notes, and CSV export.
 */

// State
let currentTab = 'overview';
let leadsList = [];
let statsData = null;
let currentFilter = 'all';
let searchQuery = '';
let authToken = '';
let currentUser = null;

// Purge any legacy client-side tokens so credentials are never left in localStorage
try {
  localStorage.removeItem('vyaaptam_admin_token');
  localStorage.removeItem('vyaaptam_admin_passcode');
} catch (e) {}

function sanitizeAdminUrl(raw, fallback = '#') {
  const val = String(raw || '').trim();
  if (!val) return fallback;
  if (val.startsWith('/') && !val.startsWith('//')) return val;
  if (val.startsWith('#')) return val;
  try {
    const parsed = new URL(val, window.location.origin);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'mailto:' || parsed.protocol === 'tel:') {
      return val;
    }
  } catch (e) {}
  return fallback;
}

function safeJsIdArg(id) {
  return String(id || '').replace(/[^a-zA-Z0-9._:/-]/g, '');
}

function adminFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  if (authToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  return fetch(url, {
    ...options,
    headers,
    credentials: 'same-origin'
  });
}

document.addEventListener('DOMContentLoaded', () => {
  initAuth();
  initNavigation();
  initCmsForms();
});

/* ==========================================================================
   1. AUTHENTICATION & SESSION MANAGEMENT
   ========================================================================== */
async function initAuth() {
  const loginModal = document.getElementById('login-modal');
  const adminMain = document.getElementById('admin-content');
  const loginForm = document.getElementById('admin-login-form');
  const demoLoginBtn = document.getElementById('demo-login-btn');
  const logoutBtn = document.getElementById('logout-btn');

  // Deny by default until server verifies the HttpOnly session cookie
  if (loginModal) loginModal.style.display = 'flex';
  if (adminMain) adminMain.style.display = 'none';

  try {
    const sessionRes = await adminFetch('/api/auth-otp', { method: 'GET' });
    if (sessionRes.ok) {
      const sessionData = await sessionRes.json();
      if (sessionData.authenticated && sessionData.user) {
        currentUser = sessionData.user;
        localStorage.setItem('vyaaptam_admin_user', JSON.stringify(currentUser));
        if (loginModal) loginModal.style.display = 'none';
        if (adminMain) adminMain.style.display = 'flex';
        refreshDashboard();
      }
    } else {
      localStorage.removeItem('vyaaptam_admin_user');
    }
  } catch (e) {}

  // Handle Step 1: Credentials Submission & Trigger 2FA OTP
  const otpForm = document.getElementById('admin-otp-form');
  const otpDestinationText = document.getElementById('otp-destination-text');
  const resendOtpBtn = document.getElementById('resend-otp-btn');
  const backBtn = document.getElementById('back-to-credentials-btn');
  const otpInput = document.getElementById('login-otp');
  let currentAuthEmail = '';
  let currentAuthPassword = '';
  let resendTimer = null;

  function startResendCooldown(seconds = 45) {
    if (!resendOtpBtn) return;
    if (resendTimer) clearInterval(resendTimer);
    let left = seconds;
    resendOtpBtn.disabled = true;
    resendOtpBtn.classList.add('opacity-50', 'cursor-not-allowed');
    resendOtpBtn.textContent = `Resend Code (${left}s)`;

    resendTimer = setInterval(() => {
      left--;
      if (left <= 0) {
        clearInterval(resendTimer);
        resendOtpBtn.disabled = false;
        resendOtpBtn.classList.remove('opacity-50', 'cursor-not-allowed');
        resendOtpBtn.textContent = 'Resend Code';
      } else {
        resendOtpBtn.textContent = `Resend Code (${left}s)`;
      }
    }, 1000);
  }

  // Toggle password visibility (Eye Icon)
  const togglePassBtn = document.getElementById('toggle-password-visibility');
  const passInput = document.getElementById('login-password');
  const eyeOpen = document.getElementById('eye-icon-open');
  const eyeClosed = document.getElementById('eye-icon-closed');

  if (togglePassBtn && passInput) {
    togglePassBtn.addEventListener('click', () => {
      const isPass = passInput.getAttribute('type') === 'password';
      passInput.setAttribute('type', isPass ? 'text' : 'password');
      if (eyeOpen) eyeOpen.classList.toggle('hidden', isPass);
      if (eyeClosed) eyeClosed.classList.toggle('hidden', !isPass);
    });
  }

  // Forgot Password handler
  const forgotPassLink = document.getElementById('forgot-password-link');
  if (forgotPassLink) {
    forgotPassLink.addEventListener('click', async () => {
      const emailInput = document.getElementById('login-email');
      const email = emailInput ? emailInput.value.trim().toLowerCase() : 'hello@vyaaptam.com';
      const errorMsg = document.getElementById('login-error');
      if (errorMsg) errorMsg.classList.add('hidden');

      forgotPassLink.textContent = 'Sending code...';
      try {
        const res = await adminFetch('/api/auth-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'forgot_password',
            email: email
          })
        });
        const data = await res.json();
        if (res.ok && data.success) {
          currentAuthEmail = email;
          loginForm.classList.add('hidden');
          if (otpForm) otpForm.classList.remove('hidden');
          if (otpDestinationText) {
            otpDestinationText.innerHTML = `Password recovery code sent to <strong class="text-brand">${escapeHTML(data.maskedEmail || email)}</strong> from <strong class="text-ink">hello@vyaaptam.com</strong>. Check your inbox.`;
          }
          if (otpInput) {
            otpInput.value = '';
            otpInput.focus();
          }
          startResendCooldown(45);
        } else {
          throw new Error(data.error || 'Failed to send recovery code.');
        }
      } catch (err) {
        if (errorMsg) {
          errorMsg.textContent = err.message;
          errorMsg.classList.remove('hidden');
        }
      } finally {
        forgotPassLink.textContent = 'Forgot Password?';
      }
    });
  }

  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('login-email').value.trim();
      const password = document.getElementById('login-password').value;
      const errorMsg = document.getElementById('login-error');
      const submitBtn = loginForm.querySelector('button[type="submit"]');

      if (errorMsg) errorMsg.classList.add('hidden');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Verifying credentials…';
      }

      currentAuthEmail = email;
      currentAuthPassword = password;

      try {
        const res = await adminFetch('/api/auth-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'send_otp',
            email: email,
            password: password
          })
        });

        const data = await res.json();

        if (res.ok && data.success) {
          // Transition to 2FA Step
          loginForm.classList.add('hidden');
          if (otpForm) otpForm.classList.remove('hidden');
          if (otpDestinationText) {
            otpDestinationText.innerHTML = `A 6-digit verification code has been sent to <strong class="text-brand">${escapeHTML(data.maskedEmail || email)}</strong> from <strong class="text-ink">hello@vyaaptam.com</strong>. Please check your email inbox.`;
          }
          if (otpInput) {
            otpInput.value = '';
            otpInput.focus();
          }
          startResendCooldown(45);
        } else {
          throw new Error(data.error || 'Authentication failed. Please verify credentials.');
        }
      } catch (err) {
        console.error('Login error:', err);
        if (errorMsg) {
          errorMsg.textContent = err.message || 'Login failed. Please verify credentials.';
          errorMsg.classList.remove('hidden');
        }
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Continue with 2FA →';
        }
      }
    });
  }

  // Handle Step 2: 2FA OTP Verification
  if (otpForm) {
    otpForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const otp = otpInput ? otpInput.value.trim() : '';
      const errorMsg = document.getElementById('login-error');
      const submitBtn = otpForm.querySelector('button[type="submit"]');

      if (errorMsg) errorMsg.classList.add('hidden');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Verifying OTP…';
      }

      try {
        const res = await adminFetch('/api/auth-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'verify_otp',
            email: currentAuthEmail,
            otp: otp
          })
        });

        const data = await res.json();

        if (res.ok && data.success) {
          authToken = '';
          currentUser = data.user;
          localStorage.removeItem('vyaaptam_admin_token');
          localStorage.setItem('vyaaptam_admin_user', JSON.stringify(currentUser));

          if (loginModal) loginModal.style.display = 'none';
          if (adminMain) adminMain.style.display = 'flex';
          refreshDashboard();
          showToast(`Welcome back, ${currentUser.name || 'Admin'}! 2FA Verified.`);
        } else {
          throw new Error(data.error || 'Invalid verification code. Please try again.');
        }
      } catch (err) {
        console.error('OTP error:', err);
        if (errorMsg) {
          errorMsg.textContent = err.message || 'Verification failed. Please try again.';
          errorMsg.classList.remove('hidden');
        }
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Verify & Access Studio 🔓';
        }
      }
    });
  }

  // Back to Step 1 Button
  if (backBtn) {
    backBtn.addEventListener('click', () => {
      const errorMsg = document.getElementById('login-error');
      if (errorMsg) errorMsg.classList.add('hidden');
      if (otpForm) otpForm.classList.add('hidden');
      if (loginForm) loginForm.classList.remove('hidden');
    });
  }

  // Resend OTP Button
  if (resendOtpBtn) {
    resendOtpBtn.addEventListener('click', async () => {
      if (resendOtpBtn.disabled) return;
      const errorMsg = document.getElementById('login-error');
      if (errorMsg) errorMsg.classList.add('hidden');
      resendOtpBtn.disabled = true;
      resendOtpBtn.textContent = 'Sending…';

      try {
        const res = await adminFetch('/api/auth-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'send_otp',
            email: currentAuthEmail,
            password: currentAuthPassword
          })
        });
        const data = await res.json();
        if (res.ok && data.success) {
          showToast('New 6-digit code sent from hello@vyaaptam.com');
          startResendCooldown(45);
        } else {
          throw new Error(data.error || 'Failed to resend code');
        }
      } catch (err) {
        if (errorMsg) {
          errorMsg.textContent = err.message;
          errorMsg.classList.remove('hidden');
        }
        resendOtpBtn.disabled = false;
        resendOtpBtn.textContent = 'Resend Code';
      }
    });
  }


  // Logout (server-side revocation + clear HttpOnly cookie)
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      try {
        await adminFetch('/api/auth-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'logout' })
        });
      } catch (e) {}
      localStorage.removeItem('vyaaptam_admin_token');
      localStorage.removeItem('vyaaptam_admin_user');
      authToken = '';
      currentUser = null;
      if (loginModal) loginModal.style.display = 'flex';
      if (adminMain) adminMain.style.display = 'none';
    });
  }
}

/* ==========================================================================
   2. NAVIGATION & TAB SWITCHING
   ========================================================================== */
function initNavigation() {
  const navButtons = document.querySelectorAll('nav[aria-label="Admin"] button');

  navButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      navButtons.forEach(b => {
        b.removeAttribute('aria-current');
        b.className = 'flex shrink-0 items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-semibold transition text-ink/70 hover:bg-sand';
      });

      btn.setAttribute('aria-current', 'page');
      btn.className = 'flex shrink-0 items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-semibold transition bg-ink text-paper';

      const label = btn.textContent.toLowerCase();
      if (label.includes('overview')) switchTab('overview');
      else if (label.includes('leads')) switchTab('leads');
      else if (label.includes('services')) switchTab('services');
      else if (label.includes('blog')) switchTab('blog');
      else if (label.includes('seo')) switchTab('seo');
      else if (label.includes('team') || label.includes('about')) switchTab('team');
      else if (label.includes('brand') || label.includes('portfolio')) switchTab('brands');
      else if (label.includes('settings')) switchTab('settings');
    });
  });
}

function switchTab(tab) {
  currentTab = tab;
  const sections = ['tab-overview', 'tab-leads', 'tab-services', 'tab-blog', 'tab-seo', 'tab-team', 'tab-brands', 'tab-settings'];
  sections.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = (id === `tab-${tab}`) ? 'block' : 'none';
  });

  // Sync sidebar button active state
  const navButtons = document.querySelectorAll('nav[aria-label="Admin"] button');
  navButtons.forEach(btn => {
    const label = btn.textContent.toLowerCase();
    const isMatch = (tab === 'overview' && label.includes('overview')) ||
                    (tab === 'leads' && label.includes('leads')) ||
                    (tab === 'services' && label.includes('services')) ||
                    (tab === 'blog' && label.includes('blog')) ||
                    (tab === 'seo' && label.includes('seo')) ||
                    (tab === 'team' && (label.includes('team') || label.includes('about'))) ||
                    (tab === 'brands' && (label.includes('brand') || label.includes('portfolio'))) ||
                    (tab === 'settings' && label.includes('settings'));
    if (isMatch) {
      btn.setAttribute('aria-current', 'page');
      btn.className = 'flex shrink-0 items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-semibold transition bg-ink text-paper';
    } else {
      btn.removeAttribute('aria-current');
      btn.className = 'flex shrink-0 items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-semibold transition text-ink/70 hover:bg-sand';
    }
  });

  if (tab === 'leads') {
    renderLeadsView();
  } else if (tab === 'services') {
    loadAdminServices();
  } else if (tab === 'blog') {
    loadAdminBlogs();
  } else if (tab === 'seo') {
    loadAdminSEO();
  } else if (tab === 'team') {
    loadAdminTeam();
  } else if (tab === 'brands') {
    loadAdminBrands();
  } else if (tab === 'settings') {
    loadAdminSettings();
  }
}

/* ==========================================================================
   3. DATA FETCHING & DASHBOARD REFRESH
   ========================================================================== */
function handleUnauthorizedSession(message = 'Session expired. Please sign in to Vyaaptam Studio again.') {
  localStorage.removeItem('vyaaptam_admin_token');
  localStorage.removeItem('vyaaptam_admin_user');
  authToken = '';
  currentUser = null;
  const loginModal = document.getElementById('login-modal');
  const adminMain = document.getElementById('admin-content');
  const loginForm = document.getElementById('admin-login-form');
  const otpForm = document.getElementById('admin-otp-form');
  const errorMsg = document.getElementById('login-error');
  if (otpForm) otpForm.classList.add('hidden');
  if (loginForm) loginForm.classList.remove('hidden');
  if (errorMsg) {
    errorMsg.textContent = message;
    errorMsg.classList.remove('hidden');
  }
  if (loginModal) loginModal.style.display = 'flex';
  if (adminMain) adminMain.style.display = 'none';
}

async function refreshDashboard() {
  try {
    // 1. Fetch Stats
    const statsRes = await adminFetch('/api/admin-stats');
    if (statsRes.status === 401) {
      handleUnauthorizedSession();
      return;
    }
    if (statsRes.ok) {
      statsData = await statsRes.json();
      renderKPIs(statsData);
      renderPipeline(statsData.counts, statsData.totalLeads);
    }

    // 2. Fetch All Leads
    const leadsRes = await adminFetch('/api/admin-leads');
    if (leadsRes.status === 401) {
      handleUnauthorizedSession();
      return;
    }
    if (leadsRes.ok) {
      const data = await leadsRes.json();
      leadsList = data.leads || [];
      renderRecentEnquiries(leadsList.slice(0, 5));
      updateLeadsBadge(leadsList.filter(l => l.status === 'new').length);
      if (currentTab === 'leads') renderLeadsView();
    }
  } catch (err) {
    console.error('Failed to refresh dashboard:', err);
  }
}

function updateLeadsBadge(count) {
  const badge = document.querySelector('nav[aria-label="Admin"] span.bg-magenta');
  if (badge) {
    badge.textContent = count;
    badge.style.display = count > 0 ? 'inline-block' : 'none';
  }
}

/* ==========================================================================
   4. RENDER OVERVIEW TAB
   ========================================================================== */
function renderKPIs(stats) {
  const kpiTotal = document.getElementById('kpi-total-leads');
  const kpiAwaiting = document.getElementById('kpi-awaiting-reply');
  const kpiPipeline = document.getElementById('kpi-pipeline-value');
  const kpiWinRate = document.getElementById('kpi-win-rate');
  const kpiServices = document.getElementById('kpi-live-services');
  const kpiArticles = document.getElementById('kpi-published-articles');
  const dbStatusIndicator = document.getElementById('db-status-badge');

  if (kpiTotal) kpiTotal.textContent = stats.totalLeads ?? (leadsList.length || 0);
  if (kpiAwaiting) kpiAwaiting.textContent = stats.awaitingReply ?? (leadsList.filter(l => l.status === 'new').length || 0);

  // Calculate Pipeline Value & Win Rate dynamically from leads
  let pipelineVal = 0;
  let wonCount = 0;
  let closedCount = 0;

  leadsList.forEach(lead => {
    if (lead.status === 'won') {
      wonCount++;
      closedCount++;
    } else if (lead.status === 'lost') {
      closedCount++;
    }

    if (lead.status !== 'lost') {
      const b = (lead.budget || '').toLowerCase();
      if (b.includes('50k+') || b.includes('50k') || b.includes('₹50k+')) pipelineVal += 75000;
      else if (b.includes('25k') || b.includes('50k')) pipelineVal += 37500;
      else if (b.includes('10k') || b.includes('25k')) pipelineVal += 17500;
      else pipelineVal += 25000;
    }
  });

  if (kpiPipeline) {
    if (pipelineVal >= 100000) {
      kpiPipeline.textContent = `₹${(pipelineVal / 100000).toFixed(1)}L`;
    } else {
      kpiPipeline.textContent = `₹${pipelineVal.toLocaleString('en-IN')}`;
    }
  }

  if (kpiWinRate) {
    const rate = leadsList.length > 0 ? Math.round((wonCount / leadsList.length) * 100) : 0;
    kpiWinRate.textContent = `${rate}%`;
  }

  if (kpiServices) kpiServices.textContent = adminServicesList.length ? String(adminServicesList.length) : '15';
  if (kpiArticles) kpiArticles.textContent = adminBlogsList.length ? String(adminBlogsList.length) : '5';

  if (dbStatusIndicator) {
    if (stats.isLiveDb) {
      dbStatusIndicator.className = 'rounded-full px-3 py-1 text-xs font-semibold bg-emerald-100 text-emerald-800 border border-emerald-300';
      dbStatusIndicator.textContent = '● Supabase PostgreSQL Live';
    } else {
      dbStatusIndicator.className = 'rounded-full px-3 py-1 text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-300';
      dbStatusIndicator.textContent = '● Local Dev Mode (Ready for Supabase Keys)';
    }
  }
}

function renderPipeline(counts = {}, total = 1) {
  const stages = [
    { key: 'new', label: 'New', color: 'bg-magenta' },
    { key: 'contacted', label: 'Contacted', color: 'bg-violet' },
    { key: 'proposal_sent', label: 'Proposal sent', color: 'bg-orange' },
    { key: 'won', label: 'Won', color: 'bg-emerald-600' },
    { key: 'lost', label: 'Lost', color: 'bg-muted' }
  ];

  const pipelineUl = document.getElementById('pipeline-list');
  if (!pipelineUl) return;

  pipelineUl.innerHTML = stages.map(s => {
    const count = counts[s.key] || 0;
    const pct = total > 0 ? Math.round((count / total) * 100) : 0;
    return `
      <li class="grid grid-cols-[120px_1fr_36px] items-center gap-3 text-sm cursor-pointer hover:bg-sand/30 p-1.5 rounded-lg transition" onclick="filterByStage('${s.key}')">
        <span class="font-medium text-ink/80">${s.label}</span>
        <div class="h-2.5 overflow-hidden rounded-full bg-sand">
          <div class="h-full rounded-full ${s.color} transition-all duration-500" style="width: ${Math.max(pct, count > 0 ? 8 : 0)}%"></div>
        </div>
        <span class="text-right font-semibold tabular-nums">${count}</span>
      </li>
    `;
  }).join('');
}

function renderRecentEnquiries(leads) {
  const listEl = document.getElementById('recent-enquiries-list');
  if (!listEl) return;

  if (!leads.length) {
    listEl.innerHTML = `<li class="py-6 text-center text-sm text-muted">No enquiries recorded yet.</li>`;
    return;
  }

  listEl.innerHTML = leads.map(l => {
    const badge = getStatusBadge(l.status);
    return `
      <li class="flex items-center justify-between gap-4 py-3 cursor-pointer hover:bg-sand/30 px-2 rounded-xl transition" onclick="openLeadModal('${safeJsIdArg(l.id)}')">
        <div class="min-w-0">
          <p class="truncate font-semibold text-ink">${escapeHTML(l.name)} <span class="font-normal text-muted">· ${escapeHTML(l.company || 'Individual')}</span></p>
          <p class="truncate text-sm text-muted">${escapeHTML(l.service || 'General Enquiry')}</p>
        </div>
        <div class="flex items-center gap-3 shrink-0">
          <span class="rounded-full px-2.5 py-1 text-xs font-semibold ${badge.classes}">${badge.label}</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 18 6-6-6-6"></path></svg>
        </div>
      </li>
    `;
  }).join('');
}

/* ==========================================================================
   5. FULL CRM LEADS TAB
   ========================================================================== */
function filterByStage(stage) {
  currentFilter = stage;
  const navBtn = Array.from(document.querySelectorAll('nav[aria-label="Admin"] button')).find(b => b.textContent.includes('Leads'));
  if (navBtn) navBtn.click();
}

function renderLeadsView() {
  const container = document.getElementById('all-leads-container');
  if (!container) return;

  let filtered = [...leadsList];

  // Apply status filter
  if (currentFilter !== 'all') {
    filtered = filtered.filter(l => l.status === currentFilter);
  }

  // Apply search query
  if (searchQuery) {
    const q = searchQuery.toLowerCase();
    filtered = filtered.filter(l =>
      (l.name && l.name.toLowerCase().includes(q)) ||
      (l.company && l.company.toLowerCase().includes(q)) ||
      (l.email && l.email.toLowerCase().includes(q)) ||
      (l.phone && l.phone.toLowerCase().includes(q)) ||
      (l.service && l.service.toLowerCase().includes(q)) ||
      (l.message && l.message.toLowerCase().includes(q))
    );
  }

  // Render header controls + cards table
  container.innerHTML = `
    <div class="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <!-- Status Pills -->
      <div class="flex flex-wrap gap-1.5" role="tablist">
        ${renderFilterPill('all', 'All Leads', leadsList.length)}
        ${renderFilterPill('new', 'New', leadsList.filter(l => l.status === 'new').length)}
        ${renderFilterPill('contacted', 'Contacted', leadsList.filter(l => l.status === 'contacted').length)}
        ${renderFilterPill('proposal_sent', 'Proposal sent', leadsList.filter(l => l.status === 'proposal_sent').length)}
        ${renderFilterPill('won', 'Won', leadsList.filter(l => l.status === 'won').length)}
        ${renderFilterPill('lost', 'Lost', leadsList.filter(l => l.status === 'lost').length)}
      </div>

      <!-- Search & Export -->
      <div class="flex items-center gap-3">
        <label class="relative block">
          <input type="search" id="leads-search-input" value="${escapeHTML(searchQuery)}" placeholder="Search leads…" 
            class="form-input rounded-full py-1.5 pl-9 text-sm w-48 sm:w-64" />
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="absolute top-1/2 left-3 -translate-y-1/2 text-muted">
            <circle cx="11" cy="11" r="7"></circle><path d="m20 20-3.5-3.5"></path>
          </svg>
        </label>
        <button type="button" id="export-csv-btn" class="btn-ghost py-2 px-4 text-xs shrink-0 flex items-center gap-1.5">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>
          Export CSV
        </button>
      </div>
    </div>

    <!-- Leads List Table -->
    ${filtered.length === 0 ? `
      <div class="card p-12 text-center">
        <p class="text-lg font-semibold text-ink">No matching enquiries found.</p>
        <p class="text-sm text-muted mt-1">Try clearing your search or status filter.</p>
      </div>
    ` : `
      <div class="space-y-3">
        ${filtered.map(l => renderLeadCard(l)).join('')}
      </div>
    `}
  `;

  // Attach search listener
  const searchInput = document.getElementById('leads-search-input');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      searchQuery = e.target.value;
      renderLeadsView();
    });
  }

  // Attach CSV export
  const exportBtn = document.getElementById('export-csv-btn');
  if (exportBtn) {
    exportBtn.addEventListener('click', exportLeadsCSV);
  }
}

function renderFilterPill(key, label, count) {
  const active = currentFilter === key;
  return `
    <button type="button" onclick="setFilter('${key}')" 
      class="rounded-full px-3 py-1.5 text-xs font-semibold transition flex items-center gap-1.5 ${active ? 'bg-ink text-paper' : 'bg-white border border-line text-ink/70 hover:border-ink/30'}">
      ${label} <span class="rounded-full px-1.5 py-0.2 text-[10px] ${active ? 'bg-white/20' : 'bg-sand text-muted'}">${count}</span>
    </button>
  `;
}

function setFilter(key) {
  currentFilter = key;
  renderLeadsView();
}

function renderLeadCard(lead) {
  const badge = getStatusBadge(lead.status);
  const timeFormatted = new Date(lead.created_at).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  });

  return `
    <div class="card p-5 hover:border-ink/30 transition group cursor-pointer" onclick="openLeadModal('${lead.id}')">
      <div class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div class="min-w-0 flex-1">
          <div class="flex flex-wrap items-center gap-2">
            <h3 class="text-base font-semibold text-ink">${escapeHTML(lead.name)}</h3>
            ${lead.company ? `<span class="text-sm text-muted">(${escapeHTML(lead.company)})</span>` : ''}
            <span class="rounded-full px-2.5 py-0.5 text-xs font-semibold ${badge.classes}">${badge.label}</span>
          </div>

          <p class="mt-1 text-sm font-medium text-brand">${escapeHTML(lead.service || 'Service Consultation')} ${lead.budget ? `<span class="text-muted font-normal">· Budget: ${escapeHTML(lead.budget)}</span>` : ''}</p>
          
          <p class="mt-2 text-sm text-ink/80 line-clamp-2 bg-sand/30 p-2.5 rounded-lg border border-line/60">
            "${escapeHTML(lead.message)}"
          </p>

          <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
            <span class="flex items-center gap-1">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>
              ${escapeHTML(lead.phone)}
            </span>
            <span class="flex items-center gap-1">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"></rect><path d="m3 7 9 6 9-6"></path></svg>
              ${escapeHTML(lead.email)}
            </span>
            <span>Received: ${timeFormatted}</span>
            ${lead.source_page ? `<span>Via: ${escapeHTML(lead.source_page)}</span>` : ''}
          </div>
        </div>

        <!-- Quick Actions -->
        <div class="flex items-center gap-2 shrink-0 pt-1" onclick="event.stopPropagation()">
          <a href="tel:${encodeURIComponent(lead.phone)}" title="Call client" class="grid size-8 place-items-center rounded-lg border border-line bg-white hover:bg-sand text-ink transition">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>
          </a>
          <a href="https://wa.me/${cleanPhoneForWhatsApp(lead.phone)}?text=Hello%20${encodeURIComponent(lead.name)},%20thank%20you%20for%20contacting%20Vyaaptam." target="_blank" rel="noreferrer" title="Chat on WhatsApp" class="grid size-8 place-items-center rounded-lg bg-[#25d366]/15 hover:bg-[#25d366] text-[#25d366] hover:text-white transition">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 20l1.3-3.9A8 8 0 1 1 8 19l-4 1Z"></path><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8a4 4 0 0 1-1.8-1.8l.8-1-1-2L9 9.5Z"></path></svg>
          </a>
          <select onchange="updateLeadStatus('${lead.id}', this.value)" class="form-input text-xs py-1 px-2.5 rounded-lg border-line bg-white font-semibold">
            <option value="new" ${lead.status === 'new' ? 'selected' : ''}>New</option>
            <option value="contacted" ${lead.status === 'contacted' ? 'selected' : ''}>Contacted</option>
            <option value="proposal_sent" ${lead.status === 'proposal_sent' ? 'selected' : ''}>Proposal sent</option>
            <option value="won" ${lead.status === 'won' ? 'selected' : ''}>Won</option>
            <option value="lost" ${lead.status === 'lost' ? 'selected' : ''}>Lost</option>
          </select>
        </div>
      </div>
    </div>
  `;
}

/* ==========================================================================
   6. LEAD DETAILS MODAL & STATUS UPDATE
   ========================================================================== */
function openLeadModal(leadId) {
  const lead = leadsList.find(l => l.id === leadId);
  if (!lead) return;

  const modal = document.getElementById('lead-detail-modal');
  const body = document.getElementById('lead-detail-content');
  if (!modal || !body) return;

  const badge = getStatusBadge(lead.status);

  body.innerHTML = `
    <div class="space-y-6">
      <!-- Header -->
      <div class="flex items-start justify-between border-b border-line pb-4">
        <div>
          <h2 class="text-2xl font-semibold text-ink">${escapeHTML(lead.name)}</h2>
          <p class="text-sm text-muted mt-0.5">${escapeHTML(lead.company || 'Individual Client')} · Enquiry ID: <span class="font-mono text-xs">${lead.id.slice(0, 8)}</span></p>
        </div>
        <span class="rounded-full px-3 py-1 text-xs font-semibold ${badge.classes}">${badge.label}</span>
      </div>

      <!-- Quick Contact Pills -->
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <a href="tel:${encodeURIComponent(lead.phone)}" class="card p-3 flex items-center gap-3 hover:border-ink/40 transition">
          <span class="grid size-9 place-items-center rounded-lg bg-violet-soft text-violet">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>
          </span>
          <div class="min-w-0">
            <span class="block text-xs text-muted">Phone Number</span>
            <span class="block font-semibold text-sm truncate">${escapeHTML(lead.phone)}</span>
          </div>
        </a>

        <a href="https://wa.me/${cleanPhoneForWhatsApp(lead.phone)}?text=Hello%20${encodeURIComponent(lead.name)},%20I%20am%20calling%20from%20Vyaaptam%20regarding%20your%20enquiry." target="_blank" rel="noreferrer" class="card p-3 flex items-center gap-3 hover:border-ink/40 transition">
          <span class="grid size-9 place-items-center rounded-lg bg-[#25d366]/20 text-[#25d366]">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 20l1.3-3.9A8 8 0 1 1 8 19l-4 1Z"></path><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8a4 4 0 0 1-1.8-1.8l.8-1-1-2L9 9.5Z"></path></svg>
          </span>
          <div class="min-w-0">
            <span class="block text-xs text-muted">WhatsApp</span>
            <span class="block font-semibold text-sm truncate">Start WhatsApp Chat</span>
          </div>
        </a>
      </div>

      <!-- Scope & Budget -->
      <div class="grid grid-cols-2 gap-4 border-y border-line py-4">
        <div>
          <span class="text-xs uppercase tracking-wider text-muted font-semibold">Requested Service</span>
          <p class="font-semibold text-ink mt-1">${escapeHTML(lead.service || 'Not specified')}</p>
        </div>
        <div>
          <span class="text-xs uppercase tracking-wider text-muted font-semibold">Budget Range</span>
          <p class="font-semibold text-ink mt-1">${escapeHTML(lead.budget || 'Not specified')}</p>
        </div>
      </div>

      <!-- Client Goals / Message -->
      <div>
        <span class="text-xs uppercase tracking-wider text-muted font-semibold">Client's Message</span>
        <div class="mt-2 p-4 rounded-2xl bg-sand/40 border border-line text-sm leading-relaxed text-ink/90 whitespace-pre-wrap">
          ${escapeHTML(lead.message)}
        </div>
      </div>

      <!-- Pipeline Status Modifier -->
      <div class="grid gap-2">
        <label for="modal-status-select" class="text-xs uppercase tracking-wider text-muted font-semibold">Update Pipeline Stage</label>
        <select id="modal-status-select" class="form-input text-sm">
          <option value="new" ${lead.status === 'new' ? 'selected' : ''}>New — Awaiting first contact</option>
          <option value="contacted" ${lead.status === 'contacted' ? 'selected' : ''}>Contacted — Initial call booked</option>
          <option value="proposal_sent" ${lead.status === 'proposal_sent' ? 'selected' : ''}>Proposal sent — Quote under review</option>
          <option value="won" ${lead.status === 'won' ? 'selected' : ''}>Won — Client signed / advance paid</option>
          <option value="lost" ${lead.status === 'lost' ? 'selected' : ''}>Lost — Closed / Not interested</option>
        </select>
      </div>

      <!-- Internal Team Notes -->
      <div class="grid gap-2">
        <label for="modal-notes-input" class="text-xs uppercase tracking-wider text-muted font-semibold">Internal Strategist Notes</label>
        <textarea id="modal-notes-input" rows="3" class="form-input text-sm" placeholder="e.g. Spoke on 24th Nov. Client needs Shopify store with 40 products. Call scheduled next Tuesday.">${escapeHTML(lead.notes || '')}</textarea>
      </div>

      <!-- Footer Action Buttons -->
      <div class="flex items-center justify-between pt-4 border-t border-line">
        <button type="button" onclick="deleteLead('${lead.id}')" class="text-xs font-semibold text-red-600 hover:underline">
          Delete enquiry
        </button>
        <div class="flex items-center gap-2">
          <button type="button" onclick="closeLeadModal()" class="btn-ghost py-2 px-4 text-sm">Close</button>
          <button type="button" id="save-lead-btn" class="btn-brand py-2 px-5 text-sm">Save Changes</button>
        </div>
      </div>
    </div>
  `;

  modal.style.display = 'flex';

  document.getElementById('save-lead-btn')?.addEventListener('click', async () => {
    const newStatus = document.getElementById('modal-status-select').value;
    const newNotes = document.getElementById('modal-notes-input').value;
    await updateLeadDetails(lead.id, newStatus, newNotes);
    closeLeadModal();
  });
}

function closeLeadModal() {
  const modal = document.getElementById('lead-detail-modal');
  if (modal) modal.style.display = 'none';
}

async function updateLeadStatus(id, newStatus) {
  await updateLeadDetails(id, newStatus, undefined);
}

async function updateLeadDetails(id, newStatus, notes) {
  try {
    const res = await adminFetch('/api/admin-leads', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status: newStatus, notes })
    });

    if (res.ok) {
      await refreshDashboard();
    } else {
      const err = await res.json();
      alert('Failed to update: ' + (err.error || 'Server error'));
    }
  } catch (err) {
    console.error('Update failed:', err);
  }
}

async function deleteLead(id) {
  if (!confirm('Are you sure you want to permanently delete this enquiry?')) return;

  try {
    const res = await adminFetch(`/api/admin-leads?id=${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });

    if (res.ok) {
      closeLeadModal();
      await refreshDashboard();
    } else {
      alert('Delete failed.');
    }
  } catch (err) {
    console.error('Delete failed:', err);
  }
}

/* ==========================================================================
   7. CSV EXPORT UTILITY
   ========================================================================== */
function exportLeadsCSV() {
  if (!leadsList.length) {
    alert('No leads available to export.');
    return;
  }

  const headers = ['ID', 'Date', 'Name', 'Company', 'Email', 'Phone', 'Service', 'Budget', 'Status', 'Notes', 'Message'];
  const rows = leadsList.map(l => [
    l.id,
    new Date(l.created_at).toISOString(),
    `"${(l.name || '').replace(/"/g, '""')}"`,
    `"${(l.company || '').replace(/"/g, '""')}"`,
    l.email,
    l.phone,
    `"${(l.service || '').replace(/"/g, '""')}"`,
    `"${(l.budget || '').replace(/"/g, '""')}"`,
    l.status,
    `"${(l.notes || '').replace(/"/g, '""')}"`,
    `"${(l.message || '').replace(/"/g, '""')}"`
  ]);

  const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement('a');
  link.setAttribute('href', encodedUri);
  link.setAttribute('download', `vyaaptam-leads-${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  link.remove();
}

/* ==========================================================================
   8. HELPERS
   ========================================================================== */
function getStatusBadge(status) {
  switch (status) {
    case 'new':
      return { label: 'New', classes: 'bg-magenta/10 text-magenta border border-magenta/20' };
    case 'contacted':
      return { label: 'Contacted', classes: 'bg-violet-soft text-violet border border-violet/20' };
    case 'proposal_sent':
      return { label: 'Proposal sent', classes: 'bg-orange-soft text-orange border border-orange/20' };
    case 'won':
      return { label: 'Won', classes: 'bg-emerald-50 text-emerald-700 border border-emerald-200' };
    case 'lost':
      return { label: 'Lost', classes: 'bg-sand text-muted border border-line' };
    default:
      return { label: status, classes: 'bg-sand text-muted' };
  }
}

function cleanPhoneForWhatsApp(phone = '') {
  return phone.replace(/[^0-9]/g, '');
}

function escapeHTML(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Global scope bindings for inline event attributes
window.switchTab = switchTab;
window.filterByStage = filterByStage;
window.setFilter = setFilter;
window.openLeadModal = openLeadModal;
window.closeLeadModal = closeLeadModal;
window.updateLeadStatus = updateLeadStatus;
window.deleteLead = deleteLead;

/* ==========================================================================
   9. CMS CONTROLLER: SERVICES, BLOGS & SEO
   ========================================================================== */
let adminServicesList = [];
let adminBlogsList = [];
let adminSEOList = [];
let activeServiceCategory = 'all';
let serviceSearchQuery = '';

function showToast(message) {
  const toast = document.getElementById('admin-toast');
  const toastText = document.getElementById('admin-toast-text');
  if (!toast) return;
  if (toastText) toastText.textContent = message;
  toast.classList.remove('translate-y-20', 'opacity-0', 'pointer-events-none');
  setTimeout(() => {
    toast.classList.add('translate-y-20', 'opacity-0', 'pointer-events-none');
  }, 3200);
}

function initCmsForms() {
  // Service Form Submit
  const serviceForm = document.getElementById('service-edit-form');
  if (serviceForm) {
    serviceForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = serviceForm.querySelector('button[type="submit"]');
      const originalBtnText = submitBtn ? submitBtn.innerHTML : '';
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = `<span>Saving to Supabase...</span>`;
      }

      const id = document.getElementById('service-edit-id').value;
      const title = document.getElementById('service-edit-name').value.trim();
      const slug = document.getElementById('service-edit-slug').value.trim();
      const category = document.getElementById('service-edit-category').value;
      const price_from = document.getElementById('service-edit-price').value.trim();
      const tagline = document.getElementById('service-edit-tagline').value.trim();
      const description = document.getElementById('service-edit-description').value.trim();
      const deliverables = document.getElementById('service-edit-deliverables')?.value.trim() || '';
      const meta_title = document.getElementById('service-edit-meta-title').value.trim();
      const meta_description = document.getElementById('service-edit-meta-desc').value.trim();

      const payload = { id, title, slug, category, price_from, tagline, description, deliverables, meta_title, meta_description };
      const method = id ? 'PATCH' : 'POST';

      try {
        const res = await adminFetch('/api/content?type=services', {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (res.ok) {
          if (submitBtn) {
            submitBtn.style.backgroundColor = '#059669';
            submitBtn.innerHTML = `<span>✓ Saved to Database!</span>`;
          }
          alert(`✅ Service "${title}" successfully saved in Supabase database!`);
          closeServiceModal();
          await loadAdminServices();
        } else {
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = originalBtnText;
          }
          const err = await res.json();
          alert('Error saving service: ' + (err.error || 'Failed'));
        }
      } catch (err) {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = originalBtnText;
        }
        console.error('Service save error:', err);
        alert('Network error while saving service.');
      }
    });
  }

  // Blog Form Submit
  const blogForm = document.getElementById('blog-edit-form');
  if (blogForm) {
    blogForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = blogForm.querySelector('button[type="submit"]');
      const originalBtnText = submitBtn ? submitBtn.innerHTML : '';
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = `<span>Publishing to Supabase...</span>`;
      }

      const id = document.getElementById('blog-edit-id').value;
      const title = document.getElementById('blog-edit-title').value.trim();
      const slug = document.getElementById('blog-edit-slug').value.trim();
      const category = document.getElementById('blog-edit-category').value;
      const author = document.getElementById('blog-edit-author').value.trim();
      const read_time = document.getElementById('blog-edit-read-time').value.trim();
      const cover_image = document.getElementById('blog-edit-cover-image')?.value.trim() || '';
      const excerpt = document.getElementById('blog-edit-excerpt').value.trim();
      const content = document.getElementById('blog-edit-content').value.trim();
      const meta_title = document.getElementById('blog-edit-meta-title').value.trim();
      const meta_description = document.getElementById('blog-edit-meta-desc').value.trim();

      const payload = { id, title, slug, category, author, read_time, cover_image, excerpt, content, meta_title, meta_description };
      const method = id ? 'PATCH' : 'POST';

      try {
        const res = await adminFetch('/api/content?type=blogs', {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (res.ok) {
          if (submitBtn) {
            submitBtn.style.backgroundColor = '#059669';
            submitBtn.innerHTML = `<span>✓ Published to Database!</span>`;
          }
          alert(`✅ Blog Article "${title}" successfully saved and published in Supabase database!`);
          closeBlogModal();
          await loadAdminBlogs();
        } else {
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = originalBtnText;
          }
          const err = await res.json();
          alert('Error saving article: ' + (err.error || 'Failed'));
        }
      } catch (err) {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = originalBtnText;
        }
        console.error('Blog save error:', err);
        alert('Network error while saving blog article.');
      }
    });
  }
}

// -------------------------------------------------------------
// SERVICES MANAGEMENT
// -------------------------------------------------------------
async function loadAdminServices() {
  const grid = document.getElementById('services-admin-grid');
  if (grid) grid.innerHTML = `<div class="col-span-full py-8 text-center text-sm text-muted">Loading services...</div>`;

  try {
    const res = await fetch('/api/content?type=services');
    if (res.ok) {
      const data = await res.json();
      adminServicesList = data.items || [];
      const countEl = document.getElementById('count-all-srv');
      if (countEl) countEl.textContent = adminServicesList.length;
      const kpiServices = document.getElementById('kpi-live-services');
      if (kpiServices) kpiServices.textContent = String(adminServicesList.length);
      renderAdminServices();
    } else {
      if (grid) grid.innerHTML = `<div class="col-span-full py-8 text-center text-sm text-red-500">Failed to load services from server. <button onclick="loadAdminServices()" class="underline font-semibold ml-2">Retry</button></div>`;
    }
  } catch (err) {
    console.error('Failed to load services:', err);
    if (grid) grid.innerHTML = `<div class="col-span-full py-8 text-center text-sm text-red-500">Connection error loading services. <button onclick="loadAdminServices()" class="underline font-semibold ml-2">Retry</button></div>`;
  }
}

function filterServices(category) {
  activeServiceCategory = category;
  const buttons = document.querySelectorAll('#services-category-tabs button');
  buttons.forEach(btn => {
    const txt = btn.textContent.toLowerCase();
    const cat = category.toLowerCase();
    const isTarget = (category === 'all' && txt.includes('all')) ||
                     (cat.includes('marketing') && txt.includes('marketing')) ||
                     (cat.includes('web') && txt.includes('web')) ||
                     (cat.includes('legal') && txt.includes('legal'));
    btn.className = isTarget
      ? 'rounded-full px-3.5 py-1.5 text-xs font-semibold bg-ink text-paper transition'
      : 'rounded-full px-3.5 py-1.5 text-xs font-semibold bg-sand hover:bg-line text-ink transition';
  });
  renderAdminServices();
}

function handleServiceSearch(val) {
  serviceSearchQuery = (val || '').toLowerCase().trim();
  renderAdminServices();
}

function renderAdminServices() {
  const grid = document.getElementById('services-admin-grid');
  if (!grid) return;

  let filtered = [...adminServicesList];
  if (activeServiceCategory !== 'all') {
    const filterCat = activeServiceCategory.toLowerCase();
    filtered = filtered.filter(s => {
      const sCat = (s.category || '').toLowerCase();
      return sCat === filterCat || sCat.includes(filterCat) || filterCat.includes(sCat);
    });
  }
  if (serviceSearchQuery) {
    filtered = filtered.filter(s =>
      (s.title || '').toLowerCase().includes(serviceSearchQuery) ||
      (s.tagline || '').toLowerCase().includes(serviceSearchQuery) ||
      (s.slug || '').toLowerCase().includes(serviceSearchQuery)
    );
  }

  if (!filtered.length) {
    grid.innerHTML = `<div class="col-span-full py-12 text-center text-sm text-muted">No services found matching filters. <button onclick="filterServices('all')" class="underline font-semibold ml-2">Show all</button></div>`;
    return;
  }

  grid.innerHTML = filtered.map(s => {
    let catColor = 'text-magenta bg-magenta/10';
    const sCat = s.category || '';
    if (sCat.includes('Web')) catColor = 'text-violet bg-violet-soft';
    if (sCat.includes('Legal')) catColor = 'text-orange bg-orange-soft';

    return `
      <div class="card p-5 flex flex-col justify-between hover:shadow-lg transition">
        <div>
          <div class="flex items-center justify-between gap-2">
            <span class="rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${catColor}">${escapeHTML(s.category)}</span>
            <span class="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">Active</span>
          </div>
          <h3 class="font-semibold text-lg mt-3 text-ink">${escapeHTML(s.title)}</h3>
          <p class="text-xs text-muted mt-1 leading-relaxed line-clamp-2">${escapeHTML(s.tagline || s.description || '')}</p>
          <p class="text-xs font-bold text-ink/90 mt-3">${escapeHTML(s.price_from || 'Custom quote')}</p>
        </div>

        <div class="pt-4 border-t border-line mt-4 flex items-center justify-between">
          <a href="/services/${escapeHTML(s.slug)}" target="_blank" class="text-xs text-muted hover:text-ink font-semibold flex items-center gap-1">
            Live Page ↗
          </a>
          <button type="button" onclick="openServiceModal('${safeJsIdArg(s.id)}')" class="btn-brand py-1.5 px-3 text-xs">
            ✏️ Edit Service
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function autoGenerateServiceSlug() {
  const nameInput = document.getElementById('service-edit-name');
  const slugInput = document.getElementById('service-edit-slug');
  if (nameInput && slugInput && nameInput.value) {
    slugInput.value = nameInput.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    updateServiceModalSerp();
  }
}

function updateServiceModalSerp() {
  const name = document.getElementById('service-edit-name')?.value || 'Service Title';
  const slug = document.getElementById('service-edit-slug')?.value || 'service';
  const metaTitle = document.getElementById('service-edit-meta-title')?.value || `${name} | Vyaaptam`;
  const metaDesc = document.getElementById('service-edit-meta-desc')?.value || document.getElementById('service-edit-tagline')?.value || 'Professional business services by Vyaaptam.';

  const titleEl = document.getElementById('service-serp-title');
  const slugEl = document.getElementById('service-serp-slug');
  const descEl = document.getElementById('service-serp-desc');
  const charTitle = document.getElementById('service-char-title');
  const charDesc = document.getElementById('service-char-desc');

  if (titleEl) titleEl.textContent = metaTitle;
  if (slugEl) slugEl.textContent = slug;
  if (descEl) descEl.textContent = metaDesc;

  if (charTitle) {
    const len = (document.getElementById('service-edit-meta-title')?.value || '').length;
    charTitle.textContent = `${len} / 60 chars`;
    charTitle.className = len > 60 ? 'text-[11px] text-red-500 font-mono font-semibold' : 'text-[11px] text-muted font-mono';
  }
  if (charDesc) {
    const len = (document.getElementById('service-edit-meta-desc')?.value || '').length;
    charDesc.textContent = `${len} / 160 chars`;
    charDesc.className = len > 160 ? 'text-[11px] text-red-500 font-mono font-semibold' : 'text-[11px] text-muted font-mono';
  }
}

function openServiceModal(id = null) {
  const modal = document.getElementById('service-edit-modal');
  const modalTitle = document.getElementById('service-modal-title');
  const deleteBtn = document.getElementById('service-delete-btn');

  if (!modal) return;

  if (id) {
    const s = adminServicesList.find(item => item.id === id);
    if (!s) return;
    modalTitle.textContent = 'Edit Service: ' + s.title;
    document.getElementById('service-edit-id').value = s.id;
    document.getElementById('service-edit-name').value = s.title || '';
    document.getElementById('service-edit-slug').value = s.slug || '';
    document.getElementById('service-edit-category').value = s.category || 'Digital Marketing';
    document.getElementById('service-edit-price').value = s.price_from || '';
    document.getElementById('service-edit-tagline').value = s.tagline || '';
    document.getElementById('service-edit-description').value = s.description || '';
    if (document.getElementById('service-edit-deliverables')) {
      document.getElementById('service-edit-deliverables').value = s.deliverables || '';
    }
    document.getElementById('service-edit-meta-title').value = s.meta_title || '';
    document.getElementById('service-edit-meta-desc').value = s.meta_description || '';
    if (deleteBtn) deleteBtn.style.display = 'inline-block';
  } else {
    modalTitle.textContent = 'Create New Service';
    document.getElementById('service-edit-form').reset();
    document.getElementById('service-edit-id').value = '';
    if (deleteBtn) deleteBtn.style.display = 'none';
  }

  updateServiceModalSerp();
  modal.style.display = 'flex';
}

function closeServiceModal() {
  const modal = document.getElementById('service-edit-modal');
  if (modal) modal.style.display = 'none';
}

async function deleteCurrentService() {
  const id = document.getElementById('service-edit-id').value;
  if (!id) return;
  if (!confirm('Are you sure you want to delete this service?')) return;

  try {
    const res = await adminFetch(`/api/content?type=services&id=${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
    if (res.ok) {
      showToast('Service deleted successfully.');
      closeServiceModal();
      await loadAdminServices();
    }
  } catch (err) {
    console.error('Delete service error:', err);
  }
}

// -------------------------------------------------------------
// BLOGS MANAGEMENT & WORLD-CLASS VISUAL CMS
// -------------------------------------------------------------
async function loadAdminBlogs() {
  const listEl = document.getElementById('blogs-admin-list');
  if (listEl) listEl.innerHTML = `<div class="py-8 text-center text-sm text-muted">Loading articles...</div>`;

  try {
    const res = await fetch('/api/content?type=blogs');
    if (res.ok) {
      const data = await res.json();
      adminBlogsList = data.items || [];
      const kpiArticles = document.getElementById('kpi-published-articles');
      if (kpiArticles) kpiArticles.textContent = String(adminBlogsList.length);
      renderAdminBlogs();
    } else {
      if (listEl) listEl.innerHTML = `<div class="py-8 text-center text-sm text-red-500">Failed to load articles from server. <button onclick="loadAdminBlogs()" class="underline font-semibold ml-2">Retry</button></div>`;
    }
  } catch (err) {
    console.error('Failed to load blogs:', err);
    if (listEl) listEl.innerHTML = `<div class="py-8 text-center text-sm text-red-500">Connection error loading articles. <button onclick="loadAdminBlogs()" class="underline font-semibold ml-2">Retry</button></div>`;
  }
}

function renderAdminBlogs() {
  const listEl = document.getElementById('blogs-admin-list');
  if (!listEl) return;

  if (!adminBlogsList.length) {
    listEl.innerHTML = `<div class="py-12 text-center text-sm text-muted">No blog articles recorded yet.</div>`;
    return;
  }

  listEl.innerHTML = adminBlogsList.map(b => `
    <div class="card p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4 hover:shadow-lg transition">
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-2">
          <span class="text-xs font-semibold uppercase text-magenta">${escapeHTML(b.category)}</span>
          <span class="text-xs text-muted">· ${escapeHTML(b.published_date || '')} · ${escapeHTML(b.read_time || '5 min')}</span>
        </div>
        <h3 class="text-xl font-semibold mt-1.5 text-ink">${escapeHTML(b.title)}</h3>
        <p class="text-sm text-muted mt-1 line-clamp-2">${escapeHTML(b.excerpt || '')}</p>
        <p class="text-xs text-ink/70 mt-2 font-medium">By: ${escapeHTML(b.author || 'Vyaaptam Team')}</p>
      </div>

      <div class="flex items-center gap-2 shrink-0">
        <a href="/blog/${escapeHTML(b.slug)}" target="_blank" class="btn-ghost py-2 px-3 text-xs">
          View ↗
        </a>
        <button type="button" onclick="openBlogModal('${safeJsIdArg(b.id)}')" class="btn-brand py-2 px-4 text-xs">
          ✏️ Edit Article
        </button>
      </div>
    </div>
  `).join('');
}

function switchBlogModalMode(mode) {
  const writeContainer = document.getElementById('blog-write-container');
  const previewContainer = document.getElementById('blog-preview-container');
  const writeBtn = document.getElementById('blog-mode-write-btn');
  const previewBtn = document.getElementById('blog-mode-preview-btn');

  if (mode === 'preview') {
    if (writeContainer) writeContainer.classList.add('hidden');
    if (previewContainer) previewContainer.classList.remove('hidden');
    if (writeBtn) writeBtn.className = 'rounded-xl px-4 py-2 text-xs font-semibold bg-sand text-ink hover:bg-line transition flex items-center gap-1.5';
    if (previewBtn) previewBtn.className = 'rounded-xl px-4 py-2 text-xs font-semibold bg-ink text-paper transition flex items-center gap-1.5 shadow-sm';
    updateBlogPreview();
  } else {
    if (writeContainer) writeContainer.classList.remove('hidden');
    if (previewContainer) previewContainer.classList.add('hidden');
    if (writeBtn) writeBtn.className = 'rounded-xl px-4 py-2 text-xs font-semibold bg-ink text-paper transition flex items-center gap-1.5 shadow-sm';
    if (previewBtn) previewBtn.className = 'rounded-xl px-4 py-2 text-xs font-semibold bg-sand text-ink hover:bg-line transition flex items-center gap-1.5';
  }
}

function formatBlogText(action) {
  const textarea = document.getElementById('blog-edit-content');
  if (!textarea) return;

  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const selected = textarea.value.substring(start, end);
  let replacement = '';

  switch (action) {
    case 'bold':
      replacement = `**${selected || 'bold text'}**`;
      break;
    case 'italic':
      replacement = `*${selected || 'italic text'}*`;
      break;
    case 'h2':
      replacement = `\n## ${selected || 'Key Section Heading'}\n`;
      break;
    case 'h3':
      replacement = `\n### ${selected || 'Detailed Sub-Topic'}\n`;
      break;
    case 'quote':
      replacement = `\n> ${selected || 'Notable quote or strategic business takeaway.'}\n`;
      break;
    case 'bullet':
      replacement = `\n- ${selected || 'First strategic deliverable or insight'}\n- Second strategic deliverable\n- Third key takeaway\n`;
      break;
    case 'number':
      replacement = `\n1. ${selected || 'First step in the execution process'}\n2. Second optimization step\n3. Measurement and review\n`;
      break;
    case 'link':
      replacement = `[${selected || 'Learn more about Vyaaptam services'}](https://vyaaptam.com/services)`;
      break;
    case 'image':
      replacement = `![${selected || 'Illustration of performance metrics'}](/img/hero.webp)`;
      break;
    case 'tip':
      replacement = `\n> 💡 **Tip:** ${selected || 'Always verify your Google Search Console impressions weekly.'}\n`;
      break;
    case 'divider':
      replacement = `\n\n---\n\n`;
      break;
  }

  textarea.setRangeText(replacement, start, end, 'end');
  textarea.focus();
  updateBlogStats();
  updateBlogPreview();
}

function updateBlogStats() {
  const content = document.getElementById('blog-edit-content')?.value || '';
  const words = content.trim().split(/\s+/).filter(Boolean).length;
  const readMins = Math.max(1, Math.ceil(words / 200));
  const badge = document.getElementById('blog-word-count-badge');
  if (badge) {
    badge.textContent = `${words} words · ~${readMins} min read`;
  }
  const readTimeInput = document.getElementById('blog-edit-read-time');
  if (readTimeInput && (!readTimeInput.value || readTimeInput.dataset.auto === 'true')) {
    readTimeInput.value = `${readMins} min read`;
    readTimeInput.dataset.auto = 'true';
  }
}

function updateBlogCoverThumbnail() {
  const url = (document.getElementById('blog-edit-cover-image')?.value || '').trim();
  const box = document.getElementById('blog-cover-thumbnail-box');
  const img = document.getElementById('blog-cover-thumbnail-img');
  const urlText = document.getElementById('blog-cover-thumbnail-url');

  if (url && box && img) {
    img.src = url;
    img.onerror = () => { if (box) box.classList.add('hidden'); };
    img.onload = () => { if (box) box.classList.remove('hidden'); };
    if (urlText) urlText.textContent = url;
  } else if (box) {
    box.classList.add('hidden');
  }
}

function syncImagePreview(inputId, url) {
  const preview = document.getElementById(`preview-${inputId}`);
  if (!preview) return;
  const cleanUrl = (url || '').trim();
  if (cleanUrl) {
    preview.src = cleanUrl;
    preview.classList.remove('opacity-40');
  } else {
    preview.src = '/img/brand-icon.png';
    preview.classList.add('opacity-40');
  }
}

async function compressImageDataUrl(file, maxDim = 1000) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = (ev) => {
      const dataUrl = ev.target.result;
      if (!file.type || file.type === 'image/gif' || file.size <= 350 * 1024) {
        return resolve({ filename: file.name, dataUrl });
      }
      const img = new Image();
      img.onerror = () => resolve({ filename: file.name, dataUrl });
      img.onload = () => {
        const ratio = Math.min(1, maxDim / Math.max(img.width || maxDim, img.height || maxDim));
        const w = Math.max(1, Math.round((img.width || maxDim) * ratio));
        const h = Math.max(1, Math.round((img.height || maxDim) * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const outUrl = canvas.toDataURL('image/webp', 0.86);
        if (outUrl && outUrl.startsWith('data:image/webp')) {
          const base = file.name.replace(/\.[^.]+$/, '');
          resolve({ filename: `${base}.webp`, dataUrl: outUrl });
        } else {
          const jpgUrl = canvas.toDataURL('image/jpeg', 0.86);
          const base = file.name.replace(/\.[^.]+$/, '');
          resolve({ filename: `${base}.jpg`, dataUrl: jpgUrl });
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

async function autoSyncExistingTeamPhoto(imageUrl) {
  const editId = document.getElementById('team-edit-id')?.value?.trim();
  const statusEl = document.getElementById('team-upload-status');
  if (editId && imageUrl) {
    try {
      const res = await adminFetch('/api/content?type=team', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: editId, image: imageUrl })
      });
      if (res.ok) {
        const idx = adminTeamList.findIndex(m => String(m.id) === String(editId));
        if (idx !== -1) adminTeamList[idx].image = imageUrl;
        renderAdminTeam();
        if (statusEl) {
          statusEl.textContent = '✅ Photo uploaded & saved live on /about!';
          statusEl.classList.remove('hidden');
        }
        return true;
      }
    } catch (e) {}
  }
  if (statusEl) {
    statusEl.textContent = '✅ Photo uploaded — click Save Team Member below to publish.';
    statusEl.classList.remove('hidden');
  }
  return false;
}

async function uploadImageFromAdmin(event, targetInputId) {
  const file = event.target.files?.[0];
  if (!file) return;

  const isTeamField = targetInputId === 'team-edit-image' || targetInputId === 'setting-about-founder-image';
  const inputEl = document.getElementById(targetInputId);
  const fileLabel = event.target.closest('label');
  const originalLabelHtml = fileLabel ? fileLabel.innerHTML : '';
  if (fileLabel) fileLabel.innerHTML = `<span>⏳ Uploading...</span>`;

  try {
    const { filename, dataUrl } = await compressImageDataUrl(file);
    const res = await adminFetch('/api/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename,
        dataUrl,
        folder: isTeamField ? 'team' : 'uploads'
      })
    });

    if (res.ok) {
      const data = await res.json();
      if (inputEl) {
        inputEl.value = data.url;
        syncImagePreview(targetInputId, data.url);
        if (targetInputId === 'blog-edit-cover-image') {
          updateBlogCoverThumbnail();
        }
      }
      if (targetInputId === 'team-edit-image') {
        const synced = await autoSyncExistingTeamPhoto(data.url);
        showToast(synced ? 'Team photo uploaded & saved!' : 'Photo uploaded!');
      } else {
        const label = isTeamField ? 'Founder photo' : 'Image';
        showToast(`${label} uploaded! Click Save to confirm.`);
      }
    } else {
      const err = await res.json().catch(() => ({}));
      alert('Upload failed: ' + (err.error || 'Server error'));
    }
  } catch (err) {
    console.error('File upload error:', err);
    alert('Failed to upload image file.');
  } finally {
    if (fileLabel) fileLabel.innerHTML = originalLabelHtml;
  }
}

async function toggleMediaGallery(targetInputId, forceShowAll = false) {
  const container = document.getElementById(`media-gallery-${targetInputId}`);
  const grid = document.getElementById(`media-gallery-grid-${targetInputId}`);
  if (!container || !grid) return;

  if (!forceShowAll && !container.classList.contains('hidden')) {
    container.classList.add('hidden');
    return;
  }

  const isTeamPicker = targetInputId === 'team-edit-image' || targetInputId === 'setting-about-founder-image';
  container.classList.remove('hidden');
  grid.innerHTML = `<p class="col-span-full text-xs text-muted p-2">Loading ${isTeamPicker ? 'team photos' : 'brand gallery'}...</p>`;

  try {
    const res = await adminFetch('/api/upload');
    if (res.status === 401) {
      handleUnauthorizedSession();
      return;
    }
    const data = await res.json();
    const rawImages = data.images || [
      { url: '/img/team/sanchit-khandelwal.webp', name: 'Founder Portrait', category: 'Team' },
      { url: '/img/about.webp', name: 'About Team', category: 'General' },
      { url: '/img/hero.webp', name: 'Hero Workspace', category: 'General' },
      { url: '/img/blog-agency.webp', name: 'Agency Strategy', category: 'Marketing' },
      { url: '/img/blog-seo.webp', name: 'SEO Checklist', category: 'SEO' },
      { url: '/img/blog-legal.webp', name: 'Legal Guide', category: 'Legal' },
      { url: '/img/vyaaptam-logo.png', name: 'Brand Logo', category: 'Branding' }
    ];

    const isBlogAsset = (img) => ['Marketing', 'SEO', 'Legal', 'Branding'].includes(img.category) || /\/blog-|logo\.png$/i.test(img.url);
    const images = (isTeamPicker && !forceShowAll)
      ? rawImages.filter(img => img.category === 'Team' || img.category === 'Uploads' || !isBlogAsset(img))
      : rawImages;

    const currentUrl = (document.getElementById(targetInputId)?.value || '').trim();

    let html = images.map(img => {
      const safeUrl = sanitizeAdminUrl(img.url, '');
      if (!safeUrl) return '';
      const isSelected = currentUrl === safeUrl;
      const safeName = escapeHTML(img.name || '');
      return `
        <div onclick="selectGalleryImage('${escapeHTML(safeUrl)}', '${safeJsIdArg(targetInputId)}')" 
             class="group cursor-pointer p-1.5 rounded-xl border ${isSelected ? 'border-brand ring-2 ring-brand/30 bg-white' : 'border-line/70 hover:border-brand/60 bg-white'} transition-all text-center">
          <img src="${escapeHTML(safeUrl)}" alt="${safeName}" class="w-full h-14 object-cover rounded-lg bg-sand/30 mb-1"/>
          <p class="text-[10px] font-medium text-ink truncate">${safeName}</p>
        </div>
      `;
    }).join('');

    if (isTeamPicker) {
      html += `
        <div class="col-span-full flex items-center justify-between pt-2 text-[11px] text-muted border-t border-line/60 mt-1">
          <span>Use <b>📁 Upload Photo</b> above to add new team portraits into Team Gallery.</span>
          ${!forceShowAll ? `<button type="button" onclick="toggleMediaGallery('${safeJsIdArg(targetInputId)}', true)" class="text-brand font-semibold hover:underline shrink-0 ml-2">Show Blog Assets</button>` : ''}
        </div>
      `;
    }

    grid.innerHTML = html;
  } catch (err) {
    console.error('Failed to load gallery:', err);
    grid.innerHTML = '<p class="col-span-full text-xs text-red-500 p-2">Failed to load media gallery.</p>';
  }
}

function selectGalleryImage(url, targetInputId) {
  const inputEl = document.getElementById(targetInputId);
  if (inputEl) {
    inputEl.value = url;
    syncImagePreview(targetInputId, url);
    if (targetInputId === 'blog-edit-cover-image') {
      updateBlogCoverThumbnail();
    } else if (targetInputId === 'team-edit-image') {
      autoSyncExistingTeamPhoto(url);
    }
  }
  const container = document.getElementById(`media-gallery-${targetInputId}`);
  if (container) container.classList.add('hidden');
}

function clearCoverImage(targetInputId) {
  const inputEl = document.getElementById(targetInputId);
  if (inputEl) {
    inputEl.value = '';
    updateBlogCoverThumbnail();
  }
}

function updateBlogModalSerp() {
  const title = document.getElementById('blog-edit-title')?.value || 'Article Headline';
  const slug = document.getElementById('blog-edit-slug')?.value || 'article-slug';
  const metaTitle = document.getElementById('blog-edit-meta-title')?.value || `${title} | Vyaaptam Insights`;
  const metaDesc = document.getElementById('blog-edit-meta-desc')?.value || document.getElementById('blog-edit-excerpt')?.value || 'Read in-depth business growth insights from Vyaaptam.';

  const titleEl = document.getElementById('blog-serp-title');
  const slugEl = document.getElementById('blog-serp-slug');
  const descEl = document.getElementById('blog-serp-desc');
  const charTitle = document.getElementById('blog-char-title');
  const charDesc = document.getElementById('blog-char-desc');

  if (titleEl) titleEl.textContent = metaTitle;
  if (slugEl) slugEl.textContent = slug;
  if (descEl) descEl.textContent = metaDesc;

  if (charTitle) {
    const len = (document.getElementById('blog-edit-meta-title')?.value || '').length;
    charTitle.textContent = `${len} / 60 chars`;
    charTitle.className = len > 60 ? 'text-[11px] text-red-500 font-mono font-semibold' : 'text-[11px] text-muted font-mono';
  }
  if (charDesc) {
    const len = (document.getElementById('blog-edit-meta-desc')?.value || '').length;
    charDesc.textContent = `${len} / 160 chars`;
    charDesc.className = len > 160 ? 'text-[11px] text-red-500 font-mono font-semibold' : 'text-[11px] text-muted font-mono';
  }
}

function autoGenerateBlogSlug() {
  const title = document.getElementById('blog-edit-title')?.value || '';
  const slugInput = document.getElementById('blog-edit-slug');
  if (slugInput && title) {
    slugInput.value = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    updateBlogModalSerp();
  }
}

function updateBlogPreview() {
  const title = document.getElementById('blog-edit-title')?.value || 'Article Headline';
  const category = document.getElementById('blog-edit-category')?.value || 'Marketing';
  const author = document.getElementById('blog-edit-author')?.value || 'Sanchit Khandelwal';
  const readTime = document.getElementById('blog-edit-read-time')?.value || '5 min read';
  const coverImage = (document.getElementById('blog-edit-cover-image')?.value || '').trim();
  const excerpt = document.getElementById('blog-edit-excerpt')?.value || '';
  const content = document.getElementById('blog-edit-content')?.value || '';

  const prevTitle = document.getElementById('prev-title');
  const prevCategory = document.getElementById('prev-category');
  const prevReadTime = document.getElementById('prev-read-time');
  const prevAuthor = document.getElementById('prev-author-name');
  const prevAvatar = document.getElementById('prev-author-avatar');
  const prevHeroBox = document.getElementById('prev-hero-box');
  const prevHeroImg = document.getElementById('prev-hero-img');
  const prevExcerpt = document.getElementById('prev-excerpt');
  const prevBody = document.getElementById('prev-body-html');

  if (prevTitle) prevTitle.textContent = title;
  if (prevCategory) prevCategory.textContent = category;
  if (prevReadTime) prevReadTime.textContent = `· ${readTime}`;
  if (prevAuthor) prevAuthor.textContent = author;
  if (prevAvatar) {
    const initials = author.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase() || 'VK';
    prevAvatar.textContent = initials;
  }

  if (coverImage && prevHeroBox && prevHeroImg) {
    prevHeroImg.src = coverImage;
    prevHeroBox.classList.remove('hidden');
  } else if (prevHeroBox) {
    prevHeroBox.classList.add('hidden');
  }

  if (prevExcerpt) {
    prevExcerpt.textContent = excerpt || 'Article overview...';
  }

  if (prevBody) {
    let html = escapeHTML(String(content || '').slice(0, 100000));

    // Headings
    html = html.replace(/^### ([^\n]+)$/gim, '<h3 class="font-display text-xl font-semibold text-ink mt-6 mb-2">$1</h3>');
    html = html.replace(/^## ([^\n]+)$/gim, '<h2 class="font-display text-2xl font-semibold text-ink mt-8 mb-3 pb-2 border-b border-line">$1</h2>');

    // Bold & Italic (non-backtracking negated character classes to prevent ReDoS)
    html = html.replace(/\*\*([^*\n]{1,500})\*\*/g, '<strong class="font-semibold text-ink">$1</strong>');
    html = html.replace(/\*([^*\n]{1,500})\*/g, '<em class="italic">$1</em>');

    // Tips and Callouts
    html = html.replace(/^&gt; 💡 \*\*Tip:\*\* ([^\n]+)$/gim, '<div class="my-4 p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm">💡 <strong>Strategic Tip:</strong> $1</div>');
    html = html.replace(/^&gt; ([^\n]+)$/gim, '<blockquote class="border-l-4 border-magenta pl-4 py-1 italic text-ink/80 my-4">$1</blockquote>');

    // Horizontal Rule
    html = html.replace(/^---$/gim, '<hr class="my-6 border-line"/>');

    // Lists
    html = html.replace(/^- ([^\n]+)$/gim, '<li class="flex items-start gap-2 mb-1.5"><span class="text-magenta font-bold shrink-0">•</span><span>$1</span></li>');
    html = html.replace(/^\d+\. ([^\n]+)$/gim, '<li class="list-decimal ml-6 mb-1.5 text-ink">$1</li>');

    // Images & Links (validate protocols against javascript:/data: XSS + non-backtracking regex)
    html = html.replace(/!\[([^\]\n]{0,300})\]\(([^)\s]{1,1000})\)/g, (_m, alt, rawUrl) => {
      const safeSrc = escapeHTML(sanitizeAdminUrl(rawUrl.replace(/&amp;/g, '&'), ''));
      if (!safeSrc) return '';
      return `<div class="my-4 rounded-xl overflow-hidden border border-line"><img src="${safeSrc}" alt="${alt}" class="w-full h-auto"/><p class="p-2 text-xs text-muted text-center italic bg-sand/30">${alt}</p></div>`;
    });
    html = html.replace(/\[([^\]\n]{1,300})\]\(([^)\s]{1,1000})\)/g, (_m, text, rawUrl) => {
      const safeHref = escapeHTML(sanitizeAdminUrl(rawUrl.replace(/&amp;/g, '&'), '#'));
      return `<a href="${safeHref}" target="_blank" rel="noopener noreferrer" class="text-violet font-semibold underline underline-offset-2 hover:text-ink">${text} ↗</a>`;
    });

    // Paragraphs
    const paragraphs = html.split(/\n{2,}/).map(p => {
      p = p.trim();
      if (!p) return '';
      if (p.startsWith('<h') || p.startsWith('<blockquote') || p.startsWith('<div') || p.startsWith('<hr') || p.startsWith('<li')) {
        return p;
      }
      return `<p class="leading-relaxed mb-4 text-ink/90">${p.replace(/\n/g, '<br/>')}</p>`;
    }).join('\n');

    prevBody.innerHTML = paragraphs;
  }
}

function openBlogModal(id = null) {
  const modal = document.getElementById('blog-edit-modal');
  const modalTitle = document.getElementById('blog-modal-title');
  const deleteBtn = document.getElementById('blog-delete-btn');

  if (!modal) return;
  switchBlogModalMode('write');

  if (id) {
    const b = adminBlogsList.find(item => item.id === id);
    if (!b) return;
    modalTitle.textContent = 'Edit Article: ' + b.title;
    document.getElementById('blog-edit-id').value = b.id;
    document.getElementById('blog-edit-title').value = b.title || '';
    document.getElementById('blog-edit-slug').value = b.slug || '';
    document.getElementById('blog-edit-category').value = b.category || 'Marketing';
    document.getElementById('blog-edit-author').value = b.author || '';
    document.getElementById('blog-edit-read-time').value = b.read_time || '';
    if (document.getElementById('blog-edit-cover-image')) {
      document.getElementById('blog-edit-cover-image').value = b.cover_image || '';
    }
    document.getElementById('blog-edit-excerpt').value = b.excerpt || '';
    document.getElementById('blog-edit-content').value = b.content || '';
    document.getElementById('blog-edit-meta-title').value = b.meta_title || '';
    document.getElementById('blog-edit-meta-desc').value = b.meta_description || '';
    if (deleteBtn) deleteBtn.style.display = 'inline-block';
  } else {
    modalTitle.textContent = 'Write New Article';
    document.getElementById('blog-edit-form').reset();
    document.getElementById('blog-edit-id').value = '';
    if (deleteBtn) deleteBtn.style.display = 'none';
  }

  updateBlogCoverThumbnail();
  updateBlogStats();
  updateBlogModalSerp();
  modal.style.display = 'flex';
}

function closeBlogModal() {
  const modal = document.getElementById('blog-edit-modal');
  if (modal) modal.style.display = 'none';
}

async function deleteCurrentBlog() {
  const id = document.getElementById('blog-edit-id').value;
  if (!id) return;
  if (!confirm('Are you sure you want to delete this article?')) return;

  try {
    const res = await adminFetch(`/api/content?type=blogs&id=${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
    if (res.ok) {
      showToast('Article deleted successfully.');
      closeBlogModal();
      await loadAdminBlogs();
    }
  } catch (err) {
    console.error('Delete blog error:', err);
  }
}

// -------------------------------------------------------------
// SEO & METADATA MANAGER
// -------------------------------------------------------------
async function loadAdminSEO() {
  const container = document.getElementById('seo-pages-container');
  if (container) container.innerHTML = `<div class="py-8 text-center text-sm text-muted">Loading SEO configurations...</div>`;

  try {
    const res = await fetch('/api/content?type=seo');
    if (res.ok) {
      const data = await res.json();
      adminSEOList = data.items || [];
      renderAdminSEO();
    } else {
      if (container) container.innerHTML = `<div class="py-8 text-center text-sm text-red-500">Failed to load SEO configurations from server. <button onclick="loadAdminSEO()" class="underline font-semibold ml-2">Retry</button></div>`;
    }
  } catch (err) {
    console.error('Failed to load SEO data:', err);
    if (container) container.innerHTML = `<div class="py-8 text-center text-sm text-red-500">Connection error loading SEO data. <button onclick="loadAdminSEO()" class="underline font-semibold ml-2">Retry</button></div>`;
  }
}

function renderAdminSEO() {
  const container = document.getElementById('seo-pages-container');
  if (!container) return;

  container.innerHTML = adminSEOList.map((p) => {
    const routeSafe = p.route.replace(/[^a-z0-9]/gi, '_');
    const titleVal = escapeHTML(p.meta_title || '');
    const descVal = escapeHTML(p.meta_description || '');
    const keywordsVal = escapeHTML(p.keywords || '');

    return `
      <div class="card p-6 sm:p-8 space-y-6">
        <div class="flex items-center justify-between pb-3 border-b border-line">
          <div class="flex items-center gap-3">
            <span class="font-mono text-xs font-bold px-3 py-1 rounded-full bg-sand text-ink">${escapeHTML(p.route)}</span>
            <h3 class="text-xl font-semibold text-ink">${escapeHTML(p.page_name)}</h3>
          </div>
          <a href="${escapeHTML(p.route)}" target="_blank" class="text-xs text-brand font-semibold hover:underline">Open Live Route ↗</a>
        </div>

        <!-- Google SERP Snippet Preview -->
        <div class="p-4 rounded-2xl bg-white border border-line/80 shadow-sm">
          <p class="text-[11px] font-semibold uppercase tracking-wider text-muted mb-2 flex items-center gap-1.5">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20"></path></svg>
            Google Search Snippet Preview
          </p>
          <div class="space-y-1">
            <p class="text-xs text-[#202124] flex items-center gap-1 truncate font-mono">
              https://vyaaptam.com<span class="text-muted">${p.route === '/' ? '' : escapeHTML(p.route)}</span>
            </p>
            <h4 id="serp-title-${routeSafe}" class="text-lg font-medium text-[#1a0dab] hover:underline cursor-pointer truncate">
              ${titleVal || 'Page Title'}
            </h4>
            <p id="serp-desc-${routeSafe}" class="text-xs text-[#4d5156] line-clamp-2 leading-relaxed">
              ${descVal || 'Meta description will be shown here in Google results.'}
            </p>
          </div>
        </div>

        <!-- Inputs -->
        <div class="grid gap-4">
          <div>
            <div class="flex justify-between items-center mb-1">
              <label class="form-label text-xs">Meta Title Tag</label>
              <span id="char-title-${routeSafe}" class="text-[11px] text-muted font-mono">${(p.meta_title || '').length} / 60 chars</span>
            </div>
            <input type="text" id="seo-title-${routeSafe}" value="${titleVal}" oninput="updateSerpPreview('${routeSafe}')" class="form-input text-sm" placeholder="Title for Google and Browser tabs"/>
          </div>

          <div>
            <div class="flex justify-between items-center mb-1">
              <label class="form-label text-xs">Meta Description</label>
              <span id="char-desc-${routeSafe}" class="text-[11px] text-muted font-mono">${(p.meta_description || '').length} / 160 chars</span>
            </div>
            <textarea id="seo-desc-${routeSafe}" rows="2" oninput="updateSerpPreview('${routeSafe}')" class="form-input text-sm" placeholder="Summarize page content for search engines...">${descVal}</textarea>
          </div>

          <div>
            <label class="form-label text-xs">Keywords (Comma-separated)</label>
            <input type="text" id="seo-keywords-${routeSafe}" value="${keywordsVal}" class="form-input text-sm" placeholder="e.g. digital marketing ahmedabad, seo, branding"/>
          </div>
        </div>

        <div class="pt-2 flex justify-end">
          <button type="button" id="btn-save-seo-${routeSafe}" onclick="savePageSEO('${escapeHTML(p.route)}', '${routeSafe}')" class="btn-brand py-2.5 px-6 text-xs flex items-center gap-1.5 transition-all">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg>
            Save ${escapeHTML(p.page_name)} SEO
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function updateSerpPreview(routeSafe) {
  const titleInput = document.getElementById(`seo-title-${routeSafe}`);
  const descInput = document.getElementById(`seo-desc-${routeSafe}`);
  const titlePreview = document.getElementById(`serp-title-${routeSafe}`);
  const descPreview = document.getElementById(`serp-desc-${routeSafe}`);
  const charTitle = document.getElementById(`char-title-${routeSafe}`);
  const charDesc = document.getElementById(`char-desc-${routeSafe}`);

  if (titleInput && titlePreview) titlePreview.textContent = titleInput.value || 'Page Title';
  if (descInput && descPreview) descPreview.textContent = descInput.value || 'Meta description will be shown here...';
  if (titleInput && charTitle) {
    charTitle.textContent = `${titleInput.value.length} / 60 chars`;
    charTitle.className = titleInput.value.length > 60 ? 'text-[11px] text-red-500 font-mono font-semibold' : 'text-[11px] text-muted font-mono';
  }
  if (descInput && charDesc) {
    charDesc.textContent = `${descInput.value.length} / 160 chars`;
    charDesc.className = descInput.value.length > 160 ? 'text-[11px] text-red-500 font-mono font-semibold' : 'text-[11px] text-muted font-mono';
  }
}

async function savePageSEO(route, routeSafe) {
  const btn = document.getElementById(`btn-save-seo-${routeSafe}`);
  const originalHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<span>Saving to Supabase...</span>`;
  }

  const titleInput = document.getElementById(`seo-title-${routeSafe}`);
  const descInput = document.getElementById(`seo-desc-${routeSafe}`);
  const keywordsInput = document.getElementById(`seo-keywords-${routeSafe}`);

  const payload = {
    route,
    meta_title: titleInput ? titleInput.value.trim() : '',
    meta_description: descInput ? descInput.value.trim() : '',
    keywords: keywordsInput ? keywordsInput.value.trim() : ''
  };

  try {
    const res = await adminFetch('/api/content?type=seo', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (res.ok) {
      if (btn) {
        btn.style.backgroundColor = '#059669';
        btn.innerHTML = `<span>✓ Saved to Database!</span>`;
        setTimeout(() => {
          btn.disabled = false;
          btn.style.backgroundColor = '';
          btn.innerHTML = originalHtml;
        }, 3000);
      }
      showToast(`SEO settings for ${route} saved successfully!`);
      const matched = adminSEOList.find(s => s.route === route);
      alert(`✅ SEO for "${matched?.page_name || route}" successfully saved in Supabase database!\nYour Google SERP preview is updated live.`);
      if (matched) {
        matched.meta_title = payload.meta_title;
        matched.meta_description = payload.meta_description;
        matched.keywords = payload.keywords;
      }
    } else {
      const err = await res.json();
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = originalHtml;
      }
      alert('Error saving SEO: ' + (err.error || 'Failed'));
    }
  } catch (err) {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalHtml;
    }
    console.error('Save SEO error:', err);
    alert('Network error while saving SEO metadata.');
  }
}

// -------------------------------------------------------------
// AGENCY BRAND & BUSINESS SETTINGS CONTROLLER
// -------------------------------------------------------------
let adminSettingsData = null;

async function loadAdminSettings() {
  try {
    const res = await fetch('/api/content?type=settings');
    if (res.ok) {
      const data = await res.json();
      adminSettingsData = data.item || {};

      const setVal = (id, val) => {
        const el = document.getElementById(id);
        if (el && val !== undefined) el.value = val;
      };

      setVal('setting-agency-name', adminSettingsData.agency_name || 'Vyaaptam');
      setVal('setting-email', adminSettingsData.email || 'hello@vyaaptam.com');
      setVal('setting-phone', adminSettingsData.phone || '+91 63967 16516');
      setVal('setting-whatsapp', adminSettingsData.whatsapp || '+91 63967 16516');
      setVal('setting-office-hours', adminSettingsData.office_hours || 'Mon – Sat, 10am – 7pm');
      setVal('setting-primary-address', adminSettingsData.primary_address || 'Offices in Ahmedabad & Amroha');
      setVal('setting-social-linkedin', adminSettingsData.social_linkedin || 'https://www.linkedin.com/company/vyaaptam/');
      setVal('setting-social-instagram', adminSettingsData.social_instagram || 'https://www.instagram.com/vyaaptam/');
      setVal('setting-social-facebook', adminSettingsData.social_facebook || 'https://www.facebook.com/vyaaptam/');
      setVal('setting-announcement-text', adminSettingsData.announcement_text || '🚀 Free 30-minute growth & compliance audit for new businesses.');
      setVal('setting-gtm-id', adminSettingsData.gtm_id || '');
      setVal('setting-ga4-id', adminSettingsData.ga4_id || '');
      setVal('setting-pixel-id', adminSettingsData.meta_pixel_id || '');
      setVal('setting-clarity-id', adminSettingsData.clarity_id || '');
      setVal('setting-gsc-verification', adminSettingsData.gsc_verification || '');

      const annToggle = document.getElementById('setting-announcement-active');
      if (annToggle) {
        annToggle.checked = adminSettingsData.announcement_active !== false;
      }
    }
  } catch (err) {
    console.error('Failed to load settings:', err);
  }
}

async function saveAdminSettings() {
  const saveButtons = Array.from(document.querySelectorAll('button[onclick="saveAdminSettings()"], #settings-admin-form button[type="submit"]'));
  const originalHtmlMap = new Map();

  saveButtons.forEach(btn => {
    originalHtmlMap.set(btn, btn.innerHTML);
    btn.disabled = true;
    btn.innerHTML = `<span>Saving to Supabase...</span>`;
  });

  const getVal = (id) => document.getElementById(id)?.value?.trim() || '';
  const annToggle = document.getElementById('setting-announcement-active');

  const payload = {
    agency_name: getVal('setting-agency-name'),
    email: getVal('setting-email'),
    phone: getVal('setting-phone'),
    whatsapp: getVal('setting-whatsapp'),
    office_hours: getVal('setting-office-hours'),
    primary_address: getVal('setting-primary-address'),
    social_linkedin: getVal('setting-social-linkedin'),
    social_instagram: getVal('setting-social-instagram'),
    social_facebook: getVal('setting-social-facebook'),
    announcement_text: getVal('setting-announcement-text'),
    announcement_active: annToggle ? annToggle.checked : true,
    gtm_id: getVal('setting-gtm-id'),
    ga4_id: getVal('setting-ga4-id'),
    meta_pixel_id: getVal('setting-pixel-id'),
    clarity_id: getVal('setting-clarity-id'),
    gsc_verification: getVal('setting-gsc-verification')
  };

  try {
    const res = await adminFetch('/api/content?type=settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (res.ok) {
      saveButtons.forEach(btn => {
        btn.style.backgroundColor = '#059669';
        btn.innerHTML = `<span>✓ Saved to Database!</span>`;
        setTimeout(() => {
          btn.disabled = false;
          btn.style.backgroundColor = '';
          btn.innerHTML = originalHtmlMap.get(btn) || 'Save Brand Settings';
        }, 3000);
      });
      showToast('Agency & Brand settings saved successfully!');
      await loadAdminSettings();
      alert('✅ Settings successfully saved in Supabase database!\nYour changes are now live on the website.');
    } else {
      const err = await res.json();
      saveButtons.forEach(btn => {
        btn.disabled = false;
        btn.innerHTML = originalHtmlMap.get(btn) || 'Save Brand Settings';
      });
      alert('Error saving settings: ' + (err.error || 'Failed'));
    }
  } catch (err) {
    saveButtons.forEach(btn => {
      btn.disabled = false;
      btn.innerHTML = originalHtmlMap.get(btn) || 'Save Brand Settings';
    });
    console.error('Save settings error:', err);
    alert('Network error while saving settings.');
  }
}

// Window global exports for inline event handlers
window.filterServices = filterServices;
window.handleServiceSearch = handleServiceSearch;
window.autoGenerateServiceSlug = autoGenerateServiceSlug;
window.updateServiceModalSerp = updateServiceModalSerp;
window.openServiceModal = openServiceModal;
window.closeServiceModal = closeServiceModal;
window.deleteCurrentService = deleteCurrentService;
window.openBlogModal = openBlogModal;
window.closeBlogModal = closeBlogModal;
window.deleteCurrentBlog = deleteCurrentBlog;
window.switchBlogModalMode = switchBlogModalMode;
window.formatBlogText = formatBlogText;
window.updateBlogStats = updateBlogStats;
window.updateBlogCoverThumbnail = updateBlogCoverThumbnail;
window.updateBlogModalSerp = updateBlogModalSerp;
window.autoGenerateBlogSlug = autoGenerateBlogSlug;
window.updateBlogPreview = updateBlogPreview;
window.updateSerpPreview = updateSerpPreview;
window.savePageSEO = savePageSEO;
window.loadAdminSettings = loadAdminSettings;
window.saveAdminSettings = saveAdminSettings;
window.loadAdminServices = loadAdminServices;
window.loadAdminBlogs = loadAdminBlogs;
window.loadAdminSEO = loadAdminSEO;
window.showToast = showToast;
window.syncImagePreview = syncImagePreview;
window.uploadImageFromAdmin = uploadImageFromAdmin;
window.toggleMediaGallery = toggleMediaGallery;
window.selectGalleryImage = selectGalleryImage;
window.clearCoverImage = clearCoverImage;

/* ==========================================================================
   10. TEAM & ABOUT PAGE CMS CONTROLLER
   ========================================================================== */
let adminTeamList = [];

async function loadAdminTeam() {
  const grid = document.getElementById('admin-team-grid');
  if (grid) {
    grid.innerHTML = '<div class="col-span-full py-12 text-center text-xs text-muted">Loading team members...</div>';
  }

  try {
    const res = await fetch('/api/content?type=team');
    if (res.ok) {
      const data = await res.json();
      adminTeamList = data.items || [];
      renderAdminTeam();
    }
  } catch (err) {
    console.error('Failed to load team:', err);
    if (grid) grid.innerHTML = '<div class="col-span-full py-12 text-center text-xs text-red-500">Failed to load team members.</div>';
  }

  // Also populate about image if available in settings
  try {
    const sRes = await fetch('/api/content?type=settings');
    if (sRes.ok) {
      const sData = await sRes.json();
      const item = sData.item || sData.settings || {};
      const aboutInput = document.getElementById('setting-about-image');
      if (aboutInput && item.about_image) {
        aboutInput.value = item.about_image;
        syncImagePreview('setting-about-image', item.about_image);
      }
      const founderInput = document.getElementById('setting-about-founder-image');
      if (founderInput && item.about_founder_image) {
        founderInput.value = item.about_founder_image;
        syncImagePreview('setting-about-founder-image', item.about_founder_image);
      }
    }
  } catch (e) {}
}

function renderAdminTeam() {
  const grid = document.getElementById('admin-team-grid');
  if (!grid) return;

  if (!adminTeamList.length) {
    grid.innerHTML = '<div class="col-span-full py-12 text-center text-xs text-muted">No team members found. Click "Add New Team Member" above.</div>';
    return;
  }

  grid.innerHTML = adminTeamList.map(m => {
    const safeName = escapeHTML(m.name);
    const safeRole = escapeHTML(m.role);
    const safeBio = escapeHTML(m.bio || 'No bio specified.');
    const safeInitials = escapeHTML(m.initials || 'VP');
    const safeImg = sanitizeAdminUrl(m.image, '');
    const safeLinkedin = m.linkedin ? sanitizeAdminUrl(m.linkedin, '') : '';
    const safeId = safeJsIdArg(m.id);

    return `
    <div class="card p-5 flex flex-col justify-between border border-line hover:shadow-md transition">
      <div>
        <div class="flex items-center gap-3.5 mb-3.5">
          <div class="relative size-14 shrink-0 rounded-2xl overflow-hidden bg-sand border border-line">
            ${safeImg ? `<img src="${escapeHTML(safeImg)}" alt="${safeName}" class="size-full object-cover"/>` : `<div class="size-full grid place-items-center font-bold text-sm" style="background:linear-gradient(135deg,#6b36c8,#c22d86);color:#ffffff;">${safeInitials}</div>`}
          </div>
          <div class="min-w-0">
            <h3 class="font-semibold text-sm text-ink truncate">${safeName}</h3>
            <p class="text-xs text-brand font-medium truncate">${safeRole}</p>
            ${safeLinkedin ? `<a href="${escapeHTML(safeLinkedin)}" target="_blank" rel="noopener noreferrer" class="text-[11px] text-muted hover:text-ink transition inline-flex items-center gap-1 mt-0.5">LinkedIn ↗</a>` : ''}
          </div>
        </div>
        <p class="text-xs text-muted line-clamp-2 leading-relaxed mb-4">${safeBio}</p>
      </div>

      <div class="pt-3 border-t border-line flex items-center justify-between">
        <button type="button" onclick="openTeamModal('${safeId}')" class="btn-ghost py-1.5 px-3 text-xs flex items-center gap-1 hover:bg-sand transition">
          ✏️ Edit Member
        </button>
        <button type="button" onclick="deleteCurrentTeamMember('${safeId}')" class="text-xs text-red-600 hover:underline px-2 py-1">
          Delete
        </button>
      </div>
    </div>
  `;
  }).join('');
}

function openTeamModal(id) {
  const modal = document.getElementById('team-member-modal');
  const title = document.getElementById('team-modal-title');
  const delBtn = document.getElementById('team-delete-btn');
  if (!modal) return;

  const statusEl = document.getElementById('team-upload-status');
  if (statusEl) {
    statusEl.textContent = '';
    statusEl.classList.add('hidden');
  }
  const setVal = (fid, val) => {
    const el = document.getElementById(fid);
    if (el) el.value = val || '';
  };

  if (id) {
    const member = adminTeamList.find(m => String(m.id) === String(id));
    if (member) {
      if (title) title.textContent = 'Edit Team Member';
      setVal('team-edit-id', member.id);
      setVal('team-edit-name', member.name);
      setVal('team-edit-role', member.role);
      setVal('team-edit-initials', member.initials);
      setVal('team-edit-linkedin', member.linkedin);
      setVal('team-edit-image', member.image);
      syncImagePreview('team-edit-image', member.image);
      setVal('team-edit-bio', member.bio);
      if (delBtn) delBtn.style.display = 'block';
    }
  } else {
    if (title) title.textContent = 'Add New Team Member';
    setVal('team-edit-id', '');
    setVal('team-edit-name', '');
    setVal('team-edit-role', '');
    setVal('team-edit-initials', '');
    setVal('team-edit-linkedin', '');
    setVal('team-edit-image', '');
    syncImagePreview('team-edit-image', '');
    setVal('team-edit-bio', '');
    if (delBtn) delBtn.style.display = 'none';
  }

  modal.style.display = 'flex';
}

function closeTeamModal() {
  const modal = document.getElementById('team-member-modal');
  if (modal) modal.style.display = 'none';
}

async function saveTeamMember() {
  const id = document.getElementById('team-edit-id')?.value;
  const name = document.getElementById('team-edit-name')?.value.trim();
  const role = document.getElementById('team-edit-role')?.value.trim();
  let initials = document.getElementById('team-edit-initials')?.value.trim().toUpperCase();
  const linkedin = document.getElementById('team-edit-linkedin')?.value.trim();
  const image = document.getElementById('team-edit-image')?.value.trim();
  const bio = document.getElementById('team-edit-bio')?.value.trim();

  if (!name || !role) {
    alert('Please enter both name and role for the team member.');
    return;
  }

  if (!initials) {
    initials = name.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase() || 'VP';
  }

  const saveBtn = document.getElementById('team-save-btn');
  const originalText = saveBtn ? saveBtn.innerHTML : '';
  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.innerHTML = '<span>Saving...</span>';
  }

  const payload = {
    id: id || undefined,
    name,
    role,
    initials,
    linkedin,
    image,
    bio
  };

  const method = id ? 'PATCH' : 'POST';

  try {
    const res = await adminFetch('/api/content?type=team', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (res.ok) {
      closeTeamModal();
      showToast(`Team member "${name}" saved!`);
      await loadAdminTeam();
    } else {
      const err = await res.json();
      alert('Error saving team member: ' + (err.error || 'Failed'));
    }
  } catch (err) {
    console.error('Error saving team member:', err);
    alert('Network error while saving team member.');
  } finally {
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.innerHTML = originalText;
    }
  }
}

async function deleteCurrentTeamMember(optionalId) {
  const id = optionalId || document.getElementById('team-edit-id')?.value;
  if (!id) return;

  const member = adminTeamList.find(m => String(m.id) === String(id));
  const memberName = member ? member.name : 'this member';

  if (!confirm(`Are you sure you want to delete ${memberName} from the team?`)) return;

  try {
    const res = await adminFetch(`/api/content?type=team&id=${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id })
    });

    if (res.ok) {
      closeTeamModal();
      showToast('Team member removed.');
      await loadAdminTeam();
    } else {
      const err = await res.json();
      alert('Error deleting: ' + (err.error || 'Failed'));
    }
  } catch (err) {
    console.error('Delete error:', err);
    alert('Network error while deleting team member.');
  }
}

async function saveAboutMedia() {
  const btn = document.getElementById('btn-save-about-media');
  const imgInput = document.getElementById('setting-about-image');
  const founderInput = document.getElementById('setting-about-founder-image');
  const imageUrl = imgInput?.value.trim() || '/img/about.webp';
  const founderImageUrl = founderInput?.value.trim() || '/img/team/sanchit-khandelwal.webp';

  const originalHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span>Saving...</span>';
  }

  try {
    const res = await adminFetch('/api/content?type=settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ about_image: imageUrl, about_founder_image: founderImageUrl })
    });

    if (res.ok) {
      if (btn) {
        btn.style.backgroundColor = '#059669';
        btn.innerHTML = '<span>✓ Saved!</span>';
        setTimeout(() => {
          btn.disabled = false;
          btn.style.backgroundColor = '';
          btn.innerHTML = originalHtml;
        }, 2500);
      }
      showToast('About page photos updated!');
      alert('✅ About page photos successfully updated!');
    } else {
      alert('Failed to save image.');
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = originalHtml;
      }
    }
  } catch (err) {
    console.error('Error saving about image:', err);
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalHtml;
    }
  }
}

// Window global exports for Team & About CMS
window.loadAdminTeam = loadAdminTeam;
window.renderAdminTeam = renderAdminTeam;
window.openTeamModal = openTeamModal;
window.closeTeamModal = closeTeamModal;
window.saveTeamMember = saveTeamMember;
window.deleteCurrentTeamMember = deleteCurrentTeamMember;
window.saveAboutMedia = saveAboutMedia;

/* ==========================================================================
   11. PORTFOLIO BRANDS CONTROLLER
   ========================================================================== */
let adminBrandsList = [];

async function loadAdminBrands() {
  const container = document.getElementById('admin-brands-grid');
  const countEl = document.getElementById('admin-brands-count');
  if (container) {
    container.innerHTML = '<div class="p-8 text-center text-xs text-muted col-span-3">Loading showcase brands...</div>';
  }

  try {
    const res = await fetch('/api/content?type=brands');
    if (res.ok) {
      const data = await res.json();
      adminBrandsList = data.items || [];
      if (countEl) countEl.textContent = adminBrandsList.length;
      renderAdminBrands(adminBrandsList);
    }
  } catch (err) {
    console.error('Failed to load brands:', err);
    if (container) container.innerHTML = '<div class="p-8 text-center text-xs text-red-500 col-span-3">Failed to load brands.</div>';
  }
}

function renderAdminBrands(brands) {
  const container = document.getElementById('admin-brands-grid');
  const countEl = document.getElementById('admin-brands-count');
  if (countEl) countEl.textContent = brands.length;
  if (!container) return;

  if (!brands.length) {
    container.innerHTML = `
      <div class="col-span-full p-8 text-center card bg-white border border-dashed border-line">
        <p class="text-sm font-semibold text-ink">No portfolio brands added yet.</p>
        <p class="text-xs text-muted mt-1">Click "Add New Brand" to showcase your client partners on /portfolio.</p>
        <button type="button" onclick="openBrandModal()" class="btn-brand text-xs py-2 px-4 mt-4 inline-flex items-center gap-1.5">
          + Add First Brand
        </button>
      </div>
    `;
    return;
  }

  function getBadgeColor(color) {
    switch (color) {
      case 'orange': return 'bg-orange-100 text-orange-800 border-orange-200';
      case 'purple': return 'bg-purple-100 text-purple-800 border-purple-200';
      case 'magenta': return 'bg-pink-100 text-pink-800 border-pink-200';
      case 'emerald': return 'bg-emerald-100 text-emerald-800 border-emerald-200';
      case 'cyan': return 'bg-cyan-100 text-cyan-800 border-cyan-200';
      case 'brand':
      default: return 'bg-violet-100 text-violet-800 border-violet-200';
    }
  }

  container.innerHTML = brands.map(b => {
    const badgeCls = getBadgeColor(b.color);
    const isFeatured = b.show_in_transformations !== false;
    const safeId = safeJsIdArg(b.id);
    const safeUrl = sanitizeAdminUrl(b.url, '#');
    return `
      <div class="card p-5 bg-white border border-line shadow-sm hover:shadow-md transition flex flex-col justify-between group">
        <div>
          <div class="flex items-start justify-between gap-2 mb-3">
            <div class="flex flex-wrap items-center gap-1.5">
              <span class="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider border ${badgeCls}">
                ${escapeHTML(b.color || 'brand')}
              </span>
              ${isFeatured ? `<span class="rounded-full px-2 py-0.5 text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">★ Featured Card</span>` : ''}
            </div>
            <div class="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition">
              <button type="button" onclick="openBrandModal('${safeId}')" class="p-1.5 rounded-lg hover:bg-sand text-xs text-muted hover:text-ink" title="Edit Project">
                ✏️
              </button>
              <button type="button" onclick="deleteBrandById('${safeId}')" class="p-1.5 rounded-lg hover:bg-red-50 text-xs text-red-500 hover:text-red-700" title="Delete Project">
                🗑️
              </button>
            </div>
          </div>
          <h4 class="font-display text-base font-bold text-ink">${escapeHTML(b.name)}</h4>
          <p class="text-xs text-muted mt-0.5">${escapeHTML(b.category)}${b.badge_metric ? ` · <span class="text-emerald-700 font-semibold">${escapeHTML(b.badge_metric)}</span>` : ''}</p>
          ${b.description ? `<p class="text-[11px] text-muted mt-2 line-clamp-2 leading-relaxed">${escapeHTML(b.description)}</p>` : ''}
          <a href="${escapeHTML(safeUrl)}" target="_blank" rel="noopener noreferrer" class="mt-3 text-[11px] text-brand hover:underline block truncate">
            🔗 ${escapeHTML(b.url || 'No URL configured')}
          </a>
        </div>
        <div class="mt-4 pt-3 border-t border-line flex items-center justify-between text-[11px] text-muted">
          <span>${isFeatured ? 'Live in Featured Transformations' : 'Logo Strip Only'}</span>
          <button type="button" onclick="openBrandModal('${safeId}')" class="text-xs font-semibold text-ink hover:underline">
            Edit →
          </button>
        </div>
      </div>
    `;
  }).join('');
}

function openBrandModal(brandId) {
  const modal = document.getElementById('brand-modal');
  const title = document.getElementById('brand-modal-title');
  const idInput = document.getElementById('brand-edit-id');
  const nameInput = document.getElementById('brand-name');
  const catInput = document.getElementById('brand-category');
  const urlInput = document.getElementById('brand-url');
  const colorInput = document.getElementById('brand-color');
  const showInput = document.getElementById('brand-show-transformations');
  const filterCatInput = document.getElementById('brand-filter-cat');
  const badgeMetricInput = document.getElementById('brand-badge-metric');
  const descInput = document.getElementById('brand-description');
  const m1ValInput = document.getElementById('brand-m1-val');
  const m1LblInput = document.getElementById('brand-m1-lbl');
  const m2ValInput = document.getElementById('brand-m2-val');
  const m2LblInput = document.getElementById('brand-m2-lbl');
  const ctaLabelInput = document.getElementById('brand-cta-label');
  const ctaUrlInput = document.getElementById('brand-cta-url');
  const deleteBtn = document.getElementById('brand-delete-btn');

  if (!modal) return;

  if (brandId) {
    const brand = adminBrandsList.find(b => String(b.id) === String(brandId));
    if (!brand) return;
    if (title) title.textContent = 'Edit Portfolio Project';
    if (idInput) idInput.value = brand.id;
    if (nameInput) nameInput.value = brand.name || '';
    if (catInput) catInput.value = brand.category || '';
    if (urlInput) urlInput.value = brand.url || '';
    if (colorInput) colorInput.value = brand.color || 'brand';
    if (showInput) showInput.checked = brand.show_in_transformations !== false;
    if (filterCatInput) filterCatInput.value = brand.filter_cat || 'web';
    if (badgeMetricInput) badgeMetricInput.value = brand.badge_metric || '';
    if (descInput) descInput.value = brand.description || '';
    if (m1ValInput) m1ValInput.value = brand.metric1_value || '';
    if (m1LblInput) m1LblInput.value = brand.metric1_label || '';
    if (m2ValInput) m2ValInput.value = brand.metric2_value || '';
    if (m2LblInput) m2LblInput.value = brand.metric2_label || '';
    if (ctaLabelInput) ctaLabelInput.value = brand.cta_label || '';
    if (ctaUrlInput) ctaUrlInput.value = brand.cta_url || '/services/custom-web-development';
    if (deleteBtn) deleteBtn.style.display = 'block';
  } else {
    if (title) title.textContent = 'Add Portfolio Project';
    if (idInput) idInput.value = '';
    if (nameInput) nameInput.value = '';
    if (catInput) catInput.value = '';
    if (urlInput) urlInput.value = '';
    if (colorInput) colorInput.value = 'brand';
    if (showInput) showInput.checked = true;
    if (filterCatInput) filterCatInput.value = 'web';
    if (badgeMetricInput) badgeMetricInput.value = '';
    if (descInput) descInput.value = '';
    if (m1ValInput) m1ValInput.value = 'Live';
    if (m1LblInput) m1LblInput.value = 'Production Site';
    if (m2ValInput) m2ValInput.value = '100%';
    if (m2LblInput) m2LblInput.value = 'Custom Growth Build';
    if (ctaLabelInput) ctaLabelInput.value = 'Explore Web →';
    if (ctaUrlInput) ctaUrlInput.value = '/services/custom-web-development';
    if (deleteBtn) deleteBtn.style.display = 'none';
  }

  modal.style.display = 'flex';
}

function closeBrandModal() {
  const modal = document.getElementById('brand-modal');
  if (modal) modal.style.display = 'none';
}

async function saveBrand(e) {
  if (e && e.preventDefault) e.preventDefault();

  const getVal = (id) => document.getElementById(id)?.value?.trim() || '';
  const idInput = document.getElementById('brand-edit-id');
  const showInput = document.getElementById('brand-show-transformations');
  const saveBtn = document.getElementById('brand-save-btn');

  const brandId = idInput ? idInput.value.trim() : '';
  const name = getVal('brand-name');
  const category = getVal('brand-category');

  const brandData = {
    name,
    category,
    url: getVal('brand-url'),
    color: document.getElementById('brand-color')?.value || 'brand',
    show_in_transformations: showInput ? showInput.checked : true,
    filter_cat: document.getElementById('brand-filter-cat')?.value || 'web',
    badge_metric: getVal('brand-badge-metric') || category || 'Verified Project',
    description: getVal('brand-description') || `Engineered custom growth architecture, digital positioning, and conversion infrastructure for ${name}.`,
    metric1_value: getVal('brand-m1-val') || 'Live',
    metric1_label: getVal('brand-m1-lbl') || 'Production Project',
    metric2_value: getVal('brand-m2-val') || '100%',
    metric2_label: getVal('brand-m2-lbl') || 'Verified Delivery',
    cta_label: getVal('brand-cta-label') || 'Explore Work →',
    cta_url: getVal('brand-cta-url') || '/services/custom-web-development'
  };

  if (!brandData.name || !brandData.category) {
    alert('Brand / Project Name and Tag are required.');
    return;
  }

  const isEdit = Boolean(brandId);
  const method = isEdit ? 'PATCH' : 'POST';
  if (isEdit) brandData.id = brandId;

  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';
  }

  try {
    const res = await adminFetch('/api/content?type=brands', {
      method: method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(brandData)
    });

    if (res.ok) {
      showToast(isEdit ? 'Project updated on /portfolio!' : 'New project published to Featured Transformations!');
      closeBrandModal();
      await loadAdminBrands();
    } else {
      const err = await res.json();
      alert('Failed to save project: ' + (err.error || res.statusText));
    }
  } catch (err) {
    console.error('Error saving brand:', err);
    alert('Error saving project: ' + err.message);
  } finally {
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save Project';
    }
  }
}

async function deleteCurrentBrand() {
  const idInput = document.getElementById('brand-edit-id');
  const brandId = idInput ? idInput.value.trim() : '';
  if (!brandId) return;
  await deleteBrandById(brandId);
  closeBrandModal();
}

async function deleteBrandById(brandId) {
  if (!confirm('Are you sure you want to remove this brand from the portfolio showcase?')) {
    return;
  }

  try {
    const res = await adminFetch(`/api/content?type=brands&id=${encodeURIComponent(brandId)}`, {
      method: 'DELETE'
    });

    if (res.ok) {
      showToast('Brand removed from portfolio');
      await loadAdminBrands();
    } else {
      alert('Failed to delete brand.');
    }
  } catch (err) {
    console.error('Error deleting brand:', err);
    alert('Error deleting brand: ' + err.message);
  }
}

// Window global exports for Portfolio Brands CMS
window.loadAdminBrands = loadAdminBrands;
window.renderAdminBrands = renderAdminBrands;
window.openBrandModal = openBrandModal;
window.closeBrandModal = closeBrandModal;
window.saveBrand = saveBrand;
window.deleteCurrentBrand = deleteCurrentBrand;
window.deleteBrandById = deleteBrandById;

/* ==========================================================================
   PASSWORD MANAGEMENT
   ========================================================================== */
function updateAdminPassword() {
  const currentInput = document.getElementById('admin-current-password');
  const newInput = document.getElementById('admin-new-password');
  const alertEl = document.getElementById('password-change-alert');

  if (currentInput) currentInput.value = '';
  if (newInput) newInput.value = '';
  localStorage.removeItem('vyaaptam_admin_passcode');

  if (alertEl) {
    alertEl.className = 'p-3 rounded-xl text-xs font-medium bg-amber-100 text-amber-900 border border-amber-200 block leading-relaxed';
    alertEl.innerHTML =
      '🔐 <strong>Server-Side Security Active:</strong> Admin passwords are never stored in the browser. To change your login password safely, update the <code>ADMIN_PASSCODE</code> variable in <strong>Hostinger hPanel → Environment variables</strong> and restart the application.';
  }
}

window.updateAdminPassword = updateAdminPassword;

