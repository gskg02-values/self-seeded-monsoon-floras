/* ==========================================================================
   NATURE STOCK IMAGES — FAST FULL-FOLDER DISCOVERY + LAZY MASONRY RENDERING
   ========================================================================== */

(() => {
  'use strict';

  const STORAGE_KEY_DOWNLOADS = 'continuity_nature_downloads_v1';
  const STORAGE_KEY_VISITORS = 'continuity_nature_visitors_v1';
  const SESSION_KEY_VISITED = 'continuity_nature_session_counted_v1';


  const DEFAULT_CATEGORIES = [
    { key: 'flowers',  label: 'Flowers',  folder: 'images/flowers/'  },
    { key: 'leaves',   label: 'Leaves',   folder: 'images/leaves/'   },
    { key: 'foliages', label: 'Foliages', folder: 'images/foliages/' },
    { key: 'others',   label: 'Others',   folder: 'images/others/'   },
  ];

  const ORIENTATION_LABELS = {
    landscape: 'Landscape',
    portrait: 'Portrait',
    square: 'Square',
  };

  let canUseHead =
    window.location.protocol === 'http:' || window.location.protocol === 'https:';

  const state = {
    sources: [],             // Per-folder discovery trackers
    discoveredUids: new Set(),
    isDiscovering: false,
    isRendering: false,
    renderGeneration: 0,

    photos: [],              // Full discovered catalog across all folders
    filteredPhotos: [],      // Currently matching photos for active filters
    renderedCount: 0,        // How many of filteredPhotos are currently in the DOM

    activeCategory: 'flowers',
    activeOrientation: '',   // Empty string = no frame filter (shows all orientations in active category)
    searchQuery: '',

    columnCount: 4,
    columns: [],
    columnHeights: [],

    downloadCount: 0,
    lightboxIndex: -1,
    zoomLevel: 1,

    visitorCount: 0,

  };

  // DOM References
  const el = {

visitorCounter: document.getElementById('visitor-counter'),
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
  const CATEGORY_ORDER = {};

  function getCategories() {
    return Array.isArray(SITE_CONFIG.categories) && SITE_CONFIG.categories.length
      ? SITE_CONFIG.categories
      : DEFAULT_CATEGORIES;
  }

  function getImageExtension() {
    return SITE_CONFIG.imageExtension || '.webp';
  }

  function getMaxPerCategory() {
    return SITE_CONFIG.maxImagesPerCategory || SITE_CONFIG.maxImages || 1000;
  }

  function getScanChunkSize() {
    return SITE_CONFIG.scanChunkSize || 20;
  }

  function getRenderBatchSize() {
    return SITE_CONFIG.renderBatchSize || 24;
  }

  function getMissLimit() {
    return SITE_CONFIG.consecutiveMissLimit || 15;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function nextFrameTick() {
    return new Promise((resolve) => setTimeout(resolve, 0));
  }

  /* ------------------------------------------------------------------------
     INITIALIZATION & ASSETS
     ------------------------------------------------------------------------ */
  function init() {
    initSources();
    syncInitialCategory();
    applyContentAndAssets();
    initVisitorCounter();
    initDownloadCounter();
    setupMasonryColumns();
    bindEvents();
    setupInfiniteScroll();

    // Immediately discover ALL images across all folders so counters show exact totals fast
    discoverAllSources({ rescanGaps: false, showSpinner: false });

    // Automatic background check for newly saved files
    if (SITE_CONFIG.autoPollIntervalMs > 0) {
      setInterval(() => {
        if (!state.isDiscovering) {
          checkForNewUploads(true);
        }
      }, SITE_CONFIG.autoPollIntervalMs);
    }
  }

  function syncInitialCategory() {
    const activeBtn = document.querySelector('.filter-btn[data-category].is-active');
    if (activeBtn && activeBtn.dataset.category) {
      state.activeCategory = activeBtn.dataset.category;
    } else {
      const firstCat = getCategories()[0];
      state.activeCategory = firstCat ? firstCat.key : 'flowers';
    }
  }

  function initSources() {
    state.sources = [];

    getCategories().forEach((cat, idx) => {
      CATEGORY_MAP[cat.key] = cat;
      CATEGORY_ORDER[cat.key] = idx;
      state.sources.push({
        sourceKey: cat.key,
        category: cat.key,
        label: cat.label,
        folder: cat.folder,
        nextProbeId: 1,
        highestFoundId: 0,
        consecutiveMisses: 0,
        missingIds: new Set(),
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
        missingIds: new Set(),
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

    const catCounts = {};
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
    const oriCounts = { landscape: 0, portrait: 0, square: 0 };

    for (const photo of state.photos) {
      if (photo.category !== state.activeCategory) continue;
      if (photo.orientation && oriCounts[photo.orientation] !== undefined) {
        oriCounts[photo.orientation] += 1;
      }
    }

    Object.entries(oriCounts).forEach(([key, val]) => {
      const badge = document.getElementById(`count-ori-${key}`);
      if (badge) badge.textContent = val.toLocaleString();
    });
  }

async function initVisitorCounter() {
    if (!el.visitorCounter) return;

    // 1. Update local session-based counter immediately (increments once per browser session)
    let localVisits = parseInt(localStorage.getItem(STORAGE_KEY_VISITORS), 10);
    localVisits = Number.isFinite(localVisits) ? localVisits : 0;

    if (!sessionStorage.getItem(SESSION_KEY_VISITED)) {
      localVisits += 1;
      localStorage.setItem(STORAGE_KEY_VISITORS, String(localVisits));
      sessionStorage.setItem(SESSION_KEY_VISITED, '1');
    }

    state.visitorCount = localVisits;
    el.visitorCounter.textContent = state.visitorCount.toLocaleString();
    pulseElement(el.visitorCounter.closest('.counter-pill'));

    // 2. If a live global endpoint is configured (GoatCounter JSON or Cloudflare Worker), fetch global total
    const endpoint = SITE_CONFIG.visitorCounterEndpoint;
    if (
      endpoint &&
      (window.location.protocol === 'http:' || window.location.protocol === 'https:')
    ) {
      try {
        const res = await fetch(endpoint, { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        const raw = data.count_unique ?? data.count ?? data.visitors ?? data.value;
        const numeric =
          typeof raw === 'number'
            ? raw
            : parseInt(String(raw || '').replace(/[^\d]/g, ''), 10);

        if (Number.isFinite(numeric) && numeric > 0) {
          state.visitorCount = numeric;
          el.visitorCounter.textContent = numeric.toLocaleString();
          pulseElement(el.visitorCounter.closest('.counter-pill'));
        }
      } catch (_) {
        // Keeps local fallback cleanly if offline or blocked
      }
    }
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
          orientation: photo.orientation || 'unknown',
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
     PHOTO RECORD BUILDER & DIMENSION RESOLVER
     ------------------------------------------------------------------------ */
  function buildPhotoRecord(source, id, src, dims = null) {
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

    const width = dims ? dims.width : 0;
    const height = dims ? dims.height : 0;
    const orientation = dims ? computeOrientation(width, height) : '';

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

    return {
      uid: `${source.sourceKey}-${id}`,
      id,
      category: resolvedCategory,
      categoryLabel,
      src,
      width,
      height,
      orientation,
      dimensionsReady: Boolean(dims),
      title: displayTitle,
      customTitle: meta.title || '',
      customAlt: meta.alt || '',
      alt: seoAlt,
      location: meta.location || '',
    };
  }

  function computeOrientation(w, h) {
    const ratio = (w || 1) / (h || 1);
    if (ratio > 1.12) return 'landscape';
    if (ratio < 0.88) return 'portrait';
    return 'square';
  }

  function probeWithImage(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        resolve({
          exists: true,
          dims: {
            width: img.naturalWidth || 1,
            height: img.naturalHeight || 1,
          },
        });
      };
      img.onerror = () => resolve({ exists: false });
      img.src = src;
    });
  }

  async function probeImage(source, id, cacheBust = '') {
    const baseSrc = `${source.folder}${id}${getImageExtension()}`;
    const probeSrc = cacheBust ? `${baseSrc}?v=${cacheBust}` : baseSrc;

    // On HTTP/HTTPS (GitHub Pages), use fast zero-body HEAD requests first
    if (canUseHead) {
      try {
        const res = await fetch(probeSrc, {
          method: 'HEAD',
          cache: cacheBust ? 'no-store' : 'default',
        });
        if (res.ok) {
          return {
            exists: true,
            id,
            photo: buildPhotoRecord(source, id, baseSrc, null),
          };
        }
        if (res.status === 405 || res.status === 501) {
          canUseHead = false;
        } else {
          return { exists: false, id };
        }
      } catch (_) {
        canUseHead = false;
      }
    }

    // Local file:// or fallback: probe via Image() (gives exact dimensions immediately)
    const imgResult = await probeWithImage(probeSrc);
    if (imgResult.exists) {
      return {
        exists: true,
        id,
        photo: buildPhotoRecord(source, id, baseSrc, imgResult.dims),
      };
    }
    return { exists: false, id };
  }

  function ensurePhotoDimensions(photo) {
    if (photo.dimensionsReady) return Promise.resolve(photo);

    return probeWithImage(photo.src).then((res) => {
      if (res.exists && res.dims) {
        photo.width = res.dims.width;
        photo.height = res.dims.height;
        photo.orientation = computeOrientation(photo.width, photo.height);
        photo.dimensionsReady = true;

        if (typeof buildSeoAltText === 'function') {
          photo.alt = buildSeoAltText({
            id: photo.id,
            category: photo.category,
            orientation: photo.orientation,
            customTitle: photo.customTitle,
            location: photo.location,
            customAlt: photo.customAlt,
          });
        }
      }
      return photo;
    });
  }

  async function ensureOrientationsForActiveCategory() {
    const unmeasured = state.photos.filter(
      (p) => !p.dimensionsReady && p.category === state.activeCategory
    );
    if (unmeasured.length === 0) return;

    updateArchiveStatus('Measuring frame orientations...');
    const chunk = 24;
    for (let i = 0; i < unmeasured.length; i += chunk) {
      await Promise.all(unmeasured.slice(i, i + chunk).map(ensurePhotoDimensions));
      updateOrientationCounters();
      await nextFrameTick();
    }
  }

  function sortCatalog() {
    state.photos.sort((a, b) => {
      const oa = CATEGORY_ORDER[a.category] ?? 99;
      const ob = CATEGORY_ORDER[b.category] ?? 99;
      if (oa !== ob) return oa - ob;
      return a.id - b.id;
    });
  }

  /* ------------------------------------------------------------------------
     FAST CONTINUOUS FULL-FOLDER DISCOVERY ENGINE
     ------------------------------------------------------------------------ */
  async function discoverAllSources({ rescanGaps = false, showSpinner = false } = {}) {
    if (state.isDiscovering) return;
    state.isDiscovering = true;

    if (showSpinner) el.rescanBtn.classList.add('is-spinning');
    if (state.renderedCount === 0) el.loaderRing.classList.remove('hidden');

    const maxPerCat = getMaxPerCategory();
    const chunkSize = getScanChunkSize();
    const missLimit = getMissLimit();
    const cacheBust = rescanGaps ? String(Date.now()) : '';

    let totalNewlyAdded = 0;

    // 1. On Sync Folder / Poll: re-check any previously missed IDs (fills in gaps)
    if (rescanGaps) {
      await Promise.all(
        state.sources.map(async (source) => {
          const gapIds = Array.from(source.missingIds);
          if (gapIds.length === 0) return;

          const results = await Promise.all(
            gapIds.map((id) => probeImage(source, id, cacheBust))
          );

          for (const res of results) {
            if (res.exists) {
              source.missingIds.delete(res.photo.id);
              if (res.photo.id > source.highestFoundId) {
                source.highestFoundId = res.photo.id;
              }
              if (!state.discoveredUids.has(res.photo.uid)) {
                state.discoveredUids.add(res.photo.uid);
                state.photos.push(res.photo);
                totalNewlyAdded += 1;
              }
            }
          }
        })
      );

      if (totalNewlyAdded > 0) {
        sortCatalog();
        updateAllCounters(true);
      }
    }

    // 2. Continuously scan forward across all active folders until each reaches its end
    let wave = 0;
    while (true) {
      const activeSources = state.sources.filter(
        (s) => !s.reachedEnd && s.nextProbeId <= maxPerCat
      );
      if (activeSources.length === 0) break;

      wave += 1;
      updateArchiveStatus(
        `Scanning folders... ${state.photos.length.toLocaleString()} captures found`
      );

      let waveAdded = 0;

      await Promise.all(
        activeSources.map(async (source) => {
          const startId = source.nextProbeId;
          const endId = Math.min(startId + chunkSize - 1, maxPerCat);

          const ids = [];
          for (let id = startId; id <= endId; id++) {
            ids.push(id);
          }

          const results = await Promise.all(
            ids.map((id) => probeImage(source, id, cacheBust))
          );

          for (const res of results) {
            const checkedId = res.exists ? res.photo.id : res.id;
            source.nextProbeId = Math.max(source.nextProbeId, checkedId + 1);

            if (res.exists) {
              source.consecutiveMisses = 0;
              source.missingIds.delete(res.photo.id);
              if (res.photo.id > source.highestFoundId) {
                source.highestFoundId = res.photo.id;
              }
              if (!state.discoveredUids.has(res.photo.uid)) {
                state.discoveredUids.add(res.photo.uid);
                state.photos.push(res.photo);
                waveAdded += 1;
                totalNewlyAdded += 1;
              }
            } else {
              source.consecutiveMisses += 1;
              if (source.consecutiveMisses >= missLimit) {
                source.reachedEnd = true;
                break;
              } else {
                source.missingIds.add(res.id);
              }
            }
          }

          if (source.reachedEnd) {
            for (const missId of Array.from(source.missingIds)) {
              if (missId > source.highestFoundId) {
                source.missingIds.delete(missId);
              }
            }
          }

          if (source.nextProbeId > maxPerCat) {
            source.reachedEnd = true;
          }
        })
      );

      if (waveAdded > 0) {
        sortCatalog();
        updateAllCounters(true);

        // Paint the first visible batch immediately after wave 1
        if (wave === 1 && state.renderedCount === 0) {
          state.filteredPhotos = state.photos.filter(matchesCurrentFilter);
          if (state.filteredPhotos.length > 0) {
            renderNextBatch();
          }
        }
      }

      await nextFrameTick();
    }

    state.isDiscovering = false;
    el.loaderRing.classList.add('hidden');
    if (showSpinner) {
      setTimeout(() => el.rescanBtn.classList.remove('is-spinning'), 350);
    }

    sortCatalog();
    updateAllCounters(totalNewlyAdded > 0);
    state.filteredPhotos = state.photos.filter(matchesCurrentFilter);

    if (state.renderedCount === 0 && state.filteredPhotos.length > 0) {
      await renderNextBatch();
    } else if (totalNewlyAdded > 0 && state.renderedCount < getRenderBatchSize()) {
      await rebuildGrid();
    } else {
      updateEmptyState();
      updateLoadMoreVisibility();
      updateArchiveStatus();
    }

    if (totalNewlyAdded > 0 || state.photos.length > 0) {
      syncImageSchema();
    }
  }

  async function checkForNewUploads(silent = false) {
    if (state.isDiscovering) return;

    state.sources.forEach((source) => {
      source.nextProbeId = source.highestFoundId + 1;
      source.consecutiveMisses = 0;
      source.reachedEnd = false;
    });

    await discoverAllSources({ rescanGaps: true, showSpinner: !silent });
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
      hasPart: state.photos.slice(0, 1000).map((photo) => {
        let absoluteUrl = photo.src;
        try {
          absoluteUrl = new URL(photo.src, originUrl).href;
        } catch (_) {}

        const entry = {
          '@type': 'ImageObject',
          contentUrl: absoluteUrl,
          name: photo.title,
          description: photo.alt,
          creditText,
          copyrightNotice: '© 2026 Beyond Sustainability — The Continuity',
          acquireLicensePage: originUrl,
        };
        if (photo.width && photo.height) {
          entry.width = photo.width;
          entry.height = photo.height;
        }
        return entry;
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
     LAZY SHORTEST-COLUMN ZERO-CROP MASONRY RENDERING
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

  async function rebuildGrid() {
    state.renderGeneration += 1;
    state.isRendering = false;
    state.renderedCount = 0;
    setupMasonryColumns();

    // If user selected Landscape / Portrait / Square on HTTPS, resolve any unmeasured frames first
    if (state.activeOrientation) {
      el.loaderRing.classList.remove('hidden');
      await ensureOrientationsForActiveCategory();
      el.loaderRing.classList.add('hidden');
    }

    state.filteredPhotos = state.photos.filter(matchesCurrentFilter);
    updateOrientationCounters();

    if (state.filteredPhotos.length === 0) {
      updateEmptyState();
      updateLoadMoreVisibility();
      updateArchiveStatus();
      return;
    }

    await renderNextBatch();
  }

  async function renderNextBatch() {
    if (state.isRendering) return;
    if (state.renderedCount >= state.filteredPhotos.length) {
      updateEmptyState();
      updateLoadMoreVisibility();
      updateArchiveStatus();
      return;
    }

    const gen = state.renderGeneration;
    state.isRendering = true;
    el.loaderRing.classList.remove('hidden');
    el.loadMoreBtn.classList.add('hidden');

    const batchSize = getRenderBatchSize();
    const slice = state.filteredPhotos.slice(
      state.renderedCount,
      state.renderedCount + batchSize
    );

    await Promise.all(slice.map(ensurePhotoDimensions));

    if (gen !== state.renderGeneration) return;

    for (const photo of slice) {
      appendCardToShortestColumn(photo);
      state.renderedCount += 1;
    }

    state.isRendering = false;
    el.loaderRing.classList.add('hidden');

    updateOrientationCounters();
    updateEmptyState();
    updateLoadMoreVisibility();
    updateArchiveStatus();
  }

  function updateLoadMoreVisibility() {
    const hasMoreToRender = state.renderedCount < state.filteredPhotos.length;
    el.loadMoreBtn.classList.toggle('hidden', !hasMoreToRender || state.isRendering);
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

    const aspect = photo.width > 0 ? photo.height / photo.width : 0.75;
    state.columnHeights[shortestIdx] += aspect + 0.28;
  }

  function createPhotoCard(photo) {
    const idLabel = `#${String(photo.id).padStart(3, '0')}`;
    const safeTitle = escapeHtml(photo.title);
    const safeAlt = escapeHtml(photo.alt);
    const dimsText =
      photo.width && photo.height ? `${photo.width} &times; ${photo.height}` : '';
    const orientText = photo.orientation
      ? `${photo.categoryLabel} &middot; ${photo.orientation}`
      : photo.categoryLabel;

    const card = document.createElement('article');
    card.className = 'photo-card';
    card.dataset.uid = photo.uid;

    card.innerHTML = `
      <div class="photo-frame" title="Click to inspect full resolution">
        <img
          src="${photo.src}"
          alt="${safeAlt}"
          ${photo.width ? `width="${photo.width}"` : ''}
          ${photo.height ? `height="${photo.height}"` : ''}
          loading="lazy"
          decoding="async"
        />
        <span class="photo-badge-id">${idLabel}</span>
        ${dimsText ? `<span class="photo-badge-dims">${dimsText}</span>` : ''}
      </div>
      <div class="photo-meta">
        <span class="photo-title">${safeTitle}</span>
        <span class="photo-orient">${orientText}</span>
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
     STATUS & EMPTY STATES
     ------------------------------------------------------------------------ */
  function updateEmptyState() {
    if (state.isDiscovering && state.photos.length === 0) {
      el.emptyState.classList.add('hidden');
      return;
    }

    const hasVisible = state.filteredPhotos.length > 0;
    el.emptyState.classList.toggle('hidden', hasVisible);
    if (hasVisible) return;

    const ext = getImageExtension();
    const cat = CATEGORY_MAP[state.activeCategory];
    const catLabel = cat ? cat.label : state.activeCategory;
    const catFolder = cat ? cat.folder : SITE_CONFIG.imageFolder;

    if (state.photos.length === 0) {
      el.emptyTitle.textContent = 'No numbered images detected yet.';
      el.emptyCopy.innerHTML =
        `Save your photographs as <code>1${ext}</code>, <code>2${ext}</code>, <code>3${ext}</code> ... inside ` +
        '<code>images/flowers/</code>, <code>images/leaves/</code>, <code>images/foliages/</code>, or ' +
        '<code>images/others/</code>, then click <strong>Sync Folder</strong>.';
    } else if (state.searchQuery.trim()) {
      el.emptyTitle.textContent = `No matching captures in ${catLabel}.`;
      el.emptyCopy.textContent = `No images matched "${state.searchQuery.trim()}" in ${catLabel}. Try another ID, keyword, or category.`;
    } else if (state.activeOrientation) {
      const oriName = ORIENTATION_LABELS[state.activeOrientation] || state.activeOrientation;
      el.emptyTitle.textContent = `No ${oriName.toLowerCase()} images in ${catLabel}.`;
      el.emptyCopy.innerHTML =
        `Click the active <strong>${oriName}</strong> tab again to show all frames in ${catLabel}, or switch categories.`;
    } else {
      el.emptyTitle.textContent = `No ${catLabel.toLowerCase()} captures loaded yet.`;
      el.emptyCopy.innerHTML =
        `Save numbered images (<code>1${ext}</code>, <code>2${ext}</code> ...) inside <code>${catFolder}</code>, then click <strong>Sync Folder</strong>.`;
    }
  }

  function updateArchiveStatus(customText) {
    if (customText) {
      el.archiveStatus.textContent = customText;
      return;
    }

    const total = state.photos.length;
    const matched = state.filteredPhotos.length;
    const shown = Math.min(state.renderedCount, matched);
    const catLabel = CATEGORY_MAP[state.activeCategory]?.label || state.activeCategory;
    const oriSuffix = state.activeOrientation
      ? ` · ${ORIENTATION_LABELS[state.activeOrientation]}`
      : '';

    if (total === 0) {
      el.archiveStatus.textContent =
        'Awaiting numbered captures in images/flowers/, leaves/, foliages/, or others/';
    } else if (shown < matched) {
      el.archiveStatus.textContent = `Showing ${shown} of ${matched} in ${catLabel}${oriSuffix} (${total} total in archive) · Scroll for more`;
    } else {
      el.archiveStatus.textContent = `Showing ${shown} in ${catLabel}${oriSuffix} (${total} total in archive) · All folders synced`;
    }
  }

  /* ------------------------------------------------------------------------
     DOWNLOAD HANDLER
     ------------------------------------------------------------------------ */
  function triggerDownload(photo) {
    const link = document.createElement('a');
    link.href = photo.src;
    link.download = `nature-insitu-${photo.category}-${String(photo.id).padStart(4, '0')}${getImageExtension()}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    incrementDownloadCounter(photo);
  }

  /* ------------------------------------------------------------------------
     COMBINED CATEGORY + OPTIONAL FRAME FILTER & SEARCH
     ------------------------------------------------------------------------ */
  function matchesCurrentFilter(photo) {
    if (photo.category !== state.activeCategory) return false;

    if (state.activeOrientation && photo.orientation !== state.activeOrientation) {
      return false;
    }

    const q = state.searchQuery.trim().toLowerCase();
    if (!q) return true;

    const cleanQ = q.replace(/^#/, '');
    return (
      String(photo.id).includes(cleanQ) ||
      photo.category.includes(q) ||
      photo.categoryLabel.toLowerCase().includes(q) ||
      (photo.orientation && photo.orientation.includes(q)) ||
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

  async function renderLightbox() {
    const photo = state.filteredPhotos[state.lightboxIndex];
    if (!photo) return;

    state.zoomLevel = 1;
    applyZoom();

    el.lbImage.src = photo.src;
    el.lbImage.alt = photo.alt;
    el.lbId.textContent = `${photo.categoryLabel.toUpperCase()} · #${String(photo.id).padStart(3, '0')}`;
    el.lbTitle.textContent = photo.location ? `${photo.title} — ${photo.location}` : photo.title;
    el.lbDims.textContent =
      photo.width && photo.height
        ? `${photo.width} × ${photo.height}px · ${photo.orientation}`
        : '';

    if (!photo.dimensionsReady) {
      await ensurePhotoDimensions(photo);
      if (state.filteredPhotos[state.lightboxIndex]?.uid === photo.uid) {
        el.lbImage.alt = photo.alt;
        el.lbDims.textContent = `${photo.width} × ${photo.height}px · ${photo.orientation}`;
      }
    }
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
  function clearOrientationFilter() {
    state.activeOrientation = '';
    el.orientationButtons.forEach((b) => {
      b.classList.remove('is-active');
      b.setAttribute('aria-pressed', 'false');
    });
  }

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

    // Category filter buttons (switches category and clears frame filter so full category displays)
    el.categoryButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        el.categoryButtons.forEach((b) => {
          b.classList.remove('is-active');
          b.setAttribute('aria-selected', 'false');
        });
        btn.classList.add('is-active');
        btn.setAttribute('aria-selected', 'true');
        state.activeCategory = btn.dataset.category;
        clearOrientationFilter();
        rebuildGrid();
      });
    });

    // Orientation filter buttons (click to filter; click active button again to clear)
    el.orientationButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const chosen = btn.dataset.orientation;
        const isAlreadyActive = state.activeOrientation === chosen;

        clearOrientationFilter();

        if (!isAlreadyActive) {
          state.activeOrientation = chosen;
          btn.classList.add('is-active');
          btn.setAttribute('aria-pressed', 'true');
        }

        rebuildGrid();
      });
    });

    el.searchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      rebuildGrid();
    });

    el.rescanBtn.addEventListener('click', () => checkForNewUploads(false));
    el.loadMoreBtn.addEventListener('click', () => renderNextBatch());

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
        if (
          entries[0].isIntersecting &&
          !state.isRendering &&
          state.renderedCount < state.filteredPhotos.length
        ) {
          renderNextBatch();
        }
      },
      { rootMargin: '450px' }
    );
    observer.observe(el.scrollSentinel);
  }

  document.addEventListener('DOMContentLoaded', init);
})();