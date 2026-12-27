/**
 * Vyaaptam Client Interactivity Engine
 * Lightweight, production-grade DOM controller for navigation, tabs, accordions,
 * testimonials, search filtering, and AJAX form submissions.
 * Preserves 100% of existing CSS styling, animations, and design tokens.
 */
const VYAAPTAM_FORM_LOADED_AT = Date.now();
document.addEventListener('DOMContentLoaded', () => {
  initImageFallbacks();
  initMobileNav();
  initAccordions();
  initHomePracticeTabs();
  initTestimonialSlider();
  initServiceDirectoryFilters();
  initBlogDirectoryFilters();
  initForms();
  initDynamicSeoSync();
  initDynamicSettingsSync();
  initAnimatedBrandIcon();
  initAboutTeamSection();
  initSmartBlogLeadPopup();
  initAnalytics();
  initMonkeyMascotCursor();
  initThemeController();
  initServicesMegaDropdown();
  initPortfolioBrandsSync();
  initConsentCompliance();
  initLegalFooterLinks();
  initWebMcpTools();
  initFooterContrast();
});

function escapeClientHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeClientUrl(raw, fallback = '#') {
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

/* ==========================================================================
   0. IMAGE FALLBACK CONTROLLER (Ensures images load locally & in production)
   ========================================================================== */
function initImageFallbacks() {
  const images = document.querySelectorAll('img[src*="/.netlify/images"]');
  images.forEach(img => {
    img.addEventListener('error', () => {
      try {
        const srcAttr = img.getAttribute('src') || '';
        const match = srcAttr.match(/url=([^&]+)/);
        if (match && match[1]) {
          const directUrl = decodeURIComponent(match[1]);
          // Try webp first, then direct url
          const webpUrl = directUrl.replace(/\.(png|jpg|jpeg)$/i, '.webp');
          img.removeAttribute('srcset');
          img.src = webpUrl;
        }
      } catch (e) {}
    });
  });
}

/* ==========================================================================
   1. MOBILE NAVIGATION
   ========================================================================== */
function initMobileNav() {
  const toggleBtn = document.querySelector('button[aria-controls="mobile-nav"]');
  const mobileNav = document.getElementById('mobile-nav');
  if (!toggleBtn || !mobileNav) return;

  // Crucial: Move mobileNav to document.body so header's backdrop-filter does not trap fixed positioning
  if (mobileNav.parentElement !== document.body) {
    document.body.appendChild(mobileNav);
  }

  // Hamburger and Close SVG icons
  const HAMBURGER_SVG = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h10"></path></svg>`;
  const CLOSE_SVG = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"></path></svg>`;

  // Guarantee Portfolio & Career exist in mobile navigation
  const mobileUl = mobileNav.querySelector('ul');
  if (mobileUl) {
    if (!mobileUl.querySelector('a[href="/portfolio"]')) {
      const servicesLi = mobileUl.querySelector('a[href="/services"]')?.closest('li');
      const portLi = document.createElement('li');
      portLi.innerHTML = '<a class="flex items-center justify-between border-b border-line py-3.5 font-display text-2xl font-semibold" href="/portfolio">Portfolio</a>';
      if (servicesLi) servicesLi.after(portLi);
      else mobileUl.appendChild(portLi);
    }
    if (!mobileUl.querySelector('a[href="/career"]')) {
      const contactLi = mobileUl.querySelector('a[href="/contact"]')?.closest('li');
      const careerLi = document.createElement('li');
      careerLi.innerHTML = '<a class="flex items-center justify-between border-b border-line py-3.5 font-display text-2xl font-semibold" href="/career">Career</a>';
      if (contactLi) contactLi.before(careerLi);
      else mobileUl.appendChild(careerLi);
    }
  }

  function updateNavPosition() {
    const header = document.querySelector('header');
    if (header) {
      const rect = header.getBoundingClientRect();
      const bottom = Math.max(0, rect.bottom);
      mobileNav.style.top = `${bottom}px`;
      mobileNav.style.height = `calc(100dvh - ${bottom}px)`;
    }
  }

  function toggleMenu(open) {
    const isExpanded = open !== undefined ? open : toggleBtn.getAttribute('aria-expanded') !== 'true';
    toggleBtn.setAttribute('aria-expanded', String(isExpanded));

    if (isExpanded) {
      updateNavPosition();
      toggleBtn.innerHTML = CLOSE_SVG;
      toggleBtn.setAttribute('aria-label', 'Close menu');
      mobileNav.classList.remove('invisible', '-translate-y-3', 'opacity-0');
      mobileNav.classList.add('visible', 'translate-y-0', 'opacity-100');
      document.body.style.overflow = 'hidden';
      document.documentElement.style.overflow = 'hidden';
    } else {
      toggleBtn.innerHTML = HAMBURGER_SVG;
      toggleBtn.setAttribute('aria-label', 'Open menu');
      mobileNav.classList.add('invisible', '-translate-y-3', 'opacity-0');
      mobileNav.classList.remove('visible', 'translate-y-0', 'opacity-100');
      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
    }
  }

  toggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMenu();
  });

  // Re-calculate position on viewport resize or orientation change
  window.addEventListener('resize', () => {
    if (toggleBtn.getAttribute('aria-expanded') === 'true') {
      updateNavPosition();
    }
  });

  // Close when clicking nav links (except accordion button)
  mobileNav.querySelectorAll('a').forEach(link => {
    link.addEventListener('click', () => {
      toggleMenu(false);
    });
  });

  // Close on Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && toggleBtn.getAttribute('aria-expanded') === 'true') {
      toggleMenu(false);
    }
  });
}

/* ==========================================================================
   2. FAQ ACCORDIONS (Contact & Service Detail Pages)
   ========================================================================== */
function initAccordions() {
  const accordionButtons = document.querySelectorAll('button[aria-expanded]');
  if (!accordionButtons.length) return;

  accordionButtons.forEach(btn => {
    // Only target FAQ buttons inside list items
    const li = btn.closest('li');
    if (!li) return;
    const content = li.querySelector('.grid.transition-all');
    if (!content) return;

    btn.addEventListener('click', () => {
      const isExpanded = btn.getAttribute('aria-expanded') === 'true';
      const newStatus = !isExpanded;

      // Close siblings if inside a single-select FAQ container
      const parentUl = li.closest('ul');
      if (parentUl) {
        parentUl.querySelectorAll('li').forEach(otherLi => {
          if (otherLi === li) return;
          const otherBtn = otherLi.querySelector('button[aria-expanded]');
          const otherContent = otherLi.querySelector('.grid.transition-all');
          const otherIcon = otherLi.querySelector('span.grid.size-9');
          if (otherBtn) otherBtn.setAttribute('aria-expanded', 'false');
          if (otherContent) {
            otherContent.classList.remove('grid-rows-[1fr]', 'pb-6');
            otherContent.classList.add('grid-rows-[0fr]');
          }
          if (otherIcon) {
            otherIcon.classList.remove('rotate-45', 'border-ink', 'bg-ink', 'text-paper');
          }
        });
      }

      // Toggle current
      btn.setAttribute('aria-expanded', String(newStatus));
      const icon = btn.querySelector('span.grid.size-9');

      if (newStatus) {
        content.classList.remove('grid-rows-[0fr]');
        content.classList.add('grid-rows-[1fr]', 'pb-6');
        if (icon) {
          icon.classList.add('rotate-45', 'border-ink', 'bg-ink', 'text-paper');
        }
      } else {
        content.classList.remove('grid-rows-[1fr]', 'pb-6');
        content.classList.add('grid-rows-[0fr]');
        if (icon) {
          icon.classList.remove('rotate-45', 'border-ink', 'bg-ink', 'text-paper');
        }
      }
    });
  });
}

/* ==========================================================================
   3. HOMEPAGE SERVICE PRACTICE TABS
   ========================================================================== */
function initHomePracticeTabs() {
  const tablist = document.querySelector('div[role="tablist"][aria-label="Service practices"]');
  if (!tablist) return;

  const tabs = tablist.querySelectorAll('button[role="tab"]');
  const panel = document.querySelector('div[role="tabpanel"]');
  if (!tabs.length || !panel) return;

  const practiceData = {
    0: {
      id: 'marketing',
      title: 'Digital Marketing',
      desc: 'SEO, social media, ads, content and memes that put your brand in front of the people who actually buy.',
      btnText: 'See all marketing services',
      btnHref: '/services#marketing',
      services: [
        { name: 'Search Engine Optimisation', desc: 'Rank for the searches your customers type every day.', href: '/services/seo' },
        { name: 'Social Media Marketing', desc: 'A feed people follow — and a page that sells.', href: '/services/social-media-marketing' },
        { name: 'PPC & Performance Ads', desc: 'Google and Meta ads measured in leads, not likes.', href: '/services/performance-marketing' },
        { name: 'Branding & Identity', desc: 'A name, look and voice people remember.', href: '/services/branding' },
        { name: 'Meme Marketing', desc: 'Ride the trend while it is still trending.', href: '/services/meme-marketing' },
        { name: 'Content & Email Marketing', desc: 'Words that rank, nurture and convert.', href: '/services/content-marketing' }
      ]
    },
    1: {
      id: 'web',
      title: 'Web & App Development',
      desc: 'Fast, secure websites, Shopify stores and custom applications built to convert visitors into paying clients.',
      btnText: 'See all web & app services',
      btnHref: '/services#web',
      services: [
        { name: 'WordPress Websites', desc: 'Business websites you can edit yourself.', href: '/services/wordpress-development' },
        { name: 'Shopify Store Setup', desc: 'Start selling online in weeks, not months.', href: '/services/shopify-store' },
        { name: 'Custom Web Development', desc: 'Portals, dashboards and web apps built around your workflow.', href: '/services/custom-web-development' },
        { name: 'Mobile App Development', desc: 'Android and iOS apps your customers keep.', href: '/services/mobile-app-development' }
      ]
    },
    2: {
      id: 'legal',
      title: 'Legal & Compliance',
      desc: 'Company registrations, GST returns, licences and trademarks handled by professionals with zero guesswork.',
      btnText: 'See all legal services',
      btnHref: '/services#legal',
      services: [
        { name: 'GST & ITR Filing', desc: 'Registrations and returns filed on time, every time.', href: '/services/gst-itr' },
        { name: 'Company Registration', desc: 'Private Limited, LLP, OPC or partnership — set up right.', href: '/services/company-registration' },
        { name: 'NGO & Society Registration', desc: 'Trust, Society and Section 8 registrations.', href: '/services/ngo-registration' },
        { name: 'Trademark, ISO & Logo Protection', desc: 'Protect the brand you are building.', href: '/services/trademark-iso' },
        { name: 'PAN, TAN, DSC, FSSAI & MSME', desc: 'The licences and IDs every business needs.', href: '/services/business-licences' }
      ]
    }
  };

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => {
      // Update tab active classes
      tabs.forEach(t => {
        t.setAttribute('aria-selected', 'false');
        t.className = 'flex shrink-0 items-center gap-2.5 rounded-full border px-5 py-3 text-sm font-semibold transition border-line bg-white text-ink/75 hover:border-ink/30';
      });
      tab.setAttribute('aria-selected', 'true');
      tab.className = 'flex shrink-0 items-center gap-2.5 rounded-full border px-5 py-3 text-sm font-semibold transition border-ink bg-ink text-paper';

      const data = practiceData[index];
      if (!data) return;

      // Update highlighted card
      const titleEl = panel.querySelector('h3');
      const descEl = panel.querySelector('p.text-white\\/85, p.text-white');
      const ctaEl = panel.querySelector('a.inline-flex');
      if (titleEl) titleEl.textContent = data.title;
      if (descEl) descEl.textContent = data.desc;
      if (ctaEl) {
        ctaEl.href = data.btnHref;
        ctaEl.innerHTML = `${data.btnText} <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"></path></svg>`;
      }

      // Update services list
      const ulEl = panel.querySelector('ul');
      if (ulEl) {
        ulEl.innerHTML = data.services.map(s => `
          <li>
            <a class="group card flex h-full items-start justify-between gap-4 p-6 transition hover:border-ink/30 hover:bg-sand/40" href="${s.href}">
              <div>
                <h4 class="text-lg font-semibold">${s.name}</h4>
                <p class="mt-1.5 text-sm leading-relaxed text-muted">${s.desc}</p>
              </div>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" class="mt-1 shrink-0 text-muted transition group-hover:rotate-45 group-hover:text-magenta">
                <path d="M7 17 17 7M8 7h9v9"></path>
              </svg>
            </a>
          </li>
        `).join('');
      }
    });
  });
}

/* ==========================================================================
   4. TESTIMONIAL SLIDER
   ========================================================================== */
function initTestimonialSlider() {
  const prevBtn = document.querySelector('button[aria-label="Previous testimonial"]');
  const nextBtn = document.querySelector('button[aria-label="Next testimonial"]');
  const counterEl = prevBtn?.parentElement?.querySelector('span.tabular-nums');
  const figureEl = document.querySelector('figure[aria-live="polite"]');
  if (!prevBtn || !nextBtn || !figureEl) return;

  const testimonials = [
    {
      quote: "Our student visa inquiries grew by +380% after Vyaaptam revamped our local search dominance and study abroad funnel. Genuine growth team that delivers what they promise.",
      name: "Admissions & Counseling Lead",
      company: "GI Education Overseas (gieducationoverseas.com)"
    },
    {
      quote: "Vyaaptam engineered our high-speed student verification portal handling over 10,000+ certifications with zero downtime and sub-second performance.",
      name: "Academic Directorate",
      company: "IICT India (iict-india.org)"
    },
    {
      quote: "For our corporate legal practice, brand authority and high-ticket trust are vital. Vyaaptam built a digital presence that reflects our stature.",
      name: "Senior Partner",
      company: "The Mendes Legal (themendeslegal.com)"
    },
    {
      quote: "From viral pop-culture meme campaigns to rapid Google News indexing, Vyaaptam drove our monthly readership past 3.2 Million. Exceptional momentum.",
      name: "Managing Editor",
      company: "Filmy Chaupal (filmychaupal.com)"
    },
    {
      quote: "Our Hindi digital journalism platform needed ultra-fast loading and Google Discover ranking. Vyaaptam engineered a high-RPM portal serving 4.5M+ readers.",
      name: "Editor-in-Chief",
      company: "Khabar Khojo (khabarkhojo.com)"
    },
    {
      quote: "Our leadership coaching cohorts consistently achieve 5.6x ROAS through Vyaaptam's paid Meta and Google funnels combined with automated WhatsApp qualification.",
      name: "Program Founder",
      company: "Winners Win (winnerswin.in)"
    }
  ];

  let currentIndex = 0;
  let timer = null;

  function render(index) {
    currentIndex = (index + testimonials.length) % testimonials.length;
    const t = testimonials[currentIndex];

    const quoteEl = figureEl.querySelector('blockquote');
    const nameEl = figureEl.querySelector('figcaption span.font-semibold');
    const compEl = figureEl.querySelector('figcaption span.text-muted');

    if (quoteEl) quoteEl.textContent = `“${t.quote}”`;
    if (nameEl) nameEl.textContent = t.name;
    if (compEl) compEl.textContent = t.company;

    if (counterEl) {
      counterEl.textContent = `${String(currentIndex + 1).padStart(2, '0')} / ${String(testimonials.length).padStart(2, '0')}`;
    }
  }

  function startAutoPlay() {
    stopAutoPlay();
    timer = setInterval(() => render(currentIndex + 1), 7000);
  }

  function stopAutoPlay() {
    if (timer) clearInterval(timer);
  }

  prevBtn.addEventListener('click', () => {
    render(currentIndex - 1);
    startAutoPlay();
  });

  nextBtn.addEventListener('click', () => {
    render(currentIndex + 1);
    startAutoPlay();
  });

  figureEl.closest('section')?.addEventListener('mouseenter', stopAutoPlay);
  figureEl.closest('section')?.addEventListener('mouseleave', startAutoPlay);

  startAutoPlay();
}

