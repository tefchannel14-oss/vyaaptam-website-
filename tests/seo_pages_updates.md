# Supabase `seo_pages` Manual Sync Snippets

> **Read carefully:** No database connection or write was made by the assistant. Run these snippets **manually** in the Supabase SQL Editor (or Admin Studio) so client-side `initDynamicSeoSync()` matches the updated static HTML tags.
>
> **Note:** Check your `seo_pages` table's unique constraint (`route`) and column names (`page_name`, `meta_title`, `meta_description`) before running. Column names below match `netlify/functions/content.js` (`SEO_UPDATE_FIELDS`).

---

## 1. Ready-to-Run SQL (`INSERT ... ON CONFLICT`)

```sql
INSERT INTO public.seo_pages (route, page_name, meta_title, meta_description)
VALUES
  (
    '/blog',
    'Insights Blog',
    'Digital Tech Insider: SEO & Automation Blog | Vyaaptam',
    'Read Vyaaptam playbooks on SEO, Google Discover, AI Overviews, WhatsApp marketing, and marketing automation for Indian businesses. Explore free guides.'
  ),
  (
    '/tools/aeo-geo-checker',
    'AEO GEO Checker Extension',
    'AEO GEO Checker: Free SEO Audit Extension | Vyaaptam',
    'Free Chrome extension for AEO, GEO, AI Overviews, and Google Discover audits. Check headings, tags, and export Excel (.xlsx), PDF, or Markdown locally.'
  ),
  (
    '/blog/best-marketing-automation-tools-india',
    'Best Marketing Automation Tools India (2027)',
    'Best Marketing Automation Tools in India (2027) | Vyaaptam',
    'Compare top marketing automation tools in India for 2027: Zoho, HubSpot, Brevo, ActiveCampaign, LeadSquared, and n8n with verified INR pricing details.'
  ),
  (
    '/blog/how-to-rank-in-google-ai-overviews-sge-2026',
    'How to Rank in Google AI Overviews (SGE 2026)',
    'How to Rank in Google AI Overviews (SGE 2026) | Vyaaptam',
    'Step-by-step guide to ranking in Google AI Overviews (SGE): direct answer formatting, E-E-A-T signals, structured FAQ alignment, and key 2026 checks.'
  ),
  (
    '/resources/seo-checklist-2027',
    '2027 SEO Checklist Excel Template',
    'Free SEO Checklist Excel Template (2027 Audit) | Vyaaptam',
    'Download the free 2027 On-Page and Technical SEO Checklist (.xlsx) with 123 checks across 8 tabs covering Core Web Vitals, AI Overviews, and local SEO.'
  ),
  (
    '/services/marketing-automation-services',
    'Marketing Automation Services',
    'Marketing Automation Services in India | Vyaaptam',
    'Automate lead capture, WhatsApp follow-ups, and CRM pipelines for Indian clinics, B2B exporters, and retail brands. Book a free workflow walkthrough.'
  )
ON CONFLICT (route) DO UPDATE SET
  meta_title = EXCLUDED.meta_title,
  meta_description = EXCLUDED.meta_description;
```

---

## 2. JSON Reference Payload

```json
[
  {
    "route": "/blog",
    "page_name": "Insights Blog",
    "meta_title": "Digital Tech Insider: SEO & Automation Blog | Vyaaptam",
    "meta_description": "Read Vyaaptam playbooks on SEO, Google Discover, AI Overviews, WhatsApp marketing, and marketing automation for Indian businesses. Explore free guides."
  },
  {
    "route": "/tools/aeo-geo-checker",
    "page_name": "AEO GEO Checker Extension",
    "meta_title": "AEO GEO Checker: Free SEO Audit Extension | Vyaaptam",
    "meta_description": "Free Chrome extension for AEO, GEO, AI Overviews, and Google Discover audits. Check headings, tags, and export Excel (.xlsx), PDF, or Markdown locally."
  },
  {
    "route": "/blog/best-marketing-automation-tools-india",
    "page_name": "Best Marketing Automation Tools India (2027)",
    "meta_title": "Best Marketing Automation Tools in India (2027) | Vyaaptam",
    "meta_description": "Compare top marketing automation tools in India for 2027: Zoho, HubSpot, Brevo, ActiveCampaign, LeadSquared, and n8n with verified INR pricing details."
  },
  {
    "route": "/blog/how-to-rank-in-google-ai-overviews-sge-2026",
    "page_name": "How to Rank in Google AI Overviews (SGE 2026)",
    "meta_title": "How to Rank in Google AI Overviews (SGE 2026) | Vyaaptam",
    "meta_description": "Step-by-step guide to ranking in Google AI Overviews (SGE): direct answer formatting, E-E-A-T signals, structured FAQ alignment, and key 2026 checks."
  },
  {
    "route": "/resources/seo-checklist-2027",
    "page_name": "2027 SEO Checklist Excel Template",
    "meta_title": "Free SEO Checklist Excel Template (2027 Audit) | Vyaaptam",
    "meta_description": "Download the free 2027 On-Page and Technical SEO Checklist (.xlsx) with 123 checks across 8 tabs covering Core Web Vitals, AI Overviews, and local SEO."
  },
  {
    "route": "/services/marketing-automation-services",
    "page_name": "Marketing Automation Services",
    "meta_title": "Marketing Automation Services in India | Vyaaptam",
    "meta_description": "Automate lead capture, WhatsApp follow-ups, and CRM pipelines for Indian clinics, B2B exporters, and retail brands. Book a free workflow walkthrough."
  }
]
```
