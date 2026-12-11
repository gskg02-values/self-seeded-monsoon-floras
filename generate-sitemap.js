/**
 * ============================================================================
 * ZERO-CONFIG IMAGE SITEMAP & ROBOTS.TXT GENERATOR
 * Automatically detects your GitHub Pages URL (or CNAME) in GitHub Actions
 * ============================================================================
 */

const fs = require('fs');
const path = require('path');

// Optional manual override (leave blank to auto-detect on GitHub)
const MANUAL_SITE_URL = '';

const FOLDERS_TO_SCAN = [
  'images/flowers',
  'images/leaves',
  'images/foliages',
  'images/others',
  'images',
];

const ALLOWED_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const MAX_IMAGES_PER_URL = 1000;

function resolveSiteUrl() {
  if (MANUAL_SITE_URL.trim()) {
    return MANUAL_SITE_URL.trim().replace(/\/+$/, '');
  }

  // 1. Check if a custom domain CNAME file exists in the repository root
  const cnamePath = path.join(__dirname, 'CNAME');
  if (fs.existsSync(cnamePath)) {
    const domain = fs.readFileSync(cnamePath, 'utf8').trim().split(/\r?\n/)[0];
    if (domain) {
      return `https://${domain.replace(/^https?:\/\//, '').replace(/\/+$/, '')}`;
    }
  }

  // 2. Auto-detect from GitHub Actions environment (owner/repo)
  const ghRepo = process.env.GITHUB_REPOSITORY;
  if (ghRepo && ghRepo.includes('/')) {
    const [owner, repo] = ghRepo.split('/');
    if (repo.toLowerCase() === `${owner.toLowerCase()}.github.io`) {
      return `https://${owner}.github.io`;
    }
    return `https://${owner}.github.io/${repo}`;
  }

  return 'https://your-username.github.io/your-repo';
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function collectImageUrls(siteUrl) {
  const seen = new Set();
  const urls = [];

  for (const relFolder of FOLDERS_TO_SCAN) {
    const absFolder = path.join(__dirname, relFolder);
    if (!fs.existsSync(absFolder)) continue;

    const files = fs
      .readdirSync(absFolder, { withFileTypes: true })
      .filter((entry) => {
        if (!entry.isFile()) return false;
        const ext = path.extname(entry.name).toLowerCase();
        return ALLOWED_EXTENSIONS.has(ext);
      })
      .map((entry) => entry.name)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));

    for (const file of files) {
      const relPath = `${relFolder}/${file}`.replace(/\\/g, '/');
      if (seen.has(relPath)) continue;
      seen.add(relPath);
      urls.push(`${siteUrl}/${encodeURI(relPath)}`);
    }
  }

  return urls;
}

function buildFiles() {
  const siteUrl = resolveSiteUrl();
  const allImages = collectImageUrls(siteUrl);
  const includedImages = allImages.slice(0, MAX_IMAGES_PER_URL);
  const today = new Date().toISOString().split('T')[0];

  const imageXmlEntries = includedImages
    .map(
      (imgUrl) =>
        `    <image:image>\n      <image:loc>${escapeXml(imgUrl)}</image:loc>\n    </image:image>`
    )
    .join('\n');

  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset
  xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
  xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
  <url>
    <loc>${escapeXml(siteUrl)}/</loc>
    <lastmod>${today}</lastmod>
${imageXmlEntries}
  </url>
</urlset>
`;

  const robotsTxt = `User-agent: *
Allow: /

Sitemap: ${siteUrl}/sitemap.xml
`;

  fs.writeFileSync(path.join(__dirname, 'sitemap.xml'), sitemapXml, 'utf8');
  fs.writeFileSync(path.join(__dirname, 'robots.txt'), robotsTxt, 'utf8');

  console.log(`Site URL: ${siteUrl}`);
  console.log(`Generated sitemap.xml (${includedImages.length} images) and robots.txt.`);
}

buildFiles();