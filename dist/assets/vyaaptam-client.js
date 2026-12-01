/**
 * Vyaaptam Client Interactivity Engine
 * Lightweight, production-grade DOM controller for navigation, tabs, accordions,
 * testimonials, search filtering, and AJAX form submissions.
 * Preserves 100% of existing CSS styling, animations, and design tokens.
 */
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
  initFooterContrast();
});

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
      btnHref: '/services?pillar=marketing',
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
      btnHref: '/services?pillar=web',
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
      btnHref: '/services?pillar=legal',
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

    // Check URL parameters (e.g. /services?pillar=web)
    const urlParams = new URLSearchParams(window.location.search);
    const pillarParam = urlParams.get('pillar');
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
function initForms() {
  const forms = document.querySelectorAll('form[name="contact"]');
  if (!forms.length) return;

  forms.forEach(form => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();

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
        source_page: window.location.pathname,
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
          // Track Conversion Event across GA4 / GTM / Meta Pixel / Clarity
          const numericLeadValue = parseBudgetToInr(payload.budget);
          trackMarketingEvent(
            'generate_lead',
            {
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
          // Success View matching original website styling
          const successContainer = document.createElement('div');
          successContainer.setAttribute('role', 'status');
          successContainer.className = 'lead-alert card flex flex-col items-start gap-4 p-8 sm:p-10 animate-rise';
          successContainer.innerHTML = `
            <span class="grid size-14 place-items-center rounded-full bg-brand text-white shadow-lg">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="20 6 9 17 4 12"></polyline>
              </svg>
            </span>
            <h3 class="text-2xl font-semibold">Thank you — we have your enquiry.</h3>
            <p class="text-muted leading-relaxed">
              A strategist will call or WhatsApp you within 24 hours on working days to book your free 30-minute strategy call.
            </p>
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
          throw new Error(result.error || 'Server rejected submission');
        }
      } catch (err) {
        console.error('Submission error:', err);
        const errorAlert = document.createElement('p');
        errorAlert.setAttribute('role', 'alert');
        errorAlert.className = 'lead-alert mt-4 rounded-xl bg-orange-soft px-4 py-3 text-sm text-ink border border-orange/30';
        errorAlert.textContent = "We couldn't send that just now. Your details are preserved — please try again, or call us directly at +91 63967 16516.";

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
    if (!route) route = '/';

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
          <span style="color: #ffffff !important; font-weight: 500; display: inline-flex; align-items: center; gap: 6px;">${settings.announcement_text}</span>
          <a href="/contact" style="color: #ef7a2d !important; font-weight: 700; text-decoration: underline; text-underline-offset: 4px; margin-left: 6px; transition: color 0.2s;" onmouseover="this.style.color='#ffffff'" onmouseout="this.style.color='#ef7a2d'">
            Book Call ↗
          </a>
        `;
        document.body.prepend(banner);
      }
    } else if (existingBanner) {
      existingBanner.remove();
    }

    // 7. About page workspace image sync
    if (settings.about_image) {
      const aboutImg = document.getElementById('about-workspace-image') || document.querySelector('img[src*="about.webp"]');
      if (aboutImg) {
        aboutImg.src = settings.about_image;
        aboutImg.srcset = settings.about_image;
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

  try {
    const res = await fetch('/api/content?type=team');
    let team = [];
    if (res.ok) {
      const data = await res.json();
      team = data.items || [];
    }

    if (!team.length) {
      team = [
        { id: '1', name: 'Sanchit Khandelwal', role: 'Founder & Growth Strategist', initials: 'SK', bio: '8+ years in digital training & marketing. Trained 10,000+ professionals across India and built Vyaaptam to serve growing businesses.', image: '/img/team/sanchit-khandelwal.webp', linkedin: 'https://www.linkedin.com/company/vyaaptam/' },
        { id: '2', name: 'Aadil Ahmed', role: 'Sr. Full-Stack Developer', initials: 'AA', bio: 'Architect of high-performance web systems, custom apps, and secure e-commerce portals.', image: '/img/about.webp', linkedin: 'https://www.linkedin.com/company/vyaaptam/' },
        { id: '3', name: 'Nidhi Patel', role: 'SEO & Performance Lead', initials: 'NP', bio: 'Specialized in Google Maps ranking 3-packs, data-driven SEO, and organic traffic growth.', image: '/img/blog-seo.webp', linkedin: 'https://www.linkedin.com/company/vyaaptam/' },
        { id: '4', name: 'Surbhi Khandelwal', role: 'Senior Financial & Tax Consultant', initials: 'SK', bio: 'Expert in corporate compliance, GST/ITR statutory audits, and company incorporation.', image: '/img/blog-legal.webp', linkedin: 'https://www.linkedin.com/company/vyaaptam/' },
        { id: '5', name: 'Ajeet Kumar', role: 'Data Scientist & Media Buyer', initials: 'AK', bio: 'Meta & Google Ads performance specialist focused on high ROAS and conversion optimization.', image: '/img/blog-agency.webp', linkedin: 'https://www.linkedin.com/company/vyaaptam/' }
      ];
    }

    grid.innerHTML = team.map(m => `
      <li class="team-card group relative overflow-hidden rounded-3xl border border-line bg-white p-7 transition-all duration-500 hover:shadow-2xl hover:border-brand/40 cursor-pointer" onclick="toggleFaceReveal(this)" data-revealed="false">
        <!-- Front: Initials & Hook -->
        <div class="team-front flex flex-col justify-between transition-all duration-300">
          <div>
            <div class="relative mb-6 flex items-center justify-between">
              <div class="relative">
                <span class="grid size-20 place-items-center rounded-2xl bg-gradient-to-tr from-brand to-magenta text-2xl font-bold text-white shadow-md transition-transform duration-300 group-hover:scale-105">
                  ${m.initials || 'VK'}
                </span>
                <span class="absolute -bottom-1 -right-1 grid size-6 place-items-center rounded-full bg-emerald-500 text-white text-[10px] border-2 border-white shadow font-bold">✓</span>
              </div>
              <span class="rounded-full px-3 py-1 text-xs font-semibold bg-sand text-ink border border-line group-hover:bg-brand group-hover:text-white transition-all flex items-center gap-1 shadow-sm">
                <span>✨ Tap to Reveal Face</span>
              </span>
            </div>
            <h3 class="text-xl font-bold text-ink">${m.name}</h3>
            <p class="text-sm font-semibold text-brand mt-0.5">${m.role}</p>
            <p class="text-xs text-muted mt-3 line-clamp-2 leading-relaxed">${m.bio || ''}</p>
          </div>
          <div class="mt-6 pt-4 border-t border-line/60 flex items-center justify-between text-xs text-muted">
            <span class="font-medium">Vyaaptam Growth Team</span>
            <span class="font-semibold text-brand flex items-center gap-1">View Face Photo ↗</span>
          </div>
        </div>

        <!-- Back: Face Photo & Full Bio (Revealed on Tap) -->
        <div class="team-back hidden opacity-0 transition-all duration-500">
          <div class="relative w-full aspect-[4/3] rounded-2xl overflow-hidden bg-sand/40 border border-line mb-4 shadow-md">
            <img src="${m.image || '/img/hero.webp'}" alt="${m.name}" class="w-full h-full object-cover transition-transform duration-700 hover:scale-105" onerror="this.src='/img/vyaaptam-logo.png'; this.className='w-full h-full object-contain p-6 bg-sand/30';"/>
            <div class="absolute inset-0 bg-gradient-to-t from-ink/80 via-transparent to-transparent flex items-end p-3.5">
              <div>
                <span class="block text-xs font-bold text-white">${m.name}</span>
                <span class="block text-[11px] text-white/80">${m.role}</span>
              </div>
            </div>
          </div>
          <p class="text-xs text-ink/85 leading-relaxed bg-sand/30 p-3 rounded-xl border border-line/60">${m.bio || 'Core growth strategist driving business performance at Vyaaptam.'}</p>
          <div class="mt-4 pt-3 border-t border-line flex items-center justify-between">
            <a href="${m.linkedin || 'https://www.linkedin.com/company/vyaaptam/'}" target="_blank" rel="noreferrer" onclick="event.stopPropagation()" class="text-xs font-semibold text-violet hover:underline flex items-center gap-1">
              LinkedIn ↗
            </a>
            <button type="button" class="text-xs font-semibold text-muted hover:text-ink">✕ Flip back</button>
          </div>
        </div>
      </li>
    `).join('');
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
        <p class="text-xs text-muted mt-1 leading-relaxed">Get our daily 2-minute growth breakdowns & 2026 digital compliance checklist straight to your inbox.</p>
        
        <form onsubmit="handlePopupSubscribe(event)" class="mt-4 space-y-2.5">
          <input type="email" id="popup-sub-email" required placeholder="Enter your work email" class="form-input text-xs py-2.5 px-3.5 rounded-xl w-full border-line bg-sand/30 focus:bg-white"/>
          <input type="tel" id="popup-sub-phone" placeholder="WhatsApp Number (Optional for instant PDF)" class="form-input text-xs py-2 px-3.5 rounded-xl w-full border-line bg-sand/30 focus:bg-white"/>
          <button type="submit" id="popup-sub-btn" class="btn-brand text-xs py-2.5 px-4 w-full rounded-xl flex items-center justify-center gap-1.5 font-bold shadow-md">
            <span>Send Me Daily Insights 🚀</span>
          </button>
        </form>
        <p class="text-[10px] text-center text-muted mt-2.5">No spam ever. Unsubscribe in 1 click.</p>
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
  const email = document.getElementById('popup-sub-email')?.value.trim();
  const phone = document.getElementById('popup-sub-phone')?.value.trim() || '';
  const btn = document.getElementById('popup-sub-btn');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span>Saving...</span>';
  }

  try {
    const utmData = getStoredUtmParams();
    await fetch('/api/leads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Newsletter Reader',
        email,
        phone: phone || '+91 00000 00000',
        service: 'Daily Blog Newsletter',
        message: 'Subscribed to Daily Growth Insights via 4-second article popup',
        source_page: window.location.pathname,
        ...utmData
      })
    });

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
          <p class="text-xs text-muted">Check your inbox for our latest 2026 Growth Playbook.</p>
          <button type="button" onclick="closeSmartBlogPopup(true)" class="btn-ghost py-1.5 px-4 text-xs rounded-xl mt-2">Close</button>
        </div>
      `;
      localStorage.setItem('vyaaptam_blog_popup_dismissed', String(Date.now() + 365 * 24 * 3600 * 1000));
    }
  } catch(err) {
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
    await fetch('/api/leads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Newsletter Reader',
        email,
        phone: '+91 00000 00000',
        service: 'Daily Blog Newsletter',
        message: 'Subscribed via bottom article newsletter box',
        source_page: window.location.pathname,
        ...utmData
      })
    });

    trackMarketingEvent(
      'newsletter_signup',
      { signup_location: 'blog_inline', method: 'email_inline', value: 1000, currency: 'INR' },
      { method: 'track', name: 'Lead', params: { content_name: 'Blog Newsletter Inline' } },
      { key: 'newsletter_subscriber', val: 'true' }
    );

    form.innerHTML = '<p class="text-sm font-semibold text-emerald-300 py-2">✓ Success! You\'re subscribed to daily updates.</p>';
  } catch(err) {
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

function trackMarketingEvent(eventName, gaParams = {}, metaEvent = null, clarityTag = null) {
  try {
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

    if (metaEvent && typeof window.fbq === 'function') {
      window.fbq(metaEvent.method || 'trackCustom', metaEvent.name, metaEvent.params || {});
    }

    if (typeof window.clarity === 'function') {
      if (clarityTag && clarityTag.key) {
        window.clarity('set', clarityTag.key, String(clarityTag.val || 'true'));
      }
      window.clarity('event', eventName);
    }
  } catch (e) {}
}
window.trackMarketingEvent = trackMarketingEvent;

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

  // Tag Microsoft Clarity session with page_type and UTM attribution for heatmap segmentation
  const pageCategory = getPageCategory();
  const utm = getStoredUtmParams();
  if (typeof window.clarity === 'function') {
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

      // 1. Google Tag Manager (GTM)
      if (s.gtm_id && s.gtm_id.startsWith('GTM-') && !document.getElementById('gtm-script')) {
        const gtmScript = document.createElement('script');
        gtmScript.id = 'gtm-script';
        gtmScript.text = `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','${s.gtm_id}');`;
        document.head.appendChild(gtmScript);
      }

      // 2. Google Analytics 4 (GA4)
      if (s.ga4_id && s.ga4_id.startsWith('G-') && !document.getElementById('ga4-script')) {
        const gaScript = document.createElement('script');
        gaScript.id = 'ga4-script';
        gaScript.async = true;
        gaScript.src = `https://www.googletagmanager.com/gtag/js?id=${s.ga4_id}`;
        document.head.appendChild(gaScript);

        window.gtag('js', new Date());
        window.gtag('config', s.ga4_id, { send_page_view: true, page_category: pageCategory });
      }

      // 3. Meta (Facebook) Pixel
      if (s.meta_pixel_id && !document.getElementById('fb-pixel-script')) {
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
fbq('init', '${s.meta_pixel_id}');
fbq('track', 'PageView');`;
        document.head.appendChild(fbScript);
      }

      // 4. Microsoft Clarity (Heatmaps & Session Replays)
      if (s.clarity_id && !document.getElementById('clarity-script')) {
        const cScript = document.createElement('script');
        cScript.id = 'clarity-script';
        cScript.type = 'text/javascript';
        cScript.text = `(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window, document, "clarity", "script", "${s.clarity_id}");`;
        document.head.appendChild(cScript);
        if (typeof window.clarity === 'function') {
          window.clarity('set', 'page_type', pageCategory);
        }
      }

      // 5. Google Search Console (GSC) Verification Tag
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

      // 1. WhatsApp Clicks
      if (href.includes('wa.me')) {
        trackMarketingEvent(
          'contact_whatsapp',
          { method: 'WhatsApp', link_url: link.href, page_category: pageCategory },
          { method: 'track', name: 'Contact', params: { content_name: 'WhatsApp Chat' } },
          { key: 'intent_action', val: 'whatsapp' }
        );
        return;
      }

      // 2. Direct Phone Calls
      if (href.startsWith('tel:')) {
        trackMarketingEvent(
          'contact_phone',
          { method: 'Phone', phone_number: href, page_category: pageCategory },
          { method: 'track', name: 'Contact', params: { content_name: 'Phone Call' } },
          { key: 'intent_action', val: 'phone_call' }
        );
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
  if (!grid) return;

  try {
    const res = await fetch('/api/content?type=brands');
    if (!res.ok) return;
    const data = await res.json();
    const items = data.items;
    if (!items || !items.length) return;

    function getColorClasses(color) {
      switch (color) {
        case 'orange':
          return { border: 'hover:border-orange/40', text: 'group-hover:text-orange' };
        case 'purple':
          return { border: 'hover:border-purple-600/40', text: 'group-hover:text-purple-700' };
        case 'magenta':
          return { border: 'hover:border-magenta/40', text: 'group-hover:text-magenta' };
        case 'emerald':
          return { border: 'hover:border-emerald-600/40', text: 'group-hover:text-emerald-700' };
        case 'cyan':
          return { border: 'hover:border-cyan-500/40', text: 'group-hover:text-cyan-600' };
        case 'brand':
        default:
          return { border: 'hover:border-brand/40', text: 'group-hover:text-brand' };
      }
    }

    grid.innerHTML = items.map(b => {
      const cls = getColorClasses(b.color);
      const url = b.url || '#';
      const targetAttr = (url && url.startsWith('http')) ? 'target="_blank" rel="noopener noreferrer"' : '';
      return `
        <a href="${url}" ${targetAttr} class="group card p-3.5 sm:p-4 bg-white border border-line rounded-2xl ${cls.border} hover:shadow-md transition text-center flex flex-col justify-center">
          <span class="text-xs sm:text-sm font-bold text-ink ${cls.text} transition block truncate">${b.name}</span>
          <span class="text-[10px] sm:text-[11px] text-muted block mt-0.5 truncate">${b.category || 'Growth Client'}</span>
        </a>
      `;
    }).join('');
  } catch (err) {
    // Keep server-rendered static brands as graceful fallback
  }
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
      html.dark footer ul li a, html.dark footer a:not(.text-brand):not(.text-orange):not(.text-emerald-400) {
        color: rgba(255, 255, 255, 0.85) !important;
        transition: color 0.2s ease !important;
      }
      footer ul li a:hover, footer a:hover,
      html.dark footer ul li a:hover, html.dark footer a:hover {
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
