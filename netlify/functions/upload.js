// netlify/functions/upload.js - Media Upload and Image Gallery Handler
const fs = require('fs');
const path = require('path');
const { verifyAdminRequest } = require('./_auth');
const { getCorsHeaders, handlePreflight } = require('./_cors');

const ALLOWED_IMAGE_TYPES = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif'
};

function hasValidImageMagicBytes(buffer, ext) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
  if (ext === '.png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47;
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    return buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF;
  }
  if (ext === '.gif') {
    const hdr = buffer.slice(0, 6).toString('ascii');
    return hdr === 'GIF87a' || hdr === 'GIF89a';
  }
  if (ext === '.webp') {
    return buffer.slice(0, 4).toString('ascii') === 'RIFF' && buffer.slice(8, 12).toString('ascii') === 'WEBP';
  }
  return false;
}

function scanImageDir(dirPath, urlPrefix, category, seenUrls) {
  const results = [];
  if (!fs.existsSync(dirPath)) return results;
  for (const f of fs.readdirSync(dirPath)) {
    if (!/\.(png|jpe?g|webp|gif)$/i.test(f)) continue;
    const url = `${urlPrefix}/${f}`;
    if (seenUrls.has(url)) continue;
    seenUrls.add(url);
    results.push({
      url,
      name: f.replace(/^(upload-)?\d+-/, '').replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '),
      category
    });
  }
  return results;
}

const DEFAULT_BRAND_IMAGES = [
  { url: '/img/team/sanchit-khandelwal.webp', name: 'Founder Portrait (Sanchit)', category: 'Team' },
  { url: '/img/about.webp', name: 'Vyaaptam Office & Team', category: 'General' },
  { url: '/img/hero.webp', name: 'Hero Workspace Strategy', category: 'General' },
  { url: '/img/blog-ctwa-india-2027.webp', name: 'Meta Click-to-WhatsApp Ads 2027', category: 'Marketing' },
  { url: '/img/blog-agency.webp', name: 'Digital Agency Strategy', category: 'Marketing' },
  { url: '/img/blog-seo.webp', name: 'Local SEO Checklist', category: 'SEO' },
  { url: '/img/blog-legal.webp', name: 'GST & Legal Compliance', category: 'Legal' },
  { url: '/img/vyaaptam-logo.png', name: 'Vyaaptam Brand Logo', category: 'Branding' }
];

exports.handler = async (event) => {
  const corsHeaders = getCorsHeaders(event, 'GET, POST, OPTIONS');

  if (event.httpMethod === 'OPTIONS') {
    return handlePreflight(event, 'GET, POST, OPTIONS');
  }

  // Require Admin Studio authentication for media gallery listing and uploads
  const auth = await verifyAdminRequest(event);
  if (!auth.authenticated) {
    return {
      statusCode: auth.statusCode || 401,
      headers: corsHeaders,
      body: JSON.stringify({ error: auth.error || 'Unauthorized. Please sign in to Vyaaptam Studio.' })
    };
  }

  // 1. GET: Return list of all available images (team + uploads + defaults)
  if (event.httpMethod === 'GET') {
    try {
      const seen = new Set();
      const teamDirs = [
        path.join(__dirname, '../../site/img/team'),
        path.join(__dirname, '../../dist/img/team')
      ];
      const uploadDirs = [
        path.join(__dirname, '../../site/img/uploads'),
        path.join(__dirname, '../../dist/img/uploads')
      ];

      const teamList = teamDirs.flatMap(d => scanImageDir(d, '/img/team', 'Team', seen));
      const uploadedList = uploadDirs.flatMap(d => scanImageDir(d, '/img/uploads', 'Uploads', seen));
      const defaultList = DEFAULT_BRAND_IMAGES.filter(img => {
        if (seen.has(img.url)) return false;
        seen.add(img.url);
        return true;
      });

      const allImages = [...teamList, ...uploadedList, ...defaultList];
      return {
        statusCode: 200,
        headers: corsHeaders,
        body: JSON.stringify({ images: allImages })
      };
    } catch (err) {
      console.error('List images error:', err);
      return {
        statusCode: 200,
        headers: corsHeaders,
        body: JSON.stringify({ images: DEFAULT_BRAND_IMAGES })
      };
    }
  }

  // 2. POST: Handle image upload
  if (event.httpMethod === 'POST') {
    try {
      const { filename, dataUrl, folder } = JSON.parse(event.body || '{}');

      if (!dataUrl || !filename) {
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ error: 'Image data and filename are required.' })
        };
      }

      // Parse dataUrl: data:image/png;base64,....
      const matches = dataUrl.match(/^data:([A-Za-z-+\/]+);base64,(.+)$/);
      if (!matches || matches.length !== 3) {
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ error: 'Invalid base64 image data URL.' })
        };
      }

      const mimeType = matches[1].toLowerCase();
      if (!ALLOWED_IMAGE_TYPES[mimeType]) {
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ error: 'Only PNG, JPG, WEBP, and GIF images are allowed.' })
        };
      }

      const buffer = Buffer.from(matches[2], 'base64');

      // Max 10MB limit
      if (buffer.length > 10 * 1024 * 1024) {
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ error: 'File size exceeds 10MB limit.' })
        };
      }

      // Determine safe raster extension & verify file magic bytes
      let ext = path.extname(filename).toLowerCase();
      if (!ext || !/\.(png|jpe?g|webp|gif)$/i.test(ext)) {
        ext = ALLOWED_IMAGE_TYPES[mimeType];
      }

      if (!hasValidImageMagicBytes(buffer, ext)) {
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({ error: 'Uploaded file content does not match a valid PNG, JPG, WEBP, or GIF image.' })
        };
      }

      const safeBase = path.basename(filename, ext).replace(/[^a-z0-9_-]/gi, '-').toLowerCase();
      const targetFolder = folder === 'team' ? 'team' : 'uploads';
      const prefix = targetFolder === 'team' ? 'team' : 'upload';
      const finalName = `${prefix}-${Date.now()}-${safeBase}${ext}`;

      const uploadDir = path.join(__dirname, '../../site/img', targetFolder);
      if (!fs.existsSync(uploadDir)) {
        fs.mkdirSync(uploadDir, { recursive: true });
      }

      const destPath = path.join(uploadDir, finalName);
      fs.writeFileSync(destPath, buffer);

      // Keep dist/ synced so production server.js serves uploaded images immediately
      const distRoot = path.join(__dirname, '../../dist');
      if (fs.existsSync(distRoot)) {
        const distImgDir = path.join(distRoot, 'img', targetFolder);
        if (!fs.existsSync(distImgDir)) {
          fs.mkdirSync(distImgDir, { recursive: true });
        }
        fs.writeFileSync(path.join(distImgDir, finalName), buffer);
      }

      const publicUrl = `/img/${targetFolder}/${finalName}`;

      return {
        statusCode: 200,
        headers: corsHeaders,
        body: JSON.stringify({
          success: true,
          url: publicUrl,
          filename: finalName,
          size: buffer.length
        })
      };
    } catch (err) {
      console.error('Upload error:', err);
      return {
        statusCode: 500,
        headers: corsHeaders,
        body: JSON.stringify({ error: 'Failed to upload image: ' + err.message })
      };
    }
  }

  return { statusCode: 405, headers: corsHeaders, body: 'Method Not Allowed' };
};
