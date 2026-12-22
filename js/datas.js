/* ==========================================================================
   SITE CONFIGURATION, CATEGORY FOLDERS, SEO ALT HELPER & METADATA
   ========================================================================== */

const SITE_CONFIG = {
  // Root image folder (still scanned as a fallback if images sit outside subfolders)
  imageFolder: 'images/',
  scanRootFolder: true,

  // Auto-scanned category subfolders:
  // Save 1.webp, 2.webp, 3.webp ... inside each respective folder.
  categories: [
    { key: 'flowers',  label: 'Flowers',  folder: 'images/flowers/'  },
    { key: 'leaves',   label: 'Leaves',   folder: 'images/leaves/'   },
    { key: 'foliages', label: 'Foliages', folder: 'images/foliages/' },
    { key: 'others',   label: 'Others',   folder: 'images/others/'   },
  ],

  // Supported naming sequence per folder: 1.webp, 2.webp, ... 300.webp (up to 1000.webp)
  imageExtension: '.webp',
  maxImagesPerCategory: 1000,

  // Rapid background discovery chunk per folder (updates LOADED & category tabs quickly)
  scanChunkSize: 20,

  // Number of cards painted into the masonry grid per scroll batch (prevents browser lag)
  renderBatchSize: 24,

  // Stops scanning a folder after this many consecutive missing filenames
  // (Allows gaps if you delete/skip several numbers)
  consecutiveMissLimit: 15,

  // Automatically check folders for newly saved images every 15 seconds (0 = off)
  autoPollIntervalMs: 15000,

  // Visual assets stored in `assets/` (update to .webp here only if you convert these too)
  assets: {
    logo: 'assets/logo.png',
    heroBg: 'assets/hero.jpg',
    visionBg: 'assets/vision-bg.jpg',
    missionBg: 'assets/mission-bg.jpg',
  },

  // Automatic SEO Alt-Text Templates (Self-Seeded 4-Season Monsoon Flora)
  seo: {
    brandName: 'Beyond Sustainability — The Continuity',
    creditText: 'Photo: Beyond Sustainability — The Continuity (In-Situ Nature Archive)',
    archiveContext: '2-year 4-season monsoon documentation of self-seeded flora',
    categorySubjects: {
      flowers:  'self-seeded wild flower blooming naturally in monsoon season',
      leaves:   'self-seeded spontaneous plant leaf and natural venation',
      foliages: 'self-seeded wild plant foliage thriving across seasonal monsoons',
      others:   'self-seeded seasonal flora, soil and living monsoon habitat',
    },
  },

  // Optional: Connect a lightweight backend/Cloudflare Worker/Firebase URL
  // for global download counts across all visitors. Leave blank for localStorage.
  downloadCounterEndpoint: '',

// Live global visitor counter endpoint for GitHub Pages.
  // Supports a free GoatCounter JSON endpoint (e.g. 'https://yourcode.goatcounter.com/counter/TOTAL.json')
  // OR a Cloudflare Worker returning { count: 123 }. Leave blank for automatic local session counting.
  visitorCounterEndpoint: '',


};

const SITE_CONTENT = {
  heroEyebrow: 'IN-SITU FIELD ARCHIVE · RAW & UNEDITED',
  heroTitle: 'NATURE STOCK IMAGES',
  heroSubtitle:
    'Raw, unedited photographs of self-seeded plants grown and blooming naturally across all four monsoon seasons—offered freely for educators, researchers, creators and stewards of the Earth. Every image herein holds wisdom beyond visual beauty: SEE, OBSERVE, UNDERSTAND, LEARN and APPLY.',
  heroTier2:
    'Self-Seeded Monsoon Flora · 2-Year 4-Season Documentation · Budget Smartphone Captures · Aligned with UNESCO ESD & UN SDG 12',

  aboutLead:
    'Collected over nearly two years across all four seasonal monsoon cycles, every photograph in this archive documents self-seeded plants that emerged and bloomed on their own—captured raw on a budget smartphone with zero expensive cameras and zero rendering or polishing software.',

  visionText:
    'A world where authentic ecological documentation belongs to everyone—cultivating deeper reverence, scientific clarity and intergenerational continuity with the natural Earth while bringing nature close to humanity at near-zero cost.',

  missionText:
    'To inspire a daily habit of observing nature right where we are—without needing to travel far—by noticing the self-seeded plants, flowers, leaves, foliages, trees and soil emerging across seasons around us and developing a green mindset that extends our individual contribution towards saving our planet. To document, preserve and openly share raw in-situ nature imagery—empowering classrooms, researchers, creators and communities to tell truthful stories that safeguard biodiversity beyond sustainability.',

  footerQuote:
    '“We do not inherit the Earth from our ancestors; we hold its continuity in trust for every living form yet to arrive.”',
};

/**
 * OPTIONAL METADATA OVERRIDES
 * You do NOT need to add entries here for images to appear or get SEO alt text.
 * Any numbered image saved in `images/flowers/`, `images/leaves/`, `images/foliages/`,
 * or `images/others/` auto-loads into its category with full monsoon flora alt text.
 */
const IMAGE_METADATA = {
  // Subfolder examples:
  // 'flowers/1':  { title: 'Northeast Monsoon Wild Bloom', location: 'Tamil Nadu' },
  // 'leaves/1':   { title: 'Spontaneous Seedling Leaf Veins', location: 'Tamil Nadu' },
  // 'foliages/1': { title: 'Rain-Fed Self-Seeded Canopy', location: 'Tamil Nadu' },
  // 'others/1':   { title: 'Monsoon Soil & Moss Regeneration', location: 'Tamil Nadu' },
};

/**
 * AUTOMATIC SEO ALT-TEXT HELPER
 * Builds descriptive, search-friendly alt text highlighting self-seeded plants
 * documented across all 4 monsoon seasons over 2 years.
 */
function buildSeoAltText({ id, category, orientation, customTitle = '', location = '', customAlt = '' }) {
  if (customAlt && customAlt.trim()) {
    return customAlt.trim();
  }

  const seo = SITE_CONFIG.seo || {};
  const subjects = seo.categorySubjects || {};
  const subject = subjects[category] || 'self-seeded in-situ nature photograph';
  const archiveContext = seo.archiveContext || '2-year 4-season monsoon documentation of self-seeded flora';
  const paddedId = String(id).padStart(3, '0');
  const frameNote = orientation ? `${orientation} frame` : 'native frame';
  const placeNote = location ? ` observed in ${location}` : '';

  if (customTitle && customTitle.trim()) {
    return `${customTitle.trim()} — raw unedited ${subject}${placeNote} (${frameNote}), ${archiveContext} by Beyond Sustainability`;
  }

  return `Raw unedited ${subject}${placeNote} (${frameNote}) — ${archiveContext} #${paddedId}, unpolished smartphone capture by Beyond Sustainability`;
}