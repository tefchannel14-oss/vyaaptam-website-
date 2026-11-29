// build.js - Production Build Script for Vyaaptam Website
const fs = require('fs');
const path = require('path');

const SRC_DIR = path.join(__dirname, 'site');
const DIST_DIR = path.join(__dirname, 'dist');

console.log('🚀 Starting Vyaaptam Production Build...\n');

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
