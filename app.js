    // Configure pdf.js worker
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

    /**
     * Rich color palette assigned cyclically to loaded source PDFs and split groups
     */
    const COLOR_PALETTE = [
      { dot: 'bg-indigo-500', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200', ring: 'ring-indigo-500', border: 'border-indigo-400' },
      { dot: 'bg-emerald-500', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200', ring: 'ring-emerald-500', border: 'border-emerald-400' },
      { dot: 'bg-amber-500', badge: 'bg-amber-50 text-amber-700 border-amber-200', ring: 'ring-amber-500', border: 'border-amber-400' },
      { dot: 'bg-rose-500', badge: 'bg-rose-50 text-rose-700 border-rose-200', ring: 'ring-rose-500', border: 'border-rose-400' },
      { dot: 'bg-sky-500', badge: 'bg-sky-50 text-sky-700 border-sky-200', ring: 'ring-sky-500', border: 'border-sky-400' },
      { dot: 'bg-violet-500', badge: 'bg-violet-50 text-violet-700 border-violet-200', ring: 'ring-violet-500', border: 'border-violet-400' },
      { dot: 'bg-teal-500', badge: 'bg-teal-50 text-teal-700 border-teal-200', ring: 'ring-teal-500', border: 'border-teal-400' },
      { dot: 'bg-fuchsia-500', badge: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200', ring: 'ring-fuchsia-500', border: 'border-fuchsia-400' },
      { dot: 'bg-orange-500', badge: 'bg-orange-50 text-orange-700 border-orange-200', ring: 'ring-orange-500', border: 'border-orange-400' },
      { dot: 'bg-cyan-500', badge: 'bg-cyan-50 text-cyan-700 border-cyan-200', ring: 'ring-cyan-500', border: 'border-cyan-400' },
    ];

    /**
     * Application State
     */
    const state = {
      activeTab: 'merge',
      // Merge & Organize (unlimited PDFs)
      nextSourceId: 1,
      sources: [],      // [{ id, name, size, pageCount, bytes, colorIndex }]
      pages: [],        // [{ id, sourceId, pageIndex, pageNumber, baseRotation, addedRotation, width, height, thumbnailUrl }]
      removedPages: [], // Removed pages kept for instant restore
      filterSourceId: null,
      sortableInstance: null,

      // Split / Divide PDF
      split: {
        name: '',
        bytes: null,
        pages: [],        // [{ id, pageIndex, pageNumber, baseRotation, addedRotation, width, height, thumbnailUrl }]
        rows: [],         // [{ id, name, colorIndex, pageIds: [] }]
        nextRowId: 1,
        mode: 'equal',
        rowSortable: null,
        pageSortables: [],
      },
    };

    // =========================================================================
    // UI HELPERS
    // =========================================================================

    function switchTab(tab) {
      state.activeTab = tab;
      const isMerge = tab === 'merge';
      document.getElementById('panel-merge').classList.toggle('hidden', !isMerge);
      document.getElementById('panel-split').classList.toggle('hidden', isMerge);

      const mergeBtn = document.getElementById('tab-merge');
      const splitBtn = document.getElementById('tab-split');
      if (isMerge) {
        mergeBtn.className = 'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition bg-white text-indigo-700 shadow-sm';
        splitBtn.className = 'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition text-slate-600 hover:text-slate-900';
      } else {
        splitBtn.className = 'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition bg-white text-violet-700 shadow-sm';
        mergeBtn.className = 'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition text-slate-600 hover:text-slate-900';
        refreshSplitSourceSelect();
      }
    }

    function showBanner(message, type = 'info') {
      const banner = document.getElementById('status-banner');
      const msgEl = document.getElementById('status-message');
      banner.className = 'rounded-xl px-4 py-3 text-sm font-medium flex items-center justify-between gap-3 transition-all';
      if (type === 'error') {
        banner.classList.add('bg-rose-50', 'text-rose-700', 'border', 'border-rose-200');
      } else if (type === 'success') {
        banner.classList.add('bg-emerald-50', 'text-emerald-700', 'border', 'border-emerald-200');
      } else {
        banner.classList.add('bg-indigo-50', 'text-indigo-700', 'border', 'border-indigo-200');
      }
      msgEl.textContent = message;
      banner.classList.remove('hidden');
    }

    function hideBanner() {
      document.getElementById('status-banner').classList.add('hidden');
    }

    function setProgress(visible, label = '', percent = 0) {
      const wrap = document.getElementById('loading-bar-wrap');
      if (!visible) {
        wrap.classList.add('hidden');
        return;
      }
      wrap.classList.remove('hidden');
      document.getElementById('loading-label').textContent = label;
      document.getElementById('loading-percent').textContent = `${Math.round(percent)}%`;
      document.getElementById('loading-progress').style.width = `${Math.min(100, Math.max(0, percent))}%`;
    }

    function truncateName(name, max = 20) {
      if (!name) return '';
      if (name.length <= max) return name;
      return `${name.slice(0, max - 3)}...`;
    }

    function stripPdfExt(name) {
      return name.replace(/\.pdf$/i, '') || 'document';
    }

    function getOrientationLabel(page) {
      const isRotated90 = Math.abs(page.addedRotation % 180) === 90;
      const effW = isRotated90 ? page.height : page.width;
      const effH = isRotated90 ? page.width : page.height;
      return effW > effH ? 'Landscape' : 'Portrait';
    }

    function getSourceById(sourceId) {
      return state.sources.find((s) => s.id === sourceId);
    }

    // =========================================================================
    // TAB 1: MERGE & ORGANIZE (UNLIMITED PDFs)
    // =========================================================================

    function triggerMergeInput() {
      document.getElementById('merge-file-input').click();
    }

    // Wire up multi-file upload & drag-and-drop
    (function setupMergeUpload() {
      const dropzone = document.getElementById('merge-dropzone');
      const input = document.getElementById('merge-file-input');

      dropzone.addEventListener('click', () => input.click());

      input.addEventListener('change', async (e) => {
        const files = Array.from(e.target.files || []);
        if (files.length) await handleMultipleMergeFiles(files);
        input.value = '';
      });

      dropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropzone.classList.add('dropzone-active');
      });

      dropzone.addEventListener('dragleave', () => {
        dropzone.classList.remove('dropzone-active');
      });

      dropzone.addEventListener('drop', async (e) => {
        e.preventDefault();
        dropzone.classList.remove('dropzone-active');
        const files = Array.from(e.dataTransfer.files || []).filter(
          (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
        );
        if (files.length === 0) {
          showBanner('Please drop valid PDF files.', 'error');
          return;
        }
        await handleMultipleMergeFiles(files);
      });
    })();

    /**
     * Load any number of PDF files and append their pages without disturbing existing order.
     */
    async function handleMultipleMergeFiles(files) {
      hideBanner();
      let addedFilesCount = 0;
      let addedPagesCount = 0;

      for (let fIdx = 0; fIdx < files.length; fIdx++) {
        const file = files[fIdx];
        if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) continue;

        try {
          setProgress(true, `Reading "${file.name}" (${fIdx + 1}/${files.length})...`, 5);
          const arrayBuffer = await file.arrayBuffer();
          const bytesCopy = new Uint8Array(arrayBuffer.slice(0));

          const pdfDoc = await pdfjsLib.getDocument({ data: arrayBuffer.slice(0) }).promise;
          const numPages = pdfDoc.numPages;

          const pdfLibDoc = await PDFLib.PDFDocument.load(bytesCopy.slice(0), { ignoreEncryption: true });
          const pdfLibPages = pdfLibDoc.getPages();

          const sourceId = state.nextSourceId++;
          const colorIndex = state.sources.length % COLOR_PALETTE.length;

          state.sources.push({
            id: sourceId,
            name: file.name,
            size: file.size,
            pageCount: numPages,
            bytes: bytesCopy,
            colorIndex,
          });

          const offscreenCanvas = document.createElement('canvas');
          const ctx = offscreenCanvas.getContext('2d');

          for (let i = 1; i <= numPages; i++) {
            const page = await pdfDoc.getPage(i);
            const libPage = pdfLibPages[i - 1];
            const baseRotation = ((libPage.getRotation().angle || 0) % 360 + 360) % 360;

            const baseViewport = page.getViewport({ scale: 1 });
            const scale = 300 / Math.max(baseViewport.width, baseViewport.height);
            const viewport = page.getViewport({ scale });

            offscreenCanvas.width = viewport.width;
            offscreenCanvas.height = viewport.height;
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, offscreenCanvas.width, offscreenCanvas.height);

            await page.render({ canvasContext: ctx, viewport }).promise;
            const thumbnailUrl = offscreenCanvas.toDataURL('image/jpeg', 0.8);

            state.pages.push({
              id: `p-${sourceId}-${i}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              sourceId,
              pageIndex: i - 1,
              pageNumber: i,
              baseRotation,
              addedRotation: 0,
              width: baseViewport.width,
              height: baseViewport.height,
              thumbnailUrl,
            });

            addedPagesCount++;
            setProgress(
              true,
              `Rendering "${file.name}" (${fIdx + 1}/${files.length}): page ${i} of ${numPages}...`,
              (i / numPages) * 100
            );
          }

          addedFilesCount++;
        } catch (err) {
          console.error(err);
          showBanner(`Could not load "${file.name}". Skipping invalid or encrypted PDF.`, 'error');
        }
      }

      setProgress(false);
      if (addedFilesCount > 0) {
        renderMergeUI();
        refreshSplitSourceSelect();
        showBanner(
          `Added ${addedFilesCount} PDF file${addedFilesCount === 1 ? '' : 's'} (${addedPagesCount} page${addedPagesCount === 1 ? '' : 's'}) to the workspace.`,
          'success'
        );
      }
    }

    /**
     * Render Loaded Files strip, toolbar counters, and unified SortableJS page grid
     */
    function renderMergeUI() {
      const hasSources = state.sources.length > 0;
      document.getElementById('loaded-files-section').classList.toggle('hidden', !hasSources);
      document.getElementById('merge-toolbar').classList.toggle('hidden', !hasSources);
      document.getElementById('merge-workspace-section').classList.toggle('hidden', !hasSources);
      document.getElementById('merge-empty-state').classList.toggle('hidden', hasSources);

      if (!hasSources) {
        if (state.sortableInstance) {
          state.sortableInstance.destroy();
          state.sortableInstance = null;
        }
        return;
      }

      // Loaded files chips
      document.getElementById('loaded-files-count').textContent = `${state.sources.length} file${state.sources.length === 1 ? '' : 's'}`;
      document.getElementById('clear-filter-btn').classList.toggle('hidden', state.filterSourceId === null);

      const strip = document.getElementById('loaded-files-strip');
      strip.innerHTML = '';
      state.sources.forEach((src) => {
        const color = COLOR_PALETTE[src.colorIndex % COLOR_PALETTE.length];
        const isFiltered = state.filterSourceId === src.id;
        const activePagesCount = state.pages.filter((p) => p.sourceId === src.id).length;

        const chip = document.createElement('div');
        chip.className = `inline-flex items-center gap-2 pl-2.5 pr-1.5 py-1.5 rounded-xl border text-xs font-medium transition ${
          isFiltered ? `${color.badge} ring-2 ${color.ring}` : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
        }`;
        chip.innerHTML = `
          <button type="button" onclick="toggleSourceFilter(${src.id})" title="Highlight/filter pages from this PDF"
            class="inline-flex items-center gap-2 text-left">
            <span class="w-2.5 h-2.5 rounded-full ${color.dot} shrink-0"></span>
            <span class="font-semibold max-w-[160px] truncate">${src.name}</span>
            <span class="text-[11px] opacity-75">(${activePagesCount}/${src.pageCount})</span>
          </button>
          <button type="button" onclick="appendSourceToEnd(${src.id})" title="Move this PDF's pages to the end"
            class="p-1 rounded-lg hover:bg-white/80 text-slate-500 hover:text-indigo-600 transition">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M13 5l7 7-7 7M5 5l7 7-7 7" />
            </svg>
          </button>
          <button type="button" onclick="removeSourcePdf(${src.id})" title="Remove this PDF and all its pages"
            class="p-1 rounded-lg hover:bg-rose-100 text-slate-400 hover:text-rose-600 transition">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        `;
        strip.appendChild(chip);
      });

      // Summary counters
      document.getElementById('merge-total-pages').textContent = state.pages.length;
      document.getElementById('merge-export-btn').disabled = state.pages.length === 0;

      const restoreBtn = document.getElementById('merge-restore-btn');
      if (state.removedPages.length > 0) {
        restoreBtn.classList.remove('hidden');
        document.getElementById('merge-restore-text').textContent = `Restore Removed (${state.removedPages.length})`;
      } else {
        restoreBtn.classList.add('hidden');
      }

      const filterIndicator = document.getElementById('merge-filter-indicator');
      if (state.filterSourceId !== null) {
        const src = getSourceById(state.filterSourceId);
        filterIndicator.textContent = src ? `Highlighting: ${truncateName(src.name, 26)}` : '';
        filterIndicator.classList.remove('hidden');
      } else {
        filterIndicator.classList.add('hidden');
      }

      // Render cards
      const grid = document.getElementById('merge-pages-grid');
      grid.innerHTML = '';

      state.pages.forEach((page, index) => {
        const src = getSourceById(page.sourceId);
        const color = src ? COLOR_PALETTE[src.colorIndex % COLOR_PALETTE.length] : COLOR_PALETTE[0];
        const isDimmed = state.filterSourceId !== null && state.filterSourceId !== page.sourceId;
        const orientation = getOrientationLabel(page);
        const displayRotation = ((page.addedRotation % 360) + 360) % 360;

        const card = document.createElement('div');
        card.dataset.pageId = page.id;
        card.className = `bg-white border border-slate-200 rounded-2xl p-3 shadow-sm hover:shadow-md transition-all flex flex-col gap-2.5 cursor-grab active:cursor-grabbing select-none ${
          isDimmed ? 'opacity-30 grayscale-[35%]' : ''
        }`;

        card.innerHTML = `
          <!-- Top Row: 6-dot grip + Source badge + Rotation badge -->
          <div class="flex items-center justify-between gap-1.5">
            <div class="flex items-center gap-1 min-w-0">
              <span class="drag-handle text-slate-300 hover:text-slate-500 shrink-0" title="Drag to reorder">
                <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                  <circle cx="9" cy="6" r="1.5" /><circle cx="15" cy="6" r="1.5" />
                  <circle cx="9" cy="12" r="1.5" /><circle cx="15" cy="12" r="1.5" />
                  <circle cx="9" cy="18" r="1.5" /><circle cx="15" cy="18" r="1.5" />
                </svg>
              </span>
              <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border truncate ${color.badge}" title="${src ? src.name : ''}">
                ${src ? truncateName(stripPdfExt(src.name), 12) : 'PDF'} &bull; p.${page.pageNumber}
              </span>
            </div>
            <span class="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-600 shrink-0">
              ${displayRotation}&deg;
            </span>
          </div>

          <!-- Thumbnail Area -->
          <div class="relative bg-slate-100 rounded-xl h-44 flex items-center justify-center overflow-hidden border border-slate-200/70 p-2 group"
            ondblclick="openMergePreview('${page.id}')">
            <img src="${page.thumbnailUrl}" alt="Page ${page.pageNumber}"
              class="preview-rotate max-h-full max-w-full object-contain rounded shadow-sm bg-white pointer-events-none"
              style="transform: rotate(${page.addedRotation}deg);" />
            <button type="button" onclick="event.stopPropagation(); openMergePreview('${page.id}');" title="Expand / preview page"
              class="no-drag absolute top-1.5 right-1.5 p-1.5 rounded-lg bg-slate-900/70 hover:bg-indigo-600 text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition shadow-sm backdrop-blur-sm">
              <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                <path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-4.35-4.35m0 0A7.5 7.5 0 1010.5 18a7.5 7.5 0 006.15-3.35zM10.5 7.5v6m-3-3h6" />
              </svg>
            </button>
            <span class="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-900/75 text-white backdrop-blur-sm">
              ${orientation}
            </span>
            <span class="order-badge absolute bottom-1.5 right-1.5 px-1.5 h-5 rounded-full bg-white/95 text-slate-800 text-[10px] font-bold flex items-center justify-center shadow-sm border border-slate-200">
              #${index + 1}
            </span>
          </div>

          <!-- Controls Row -->
          <div class="flex items-center justify-between gap-1 pt-0.5 no-drag">
            <div class="flex items-center gap-1">
              <button type="button" onclick="mergeMovePage('${page.id}', -1)" ${index === 0 ? 'disabled' : ''} title="Move left"
                class="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-35 disabled:cursor-not-allowed text-slate-700 transition">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" />
                </svg>
              </button>
              <button type="button" onclick="mergeMovePage('${page.id}', 1)" ${index === state.pages.length - 1 ? 'disabled' : ''} title="Move right"
                class="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-35 disabled:cursor-not-allowed text-slate-700 transition">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </div>

            <div class="flex items-center gap-1">
              <button type="button" onclick="mergeRotatePage('${page.id}', -90)" title="Rotate left (-90°)"
                class="p-1.5 rounded-lg bg-slate-100 hover:bg-indigo-100 hover:text-indigo-700 text-slate-700 transition">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
                </svg>
              </button>
              <button type="button" onclick="mergeRotatePage('${page.id}', 90)" title="Rotate right (+90°)"
                class="p-1.5 rounded-lg bg-slate-100 hover:bg-indigo-100 hover:text-indigo-700 text-slate-700 transition">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M21 10H11a8 8 0 00-8 8v2m18-10l-6 6m6-6l-6-6" />
                </svg>
              </button>
              <button type="button" onclick="mergeRemovePage('${page.id}')" title="Remove page"
                class="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 transition">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
            </div>
          </div>
        `;
        grid.appendChild(card);
      });

      initMergeSortable();
    }

    /**
     * Initialize SortableJS with forceFallback: true and fallbackOnBody: true
     * for reliable drag-and-drop in all browsers and sandboxed iframes.
     */
    function initMergeSortable() {
      const grid = document.getElementById('merge-pages-grid');
      if (state.sortableInstance) {
        state.sortableInstance.destroy();
      }
      state.sortableInstance = Sortable.create(grid, {
        animation: 180,
        forceFallback: true,
        fallbackOnBody: true,
        filter: 'button, .no-drag',
        preventOnFilter: false,
        ghostClass: 'sortable-ghost',
        chosenClass: 'sortable-chosen',
        dragClass: 'sortable-drag',
        onEnd: () => {
          // Sync state.pages directly with the DOM order
          const orderedIds = Array.from(grid.children).map((el) => el.dataset.pageId);
          const pageMap = new Map(state.pages.map((p) => [p.id, p]));
          state.pages = orderedIds.map((id) => pageMap.get(id)).filter(Boolean);
          // Update order badges in place for crisp instant feedback
          Array.from(grid.children).forEach((el, idx) => {
            const badge = el.querySelector('.order-badge');
            if (badge) badge.textContent = `#${idx + 1}`;
          });
        },
      });
    }

    function toggleSourceFilter(sourceId) {
      state.filterSourceId = state.filterSourceId === sourceId ? null : sourceId;
      renderMergeUI();
    }

    function setSourceFilter(sourceId) {
      state.filterSourceId = sourceId;
      renderMergeUI();
    }

    function appendSourceToEnd(sourceId) {
      const others = state.pages.filter((p) => p.sourceId !== sourceId);
      const target = state.pages.filter((p) => p.sourceId === sourceId);
      state.pages = [...others, ...target];
      renderMergeUI();
      showBanner('Moved that PDF’s pages to the end of the workspace.', 'info');
    }

    function removeSourcePdf(sourceId) {
      const src = getSourceById(sourceId);
      state.sources = state.sources.filter((s) => s.id !== sourceId);
      state.pages = state.pages.filter((p) => p.sourceId !== sourceId);
      state.removedPages = state.removedPages.filter((p) => p.sourceId !== sourceId);
      if (state.filterSourceId === sourceId) state.filterSourceId = null;
      renderMergeUI();
      refreshSplitSourceSelect();
      if (src) showBanner(`Removed "${src.name}" and all its pages.`, 'info');
    }

    function mergeMovePage(pageId, delta) {
      const idx = state.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;
      const target = idx + delta;
      if (target < 0 || target >= state.pages.length) return;
      const [moved] = state.pages.splice(idx, 1);
      state.pages.splice(target, 0, moved);
      renderMergeUI();
    }

    function mergeRotatePage(pageId, delta) {
      const page = state.pages.find((p) => p.id === pageId);
      if (!page) return;
      page.addedRotation = (page.addedRotation + delta) % 360;
      renderMergeUI();
    }

    function mergeRemovePage(pageId) {
      const idx = state.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;
      const [removed] = state.pages.splice(idx, 1);
      state.removedPages.push(removed);
      renderMergeUI();
    }

    function mergeRotateAll(delta) {
      state.pages.forEach((p) => {
        p.addedRotation = (p.addedRotation + delta) % 360;
      });
      renderMergeUI();
    }

    function mergeResetRotations() {
      state.pages.forEach((p) => {
        p.addedRotation = 0;
      });
      renderMergeUI();
    }

    function mergeResetOrder() {
      const sourceOrder = new Map(state.sources.map((s, i) => [s.id, i]));
      state.pages.sort((a, b) => {
        const sa = sourceOrder.get(a.sourceId) ?? 0;
        const sb = sourceOrder.get(b.sourceId) ?? 0;
        if (sa !== sb) return sa - sb;
        return a.pageNumber - b.pageNumber;
      });
      renderMergeUI();
    }

    function mergeReverseOrder() {
      state.pages.reverse();
      renderMergeUI();
    }

    function mergeRestoreRemoved() {
      state.pages = [...state.pages, ...state.removedPages];
      state.removedPages = [];
      renderMergeUI();
      showBanner('Restored all removed pages to the end of the workspace.', 'info');
    }

    function mergeClearAll() {
      state.sources = [];
      state.pages = [];
      state.removedPages = [];
      state.filterSourceId = null;
      renderMergeUI();
      refreshSplitSourceSelect();
      showBanner('Cleared all PDFs from the workspace.', 'info');
    }

    /**
     * Export merged PDF using pdf-lib while preserving original page orientation
     */
    async function exportMergedPdf() {
      if (state.pages.length === 0) return;

      const btn = document.getElementById('merge-export-btn');
      const icon = document.getElementById('merge-export-icon');
      const spinner = document.getElementById('merge-export-spinner');
      const text = document.getElementById('merge-export-text');

      try {
        btn.disabled = true;
        icon.classList.add('hidden');
        spinner.classList.remove('hidden');
        text.textContent = 'Merging...';
        setProgress(true, 'Building merged PDF...', 10);

        const mergedPdf = await PDFLib.PDFDocument.create();
        const loadedDocs = new Map();

        for (const src of state.sources) {
          loadedDocs.set(src.id, await PDFLib.PDFDocument.load(src.bytes.slice(0), { ignoreEncryption: true }));
        }

        const total = state.pages.length;
        for (let i = 0; i < total; i++) {
          const item = state.pages[i];
          const srcDoc = loadedDocs.get(item.sourceId);
          if (!srcDoc) continue;

          const [copiedPage] = await mergedPdf.copyPages(srcDoc, [item.pageIndex]);
          const existingAngle = copiedPage.getRotation().angle || 0;
          const finalAngle = ((existingAngle + item.addedRotation) % 360 + 360) % 360;
          copiedPage.setRotation(PDFLib.degrees(finalAngle));
          mergedPdf.addPage(copiedPage);

          setProgress(true, `Merging page ${i + 1} of ${total}...`, 10 + ((i + 1) / total) * 85);
        }

        const mergedBytes = await mergedPdf.save();
        let filename = document.getElementById('merge-output-filename').value.trim() || 'merged.pdf';
        if (!filename.toLowerCase().endsWith('.pdf')) filename += '.pdf';

        downloadBlob(new Blob([mergedBytes], { type: 'application/pdf' }), filename);
        setProgress(false);
        showBanner(`Successfully exported "${filename}" (${total} page${total === 1 ? '' : 's'})!`, 'success');
      } catch (err) {
        console.error(err);
        setProgress(false);
        showBanner('An error occurred while merging the PDFs. Please try again.', 'error');
      } finally {
        btn.disabled = state.pages.length === 0;
        icon.classList.remove('hidden');
        spinner.classList.add('hidden');
        text.textContent = 'Merge & Download PDF';
      }
    }

    function downloadBlob(blob, filename) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }

    // =========================================================================
    // TAB 2: SPLIT / DIVIDE PDF
    // =========================================================================

    function triggerSplitInput() {
      document.getElementById('split-file-input').click();
    }

    function refreshSplitSourceSelect() {
      const select = document.getElementById('split-source-select');
      if (state.sources.length === 0) {
        select.classList.add('hidden');
        return;
      }
      select.classList.remove('hidden');
      select.innerHTML = '<option value="">Pick from Merge tab...</option>';
      state.sources.forEach((src) => {
        const opt = document.createElement('option');
        opt.value = src.id;
        opt.textContent = `${truncateName(src.name, 26)} (${src.pageCount}p)`;
        select.appendChild(opt);
      });
    }

    (function setupSplitUpload() {
      const input = document.getElementById('split-file-input');
      const dropzone = document.getElementById('split-dropzone');

      input.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (file) {
          const buf = await file.arrayBuffer();
          await loadSplitPdf(file.name, new Uint8Array(buf));
        }
        input.value = '';
      });

      dropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropzone.classList.add('dropzone-active-violet');
      });

      dropzone.addEventListener('dragleave', () => {
        dropzone.classList.remove('dropzone-active-violet');
      });

      dropzone.addEventListener('drop', async (e) => {
        e.preventDefault();
        dropzone.classList.remove('dropzone-active-violet');
        const file = e.dataTransfer.files?.[0];
        if (file && (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf'))) {
          const buf = await file.arrayBuffer();
          await loadSplitPdf(file.name, new Uint8Array(buf));
        } else {
          showBanner('Please drop a valid PDF file to split.', 'error');
        }
      });
    })();

    async function loadSplitFromMergeSource(sourceId) {
      if (!sourceId) return;
      const src = getSourceById(Number(sourceId));
      if (!src) return;
      await loadSplitPdf(src.name, src.bytes.slice(0));
    }

    async function loadSplitPdf(name, bytes) {
      try {
        setProgress(true, `Loading "${name}" for splitting...`, 10);
        const pdfDoc = await pdfjsLib.getDocument({ data: bytes.slice(0) }).promise;
        const pdfLibDoc = await PDFLib.PDFDocument.load(bytes.slice(0), { ignoreEncryption: true });
        const libPages = pdfLibDoc.getPages();

        const numPages = pdfDoc.numPages;
        const pages = [];
        const offscreenCanvas = document.createElement('canvas');
        const ctx = offscreenCanvas.getContext('2d');

        for (let i = 1; i <= numPages; i++) {
          const page = await pdfDoc.getPage(i);
          const baseRotation = ((libPages[i - 1].getRotation().angle || 0) % 360 + 360) % 360;
          const baseViewport = page.getViewport({ scale: 1 });
          const scale = 240 / Math.max(baseViewport.width, baseViewport.height);
          const viewport = page.getViewport({ scale });

          offscreenCanvas.width = viewport.width;
          offscreenCanvas.height = viewport.height;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, offscreenCanvas.width, offscreenCanvas.height);
          await page.render({ canvasContext: ctx, viewport }).promise;

          pages.push({
            id: `sp-${i}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            pageIndex: i - 1,
            pageNumber: i,
            baseRotation,
            addedRotation: 0,
            width: baseViewport.width,
            height: baseViewport.height,
            thumbnailUrl: offscreenCanvas.toDataURL('image/jpeg', 0.8),
          });
          setProgress(true, `Rendering page ${i} of ${numPages}...`, (i / numPages) * 100);
        }

        state.split.name = name;
        state.split.bytes = bytes;
        state.split.pages = pages;
        state.split.rows = [];
        state.split.nextRowId = 1;

        document.getElementById('split-file-label').innerHTML =
          `Loaded: <strong class="text-slate-900">${name}</strong> &bull; ${numPages} page${numPages === 1 ? '' : 's'}`;

        setProgress(false);
        applySplitPreset();
      } catch (err) {
        console.error(err);
        setProgress(false);
        showBanner('Could not load PDF for splitting. Ensure it is valid and unencrypted.', 'error');
      }
    }

    function setSplitMode(mode) {
      state.split.mode = mode;
      ['equal', 'every', 'custom'].forEach((m) => {
        const btn = document.getElementById(`split-mode-${m}`);
        const inputWrap = document.getElementById(`split-input-${m}`);
        const active = m === mode;
        btn.className = active
          ? 'px-3.5 py-2 rounded-xl text-xs font-semibold border transition bg-violet-50 text-violet-700 border-violet-300'
          : 'px-3.5 py-2 rounded-xl text-xs font-semibold border transition bg-white text-slate-600 border-slate-200 hover:bg-slate-50';
        inputWrap.classList.toggle('hidden', !active);
      });
      if (mode !== 'custom') applySplitPreset();
    }

    function applySplitPreset() {
      const n = state.split.pages.length;
      if (n === 0) return;

      const baseName = stripPdfExt(state.split.name);
      const newRows = [];

      if (state.split.mode === 'equal') {
        const parts = Math.max(1, Math.min(n, parseInt(document.getElementById('split-parts-count').value, 10) || 2));
        for (let i = 0; i < parts; i++) {
          const start = Math.floor((i * n) / parts);
          const end = Math.floor(((i + 1) * n) / parts);
          const slice = state.split.pages.slice(start, end).map((p) => p.id);
          newRows.push({
            id: `row-${state.split.nextRowId++}`,
            name: `${baseName}_part${i + 1}.pdf`,
            colorIndex: i % COLOR_PALETTE.length,
            pageIds: slice,
          });
        }
      } else if (state.split.mode === 'every') {
        const size = Math.max(1, parseInt(document.getElementById('split-every-x').value, 10) || 1);
        let partNum = 1;
        for (let i = 0; i < n; i += size) {
          const slice = state.split.pages.slice(i, i + size).map((p) => p.id);
          newRows.push({
            id: `row-${state.split.nextRowId++}`,
            name: `${baseName}_part${partNum}.pdf`,
            colorIndex: (partNum - 1) % COLOR_PALETTE.length,
            pageIds: slice,
          });
          partNum++;
        }
      }

      state.split.rows = newRows;
      renderSplitUI();
    }

    function applyCustomRanges() {
      const n = state.split.pages.length;
      const raw = document.getElementById('split-range-text').value.trim();
      if (!raw || n === 0) return;

      const baseName = stripPdfExt(state.split.name);
      const parts = raw.split(',').map((s) => s.trim()).filter(Boolean);
      const newRows = [];

      parts.forEach((part, idx) => {
        const match = part.match(/^(\d+)(?:\s*-\s*(\d+))?$/);
        if (match) {
          const startPage = Math.max(1, parseInt(match[1], 10));
          const endPage = Math.min(n, parseInt(match[2] || match[1], 10));
          if (startPage <= endPage) {
            const pageIds = [];
            for (let p = startPage; p <= endPage; p++) {
              pageIds.push(state.split.pages[p - 1].id);
            }
            newRows.push({
              id: `row-${state.split.nextRowId++}`,
              name: `${baseName}_part${idx + 1}.pdf`,
              colorIndex: idx % COLOR_PALETTE.length,
              pageIds,
            });
          }
        }
      });

      if (newRows.length > 0) {
        state.split.rows = newRows;
        renderSplitUI();
        showBanner(`Created ${newRows.length} sub-PDF row${newRows.length === 1 ? '' : 's'} from custom ranges.`, 'info');
      } else {
        showBanner('No valid page ranges found. Example: 1-3, 4-5, 6-10', 'error');
      }
    }

    function addEmptySplitRow() {
      if (state.split.pages.length === 0) return;
      const baseName = stripPdfExt(state.split.name);
      const nextNum = state.split.rows.length + 1;
      state.split.rows.push({
        id: `row-${state.split.nextRowId++}`,
        name: `${baseName}_part${nextNum}.pdf`,
        colorIndex: (nextNum - 1) % COLOR_PALETTE.length,
        pageIds: [],
      });
      renderSplitUI();
      showBanner('Added a new empty sub-PDF row. Drag pages into it to populate.', 'info');
    }

    function removeSplitRow(rowId) {
      if (state.split.rows.length <= 1) {
        showBanner('At least one sub-PDF row is required.', 'error');
        return;
      }
      state.split.rows = state.split.rows.filter((r) => r.id !== rowId);
      renderSplitUI();
      showBanner('Removed sub-PDF row.', 'info');
    }

    function rotateSplitRow(rowId, delta) {
      const row = state.split.rows.find((r) => r.id === rowId);
      if (!row) return;
      const pageMap = new Map(state.split.pages.map((p) => [p.id, p]));
      row.pageIds.forEach((pid) => {
        const p = pageMap.get(pid);
        if (p) p.addedRotation = (p.addedRotation + delta) % 360;
      });
      renderSplitUI();
    }

    function splitRotatePage(pageId, delta) {
      const page = state.split.pages.find((p) => p.id === pageId);
      if (!page) return;
      page.addedRotation = (page.addedRotation + delta) % 360;
      renderSplitUI();
    }

    function splitRemovePageFromRow(rowId, pageId) {
      const row = state.split.rows.find((r) => r.id === rowId);
      if (!row) return;
      row.pageIds = row.pageIds.filter((id) => id !== pageId);
      renderSplitUI();
    }

    function splitRotateAll(delta) {
      state.split.pages.forEach((p) => {
        p.addedRotation = (p.addedRotation + delta) % 360;
      });
      renderSplitUI();
    }

    function destroySplitSortables() {
      if (state.split.rowSortable) {
        state.split.rowSortable.destroy();
        state.split.rowSortable = null;
      }
      state.split.pageSortables.forEach((s) => s.destroy());
      state.split.pageSortables = [];
    }

    function updateSplitSummary() {
      const listEl = document.getElementById('split-groups-list');
      listEl.innerHTML = '';
      document.getElementById('split-groups-count').textContent =
        `${state.split.rows.length} row${state.split.rows.length === 1 ? '' : 's'}`;

      state.split.rows.forEach((row, rIdx) => {
        const color = COLOR_PALETTE[row.colorIndex % COLOR_PALETTE.length];
        const summaryRow = document.createElement('div');
        summaryRow.className = 'flex items-center gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200';
        summaryRow.innerHTML = `
          <span class="w-2.5 h-2.5 rounded-full ${color.dot} shrink-0"></span>
          <span class="flex-1 min-w-0 text-xs font-medium text-slate-800 truncate">${row.name}</span>
          <span class="text-[11px] font-semibold text-slate-500 whitespace-nowrap">${row.pageIds.length}p</span>
          <button type="button" onclick="downloadSingleSplitRow('${row.id}')" ${row.pageIds.length === 0 ? 'disabled' : ''} title="Download this sub-PDF"
            class="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-violet-50 hover:text-violet-700 disabled:opacity-35 text-slate-600 transition shrink-0">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
          </button>
        `;
        listEl.appendChild(summaryRow);
      });
    }

    function renderSplitUI() {
      const hasPages = state.split.pages.length > 0;
      document.getElementById('split-controls').classList.toggle('hidden', !hasPages);
      document.getElementById('split-grid-section').classList.toggle('hidden', !hasPages);
      document.getElementById('split-empty-state').classList.toggle('hidden', hasPages);
      if (!hasPages) {
        destroySplitSortables();
        return;
      }

      updateSplitSummary();

      const container = document.getElementById('split-rows-container');
      container.innerHTML = '';
      const pageMap = new Map(state.split.pages.map((p) => [p.id, p]));

      state.split.rows.forEach((row, rIdx) => {
        const color = COLOR_PALETTE[row.colorIndex % COLOR_PALETTE.length];
        const rowEl = document.createElement('div');
        rowEl.dataset.rowId = row.id;
        rowEl.className = 'bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden transition';

        rowEl.innerHTML = `
          <!-- Row Header with Vertical Drag Handle -->
          <div class="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
            <div class="flex items-center gap-2.5 flex-1 min-w-[200px]">
              <span class="row-drag-handle cursor-grab active:cursor-grabbing text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-200/70 transition" title="Drag to reorder sub-PDF row">
                <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                  <circle cx="9" cy="6" r="1.5" /><circle cx="15" cy="6" r="1.5" />
                  <circle cx="9" cy="12" r="1.5" /><circle cx="15" cy="12" r="1.5" />
                  <circle cx="9" cy="18" r="1.5" /><circle cx="15" cy="18" r="1.5" />
                </svg>
              </span>
              <span class="row-part-badge inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border shrink-0 ${color.badge}">
                Part ${rIdx + 1}
              </span>
              <input type="text" value="${row.name}"
                onchange="renameSplitRow('${row.id}', this.value)"
                class="no-drag flex-1 min-w-[140px] max-w-xs px-2.5 py-1 text-xs font-semibold bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-violet-500" />
              <span class="row-count-badge px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-200/70 text-slate-700 shrink-0">
                ${row.pageIds.length} page${row.pageIds.length === 1 ? '' : 's'}
              </span>
            </div>

            <div class="flex items-center gap-1.5 no-drag">
              <button type="button" onclick="rotateSplitRow('${row.id}', -90)" title="Rotate all pages in row left"
                class="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-violet-50 hover:text-violet-700 text-slate-600 transition">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
                </svg>
              </button>
              <button type="button" onclick="rotateSplitRow('${row.id}', 90)" title="Rotate all pages in row right"
                class="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-violet-50 hover:text-violet-700 text-slate-600 transition">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M21 10H11a8 8 0 00-8 8v2m18-10l-6 6m6-6l-6-6" />
                </svg>
              </button>
              <button type="button" onclick="downloadSingleSplitRow('${row.id}')" ${row.pageIds.length === 0 ? 'disabled' : ''}
                class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-xs font-semibold transition">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                Download PDF
              </button>
              <button type="button" onclick="removeSplitRow('${row.id}')" title="Remove sub-PDF row"
                class="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 transition">
                <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                  <path stroke-linecap="round" stroke-linejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
              </button>
            </div>
          </div>

          <!-- Horizontal Drag-and-Drop Page Lane -->
          <div class="split-row-lane p-3.5 flex items-stretch gap-3 overflow-x-auto min-h-[150px] bg-slate-50/40" data-row-id="${row.id}"></div>
        `;

        const lane = rowEl.querySelector('.split-row-lane');
        if (row.pageIds.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'lane-empty-hint flex-1 flex items-center justify-center border-2 border-dashed border-slate-200 rounded-xl p-6 text-xs text-slate-400 pointer-events-none';
          empty.textContent = 'Drop pages here from another row';
          lane.appendChild(empty);
        } else {
          row.pageIds.forEach((pid) => {
            const page = pageMap.get(pid);
            if (!page) return;
            const card = document.createElement('div');
            card.dataset.pageId = page.id;
            card.className = 'w-[140px] sm:w-[150px] bg-white border border-slate-200 rounded-xl p-2 shadow-sm hover:shadow-md transition flex flex-col gap-1.5 shrink-0 cursor-grab active:cursor-grabbing select-none';
            card.innerHTML = `
              <div class="flex items-center justify-between text-[10px] font-semibold text-slate-500">
                <span>p.${page.pageNumber}</span>
                <span>${((page.addedRotation % 360) + 360) % 360}&deg;</span>
              </div>
              <div class="bg-slate-100 rounded-lg h-28 flex items-center justify-center overflow-hidden p-1">
                <img src="${page.thumbnailUrl}" alt="Page ${page.pageNumber}"
                  class="preview-rotate max-h-full max-w-full object-contain rounded shadow-sm bg-white pointer-events-none"
                  style="transform: rotate(${page.addedRotation}deg);" />
              </div>
              <div class="flex items-center justify-between gap-1 no-drag">
                <div class="flex items-center gap-1">
                  <button type="button" onclick="splitRotatePage('${page.id}', -90)" class="p-1 rounded-md bg-slate-100 hover:bg-violet-100 text-slate-700 transition" title="Rotate left">
                    <svg class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
                    </svg>
                  </button>
                  <button type="button" onclick="splitRotatePage('${page.id}', 90)" class="p-1 rounded-md bg-slate-100 hover:bg-violet-100 text-slate-700 transition" title="Rotate right">
                    <svg class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M21 10H11a8 8 0 00-8 8v2m18-10l-6 6m6-6l-6-6" />
                    </svg>
                  </button>
                </div>
                <button type="button" onclick="splitRemovePageFromRow('${row.id}', '${page.id}')" class="p-1 rounded-md bg-rose-50 hover:bg-rose-100 text-rose-600 transition" title="Remove page">
                  <svg class="w-3 h-3" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            `;
            lane.appendChild(card);
          });
        }

        container.appendChild(rowEl);
      });

      initSplitSortables();
    }

    function renameSplitRow(rowId, newName) {
      const row = state.split.rows.find((r) => r.id === rowId);
      if (!row) return;
      row.name = newName.trim() || row.name;
      updateSplitSummary();
    }

    /**
     * Initialize vertical SortableJS for sub-PDF rows AND shared-group horizontal SortableJS
     * for pages within/across rows (both using forceFallback: true and fallbackOnBody: true).
     */
    function initSplitSortables() {
      destroySplitSortables();

      const rowsContainer = document.getElementById('split-rows-container');
      state.split.rowSortable = Sortable.create(rowsContainer, {
        animation: 200,
        handle: '.row-drag-handle',
        forceFallback: true,
        fallbackOnBody: true,
        filter: 'button, input, .no-drag',
        preventOnFilter: false,
        ghostClass: 'sortable-ghost',
        chosenClass: 'sortable-chosen',
        dragClass: 'sortable-drag',
        onEnd: () => {
          const orderedIds = Array.from(rowsContainer.children).map((el) => el.dataset.rowId);
          const rowMap = new Map(state.split.rows.map((r) => [r.id, r]));
          state.split.rows = orderedIds.map((id) => rowMap.get(id)).filter(Boolean);
          renderSplitUI();
        },
      });

      const lanes = rowsContainer.querySelectorAll('.split-row-lane');
      lanes.forEach((lane) => {
        const s = Sortable.create(lane, {
          group: 'split-pages-shared',
          animation: 180,
          forceFallback: true,
          fallbackOnBody: true,
          draggable: '[data-page-id]',
          filter: 'button, input, .no-drag',
          preventOnFilter: false,
          ghostClass: 'sortable-ghost',
          chosenClass: 'sortable-chosen',
          dragClass: 'sortable-drag',
          onEnd: () => {
            // Sync every row's pageIds directly from the DOM after moving within or across rows
            document.querySelectorAll('.split-row-lane').forEach((laneEl) => {
              const rId = laneEl.dataset.rowId;
              const row = state.split.rows.find((r) => r.id === rId);
              if (!row) return;
              row.pageIds = Array.from(laneEl.querySelectorAll('[data-page-id]')).map((el) => el.dataset.pageId);
            });
            renderSplitUI();
          },
        });
        state.split.pageSortables.push(s);
      });
    }

    async function buildSplitPartBytes(groupPages) {
      const srcDoc = await PDFLib.PDFDocument.load(state.split.bytes.slice(0), { ignoreEncryption: true });
      const outDoc = await PDFLib.PDFDocument.create();
      for (const p of groupPages) {
        const [copied] = await outDoc.copyPages(srcDoc, [p.pageIndex]);
        const existingAngle = copied.getRotation().angle || 0;
        const finalAngle = ((existingAngle + p.addedRotation) % 360 + 360) % 360;
        copied.setRotation(PDFLib.degrees(finalAngle));
        outDoc.addPage(copied);
      }
      return outDoc.save();
    }

    async function downloadSingleSplitRow(rowId) {
      const row = state.split.rows.find((r) => r.id === rowId);
      if (!row || row.pageIds.length === 0) return;
      const pageMap = new Map(state.split.pages.map((p) => [p.id, p]));
      const groupPages = row.pageIds.map((id) => pageMap.get(id)).filter(Boolean);
      try {
        setProgress(true, `Exporting "${row.name}"...`, 50);
        const bytes = await buildSplitPartBytes(groupPages);
        let name = row.name.trim() || 'subpdf.pdf';
        if (!name.toLowerCase().endsWith('.pdf')) name += '.pdf';
        downloadBlob(new Blob([bytes], { type: 'application/pdf' }), name);
        setProgress(false);
        showBanner(`Downloaded "${name}".`, 'success');
      } catch (err) {
        console.error(err);
        setProgress(false);
        showBanner('Failed to export sub-PDF.', 'error');
      }
    }

    async function downloadAllSplitZip() {
      const pageMap = new Map(state.split.pages.map((p) => [p.id, p]));
      const nonEmptyRows = state.split.rows.filter((r) => r.pageIds.length > 0);
      if (nonEmptyRows.length === 0) {
        showBanner('No pages available in any sub-PDF row to export.', 'error');
        return;
      }
      try {
        setProgress(true, 'Generating ZIP archive...', 10);
        const zip = new JSZip();
        const baseName = stripPdfExt(state.split.name);

        for (let i = 0; i < nonEmptyRows.length; i++) {
          const row = nonEmptyRows[i];
          const groupPages = row.pageIds.map((id) => pageMap.get(id)).filter(Boolean);
          const bytes = await buildSplitPartBytes(groupPages);
          let name = row.name.trim() || `${baseName}_part${i + 1}.pdf`;
          if (!name.toLowerCase().endsWith('.pdf')) name += '.pdf';
          zip.file(name, bytes);
          setProgress(true, `Packing "${name}" (${i + 1}/${nonEmptyRows.length})...`, 10 + ((i + 1) / nonEmptyRows.length) * 75);
        }

        const zipBlob = await zip.generateAsync({ type: 'blob' });
        downloadBlob(zipBlob, `${baseName}_split_pdfs.zip`);
        setProgress(false);
        showBanner(`Downloaded ${nonEmptyRows.length} sub-PDFs as "${baseName}_split_pdfs.zip"!`, 'success');
      } catch (err) {
        console.error(err);
        setProgress(false);
        showBanner('Failed to create ZIP archive.', 'error');
      }
    }

    // =========================================================================
    // HIGH-RES PAGE PREVIEW / EXPAND LIGHTBOX MODAL
    // =========================================================================

    const previewState = {
      open: false,
      mode: null,      // 'merge' | 'split'
      index: 0,        // Index in state.pages (merge) or state.split.pages (split)
      zoom: null,      // null = Fit to screen, number = explicit scale multiplier (e.g., 1, 1.5, 2)
      renderToken: 0,  // Cancels stale async renders when flipping fast
      docCache: new Map(), // Caches loaded pdfjs documents by key for instant high-res rendering
    };

    function openMergePreview(pageId) {
      const idx = state.pages.findIndex((p) => p.id === pageId);
      if (idx === -1) return;
      previewState.mode = 'merge';
      previewState.index = idx;
      previewState.zoom = null;
      previewState.open = true;
      document.getElementById('preview-modal').classList.remove('hidden');
      document.body.classList.add('overflow-hidden');
      renderPreviewModal();
    }

    function openSplitPreview(splitIdx) {
      if (splitIdx < 0 || splitIdx >= state.split.pages.length) return;
      previewState.mode = 'split';
      previewState.index = splitIdx;
      previewState.zoom = null;
      previewState.open = true;
      document.getElementById('preview-modal').classList.remove('hidden');
      document.body.classList.add('overflow-hidden');
      renderPreviewModal();
    }

    function closePreviewModal() {
      previewState.open = false;
      previewState.renderToken++;
      document.getElementById('preview-modal').classList.add('hidden');
      document.body.classList.remove('overflow-hidden');
    }

    function getPreviewList() {
      return previewState.mode === 'split' ? state.split.pages : state.pages;
    }

    function navigatePreview(delta) {
      const list = getPreviewList();
      if (!list.length) return;
      const next = previewState.index + delta;
      if (next < 0 || next >= list.length) return;
      previewState.index = next;
      renderPreviewModal();
    }

    function adjustPreviewZoom(delta) {
      const current = previewState.zoom === null ? 1.0 : previewState.zoom;
      previewState.zoom = Math.max(0.5, Math.min(3.5, Math.round((current + delta) * 100) / 100));
      renderPreviewModal();
    }

    function setPreviewFit() {
      previewState.zoom = null;
      renderPreviewModal();
    }

    function rotatePreviewPage(delta) {
      const list = getPreviewList();
      const page = list[previewState.index];
      if (!page) return;
      page.addedRotation = (page.addedRotation + delta) % 360;
      if (previewState.mode === 'merge') {
        renderMergeUI();
      } else {
        renderSplitUI();
      }
      renderPreviewModal();
    }

    function removePreviewPage() {
      const list = getPreviewList();
      const page = list[previewState.index];
      if (!page) return;

      if (previewState.mode === 'merge') {
        mergeRemovePage(page.id);
        if (state.pages.length === 0) {
          closePreviewModal();
          return;
        }
        previewState.index = Math.min(previewState.index, state.pages.length - 1);
        renderPreviewModal();
      } else {
        state.split.pages.splice(previewState.index, 1);
        renderSplitUI();
        if (state.split.pages.length === 0) {
          closePreviewModal();
          return;
        }
        previewState.index = Math.min(previewState.index, state.split.pages.length - 1);
        renderPreviewModal();
      }
    }

    async function getCachedPdfJsDoc(cacheKey, bytes) {
      if (previewState.docCache.has(cacheKey)) {
        return previewState.docCache.get(cacheKey);
      }
      const doc = await pdfjsLib.getDocument({ data: bytes.slice(0) }).promise;
      previewState.docCache.set(cacheKey, doc);
      return doc;
    }

    async function renderPreviewModal() {
      if (!previewState.open) return;
      const list = getPreviewList();
      const page = list[previewState.index];
      if (!page) {
        closePreviewModal();
        return;
      }

      const token = ++previewState.renderToken;
      const badgeEl = document.getElementById('preview-source-badge');
      const infoEl = document.getElementById('preview-page-info');
      const zoomEl = document.getElementById('preview-zoom-label');
      const prevBtn = document.getElementById('preview-prev-btn');
      const nextBtn = document.getElementById('preview-next-btn');
      const spinner = document.getElementById('preview-spinner');
      const canvas = document.getElementById('preview-canvas');

      // Update header metadata
      if (previewState.mode === 'merge') {
        const src = getSourceById(page.sourceId);
        const color = src ? COLOR_PALETTE[src.colorIndex % COLOR_PALETTE.length] : COLOR_PALETTE[0];
        badgeEl.className = `inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border truncate max-w-[200px] sm:max-w-xs ${color.badge}`;
        badgeEl.textContent = src ? src.name : 'PDF';
        const deg = ((page.addedRotation % 360) + 360) % 360;
        infoEl.textContent = `Orig p.${page.pageNumber} • Position #${previewState.index + 1} of ${list.length} • ${deg}°`;
      } else {
        badgeEl.className = 'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border truncate max-w-[200px] sm:max-w-xs bg-violet-50 text-violet-700 border-violet-200';
        badgeEl.textContent = state.split.name || 'PDF';
        const deg = ((page.addedRotation % 360) + 360) % 360;
        infoEl.textContent = `Page ${page.pageNumber} (${previewState.index + 1} of ${list.length}) • ${deg}°`;
      }

      zoomEl.textContent = previewState.zoom === null ? 'Fit' : `${Math.round(previewState.zoom * 100)}%`;
      prevBtn.disabled = previewState.index === 0;
      nextBtn.disabled = previewState.index >= list.length - 1;

      // Render high-resolution PDF page onto canvas
      spinner.classList.remove('hidden');
      try {
        let doc;
        if (previewState.mode === 'merge') {
          const src = getSourceById(page.sourceId);
          if (!src) return;
          doc = await getCachedPdfJsDoc(`merge-${src.id}`, src.bytes);
        } else {
          if (!state.split.bytes) return;
          doc = await getCachedPdfJsDoc(`split-${state.split.name}-${state.split.bytes.length}`, state.split.bytes);
        }

        if (token !== previewState.renderToken) return;
        const pdfPage = await doc.getPage(page.pageNumber);
        if (token !== previewState.renderToken) return;

        const baseRotation = pdfPage.rotate || 0;
        const totalRotation = ((baseRotation + page.addedRotation) % 360 + 360) % 360;
        const unscaledViewport = pdfPage.getViewport({ scale: 1, rotation: totalRotation });

        let targetScale;
        if (previewState.zoom === null) {
          const maxW = Math.max(240, window.innerWidth - 140);
          const maxH = Math.max(240, window.innerHeight - 170);
          targetScale = Math.min(maxW / unscaledViewport.width, maxH / unscaledViewport.height);
        } else {
          targetScale = previewState.zoom;
        }

        // Render at crisp DPR (up to 2.0-2.5x) for sharp text
        const dpr = Math.min(2.5, Math.max(1.5, window.devicePixelRatio || 1));
        const renderViewport = pdfPage.getViewport({ scale: targetScale * dpr, rotation: totalRotation });
        const displayW = Math.round(unscaledViewport.width * targetScale);
        const displayH = Math.round(unscaledViewport.height * targetScale);

        canvas.width = Math.round(renderViewport.width);
        canvas.height = Math.round(renderViewport.height);
        canvas.style.width = `${displayW}px`;
        canvas.style.height = `${displayH}px`;

        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        await pdfPage.render({ canvasContext: ctx, viewport: renderViewport }).promise;
      } catch (err) {
        console.error('Preview render error:', err);
      } finally {
        if (token === previewState.renderToken) {
          spinner.classList.add('hidden');
        }
      }
    }

    // Keyboard shortcuts while the preview modal is open
    window.addEventListener('keydown', (e) => {
      if (!previewState.open) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closePreviewModal();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        navigatePreview(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        navigatePreview(1);
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        rotatePreviewPage(90);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        adjustPreviewZoom(0.25);
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        adjustPreviewZoom(-0.25);
      }
    });