/* ==========================================================================
   5. SERVICES DIRECTORY CATEGORY & SEARCH FILTER
   ========================================================================== */
function initServiceDirectoryFilters() {
  const tablist = document.querySelector('div[role="tablist"][aria-label="Filter by practice"]');
  const searchInput = document.querySelector('input[type="search"][placeholder*="GST"]');
  const serviceCards = document.querySelectorAll('section.container-x.py-14 div.grid a.card');
  if (!serviceCards.length) return;

  let currentCategory = 'all';
  let searchQuery = '';

  function filterCards() {
    serviceCards.forEach(card => {
      const title = card.querySelector('h3')?.textContent.toLowerCase() || '';
      const summary = card.querySelector('p')?.textContent.toLowerCase() || '';
      const tag = card.querySelector('span.rounded-full')?.textContent.trim() || '';

      let matchesCategory = true;
      if (currentCategory === 'marketing') matchesCategory = tag.includes('Marketing');
      else if (currentCategory === 'web') matchesCategory = tag.includes('Web & App');
      else if (currentCategory === 'legal') matchesCategory = tag.includes('Legal');

      const matchesSearch = !searchQuery || title.includes(searchQuery) || summary.includes(searchQuery);

      if (matchesCategory && matchesSearch) {
        card.style.display = '';
      } else {
        card.style.display = 'none';
      }
    });
  }

  if (tablist) {
    const tabs = tablist.querySelectorAll('button[role="tab"]');
    const categories = ['all', 'marketing', 'web', 'legal'];

    tabs.forEach((tab, idx) => {
      tab.addEventListener('click', () => {
        tabs.forEach(t => {
          t.setAttribute('aria-selected', 'false');
          t.className = 'flex shrink-0 items-center gap-2 rounded-full border px-4 py-2.5 text-sm font-semibold transition border-line bg-white text-ink/75 hover:border-ink/30';
          const badge = t.querySelector('span');
          if (badge) badge.className = 'rounded-full px-2 py-0.5 text-xs bg-sand text-muted';
        });

        tab.setAttribute('aria-selected', 'true');
        tab.className = 'flex shrink-0 items-center gap-2 rounded-full border px-4 py-2.5 text-sm font-semibold transition border-ink bg-ink text-paper';
        const activeBadge = tab.querySelector('span');
        if (activeBadge) activeBadge.className = 'rounded-full px-2 py-0.5 text-xs bg-white/15';

        currentCategory = categories[idx] || 'all';
        filterCards();
      });
    });

    // Check URL hash (#marketing, #web, #legal) or legacy query parameters
    const urlParams = new URLSearchParams(window.location.search);
    const hashPillar = (window.location.hash || '').replace(/^#/, '').toLowerCase();
    const pillarParam = urlParams.get('pillar') || hashPillar;
    if (pillarParam) {
      const targetIdx = categories.indexOf(pillarParam.toLowerCase());
      if (targetIdx !== -1 && tabs[targetIdx]) {
        tabs[targetIdx].click();
      }
    }
  }

  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      searchQuery = e.target.value.toLowerCase().trim();
      filterCards();
    });
  }
}

/* ==========================================================================
   6. BLOG DIRECTORY FILTERS & SEARCH
   ========================================================================== */
function initBlogDirectoryFilters() {
  const tablist = document.querySelector('div[role="tablist"][aria-label="Filter by topic"]');
  const searchInput = document.querySelector('input[type="search"][placeholder*="articles"]');
  const articleCards = document.querySelectorAll('main a.group.flex.flex-col');
  if (!articleCards.length) return;

  let currentCategory = 'all';
  let searchQuery = '';

  function filterArticles() {
    articleCards.forEach(card => {
      const title = card.querySelector('h3')?.textContent.toLowerCase() || '';
      const summary = card.querySelector('p')?.textContent.toLowerCase() || '';
      const cat = card.querySelector('span.text-magenta')?.textContent.toLowerCase() || '';

      const matchesCat = currentCategory === 'all' || cat.includes(currentCategory);
      const matchesSearch = !searchQuery || title.includes(searchQuery) || summary.includes(searchQuery);

      card.style.display = (matchesCat && matchesSearch) ? '' : 'none';
    });
  }

  if (tablist) {
    const tabs = tablist.querySelectorAll('button[role="tab"]');
    tabs.forEach(tab => {
      tab.addEventListener('click', () => {
        tabs.forEach(t => {
          t.setAttribute('aria-selected', 'false');
          t.className = 'shrink-0 rounded-full border px-4 py-2.5 text-sm font-semibold transition border-line bg-white text-ink/75 hover:border-ink/30';
        });
        tab.setAttribute('aria-selected', 'true');
        tab.className = 'shrink-0 rounded-full border px-4 py-2.5 text-sm font-semibold transition border-ink bg-ink text-paper';

        currentCategory = tab.textContent.trim().toLowerCase();
        filterArticles();
      });
    });
  }

  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      searchQuery = e.target.value.toLowerCase().trim();
      filterArticles();
    });
  }
}

/* ==========================================================================
   7. FORM SUBMISSIONS (Direct to Serverless /api/leads)
   ========================================================================== */
function ensureContactFormConsent(form) {
  if (!form || form.querySelector('input[name="consent_accepted"]')) return;
  const wrapper = document.createElement('div');
  wrapper.className = 'sm:col-span-2 pt-1';
  wrapper.innerHTML = `
    <label class="flex items-start gap-2.5 text-xs leading-relaxed text-muted cursor-pointer">
      <input type="checkbox" name="consent_accepted" required class="mt-0.5 size-4 rounded border-line accent-brand shrink-0"/>
      <span>I agree to Vyaaptam’s <a href="/privacy-policy" class="text-brand underline hover:text-ink">Privacy Policy (DPDP &amp; GDPR)</a>, <a href="/terms" class="text-brand underline hover:text-ink">Terms</a>, and <a href="/eula" class="text-brand underline hover:text-ink">EULA</a>, and consent to be contacted regarding this enquiry.</span>
    </label>
  `;
  const fieldset = form.querySelector('fieldset');
  const submitBtn = form.querySelector('button[type="submit"]');
  if (fieldset && !fieldset.contains(submitBtn)) {
    fieldset.appendChild(wrapper);
  } else if (submitBtn && submitBtn.parentNode) {
    submitBtn.parentNode.insertBefore(wrapper, submitBtn);
  } else {
    form.appendChild(wrapper);
  }
}

function initForms() {
  const forms = document.querySelectorAll('form[name="contact"]');
  if (!forms.length) return;

  // CRO: Pre-fill service dropdown if ?service= query parameter is present
  let prefillService = '';
  try {
    prefillService = new URLSearchParams(window.location.search).get('service') || '';
  } catch (e) {}

  forms.forEach(form => {
    if (!form.hasAttribute('toolname')) {
      form.setAttribute('toolname', 'book_vyaaptam_strategy_call');
      form.setAttribute('tooldescription', 'Submit a business growth, SEO, web development, or statutory compliance enquiry to Vyaaptam (requires DPDP consent).');
    }
    ensureContactFormConsent(form);

    if (prefillService) {
      const sel = form.querySelector('select[name="service"]');
      if (sel) {
        const match = Array.from(sel.options).find(o => o.value.toLowerCase().includes(prefillService.toLowerCase()));
        if (match) sel.value = match.value;
      }
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();

      const consentCheckbox = form.querySelector('input[name="consent_accepted"]');
      if (consentCheckbox && !consentCheckbox.checked) {
        consentCheckbox.focus();
        consentCheckbox.reportValidity();
        return;
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      const originalBtnHTML = submitBtn ? submitBtn.innerHTML : 'Send enquiry';
      const fieldset = form.querySelector('fieldset');

      // Check honeypot
      const botField = form.querySelector('input[name="bot-field"]')?.value;
      if (botField) {
        console.warn('Bot detected via honeypot.');
        return;
      }

      // Collect data with stored UTM marketing parameters
      const utmData = getStoredUtmParams();

      const formData = new FormData(form);
      const payload = {
        name: formData.get('name'),
        company: formData.get('company') || '',
        email: formData.get('email'),
        phone: formData.get('phone'),
        service: formData.get('service') || '',
        budget: formData.get('budget') || '',
        message: formData.get('message'),
        consent_accepted: consentCheckbox ? consentCheckbox.checked : true,
        consent_version: 'dpdp-gdpr-2026.12',
        consent_timestamp: new Date().toISOString(),
        source_page: window.location.pathname,
        form_loaded_at: VYAAPTAM_FORM_LOADED_AT,
        utm_source: utmData.utm_source || '',
        utm_medium: utmData.utm_medium || '',
        utm_campaign: utmData.utm_campaign || '',
        utm_content: utmData.utm_content || '',
        utm_term: utmData.utm_term || '',
        gclid: utmData.gclid || '',
        fbclid: utmData.fbclid || ''
      };

      // Set Loading State
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = `Sending enquiry… <svg class="inline animate-spin ml-1" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10" stroke-opacity="0.25"></circle><path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor"></path></svg>`;
      }
      if (fieldset) fieldset.disabled = true;

      // Remove existing alerts
      form.parentElement.querySelectorAll('.lead-alert').forEach(el => el.remove());

      try {
        const response = await fetch('/api/leads', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        const result = await response.json();

        if (response.ok && result.success) {
          // Track Conversion Event across GA4 / GTM / Meta Pixel / Clarity (zero PII)
          const numericLeadValue = parseBudgetToInr(payload.budget);
          const gaFormName = form.getAttribute('name') || 'contact';
          const gaService = getAllowlistedServiceParam();
          trackMarketingEvent(
            'generate_lead',
            {
              form_name: gaFormName,
              service: gaService,
              service_category: payload.service || 'General Consultation',
              budget_tier: payload.budget || 'Unspecified',
              lead_source_page: payload.source_page,
              utm_source: payload.utm_source || '(direct)',
              utm_medium: payload.utm_medium || '(none)',
              utm_campaign: payload.utm_campaign || '',
              value: numericLeadValue,
              currency: 'INR'
            },
            {
              method: 'track',
              name: 'Lead',
              params: {
                content_category: payload.service || 'General',
                content_name: 'Contact Form Submission',
                value: numericLeadValue,
                currency: 'INR'
              }
            },
            { key: 'lead_converted', val: payload.service || 'General' }
          );
          // Success View matching original website styling (+ instant download button if form has data-download-url)
          const downloadUrl = form.getAttribute('data-download-url');
          const downloadLabel = form.getAttribute('data-download-label') || 'Download Free Template (.xlsx) ⬇';
          const successContainer = document.createElement('div');
          successContainer.setAttribute('role', 'status');
          successContainer.className = 'lead-alert card flex flex-col items-start gap-4 p-8 sm:p-10 animate-rise';
          successContainer.innerHTML = `
            <span class="grid size-14 place-items-center rounded-full bg-brand text-white shadow-lg">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="20 6 9 17 4 12"></polyline>
              </svg>
            </span>
            <h3 class="text-2xl font-semibold">${downloadUrl ? 'Unlocked! Your download is ready.' : 'Thank you — we have your enquiry.'}</h3>
            <p class="text-muted leading-relaxed">
              ${downloadUrl
                ? 'Click below to save your 2027 Excel workbook (licensed under Vyaaptam EULA for internal business use). You can also lock in your free 15-minute strategy slot right now.'
                : 'A strategist will call or WhatsApp you within 24 hours on working days—or you can pick your preferred 15-minute slot directly on our calendar now.'}
            </p>
            <div class="flex flex-wrap items-center gap-3">
              ${downloadUrl ? `<a href="${downloadUrl}" download class="btn-brand px-6 py-3 text-sm font-semibold">${downloadLabel}</a>` : ''}
              <a href="https://cal.com/vyaaptam/15min" target="_blank" rel="noopener noreferrer" class="${downloadUrl ? 'btn-ghost px-5 py-3 text-sm font-semibold' : 'btn-brand px-6 py-3 text-sm font-semibold'}">Book 15-Min Strategy Call ↗</a>
            </div>
            <button type="button" class="reset-enquiry-btn text-sm font-semibold text-violet underline underline-offset-4 hover:text-ink transition">
              Send another enquiry
            </button>
          `;

          form.style.display = 'none';
          form.parentNode.insertBefore(successContainer, form.nextSibling);

          successContainer.querySelector('.reset-enquiry-btn').addEventListener('click', () => {
            form.reset();
            if (fieldset) fieldset.disabled = false;
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.innerHTML = originalBtnHTML;
            }
            successContainer.remove();
            form.style.display = '';
          });
        } else {
          const valErr = new Error(result.error || 'Server rejected submission');
          valErr.isValidation = response.status === 400 || response.status === 429;
          throw valErr;
        }
      } catch (err) {
        console.error('Submission error:', err);
        const errorAlert = document.createElement('p');
        errorAlert.setAttribute('role', 'alert');
        errorAlert.className = 'lead-alert mt-4 rounded-xl bg-orange-soft px-4 py-3 text-sm text-ink border border-orange/30';
        errorAlert.textContent = err.isValidation
          ? err.message
          : "We couldn't send that just now. Your details are preserved — please try again, or call us directly at +91 63967 16516.";

        form.appendChild(errorAlert);

        if (fieldset) fieldset.disabled = false;
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = originalBtnHTML;
        }
      }
    });
  });
}

/* ==========================================================================
   7. DYNAMIC SEO, CANONICAL & SOCIAL METADATA SYNC (SPA-Ready)
   ========================================================================== */
