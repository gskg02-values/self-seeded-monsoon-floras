/* ==========================================================================
   NATURE STOCK IMAGES — CATEGORY & ORIENTATION AUTO-DISCOVERY + SEO TELEMETRY
   ========================================================================== */

(() => {
  'use strict';

  const STORAGE_KEY_DOWNLOADS = 'continuity_nature_downloads_v1';

  const DEFAULT_CATEGORIES = [
    { key: 'flowers',  label: 'Flowers',  folder: 'images/flowers/'  },
    { key: 'leaves',   label: 'Leaves',   folder: 'images/leaves/'   },
    { key: 'foliages', label: 'Foliages', folder: 'images/foliages/' },
    { key: 'others',   label: 'Others',   folder: 'images/others/'   },
  ];

  const ORIENTATION_LABELS = {
    all: 'All Frames',
    landscape: 'Landscape',
    portrait: 'Portrait',
    square: 'Square',
  };

  const state = {
    sources: [],           // Per-folder scanning trackers
    isScanning: false,

    photos: [],            // { uid, id, category, categoryLabel, src, width, height, orientation, title, alt, location }
    filteredPhotos: [],
    activeCategory: 'all',
    activeOrientation: 'all',
    searchQuery: '',

    columnCount: 4,
    columns: [],
    columnHeights: [],

    downloadCount: 0,
    lightboxIndex: -1,
    zoomLevel: 1,
  };

  // DOM References
  const el = {
    logoSlot: document.getElementById('logo-slot'),
    brandLogo: document.getElementById('brand-logo'),
    heroBg: document.getElementById('hero-bg'),
    visionBg: document.getElementById('vision-bg'),
    missionBg: document.getElementById('mission-bg'),

    loadedCounter: document.getElementById('loaded-counter'),
    downloadCounter: document.getElementById('download-counter'),
    archiveStatus: document.getElementById('archive-status'),

    masonryGrid: document.getElementById('masonry-grid'),
    emptyState: document.getElementById('empty-state'),
    emptyTitle: document.getElementById('empty-title'),
    emptyCopy: document.getElementById('empty-copy'),

    categoryButtons: document.querySelectorAll('.filter-btn[data-category]'),
    orientationButtons: document.querySelectorAll('.filter-btn[data-orientation]'),
    searchInput: document.getElementById('search-input'),
    rescanBtn: document.getElementById('rescan-btn'),
    loaderRing: document.getElementById('loader-ring'),
    loadMoreBtn: document.getElementById('load-more-btn'),
    scrollSentinel: document.getElementById('scroll-sentinel'),

    lightbox: document.getElementById('lightbox'),
    lbBackdrop: document.getElementById('lightbox-backdrop'),
    lbImage: document.getElementById('lb-image'),
    lbId: document.getElementById('lb-id'),
    lbTitle: document.getElementById('lb-title'),
    lbDims: document.getElementById('lb-dims'),
    lbZoomLevel: document.getElementById('lb-zoom-level'),
    lbZoomIn: document.getElementById('lb-zoom-in'),
    lbZoomOut: document.getElementById('lb-zoom-out'),
    lbDownload: document.getElementById('lb-download'),
    lbClose: document.getElementById('lb-close'),
    lbPrev: document.getElementById('lb-prev'),
    lbNext: document.getElementById('lb-next'),
  };

  const CATEGORY_MAP = {};

  function getCategories() {
    return Array.isArray(SITE_CONFIG.categories) && SITE_CONFIG.categories.length
      ? SITE_CONFIG.categories
      : DEFAULT_CATEGORIES;
  }

  function getMaxPerCategory() {
    return SITE_CONFIG.maxImagesPerCategory || SITE_CONFIG.maxImages || 1000;
  }

  function getBatchPerCategory() {
    return SITE_CONFIG.batchSizePerCategory || SITE_CONFIG.batchSize || 12;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  /* ------------------------------------------------------------------------
     INITIALIZATION & ASSETS
     ------------------------------------------------------------------------ */
  function init() {
    initSources();
    applyContentAndAssets();
    initDownloadCounter();
    setupMasonryColumns();
    bindEvents();
    setupInfiniteScroll();

    // Begin progressive auto-discovery across all category folders
    scanNextBatch();

    // Optional background check for newly saved images
    if (SITE_CONFIG.autoPollIntervalMs > 0) {
      setInterval(() => {
        if (!state.isScanning && allSourcesReachedEnd()) {
          checkForNewUploads(true);
        }
      }, SITE_CONFIG.autoPollIntervalMs);
    }
  }

  function initSources() {
    state.sources = [];

    getCategories().forEach((cat) => {
      CATEGORY_MAP[cat.key] = cat;
      state.sources.push({
        sourceKey: cat.key,
        category: cat.key,
        label: cat.label,
        folder: cat.folder,
        nextProbeId: 1,
        highestFoundId: 0,
        consecutiveMisses: 0,
        reachedEnd: false,
      });
    });

    if (SITE_CONFIG.scanRootFolder !== false && SITE_CONFIG.imageFolder) {
      state.sources.push({
        sourceKey: 'root',
        category: 'others',
        label: 'Others',
        folder: SITE_CONFIG.imageFolder,
        nextProbeId: 1,
        highestFoundId: 0,
        consecutiveMisses: 0,
        reachedEnd: false,
      });
    }
  }

  function applyContentAndAssets() {
    const mapText = (id, text) => {
      const node = document.getElementById(id);
      if (node && text) node.textContent = text;
    };

    mapText('hero-eyebrow', SITE_CONTENT.heroEyebrow);
    mapText('hero-title', SITE_CONTENT.heroTitle);
    mapText('hero-subtitle', SITE_CONTENT.heroSubtitle);
    mapText('hero-tier2', SITE_CONTENT.heroTier2);
    mapText('about-lead', SITE_CONTENT.aboutLead);
    mapText('vision-text', SITE_CONTENT.visionText);
    mapText('mission-text', SITE_CONTENT.missionText);
    mapText('footer-quote', SITE_CONTENT.footerQuote);

    el.brandLogo.src = SITE_CONFIG.assets.logo;
    el.brandLogo.addEventListener('error', () => {
      el.logoSlot.classList.add('use-fallback');
    });

    applyBackgroundIfExists(el.heroBg, SITE_CONFIG.assets.heroBg);
    applyBackgroundIfExists(el.visionBg, SITE_CONFIG.assets.visionBg);
    applyBackgroundIfExists(el.missionBg, SITE_CONFIG.assets.missionBg);
  }

  function applyBackgroundIfExists(targetEl, src) {
    if (!targetEl || !src) return;
    const probe = new Image();
    probe.onload = () => {
      targetEl.style.backgroundImage = `url('${src}')`;
    };
    probe.src = src;
  }

  /* ------------------------------------------------------------------------
     LIVE COUNTERS (TOP HUD + CATEGORY BADGES + ORIENTATION BADGES)
     ------------------------------------------------------------------------ */
  function updateAllCounters(pulseHud = true) {
    const total = state.photos.length;
    el.loadedCounter.textContent = total.toLocaleString();
    if (pulseHud) {
      pulseElement(el.loadedCounter.closest('.counter-pill'));
    }

    const catCounts = { all: total };
    getCategories().forEach((cat) => {
      catCounts[cat.key] = 0;
    });

    for (const photo of state.photos) {
      if (catCounts[photo.category] !== undefined) {
        catCounts[photo.category] += 1;
      } else {
        catCounts.others = (catCounts.others || 0) + 1;
      }
    }

    Object.entries(catCounts).forEach(([key, val]) => {
      const badge = document.getElementById(`count-cat-${key}`);
      if (badge) badge.textContent = val.toLocaleString();
    });

    updateOrientationCounters();
  }

  function updateOrientationCounters() {
    const oriCounts = { all: 0, landscape: 0, portrait: 0, square: 0 };

    for (const photo of state.photos) {
      if (state.activeCategory !== 'all' && photo.category !== state.activeCategory) {
        continue;
      }
      oriCounts.all += 1;
      if (oriCounts[photo.orientation] !== undefined) {
        oriCounts[photo.orientation] += 1;
      }
    }

    Object.entries(oriCounts).forEach(([key, val]) => {
      const badge = document.getElementById(`count-ori-${key}`);
      if (badge) badge.textContent = val.toLocaleString();
    });
  }

  function initDownloadCounter() {
    const saved = parseInt(localStorage.getItem(STORAGE_KEY_DOWNLOADS), 10);
    state.downloadCount = Number.isFinite(saved) ? saved : 0;
    el.downloadCounter.textContent = state.downloadCount.toLocaleString();
  }

  function incrementDownloadCounter(photo) {
    state.downloadCount += 1;
    localStorage.setItem(STORAGE_KEY_DOWNLOADS, String(state.downloadCount));
    el.downloadCounter.textContent = state.downloadCount.toLocaleString();
    pulseElement(el.downloadCounter.closest('.counter-pill'));

    if (SITE_CONFIG.downloadCounterEndpoint) {
      fetch(SITE_CONFIG.downloadCounterEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: photo.uid,
          imageId: photo.id,
          category: photo.category,
          orientation: photo.orientation,
        }),
      }).catch(() => {});
    }
  }

  function pulseElement(node) {
    if (!node) return;
    node.classList.remove('is-pulsing');
    void node.offsetWidth;
    node.classList.add('is-pulsing');
    setTimeout(() => node.classList.remove('is-pulsing'), 450);
  }

  /* ------------------------------------------------------------------------
     STRUCTURED DATA (SCHEMA.ORG IMAGEGALLERY FOR GOOGLE IMAGES)
     ------------------------------------------------------------------------ */
  function syncImageSchema() {
    if (!state.photos.length) return;

    const originUrl = window.location.href.replace(/#.*$/, '');
    const creditText =
      (SITE_CONFIG.seo && SITE_CONFIG.seo.creditText) ||
      'Photo: Beyond Sustainability — The Continuity (In-Situ Nature Archive)';

    const schemaPayload = {
      '@context': 'https://schema.org',
      '@type': 'ImageGallery',
      name: SITE_CONTENT.heroTitle || 'Nature Stock Images',
      description: SITE_CONTENT.heroSubtitle || '',
      url: originUrl,
      hasPart: state.photos.map((photo) => {
        let absoluteUrl = photo.src;
        try {
          absoluteUrl = new URL(photo.src, originUrl).href;
        } catch (_) {}

        return {
          '@type': 'ImageObject',
          contentUrl: absoluteUrl,
          name: photo.title,
          description: photo.alt,
          width: photo.width,
          height: photo.height,
          creditText,
          copyrightNotice: '© 2026 Beyond Sustainability — The Continuity',
          acquireLicensePage: originUrl,
        };
      }),
    };

    let scriptTag = document.getElementById('archive-image-schema');
    if (!scriptTag) {
      scriptTag = document.createElement('script');
      scriptTag.type = 'application/ld+json';
      scriptTag.id = 'archive-image-schema';
      document.head.appendChild(scriptTag);
    }
    scriptTag.textContent = JSON.stringify(schemaPayload);
  }

  /* ------------------------------------------------------------------------
     PROGRESSIVE MULTI-FOLDER AUTO-DISCOVERY ENGINE
     ------------------------------------------------------------------------ */
  function probeImage(source, id) {
    return new Promise((resolve) => {
      const src = `${source.folder}${id}${SITE_CONFIG.imageExtension}`;
      const img = new Image();

      img.onload = () => {
        const w = img.naturalWidth || 1;
        const h = img.naturalHeight || 1;
        const ratio = w / h;
        let orientation = 'square';
        if (ratio > 1.12) orientation = 'landscape';
        else if (ratio < 0.88) orientation = 'portrait';

        const meta =
          IMAGE_METADATA[`${source.sourceKey}/${id}`] ||
          (source.sourceKey === 'root' ? IMAGE_METADATA[id] : null) ||
          {};

        const resolvedCategory =
          meta.category && CATEGORY_MAP[meta.category]
            ? meta.category
            : source.category;
        const categoryLabel = CATEGORY_MAP[resolvedCategory]?.label || 'Others';
        const displayTitle =
          meta.title || `${categoryLabel} Capture #${String(id).padStart(3, '0')}`;

        // Automatic SEO Alt-Text generation via helper in datas.js
        const seoAlt =
          typeof buildSeoAltText === 'function'
            ? buildSeoAltText({
                id,
                category: resolvedCategory,
                orientation,
                customTitle: meta.title || '',
                location: meta.location || '',
                customAlt: meta.alt || '',
              })
            : displayTitle;

        resolve({
          exists: true,
          photo: {
            uid: `${source.sourceKey}-${id}`,
            id,
            category: resolvedCategory,
            categoryLabel,
            src,
            width: w,
            height: h,
            orientation,
            title: displayTitle,
            alt: seoAlt,
            location: meta.location || '',
          },
        });
      };

      img.onerror = () => resolve({ exists: false, id });
      img.src = src;
    });
  }

  function getSourcesForActiveView() {
    if (state.activeCategory === 'all') {
      return state.sources.filter((s) => !s.reachedEnd);
    }
    return state.sources.filter(
      (s) =>
        !s.reachedEnd &&
        (s.category === state.activeCategory || s.sourceKey === 'root')
    );
  }

  function allSourcesReachedEnd() {
    return state.sources.every((s) => s.reachedEnd);
  }

  function activeSourcesReachedEnd() {
    return getSourcesForActiveView().length === 0;
  }

  async function scanNextBatch() {
    if (state.isScanning) return;

    const targetSources = getSourcesForActiveView();
    if (targetSources.length === 0) {
      updateArchiveStatus();
      updateEmptyState();
      el.loadMoreBtn.classList.add('hidden');
      return;
    }

    state.isScanning = true;
    el.loaderRing.classList.remove('hidden');
    el.loadMoreBtn.classList.add('hidden');
    updateArchiveStatus('Scanning category folders for nature photographs...');

    const maxPerCat = getMaxPerCategory();
    const batchPerCat = getBatchPerCategory();
    const existingUids = new Set(state.photos.map((p) => p.uid));
    let newlyAdded = 0;

    await Promise.all(
      targetSources.map(async (source) => {
        if (source.nextProbeId > maxPerCat) {
          source.reachedEnd = true;
          return;
        }

        const startId = source.nextProbeId;
        const endId = Math.min(startId + batchPerCat - 1, maxPerCat);

        const ids = [];
        for (let id = startId; id <= endId; id++) {
          ids.push(id);
        }

        const results = await Promise.all(ids.map((id) => probeImage(source, id)));

        for (const res of results) {
          const checkedId = res.exists ? res.photo.id : res.id;
          source.nextProbeId = Math.max(source.nextProbeId, checkedId + 1);

          if (res.exists) {
            source.consecutiveMisses = 0;
            if (res.photo.id > source.highestFoundId) {
              source.highestFoundId = res.photo.id;
            }
            if (!existingUids.has(res.photo.uid)) {
              existingUids.add(res.photo.uid);
              state.photos.push(res.photo);
              newlyAdded += 1;

              if (matchesCurrentFilter(res.photo)) {
                state.filteredPhotos.push(res.photo);
                appendCardToShortestColumn(res.photo);
              }
            }
          } else {
            source.consecutiveMisses += 1;
            if (source.consecutiveMisses >= SITE_CONFIG.consecutiveMissLimit) {
              source.reachedEnd = true;
              break;
            }
          }
        }

        if (source.nextProbeId > maxPerCat) {
          source.reachedEnd = true;
        }
      })
    );

    if (newlyAdded > 0) {
      updateAllCounters(true);
      syncImageSchema();
    } else {
      updateAllCounters(false);
    }

    state.isScanning = false;
    el.loaderRing.classList.add('hidden');
    updateEmptyState();

    if (!activeSourcesReachedEnd()) {
      el.loadMoreBtn.classList.remove('hidden');
    }

    updateArchiveStatus();
  }

  async function checkForNewUploads(silent = false) {
    if (state.isScanning) return;
    if (!silent) el.rescanBtn.classList.add('is-spinning');

    state.sources.forEach((source) => {
      if (source.reachedEnd) {
        source.nextProbeId = source.highestFoundId + 1;
        source.consecutiveMisses = 0;
        source.reachedEnd = false;
      }
    });

    await scanNextBatch();

    if (!silent) {
      setTimeout(() => el.rescanBtn.classList.remove('is-spinning'), 400);
    }
  }

  function updateEmptyState() {
    const hasVisible = state.filteredPhotos.length > 0;
    el.emptyState.classList.toggle('hidden', hasVisible);
    if (hasVisible) return;

    if (state.photos.length === 0) {
      el.emptyTitle.textContent = 'No numbered images detected yet.';
      el.emptyCopy.innerHTML =
        'Save your photographs as <code>1.jpg</code>, <code>2.jpg</code>, <code>3.jpg</code> ... inside ' +
        '<code>images/flowers/</code>, <code>images/leaves/</code>, <code>images/foliages/</code>, or ' +
        '<code>images/others/</code>, then click <strong>Sync Folder</strong>.';
    } else if (state.searchQuery.trim()) {
      el.emptyTitle.textContent = 'No matching captures found.';
      el.emptyCopy.textContent = `No images matched "${state.searchQuery.trim()}". Try another ID, category, orientation, or keyword.`;
    } else if (state.activeOrientation !== 'all') {
      const catName =
        state.activeCategory === 'all'
          ? 'any category'
          : CATEGORY_MAP[state.activeCategory]?.label || state.activeCategory;
      const oriName = ORIENTATION_LABELS[state.activeOrientation] || state.activeOrientation;
      el.emptyTitle.textContent = `No ${oriName.toLowerCase()} images in ${catName}.`;
      el.emptyCopy.innerHTML =
        'Switch the <strong>Frame</strong> filter back to <code>All</code> or select another category.';
    } else {
      const cat = CATEGORY_MAP[state.activeCategory];
      const label = cat ? cat.label : 'this category';
      const folder = cat ? cat.folder : SITE_CONFIG.imageFolder;
      el.emptyTitle.textContent = `No ${label.toLowerCase()} captures loaded yet.`;
      el.emptyCopy.innerHTML =
        `Save numbered images (<code>1.jpg</code>, <code>2.jpg</code> ...) inside <code>${folder}</code>, then click <strong>Sync Folder</strong>.`;
    }
  }

  function updateArchiveStatus(customText) {
    if (customText) {
      el.archiveStatus.textContent = customText;
      return;
    }

    const total = state.photos.length;
    const shown = state.filteredPhotos.length;
    const catLabel =
      state.activeCategory === 'all'
        ? 'All Categories'
        : CATEGORY_MAP[state.activeCategory]?.label || state.activeCategory;
    const oriSuffix =
      state.activeOrientation === 'all'
        ? ''
        : ` · ${ORIENTATION_LABELS[state.activeOrientation]}`;

    if (total === 0) {
      el.archiveStatus.textContent =
        'Awaiting numbered captures in images/flowers/, leaves/, foliages/, or others/';
    } else if (activeSourcesReachedEnd()) {
      el.archiveStatus.textContent = `Showing ${shown} in ${catLabel}${oriSuffix} (${total} total loaded) · Folders synced`;
    } else {
      el.archiveStatus.textContent = `Showing ${shown} in ${catLabel}${oriSuffix} (${total} total loaded) · Scroll for more`;
    }
  }

  /* ------------------------------------------------------------------------
     SHORTEST-COLUMN ZERO-CROP MASONRY LAYOUT
     ------------------------------------------------------------------------ */
  function getTargetColumnCount() {
    const w = window.innerWidth;
    if (w >= 1240) return 4;
    if (w >= 860) return 3;
    if (w >= 540) return 2;
    return 1;
  }

  function setupMasonryColumns() {
    state.columnCount = getTargetColumnCount();
    el.masonryGrid.innerHTML = '';
    state.columns = [];
    state.columnHeights = [];

    for (let i = 0; i < state.columnCount; i++) {
      const col = document.createElement('div');
      col.className = 'masonry-column';
      el.masonryGrid.appendChild(col);
      state.columns.push(col);
      state.columnHeights.push(0);
    }
  }

  function rebuildGrid() {
    setupMasonryColumns();
    state.filteredPhotos = state.photos.filter(matchesCurrentFilter);
    for (const photo of state.filteredPhotos) {
      appendCardToShortestColumn(photo);
    }
    updateOrientationCounters();
    updateEmptyState();
    updateArchiveStatus();

    el.loadMoreBtn.classList.toggle('hidden', activeSourcesReachedEnd() || state.isScanning);
  }

  function appendCardToShortestColumn(photo) {
    let shortestIdx = 0;
    for (let i = 1; i < state.columnHeights.length; i++) {
      if (state.columnHeights[i] < state.columnHeights[shortestIdx]) {
        shortestIdx = i;
      }
    }

    const card = createPhotoCard(photo);
    state.columns[shortestIdx].appendChild(card);

    state.columnHeights[shortestIdx] += photo.height / photo.width + 0.28;
  }

  function createPhotoCard(photo) {
    const idLabel = `#${String(photo.id).padStart(3, '0')}`;
    const safeTitle = escapeHtml(photo.title);
    const safeAlt = escapeHtml(photo.alt);

    const card = document.createElement('article');
    card.className = 'photo-card';
    card.dataset.uid = photo.uid;

    card.innerHTML = `
      <div class="photo-frame" title="Click to inspect full resolution">
        <img
          src="${photo.src}"
          alt="${safeAlt}"
          width="${photo.width}"
          height="${photo.height}"
          loading="lazy"
          decoding="async"
        />
        <span class="photo-badge-id">${idLabel}</span>
        <span class="photo-badge-dims">${photo.width} &times; ${photo.height}</span>
      </div>
      <div class="photo-meta">
        <span class="photo-title">${safeTitle}</span>
        <span class="photo-orient">${photo.categoryLabel} &middot; ${photo.orientation}</span>
      </div>
      <div class="card-tabs">
        <button type="button" class="card-tab card-tab--zoom" aria-label="Zoom ${safeTitle}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="11" cy="11" r="7"/>
            <line x1="21" y1="21" x2="16.65" y2="16.65"/>
            <line x1="11" y1="8" x2="11" y2="14"/>
            <line x1="8" y1="11" x2="14" y2="11"/>
          </svg>
          <span>Zoom</span>
        </button>
        <button type="button" class="card-tab card-tab--download" aria-label="Download ${safeTitle}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 3v12m0 0l-4-4m4 4l4-4M4 19h16"/>
          </svg>
          <span>Download</span>
        </button>
      </div>
    `;

    card.querySelector('.photo-frame').addEventListener('click', () => openLightboxByUid(photo.uid));
    card.querySelector('.card-tab--zoom').addEventListener('click', () => openLightboxByUid(photo.uid));
    card.querySelector('.card-tab--download').addEventListener('click', () => triggerDownload(photo));

    return card;
  }

  /* ------------------------------------------------------------------------
     DOWNLOAD HANDLER
     ------------------------------------------------------------------------ */
  function triggerDownload(photo) {
    const link = document.createElement('a');
    link.href = photo.src;
    link.download = `nature-insitu-${photo.category}-${String(photo.id).padStart(4, '0')}${SITE_CONFIG.imageExtension}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    incrementDownloadCounter(photo);
  }

  /* ------------------------------------------------------------------------
     COMBINED CATEGORY + ORIENTATION FILTER & SEARCH
     ------------------------------------------------------------------------ */
  function matchesCurrentFilter(photo) {
    const catOk =
      state.activeCategory === 'all' || photo.category === state.activeCategory;
    if (!catOk) return false;

    const oriOk =
      state.activeOrientation === 'all' || photo.orientation === state.activeOrientation;
    if (!oriOk) return false;

    const q = state.searchQuery.trim().toLowerCase();
    if (!q) return true;

    const cleanQ = q.replace(/^#/, '');
    return (
      String(photo.id).includes(cleanQ) ||
      photo.category.includes(q) ||
      photo.categoryLabel.toLowerCase().includes(q) ||
      photo.orientation.includes(q) ||
      photo.title.toLowerCase().includes(q) ||
      photo.alt.toLowerCase().includes(q) ||
      photo.location.toLowerCase().includes(q)
    );
  }

  /* ------------------------------------------------------------------------
     LIGHTBOX WITH INTERACTIVE ZOOM
     ------------------------------------------------------------------------ */
  function openLightboxByUid(uid) {
    const idx = state.filteredPhotos.findIndex((p) => p.uid === uid);
    if (idx === -1) return;
    state.lightboxIndex = idx;
    renderLightbox();
    el.lightbox.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }

  function renderLightbox() {
    const photo = state.filteredPhotos[state.lightboxIndex];
    if (!photo) return;

    state.zoomLevel = 1;
    applyZoom();

    el.lbImage.src = photo.src;
    el.lbImage.alt = photo.alt;
    el.lbId.textContent = `${photo.categoryLabel.toUpperCase()} · #${String(photo.id).padStart(3, '0')}`;
    el.lbTitle.textContent = photo.location ? `${photo.title} — ${photo.location}` : photo.title;
    el.lbDims.textContent = `${photo.width} × ${photo.height}px · ${photo.orientation}`;
  }

  function closeLightbox() {
    el.lightbox.classList.add('hidden');
    document.body.style.overflow = '';
  }

  function stepLightbox(delta) {
    if (state.filteredPhotos.length === 0) return;
    state.lightboxIndex =
      (state.lightboxIndex + delta + state.filteredPhotos.length) % state.filteredPhotos.length;
    renderLightbox();
  }

  function adjustZoom(delta) {
    state.zoomLevel = Math.min(3, Math.max(1, +(state.zoomLevel + delta).toFixed(2)));
    applyZoom();
  }

  function applyZoom() {
    el.lbImage.style.transform = `scale(${state.zoomLevel})`;
    el.lbImage.style.cursor = state.zoomLevel > 1 ? 'zoom-out' : 'zoom-in';
    el.lbZoomLevel.textContent = `${Math.round(state.zoomLevel * 100)}%`;
  }

  /* ------------------------------------------------------------------------
     EVENTS & INFINITE SCROLL
     ------------------------------------------------------------------------ */
  function bindEvents() {
    // Reliable smooth scroll for Back to Top & Top-Left Logo
    document.querySelectorAll('.back-to-top, .brand-lockup').forEach((trigger) => {
      trigger.addEventListener('click', (e) => {
        e.preventDefault();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    // One-click copy for classroom/project attribution credit
    const copyCreditBtn = document.getElementById('copy-credit-btn');
    const creditLineText = document.getElementById('credit-line-text');
    if (copyCreditBtn && creditLineText) {
      copyCreditBtn.addEventListener('click', () => {
        navigator.clipboard?.writeText(creditLineText.textContent.trim()).then(() => {
          const original = copyCreditBtn.textContent;
          copyCreditBtn.textContent = 'Copied!';
          setTimeout(() => {
            copyCreditBtn.textContent = original;
          }, 1800);
        });
      });
    }

    // Category filter buttons
    el.categoryButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        el.categoryButtons.forEach((b) => {
          b.classList.remove('is-active');
          b.setAttribute('aria-selected', 'false');
        });
        btn.classList.add('is-active');
        btn.setAttribute('aria-selected', 'true');
        state.activeCategory = btn.dataset.category;
        rebuildGrid();

        if (!activeSourcesReachedEnd() && state.filteredPhotos.length < getBatchPerCategory()) {
          scanNextBatch();
        }
      });
    });

    // Orientation filter buttons
    el.orientationButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        el.orientationButtons.forEach((b) => {
          b.classList.remove('is-active');
          b.setAttribute('aria-selected', 'false');
        });
        btn.classList.add('is-active');
        btn.setAttribute('aria-selected', 'true');
        state.activeOrientation = btn.dataset.orientation;
        rebuildGrid();

        if (!activeSourcesReachedEnd() && state.filteredPhotos.length < getBatchPerCategory()) {
          scanNextBatch();
        }
      });
    });

    el.searchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      rebuildGrid();
    });

    el.rescanBtn.addEventListener('click', () => checkForNewUploads(false));
    el.loadMoreBtn.addEventListener('click', () => scanNextBatch());

    // Responsive column redistribution
    let resizeTimer;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (getTargetColumnCount() !== state.columnCount) {
          rebuildGrid();
        }
      }, 180);
    });

    // Lightbox controls
    el.lbClose.addEventListener('click', closeLightbox);
    el.lbBackdrop.addEventListener('click', closeLightbox);
    el.lbPrev.addEventListener('click', () => stepLightbox(-1));
    el.lbNext.addEventListener('click', () => stepLightbox(1));
    el.lbZoomIn.addEventListener('click', () => adjustZoom(0.5));
    el.lbZoomOut.addEventListener('click', () => adjustZoom(-0.5));
    el.lbImage.addEventListener('click', () => adjustZoom(state.zoomLevel > 1 ? -state.zoomLevel + 1 : 0.75));
    el.lbDownload.addEventListener('click', () => {
      const photo = state.filteredPhotos[state.lightboxIndex];
      if (photo) triggerDownload(photo);
    });

    // Keyboard navigation
    window.addEventListener('keydown', (e) => {
      if (el.lightbox.classList.contains('hidden')) return;
      if (e.key === 'Escape') closeLightbox();
      else if (e.key === 'ArrowRight') stepLightbox(1);
      else if (e.key === 'ArrowLeft') stepLightbox(-1);
      else if (e.key === '+' || e.key === '=') adjustZoom(0.5);
      else if (e.key === '-') adjustZoom(-0.5);
    });
  }

  function setupInfiniteScroll() {
    if (!('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && !state.isScanning && !activeSourcesReachedEnd()) {
          scanNextBatch();
        }
      },
      { rootMargin: '400px' }
    );
    observer.observe(el.scrollSentinel);
  }

  document.addEventListener('DOMContentLoaded', init);
})();