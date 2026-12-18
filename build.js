// build.js - Production Build Script for Vyaaptam Website
const fs = require('fs');
const path = require('path');

const SRC_DIR = path.join(__dirname, 'site');
const DIST_DIR = path.join(__dirname, 'dist');

console.log('🚀 Starting Vyaaptam Production Build...\n');

function decodeBasicEntities(s = '') {
  return String(s)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function escapeXml(s = '') {
  return decodeBasicEntities(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function generateBlogRssFeed() {
  const blogDir = path.join(SRC_DIR, 'blog');
  if (!fs.existsSync(blogDir)) return;
  const items = [];
  for (const file of fs.readdirSync(blogDir)) {
    if (!file.endsWith('.html')) continue;
    const fullPath = path.join(blogDir, file);
    const html = fs.readFileSync(fullPath, 'utf8');
    const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
    const descMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i)
      || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i);
    const canonMatch = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i);
    const dateMatch = html.match(/"datePublished"\s*:\s*"(\d{4}-\d{2}-\d{2})"/);
    const slug = file.replace(/\.html$/, '');
    const link = canonMatch ? canonMatch[1] : `https://vyaaptam.com/blog/${slug}`;
    const pubDate = dateMatch
      ? new Date(`${dateMatch[1]}T09:00:00+05:30`)
      : fs.statSync(fullPath).mtime;
    items.push({
      title: titleMatch ? titleMatch[1].trim() : slug,
      description: descMatch ? descMatch[1].trim() : '',
      link,
      pubDate
    });
  }
  items.sort((a, b) => b.pubDate.getTime() - a.pubDate.getTime());
  const rssItemsXml = items.map(it => [
    '    <item>',
    `      <title>${escapeXml(it.title)}</title>`,
    `      <link>${escapeXml(it.link)}</link>`,
    `      <guid isPermaLink="true">${escapeXml(it.link)}</guid>`,
    `      <pubDate>${it.pubDate.toUTCString()}</pubDate>`,
    `      <description>${escapeXml(it.description)}</description>`,
    '    </item>'
  ].join('\n')).join('\n');

  const rssXml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    '    <title>Vyaaptam Insights — Digital Marketing, SEO &amp; Automation Blog</title>',
    '    <link>https://vyaaptam.com/blog</link>',
    '    <description>Practical SEO, WhatsApp Marketing, and Marketing Automation guides for Indian businesses.</description>',
    '    <language>en-in</language>',
    `    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>`,
    '    <atom:link href="https://vyaaptam.com/rss.xml" rel="self" type="application/rss+xml"/>',
    rssItemsXml,
    '  </channel>',
    '</rss>',
    ''
  ].join('\n');

  fs.writeFileSync(path.join(SRC_DIR, 'rss.xml'), rssXml, 'utf8');
  console.log(`📰 Generated site/rss.xml with ${items.length} blog articles.`);
}

generateBlogRssFeed();

// 1. Clean existing dist directory
if (fs.existsSync(DIST_DIR)) {
  console.log('🧹 Cleaning existing dist/ directory...');
  fs.rmSync(DIST_DIR, { recursive: true, force: true });
}
fs.mkdirSync(DIST_DIR, { recursive: true });

// 2. Recursive Copy Function
function copyRecursive(src, dest) {
  const stats = fs.statSync(src);
  if (stats.isDirectory()) {
    if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
    for (const item of fs.readdirSync(src)) {
      copyRecursive(path.join(src, item), path.join(dest, item));
    }
  } else {
    fs.copyFileSync(src, dest);
  }
}

console.log(`📦 Copying assets from ${SRC_DIR} to ${DIST_DIR}...`);
copyRecursive(SRC_DIR, DIST_DIR);

// 3. Verification & Validation
console.log('\n🔍 Verifying Production Build Integrity...');

const checks = [
  { file: 'index.html', desc: 'Homepage with eager high-priority LCP hero image' },
  { file: 'portfolio.html', desc: 'Portfolio page with responsive client brands showcase' },
  { file: 'robots.txt', desc: 'SEO Crawl directives & portal protections' },
  { file: 'sitemap.xml', desc: 'XML Sitemap with all prioritized public routes' },
  { file: 'rss.xml', desc: 'RSS 2.0 blog feed for newsletter automation' },
  { file: 'login.html', desc: 'Public Client Portal Login' },
  { file: 'register.html', desc: 'Public Client Onboarding Registration' },
  { file: 'data/brands.json', desc: 'Portfolio partner brands data' },
  { file: 'data/team.json', desc: 'Executive team directory data' },
  { file: 'data/settings.json', desc: 'Production site settings' },
  { file: 'assets/vyaaptam-client.js', desc: 'Client interactivity & SPA sync engine' },
  { file: 'assets/vyaaptam-admin.js', desc: 'Admin Studio CMS controller' },
  { file: 'assets/vyaaptam-theme.css', desc: 'Midnight luxury responsive theme' }
];

let allPassed = true;
checks.forEach(c => {
  const p = path.join(DIST_DIR, c.file);
  if (fs.existsSync(p)) {
    console.log(`  ✓ ${c.file.padEnd(25)} -> ${c.desc}`);
  } else {
    console.error(`  ✗ MISSING: ${c.file}`);
    allPassed = false;
  }
});

// 4. Verify LCP fixes inside dist/index.html
const indexHtml = fs.readFileSync(path.join(DIST_DIR, 'index.html'), 'utf8');
const heroImgMatch = indexHtml.match(/<img[^>]*hero\.webp[^>]*>/i);
const hasLazyHero = heroImgMatch ? heroImgMatch[0].includes('loading="lazy"') : false;
const hasHighPriority = heroImgMatch ? heroImgMatch[0].includes('fetchpriority="high"') : false;
const hasValidPreload = indexHtml.includes('<link rel="preload" as="image" href="/img/hero.webp" fetchpriority="high"/>');

console.log('\n⚡ Core Web Vitals Fix Validations in dist/index.html:');
if (!hasLazyHero) {
  console.log('  ✓ LCP Hero image loading="lazy" successfully purged');
} else {
  console.error('  ✗ LCP Hero image still has loading="lazy"');
  allPassed = false;
}

if (hasHighPriority) {
  console.log('  ✓ Hero image fetchpriority="high" active');
} else {
  console.error('  ✗ Missing fetchpriority="high" on hero image');
  allPassed = false;
}

if (hasValidPreload) {
  console.log('  ✓ Hero image preload link with valid href and high priority active');
} else {
  console.error('  ✗ Invalid preload tag for hero image');
  allPassed = false;
}

// 5. Total File & Size Count
function countFiles(dir) {
  let count = 0;
  let totalBytes = 0;
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, item.name);
    if (item.isDirectory()) {
      const sub = countFiles(full);
      count += sub.count;
      totalBytes += sub.totalBytes;
    } else {
      count++;
      totalBytes += fs.statSync(full).size;
    }
  }
  return { count, totalBytes };
}

const summary = countFiles(DIST_DIR);
const mb = (summary.totalBytes / (1024 * 1024)).toFixed(2);

console.log(`\n========================================`);
console.log(`🎉 BUILD SUCCESSFUL!`);
console.log(`📁 Production Output: ${DIST_DIR}`);
console.log(`📄 Total Files:      ${summary.count}`);
console.log(`💾 Total Bundle Size: ${mb} MB`);
console.log(`========================================\n`);

if (!allPassed) {
  process.exit(1);
}