async function initDynamicSeoSync() {
  try {
    let route = window.location.pathname;
    if (route.endsWith('.html')) route = route.replace(/\.html$/, '');
    if (route.endsWith('/') && route.length > 1) route = route.slice(0, -1);
    if (!route || route === '/index') route = '/';

    const fullCanonical = 'https://vyaaptam.com' + (route === '/' ? '/' : route);

    // Dynamic Canonical & OG URL Sync
    let canonLink = document.querySelector('link[rel="canonical"]');
    if (!canonLink) {
      canonLink = document.createElement('link');
      canonLink.rel = 'canonical';
      document.head.appendChild(canonLink);
    }
    canonLink.href = fullCanonical;

    let ogUrl = document.querySelector('meta[property="og:url"]');
    if (!ogUrl) {
      ogUrl = document.createElement('meta');
      ogUrl.setAttribute('property', 'og:url');
      document.head.appendChild(ogUrl);
    }
    ogUrl.content = fullCanonical;

    // Fetch dynamic SEO overrides if configured in backend/CMS
    const res = await fetch(`/api/content?type=seo&route=${encodeURIComponent(route)}`);
    if (res.ok) {
      const data = await res.json();
      if (data && data.item) {
        const item = data.item;
        if (item.meta_title) {
          document.title = item.meta_title;
          
          let ogTitle = document.querySelector('meta[property="og:title"]');
          if (ogTitle) ogTitle.content = item.meta_title;

          let twTitle = document.querySelector('meta[name="twitter:title"]');
          if (twTitle) twTitle.content = item.meta_title;
        }

        if (item.meta_description) {
          let metaDesc = document.querySelector('meta[name="description"]');
          if (!metaDesc) {
            metaDesc = document.createElement('meta');
            metaDesc.name = 'description';
            document.head.appendChild(metaDesc);
          }
          metaDesc.content = item.meta_description;

          let ogDesc = document.querySelector('meta[property="og:description"]');
          if (ogDesc) ogDesc.content = item.meta_description;

          let twDesc = document.querySelector('meta[name="twitter:description"]');
          if (twDesc) twDesc.content = item.meta_description;
        }

        if (item.og_image) {
          let ogImg = document.querySelector('meta[property="og:image"]');
          if (ogImg) ogImg.content = item.og_image;

          let twImg = document.querySelector('meta[name="twitter:image"]');
          if (twImg) twImg.content = item.og_image;
        }
      }
    }
  } catch (err) {
    // Graceful offline fallback
  }
}

// Attach SPA route change listeners (popstate and pushState/replaceState interception)
if (typeof window !== 'undefined' && !window.__vyaaptamSpaSeoHooked) {
  window.__vyaaptamSpaSeoHooked = true;
  window.addEventListener('popstate', () => initDynamicSeoSync());

  ['pushState', 'replaceState'].forEach(method => {
    const original = history[method];
    if (original) {
      history[method] = function(...args) {
        const result = original.apply(this, args);
        try {
          setTimeout(initDynamicSeoSync, 50);
        } catch (e) {}
        return result;
      };
    }
  });
}

/* ==========================================================================
   8. DYNAMIC AGENCY BRAND & SETTINGS SYNC
   ========================================================================== */
async function initDynamicSettingsSync() {
  try {
    const res = await fetch('/api/content?type=settings');
    if (!res.ok) return;

    const data = await res.json();
    const settings = data.item;
    if (!settings) return;

    // 1. Phone number sync
    if (settings.phone) {
      document.querySelectorAll('a[href^="tel:"]').forEach(el => {
        el.href = `tel:${encodeURIComponent(settings.phone)}`;
        if (el.textContent.includes('+91') || el.textContent.includes('63967')) {
          el.textContent = settings.phone;
        }
      });
    }

    // 2. Email sync
    if (settings.email) {
      document.querySelectorAll('a[href^="mailto:"]').forEach(el => {
        el.href = `mailto:${encodeURIComponent(settings.email)}`;
        if (el.textContent.includes('@vyaaptam.com') || el.textContent.includes('hello@')) {
          el.textContent = settings.email;
        }
      });
    }

    // 3. WhatsApp link sync
    if (settings.whatsapp) {
      const cleanWa = settings.whatsapp.replace(/[^0-9]/g, '');
      document.querySelectorAll('a[href*="wa.me"]').forEach(el => {
        el.href = `https://wa.me/${cleanWa}?text=Hello%20Vyaaptam,%20I%20would%20like%20to%20inquire%20about%20your%20services.`;
      });
    }

    // 4. Social links sync
    if (settings.social_linkedin) {
      document.querySelectorAll('a[href*="linkedin.com"]').forEach(el => {
        el.href = settings.social_linkedin;
      });
    }
    if (settings.social_instagram) {
      document.querySelectorAll('a[href*="instagram.com"]').forEach(el => {
        el.href = settings.social_instagram;
      });
    }
    if (settings.social_facebook) {
      document.querySelectorAll('a[href*="facebook.com"]').forEach(el => {
        el.href = settings.social_facebook;
      });
    }

    // 5. Dynamic Announcement Banner (Never show on Home page; never duplicate)
    const isHomePage = window.location.pathname === '/' || window.location.pathname === '/index.html' || window.location.pathname === '';
    const existingBanner = document.getElementById('vyaaptam-top-announcement') || document.getElementById('top-announcement-bar');

    if (isHomePage) {
      if (existingBanner) existingBanner.remove();
    } else if (settings.announcement_active && settings.announcement_text) {
      if (existingBanner) {
        existingBanner.id = 'vyaaptam-top-announcement';
        const span = existingBanner.querySelector('span');
        if (span) span.textContent = settings.announcement_text;
      } else {
        const banner = document.createElement('div');
        banner.id = 'vyaaptam-top-announcement';
        banner.style.cssText = 'width: 100%; background-color: #1b1533 !important; color: #ffffff !important; padding: 10px 16px; font-size: 13px; font-weight: 500; display: flex; align-items: center; justify-content: center; gap: 8px; border-bottom: 1px solid #2d2252; position: relative; z-index: 40;';
        banner.innerHTML = `
          <span style="color: #ffffff !important; font-weight: 500; display: inline-flex; align-items: center; gap: 6px;">${escapeClientHtml(settings.announcement_text)}</span>
          <a href="/contact" style="color: #ef7a2d !important; font-weight: 700; text-decoration: underline; text-underline-offset: 4px; margin-left: 6px; transition: color 0.2s;" onmouseover="this.style.color='#ffffff'" onmouseout="this.style.color='#ef7a2d'">
            Book Call ↗
          </a>
        `;
        document.body.prepend(banner);
      }
    } else if (existingBanner) {
      existingBanner.remove();
    }

    // 7. About page workspace & founder image sync
    if (settings.about_image) {
      const aboutImg = document.getElementById('about-workspace-image') || document.querySelector('img[src*="about.webp"]');
      if (aboutImg) {
        aboutImg.src = settings.about_image;
        aboutImg.srcset = settings.about_image;
      }
    }
    if (settings.about_founder_image) {
      const founderImg = document.getElementById('about-founder-image');
      if (founderImg) {
        founderImg.src = settings.about_founder_image;
        founderImg.srcset = settings.about_founder_image;
      }
    }
  } catch (err) {
    // Graceful offline fallback
  }
}

/* ==========================================================================
   11. ANIMATED BRAND ICON (Professional Floating Breathing Effect)
   ========================================================================== */
function initAnimatedBrandIcon() {
  const brandLogos = document.querySelectorAll('header img[alt*="Vyaaptam"]');
  brandLogos.forEach(logo => {
    logo.style.transition = 'transform 0.4s cubic-bezier(0.34, 1.56, 0.64, 1), filter 0.4s ease';
    logo.style.filter = 'drop-shadow(0 4px 10px rgba(107, 54, 200, 0.12))';
    logo.addEventListener('mouseenter', () => {
      logo.style.transform = 'translateY(-2px) scale(1.03)';
      logo.style.filter = 'drop-shadow(0 8px 18px rgba(239, 122, 45, 0.25))';
    });
    logo.addEventListener('mouseleave', () => {
      logo.style.transform = 'translateY(0) scale(1)';
      logo.style.filter = 'drop-shadow(0 4px 10px rgba(107, 54, 200, 0.12))';
    });
  });
}

/* ==========================================================================
   12. INTERACTIVE ABOUT PAGE TEAM (Face Reveal on Click)
   ========================================================================== */
async function initAboutTeamSection() {
  const grid = document.getElementById('team-cards-grid');
  if (!grid) return;

  const getPracticeTag = (role = '') => {
    const r = role.toLowerCase();
    if (r.includes('founder') || r.includes('growth')) return { label: 'Strategy & Growth', bg: 'rgba(107,54,200,0.12)', color: '#6b36c8' };
    if (r.includes('developer') || r.includes('tech') || r.includes('engineer')) return { label: 'Web & App Engineering', bg: 'rgba(14,165,233,0.12)', color: '#0284c7' };
    if (r.includes('seo')) return { label: 'Search & Organic', bg: 'rgba(16,185,129,0.12)', color: '#059669' };
    if (r.includes('tax') || r.includes('financial') || r.includes('legal')) return { label: 'GST & Compliance', bg: 'rgba(239,122,45,0.14)', color: '#d96216' };
    return { label: 'Performance & Data', bg: 'rgba(194,45,134,0.12)', color: '#c22d86' };
  };

  try {
    const res = await fetch('/api/content?type=team');
    let team = [];
    if (res.ok) {
      const data = await res.json();
      team = data.items || [];
    }

    if (!team.length) {
      team = [
        { id: '1', name: 'Sanchit Khandelwal', role: 'Founder & Growth Strategist', initials: 'SK', bio: '8+ years in digital training & marketing. Trained 10,000+ professionals across India and built Vyaaptam to serve growing businesses.', image: '/img/team/sanchit-khandelwal.webp?v=20261207', linkedin: 'https://www.linkedin.com/company/vyaaptam/' },
        { id: '2', name: 'Aadil Ahmed', role: 'Sr. Full-Stack Developer', initials: 'AA', bio: 'Architect of high-performance web systems, custom apps, and secure e-commerce portals.', image: '', linkedin: 'https://www.linkedin.com/company/vyaaptam/' },
        { id: '3', name: 'Nidhi Patel', role: 'SEO & Performance Lead', initials: 'NP', bio: 'Specialized in Google Maps ranking 3-packs, data-driven SEO, and organic traffic growth.', image: '', linkedin: 'https://www.linkedin.com/company/vyaaptam/' },
        { id: '4', name: 'Surbhi Khandelwal', role: 'Senior Financial & Tax Consultant', initials: 'SK', bio: 'Expert in corporate compliance, GST/ITR statutory audits, and company incorporation.', image: '', linkedin: 'https://www.linkedin.com/company/vyaaptam/' },
        { id: '5', name: 'Ajeet Kumar', role: 'Data Scientist & Media Buyer', initials: 'AK', bio: 'Meta & Google Ads performance specialist focused on high ROAS and conversion optimization.', image: '', linkedin: 'https://www.linkedin.com/company/vyaaptam/' }
      ];
    }

    const memberCardsHtml = team.map(m => {
      const tag = getPracticeTag(m.role || '');
      const initials = escapeClientHtml((m.initials || 'VK').toUpperCase());
      const safeName = escapeClientHtml(m.name);
      const safeRole = escapeClientHtml(m.role);
      const safeBio = escapeClientHtml(m.bio || 'Core growth strategist driving measurable client ROI at Vyaaptam.');
      const safeImg = sanitizeClientUrl(m.image, '');
      const safeLinkedin = escapeClientHtml(sanitizeClientUrl(m.linkedin, 'https://www.linkedin.com/company/vyaaptam/'));

      const visualHeader = safeImg ? `
        <div class="relative w-full aspect-[4/3] overflow-hidden rounded-2xl bg-ink/5 border border-line/70">
          <img src="${escapeClientHtml(safeImg)}" alt="${safeName} — ${safeRole}" loading="lazy" class="w-full h-full object-cover object-top transition-transform duration-700 group-hover:scale-105" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';"/>
          <div style="display:none;background:linear-gradient(135deg,#1b1533 0%,#2d1e59 55%,#431d4c 100%);" class="w-full h-full items-center justify-center flex-col gap-2">
            <span class="grid size-16 place-items-center rounded-full text-xl font-bold text-white shadow-lg" style="background:linear-gradient(135deg,#6b36c8,#c22d86);border:2px solid rgba(255,255,255,0.25);">${initials}</span>
          </div>
          <span class="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm" style="background:rgba(27,21,51,0.78);backdrop-filter:blur(6px);">
            <span class="size-2 rounded-full" style="background:#34d399;"></span> ${escapeClientHtml(tag.label)}
          </span>
        </div>
      ` : `
        <div class="relative w-full aspect-[4/3] overflow-hidden rounded-2xl border border-line/70 flex flex-col items-center justify-center p-5 text-center" style="background:radial-gradient(circle at 20% 20%, rgba(107,54,200,0.34), transparent 55%), radial-gradient(circle at 85% 80%, rgba(239,122,45,0.24), transparent 55%), linear-gradient(145deg,#1b1533 0%,#251c48 60%,#331b47 100%);">
          <span class="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider mb-3" style="background:rgba(255,255,255,0.1);color:rgba(255,255,255,0.88);border:1px solid rgba(255,255,255,0.15);">
            <span class="size-2 rounded-full" style="background:#ef7a2d;"></span> ${escapeClientHtml(tag.label)}
          </span>
          <div class="relative grid size-16 place-items-center rounded-full text-2xl font-display font-bold text-white shadow-xl transition-transform duration-300 group-hover:scale-105" style="width:5rem;height:5rem;background:linear-gradient(135deg,#6b36c8 0%,#c22d86 60%,#ef7a2d 100%);border:3px solid rgba(255,255,255,0.22);">
            ${initials}
          </div>
          <span class="mt-3 text-[11px] font-medium" style="color:rgba(255,255,255,0.68);">Vyaaptam Specialist Team</span>
        </div>
      `;

      return `
        <li class="team-card group flex flex-col justify-between rounded-3xl border border-line bg-white p-5 transition-all duration-300 hover:shadow-xl">
          <div>
            ${visualHeader}
            <div class="mt-4 flex items-start justify-between gap-2">
              <div class="min-w-0">
                <h3 class="text-lg font-bold text-ink truncate">${safeName}</h3>
                <p class="text-xs font-semibold mt-0.5" style="color:${tag.color};">${safeRole}</p>
              </div>
              <span class="shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold" style="background:${tag.bg};color:${tag.color};">Verified</span>
            </div>
            <p class="mt-3 text-xs sm:text-[13px] text-muted leading-relaxed">${safeBio}</p>
          </div>

          <div class="mt-5 pt-3.5 border-t border-line/70 flex items-center justify-between text-xs">
            <span class="text-[11px] font-medium text-muted">Ahmedabad · Delhi · Amroha</span>
            <a href="${safeLinkedin}" target="_blank" rel="noreferrer" class="font-semibold text-brand hover:underline inline-flex items-center gap-1">
              LinkedIn ↗
            </a>
          </div>
        </li>
      `;
    }).join('');

    const balanceCardHtml = (team.length % 3 === 2) ? `
      <li class="team-card team-cta-card group flex flex-col justify-between rounded-3xl p-6 text-paper shadow-lg transition-all duration-300" style="background:radial-gradient(circle at 85% 15%, rgba(239,122,45,0.28), transparent 50%), radial-gradient(circle at 15% 90%, rgba(194,45,134,0.28), transparent 55%), #1b1533; border: 1px solid rgba(255,255,255,0.12);">
        <div>
          <span class="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wider" style="background:rgba(255,255,255,0.12);color:#ef7a2d;">
            One Integrated Pod
          </span>
          <h3 class="mt-4 font-display text-2xl font-bold text-white leading-snug">Want this entire growth squad working on your brand?</h3>
          <p class="mt-3 text-xs sm:text-[13px] leading-relaxed" style="color:rgba(250,247,242,0.78);">Skip coordinating separate SEO agencies, web freelancers, paid media buyers, and CA/legal consultants. Work with one unified team across India.</p>
        </div>
        <div class="mt-6 flex flex-col gap-2.5 pt-4" style="border-top:1px solid rgba(255,255,255,0.14);">
          <a href="/contact" class="btn-brand w-full py-2.5 text-center text-xs font-semibold">Book Free 30-Min Strategy Audit ↗</a>
          <a href="/career" class="text-center text-xs font-semibold hover:underline" style="color:rgba(250,247,242,0.85);">Or join our team — view open roles →</a>
        </div>
      </li>
    ` : '';

    grid.innerHTML = memberCardsHtml + balanceCardHtml;
  } catch(e) {
    console.error('Error loading team:', e);
  }
}

function toggleFaceReveal(card) {
  const front = card.querySelector('.team-front');
  const back = card.querySelector('.team-back');
  const isRevealed = card.getAttribute('data-revealed') === 'true';

  if (!isRevealed) {
    front.classList.add('hidden');
    back.classList.remove('hidden');
    setTimeout(() => { back.classList.remove('opacity-0'); }, 20);
    card.setAttribute('data-revealed', 'true');
    card.classList.add('border-brand', 'ring-2', 'ring-brand/20');
  } else {
    back.classList.add('opacity-0');
    setTimeout(() => {
      back.classList.add('hidden');
      front.classList.remove('hidden');
    }, 200);
    card.setAttribute('data-revealed', 'false');
    card.classList.remove('border-brand', 'ring-2', 'ring-brand/20');
  }
}
window.toggleFaceReveal = toggleFaceReveal;

/* ==========================================================================
   13. 4-SECOND NON-INTRUSIVE SMART ARTICLE LEAD POPUP & NEWSLETTER
   ========================================================================== */
function initSmartBlogLeadPopup() {
  const isBlog = window.location.pathname.startsWith('/blog') || window.location.pathname.includes('blog');
  if (!isBlog) return;

  // Don't irritate user if closed within 7 days
  const lastDismissed = localStorage.getItem('vyaaptam_blog_popup_dismissed');
  if (lastDismissed && (Date.now() - parseInt(lastDismissed, 10)) < 7 * 24 * 60 * 60 * 1000) {
    return;
  }

  // 4-Second Reading Delay
  setTimeout(() => {
    if (document.getElementById('vyaaptam-smart-blog-popup')) return;

    const popup = document.createElement('div');
    popup.id = 'vyaaptam-smart-blog-popup';
    popup.className = 'fixed bottom-5 right-5 z-50 max-w-sm w-[92vw] sm:w-[380px] rounded-3xl bg-white border border-line shadow-2xl p-6 transition-all duration-500 translate-y-10 opacity-0';
    popup.innerHTML = `
      <div class="relative">
        <button type="button" onclick="closeSmartBlogPopup(true)" aria-label="Close" class="absolute -top-2 -right-2 grid size-7 place-items-center rounded-full bg-sand hover:bg-line text-ink text-xs font-bold transition">
          ✕
        </button>
        <div class="flex items-center gap-2 mb-2">
          <span class="rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider bg-magenta/10 text-magenta">Exclusive Growth Checklist</span>
          <span class="text-[11px] text-muted font-medium">Free Download</span>
        </div>
        <h4 class="text-lg font-bold text-ink leading-snug">Enjoying this article?</h4>
        <p class="text-xs text-muted mt-1 leading-relaxed">Get our daily 2-minute growth breakdowns &amp; The 2027 SEO Checklist Excel (.xlsx) straight to your inbox.</p>
        
        <form onsubmit="handlePopupSubscribe(event)" class="mt-4 space-y-2.5">
          <input type="email" id="popup-sub-email" required placeholder="Enter your work email" class="form-input text-xs py-2.5 px-3.5 rounded-xl w-full border-line bg-sand/30 focus:bg-white"/>
          <input type="tel" id="popup-sub-phone" placeholder="WhatsApp Number (Optional for instant PDF)" class="form-input text-xs py-2 px-3.5 rounded-xl w-full border-line bg-sand/30 focus:bg-white"/>
          <label class="flex items-start gap-2 text-[11px] leading-snug text-muted cursor-pointer">
            <input type="checkbox" id="popup-sub-consent" required class="mt-0.5 size-3.5 rounded border-line accent-brand shrink-0"/>
            <span>I agree to the <a href="/privacy-policy" class="text-brand underline">Privacy Policy</a> &amp; <a href="/eula" class="text-brand underline">EULA</a> to receive this checklist &amp; updates.</span>
          </label>
          <button type="submit" id="popup-sub-btn" class="btn-brand text-xs py-2.5 px-4 w-full rounded-xl flex items-center justify-center gap-1.5 font-bold shadow-md">
            <span>Send Me Daily Insights 🚀</span>
          </button>
        </form>
        <div class="mt-2.5 flex items-center justify-between text-[10px] text-muted">
          <a href="/resources/seo-checklist-2027" class="font-semibold text-ink hover:text-brand underline">2027 SEO Excel (.xlsx) ⬇</a>
          <a href="/contact?service=SEO" class="font-semibold text-brand hover:underline">Book Free Audit ↗</a>
        </div>
      </div>
    `;
    document.body.appendChild(popup);

    setTimeout(() => {
      popup.classList.remove('translate-y-10', 'opacity-0');
    }, 50);
  }, 4000);
}

function closeSmartBlogPopup(dontShowAgain = true) {
  const popup = document.getElementById('vyaaptam-smart-blog-popup');
  if (popup) {
    popup.classList.add('translate-y-10', 'opacity-0');
    setTimeout(() => { popup.remove(); }, 400);
  }
  if (dontShowAgain) {
    localStorage.setItem('vyaaptam_blog_popup_dismissed', String(Date.now()));
  }
}
window.closeSmartBlogPopup = closeSmartBlogPopup;

async function handlePopupSubscribe(e) {
  e.preventDefault();
  const consentBox = document.getElementById('popup-sub-consent');
  if (consentBox && !consentBox.checked) {
    consentBox.reportValidity();
    return;
  }
  const email = document.getElementById('popup-sub-email')?.value.trim();
  const phone = document.getElementById('popup-sub-phone')?.value.trim() || '';
  const btn = document.getElementById('popup-sub-btn');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span>Saving...</span>';
  }

  try {
    const utmData = getStoredUtmParams();
    const res = await fetch('/api/leads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Newsletter Reader',
        email,
        phone: phone || '+91 00000 00000',
        service: 'Daily Blog Newsletter',
        message: 'Subscribed to Daily Growth Insights via 4-second article popup',
        consent_accepted: true,
        consent_version: 'dpdp-gdpr-2026.12',
        consent_timestamp: new Date().toISOString(),
        source_page: window.location.pathname,
        form_loaded_at: VYAAPTAM_FORM_LOADED_AT,
        ...utmData
      })
    });
    const resData = await res.json().catch(() => ({}));
    if (!res.ok || !resData.success) {
      throw new Error(resData.error || 'Please enter a valid work or personal email address.');
    }

    trackMarketingEvent(
      'newsletter_signup',
      { signup_location: 'blog_popup', method: 'email_popup', value: 1000, currency: 'INR' },
      { method: 'track', name: 'Lead', params: { content_name: 'Blog Newsletter Popup' } },
      { key: 'newsletter_subscriber', val: 'true' }
    );

    const popup = document.getElementById('vyaaptam-smart-blog-popup');
    if (popup) {
      popup.innerHTML = `
        <div class="text-center py-4 space-y-2">
          <div class="inline-grid size-12 place-items-center rounded-full bg-emerald-100 text-emerald-600 text-xl font-bold mx-auto mb-1">✓</div>
          <h4 class="text-base font-bold text-ink">You're on the list!</h4>
          <p class="text-xs text-muted">Check your inbox for our latest 2027 Growth &amp; SEO Playbook.</p>
          <button type="button" onclick="closeSmartBlogPopup(true)" class="btn-ghost py-1.5 px-4 text-xs rounded-xl mt-2">Close</button>
        </div>
      `;
      localStorage.setItem('vyaaptam_blog_popup_dismissed', String(Date.now() + 365 * 24 * 3600 * 1000));
    }
  } catch(err) {
    const popupEl = document.getElementById('vyaaptam-smart-blog-popup');
    if (popupEl) {
      let errEl = popupEl.querySelector('.popup-sub-err');
      if (!errEl) {
        errEl = document.createElement('p');
        errEl.className = 'popup-sub-err text-[11px] text-red-600 font-medium pt-1';
        btn?.parentElement?.appendChild(errEl);
      }
      errEl.textContent = err.message || 'Please enter a valid email address.';
    }
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<span>Send Me Daily Insights 🚀</span>';
    }
  }
}
window.handlePopupSubscribe = handlePopupSubscribe;

async function handleBlogSubscribe(e) {
  e.preventDefault();
  const form = e.target;
  const input = form.querySelector('input[type="email"]');
  const btn = form.querySelector('button[type="submit"]');
  const email = input ? input.value.trim() : '';

  if (!email) return;
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Subscribing...';
  }

  try {
    const utmData = getStoredUtmParams();
    const res = await fetch('/api/leads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Newsletter Reader',
        email,
        phone: '+91 00000 00000',
        service: 'Daily Blog Newsletter',
        message: 'Subscribed via bottom article newsletter box',
        consent_accepted: true,
        consent_version: 'dpdp-gdpr-2026.12',
        consent_timestamp: new Date().toISOString(),
        source_page: window.location.pathname,
        form_loaded_at: VYAAPTAM_FORM_LOADED_AT,
        ...utmData
      })
    });
    const resData = await res.json().catch(() => ({}));
    if (!res.ok || !resData.success) {
      throw new Error(resData.error || 'Please enter a valid work or personal email address.');
    }

    trackMarketingEvent(
      'newsletter_signup',
      { signup_location: 'blog_inline', method: 'email_inline', value: 1000, currency: 'INR' },
      { method: 'track', name: 'Lead', params: { content_name: 'Blog Newsletter Inline' } },
      { key: 'newsletter_subscriber', val: 'true' }
    );

    form.innerHTML = '<p class="text-sm font-semibold text-emerald-300 py-2">✓ Success! You\'re subscribed to daily updates.</p>';
  } catch(err) {
    let errEl = form.querySelector('.blog-sub-err');
    if (!errEl) {
      errEl = document.createElement('p');
      errEl.className = 'blog-sub-err text-xs text-rose-400 font-medium pt-1';
      form.appendChild(errEl);
    }
    errEl.textContent = err.message || 'Please enter a valid email address.';
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Subscribe Free 🚀';
    }
  }
}
window.handleBlogSubscribe = handleBlogSubscribe;

/* ==========================================================================
   14. DYNAMIC ANALYTICS & TRACKING ENGINE (GTM, GA4, Meta Pixel, Clarity, GSC)
   ========================================================================== */
function getStoredUtmParams() {
  try {
    const raw = JSON.parse(sessionStorage.getItem('vyaaptam_utm') || '{}');
    return {
      utm_source: raw.utm_source || '',
      utm_medium: raw.utm_medium || '',
      utm_campaign: raw.utm_campaign || '',
      utm_content: raw.utm_content || '',
      utm_term: raw.utm_term || '',
      gclid: raw.gclid || '',
      fbclid: raw.fbclid || ''
    };
  } catch (e) {
    return {};
  }
}

function parseBudgetToInr(budgetStr) {
  const b = String(budgetStr || '').toLowerCase();
  if (b.includes('50k+')) return 60000;
  if (b.includes('25k') && b.includes('50k')) return 37500;
  if (b.includes('10k') && b.includes('25k')) return 17500;
  if (b.includes('under')) return 7500;
  return 5000;
}

const ALLOWED_SERVICE_PARAMS = new Set([
  'seo',
  'social-media-marketing',
  'performance-marketing',
  'branding',
  'meme-marketing',
  'content-marketing',
  'wordpress-development',
  'shopify-store',
  'custom-web-development',
  'mobile-app-development',
  'marketing-automation',
  'marketing-automation-services',
  'website-design',
  'gst-itr',
  'company-registration',
  'ngo-registration',
  'trademark-iso',
  'business-licences'
]);

function getAllowlistedServiceParam() {
  try {
    const raw = new URLSearchParams(window.location.search).get('service') || '';
    const normalized = raw.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return ALLOWED_SERVICE_PARAMS.has(normalized) ? normalized : 'unspecified';
  } catch (_) {
    return 'unspecified';
  }
}

function getPageCategory() {
  const p = window.location.pathname.toLowerCase();
  if (p === '/' || p === '/index.html') return 'home';
  if (p.startsWith('/blog')) return 'blog';
  if (p.startsWith('/services')) return 'service';
  if (p.startsWith('/digital-marketing-agency') || p.startsWith('/locations')) return 'location';
  if (p.startsWith('/contact')) return 'contact';
  if (p.startsWith('/portfolio')) return 'portfolio';
  if (p.startsWith('/about')) return 'about';
  if (p.startsWith('/career')) return 'career';
  return 'other';
}

function isAnalyticsConsentGranted() {
  if (typeof window.__vyaaptamConsentAllowAnalytics === 'function') {
    return window.__vyaaptamConsentAllowAnalytics();
  }
  return !(window.__vyaaptamConsentState && window.__vyaaptamConsentState.isEu);
}

function isMarketingConsentGranted() {
  if (typeof window.__vyaaptamConsentAllowMarketing === 'function') {
    return window.__vyaaptamConsentAllowMarketing();
  }
  return !(window.__vyaaptamConsentState && window.__vyaaptamConsentState.isEu);
}

function trackMarketingEvent(eventName, gaParams = {}, metaEvent = null, clarityTag = null) {
  try {
    const allowAnalytics = isAnalyticsConsentGranted();
    const allowMarketing = isMarketingConsentGranted();

    if (allowAnalytics) {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({
        event: eventName,
        ...gaParams,
        page_location: window.location.href
      });

      if (typeof window.gtag === 'function') {
        window.gtag('event', eventName, {
          ...gaParams,
          page_location: window.location.href
        });
      }

      if (typeof window.clarity === 'function') {
        if (clarityTag && clarityTag.key) {
          window.clarity('set', clarityTag.key, String(clarityTag.val || 'true'));
        }
        window.clarity('event', eventName);
      }
    }

    if (allowMarketing && metaEvent && typeof window.fbq === 'function') {
      window.fbq(metaEvent.method || 'trackCustom', metaEvent.name, metaEvent.params || {});
    }
  } catch (e) {}
}
window.trackMarketingEvent = trackMarketingEvent;

function activateAllowedTrackingScripts(s = {}, pageCategory = getPageCategory()) {
  if (!s) return;
  const allowAnalytics = isAnalyticsConsentGranted();
  const allowMarketing = isMarketingConsentGranted();

  const gtmId = /^GTM-[A-Z0-9]{4,16}$/i.test(String(s.gtm_id || '').trim()) ? String(s.gtm_id).trim() : '';
  const ga4Id = /^G-[A-Z0-9]{4,20}$/i.test(String(s.ga4_id || '').trim()) ? String(s.ga4_id).trim() : '';
  const fbPixelId = /^\d{6,20}$/.test(String(s.meta_pixel_id || '').trim()) ? String(s.meta_pixel_id).trim() : '';
  const clarityId = /^[a-z0-9]{6,20}$/i.test(String(s.clarity_id || '').trim()) ? String(s.clarity_id).trim() : '';

  // 1. Google Tag Manager (GTM)
  if (allowAnalytics && gtmId && !document.getElementById('gtm-script')) {
    const gtmScript = document.createElement('script');
    gtmScript.id = 'gtm-script';
    gtmScript.text = `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','${gtmId}');`;
    document.head.appendChild(gtmScript);
  }

  // 2. Google Analytics 4 (GA4 - respects Consent Mode v2)
  if (ga4Id && !document.getElementById('ga4-script')) {
    const gaScript = document.createElement('script');
    gaScript.id = 'ga4-script';
    gaScript.async = true;
    gaScript.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(ga4Id)}`;
    document.head.appendChild(gaScript);

    window.gtag('js', new Date());
    window.gtag('config', ga4Id, { send_page_view: true, page_category: pageCategory });
  }

  // 3. Meta (Facebook) Pixel
  if (allowMarketing && fbPixelId && !document.getElementById('fb-pixel-script')) {
    const fbScript = document.createElement('script');
    fbScript.id = 'fb-pixel-script';
    fbScript.text = `!function(f,b,e,v,n,t,s)
{if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};
if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];
s.parentNode.insertBefore(t,s)}(window, document,'script',
'https://connect.facebook.net/en_US/fbevents.js');
fbq('init', '${fbPixelId}');
fbq('track', 'PageView');`;
    document.head.appendChild(fbScript);
  }

  // 4. Microsoft Clarity (Heatmaps & Session Replays)
  if (allowAnalytics && clarityId && !document.getElementById('clarity-script')) {
    const cScript = document.createElement('script');
    cScript.id = 'clarity-script';
    cScript.type = 'text/javascript';
    cScript.text = `(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window, document, "clarity", "script", "${clarityId}");`;
    document.head.appendChild(cScript);
    if (typeof window.clarity === 'function') {
      window.clarity('consent', true);
      window.clarity('set', 'page_type', pageCategory);
    }
  }
}

function initAnalytics() {
  // Ensure global dataLayer & gtag queue exist immediately so early clicks never drop
  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== 'function') {
    window.gtag = function() { window.dataLayer.push(arguments); };
  }

  // Capture First-Touch UTM & Ad Click Parameters
  try {
    const params = new URLSearchParams(window.location.search);
    const utmKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'fbclid'];
    let utmObj = JSON.parse(sessionStorage.getItem('vyaaptam_utm') || '{}');
    let hasNewUtm = false;
    utmKeys.forEach(k => {
      if (params.has(k)) {
        utmObj[k] = params.get(k);
        hasNewUtm = true;
      }
    });
    if (hasNewUtm) {
      sessionStorage.setItem('vyaaptam_utm', JSON.stringify(utmObj));
    }
  } catch (e) {}

  // Tag Microsoft Clarity session with page_type and UTM attribution when allowed
  const pageCategory = getPageCategory();
  const utm = getStoredUtmParams();
  if (isAnalyticsConsentGranted() && typeof window.clarity === 'function') {
    window.clarity('set', 'page_type', pageCategory);
    if (utm.utm_source) window.clarity('set', 'utm_source', utm.utm_source);
    if (utm.utm_campaign) window.clarity('set', 'utm_campaign', utm.utm_campaign);
  }

  // Initialize Global Click, Scroll & Engagement Trackers
  initGlobalConversionTrackers(pageCategory);

  fetch('/api/content?type=settings')
    .then(r => r.json())
    .then(data => {
      const s = data.item || data.settings || {};
      window.__vyaaptamTrackingCfg = Object.assign({}, window.__vyaaptamTrackingCfg || {}, s);
      activateAllowedTrackingScripts(window.__vyaaptamTrackingCfg, pageCategory);

      // Google Search Console (GSC) Verification Tag
      if (s.gsc_verification && !document.querySelector('meta[name="google-site-verification"]')) {
        const meta = document.createElement('meta');
        meta.name = 'google-site-verification';
        meta.content = s.gsc_verification;
        document.head.appendChild(meta);
      }
    })
    .catch(() => {});
}

function initGlobalConversionTrackers(pageCategory = getPageCategory()) {
  // Delegated click listener so both static and dynamically rendered elements are tracked
  if (!window.__vyaaptamClickTrackerBound) {
    window.__vyaaptamClickTrackerBound = true;
    document.addEventListener('click', (e) => {
      const link = e.target && e.target.closest ? e.target.closest('a') : null;
      if (!link) return;
      const href = link.getAttribute('href') || '';

      // 1. WhatsApp Clicks (wa.me + api.whatsapp.com, zero PII)
      if (href.includes('wa.me') || href.includes('api.whatsapp.com')) {
        try {
          if (typeof window.gtag === 'function') {
            window.gtag('event', 'click_whatsapp', {
              link_location: window.location.pathname
            });
          }
        } catch (_) {}
        return;
      }

      // 2. Direct Phone Calls (zero PII — no phone_number sent)
      if (href.startsWith('tel:')) {
        try {
          if (typeof window.gtag === 'function') {
            window.gtag('event', 'click_phone', {
              link_location: window.location.pathname
            });
          }
        } catch (_) {}
        return;
      }

      // 2b. AEO / GEO Checker Chrome Web Store Install Click
      if (href.includes('chromewebstore.google.com/detail/khjgadaobgbacncmfjpiaecgmfhagojg')) {
        try {
          if (typeof window.gtag === 'function') {
            window.gtag('event', 'aeo_checker_used', {
              link_location: window.location.pathname
            });
          }
        } catch (_) {}
        return;
      }

      // 3. Strategy Call CTAs
      if (href === '/contact' || href.endsWith('/contact') || href.includes('#contact')) {
        trackMarketingEvent(
          'click_strategy_call',
          { button_text: (link.innerText || '').trim().slice(0, 60), page_category: pageCategory },
          { method: 'trackCustom', name: 'StrategyCallCTA', params: { location: window.location.pathname } },
          { key: 'intent_action', val: 'strategy_cta' }
        );
        return;
      }

      // 4. Service Interest Clicks
      if (href.startsWith('/services/') && href.length > 10) {
        trackMarketingEvent(
          'select_service',
          { service_slug: href.replace('/services/', ''), link_text: (link.innerText || '').trim().slice(0, 60) }
        );
      }
    });
  }

  // Scroll Depth Tracking (50%, 75%, 90%) for SEO & Landing Page Quality
  if (!window.__vyaaptamScrollTrackerBound) {
    window.__vyaaptamScrollTrackerBound = true;
    const milestones = [50, 75, 90];
    const fired = new Set();
    let ticking = false;

    window.addEventListener('scroll', () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const doc = document.documentElement;
        const maxScroll = Math.max(doc.scrollHeight - window.innerHeight, 1);
        const pct = Math.round((window.scrollY / maxScroll) * 100);
        milestones.forEach(m => {
          if (pct >= m && !fired.has(m)) {
            fired.add(m);
            trackMarketingEvent('scroll_depth', { percent_scrolled: m, page_category: pageCategory });
          }
        });
      });
    }, { passive: true });
  }

  // 30-Second Engaged Reader/Visitor Event
  if (!window.__vyaaptamEngagementTimerBound) {
    window.__vyaaptamEngagementTimerBound = true;
    setTimeout(() => {
      if (document.visibilityState !== 'hidden') {
        trackMarketingEvent('engaged_session_30s', { page_category: pageCategory, page_path: window.location.pathname });
      }
    }, 30000);
  }
}

/* ==========================================================================
   15. VYAAPTAM MONKEY MASCOT ANIMATED CURSOR FOLLOWER
   Interactive brand mascot cursor with smooth lerp physics, hover reactions,
   and dynamic wiggle/bounce effects. Strictly enabled on desktop pointer devices.
   ========================================================================== */
function initMonkeyMascotCursor() {
  if (!window.matchMedia('(pointer: fine)').matches) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  let cursorEl = document.getElementById('vyaaptam-mascot-cursor');
  if (!cursorEl) {
    cursorEl = document.createElement('div');
    cursorEl.id = 'vyaaptam-mascot-cursor';
    cursorEl.className = 'vyaaptam-custom-cursor pointer-events-none fixed top-0 left-0 z-[99999] opacity-0 select-none transition-opacity duration-300';
    cursorEl.innerHTML = `
      <div class="cursor-mascot-wrapper relative flex items-center justify-center -translate-x-1/2 -translate-y-1/2 will-change-transform">
        <div class="cursor-glow absolute -inset-2 rounded-full bg-gradient-to-tr from-brand/30 via-orange/30 to-magenta/30 blur-md transition-all duration-300 opacity-60"></div>
        <img src="/img/brand-icon.png" alt="Vyaaptam Monkey Mascot" class="cursor-mascot-img size-9 rounded-full object-contain filter drop-shadow-[0_4px_12px_rgba(239,122,45,0.45)] transition-transform duration-200 ease-out"/>
        <span class="cursor-trail-dot absolute -bottom-1 -right-1 size-2 rounded-full bg-orange shadow-[0_0_8px_rgba(239,122,45,0.8)] transition-transform duration-200"></span>
      </div>
    `;
    document.body.appendChild(cursorEl);
  }

  const img = cursorEl.querySelector('.cursor-mascot-img');
  const glow = cursorEl.querySelector('.cursor-glow');

  let mouseX = -100, mouseY = -100;
  let cursorX = -100, cursorY = -100;
  let isHovered = false;
  let isClicking = false;
  let hasMoved = false;

  window.addEventListener('mousemove', (e) => {
    mouseX = e.clientX;
    mouseY = e.clientY;
    if (!hasMoved) {
      hasMoved = true;
      cursorX = mouseX;
      cursorY = mouseY;
      cursorEl.style.opacity = '1';
    }
  });

  window.addEventListener('mouseleave', () => {
    cursorEl.style.opacity = '0';
  });

  window.addEventListener('mouseenter', () => {
    if (hasMoved) cursorEl.style.opacity = '1';
  });

  window.addEventListener('mousedown', () => {
    isClicking = true;
    if (img) img.style.transform = 'scale(0.8) rotate(-15deg)';
  });

  window.addEventListener('mouseup', () => {
    isClicking = false;
    if (img) img.style.transform = isHovered ? 'scale(1.35) rotate(12deg)' : 'scale(1) rotate(0deg)';
  });

  const interactiveSelectors = 'a, button, input, textarea, select, [role="button"], [role="tab"], .team-card, .card, details summary, .portfolio-card';
  document.addEventListener('mouseover', (e) => {
    const target = e.target.closest(interactiveSelectors);
    if (target) {
      isHovered = true;
      if (img && !isClicking) img.style.transform = 'scale(1.35) rotate(12deg)';
      if (glow) {
        glow.style.opacity = '1';
        glow.style.transform = 'scale(1.4)';
      }
    }
  });

  document.addEventListener('mouseout', (e) => {
    const target = e.target.closest(interactiveSelectors);
    if (target) {
      isHovered = false;
      if (img && !isClicking) img.style.transform = 'scale(1) rotate(0deg)';
      if (glow) {
        glow.style.opacity = '0.6';
        glow.style.transform = 'scale(1)';
      }
    }
  });

  function animate() {
    const ease = 0.16;
    cursorX += (mouseX - cursorX) * ease;
    cursorY += (mouseY - cursorY) * ease;

    cursorEl.style.transform = `translate3d(${cursorX}px, ${cursorY}px, 0)`;
    requestAnimationFrame(animate);
  }
  requestAnimationFrame(animate);
}

/* ==========================================================================
   16. THEME BRIGHTNESS & DARK MODE CONTROLLER
   Instant theme persistence, smooth transitions, and high-contrast toggle.
   ========================================================================== */
function applyStoredTheme() {
  try {
    const stored = localStorage.getItem('vyaaptam_theme');
    const isDark = stored ? stored === 'dark' : false;
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  } catch(e) {}
}
applyStoredTheme();

function initThemeController() {
  // Ensure theme CSS is attached
  if (!document.getElementById('vyaaptam-theme-css')) {
    const link = document.createElement('link');
    link.id = 'vyaaptam-theme-css';
    link.rel = 'stylesheet';
    link.href = '/assets/vyaaptam-theme.css';
    document.head.appendChild(link);
  }

  // Inject Theme Switcher Button into Desktop & Tablet Header
  const headerContainer = document.querySelector('header .container-x');
  if (headerContainer && !document.getElementById('vyaaptam-theme-toggle-btn')) {
    const isDark = document.documentElement.classList.contains('dark');
    const toggleBtn = document.createElement('button');
    toggleBtn.id = 'vyaaptam-theme-toggle-btn';
    toggleBtn.type = 'button';
    toggleBtn.className = 'theme-toggle-btn ml-1 shrink-0';
    toggleBtn.setAttribute('aria-label', 'Toggle light / dark theme');
    toggleBtn.title = 'Switch Theme (Day / Midnight)';
    toggleBtn.innerHTML = isDark ? '☀️' : '🌙';

    toggleBtn.addEventListener('click', () => {
      const willBeDark = !document.documentElement.classList.contains('dark');
      document.documentElement.classList.toggle('dark', willBeDark);
      document.documentElement.setAttribute('data-theme', willBeDark ? 'dark' : 'light');
      localStorage.setItem('vyaaptam_theme', willBeDark ? 'dark' : 'light');
      toggleBtn.innerHTML = willBeDark ? '☀️' : '🌙';
      initFooterContrast();
    });

    const mobileBtn = headerContainer.querySelector('button[aria-controls="mobile-nav"]');
    if (mobileBtn) {
      headerContainer.insertBefore(toggleBtn, mobileBtn);
    } else {
      headerContainer.appendChild(toggleBtn);
    }
  }
}

/* ==========================================================================
   17. SERVICES MULTI-CATEGORY MEGA-DROPDOWN MENU
   Adds a 3-pillar services menu with live sub-category links & mobile accordion.
   ========================================================================== */
function initServicesMegaDropdown() {
  const servicesLink = document.querySelector('nav[aria-label="Main"] a[href="/services"]');
  if (!servicesLink) return;

  const li = servicesLink.closest('li');
  if (!li || li.classList.contains('has-mega-menu')) return;

  li.classList.add('has-mega-menu', 'relative', 'group');
  servicesLink.className = 'rounded-full px-4 py-2 transition hover:bg-sand hover:text-ink inline-flex items-center gap-1.5 font-medium';
  servicesLink.innerHTML = `
    <span>Services</span>
    <svg class="transition-transform duration-200 group-hover:rotate-180 size-3.5 opacity-60" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m6 9 6 6 6-6"/></svg>
  `;

  // Mega dropdown container
  const dropdown = document.createElement('div');
  dropdown.className = 'invisible group-hover:visible opacity-0 group-hover:opacity-100 transition-all duration-200 transform translate-y-2 group-hover:translate-y-0 absolute left-1/2 -translate-x-1/2 top-full pt-3 w-[840px] z-50 pointer-events-none group-hover:pointer-events-auto';
  dropdown.innerHTML = `
    <div class="services-mega-menu card p-6 sm:p-7 bg-white/98 dark:bg-[#151128]/98 backdrop-blur-xl border border-line dark:border-[#2a224a] shadow-2xl rounded-3xl text-left">
      <div class="grid grid-cols-3 gap-6">
        <!-- 1. Digital Marketing -->
        <div>
          <div class="flex items-center gap-2 pb-2.5 mb-2.5 border-b border-line dark:border-white/10">
            <span class="grid size-7 place-items-center rounded-lg bg-brand/10 text-brand text-xs font-bold">📈</span>
            <span class="font-bold text-xs uppercase tracking-wider text-brand">Growth &amp; Marketing</span>
          </div>
          <ul class="space-y-1 text-xs">
            <li><a href="/services/marketing-automation-services" class="block p-2 rounded-xl bg-brand/10 border border-brand/30 hover:bg-brand/20 transition"><span class="font-bold text-brand block flex items-center justify-between">Marketing Automation <span class="text-[10px] bg-brand text-white px-1.5 py-0.5 rounded font-bold">USP 🔥</span></span><span class="text-[11px] text-muted block">Hospitals, B2B &amp; B2C lead funnels</span></a></li>
            <li><a href="/services/seo" class="block p-2 rounded-xl hover:bg-sand dark:hover:bg-white/5 transition"><span class="font-semibold text-ink dark:text-white block">SEO &amp; Local Maps 3-Pack</span><span class="text-[11px] text-muted block">#1 rankings &amp; organic traffic</span></a></li>
            <li><a href="/services/performance-marketing" class="block p-2 rounded-xl hover:bg-sand dark:hover:bg-white/5 transition"><span class="font-semibold text-ink dark:text-white block">Performance Ads (Google &amp; Meta)</span><span class="text-[11px] text-muted block">High ROAS acquisition funnels</span></a></li>
            <li><a href="/services/meme-marketing" class="block p-2 rounded-xl bg-brand/5 border border-brand/20 hover:bg-brand/10 transition"><span class="font-bold text-brand block flex items-center justify-between">Meme &amp; Viral Marketing <span class="text-[10px] bg-brand text-white px-1.5 py-0.5 rounded font-bold">HOT</span></span><span class="text-[11px] text-muted block">Viral culture &amp; reels recall</span></a></li>
            <li><a href="/services/social-media-marketing" class="block p-2 rounded-xl hover:bg-sand dark:hover:bg-white/5 transition"><span class="font-semibold text-ink dark:text-white block">Social Media Marketing</span><span class="text-[11px] text-muted block">Brand authority &amp; community</span></a></li>
            <li><a href="/services/content-marketing" class="block p-2 rounded-xl hover:bg-sand dark:hover:bg-white/5 transition"><span class="font-semibold text-ink dark:text-white block">Content &amp; Copywriting</span><span class="text-[11px] text-muted block">High-converting sales copy</span></a></li>
            <li><a href="/services/branding" class="block p-2 rounded-xl hover:bg-sand dark:hover:bg-white/5 transition"><span class="font-semibold text-ink dark:text-white block">Branding &amp; Visual Identity</span><span class="text-[11px] text-muted block">Logos, guidelines &amp; typography</span></a></li>
          </ul>
        </div>

        <!-- 2. Web & Engineering -->
        <div>
          <div class="flex items-center gap-2 pb-2.5 mb-2.5 border-b border-line dark:border-white/10">
            <span class="grid size-7 place-items-center rounded-lg bg-orange/10 text-orange text-xs font-bold">💻</span>
            <span class="font-bold text-xs uppercase tracking-wider text-orange">Web &amp; Engineering</span>
          </div>
          <ul class="space-y-1 text-xs">
            <li><a href="/services/custom-web-development" class="block p-2 rounded-xl hover:bg-sand dark:hover:bg-white/5 transition"><span class="font-semibold text-ink dark:text-white block">Custom Web Engineering</span><span class="text-[11px] text-muted block">Ultra-fast sub-second web systems</span></a></li>
            <li><a href="/services/shopify-store" class="block p-2 rounded-xl hover:bg-sand dark:hover:bg-white/5 transition"><span class="font-semibold text-ink dark:text-white block">Shopify E-Commerce Stores</span><span class="text-[11px] text-muted block">1-click checkouts &amp; high CRO</span></a></li>
            <li><a href="/services/wordpress-development" class="block p-2 rounded-xl hover:bg-sand dark:hover:bg-white/5 transition"><span class="font-semibold text-ink dark:text-white block">WordPress Websites</span><span class="text-[11px] text-muted block">Custom themes &amp; easy CMS</span></a></li>
            <li><a href="/services/mobile-app-development" class="block p-2 rounded-xl hover:bg-sand dark:hover:bg-white/5 transition"><span class="font-semibold text-ink dark:text-white block">Mobile App Development</span><span class="text-[11px] text-muted block">iOS &amp; Android React Native apps</span></a></li>
          </ul>
        </div>

        <!-- 3. Legal & Corporate Compliance -->
        <div>
          <div class="flex items-center gap-2 pb-2.5 mb-2.5 border-b border-line dark:border-white/10">
            <span class="grid size-7 place-items-center rounded-lg bg-purple-100 text-purple-700 text-xs font-bold">⚖️</span>
            <span class="font-bold text-xs uppercase tracking-wider text-purple-700">Legal &amp; Compliance</span>
          </div>
          <ul class="space-y-1 text-xs">
            <li><a href="/services/company-registration" class="block p-2 rounded-xl hover:bg-sand dark:hover:bg-white/5 transition"><span class="font-semibold text-ink dark:text-white block">Company Incorporation</span><span class="text-[11px] text-muted block">Pvt Ltd, LLP, OPC &amp; Startup India</span></a></li>
            <li><a href="/services/gst-itr" class="block p-2 rounded-xl hover:bg-sand dark:hover:bg-white/5 transition"><span class="font-semibold text-ink dark:text-white block">GST &amp; ITR Statutory Filing</span><span class="text-[11px] text-muted block">Monthly returns &amp; tax audits</span></a></li>
            <li><a href="/services/trademark-iso" class="block p-2 rounded-xl hover:bg-sand dark:hover:bg-white/5 transition"><span class="font-semibold text-ink dark:text-white block">Trademark &amp; ISO Protection</span><span class="text-[11px] text-muted block">Brand IP protection &amp; certificates</span></a></li>
            <li><a href="/services/business-licences" class="block p-2 rounded-xl hover:bg-sand dark:hover:bg-white/5 transition"><span class="font-semibold text-ink dark:text-white block">Business Licences &amp; MSME</span><span class="text-[11px] text-muted block">FSSAI, MSME, DSC &amp; PAN/TAN</span></a></li>
            <li><a href="/services/ngo-registration" class="block p-2 rounded-xl hover:bg-sand dark:hover:bg-white/5 transition"><span class="font-semibold text-ink dark:text-white block">NGO &amp; Society 12A/80G</span><span class="text-[11px] text-muted block">Trust registration &amp; CSR status</span></a></li>
          </ul>
        </div>
      </div>
      <div class="mt-4 pt-3 border-t border-line dark:border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
        <a href="/portfolio" class="font-bold text-brand hover:underline flex items-center gap-1.5">🏆 View Live Client Portfolio &amp; Case Studies →</a>
        <a href="/services" class="font-bold text-ink dark:text-white hover:underline flex items-center gap-1">All 15 Services Directory →</a>
      </div>
    </div>
  `;
  li.appendChild(dropdown);

  // Upgrade Mobile Nav Accordion
  const mobileServicesLink = document.querySelector('#mobile-nav a[href="/services"]');
  if (mobileServicesLink) {
    const parentLi = mobileServicesLink.closest('li');
    if (parentLi && !parentLi.querySelector('.mobile-services-sublist')) {
      const isCurrentPage = mobileServicesLink.classList.contains('text-magenta') || window.location.pathname.startsWith('/services');
      const activeColorClass = isCurrentPage ? 'text-brand font-bold' : '';

      const headerDiv = document.createElement('div');
      headerDiv.className = 'flex items-center justify-between border-b border-line py-3.5';

      const link = document.createElement('a');
      link.href = '/services';
      link.className = `font-display text-3xl font-semibold flex-1 ${activeColorClass}`;
      link.textContent = 'Services';

      const toggleArrow = document.createElement('button');
      toggleArrow.type = 'button';
      toggleArrow.className = 'mobile-services-accordion-btn grid size-10 place-items-center rounded-full border border-line dark:border-white/20 bg-sand/60 dark:bg-white/10 text-ink dark:text-white transition';
      toggleArrow.setAttribute('aria-expanded', 'false');
      toggleArrow.setAttribute('aria-label', 'Toggle Services list');
      toggleArrow.innerHTML = `<svg class="size-5 transition-transform duration-200" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.2"><path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" /></svg>`;

      headerDiv.appendChild(link);
      headerDiv.appendChild(toggleArrow);

      const sub = document.createElement('div');
      sub.className = 'mobile-services-sublist hidden space-y-1.5 text-sm my-2';
      sub.innerHTML = `
        <div class="flex items-center justify-between pb-1.5 border-b border-line/50 dark:border-white/10 mb-2">
          <span class="text-xs font-bold uppercase tracking-wider text-muted">All Offerings</span>
          <a href="/services" class="text-xs font-bold text-brand hover:underline">All 15 Services →</a>
        </div>
        <div class="font-bold text-xs uppercase tracking-wider text-brand pt-1">📈 Growth &amp; Marketing</div>
        <a href="/services/marketing-automation-services" class="block py-1 text-xs font-bold text-brand">→ Marketing Automation (USP) 🔥</a>
        <a href="/services/seo" class="block py-1 text-xs text-muted hover:text-ink">→ SEO &amp; Google Maps 3-Pack</a>
        <a href="/services/performance-marketing" class="block py-1 text-xs text-muted hover:text-ink">→ Performance Ads (Google &amp; Meta)</a>
        <a href="/services/meme-marketing" class="block py-1 text-xs font-bold text-brand">→ Meme &amp; Viral Marketing 🔥</a>
        <a href="/services/social-media-marketing" class="block py-1 text-xs text-muted hover:text-ink">→ Social Media Marketing</a>
        <div class="font-bold text-xs uppercase tracking-wider text-orange pt-2">💻 Web &amp; Engineering</div>
        <a href="/services/custom-web-development" class="block py-1 text-xs text-muted hover:text-ink">→ Custom Web Engineering</a>
        <a href="/services/shopify-store" class="block py-1 text-xs text-muted hover:text-ink">→ Shopify E-Commerce</a>
        <a href="/services/wordpress-development" class="block py-1 text-xs text-muted hover:text-ink">→ WordPress Websites</a>
        <div class="font-bold text-xs uppercase tracking-wider text-purple-700 dark:text-purple-400 pt-2">⚖️ Legal &amp; Compliance</div>
        <a href="/services/company-registration" class="block py-1 text-xs text-muted hover:text-ink">→ Company Registration (Pvt Ltd)</a>
        <a href="/services/gst-itr" class="block py-1 text-xs text-muted hover:text-ink">→ GST &amp; ITR Statutory Filing</a>
        <a href="/services/trademark-iso" class="block py-1 text-xs text-muted hover:text-ink">→ Trademark &amp; ISO Protection</a>
        <div class="pt-2 border-t border-line/50 dark:border-white/10 mt-2">
          <a href="/portfolio" class="block py-1.5 text-xs font-bold text-brand">🏆 View Client Portfolio &amp; Results →</a>
        </div>
      `;

      toggleArrow.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const isOpen = !sub.classList.contains('hidden');
        if (isOpen) {
          sub.classList.add('hidden');
          toggleArrow.setAttribute('aria-expanded', 'false');
          toggleArrow.querySelector('svg').style.transform = 'rotate(0deg)';
        } else {
          sub.classList.remove('hidden');
          toggleArrow.setAttribute('aria-expanded', 'true');
          toggleArrow.querySelector('svg').style.transform = 'rotate(180deg)';
        }
      });

      // Hook up clicks on sub-links so they close the mobile drawer
      sub.querySelectorAll('a').forEach(a => {
        a.addEventListener('click', () => {
          const toggleBtn = document.querySelector('button[aria-controls="mobile-nav"]');
          if (toggleBtn && toggleBtn.getAttribute('aria-expanded') === 'true') {
            toggleBtn.click();
          }
        });
      });

      parentLi.innerHTML = '';
      parentLi.appendChild(headerDiv);
      parentLi.appendChild(sub);
    }
  }
}

/* ==========================================================================
   19. PORTFOLIO BRANDS DYNAMIC SYNC
   ========================================================================== */
async function initPortfolioBrandsSync() {
  const grid = document.getElementById('portfolio-brands-grid');
  const caseGrid = document.getElementById('case-studies-grid');
  if (!grid && !caseGrid) return;

  try {
    const res = await fetch('/api/content?type=brands');
    if (!res.ok) return;
    const data = await res.json();
    const items = data.items;
    if (!items || !items.length) return;

    function getColorTokens(color) {
      switch (color) {
        case 'orange':
          return { border: 'hover:border-orange/40', text: 'group-hover:text-orange', accent: '#ef7a2d', tint: 'rgba(239,122,45,0.12)' };
        case 'purple':
          return { border: 'hover:border-purple-600/40', text: 'group-hover:text-purple-700', accent: '#7e22ce', tint: 'rgba(126,34,206,0.12)' };
        case 'magenta':
          return { border: 'hover:border-magenta/40', text: 'group-hover:text-magenta', accent: '#c22d86', tint: 'rgba(194,45,134,0.12)' };
        case 'emerald':
          return { border: 'hover:border-emerald-600/40', text: 'group-hover:text-emerald-700', accent: '#059669', tint: 'rgba(5,150,105,0.12)' };
        case 'cyan':
          return { border: 'hover:border-brand/40', text: 'group-hover:text-brand', accent: '#0891b2', tint: 'rgba(8,145,178,0.12)' };
        case 'brand':
        default:
          return { border: 'hover:border-brand/40', text: 'group-hover:text-brand', accent: '#6b36c8', tint: 'rgba(107,54,200,0.12)' };
      }
    }

    if (grid) {
      grid.innerHTML = items.map(b => {
        const cls = getColorTokens(b.color);
        const url = sanitizeClientUrl(b.url, '#');
        const targetAttr = (url && url.startsWith('http')) ? 'target="_blank" rel="noopener noreferrer"' : '';
        return `
          <a href="${escapeClientHtml(url)}" ${targetAttr} class="group card p-3.5 sm:p-4 bg-white border border-line rounded-2xl ${cls.border} hover:shadow-md transition text-center flex flex-col justify-center">
            <span class="text-xs sm:text-sm font-bold text-ink ${cls.text} transition block truncate">${escapeClientHtml(b.name)}</span>
            <span class="text-[10px] sm:text-[11px] text-muted block mt-0.5 truncate">${escapeClientHtml(b.category || 'Growth Client')}</span>
          </a>
        `;
      }).join('');
    }

    if (caseGrid) {
      const featured = items.filter(b => b.show_in_transformations !== false);
      const activeBtn = document.querySelector('#portfolio-filter-buttons .filter-btn.active');
      const activeFilter = activeBtn ? activeBtn.getAttribute('data-filter') : 'all';

      caseGrid.innerHTML = featured.map(b => {
        const cls = getColorTokens(b.color);
        const cat = escapeClientHtml(b.filter_cat || 'web');
        const url = sanitizeClientUrl(b.url, '#');
        const domain = escapeClientHtml(url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/.*$/, '') || b.name);
        const targetAttr = (url && url.startsWith('http')) ? 'target="_blank" rel="noopener noreferrer"' : '';
        const shouldHide = activeFilter !== 'all' && (b.filter_cat || 'web') !== activeFilter;
        const badgeMetric = escapeClientHtml(b.badge_metric || b.category || 'Verified');
        const desc = escapeClientHtml(b.description || `Engineered custom growth architecture, digital positioning, and conversion infrastructure for ${b.name}.`);
        const m1Val = escapeClientHtml(b.metric1_value || 'Live');
        const m1Lbl = escapeClientHtml(b.metric1_label || 'Production Project');
        const m2Val = escapeClientHtml(b.metric2_value || '100%');
        const m2Lbl = escapeClientHtml(b.metric2_label || 'Verified Delivery');
        const ctaLbl = escapeClientHtml(b.cta_label || 'Explore Work →');
        const ctaUrl = escapeClientHtml(sanitizeClientUrl(b.cta_url, '/services'));

        return `
          <div class="portfolio-card card overflow-hidden border border-line bg-white flex flex-col justify-between group hover:shadow-2xl ${cls.border} transition-all duration-300" data-cat="${cat}" style="display:${shouldHide ? 'none' : 'flex'};">
            <div class="p-6 sm:p-7">
              <div class="flex items-center justify-between gap-2 mb-4">
                <span class="text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full" style="color:${cls.accent};background:${cls.tint};">${escapeClientHtml(b.category || 'Growth Client')}</span>
                <span class="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-md shrink-0">${badgeMetric}</span>
              </div>
              <h3 class="font-display text-xl font-bold text-ink transition flex items-center justify-between gap-2">
                <span>${escapeClientHtml(b.name)}</span>
                <span class="text-xs font-medium text-muted bg-sand px-2 py-0.5 rounded shrink-0">Verified</span>
              </h3>
              <p class="text-xs text-muted mt-2 leading-relaxed">${desc}</p>
              <div class="mt-6 pt-5 border-t border-line grid grid-cols-2 gap-4 text-center">
                <div>
                  <p class="text-2xl font-bold text-ink">${m1Val}</p>
                  <p class="text-[11px] text-muted">${m1Lbl}</p>
                </div>
                <div>
                  <p class="text-2xl font-bold" style="color:${cls.accent};">${m2Val}</p>
                  <p class="text-[11px] text-muted">${m2Lbl}</p>
                </div>
              </div>
            </div>
            <div class="bg-sand/40 p-4 border-t border-line flex items-center justify-between gap-2">
              <a href="${escapeClientHtml(url)}" ${targetAttr} class="text-xs font-bold text-ink hover:underline flex items-center gap-1 truncate">🌐 ${domain} <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M7 17 17 7M8 7h9v9"/></svg></a>
              <a href="${ctaUrl}" class="text-xs font-bold hover:underline shrink-0" style="color:${cls.accent};">${ctaLbl}</a>
            </div>
          </div>
        `;
      }).join('');
    }
  } catch (err) {
    // Keep server-rendered static brands/case-studies as graceful fallback
  }
}

/* ==========================================================================
   21. SMART GDPR & DPDP ACT 2023 COOKIE CONSENT BANNER + PREFERENCE MODAL
   ========================================================================== */
function getConsentStorageKey() {
  return 'vyaaptam_cookie_consent_v1';
}

function expireTrackingCookies(prefixes = ['_ga', '_gid', '_clck', '_clsk', '_fbp', '_fbc']) {
  try {
    const cookies = document.cookie ? document.cookie.split(';') : [];
    const hostParts = (window.location.hostname || '').split('.');
    const domains = ['', window.location.hostname];
    if (hostParts.length >= 2) {
      domains.push('.' + hostParts.slice(-2).join('.'));
    }
    cookies.forEach(c => {
      const name = c.split('=')[0].trim();
      if (prefixes.some(p => name === p || name.startsWith(p))) {
        domains.forEach(d => {
          document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/` + (d ? `; domain=${d}` : '');
        });
      }
    });
  } catch (e) {}
}

function applyConsentPreferences({ analytics, marketing }) {
  const cleanAnalytics = Boolean(analytics);
  const cleanMarketing = Boolean(marketing);
  const record = {
    analytics: cleanAnalytics,
    marketing: cleanMarketing,
    version: '2026.12',
    updatedAt: new Date().toISOString()
  };

  try {
    localStorage.setItem(getConsentStorageKey(), JSON.stringify(record));
  } catch (e) {}

  window.__vyaaptamConsentState = Object.assign({}, window.__vyaaptamConsentState || {}, {
    hasChoice: true,
    analytics: cleanAnalytics,
    marketing: cleanMarketing
  });
  window.__vyaaptamConsentAllowAnalytics = () => cleanAnalytics;
  window.__vyaaptamConsentAllowMarketing = () => cleanMarketing;

  if (typeof window.gtag === 'function') {
    window.gtag('consent', 'update', {
      ad_storage: cleanMarketing ? 'granted' : 'denied',
      analytics_storage: cleanAnalytics ? 'granted' : 'denied',
      ad_user_data: cleanMarketing ? 'granted' : 'denied',
      ad_personalization: cleanMarketing ? 'granted' : 'denied'
    });
  }

  if (typeof window.clarity === 'function') {
    try { window.clarity('consent', cleanAnalytics); } catch (e) {}
  }

  if (!cleanAnalytics) {
    expireTrackingCookies(['_ga', '_gid', '_clck', '_clsk']);
  }
  if (!cleanMarketing) {
    expireTrackingCookies(['_fbp', '_fbc']);
  }

  if (cleanAnalytics || cleanMarketing) {
    const cfg = window.__vyaaptamTrackingCfg || {};
    activateAllowedTrackingScripts(cfg, getPageCategory());
  }

  const banner = document.getElementById('vyaaptam-cookie-banner');
  if (banner) banner.remove();
  const modal = document.getElementById('vyaaptam-cookie-modal');
  if (modal) modal.remove();
}

function openCookiePreferencesModal() {
  if (document.getElementById('vyaaptam-cookie-modal')) return;
  const state = window.__vyaaptamConsentState || { analytics: true, marketing: true };

  const modal = document.createElement('div');
  modal.id = 'vyaaptam-cookie-modal';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.setAttribute('aria-label', 'Privacy & Cookie Preferences');
  modal.className = 'fixed inset-0 z-[10000] grid place-items-center bg-black/60 backdrop-blur-sm p-4';
  modal.innerHTML = `
    <div class="card w-full max-w-md rounded-3xl bg-white dark:bg-[#151128] border border-line dark:border-white/15 p-6 shadow-2xl space-y-4 text-left">
      <div class="flex items-start justify-between gap-3">
        <div>
          <p class="text-[11px] font-bold uppercase tracking-wider text-brand">DPDP Act &amp; GDPR Privacy</p>
          <h3 class="text-lg font-bold text-ink dark:text-white mt-0.5">Manage Cookie Preferences</h3>
        </div>
        <button type="button" id="consent-modal-close" aria-label="Close" class="grid size-8 place-items-center rounded-full bg-sand text-ink text-xs font-bold">✕</button>
      </div>
      <div class="space-y-3 text-xs">
        <div class="flex items-start justify-between gap-3 rounded-2xl border border-line dark:border-white/10 p-3 bg-sand/40 dark:bg-white/5">
          <div>
            <p class="font-semibold text-ink dark:text-white">Strictly Necessary</p>
            <p class="text-muted mt-0.5">Security, form anti-spam, theme &amp; consent preference storage.</p>
          </div>
          <span class="rounded-full bg-emerald-100 text-emerald-700 px-2.5 py-0.5 font-bold shrink-0">Always On</span>
        </div>
        <label class="flex items-start justify-between gap-3 rounded-2xl border border-line dark:border-white/10 p-3 cursor-pointer">
          <div>
            <p class="font-semibold text-ink dark:text-white">Analytics (GA4 &amp; Clarity)</p>
            <p class="text-muted mt-0.5">Helps us improve website speed, UX, and search relevance.</p>
          </div>
          <input type="checkbox" id="consent-toggle-analytics" ${state.analytics ? 'checked' : ''} class="mt-1 size-4 accent-brand shrink-0"/>
        </label>
        <label class="flex items-start justify-between gap-3 rounded-2xl border border-line dark:border-white/10 p-3 cursor-pointer">
          <div>
            <p class="font-semibold text-ink dark:text-white">Marketing Attribution (Meta Pixel)</p>
            <p class="text-muted mt-0.5">Measures ad campaign ROI when active.</p>
          </div>
          <input type="checkbox" id="consent-toggle-marketing" ${state.marketing ? 'checked' : ''} class="mt-1 size-4 accent-brand shrink-0"/>
        </label>
      </div>
      <p class="text-[11px] text-muted">
        Read our <a href="/privacy-policy" class="text-brand underline">Privacy Policy</a>, <a href="/terms" class="text-brand underline">Terms</a> &amp; <a href="/eula" class="text-brand underline">EULA</a>.
      </p>
      <div class="flex flex-wrap gap-2 pt-1">
        <button type="button" id="consent-save-prefs" class="btn-brand flex-1 py-2.5 text-xs justify-center">Save Preferences</button>
        <button type="button" id="consent-reject-all" class="btn-ghost py-2.5 px-3 text-xs">Essential Only</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  modal.querySelector('#consent-modal-close').addEventListener('click', () => modal.remove());
  modal.querySelector('#consent-save-prefs').addEventListener('click', () => {
    const a = modal.querySelector('#consent-toggle-analytics').checked;
    const m = modal.querySelector('#consent-toggle-marketing').checked;
    applyConsentPreferences({ analytics: a, marketing: m });
  });
  modal.querySelector('#consent-reject-all').addEventListener('click', () => {
    applyConsentPreferences({ analytics: false, marketing: false });
  });
}
window.openCookiePreferences = openCookiePreferencesModal;

function initConsentCompliance() {
  if (window.location.pathname.startsWith('/admin')) return;
  const state = window.__vyaaptamConsentState;
  if (state && state.hasChoice) return;

  let hasStored = false;
  try {
    hasStored = Boolean(localStorage.getItem(getConsentStorageKey()));
  } catch (e) {}
  if (hasStored) return;

  const isEu = Boolean(state && state.isEu);
  const banner = document.createElement('div');
  banner.id = 'vyaaptam-cookie-banner';
  banner.setAttribute('role', 'region');
  banner.setAttribute('aria-label', 'Privacy and Cookie Notice');
  banner.className = 'fixed bottom-4 left-4 z-40 max-w-sm w-[calc(100vw-6.5rem)] sm:w-[360px] rounded-2xl bg-white dark:bg-[#151128] border border-line dark:border-white/15 shadow-2xl p-4 text-xs text-ink dark:text-white animate-rise';
  banner.innerHTML = `
    <div class="space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <span class="font-bold uppercase tracking-wider text-[10px] text-brand">${isEu ? 'GDPR Privacy Control' : 'DPDP &amp; Cookie Notice'}</span>
        <a href="/privacy-policy" class="text-[11px] text-muted underline hover:text-brand">Privacy Policy</a>
      </div>
      <p class="text-[11.5px] leading-relaxed text-muted">
        ${isEu
          ? 'We pause analytics &amp; marketing cookies until you opt in. Choose Accept All or stay on Essential cookies only.'
          : 'We use essential cookies plus analytics (GA4/Clarity) under DPDP Act 2023 to improve UX and lead attribution.'}
      </p>
      <div class="flex flex-wrap items-center gap-2 pt-0.5">
        <button type="button" id="vyaaptam-consent-accept" class="btn-brand py-1.5 px-3.5 text-[11px] font-semibold">Accept All</button>
        <button type="button" id="vyaaptam-consent-essential" class="btn-ghost py-1.5 px-3 text-[11px] font-semibold">${isEu ? 'Essential Only' : 'Opt Out'}</button>
        <button type="button" id="vyaaptam-consent-manage" class="text-[11px] font-semibold text-muted underline hover:text-ink ml-auto">Manage</button>
      </div>
    </div>
  `;
  document.body.appendChild(banner);

  banner.querySelector('#vyaaptam-consent-accept').addEventListener('click', () => {
    applyConsentPreferences({ analytics: true, marketing: true });
  });
  banner.querySelector('#vyaaptam-consent-essential').addEventListener('click', () => {
    applyConsentPreferences({ analytics: false, marketing: false });
  });
  banner.querySelector('#vyaaptam-consent-manage').addEventListener('click', () => {
    openCookiePreferencesModal();
  });
}

/* ==========================================================================
   22. RUNTIME LEGAL FOOTER LINKS GUARANTEE
   ========================================================================== */
function initLegalFooterLinks() {
  const footer = document.querySelector('footer');
  if (!footer) return;
  const linksBar = footer.querySelector('.flex.items-center.gap-6, .flex.flex-wrap.items-center.gap-6');
  if (linksBar) {
    const required = [
      { href: '/privacy-policy', label: 'Privacy Policy' },
      { href: '/terms', label: 'Terms' },
      { href: '/eula', label: 'EULA' }
    ];
    required.forEach(item => {
      if (!footer.querySelector(`a[href="${item.href}"]`)) {
        const a = document.createElement('a');
        a.href = item.href;
        a.className = 'hover:text-white';
        a.textContent = item.label;
        linksBar.prepend(a);
      }
    });
    if (!footer.querySelector('[data-cookie-prefs-btn]')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('data-cookie-prefs-btn', '1');
      btn.className = 'hover:text-white cursor-pointer';
      btn.textContent = 'Cookie Settings';
      btn.addEventListener('click', openCookiePreferencesModal);
      linksBar.appendChild(btn);
    }
  }
}

/* ==========================================================================
   23. WEBMCP TOOLS REGISTRATION FOR IN-BROWSER AI AGENTS
   ========================================================================== */
function initWebMcpTools() {
  if (typeof navigator === 'undefined' || !navigator.modelContext || typeof navigator.modelContext.registerTool !== 'function') {
    return;
  }

  try {
    navigator.modelContext.registerTool({
      name: 'get_vyaaptam_services_and_pricing',
      description: 'Get Vyaaptam Digital Marketing, Web & App Engineering (Silver INR 9,999, Gold INR 19,999, Diamond INR 39,999), Statutory Legal Compliance services, and office addresses.',
      inputSchema: {
        type: 'object',
        properties: {
          category: {
            type: 'string',
            enum: ['all', 'marketing', 'web', 'legal', 'locations'],
            description: 'Filter by service practice or office locations.'
          }
        }
      },
      execute: async ({ category = 'all' } = {}) => {
        const catalog = {
          brand: 'Vyaaptam',
          website: 'https://vyaaptam.com',
          contact: { phone: '+91 63967 16516', email: 'hello@vyaaptam.com', hours: 'Mon-Sat 10:00-19:00 IST' },
          marketing: ['SEO & Local Maps 3-Pack', 'Marketing Automation & WhatsApp Business API', 'Google & Meta Performance Ads', 'Social Media & Meme Marketing', 'Branding & Content Marketing'],
          web: [
            { name: 'WordPress Websites (Silver)', priceInr: 9999, details: 'Up to 8 pages, contact form, WhatsApp chat, basic SEO' },
            { name: 'Growth Web / Shopify (Gold)', priceInr: 19999, details: 'Up to 15 pages or Shopify store, GA4/GSC, lead capture' },
            { name: 'Custom Web Apps & Portals (Diamond)', priceInr: 39999, details: 'Custom workflows, speed & security hardening' },
            { name: 'Mobile App Development', priceInr: 'Custom quote', details: 'iOS & Android React Native builds' }
          ],
          legal: ['Private Limited / LLP / OPC Incorporation', 'GST & ITR Statutory Filing', 'Trademark & ISO Protection', 'FSSAI, MSME, PAN, TAN & DSC', 'NGO & Society 12A/80G Registration'],
          locations: [
            { city: 'Ahmedabad (HQ)', address: 'B-713, Umang Aslali, Aslali Circle, SP Ring Road, Ahmedabad, Gujarat 382427' },
            { city: 'New Delhi (Laxmi Nagar)', address: 'Vikas Marg, Near Metro Station, Laxmi Nagar, New Delhi 110092' },
            { city: 'Amroha (UP)', address: 'Station Road / Moradabad Road, Amroha, Uttar Pradesh 244221' }
          ],
          freeChecklistResource: 'https://vyaaptam.com/resources/seo-checklist-2027'
        };
        if (category !== 'all' && catalog[category]) {
          return { brand: catalog.brand, contact: catalog.contact, [category]: catalog[category] };
        }
        return catalog;
      }
    });

    navigator.modelContext.registerTool({
      name: 'book_strategy_call',
      description: 'Submit a strategy consultation or service enquiry to Vyaaptam. User must explicitly provide DPDP/GDPR consent (consent_accepted: true).',
      inputSchema: {
        type: 'object',
        required: ['name', 'email', 'phone', 'message', 'consent_accepted'],
        properties: {
          name: { type: 'string', description: 'Contact full name' },
          email: { type: 'string', description: 'Work or business email' },
          phone: { type: 'string', description: 'Phone or WhatsApp number' },
          company: { type: 'string', description: 'Optional business name' },
          service: { type: 'string', description: 'Requested service area' },
          message: { type: 'string', description: 'Business goals or project details' },
          consent_accepted: { type: 'boolean', description: 'Must be true after user accepts Privacy Policy, Terms & EULA' }
        }
      },
      execute: async (args = {}) => {
        if (args.consent_accepted !== true) {
          return { success: false, error: 'Explicit consent_accepted=true (Privacy Policy, Terms & EULA) is required under DPDP Act 2023.' };
        }
        const res = await fetch('/api/leads', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: args.name,
            email: args.email,
            phone: args.phone,
            company: args.company || '',
            service: args.service || 'AI Agent Enquiry',
            message: args.message,
            consent_accepted: true,
            consent_version: 'dpdp-gdpr-2026.12',
            consent_timestamp: new Date().toISOString(),
            source_page: window.location.pathname
          })
        });
        return res.json();
      }
    });
  } catch (e) {}
}

/* ==========================================================================
   20. UNIVERSAL FOOTER CONTRAST GUARANTEE
   Ensures all footer links, text, and headings maintain high contrast
   regardless of theme variable flips or browser CSS caching.
   ========================================================================== */
function initFooterContrast() {
  const footer = document.querySelector('footer');
  if (!footer) return;

  if (!document.getElementById('vyaaptam-footer-contrast-runtime')) {
    const style = document.createElement('style');
    style.id = 'vyaaptam-footer-contrast-runtime';
    style.textContent = `
      footer, html.dark footer {
        background-color: #0c0a18 !important;
        color: #ffffff !important;
      }
      footer h3, html.dark footer h3 {
        color: #ef7a2d !important;
      }
      footer ul li a, footer a:not(.text-brand):not(.text-orange):not(.text-emerald-400),
      footer button[data-cookie-prefs-btn],
      html.dark footer ul li a, html.dark footer a:not(.text-brand):not(.text-orange):not(.text-emerald-400),
      html.dark footer button[data-cookie-prefs-btn] {
        color: rgba(255, 255, 255, 0.85) !important;
        transition: color 0.2s ease !important;
      }
      footer ul li a:hover, footer a:hover, footer button[data-cookie-prefs-btn]:hover,
      html.dark footer ul li a:hover, html.dark footer a:hover, html.dark footer button[data-cookie-prefs-btn]:hover {
        color: #ffffff !important;
      }
      footer p, footer li, footer span:not(.text-brand):not(.text-orange),
      html.dark footer p, html.dark footer li, html.dark footer span:not(.text-brand):not(.text-orange) {
        color: rgba(255, 255, 255, 0.78) !important;
      }
      footer .text-paper, footer .text-paper\\/75, footer .text-paper\\/70,
      footer .text-paper\\/85, footer .text-paper\\/60, footer .text-paper\\/55,
      html.dark footer .text-paper, html.dark footer .text-paper\\/75, html.dark footer .text-paper\\/70,
      html.dark footer .text-paper\\/85, html.dark footer .text-paper\\/60, html.dark footer .text-paper\\/55 {
        color: rgba(255, 255, 255, 0.85) !important;
      }
    `;
    document.head.appendChild(style);
  }

  // Also directly set inline style properties on links as an absolute guarantee
  footer.querySelectorAll('ul li a, a:not(.text-brand):not(.text-orange):not(.text-emerald-400)').forEach(a => {
    a.style.setProperty('color', 'rgba(255, 255, 255, 0.85)', 'important');
  });
  footer.querySelectorAll('h3').forEach(h3 => {
    h3.style.setProperty('color', '#ef7a2d', 'important');
  });
  footer.querySelectorAll('p, li:not(:has(a))').forEach(el => {
    el.style.setProperty('color', 'rgba(255, 255, 255, 0.78)', 'important');
  });
}

// Immediate execution if footer already in DOM
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initFooterContrast);
} else {
  initFooterContrast();
}

// Blog Social Share Bar (CSP-safe, inline SVG, canonical URL, top + bottom)
function initBlogShareBar() {
  const path = (window.location.pathname || '').replace(/\/+$/, '');
  if (!path.startsWith('/blog/') || path === '/blog') return;

  const article = document.querySelector('article');
  if (!article || article.querySelector('.vx-share-bar')) return;

  const canonicalEl = document.querySelector('link[rel="canonical"]');
  const shareUrl = canonicalEl && canonicalEl.href
    ? canonicalEl.href
    : window.location.origin + window.location.pathname;
  const rawTitle = document.title || 'Vyaaptam Insights';
  const shareTitle = rawTitle.replace(/\s*\|\s*Vyaaptam\s*$/i, '').trim() || rawTitle;

  const encUrl = encodeURIComponent(shareUrl);
  const encTitle = encodeURIComponent(shareTitle);
  const encWa = encodeURIComponent(`${shareTitle} — ${shareUrl}`);

  const networks = [
    {
      name: 'WhatsApp',
      cls: 'vx-share-btn--wa',
      href: `https://wa.me/?text=${encWa}`,
      svg: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.46 0 .1 5.36.1 11.96c0 2.1.55 4.16 1.6 5.97L0 24l6.24-1.64a11.94 11.94 0 0 0 5.82 1.49h.01c6.6 0 11.96-5.36 11.96-11.96 0-3.2-1.25-6.2-3.51-8.41ZM12.07 21.8h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.7.97.99-3.61-.24-.37a9.88 9.88 0 0 1-1.52-5.24c0-5.46 4.44-9.9 9.9-9.9 2.64 0 5.13 1.03 7 2.9a9.84 9.84 0 0 1 2.9 7c0 5.46-4.44 9.84-9.93 9.84Zm5.43-7.4c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.49.71.3 1.26.49 1.69.62.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35Z"/></svg>'
    },
    {
      name: 'LinkedIn',
      cls: 'vx-share-btn--li',
      href: `https://www.linkedin.com/sharing/share-offsite/?url=${encUrl}`,
      svg: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28ZM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13ZM7.12 20.45H3.56V9h3.56v11.45ZM22.22 0H1.77C.79 0 0 .77 0 1.72v20.56C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.72V1.72C24 .77 23.2 0 22.22 0Z"/></svg>'
    },
    {
      name: 'X',
      cls: 'vx-share-btn--x',
      href: `https://twitter.com/intent/tweet?url=${encUrl}&text=${encTitle}`,
      svg: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z"/></svg>'
    },
    {
      name: 'Facebook',
      cls: 'vx-share-btn--fb',
      href: `https://www.facebook.com/sharer/sharer.php?u=${encUrl}`,
      svg: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07c0 6.02 4.39 11.01 10.13 11.93v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.95.93-1.95 1.88v2.26h3.32l-.53 3.49h-2.79V24C19.61 23.08 24 18.09 24 12.07Z"/></svg>'
    },
    {
      name: 'Reddit',
      cls: 'vx-share-btn--rd',
      href: `https://www.reddit.com/submit?url=${encUrl}&title=${encTitle}`,
      svg: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0Zm5.01 4.744c.688 0 1.25.561 1.25 1.249a1.25 1.25 0 0 1-2.498.056l-2.597-.547-.8 3.747c1.824.07 3.48.632 4.674 1.488.308-.309.73-.491 1.207-.491.968 0 1.754.786 1.754 1.754 0 .716-.435 1.333-1.01 1.614a3.111 3.111 0 0 1 .042.52c0 2.694-3.13 4.87-7.004 4.87-3.874 0-7.004-2.176-7.004-4.87 0-.183.015-.366.043-.534A1.748 1.748 0 0 1 4.028 12c0-.968.786-1.754 1.754-1.754.463 0 .898.196 1.207.49 1.207-.883 2.878-1.43 4.744-1.487l.885-4.182a.342.342 0 0 1 .14-.197.35.35 0 0 1 .238-.042l2.906.617a1.214 1.214 0 0 1 1.108-.701ZM9.25 12C8.561 12 8 12.562 8 13.25c0 .687.561 1.248 1.25 1.248.687 0 1.248-.561 1.248-1.249 0-.688-.561-1.249-1.249-1.249Zm5.5 0c-.687 0-1.248.561-1.248 1.25 0 .687.561 1.248 1.249 1.248.688 0 1.249-.561 1.249-1.249 0-.687-.562-1.249-1.25-1.249Zm-5.466 3.99a.327.327 0 0 0-.231.094.33.33 0 0 0 0 .463c.842.842 2.484.913 2.961.913.477 0 2.105-.056 2.961-.913a.361.361 0 0 0 .029-.463.33.33 0 0 0-.464 0c-.547.533-1.684.73-2.512.73-.828 0-1.979-.196-2.512-.73a.326.326 0 0 0-.232-.095Z"/></svg>'
    }
  ];

  function createShareBar(variant) {
    const nav = document.createElement('nav');
    nav.className = `vx-share-bar vx-share-bar--${variant}`;
    nav.setAttribute('aria-label', variant === 'top' ? 'Share this article' : 'Share this article at end');

    const label = document.createElement('span');
    label.className = 'vx-share-label';
    label.textContent = variant === 'top' ? 'Share:' : 'Found this helpful? Share it:';
    nav.appendChild(label);

    const actions = document.createElement('div');
    actions.className = 'vx-share-actions';

    for (const net of networks) {
      const a = document.createElement('a');
      a.className = `vx-share-btn ${net.cls}`;
      a.href = net.href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer nofollow';
      a.setAttribute('aria-label', `Share on ${net.name}`);
      a.title = `Share on ${net.name}`;
      a.innerHTML = net.svg;
      actions.appendChild(a);
    }

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'vx-share-btn vx-share-btn--copy';
    copyBtn.setAttribute('aria-label', 'Copy article link');
    copyBtn.title = 'Copy link';
    copyBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg><span>Copy link</span>';

    copyBtn.addEventListener('click', () => {
      const span = copyBtn.querySelector('span');
      const markCopied = () => {
        copyBtn.classList.add('is-copied');
        if (span) span.textContent = 'Copied ✓';
        window.setTimeout(() => {
          copyBtn.classList.remove('is-copied');
          if (span) span.textContent = 'Copy link';
        }, 2000);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shareUrl).then(markCopied).catch(() => {
          const ta = document.createElement('textarea');
          ta.value = shareUrl;
          ta.setAttribute('readonly', '');
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          try { document.execCommand('copy'); markCopied(); } catch (_) {}
          document.body.removeChild(ta);
        });
      }
    });

    actions.appendChild(copyBtn);
    nav.appendChild(actions);
    return nav;
  }

  const h1 = article.querySelector('h1');
  if (h1) {
    h1.insertAdjacentElement('afterend', createShareBar('top'));
  }

  const subForm = article.querySelector('form[onsubmit*="handleBlogSubscribe"]');
  const subCard = subForm ? (subForm.closest('section') || subForm.closest('div.card') || subForm.parentElement) : null;
  if (subCard && subCard.parentNode) {
    subCard.parentNode.insertBefore(createShareBar('bottom'), subCard);
  } else {
    article.appendChild(createShareBar('bottom'));
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initBlogShareBar);
} else {
  initBlogShareBar();
}
