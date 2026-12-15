/* Scaffale — libreria PDF personale. Tutto resta nel browser (IndexedDB). */
pdfjsLib.GlobalWorkerOptions.workerSrc =
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const COLORS = { nero:'#18181b', giallo:'#ffd83d', verde:'#5fd67f', blu:'#69b6ff', rosa:'#ff8fb4' };
const colorValue = color => COLORS[color] || (/^#[\da-f]{6}$/i.test(color || '') ? color : COLORS.giallo);
const BUILD_INFO = Object.freeze({ id:'__BUILD_ID__', builtAt:'__BUILD_DATE__' });
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function isCancellation(err){
  if(!err) return true;
  if(err.name === 'AbortError' || err.name === 'RenderingCancelledException' || err.name === 'AbortException') return true;
  if(typeof err.message === 'string' && (err.message.includes('cancelled') || err.message.includes('abort') || err.message.includes('Page preparation cancelled'))) return true;
  return false;
}

/* ---------------- Utilità UI ---------------- */
let toastT;
function toast(msg){
  const t = $('#toast'); t.textContent = msg; t.classList.add('is-on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('is-on'), 1900);
}
let screenAnimations = [], stageRevealAnim = null, flipBackTimer = 0, slotCleanupTimer = 0, openUiTimer = 0;
const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function clearSlotsVisual(){
  clearTimeout(slotCleanupTimer); slotCleanupTimer = 0;
  for (const slot of SLOTS) {
    clearDetail(slot); slot.task?.cancel(); slot.page = 0; slot.view = null;
    slot.canvas.width = 0; slot.canvas.height = 0; slot.text.replaceChildren();
    slot.mark.replaceChildren(); slot.ink.replaceChildren();
  }
}
const show = (screen) => {
  const lib = $('#library'), reader = $('#reader');
  const current = lib.classList.contains('is-active') ? 'library' : 'reader';
  for (const a of screenAnimations) a.cancel();
  screenAnimations = [];
  lib.classList.remove('is-leaving', 'is-entering');
  reader.classList.remove('is-leaving', 'is-entering');
  lib.classList.toggle('is-active', screen === 'library');
  reader.classList.toggle('is-active', screen === 'reader');
  if (current === screen || prefersReducedMotion() || typeof Element.prototype.animate !== 'function') return;

  if (screen === 'reader') {
    lib.classList.add('is-leaving');
    reader.classList.add('is-entering');
    lib.style.zIndex = '10';
    const aLeave = lib.animate(
      [{ opacity: 1, transform: 'scale(1)' }, { opacity: .55, transform: 'scale(.97)' }],
      { duration: 290, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' }
    );
    const aEnter = reader.animate(
      [{ opacity: 0, transform: 'translate3d(0,26px,0) scale(.96)' }, { opacity: 1, transform: 'translate3d(0,0,0) scale(1)' }],
      { duration: 290, easing: 'cubic-bezier(.22,1,.36,1)' }
    );
    const done = () => {
      lib.classList.remove('is-leaving');
      lib.style.zIndex = '';
      reader.classList.remove('is-entering');
      aLeave.cancel();
    };
    aEnter.onfinish = done;
    screenAnimations.push(aLeave, aEnter);
  } else {
    reader.classList.add('is-leaving');
    const aLeave = reader.animate(
      [{ opacity: 1, transform: 'translate3d(0,0,0) scale(1)' }, { opacity: 0, transform: 'translate3d(0,26px,0) scale(.955)' }],
      { duration: 260, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' }
    );
    const aEnter = lib.animate(
      [{ opacity: .55, transform: 'scale(.97)' }, { opacity: 1, transform: 'scale(1)' }],
      { duration: 290, easing: 'cubic-bezier(.22,1,.36,1)' }
    );
    aLeave.onfinish = () => {
      reader.classList.remove('is-leaving');
      aLeave.cancel();
      clearSlotsVisual();
    };
    screenAnimations.push(aLeave, aEnter);
  }
};

/* ---------------- Libreria ---------------- */
let books = [], includedBooks = [], sort = 'recent', sheetBook = null;
let catalogPromise;
const catalog = () => catalogPromise ||= fetch('library/catalog.json').then(r=>{if(!r.ok)throw new Error('Catalogo non disponibile');return r.json();}).catch(()=>{catalogPromise=null;toast('Catalogo non disponibile: riprova quando sei online');return [];});

/* ---------------- Download offline (singolo libro) ---------------- */
const OfflineBooks = (() => {
  const PREFIX = 'scaffale-offline-';
  const DOWNLOAD_SVG = '<svg viewBox="0 0 24 24"><path d="M12 4v11m0 0l-4-4m4 4l4-4M4 17v2a1 1 0 001 1h14a1 1 0 001-1v-2"/></svg>';
  const DONE_SVG = '<svg viewBox="0 0 24 24"><path d="M5 13l4 4L19 7"/></svg>';
  const canOffscreen = typeof OffscreenCanvas === 'function' && typeof OffscreenCanvas.prototype.convertToBlob === 'function';
  const makeHdCanvas = () => canOffscreen ? new OffscreenCanvas(1, 1) : document.createElement('canvas');
  const encodeHdBlob = canvas => canOffscreen
    ? canvas.convertToBlob({ type: 'image/jpeg', quality: 0.78 })
    : new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.78));
  const ready = new Set();
  const hdReady = new Set();
  const active = new Map(); // id -> { controller, pct }

  const keyFor = id => PREFIX + id;
  async function sync() {
    if (!('caches' in window)) return;
    try {
      const keys = (await caches.keys()).filter(k => k.startsWith(PREFIX));
      ready.clear();
      hdReady.clear();
      await Promise.all(keys.map(async k => {
        const id = k.slice(PREFIX.length);
        ready.add(id);
        const c = await caches.open(k);
        const reqs = await c.keys();
        if (reqs.some(r => r.url.endsWith('/hd/ready.json'))) hdReady.add(id);
      }));
    } catch {}
  }
  const has = id => ready.has(id);
  const hasHd = id => hdReady.has(id);
  const isBusy = id => active.has(id);
  const progress = id => active.get(id)?.pct ?? null;
  const isQueued = id => !!active.get(id)?.queued;
  const queue = [];
  let draining = false;

  async function saveHdBlob(cache, hdUrl, canvas) {
    const blob = await encodeHdBlob(canvas);
    if (!blob) return;
    await cache.put(hdUrl, new Response(blob, {
      headers: { 'Content-Type': 'image/jpeg', 'Content-Length': String(blob.size) }
    }));
  }

  async function cacheHdFromPage(bookId, hdUrl, page) {
    if (!('caches' in window) || !hdUrl || !ready.has(bookId)) return;
    try {
      const cache = await caches.open(keyFor(bookId));
      if (await cache.match(hdUrl)) return;
      const baseVp = page.getViewport({ scale: 1 });
      const scale = Math.min(880 / baseVp.width, Math.sqrt(1150000 / (baseVp.width * baseVp.height)), 2.0);
      const vp = page.getViewport({ scale });
      const canvas = makeHdCanvas();
      canvas.width = Math.max(1, Math.floor(vp.width));
      canvas.height = Math.max(1, Math.floor(vp.height));
      const ctx = canvas.getContext('2d', { alpha: false });
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      await saveHdBlob(cache, hdUrl, canvas);
      canvas.width = 0; canvas.height = 0;
    } catch {}
  }

  function paintButton(btn, id) {
    const pct = progress(id), queued = isQueued(id), done = has(id), hd = hasHd(id);
    btn.classList.toggle('is-busy', pct !== null);
    btn.classList.toggle('is-queued', queued);
    btn.classList.toggle('is-done', done && hd && pct === null && !queued);
    if (pct !== null) {
      btn.textContent = `${pct}%`;
      btn.title = 'Annulla download offline';
      btn.setAttribute('aria-label', `Download ${pct}%, tocca per annullare`);
    } else if (queued) {
      btn.textContent = '⋯';
      btn.title = 'In coda (tocca per annullare)';
      btn.setAttribute('aria-label', 'In coda per il download, tocca per annullare');
    } else if (done && hd) {
      btn.innerHTML = DONE_SVG;
      btn.title = 'Disponibile offline (tocca per gestire)';
      btn.setAttribute('aria-label', 'Disponibile offline');
    } else {
      btn.innerHTML = DOWNLOAD_SVG;
      btn.title = 'Scarica per lettura offline';
      btn.setAttribute('aria-label', 'Scarica offline');
    }
  }

  function updateCardUI(id) {
    const btn = document.querySelector(`.card-offline[data-book-id="${CSS.escape(id)}"]`);
    if (btn) paintButton(btn, id);
  }

  function cancel(id) {
    const job = active.get(id);
    if (job) { job.controller.abort(); active.delete(id); updateCardUI(id); }
    for (let i = queue.length - 1; i >= 0; i--) {
      if (queue[i].b.id === id) {
        const [item] = queue.splice(i, 1);
        item.resolve();
      }
    }
  }

  async function remove(id) {
    cancel(id);
    ready.delete(id);
    hdReady.delete(id);
    if ('caches' in window) await caches.delete(keyFor(id));
    updateCardUI(id);
    renderGrid();
    toast('Download offline rimosso');
  }

  function yieldForUi(budgetStart) {
    const busy = !document.hidden && (openingBook || screenAnimations.length > 0 || readerBusy());
    if (busy) return new Promise(r => setTimeout(r, 90)).then(() => performance.now());
    if (document.hidden) {
      return (performance.now() - budgetStart >= 24)
        ? new Promise(r => setTimeout(r, 4)).then(() => performance.now())
        : Promise.resolve(budgetStart);
    }
    if (performance.now() - budgetStart >= 8) {
      return new Promise(r => requestAnimationFrame(r)).then(() => performance.now());
    }
    return Promise.resolve(budgetStart);
  }

  async function runDownload(b, controller) {
    const jobEntry = active.get(b.id);
    if (jobEntry) { jobEntry.queued = false; jobEntry.pct = 0; }
    updateCardUI(b.id);
    toast(`Scarico ${b.title} offline…`);
    let pdfWorker = null, docTask = null;
    try {
      await navigator.storage?.persist?.().catch(() => {});
      const base = new URL(b.prepared, location.href);
      const res = await fetch(base, { signal: controller.signal });
      if (!res.ok) throw new Error('Manifest non disponibile');
      const manifest = await res.clone().json();
      const urls = [];
      if (b.coverUrl) urls.push(new URL(b.coverUrl, location.href).href);
      if (manifest.search) urls.push(new URL(manifest.search, base).href);
      for (const s of manifest.sections || []) urls.push(new URL(s.url, base).href);
      for (const t of manifest.turnSheets || []) urls.push(new URL(t.url, base).href);

      const cache = await caches.open(keyFor(b.id));
      const existingUrls = new Set((await cache.keys()).map(r => r.url));
      await cache.put(base.href, res);
      const setPct = pct => {
        const job = active.get(b.id);
        if (job && pct !== job.pct) { job.pct = pct; updateCardUI(b.id); }
      };

      const pendingUrls = urls.filter(u => !existingUrls.has(u));
      let doneCount = urls.length - pendingUrls.length, nextIdx = 0;
      if (pendingUrls.length) {
        const netWorker = async () => {
          while (nextIdx < pendingUrls.length) {
            if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
            const u = pendingUrls[nextIdx++];
            const r = await fetch(u, { signal: controller.signal });
            if (!r.ok) throw new Error('Errore download risorsa');
            await cache.put(u, r);
            existingUrls.add(u);
            doneCount++;
            setPct(Math.min(25, Math.round((doneCount / Math.max(1, urls.length)) * 25)));
          }
        };
        await Promise.all(Array.from({ length: Math.min(4, pendingUrls.length) }, netWorker));
      } else {
        setPct(25);
      }

      const hdUrlFor = p => new URL(`hd/${String(p).padStart(5, '0')}.jpg`, base).href;
      const sections = manifest.sections || [];
      const startPage = Math.max(1, Math.min(manifest.pages, b.page || 1));
      let startSecIdx = sections.findIndex(s => startPage >= s.first && startPage < s.first + s.count);
      if (startSecIdx < 0) startSecIdx = 0;
      const secOrder = [];
      for (let i = startSecIdx; i < sections.length; i++) secOrder.push(sections[i]);
      for (let i = startSecIdx - 1; i >= 0; i--) secOrder.push(sections[i]);

      let hdDone = 0;
      const pendingSections = [];
      for (const s of secOrder) {
        let missing = false;
        for (let p = s.first; p < s.first + s.count; p++) {
          if (existingUrls.has(hdUrlFor(p))) hdDone++;
          else missing = true;
        }
        if (missing) pendingSections.push(s);
      }

      if (pendingSections.length) {
        pdfWorker = new pdfjsLib.PDFWorker();
        const pool = [makeHdCanvas(), makeHdCanvas()];
        let poolIdx = 0, pendingWrite = null, lastPaint = 0, budgetStart = performance.now();
        try {
          for (const sec of pendingSections) {
            if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
            const secRes = await cache.match(new URL(sec.url, base).href);
            if (!secRes) throw new Error('Sezione PDF mancante');
            const buf = await secRes.arrayBuffer();
            if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
            docTask = pdfjsLib.getDocument({ data: buf, worker: pdfWorker, isEvalSupported: false });
            try {
              const secDoc = await docTask.promise;
              for (let offset = 0; offset < sec.count; offset++) {
                if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
                budgetStart = await yieldForUi(budgetStart);
                if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError');
                const p = sec.first + offset;
                const hdUrl = hdUrlFor(p);
                if (existingUrls.has(hdUrl)) continue;
                const page = await secDoc.getPage(offset + 1);
                const cvs = pool[poolIdx++ & 1];
                try {
                  const baseVp = page.getViewport({ scale: 1 });
                  const scale = Math.min(880 / baseVp.width, Math.sqrt(1150000 / (baseVp.width * baseVp.height)), 2.0);
                  const vp = page.getViewport({ scale });
                  cvs.width = Math.max(1, Math.floor(vp.width));
                  cvs.height = Math.max(1, Math.floor(vp.height));
                  const ctx = cvs.getContext('2d', { alpha: false });
                  ctx.fillStyle = '#fff';
                  ctx.fillRect(0, 0, cvs.width, cvs.height);
                  await page.render({ canvasContext: ctx, viewport: vp }).promise;
                } finally { page.cleanup(); }
                if (pendingWrite) await pendingWrite;
                pendingWrite = (async () => {
                  const blob = await encodeHdBlob(cvs);
                  if (blob && !controller.signal.aborted) {
                    await cache.put(hdUrl, new Response(blob, {
                      headers: { 'Content-Type': 'image/jpeg', 'Content-Length': String(blob.size) }
                    }));
                    existingUrls.add(hdUrl);
                  }
                  hdDone++;
                  const now = performance.now();
                  if (now - lastPaint > 120) {
                    lastPaint = now;
                    setPct(Math.min(99, 25 + Math.round((hdDone / manifest.pages) * 75)));
                  }
                })();
              }
            } finally {
              await docTask.destroy().catch(() => {});
              docTask = null;
            }
          }
          if (pendingWrite) await pendingWrite;
        } finally {
          for (const c of pool) { c.width = 0; c.height = 0; }
          pdfWorker.destroy(); pdfWorker = null;
        }
      }

      await cache.put(new URL('hd/ready.json', base).href, new Response('1', { headers: { 'Content-Type': 'text/plain' } }));
      if (active.get(b.id)?.controller === controller) active.delete(b.id);
      ready.add(b.id);
      hdReady.add(b.id);
      updateCardUI(b.id);
      const subEl = document.querySelector(`.card[data-book-id="${CSS.escape(b.id)}"] p`);
      if (subEl) {
        const baseSub = b.pages ? `${b.page || 1} di ${b.pages}` : (b.subject || 'PDF');
        subEl.textContent = `${baseSub} · Offline`;
      }
      toast(`${b.title} pronto offline`);
    } catch (err) {
      await docTask?.destroy().catch(() => {});
      pdfWorker?.destroy();
      if (active.get(b.id)?.controller === controller) active.delete(b.id);
      if (!ready.has(b.id)) await caches.delete(keyFor(b.id)).catch(() => {});
      updateCardUI(b.id);
      if (!isCancellation(err)) toast(`Errore durante il download di ${b.title}`);
    }
  }

  async function drainQueue() {
    if (draining) return;
    draining = true;
    try {
      while (queue.length) {
        const item = queue.shift();
        if (item.controller.signal.aborted) { item.resolve(); continue; }
        await runDownload(item.b, item.controller);
        item.resolve();
      }
    } finally {
      draining = false;
    }
  }

  function download(b) {
    if (!('caches' in window) || !b.prepared) {
      toast('Download offline non supportato su questo browser');
      return Promise.resolve();
    }
    if (active.has(b.id)) { cancel(b.id); toast('Download annullato'); return Promise.resolve(); }
    const controller = new AbortController();
    const shouldNotifyQueue = draining || queue.length > 0;
    active.set(b.id, { controller, pct: null, queued: true });
    updateCardUI(b.id);
    if (shouldNotifyQueue) toast(`${b.title} in coda`);
    return new Promise(resolve => {
      queue.push({ b, controller, resolve });
      drainQueue();
    });
  }

  return { sync, has, hasHd, isBusy, isQueued, progress, paintButton, download, remove, cancel, cacheHdFromPage };
})();

async function loadLibrary(opts = {}){
  const [saved, fixed] = await Promise.all([DB.all('bookMeta'),catalog(),OfflineBooks.sync()]);
  const progress = new Map(saved.map(b=>[b.id,b]));
  books = saved.filter(b=>!b.included);
  includedBooks = fixed.map(b=>({...progress.get(b.id),...b,included:true}));
  renderGrid(opts);
}

function sortBooks(list){
  const c = [...list];
  if (sort === 'title') c.sort((a,b) => a.title.localeCompare(b.title, 'it'));
  else if (sort === 'added') c.sort((a,b) => (b.added || 0) - (a.added || 0));
  else c.sort((a,b) => (b.opened || b.added || 0) - (a.opened || a.added || 0));
  return c;
}

function renderGrid(opts = {}){
  renderBookGrid($('#catalog-grid'),includedBooks,opts);
  renderBookGrid($('#grid'),books,opts);
  $('#empty').classList.toggle('is-on',books.length===0);
}

function renderBookGrid(grid, list, { flip = false, highlightId = null } = {}){
  const canFlip = flip && !prefersReducedMotion() && typeof Element.prototype.animate === 'function';
  const existingMap = new Map();
  const firstRects = new Map();
  for (const el of [...grid.children]) {
    const id = el.dataset.bookId;
    if (!id) continue;
    existingMap.set(id, el);
    if (canFlip) {
      const r = el.getBoundingClientRect();
      if (r.width > 0) firstRects.set(id, r);
    }
  }
  grid.style.display = list.length ? 'grid' : 'none';
  const sorted = sortBooks(list);
  const usedIds = new Set();

  for (const b of sorted){
    usedIds.add(b.id);
    const pct = b.pages ? Math.round((b.page || 1) / b.pages * 100) : 0;
    const baseSub = b.pages ? `${b.page || 1} di ${b.pages}` : (b.subject || 'PDF');
    const subText = (b.included && OfflineBooks.has(b.id) && OfflineBooks.hasHd(b.id))
      ? `${baseSub} · Offline`
      : baseSub;

    let card = existingMap.get(b.id);
    if (card) {
      card._bookRef = b;
      const cover = card.querySelector('.cover');
      const oldImg = cover.querySelector('img');
      if (!oldImg && (b.cover || b.coverUrl)) {
        cover.querySelector('.cover-fallback')?.remove();
        const img = new Image();
        const local = !!b.cover;
        img.src = local ? URL.createObjectURL(b.cover instanceof ArrayBuffer ? new Blob([b.cover],{type:'image/jpeg'}) : b.cover) : b.coverUrl;
        img.alt = `Copertina di ${b.title}`; img.loading = 'eager'; img.decoding = 'async'; img.fetchPriority = 'high';
        img.onerror = () => { if (local) URL.revokeObjectURL(img.src); img.remove(); };
        cover.prepend(img);
      }
      let pBar = cover.querySelector('.bar-progress');
      if (pct > 1) {
        if (!pBar) { pBar = document.createElement('div'); pBar.className = 'bar-progress'; pBar.innerHTML = '<i></i>'; cover.appendChild(pBar); }
        pBar.firstElementChild.style.width = `${pct}%`;
      } else pBar?.remove();
      const offBtn = cover.querySelector('.card-offline');
      if (offBtn) OfflineBooks.paintButton(offBtn, b.id);
      card.querySelector('h3').textContent = b.title;
      card.querySelector('p').textContent = subText;
      grid.appendChild(card);
      continue;
    }

    card = document.createElement('button');
    card.className = 'card';
    card.dataset.bookId = b.id;
    card._bookRef = b;
    const cover = document.createElement('div');
    cover.className = 'cover';
    const fallback=()=>{const f=document.createElement('div');f.className='cover-fallback';f.textContent=card._bookRef.title;cover.prepend(f);};
    if (b.cover || b.coverUrl){
      const img = new Image();
      const local=!!b.cover;
      img.src = local?URL.createObjectURL(b.cover instanceof ArrayBuffer ? new Blob([b.cover],{type:'image/jpeg'}) : b.cover):b.coverUrl;
      img.alt = `Copertina di ${b.title}`;img.loading='eager';img.decoding='async';img.fetchPriority='high';
      img.onerror=()=>{if(local)URL.revokeObjectURL(img.src);img.remove();fallback();};
      cover.appendChild(img);
    } else fallback();
    if (pct > 1){
      const p = document.createElement('div');
      p.className = 'bar-progress';
      p.innerHTML = `<i style="width:${pct}%"></i>`;
      cover.appendChild(p);
    }
    if (b.included && b.prepared && 'caches' in window){
      const offBtn = document.createElement('button');
      offBtn.type = 'button';
      offBtn.className = 'card-offline';
      offBtn.dataset.bookId = b.id;
      OfflineBooks.paintButton(offBtn, b.id);
      offBtn.onclick = e => {
        e.stopPropagation();
        const book = card._bookRef;
        if (OfflineBooks.has(book.id) && OfflineBooks.hasHd(book.id)) openBookSheet(book);
        else trackOfflineOperation(() => OfflineBooks.download(book));
      };
      cover.appendChild(offBtn);
    }
    const h = document.createElement('h3'); h.textContent = b.title;
    const sub = document.createElement('p'); sub.textContent = subText;
    card.append(cover, h, sub);
    let lp, lpFired = false;
    card.onclick = () => { if (lpFired) { lpFired = false; return; } openBook(card._bookRef.id, card); };
    card.oncontextmenu = e => { e.preventDefault(); openBookSheet(card._bookRef); };
    card.addEventListener('touchstart', () => { lpFired = false; lp = setTimeout(() => { lpFired = true; openBookSheet(card._bookRef); }, 550); }, {passive:true});
    ['touchend','touchmove','touchcancel'].forEach(ev =>
      card.addEventListener(ev, () => clearTimeout(lp), {passive:true}));
    grid.appendChild(card);
  }

  for (const [id, oldEl] of existingMap) {
    if (!usedIds.has(id)) {
      oldEl.querySelectorAll('img').forEach(img => { if (img.src.startsWith('blob:')) URL.revokeObjectURL(img.src); });
      oldEl.remove();
    }
  }

  if (canFlip && firstRects.size) {
    let shiftIdx = 0;
    for (const card of grid.children) {
      const id = card.dataset.bookId;
      const first = firstRects.get(id);
      if (!first) continue;
      const last = card.getBoundingClientRect();
      const dx = first.left - last.left, dy = first.top - last.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      if (id === highlightId) {
        card.style.zIndex = '6';
        const anim = card.animate([
          { transform: `translate3d(${dx}px,${dy}px,0) scale(1.06)` },
          { transform: 'translate3d(0,0,0) scale(1)' }
        ], { duration: 480, easing: 'cubic-bezier(.22,1,.36,1)' });
        anim.onfinish = () => { card.style.zIndex = ''; };
      } else {
        const delay = Math.min(shiftIdx++ * 12, 84);
        card.animate([
          { transform: `translate3d(${dx}px,${dy}px,0)` },
          { transform: 'translate3d(0,0,0)' }
        ], { duration: 430, delay, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' });
      }
    }
  }
}

function openBookSheet(b){
  if(b.included && !b.prepared)return;
  sheetBook = b;
  const mb = b.bytes ? Math.max(1, Math.round(b.bytes / (1024 * 1024))) : null;
  $('#as-title').textContent = mb && b.included ? `${b.title} (~${mb} MB)` : b.title;
  const offBtn = $('#as-offline');
  if (b.included) {
    offBtn.hidden = false;
    $('#as-rename').hidden = true;
    $('#as-delete').hidden = true;
    if (OfflineBooks.isBusy(b.id)) {
      offBtn.textContent = 'Annulla download offline';
      offBtn.classList.add('as-danger');
    } else if (OfflineBooks.has(b.id)) {
      offBtn.textContent = 'Rimuovi download offline';
      offBtn.classList.add('as-danger');
    } else {
      offBtn.textContent = mb ? `Scarica offline (~${mb} MB)` : 'Scarica offline';
      offBtn.classList.remove('as-danger');
    }
  } else {
    offBtn.hidden = true;
    $('#as-rename').hidden = false;
    $('#as-delete').hidden = false;
  }
  $('#book-sheet').classList.add('is-on');
}
$('#as-cancel').onclick = () => $('#book-sheet').classList.remove('is-on');
$('#as-offline').onclick = async () => {
  const b = sheetBook; $('#book-sheet').classList.remove('is-on');
  if (!b) return;
  if (OfflineBooks.isBusy(b.id)) { OfflineBooks.cancel(b.id); toast('Download annullato'); }
  else if (OfflineBooks.has(b.id)) await trackOfflineOperation(() => OfflineBooks.remove(b.id));
  else await trackOfflineOperation(() => OfflineBooks.download(b));
};
$('#as-rename').onclick = async () => {
  const b = sheetBook; $('#book-sheet').classList.remove('is-on');
  if (!b || b.included) return;
  const t = prompt('Nuovo titolo', b.title);
  if (t && t.trim()){
    b.title = t.trim();
    await DB.put('bookMeta', bookMetadata(b));
    if (R.book && R.book.id === b.id){R.book.title=b.title;$('#r-title').textContent = b.title;}
    loadLibrary();
  }
};
$('#as-delete').onclick = async () => {
  const b = sheetBook; $('#book-sheet').classList.remove('is-on');
  if (!b || b.included) return;
  await DB.delBook(b.id);
  toast('Libro eliminato');
  if (R.book && R.book.id === b.id) $('#btn-back').click();
  loadLibrary();
};

let importing=false,pendingStorageWrites=0,pendingOfflineOperations=0;
async function trackOfflineOperation(operation){
  pendingOfflineOperations++;
  try{return await operation();}
  finally{pendingOfflineOperations--;}
}
for(const method of ['put','del','delBook']){
  const write=DB[method].bind(DB);
  DB[method]=(...args)=>{
    pendingStorageWrites++;
    return write(...args).finally(()=>{pendingStorageWrites--;});
  };
}
async function addFiles(files){
  dismissSplash();
  if(importing){toast('Importazione già in corso');return;}
  importing=true;$('#btn-add').disabled=true;$('#btn-add-empty').disabled=true;
  try{
    for(const f of files){
      if(f.type!=='application/pdf' && !f.name.toLowerCase().endsWith('.pdf'))continue;
      const title=f.name.replace(/\.pdf$/i,'').replace(/[_]+/g,' ').trim();
      toast(`Aggiungo ${title}…`);
      try{
        await DB.importFile(f,{id:uid(),title,cover:null,pages:0,page:1,added:Date.now(),opened:0});
        await loadLibrary();
      }catch(error){toast(`Impossibile aggiungere ${title}: controlla lo spazio disponibile`);}
    }
  }finally{importing=false;$('#btn-add').disabled=false;$('#btn-add-empty').disabled=false;}
}

/* ---------------- Lettore ---------------- */
const SLOTS = [...document.querySelectorAll('#spread .page-wrap')].map(wrap => ({
  wrap, canvas: wrap.querySelector('.canvas'), text: wrap.querySelector('.text-layer'),
  mark: wrap.querySelector('.mark-layer'), ink: wrap.querySelector('.ink-layer'),
  page: 0, task: null
}));

const R = { book:null, doc:null, page:1, zoom:1, spread:false, marks:[], ink:[], pending:null,
            tool:'testo', color:'giallo', size:1, pencilOnly:true, undo:[] };
const isOfflineBook = () => !!(R.book?.included && OfflineBooks.has(R.book.id));
const isLocalBook = () => !!R.book && (!R.book.included || OfflineBooks.has(R.book.id));

/* Keep a small LRU of prepared canvases and text layers. Annotations stay live
   and are redrawn from IndexedDB-backed state whenever a cached page is shown. */
const PageStore = (()=>{
  const entries=new Map(),pending=new Map();
  const MAX_ENTRIES=6,MAX_PIXELS=12000000;
  let doc=null,epoch=0,protectedKeys=new Set(),backgroundVersion=0;
  let running=0;const waiting=[];
  const stats={hits:0,renders:0,previews:0,prefetched:0,evictions:0};
  const abort=()=>new DOMException('Page preparation cancelled','AbortError');
  const pixels=()=>[...entries.values()].reduce((n,v)=>n+v.canvas.width*v.canvas.height,0);
  function key(n,twoUp){return `${n}:${twoUp?2:1}:${$('#stage').clientWidth}:${Math.min(devicePixelRatio||1,2)}`;}
  function discard(job){
    job.cancelled=true;job.task?.cancel();job.textTask?.cancel();
    job.controller.abort();
    const i=waiting.findIndex(w=>w.job===job);
    if(i>=0)waiting.splice(i,1)[0].reject(abort());
    if(pending.get(job.key)===job) pending.delete(job.key);
  }
  function acquire(job){
    if(running<2){running++;job.running=true;return Promise.resolve();}
    return new Promise((resolve,reject)=>{
      const item={job,resolve,reject};if(job.background)waiting.push(item);else waiting.unshift(item);
    });
  }
  function release(job){
    if(!job.running)return;
    job.running=false;running--;
    while(waiting.length){
      const item=waiting.shift();
      if(item.job.cancelled){item.reject(abort());continue;}
      running++;item.job.running=true;item.resolve();break;
    }
  }
  async function ensurePDF(view){
    if(view.pdfPage)return view.pdfPage;
    if(!view.pdfReady)view.pdfReady=(async()=>{
      const page=await view.doc.getPage(view.page);
      if(view.textDisposed || view.epoch!==epoch || view.doc!==R.doc){page.cleanup();throw abort();}
      view.pdfPage=page;view.viewport=page.getViewport({scale:view.scale});
      return page;
    })().catch(error=>{view.pdfReady=null;throw error;});
    return view.pdfReady;
  }
  function disposeText(view){
    view.textDisposed=true;cancelAnimationFrame(view.textFrame);clearTimeout(view.textTimer);
    view.textTask?.cancel();view.textTask=null;view.textState='cancelled';view.resolveText(false);
    view.text.replaceChildren();
  }
  async function prepareText(view){
    if(view.textState==='ready' || view.textDisposed) return view.textReady;
    if(view.textState==='loading' || view.textState==='queued') return view.textReady;
    view.textState='queued';
    const valid=()=>!view.textDisposed && view.epoch===epoch && view.doc===R.doc && entries.get(view.key)===view;
    try{
      await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
      while(valid() && readerBusy())await new Promise(resolve=>setTimeout(resolve,80));
      if(!valid())return false;
      if(!SLOTS.some(slot=>slot.view===view)){view.textState='pending';return false;}
      view.textState='loading';
      const pdfPage=await ensurePDF(view);
      if(!valid())return false;
      if(readerBusy() || !SLOTS.some(slot=>slot.view===view)){view.textState='pending';return false;}
      const tc=await pdfPage.getTextContent();
      if(!valid()) return false;
      const layer=document.createElement('div');
      layer.className='text-layer';
      layer.style.width=view.canvas.style.width;
      layer.style.height=view.canvas.style.height;
      layer.style.setProperty('--scale-factor',view.viewport.scale);
      view.textTask=pdfjsLib.renderTextLayer({textContentSource:tc,container:layer,viewport:view.viewport,textDivs:[]});
      await view.textTask.promise;
      if(!valid()) return false;
      while(valid() && readerBusy())await new Promise(resolve=>setTimeout(resolve,80));
      if(!valid())return false;
      const fragment=document.createDocumentFragment();
      while(layer.firstChild) fragment.appendChild(layer.firstChild);
      view.text.replaceChildren(fragment);
      view.textTask=null;
      view.textState='ready';
      view.resolveText(true);
      return true;
    }catch(error){
      if(!valid()) return false;
      view.textTask=null;view.textState='error';view.resolveText(false);
      if(!isCancellation(error)) console.warn('Preparazione testo:',error);
      return false;
    }
  }
  function clear(){
    epoch++;for(const job of pending.values()) discard(job);
    for(const v of entries.values()){
      disposeText(v);
      if(!v.canvas.isConnected){v.canvas.width=0;v.canvas.height=0;}
      v.pdfPage?.cleanup();
    }
    entries.clear();protectedKeys.clear();doc=R.doc;
  }
  function sync(){if(doc!==R.doc) clear();}
  function trim(){
    const focus=[...protectedKeys].map(k=>Number(k.split(':')[0]));
    const distance=v=>{
      if(!focus.length)return 0;
      const delta=(v.page-(turnDirection<0?Math.min(...focus):Math.max(...focus)))*turnDirection;
      return delta>=0?delta:Math.abs(delta)<=focus.length?Math.abs(delta)+.5:100+Math.abs(delta);
    };
    // Keep the next pages, rather than evicting them because they were prefetched first.
    const candidates=[...entries].sort((a,b)=>distance(b[1])-distance(a[1]));
    for(const [k,v] of candidates){
      if(entries.size<=(isOfflineBook()?12:MAX_ENTRIES) && pixels()<=(isOfflineBook()?24000000:MAX_PIXELS)) break;
      if(SLOTS.some(slot=>slot.page && slot.view===v) || protectedKeys.has(k)) continue;
      entries.delete(k);disposeText(v);v.canvas.width=0;v.canvas.height=0;stats.evictions++;
      if(![...entries.values()].some(other=>other.page===v.page) && ![...pending.values()].some(job=>job.page===v.page))v.pdfPage?.cleanup();
    }
  }
  function protect(pages,twoUp){
    sync();protectedKeys=new Set(pages.filter(Boolean).map(n=>key(n,twoUp)));
    for(const job of pending.values()){
      if(protectedKeys.has(job.key))job.background=false;
      else if(!job.background || Math.abs(job.page-pages[0])>4)discard(job);
    }
  }
  function stopBackground(){backgroundVersion++;for(const job of pending.values()) if(job.background && (!job.preview || job.task)) discard(job);}
  function isReady(n,twoUp){
    sync();return entries.has(key(n,twoUp));
  }
  async function get(n,twoUp,background=false){
    sync();const k=key(n,twoUp);
    if(entries.has(k)){const view=entries.get(k);entries.delete(k);entries.set(k,view);stats.hits++;return view;}
    if(pending.has(k)){
      const job=pending.get(k);
      if(!background) job.background=false;
      return job.promise;
    }
    const preview=R.doc.getPreview?.(n);
    const job={key:k,page:n,epoch,doc:R.doc,background,preview,cancelled:false,task:null,textTask:null,canvas:null,controller:new AbortController()};
    const check=()=>{
      if(job.cancelled || job.epoch!==epoch || job.doc!==R.doc) throw abort();
    };
    const stageWidth=$('#stage').clientWidth;
    job.promise=(async()=>{
      try{
        await acquire(job);check();
        let page=null,bitmap=null,turnImage=null,closeBitmap=false,isHd=false;
        const offline=isOfflineBook();
        if(offline && preview && job.doc.getHdUrl && 'caches' in window){
          try{
            const hdUrl=job.doc.getHdUrl(n);
            const hdHit=await caches.match(hdUrl);check();
            if(hdHit){
              const blob=await hdHit.blob();check();
              if(typeof createImageBitmap==='function'){
                bitmap=await createImageBitmap(blob);closeBitmap=true;isHd=true;check();
              }else{
                const url=URL.createObjectURL(blob);const img=new Image();img.decoding='async';
                try{img.src=url;await img.decode();check();bitmap=img;isHd=true;}finally{URL.revokeObjectURL(url);}
              }
            }
          }catch(error){check();bitmap=null;isHd=false;}
        }
        if(!bitmap && preview && job.doc.getTurnImage){
          try{turnImage=await job.doc.getTurnImage(n);check();if(turnImage)bitmap=turnImage.image;}
          catch(error){check();}
        }
        if(preview?.url && !bitmap){
          try{
            const response=await fetch(preview.url,{signal:job.controller.signal});
            if(!response.ok)throw new Error('Anteprima non disponibile');
            const blob=await response.blob();check();
            const url=URL.createObjectURL(blob);bitmap=new Image();bitmap.decoding='async';
            try{bitmap.src=url;await bitmap.decode();check();}finally{URL.revokeObjectURL(url);}
          }catch(error){check();bitmap=null;}
        }
        if(!bitmap){page=await job.doc.getPage(n);job.pdfPage=page;check();}
        const base=bitmap?preview:page.getViewport({scale:1});
        const scale=Math.max(.2,((stageWidth-32-(twoUp?18:0))/(twoUp?2:1))/base.width);
        const vp=page?page.getViewport({scale}):{width:base.width*scale,height:base.height*scale,scale};
        const maxDpr=offline?2.0:1.5,maxPx=offline?3500000:2000000;
        const bw=turnImage?.width || bitmap?.width || bitmap?.naturalWidth;
        const density=bitmap?bw/vp.width:Math.min(devicePixelRatio||1,maxDpr,Math.sqrt(maxPx/(vp.width*vp.height)));
        const canvas=document.createElement('canvas');job.canvas=canvas;canvas.className='canvas';
        canvas.width=Math.floor(vp.width*density);canvas.height=Math.floor(vp.height*density);
        canvas.style.width=Math.floor(vp.width)+'px';canvas.style.height=Math.floor(vp.height)+'px';
        check();
        if(bitmap){
          const ctx=canvas.getContext('2d',{alpha:false});
          if(turnImage)ctx.drawImage(bitmap,turnImage.x,turnImage.y,turnImage.width,turnImage.height,0,0,canvas.width,canvas.height);
          else{
            ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
            if(closeBitmap)bitmap.close?.();else bitmap.src='';
          }
          stats.previews++;
        }else{
          stats.renders++;
          job.task=page.render({canvasContext:canvas.getContext('2d'),viewport:vp,transform:[density,0,0,density,0,0]});
          job.task.onContinue=resume=>{try{check();if(job.background && readerBusy())discard(job);else requestAnimationFrame(()=>{try{check();resume();}catch{discard(job);}});}catch{discard(job);}};
          await job.task.promise;check();
          if(offline && job.doc.getHdUrl)OfflineBooks.cacheHdFromPage(R.book.id,job.doc.getHdUrl(n),page);
        }
        const text=document.createElement('div');text.className='text-layer';
        text.style.width=canvas.style.width;text.style.height=canvas.style.height;text.style.setProperty('--scale-factor',scale);
        const view={key:k,page:n,pdfPage:page,canvas,text,density,width:Math.floor(vp.width),height:Math.floor(vp.height),
          doc:job.doc,epoch:job.epoch,viewport:page?vp:null,scale,preview:!!bitmap && !isHd,isHd,textState:'pending',textDisposed:false,textTask:null,textFrame:0,textTimer:0};
        view.textReady=new Promise(resolve=>{view.resolveText=resolve;});
        entries.set(k,view);if(job.background) stats.prefetched++;
        trim();return view;
      }catch(error){
        if(job.canvas && !job.canvas.isConnected){job.canvas.width=0;job.canvas.height=0;}
        throw error;
      }finally{
        release(job);
        if(pending.get(k)===job) pending.delete(k);
        if(!entries.has(k) && ![...entries.values()].some(v=>v.page===n) && ![...pending.values()].some(j=>j.page===n))job.pdfPage?.cleanup();
      }
    })();
    pending.set(k,job);return job.promise;
  }
  function update(view,canvas,density){
    if(!view) return;view.canvas=canvas;view.density=density;trim();
  }
  let lastPrefetchDir = 1;
  async function prefetch(dir = lastPrefetchDir){
    const previews=!!R.doc?.getPreview?.(1);
    if(!R.doc || document.hidden || (!previews && readerBusy())) return;
    lastPrefetchDir = dir;
    R.doc.warmTurnImages?.(R.page,dir);
    const version=renderVersion,background=backgroundVersion;
    const busy=()=>version!==renderVersion || (!previews && (background!==backgroundVersion || readerBusy()));
    const steps = (previews && !R.spread?(isOfflineBook()?[1,-1,2,3,4,-2,5,6]:[1,-1,2,3,4]):[1,-1]).map(n=>n*(dir<0?-1:1));
    const queue=[];
    for(const step of steps){
      let from=R.page;
      for(let i=0;i<Math.abs(step);i++)from=adjacentPage(Math.sign(step),from);
      const pages=computePages(from),twoUp=pages[1]!=null;
      for(const n of pages.filter(Boolean))queue.push({n,twoUp});
    }
    const run=async()=>{
      while(queue.length && !busy()){
        const {n,twoUp}=queue.shift(),k=key(n,twoUp);
        if(entries.has(k)||pending.has(k))continue;
        try{await get(n,twoUp,true);}catch(error){if(!isCancellation(error))console.warn(error);}
      }
    };
    await Promise.all(previews?[run(),run()]:[run()]);
    if(previews && !busy()) await prefetchHighRes(dir, version, background);
  }

  async function prefetchHighRes(dir, version, background){
    if(!R.doc || document.hidden || readerBusy()) return;
    R.doc.warmSection?.(adjacentPage(dir, R.page));
    const steps = (R.spread ? [1, -1] : [1, -1, 2]).map(n => n * (dir < 0 ? -1 : 1));
    for(const step of steps){
      if(version !== renderVersion || background !== backgroundVersion || readerBusy() || document.hidden) return;
      let from = R.page;
      for(let i = 0; i < Math.abs(step); i++) from = adjacentPage(Math.sign(step), from);
      const pages = computePages(from), twoUp = pages[1] != null;
      for(const n of pages.filter(Boolean)){
        if(version !== renderVersion || background !== backgroundVersion || readerBusy() || document.hidden) return;
        const k = key(n, twoUp), view = entries.get(k);
        if(!view || !view.preview || view.upgrading) continue;
        view.upgrading = true;
        try{
          const page = await ensurePDF(view);
          if(version !== renderVersion || background !== backgroundVersion || readerBusy() || !entries.has(k)) return;
          const stageWidth = $('#stage').clientWidth;
          const scale = Math.max(.2, ((stageWidth - 32 - (twoUp ? 18 : 0)) / (twoUp ? 2 : 1)) / page.getViewport({scale:1}).width);
          const vp = page.getViewport({scale});
          const offline = isOfflineBook();
          const density = Math.min(devicePixelRatio || 1, offline ? 2.0 : 1.5, Math.sqrt((offline ? 3500000 : 2000000) / (vp.width * vp.height)));
          const canvas = document.createElement('canvas'); canvas.className = 'canvas';
          canvas.width = Math.floor(vp.width * density); canvas.height = Math.floor(vp.height * density);
          canvas.style.width = Math.floor(vp.width) + 'px'; canvas.style.height = Math.floor(vp.height) + 'px';
          const task = page.render({canvasContext:canvas.getContext('2d',{alpha:false}), viewport:vp, transform:[density,0,0,density,0,0]});
          task.onContinue = resume => {
            if(version !== renderVersion || background !== backgroundVersion || readerBusy() || !entries.has(k)) task.cancel();
            else requestAnimationFrame(() => resume());
          };
          await task.promise;
          if(version !== renderVersion || background !== backgroundVersion || entries.get(k) !== view){
            canvas.width = 0; canvas.height = 0; return;
          }
          const old = view.canvas;
          view.canvas = canvas; view.density = density; view.preview = false; view.isHd = true; view.viewport = vp; view.scale = scale;
          if(offline && R.doc?.getHdUrl) OfflineBooks.cacheHdFromPage(R.book.id, R.doc.getHdUrl(n), page);
          if(!old.isConnected){ old.width = 0; old.height = 0; }
          trim();
        }catch(error){
          if(!isCancellation(error)) console.warn(error);
        }finally{
          view.upgrading = false;
        }
      }
    }
  }

  function getSync(n,twoUp){
    sync();const k=key(n,twoUp);
    if(!entries.has(k)) return null;
    const view=entries.get(k);entries.delete(k);entries.set(k,view);stats.hits++;
    return view;
  }
  return {get,getSync,clear,protect,trim,stopBackground,isReady,prefetch,update,prepareText,ensurePDF,
    usesPage:n=>[...entries.values()].some(v=>v.page===n)||[...pending.values()].some(j=>j.page===n),
    snapshot:()=>({...stats,entries:entries.size,pixels:pixels(),pending:pending.size,running,queued:waiting.length,keys:[...entries.keys()],maxEntries:MAX_ENTRIES,maxPixels:MAX_PIXELS})};
})();

let openingVersion=0,loadingBook=null,openingBook=false,openingId=null;
function releaseBook({ keepVisual = false } = {}){
  openingBook=false;openingId=null;
  clearTimeout(openUiTimer);openUiTimer=0;
  $('#reader')?.classList.remove('is-preloading','is-loading');
  const savePromise = R.book
    ? DB.put('bookMeta',bookMetadata(R.book)).catch(()=>toast('Posizione non salvata'))
    : Promise.resolve();
  openingVersion++;renderVersion++;cancelAnimationFrame(turnFrame);turnFrame=0;clearTimeout(rs);clearTimeout(dbSaveTimer);
  stopMotion();stopSharpen();cancelInk();PageStore.clear();
  stageRevealAnim?.cancel();stageRevealAnim=null;
  const pending=loadingBook;loadingBook=null;
  const doc=R.doc;R.doc=null;
  pending?.destroy().catch(()=>{});doc?.destroy().catch(()=>{});
  closePanel();hidePops();clearNotePages();clearTimeout(searchT);pan=null;pinch=null;swipeAnimation?.cancel();pageTurning=false;
  if (!keepVisual || prefersReducedMotion()) clearSlotsVisual();
  else slotCleanupTimer = setTimeout(clearSlotsVisual, 320);
  R.book=null;R.marks=[];R.ink=[];R.undo=[];sheetBook=null;navigationVersion++;navigation={labels:null,chapters:[],candidates:[],status:''};
  return savePromise;
}
function prepareReaderStatus(book, coverSrc){
  $('#r-title').textContent = book.title;
  $('#btn-spread').classList.remove('is-on');
  setTool('testo'); $('#ink-bar').classList.remove('is-on'); $('#btn-ink').classList.remove('is-on');
  const rs = $('#reader-status');
  rs.replaceChildren();
  const src = coverSrc || book.coverUrl || '';
  if (src) {
    const wrap = document.createElement('div'); wrap.className = 'rs-cover-wrap';
    const preview = new Image(); preview.className = 'rs-cover'; preview.alt = ''; preview.src = src;
    wrap.appendChild(preview); rs.appendChild(wrap);
  }
  const label = document.createElement('div');
  label.className = 'rs-label';
  label.textContent = book.storage==='legacy'?'Ottimizzo il libro per le prossime letture…':'Apro il libro…';
  rs.appendChild(label);
}
async function openBook(id, sourceCard = null){
  dismissSplash();
  if (openingBook && openingId === id) return;
  clearTimeout(flipBackTimer);flipBackTimer=0;
  releaseBook();const version=openingVersion;openingBook=true;openingId=id;
  let task, shown = false, loadingShownAt = 0;
  const revealReader = loading => {
    clearTimeout(openUiTimer); openUiTimer = 0;
    const reader = $('#reader');
    reader.classList.remove('is-preloading');
    reader.classList.toggle('is-loading', loading);
    if (loading && !loadingShownAt) loadingShownAt = performance.now();
    if (!shown) { shown = true; show('reader'); }
  };
  try{
    const previewBook = sourceCard?._bookRef || includedBooks.find(b=>b.id===id) || books.find(b=>b.id===id);
    const cardSrc = sourceCard?.querySelector('.cover img')?.currentSrc || '';
    if (previewBook) prepareReaderStatus(previewBook, cardSrc);
    $('#reader').classList.add('is-preloading');
    openUiTimer = setTimeout(() => {
      if (version === openingVersion) revealReader(true);
    }, 360);

    const marksInkPromise = Promise.all([DB.byBook(id), DB.byBook(id, 'ink')]);
    const included=includedBooks.find(b=>b.id===id),saved=await DB.get('bookMeta',id);
    let b=included?{...included,page:saved?.page||1,pageOffset:saved?.pageOffset,chapters:saved?.chapters,indexReviewed:saved?.indexReviewed,notePages:saved?.notePages,showNotePages:saved?.showNotePages}:saved;
    if(!b || version!==openingVersion){if(version===openingVersion){openingBook=false;openingId=null;}return;}
    if (!previewBook) prepareReaderStatus(b, cardSrc);
    if(!b.included)b=await DB.prepareLocal(b);
    if(version!==openingVersion)return;
    R.book=bookMetadata(b);R.page=b.page||1;targetPage=R.page;R.zoom=1;R.spread=false;
    let rejectSource;
    const sourceFailure=new Promise((_,reject)=>{rejectSource=reject;});
    task=b.prepared?preparedBookTask(b.prepared):pdfjsLib.getDocument(bookSource(b,error=>{
      rejectSource(error);
      if(version===openingVersion){
        if(R.doc){releaseBook();show('library');toast('Impossibile caricare il PDF. Riprova.');}
        else task?.destroy().catch(()=>{});
      }
    }));
    loadingBook=task;
    const doc=await Promise.race([task.promise,sourceFailure]);
    if(version!==openingVersion){await doc.destroy();return;}
    R.doc=doc;loadingBook=null;R.book.pages=doc.numPages;R.book.opened=Date.now();
    const [marks,ink]=await marksInkPromise;
    if(version!==openingVersion)return;
    R.marks=marks;R.ink=ink;
    await renderSpread(R.page);
    if(loadingShownAt && !prefersReducedMotion()){
      const minDwell = 240 - (performance.now() - loadingShownAt);
      if(minDwell > 0) await new Promise(r => setTimeout(r, minDwell));
    }
    if(version===openingVersion){
      openingBook=false;openingId=null;
      const wasSlow = shown;
      revealReader(false);
      if(wasSlow && !prefersReducedMotion() && typeof Element.prototype.animate==='function'){
        stageRevealAnim=$('#stage').animate(
          [{opacity:0},{opacity:1}],
          {duration:220,easing:'ease-out'}
        );
        stageRevealAnim.onfinish=()=>{stageRevealAnim=null;};
      }
      loadNavigation(doc,version);
    }
  }catch(error){
    if(version!==openingVersion)return;
    openingBook=false;openingId=null;
    releaseBook();show('library');toast('Impossibile aprire il PDF. Controlla la connessione o lo spazio disponibile.');
  }
}

function computePages(n){
  const total = R.doc.numPages;
  if (!R.spread || n === 1) return [n, null];
  const left = n % 2 === 0 ? n : n - 1;
  const right = left + 1 <= total ? left + 1 : null;
  return [left, right];
}

function updatePageUI(n){
  if(!R.doc) return;
  const total = R.doc.numPages;
  const pages = computePages(n);
  const label = pages[1] ? `${printedPage(pages[0])}–${printedPage(pages[1])}` : printedPage(pages[0]);
  const mapped=!!navigation.labels || Number.isInteger(R.book?.pageOffset);
  $('#page-badge').textContent = mapped?`Pagina ${label}`:`${label} di ${total}`;
  $('#pp-number').value = printedPage(pages[0]);
  $('#pp-total').textContent = `PDF ${pages[0]} di ${total}`;
  $('#pp-slider').max = total;
  $('#pp-slider').value = pages[0];
  $('#pp-prev').disabled = pages[0] === 1;
  $('#pp-next').disabled = (pages[1] || pages[0]) === total;
  $('#nav-prev').disabled = pages[0] === 1;
  $('#nav-next').disabled = (pages[1] || pages[0]) === total;
}

let renderVersion = 0, dbSaveTimer = null, readingIdleUntil = 0, turnDirection = 1;
function debouncedSave(){
  clearTimeout(dbSaveTimer);
  dbSaveTimer = setTimeout(()=>{
    if(R.book) DB.put('bookMeta', bookMetadata(R.book)).catch(()=>toast('Posizione non salvata: controlla lo spazio disponibile'));
  }, 800);
}
async function renderSpread(n, preserve = false, turn = 0){
  if (document.activeElement?.classList?.contains('note-page-editor')) document.activeElement.blur();
  const prevPage = R.page;
  cancelAnimationFrame(turnFrame);turnFrame=0;
  stopMotion();
  const oldWidth = $('#spread').offsetWidth;
  const oldHeight = $('#spread').offsetHeight;
  const center = {x:($('#stage').clientWidth/2-camera.x)/R.zoom, y:($('#stage').clientHeight/2-camera.y)/R.zoom};
  cancelAnimationFrame(zoomFrame); zoomFrame=0;
  stopSharpen();
  const version = ++renderVersion;
  readingIdleUntil=performance.now()+180;pageTurning=true;
  $('#stage').setAttribute('aria-busy','true');
  cancelInk();
  pinch = null;
  const total = R.doc.numPages;
  n = clamp(n, 1, total);
  targetPage = n;
  const pages = computePages(n);
  R.page = pages[0];
  if (R.tool === 'type' && R.page !== prevPage){
    setTool('testo');
    $('#ink-bar')?.classList.remove('is-on');
    $('#btn-ink')?.classList.remove('is-on');
  }
  const twoUp = pages[1] != null;
  PageStore.protect(pages,twoUp);
  updatePageUI(n);

  try{
    const commits=await Promise.all(SLOTS.map((slot,i)=>renderSlot(slot,pages[i]??null,twoUp,version)));
    // A late download must not reset the next gesture while the finger is down.
    while(version===renderVersion && (pan || pinch || live))await new Promise(requestAnimationFrame);
    if(version!==renderVersion)return;
    commits.forEach(commit=>commit?.());
    renderNotePages(pages);
    readingIdleUntil=performance.now()+(isOfflineBook()?110:180);
    PageStore.trim();
    if(preserve && oldWidth && oldHeight){
      camera.x=$('#stage').clientWidth/2-center.x*($('#spread').offsetWidth/oldWidth)*R.zoom;
      camera.y=$('#stage').clientHeight/2-center.y*($('#spread').offsetHeight/oldHeight)*R.zoom;
      layoutZoom();
    }else resetView(false);
    updatePageUI(n);R.book.page=n;debouncedSave();
    if(turn)animateTurn(turn);
    if(R.doc.getPreview?.(1))PageStore.prefetch(turnDirection);
  }catch(error){if(version===renderVersion && !isCancellation(error))throw error;}
  finally{
    if(version===renderVersion){
      pageTurning=false;$('#stage').setAttribute('aria-busy','false');scheduleSharpen();
    }
  }
}

async function renderSlot(slot,pageNum,twoUp,version){
  if(!pageNum) return ()=>{clearDetail(slot);slot.wrap.style.display='none';slot.page=0;slot.view=null;};
  const view=await PageStore.get(pageNum,twoUp);
  if(version!==renderVersion) return;
  return ()=>{
    clearDetail(slot);
    const {canvas,text,width,height}=view;
    slot.wrap.style.display='';slot.wrap.style.width=canvas.style.width;slot.wrap.style.height=canvas.style.height;
    if(slot.canvas!==canvas) slot.canvas.replaceWith(canvas);
    if(slot.text!==text) slot.text.replaceWith(text);
    slot.canvas=canvas;slot.text=text;slot.density=view.density;slot.view=view;
    slot.ink.setAttribute('width',width);slot.ink.setAttribute('height',height);
    slot.ink.setAttribute('viewBox',`0 0 ${width} ${height}`);
    slot.page=pageNum;drawMarksFor(slot);drawInkFor(slot);
    PageStore.prepareText(view);
  };
}

let targetPage = 1, pageTurning = false, turnFrame = 0, lastTurnAt = 0;
function adjacentPage(dir, fromPage = targetPage){
  const [left,right]=computePages(fromPage);
  return clamp(!R.spread ? fromPage+dir : dir>0 ? (right||left)+1 : left>2 ? left-2 : 1,1,R.doc.numPages);
}
function stepPage(dir){
  if(!R.doc) return;
  const next = adjacentPage(dir, targetPage);
  if(computePages(next)[0] === computePages(targetPage)[0]){
    settleSwipe();
    return;
  }
  ++renderVersion;
  targetPage = next;
  updatePageUI(targetPage);
  turnDirection=dir;pageTurning=true;
  if(!turnFrame){
    const commit=()=>{
      turnFrame=0;if(!R.doc)return;
      if(pan || pinch){turnFrame=requestAnimationFrame(commit);return;}
      triggerPageTurn(turnDirection);
    };
    turnFrame=requestAnimationFrame(commit);
  }
}

/* Attempt a fully synchronous page swap when cached. Returns true if successful. */
function trySyncSwap(pages, twoUp, dir = 1){
  if(!pages.filter(Boolean).every(p => PageStore.isReady(p, twoUp))) return false;
  ++renderVersion;
  readingIdleUntil=performance.now()+(isOfflineBook()?110:180);pageTurning=false;
  $('#stage').setAttribute('aria-busy','false');
  PageStore.protect(pages, twoUp);
  for(let i=0;i<SLOTS.length;i++){
    const slot=SLOTS[i], pageNum=pages[i]??null;
    if(!pageNum){clearDetail(slot);slot.wrap.style.display='none';slot.page=0;slot.view=null;continue;}
    const view=PageStore.getSync(pageNum,twoUp);
    if(!view) return false;
    clearDetail(slot);
    const {canvas,text,width,height}=view;
    slot.wrap.style.display='';slot.wrap.style.width=canvas.style.width;slot.wrap.style.height=canvas.style.height;
    if(slot.canvas!==canvas) slot.canvas.replaceWith(canvas);
    if(slot.text!==text) slot.text.replaceWith(text);
    slot.canvas=canvas;slot.text=text;slot.density=view.density;slot.view=view;
    slot.ink.setAttribute('width',width);slot.ink.setAttribute('height',height);
    slot.ink.setAttribute('viewBox',`0 0 ${width} ${height}`);
    slot.page=pageNum;drawMarksFor(slot);drawInkFor(slot);
    PageStore.prepareText(view);
  }
  R.page = pages[0];
  renderNotePages(pages);
  resetView(false);
  updatePageUI(R.page);
  R.book.page = R.page;
  debouncedSave();
  PageStore.trim();
  return true;
}

function animateTurn(dir){
  const now=performance.now(),rapid=now-lastTurnAt<160;lastTurnAt=now;
  swipeAnimation?.cancel();
  if(prefersReducedMotion())return;
  swipeAnimation=$('#zoom-frame').animate([
    {opacity:rapid?1:.78,transform:`translate3d(${dir*(rapid?10:42)}px,0,0) scale(${rapid?1:.988})`},
    {opacity:1,transform:'translate3d(0,0,0) scale(1)'}
  ],{duration:rapid?65:165,easing:'cubic-bezier(.22,1,.36,1)'});
}
function triggerPageTurn(dir){
  hidePops();stopMotion();stopSharpen();cancelInk();
  turnDirection=dir || turnDirection;
  swipeAnimation?.cancel();swipeOffset=0;
  $('#zoom-frame').style.transform='';
  const pages=computePages(targetPage),twoUp=pages[1]!=null;
  if(trySyncSwap(pages,twoUp,dir)){
    animateTurn(dir);
    if(R.doc.getPreview?.(1))PageStore.prefetch(turnDirection);
    scheduleSharpen();return;
  }
  // New requests supersede old work; never queue a page-turn animation.
  renderSpread(targetPage,false,dir).catch(error=>{
    if(!isCancellation(error)){console.error(error);toast('Impossibile aprire la pagina');}
  });
}

/* --------- fogli appunti affiancati (solo libri scaricati/locali) --------- */
let NOTE_SLOTS = [];
const NOTE_LABELS = { lined: 'Righe', grid: 'Quadretti', blank: 'Bianca' };

function clearNotePages(){
  for (const ns of NOTE_SLOTS) ns.wrap.remove();
  NOTE_SLOTS = [];
}

function updateNotePagesUI(){
  const btn = $('#btn-note-pages');
  if (!btn) return;
  const local = isLocalBook();
  btn.classList.toggle('is-locked', !local);
  const currentPages = R.doc ? computePages(R.page).filter(Boolean) : [];
  const hasNotesHere = currentPages.some(p => (R.book?.notePages?.[String(p)]?.length || 0) > 0);
  btn.classList.toggle('has-badge', local && hasNotesHere && !R.book?.showNotePages);
  btn.classList.toggle('is-on', local && !!R.book?.showNotePages && hasNotesHere);

  const show = !!R.book?.showNotePages;
  $('#np-show-no').classList.toggle('is-on', !show);
  $('#np-show-yes').classList.toggle('is-on', show);

  const list = $('#np-list');
  if (!list) return;
  list.innerHTML = '';
  const activePage = R.page || 1;
  const sheets = R.book?.notePages?.[String(activePage)] || [];
  sheets.forEach((sheet, idx) => {
    const row = document.createElement('div');
    row.className = 'np-item';
    const label = document.createElement('span');
    label.textContent = `Foglio ${idx + 1} (${NOTE_LABELS[sheet.type] || 'Bianca'})`;
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'np-del';
    del.textContent = '×';
    del.setAttribute('aria-label', `Elimina foglio ${idx + 1}`);
    del.onclick = () => deleteNotePage(activePage, sheet.id);
    row.append(label, del);
    list.appendChild(row);
  });
}

function renderNotePages(pages = computePages(R.page)){
  clearNotePages();
  updateNotePagesUI();
  if (!R.book || !isLocalBook() || !R.book.showNotePages) return;
  for (let i = 0; i < SLOTS.length; i++){
    const bookSlot = SLOTS[i], bookPage = pages[i];
    if (!bookPage || bookSlot.wrap.style.display === 'none') continue;
    const sheets = R.book.notePages?.[String(bookPage)] || [];
    let anchor = bookSlot.wrap;
    for (let j = 0; j < sheets.length; j++){
      const sheet = sheets[j];
      const w = parseFloat(bookSlot.wrap.style.width) || 600;
      const h = parseFloat(bookSlot.wrap.style.height) || 850;
      const wrap = document.createElement('div');
      wrap.className = `page-wrap note-page-wrap note-type-${sheet.type || 'blank'}`;
      wrap.style.width = `${w}px`;
      wrap.style.height = `${h}px`;
      const tag = document.createElement('div');
      tag.className = 'note-page-tag';
      tag.textContent = `Appunti · pag. ${printedPage(bookPage)}${sheets.length > 1 ? ` (${j + 1})` : ''}`;
      const editor = document.createElement('textarea');
      editor.className = 'note-page-editor';
      editor.value = sheet.text || '';
      editor.placeholder = 'Scrivi qui con la tastiera…';
      editor.spellcheck = true;
      editor.setAttribute('aria-label', `Testo appunti pagina ${printedPage(bookPage)}`);
      let saveT = 0;
      const persistNoteText = () => {
        clearTimeout(saveT);
        sheet.text = editor.value;
        if (R.book && isLocalBook()) DB.put('bookMeta', bookMetadata(R.book)).catch(() => {});
      };
      editor.addEventListener('input', () => {
        sheet.text = editor.value;
        clearTimeout(saveT);
        saveT = setTimeout(persistNoteText, 300);
      });
      editor.addEventListener('blur', persistNoteText);
      editor.addEventListener('keydown', e => {
        if (e.key === 'Escape') editor.blur();
      });
      const ink = document.createElementNS(SVGNS, 'svg');
      ink.setAttribute('class', 'ink-layer');
      ink.setAttribute('xmlns', SVGNS);
      ink.setAttribute('width', w);
      ink.setAttribute('height', h);
      ink.setAttribute('viewBox', `0 0 ${w} ${h}`);
      wrap.append(tag, editor, ink);

      const noteSlot = { wrap, ink, editor, sheet, page: `note:${sheet.id}`, isNote: true, text: null, view: null };
      wrap.addEventListener('pointerdown', e => inkDown(e, noteSlot));
      wrap.addEventListener('pointermove', e => inkMove(e, noteSlot));
      wrap.addEventListener('pointerup', inkUp);
      wrap.addEventListener('pointercancel', inkUp);
      anchor.insertAdjacentElement('afterend', wrap);
      anchor = wrap;
      NOTE_SLOTS.push(noteSlot);
      drawInkFor(noteSlot);
    }
  }
  if (R.tool === 'type' && !NOTE_SLOTS.length){
    setTool($('#ink-bar')?.classList.contains('is-on') ? 'hl' : 'testo');
  }
}

async function addNotePage(type){
  if (!R.book || !isLocalBook()) {
    toast('Scarica il libro offline dallo Scaffale per aggiungere fogli appunti');
    return;
  }
  const key = String(R.page);
  R.book.notePages ||= {};
  R.book.notePages[key] ||= [];
  R.book.notePages[key].push({ id: `np_${uid()}`, type });
  R.book.showNotePages = true;
  renderNotePages();
  resetView(true);
  updateNotePagesUI();
  toast(`Foglio (${NOTE_LABELS[type] || 'Bianca'}) aggiunto`);
  await DB.put('bookMeta', bookMetadata(R.book));
}

async function deleteNotePage(bookPage, sheetId){
  if (!R.book?.notePages?.[String(bookPage)]) return;
  const list = R.book.notePages[String(bookPage)].filter(s => s.id !== sheetId);
  if (list.length) R.book.notePages[String(bookPage)] = list;
  else delete R.book.notePages[String(bookPage)];
  const pageKey = `note:${sheetId}`;
  const toDelete = R.ink.filter(s => s.page === pageKey);
  R.ink = R.ink.filter(s => s.page !== pageKey);
  for (const s of toDelete) await DB.del('ink', s.id);
  await DB.put('bookMeta', bookMetadata(R.book));
  renderNotePages();
  resetView(false);
  updateNotePagesUI();
}

async function toggleShowNotePages(show){
  if (!R.book || !isLocalBook()) return;
  R.book.showNotePages = !!show;
  renderNotePages();
  resetView(false);
  updateNotePagesUI();
  await DB.put('bookMeta', bookMetadata(R.book));
}

$('#btn-note-pages').onclick = e => {
  e.stopPropagation();
  if (!isLocalBook()) {
    toast('Scarica il libro offline dallo Scaffale per sbloccare i fogli appunti');
    return;
  }
  const pop = $('#note-pages-pop');
  const open = !pop.classList.contains('is-on');
  hidePops();
  if (open) {
    updateNotePagesUI();
    pop.classList.add('is-on');
    $('#btn-note-pages').setAttribute('aria-expanded', 'true');
  }
};
$('#np-show-no').onclick = () => toggleShowNotePages(false);
$('#np-show-yes').onclick = () => toggleShowNotePages(true);
document.querySelectorAll('.np-add-btn').forEach(btn => {
  btn.onclick = () => { addNotePage(btn.dataset.npType); hidePops(); };
});

function findSlot(page){ return SLOTS.find(s => s.page === page) || NOTE_SLOTS.find(s => s.page === page); }
function findSlotFromNode(node){ return SLOTS.find(s => s.wrap.contains(node)) || NOTE_SLOTS.find(s => s.wrap.contains(node)); }

/* --------- evidenziazioni --------- */
// Consolidate old per-character annotations too, without changing saved data.
function mergeHighlightRects(rects){
  const lines=[];
  for(const rect of [...rects].sort((a,b)=>a[1]-b[1] || a[0]-b[0])){
    const [x,y,w,h]=rect;
    if(w<=0 || h<=0) continue;
    let line=lines.find(l=>Math.abs(l.y-y)<Math.min(l.h,h)*.35);
    if(!line){line={y,h,rects:[]};lines.push(line);}
    line.rects.push([x,y,w,h]);
  }
  return lines.flatMap(line=>{
    const out=[];
    for(const r of line.rects.sort((a,b)=>a[0]-b[0])){
      const last=out[out.length-1];
      if(last && r[0]<=last[0]+last[2]+.003){
        last[2]=Math.max(last[0]+last[2],r[0]+r[2])-last[0];
        const bottom=Math.max(last[1]+last[3],r[1]+r[3]);
        last[1]=Math.min(last[1],r[1]);last[3]=bottom-last[1];
      }else out.push([...r]);
    }
    return out;
  });
}
function drawMarksFor(slot){
  slot.mark.innerHTML = '';
  for (const m of R.marks.filter(x => x.page === slot.page)){
    for (const [x, y, w, h] of mergeHighlightRects(m.rects)){
      const el = document.createElement('div');
      el.className = 'mark' + (m.note ? ' has-note' : '');
      el.style.cssText =
        `left:${x*100}%;top:${(y+h*.12)*100}%;width:${w*100}%;height:${h*.76*100}%;background:${colorValue(m.color)}`;
      el.onclick = e => { e.stopPropagation(); openMarkPop(m, el); };
      slot.mark.appendChild(el);
    }
  }
}

function selectionRects(){
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
  const slot = findSlotFromNode(sel.anchorNode);
  if (!slot) return null;
  const box = slot.wrap.getBoundingClientRect();
  const rects = [...sel.getRangeAt(0).getClientRects()]
    .filter(r => r.width > 1 && r.height > 1)
    .map(r => [(r.left-box.left)/box.width, (r.top-box.top)/box.height, r.width/box.width, r.height/box.height]);
  if (!rects.length) return null;
  return { rects, text: sel.toString().trim(), first: sel.getRangeAt(0).getClientRects()[0], page: slot.page };
}

function placePop(pop, rect){
  pop.classList.add('is-on');
  const st = $('#reader').getBoundingClientRect();
  const w = pop.offsetWidth, h = pop.offsetHeight;
  let left = rect.left - st.left + rect.width/2 - w/2;
  let top = rect.top - st.top - h - 10;
  if (top < 8) top = rect.bottom - st.top + 10;
  pop.style.left = Math.max(8, Math.min(left, st.width - w - 8)) + 'px';
  pop.style.top = top + 'px';
}
const hidePops = () => { $('#page-badge').setAttribute('aria-expanded', 'false'); $('#btn-note-pages').setAttribute('aria-expanded', 'false'); $('#ink-color-custom')?.setAttribute('aria-expanded', 'false'); $('#sel-pop').classList.remove('is-on'); $('#mark-pop').classList.remove('is-on'); $('#page-pop').classList.remove('is-on'); $('#note-pages-pop').classList.remove('is-on'); $('#color-pop')?.classList.remove('is-on'); };

function onSelectionEnd(){
  const s = selectionRects();
  if (!s){ $('#sel-pop').classList.remove('is-on'); return; }
  R.pending = s;
  placePop($('#sel-pop'), s.first);
}

async function saveMark(color, note = ''){
  const s = R.pending; if (!s) return;
  const m = { id: uid(), book: R.book.id, page: s.page, color, rects: s.rects, text: s.text, note, created: Date.now() };
  R.marks.push(m);
  await DB.put('marks', m);
  window.getSelection().removeAllRanges();
  hidePops();
  const slot = findSlot(s.page); if (slot) drawMarksFor(slot);
  return m;
}

let activeMark = null;
function openMarkPop(m, el){
  activeMark = m;
  placePop($('#mark-pop'), el.getBoundingClientRect());
}

/* --------- inchiostro: Apple Pencil --------- */
const SVGNS = 'http://www.w3.org/2000/svg';
const W_HL  = [0.012, 0.020, 0.030];
const W_PEN = [0.0022, 0.0038, 0.0062];

function smoothPath(p){
  if (p.length < 2) return '';
  if (p.length === 2) return `M${p[0][0]} ${p[0][1]}L${p[1][0]} ${p[1][1]}`;
  let d = `M${p[0][0]} ${p[0][1]}`;
  for (let i = 1; i < p.length - 1; i++){
    const mx = (p[i][0] + p[i+1][0]) / 2, my = (p[i][1] + p[i+1][1]) / 2;
    d += `Q${p[i][0]} ${p[i][1]} ${mx} ${my}`;
  }
  const l = p[p.length-1];
  return d + `L${l[0]} ${l[1]}`;
}

function smoothPoints(pts, passes = 2){
  if (pts.length < 3) return pts;
  let cur = pts;
  for (let p = 0; p < passes; p++){
    const next = [cur[0]];
    for (let i = 1; i < cur.length - 1; i++){
      next.push([
        0.25 * cur[i - 1][0] + 0.5 * cur[i][0] + 0.25 * cur[i + 1][0],
        0.25 * cur[i - 1][1] + 0.5 * cur[i][1] + 0.25 * cur[i + 1][1]
      ]);
    }
    next.push(cur[cur.length - 1]);
    cur = next;
  }
  return cur;
}

function strokeEls(s, box){
  const rawPx = s.pts.map(([x,y]) => [x*box.width, y*box.height]);
  const px = s.tool === 'hl' ? rawPx : smoothPoints(rawPx, 2);
  const base = s.w * box.width;
  const out = [];
  if (s.tool === 'hl'){
    const el = document.createElementNS(SVGNS,'path');
    el.setAttribute('d', smoothPath(px));
    el.setAttribute('stroke', colorValue(s.color));
    el.setAttribute('stroke-width', base);
    el.setAttribute('class','hl');
    out.push(el);
  } else {
    const prs = s.pts.map(p => p[2] ?? .5);
    const minP = Math.min(...prs), maxP = Math.max(...prs);
    if (maxP - minP < 0.08 || px.length < 6){
      const avgP = prs.reduce((a,b) => a + b, 0) / (prs.length || 1);
      const el = document.createElementNS(SVGNS,'path');
      el.setAttribute('d', smoothPath(px));
      el.setAttribute('stroke', colorValue(s.color));
      el.setAttribute('stroke-width', (base * (0.55 + 0.9 * avgP)).toFixed(2));
      out.push(el);
    } else {
      for (let i = 0; i < px.length - 1; i += 4){
        const seg = px.slice(i, Math.min(i + 6, px.length));
        if (seg.length < 2) break;
        const pr = prs.slice(i, Math.min(i + 6, prs.length)).reduce((a,b) => a + b, 0) / seg.length;
        const el = document.createElementNS(SVGNS,'path');
        el.setAttribute('d', smoothPath(seg));
        el.setAttribute('stroke', colorValue(s.color));
        el.setAttribute('stroke-width', (base * (0.5 + 1.0 * pr)).toFixed(2));
        out.push(el);
      }
    }
  }
  return out;
}

function drawInkFor(slot){
  slot.ink.innerHTML = '';
  const box = { width: parseFloat(slot.ink.getAttribute('width')) || 1, height: parseFloat(slot.ink.getAttribute('height')) || 1 };
  for (const s of R.ink.filter(x => x.page === slot.page))
    for (const el of strokeEls(s, box)) slot.ink.appendChild(el);
}

function straighten(pts){
  if (pts.length < 4) return pts;
  const [x0,y0] = pts[0], [x1,y1] = pts[pts.length-1];
  const dx = x1-x0, dy = y1-y0, len = Math.hypot(dx,dy);
  if (len < 0.06) return pts;
  let max = 0;
  for (const [x,y] of pts) max = Math.max(max, Math.abs(dy*x - dx*y + x1*y0 - y1*x0) / len);
  return max < 0.008 ? [[x0,y0,pts[0][2]], [x1,y1,pts[pts.length-1][2]]] : pts;
}

let live = null, liveSlot = null, erasing = false, lastPencilHint = 0;
const isDrawTool = () => R.tool === 'hl' || R.tool === 'pen';

function inkDown(e, slot){
  if (pageTurning || live || erasing || pinch || !slot.page) return;
  stopMotion();stopSharpen();
  if (R.tool === 'type') return;
  if (R.tool === 'testo'){
    if (e.pointerType !== 'pen') return;
    setTool(slot.isNote ? 'pen' : 'hl');
    $('#ink-bar').classList.add('is-on');
    $('#btn-ink').classList.add('is-on');
  }
  if (e.target?.closest?.('.note-page-editor') && e.pointerType !== 'pen' && !isDrawTool() && R.tool !== 'erase') return;
  if (R.pencilOnly && e.pointerType !== 'pen' && e.pointerType !== 'mouse'){
    if ((isDrawTool() || R.tool === 'erase') && (!lastPencilHint || performance.now() - lastPencilHint > 4000)){
      lastPencilHint = performance.now();
      toast('Modalità solo Apple Pencil · tocca l’icona matita a destra per disegnare col dito');
    }
    return;
  }
  if (document.activeElement?.classList?.contains('note-page-editor')) document.activeElement.blur();
  if(R.tool==='hl' && !slot.isNote && slot.view?.textState!=='ready'){
    e.preventDefault();toast(slot.view?.textState==='error'?'Testo non disponibile in questa pagina':'Il testo si sta preparando, riprova tra un istante');return;
  }
  if (R.tool === 'erase'){ erasing = e.pointerId; slot.wrap.setPointerCapture?.(e.pointerId); e.preventDefault(); eraseAt(e, slot); return; }
  e.preventDefault();
  hidePops();
  const box = slot.wrap.getBoundingClientRect();
  const el = document.createElementNS(SVGNS,'path');
  el.setAttribute('stroke', colorValue(R.color));
  el.setAttribute('stroke-width', (R.tool==='hl' ? W_HL : W_PEN)[R.size] * box.width / R.zoom);
  if (R.tool === 'hl') el.setAttribute('class','hl');
  slot.ink.appendChild(el);
  const preview=document.createElementNS(SVGNS,'g');
  preview.setAttribute('fill',colorValue(R.color));preview.setAttribute('opacity','.32');preview.setAttribute('stroke','none');
  slot.ink.appendChild(preview);
  live = { el, preview, box, frame:0, px:[], pts:[], pointerId:e.pointerId, pointerType:e.pointerType, tool:R.tool, color:R.color, size:R.size, hits:new Set() };
  liveSlot = slot;
  inkMove(e, slot);
  slot.wrap.setPointerCapture?.(e.pointerId);
}

function collectTextHits(slot){
  const points=live.px.slice(-2);
  if (!points.length) return;
  const a=points[0], b=points[points.length-1];
  const steps=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/4));
  if (!live.spans) live.spans=[...slot.text.querySelectorAll('span')].map((span,index)=>({span,index,r:span.getBoundingClientRect()}));
  const left=live.box.left+Math.min(a[0],b[0]), right=live.box.left+Math.max(a[0],b[0]);
  const top=live.box.top+Math.min(a[1],b[1])-3, bottom=live.box.top+Math.max(a[1],b[1])+3;
  for(const entry of live.spans){
    const r=entry.r;
    if(r.right<left || r.left>right || r.bottom<top || r.top>bottom) continue;
    if(!entry.chars){
      entry.chars=[];const node=entry.span.firstChild;
      if(!node || node.nodeType!==Node.TEXT_NODE) continue;
      for(let i=0;i<node.length;i++){
        const range=document.createRange();range.setStart(node,i);range.setEnd(node,i+1);
        entry.chars.push({r:range.getBoundingClientRect(),text:node.data[i],order:entry.index+i/(node.length+1)});
      }
    }
    for(const hit of entry.chars){
      const r=hit.r;
      for(let i=0;i<=steps;i++){
        const x=live.box.left+a[0]+(b[0]-a[0])*i/steps,y=live.box.top+a[1]+(b[1]-a[1])*i/steps;
        if(x>=r.left && x<=r.right && y>=r.top-3 && y<=r.bottom+3){live.hits.add(hit);break;}
      }
    }
  }
}

function inkMove(e, slot){
  if (R.tool === 'erase'){ if (erasing === e.pointerId){ e.preventDefault(); eraseAt(e, slot); } return; }
  if (!live || e.pointerId !== live.pointerId || slot !== liveSlot) return;
  e.preventDefault();
  const samples = e.getCoalescedEvents?.();
  const evts = samples?.length ? samples : [e];
  for (const ev of evts){
    const x = ev.clientX - live.box.left, y = ev.clientY - live.box.top;
    const last = live.px[live.px.length-1];
    if (last && Math.hypot(x-last[0], y-last[1]) < 0.35) continue;
    live.px.push([x,y]);
    live.pts.push([clamp(x/live.box.width,0,1),clamp(y/live.box.height,0,1),ev.pressure || .5]);
    if(live.tool==='hl' && !slot.isNote) collectTextHits(slot);
  }
  if(!live.frame) live.frame=requestAnimationFrame(paintInk);
}

function hitRects(stroke){
  const box=stroke.box;
  return mergeHighlightRects([...stroke.hits].map(({r})=>[(r.left-box.left)/box.width,(r.top-box.top)/box.height,r.width/box.width,r.height/box.height]));
}
function paintInk(){
  if(!live) return;live.frame=0;
  if(live.tool==='hl' && live.hits.size){
    live.el.style.display='none';
    const fragment=document.createDocumentFragment();
    for(const [x,y,w,h] of hitRects(live)){
      const r=document.createElementNS(SVGNS,'rect');
      r.setAttribute('x',x*live.box.width/R.zoom);r.setAttribute('y',(y+h*.12)*live.box.height/R.zoom);
      r.setAttribute('width',w*live.box.width/R.zoom);r.setAttribute('height',h*.76*live.box.height/R.zoom);
      fragment.appendChild(r);
    }
    live.preview.replaceChildren(fragment);
  }else if(live.tool==='pen'){
    const svgPts=smoothPoints(live.px.map(([x,y])=>[x/R.zoom,y/R.zoom]),1);
    live.el.setAttribute('d',smoothPath(svgPts));
  }else live.el.setAttribute('d',smoothPath(live.px.map(([x,y])=>[x/R.zoom,y/R.zoom])));
}
function cancelInk(){
  if(live){cancelAnimationFrame(live.frame);live.el.remove();live.preview.remove();} live=null; liveSlot=null; erasing=false;
}
async function inkUp(e){
  if (erasing === e?.pointerId){erasing=false;scheduleSharpen();}
  if (live && e && e.pointerId !== live.pointerId) return;
  if (!live) return;
  if(e) inkMove(e,liveSlot);
  cancelAnimationFrame(live.frame);
  const rects=hitRects(live);
  const { el, preview, pts, tool, color, size, hits } = live, slot = liveSlot; live = null; liveSlot = null;
  preview.remove();scheduleSharpen();
  if (tool === 'hl' && hits.size){
    const spans=[...hits].sort((a,b)=>a.order-b.order);
    const m={id:uid(),book:R.book.id,page:slot.page,color,note:'',created:Date.now(),
      text:spans.map(hit=>hit.text).join(''),
      rects};
    el.remove(); R.marks.push(m); R.undo.push({act:'mark',s:m}); drawMarksFor(slot); await DB.put('marks',m); return;
  }
  if (pts.length < 2){ el.remove(); return; }
  const s = {
    id: uid(), book: R.book.id, page: slot.page, tool, color,
    w: (tool==='hl' ? W_HL : W_PEN)[size],
    pts: tool === 'hl' ? straighten(pts) : pts,
    created: Date.now()
  };
  R.ink.push(s); R.undo.push({ act:'add', s });
  await DB.put('ink', s);
  drawInkFor(slot);
}

async function eraseAt(e, slot){
  const box = slot.wrap.getBoundingClientRect();
  const x = (e.clientX - box.left) / box.width, y = (e.clientY - box.top) / box.height;
  const rx = 14 / box.width;
  for(const m of R.marks.filter(m=>m.page===slot.page)){
    if(m.rects.some(([mx,my,mw,mh])=>x>=mx-rx && x<=mx+mw+rx && y>=my-14/box.height && y<=my+mh+14/box.height)){
      R.marks=R.marks.filter(k=>k.id!==m.id);R.undo.push({act:'restore-mark',s:m});
      drawMarksFor(slot);await DB.del('marks',m.id);
    }
  }
  for (const s of R.ink.filter(k => k.page === slot.page)){
    const hit = s.pts.some(([px,py],i) => {
      if (Math.hypot(px-x, py-y) < rx + s.w/2) return true;
      const n = s.pts[i+1]; if (!n) return false;
      const t = clamp(((x-px)*(n[0]-px) + (y-py)*(n[1]-py)) / (((n[0]-px)**2 + (n[1]-py)**2) || 1e-9), 0, 1);
      return Math.hypot(px + t*(n[0]-px) - x, py + t*(n[1]-py) - y) < rx + s.w/2;
    });
    if (hit){
      R.ink = R.ink.filter(k => k.id !== s.id);
      R.undo.push({ act:'del', s });
      await DB.del('ink', s.id);
      drawInkFor(slot);
    }
  }
}

async function inkUndo(){
  const u = R.undo.pop();
  if (!u) return;
  if (u.act === 'restore-mark'){R.marks.push(u.s);await DB.put('marks',u.s);const slot=findSlot(u.s.page);if(slot) drawMarksFor(slot);return;}
  if (u.act === 'mark'){ R.marks=R.marks.filter(m=>m.id!==u.s.id); await DB.del('marks',u.s.id); const slot=findSlot(u.s.page); if(slot) drawMarksFor(slot); return; }
  if (u.act === 'add'){ R.ink = R.ink.filter(k => k.id !== u.s.id); await DB.del('ink', u.s.id); }
  else { R.ink.push(u.s); await DB.put('ink', u.s); }
  const slot = findSlot(u.s.page); if (slot) drawInkFor(slot);
}

function updateFingerDrawClass(){
  const drawing = R.tool === 'hl' || R.tool === 'pen' || R.tool === 'erase';
  $('#reader').classList.toggle('finger-draw', drawing && !R.pencilOnly);
}

function syncInkColorSelection(){
  const input = $('#ink-color-input');
  const custom = R.color.startsWith('#');
  const hexVal = colorValue(R.color).toUpperCase();
  if (custom) input.value = R.color;
  const customButton = $('#ink-color-custom');
  customButton.style.setProperty('--custom-ink', custom ? R.color : '');
  customButton.classList.toggle('is-on', custom);
  const hexEl = $('#cp-hex');
  if (hexEl) hexEl.textContent = hexVal;
  const moreDot = $('#cp-more-dot');
  if (moreDot) moreDot.style.background = custom ? R.color : '';
  $('#ink-bar').querySelectorAll('.ink-colors .swatch[data-c]').forEach(b =>
    b.classList.toggle('is-on', b.dataset.c === R.color));
  $('#cp-grid')?.querySelectorAll('.cp-swatch').forEach(b =>
    b.classList.toggle('is-on', b.dataset.hex === R.color));
}

function setTool(t){
  cancelInk();
  R.tool = t;
  if (t === 'hl' && R.color === 'nero'){
    R.color = 'giallo';
    syncInkColorSelection();
  }
  document.querySelectorAll('.ink-tool[data-tool]').forEach(b => b.classList.toggle('is-on', b.dataset.tool === t));
  $('#ink-bar').dataset.tool = t;
  const drawing = t === 'hl' || t === 'pen' || t === 'erase';
  $('#reader').classList.toggle('drawing', drawing);
  $('#reader').classList.toggle('typing-notes', t === 'type');
  $('#reader').classList.toggle('erasing', t === 'erase');
  if (drawing && document.activeElement?.classList?.contains('note-page-editor')) document.activeElement.blur();
  updateFingerDrawClass();
}

function activateKeyboardNotes(){
  setTool('type');
  if (!R.book || !isLocalBook()){
    toast('Scarica il libro offline dallo Scaffale per scrivere sui fogli appunti');
    return;
  }
  let pendingSave = null;
  if (!R.book.showNotePages || !NOTE_SLOTS.length){
    const sheets = R.book.notePages?.[String(R.page)] || [];
    if (sheets.length && !R.book.showNotePages) pendingSave = toggleShowNotePages(true);
    else pendingSave = addNotePage('lined');
  }
  const target = NOTE_SLOTS[0]?.editor;
  if (target){
    target.focus({ preventScroll: true });
    const len = target.value.length;
    target.setSelectionRange?.(len, len);
  }
  return pendingSave;
}

/* --------- note --------- */
let noteTarget = null;
function openNote(m){
  noteTarget = m;
  $('#note-quote').textContent = m.text || '';
  $('#note-quote').style.borderColor = colorValue(m.color);
  $('#note-text').value = m.note || '';
  $('#note-sheet').classList.add('is-on');
  setTimeout(() => $('#note-text').focus(), 60);
}

/* --------- pannello note / ricerca --------- */
function openPanel(mode){
  searchVersion++;navigationVersion++;panelMode=mode;
  $('#panel').classList.add('is-on');
  $('#scrim').classList.add('is-on');
  $('#panel-title').textContent = mode === 'search' ? 'Cerca' : mode==='chapters'?'Indice e pagine':'Note';
  $('#panel-search').style.display = mode === 'search' ? 'block' : 'none';
  if (mode === 'search'){ $('#search-input').value = ''; $('#panel-body').innerHTML = ''; setTimeout(() => $('#search-input').focus(), 250); }
  else if(mode==='chapters')renderChapterList();
  else renderMarkList();
}
const closePanel = () => { searchVersion++;navigationVersion++;panelMode=null;clearTimeout(searchT);$('#panel').classList.remove('is-on'); $('#scrim').classList.remove('is-on');if(R.doc)scheduleSharpen(); };

let navigation={labels:null,chapters:[],candidates:[],status:''},navigationVersion=0,panelMode=null;
const printedPage=n=>BookNavigation.label(n,navigation.labels,R.book?.pageOffset);
async function loadNavigation(doc,version){
  try{
    let labels=await doc.getPageLabels();
    if(doc!==R.doc || version!==openingVersion)return;
    let source=doc.navigation || {};
    try{
      if(R.book.navigationUrl && !source.verified){
        const response=await fetch(R.book.navigationUrl);
        if(!response.ok)throw new Error('Indice non disponibile');
        source=await response.json();
        if(doc!==R.doc || version!==openingVersion)return;
        BookNavigation.reviewed(source,doc.numPages,R.book.sourceSha256);
      }else if(source.verified)BookNavigation.reviewed(source,doc.numPages,doc.sourceSha256);
    }catch(error){
      if(doc!==R.doc || version!==openingVersion)return;
      if(doc.navigation?.verified)labels=null;
      source={};navigation.status='Indice verificato non disponibile. Riapri il libro per riprovare.';console.warn('Indice verificato:',error);
    }
    navigation.source=source;
    navigation.labels=source.verified?source.labels:labels?.length===doc.numPages?labels:null;
    navigation.chapters=structuredClone(R.book.chapters || source.chapters || []);
    navigation.candidates=R.book.indexReviewed?[]:structuredClone(source.candidates || []);
    if(!navigation.chapters.length){
      const outline=await doc.getOutline();
      const chapters=[];
      async function visit(items,depth=0){
        for(const item of items || []){
          if(doc!==R.doc)return;
          let dest=typeof item.dest==='string'?await doc.getDestination(item.dest):item.dest;
          if(Array.isArray(dest)){
            try{
              const page=Number.isInteger(dest[0])?dest[0]+1:await doc.getPageIndex(dest[0])+1;
              if(page>=1 && page<=doc.numPages)chapters.push({title:item.title,page,depth});
            }catch{/* Ignore a broken bookmark without losing other chapters. */}
          }
          await visit(item.items,depth+1);
        }
      }
      await visit(outline);
      if(doc!==R.doc || version!==openingVersion)return;
      if(chapters.length)navigation.chapters=chapters;
    }
    updatePageUI(R.page);
    if(panelMode==='chapters')renderChapterList();
  }catch(error){if(doc===R.doc)console.warn('Indice PDF:',error);}
}
function chapterPage(chapter){
  return chapter.page || BookNavigation.resolve(chapter.label,R.doc.numPages,navigation.labels,R.book?.pageOffset);
}
function renderChapterList(){
  if(!R.doc || !R.book || panelMode!=='chapters')return;
  const body=$('#panel-body');body.replaceChildren();
  const info=document.createElement('p');info.className='panel-empty';
  info.textContent=`Pagina del libro: ${printedPage(R.page)} · PDF ${R.page} di ${R.doc.numPages}. ${navigation.status || (Number.isInteger(R.book.pageOffset)?'Numerazione personalizzata.':navigation.source?.verified?'Numerazione verificata sul libro. Apri un capitolo o espandi le sue sezioni.':'Puoi correggere la numerazione e riconoscere le voci dell’indice.')}`;
  body.append(info);
  let actions=body;
  if(navigation.source?.verified){
    actions=document.createElement('details');actions.className='chapter-settings';
    const summary=document.createElement('summary');summary.textContent='Personalizza indice e pagine';actions.append(summary);body.append(actions);
  }
  function action(title,handler){const button=document.createElement('button');button.className='chapter-action';button.textContent=title;button.onclick=handler;actions.append(button);return button;}
  action('Imposta il numero stampato su questa pagina',async()=>{
    const value=prompt(`Quale numero è stampato sulla pagina PDF ${R.page}?`,printedPage(R.page));
    if(value===null)return;
    if(!/^\d+$/.test(value.trim()) || Number(value)<1){toast('Inserisci un numero di pagina positivo');return;}
    R.book.pageOffset=R.page-Number(value);await saveNavigation();updatePageUI(R.page);renderChapterList();
  });
  if(Number.isInteger(R.book.pageOffset))action(navigation.source?.verified?'Ripristina i numeri verificati del libro':'Ripristina la numerazione del PDF',async()=>{delete R.book.pageOffset;await saveNavigation();updatePageUI(R.page);renderChapterList();});
  if(navigation.source?.verified)action('Ripristina l’indice verificato',async()=>{
    navigation.chapters=structuredClone(navigation.source.chapters);R.book.chapters=navigation.chapters;navigation.candidates=[];
    await saveNavigation();renderChapterList();
  });
  else action('Riconosci indice dalle prime pagine',scanContents);
  action('Aggiungi questa pagina all’indice',async()=>{
    const title=prompt('Titolo del capitolo');if(!title?.trim())return;
    navigation.chapters.push({title:title.trim(),page:R.page});R.book.chapters=navigation.chapters;
    await saveNavigation();renderChapterList();
  });
  if(navigation.candidates.length){
    const notice=document.createElement('p');notice.className='panel-empty';notice.textContent='Voci riconosciute automaticamente: controlla titolo e pagina prima di salvarle. Quelle senza corrispondenza restano escluse.';body.append(notice);
    action('Salva le voci riconosciute',async()=>{
      const seen=new Set(navigation.chapters.map(c=>`${c.title}:${chapterPage(c)}`));
      for(const c of navigation.candidates){const page=chapterPage(c),key=`${c.title}:${page}`;if(page&&!seen.has(key)){navigation.chapters.push(c);seen.add(key);}}
      R.book.chapters=navigation.chapters;R.book.indexReviewed=true;navigation.candidates=[];await saveNavigation();renderChapterList();
    });
  }
  function chapterRow(c,parent,entries){
    const page=chapterPage(c),button=document.createElement('button');button.className='item';button.disabled=!page;
    const title=document.createElement('p');title.className='item-quote';title.textContent=c.title;
    const meta=document.createElement('span');meta.className='item-page';meta.textContent=page?(c.endPage?`Pagine ${printedPage(page)}–${printedPage(c.endPage)}`:`Pagina ${printedPage(page)}`):`Pagina ${c.label} · imposta la numerazione`;
    button.append(title,meta);button.onclick=()=>{closePanel();renderSpread(page);};
    const row=document.createElement('div');row.className='chapter-row';
    const edit=document.createElement('button');edit.className='chapter-edit';edit.textContent='Modifica';edit.setAttribute('aria-label',`Modifica o rimuovi ${c.title}`);
    edit.onclick=async()=>{
      const title=prompt('Titolo del capitolo (lascia vuoto per rimuoverlo)',c.title);
      if(title===null)return;
      if(!title.trim()){
        entries.splice(entries.indexOf(c),1);
      }else{
        const value=prompt('Pagina del libro, oppure PDF e numero',page?printedPage(page):c.label);
        if(value===null)return;
        const target=BookNavigation.resolve(value,R.doc.numPages,navigation.labels,R.book.pageOffset);
        if(!target){toast('Pagina non trovata');return;}
        c.title=title.trim();
        if(c.page!==target){delete c.endPage;delete c.children;}
        c.page=target;c.label=printedPage(target);
      }
      R.book.chapters=navigation.chapters;await saveNavigation();renderChapterList();
    };
    row.append(button,edit);parent.append(row);
    if(c.children?.length){
      const group=document.createElement('details');group.className='chapter-sections';
      group.open=R.page>=page && R.page<=(c.endPage||page);
      const summary=document.createElement('summary');summary.textContent=c.childrenTitle || 'Sezioni del capitolo';group.append(summary);
      for(const child of c.children)chapterRow(child,group,c.children);
      parent.append(group);
    }
  }
  for(const c of navigation.chapters)chapterRow(c,body,navigation.chapters);
  for(const c of navigation.candidates)chapterRow(c,body,navigation.candidates);
  if(!navigation.chapters.length&&!navigation.candidates.length){const empty=document.createElement('p');empty.className='panel-empty';empty.textContent='Nessun capitolo salvato. Il riconoscimento usa il testo delle prime 24 pagine; per indici scansionati serve OCR.';body.append(empty);}
}
async function saveNavigation(){
  try{await DB.put('bookMeta',bookMetadata(R.book));}catch{toast('Impostazioni non salvate: controlla lo spazio disponibile');}
}
async function scanContents(){
  const doc=R.doc,version=++navigationVersion;stopSharpen();
  if(doc.navigation){
    navigation.candidates=doc.navigation.candidates || [];
    navigation.status=navigation.candidates.length?`${navigation.candidates.length} voci da verificare.`:'Nessun indice testuale riconosciuto durante la preparazione. Per le scansioni serve OCR.';
    renderChapterList();scheduleSharpen();return;
  }
  navigation.status='Analizzo le prime pagine…';renderChapterList();
  const candidates=[],seen=new Set();let chars=0;
  try{
    for(let n=1;n<=Math.min(24,doc.numPages);n++){
      if(version!==navigationVersion || doc!==R.doc || panelMode!=='chapters')return;
      const page=await doc.getPage(n),content=await page.getTextContent();
      if(!PageStore.usesPage(n))page.cleanup();
      if(version!==navigationVersion || doc!==R.doc)return;
      const lines=BookNavigation.lines(content);chars+=lines.join('').length;
      const indexPage=lines.slice(0,12).some(line=>/\b(indice|sommario|contents)\b/i.test(line));
      if(indexPage)for(const c of BookNavigation.candidates(lines,n)){
        const key=`${c.title}:${c.label}`;if(!seen.has(key)){seen.add(key);candidates.push(c);}
      }
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    navigation.candidates=candidates;
    navigation.status=candidates.length?`${candidates.length} voci da verificare.`:chars?'Indice non riconosciuto: puoi aggiungere i capitoli manualmente.':'Queste pagine non contengono testo estraibile: serve OCR.';
  }catch{if(version===navigationVersion)navigation.status='Analisi interrotta. Riprova quando sei online.';}
  finally{if(version===navigationVersion && doc===R.doc){renderChapterList();scheduleSharpen();}}
}

function renderMarkList(){
  const body = $('#panel-body'); body.innerHTML = '';
  const list = [...R.marks].sort((a,b) => a.page - b.page || a.created - b.created);
  if (!list.length){
    body.innerHTML = '<p class="panel-empty">Seleziona una frase nel testo per evidenziarla. Comparirà qui.</p>';
    return;
  }
  for (const m of list){
    const it = document.createElement('button');
    it.className = 'item';
    it.innerHTML =
      `<div class="item-top"><span class="dot" style="background:${colorValue(m.color)}"></span>
       <span class="item-page"></span></div>
       <p class="item-quote"></p>${m.note ? '<p class="item-note"></p>' : ''}`;
    it.querySelector('.item-quote').textContent = m.text || '(evidenziazione)';
    it.querySelector('.item-page').textContent = `Pagina ${printedPage(m.page)}`;
    if (m.note) it.querySelector('.item-note').textContent = m.note;
    it.onclick = () => { closePanel(); renderSpread(m.page); };
    body.appendChild(it);
  }
}

let searchT,searchVersion=0;
async function runSearch(q){
  const body = $('#panel-body'),doc=R.doc,version=++searchVersion;
  if(!doc)return;
  if (q.trim().length < 2){ body.innerHTML = ''; return; }
  body.innerHTML = '<p class="panel-empty">Cerco…</p>';
  const needle = q.toLowerCase(), hits = [];
  try{
  const indexedText=doc.getSearchText?await doc.getSearchText():null;
  for (let p = 1; p <= doc.numPages && hits.length < 120; p++){
    if(version!==searchVersion || doc!==R.doc)return;
    let text;
    if(indexedText)text=indexedText[p-1];
    else{
    const page=await doc.getPage(p),tc=await page.getTextContent();
    if(version!==searchVersion || doc!==R.doc)return;
    if(!PageStore.usesPage(p))page.cleanup();
    text = tc.items.map(i => i.str).join(' ');
    }
    const low = text.toLowerCase();
    let i = low.indexOf(needle);
    while (i !== -1 && hits.length < 120){
      hits.push({ page: p, snip: text.slice(Math.max(0, i - 45), i + needle.length + 55).trim() });
      i = low.indexOf(needle, i + needle.length);
    }
  }
  }catch{if(version===searchVersion)body.textContent='Ricerca interrotta';return;}
  if(version!==searchVersion || doc!==R.doc)return;
  body.innerHTML = '';
  if (!hits.length){ body.innerHTML = '<p class="panel-empty">Nessun risultato.</p>'; return; }
  for (const h of hits){
    const it = document.createElement('button');
    it.className = 'item';
    it.innerHTML = '<div class="item-top"><span class="item-page"></span></div><p class="item-quote"></p>';
    it.querySelector('.item-page').textContent = `Pagina ${printedPage(h.page)}`;
    it.querySelector('.item-quote').textContent = '…' + h.snip + '…';
    it.onclick = () => { closePanel(); renderSpread(h.page); };
    body.appendChild(it);
  }
}

/* ---------------- Eventi ---------------- */
$('#btn-add').onclick = $('#btn-add-empty').onclick = () => $('#file-input').click();
$('#btn-chapters').onclick=()=>{if(R.doc)openPanel('chapters');};
$('#file-input').onchange = e => { addFiles([...e.target.files]); e.target.value = ''; };
document.querySelectorAll('.seg-btn').forEach(b => b.onclick = () => {
  clearTimeout(flipBackTimer); flipBackTimer = 0;
  document.querySelectorAll('.seg-btn').forEach(x => x.classList.remove('is-on'));
  b.classList.add('is-on'); sort = b.dataset.sort;
  renderGrid({ flip: true });
});
$('#library-scroll').addEventListener('scroll', () => {
  $('.lib-head').classList.toggle('is-stuck', $('#library-scroll').scrollTop > 12);
}, { passive:true });

$('#btn-back').onclick = () => {
  if (document.activeElement?.classList?.contains('note-page-editor')) document.activeElement.blur();
  clearTimeout(flipBackTimer); flipBackTimer = 0;
  const closed = R.book ? { id: R.book.id, page: R.page || 1, opened: R.book.opened || Date.now() } : null;
  const saveDone = releaseBook({ keepVisual: true });
  closePanel(); hidePops(); setTool('testo');
  $('#ink-bar').classList.remove('is-on'); $('#btn-ink').classList.remove('is-on');
  show('library');
  if (closed) {
    const entry = includedBooks.find(b => b.id === closed.id) || books.find(b => b.id === closed.id);
    if (entry) { entry.page = closed.page; entry.opened = closed.opened; }
  }
  const wait = prefersReducedMotion() ? 0 : 195;
  flipBackTimer = setTimeout(() => {
    flipBackTimer = 0;
    if (!$('#library').classList.contains('is-active')) return;
    renderGrid({ flip: true, highlightId: closed?.id || null });
    saveDone.finally(() => window.dispatchEvent(new Event('scaffale:idle-check')));
  }, wait);
};
$('#btn-notes').onclick = () => openPanel('notes');
$('#btn-search').onclick = () => openPanel('search');
$('#panel-close').onclick = $('#scrim').onclick = closePanel;
$('#search-input').oninput = e => { searchVersion++;clearTimeout(searchT); const v = e.target.value; searchT = setTimeout(() => runSearch(v), 350); };

/* pagina: badge + popover di navigazione */
$('#page-badge').onclick = () => {
  const pop = $('#page-pop');
  const on = pop.classList.toggle('is-on');
  $('#page-badge').setAttribute('aria-expanded', on);
  if (on) $('#pp-number').value = printedPage(R.page);
};
$('#pp-slider').oninput = e => {
  $('#pp-number').value = e.target.value;
  targetPage = +e.target.value;
  updatePageUI(targetPage);
};
$('#page-form').onsubmit = e => {
  e.preventDefault();
  const n = BookNavigation.resolve($('#pp-number').value,R.doc?.numPages,navigation.labels,R.book?.pageOffset);
  if (R.doc && Number.isInteger(n) && n >= 1 && n <= R.doc.numPages) { hidePops(); renderSpread(n); }
  else toast('Pagina non trovata. Per il numero PDF scrivi, ad esempio, PDF 25');
};
$('#zoom-reset').onclick = () => resetView();
$('#pp-slider').onchange = e => {
  if(!R.doc)return;
  $('#page-pop').classList.remove('is-on');
  targetPage = +e.target.value;
  updatePageUI(targetPage);
  renderSpread(targetPage);
};
$('#exit-focus').onclick=()=>{$('#reader').classList.remove('bars-hidden');$('#btn-focus').setAttribute('aria-pressed','false');};
$('#btn-focus').onclick=()=>{const on=$('#reader').classList.toggle('bars-hidden');$('#btn-focus').setAttribute('aria-pressed',on);};
$('#nav-prev').onclick=()=>stepPage(-1);
$('#nav-next').onclick=()=>stepPage(1);
$('#pp-prev').onclick = () => { $('#page-pop').classList.remove('is-on'); stepPage(-1); };
$('#pp-next').onclick = () => { $('#page-pop').classList.remove('is-on'); stepPage(1); };

/* doppia pagina */
$('#btn-spread').onclick = () => {
  if(!R.doc)return;
  R.spread = !R.spread;
  $('#btn-spread').classList.toggle('is-on', R.spread);
  renderSpread(R.page);
};

/* palette Pencil */
const EXTRA_COLORS = [
  '#18181b', '#475569', '#0a6cff', '#1e3a8a', '#0891b2', '#0f766e',
  '#10b981', '#5fd67f', '#eab308', '#ffd83d', '#f97316', '#ef4444',
  '#e11d48', '#ec4899', '#ff8fb4', '#8b5cf6', '#6d28d9', '#78350f'
];
{
  const cpGrid = $('#cp-grid');
  if (cpGrid) {
    for (const hex of EXTRA_COLORS) {
      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'cp-swatch';
      sw.dataset.hex = hex;
      sw.style.background = hex;
      sw.setAttribute('aria-label', `Colore ${hex}`);
      sw.onclick = e => {
        e.stopPropagation();
        R.color = hex;
        syncInkColorSelection();
        if (!isDrawTool()) setTool(hex === '#18181b' || hex === '#1e3a8a' || hex === '#475569' ? 'pen' : 'hl');
        hidePops();
      };
      cpGrid.appendChild(sw);
    }
  }
}

$('#btn-ink').onclick = e => {
  e.stopPropagation();
  hidePops();
  const on = $('#ink-bar').classList.toggle('is-on');
  $('#btn-ink').classList.toggle('is-on', on);
  if (!on) setTool('testo');
  else if (R.tool === 'testo' || (R.tool === 'type' && !NOTE_SLOTS.length)) setTool('hl');
};
document.querySelectorAll('.ink-tool[data-tool]').forEach(b => b.onclick = () => {
  hidePops();
  if (b.dataset.tool === 'type') activateKeyboardNotes();
  else setTool(b.dataset.tool);
});
$('#ink-bar').querySelectorAll('.ink-colors .swatch[data-c]').forEach(b => b.onclick = () => {
  hidePops();
  R.color = b.dataset.c;
  syncInkColorSelection();
  if (R.color === 'nero' && R.tool === 'hl') setTool('pen');
  else if (!isDrawTool()) setTool(R.color === 'nero' ? 'pen' : 'hl');
});
function selectCustomInkColor(e){
  R.color = e.currentTarget.value.toLowerCase();
  syncInkColorSelection();
  if (!isDrawTool()) setTool('hl');
}
$('#ink-color-custom').addEventListener('click', e => {
  if (e.target === $('#ink-color-input')) return;
  e.preventDefault();
  e.stopPropagation();
  const pop = $('#color-pop');
  const open = !pop.classList.contains('is-on');
  hidePops();
  if (open) {
    syncInkColorSelection();
    pop.classList.add('is-on');
    $('#ink-color-custom').setAttribute('aria-expanded', 'true');
  }
});
$('#cp-more')?.addEventListener('click', e => { e.stopPropagation(); });
$('#ink-color-input').addEventListener('click', e => { e.stopPropagation(); });
$('#ink-color-input').addEventListener('input', selectCustomInkColor);
$('#ink-color-input').addEventListener('change', e => { selectCustomInkColor(e); hidePops(); });
$('#ink-sizes').querySelectorAll('.size').forEach(b => b.onclick = () => {
  R.size = +b.dataset.s;
  $('#ink-sizes').querySelectorAll('.size').forEach(x => x.classList.toggle('is-on', x === b));
});
$('#ink-undo').onclick = inkUndo;
$('#ink-pencil-only').onclick = e => {
  R.pencilOnly = !R.pencilOnly;
  e.currentTarget.classList.toggle('is-on', R.pencilOnly);
  updateFingerDrawClass();
  toast(R.pencilOnly ? 'Disegna solo con Pencil' : 'Disegna anche con il dito');
};

/* long-press sul titolo in lettura: elimina/rinomina il libro aperto */
let titleLp;
$('#r-title').addEventListener('touchstart', () => { titleLp = setTimeout(() => R.book && openBookSheet(R.book), 550); }, {passive:true});
['touchend','touchmove','touchcancel'].forEach(ev =>
  $('#r-title').addEventListener(ev, () => clearTimeout(titleLp), {passive:true}));
$('#r-title').oncontextmenu = e => { e.preventDefault(); if (R.book) openBookSheet(R.book); };

/* selezione testo + pencil, per ciascun riquadro pagina */
SLOTS.forEach(slot => {
  slot.wrap.addEventListener('pointerdown', e => inkDown(e, slot));
  slot.wrap.addEventListener('pointermove', e => inkMove(e, slot));
  slot.wrap.addEventListener('pointerup', inkUp);
  slot.wrap.addEventListener('pointercancel',e=>{if(e.pointerId===live?.pointerId || e.pointerId===erasing){cancelInk();scheduleSharpen();}});
  slot.wrap.addEventListener('mouseup', () => setTimeout(onSelectionEnd, 10));
  slot.wrap.addEventListener('touchend', () => setTimeout(onSelectionEnd, 260));
});
window.addEventListener('pointerup', inkUp);
window.addEventListener('blur',()=>{cancelInk();stopMotion();pinch=null;});

$('#sel-pop').addEventListener('click', async e => {
  const sw = e.target.closest('.swatch'), btn = e.target.closest('.pop-btn');
  if (sw) { await saveMark(sw.dataset.c); toast('Evidenziato'); }
  else if (btn?.dataset.act === 'note'){ const m = await saveMark('giallo'); if (m) openNote(m); }
  else if (btn?.dataset.act === 'copy'){
    navigator.clipboard?.writeText(R.pending?.text || '').then(() => toast('Copiato'));
    window.getSelection().removeAllRanges(); hidePops();
  }
});

$('#mark-pop').addEventListener('click', async e => {
  const sw = e.target.closest('.swatch'), btn = e.target.closest('.pop-btn');
  if (!activeMark) return;
  const slot = findSlot(activeMark.page);
  if (sw){ activeMark.color = sw.dataset.c; await DB.put('marks', activeMark); if (slot) drawMarksFor(slot); hidePops(); }
  else if (btn?.dataset.act === 'note'){ hidePops(); openNote(activeMark); }
  else if (btn?.dataset.act === 'del'){
    await DB.del('marks', activeMark.id);
    R.marks = R.marks.filter(m => m.id !== activeMark.id);
    activeMark = null; hidePops(); if (slot) drawMarksFor(slot); toast('Evidenziazione eliminata');
  }
});

$('#note-cancel').onclick = () => $('#note-sheet').classList.remove('is-on');
$('#note-save').onclick = async () => {
  if (noteTarget){
    noteTarget.note = $('#note-text').value.trim();
    await DB.put('marks', noteTarget);
    const slot = findSlot(noteTarget.page); if (slot) drawMarksFor(slot);
    if ($('#panel').classList.contains('is-on')) renderMarkList();
  }
  $('#note-sheet').classList.remove('is-on');
  toast('Nota salvata');
};

$('#stage').addEventListener('click', e => {
  if (e.target.closest('.mark') || e.target.closest('.pop') || e.target.closest('#page-badge')) return;
  if (window.getSelection().isCollapsed) hidePops();
});

document.addEventListener('keydown', e => {
  if (!$('#reader').classList.contains('is-active')) return;
  if (e.target.matches('input,textarea')) return;
  if (e.key === 'ArrowRight' || e.key === 'PageDown'){ e.preventDefault(); stepPage(1); }
  if (e.key === 'ArrowLeft' || e.key === 'PageUp'){ e.preventDefault(); stepPage(-1); }
  if (e.key === 'Escape'){ closePanel(); hidePops(); }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z'){ e.preventDefault(); inkUndo(); }
  if ((e.metaKey || e.ctrlKey) && e.key === 'f'){ e.preventDefault(); openPanel('search'); }
  if (e.key === '1') activateKeyboardNotes();
  if (e.key === '2') setTool('hl');
  if (e.key === '3') setTool('pen');
  if (e.key === '4') setTool('erase');
  if ((e.metaKey || e.ctrlKey) && (e.key === '=' || e.key === '+')){
    e.preventDefault();
    const rect = $('#stage').getBoundingClientRect();
    zoomAt(R.zoom * 1.2, rect.left + rect.width / 2, rect.top + rect.height / 2);
  }
  if ((e.metaKey || e.ctrlKey) && e.key === '-'){
    e.preventDefault();
    const rect = $('#stage').getBoundingClientRect();
    zoomAt(R.zoom / 1.2, rect.left + rect.width / 2, rect.top + rect.height / 2);
    clampWheelCamera(true);
    layoutZoom();
  }
  if ((e.metaKey || e.ctrlKey) && e.key === '0'){ e.preventDefault(); resetView(true); }
});

/* A persistent camera: touch release never changes the coordinate system.
   The page is centered only when opened, changed, or explicitly reset. */
let pinch=null, pan=null, zoomFrame=0, motionFrame=0, sharpenTimer, qualityTask=null, qualityVersion=0;
const camera={x:16,y:16};
let swipeOffset=0,swipeAnimation=null,wheelSwipe=0,wheelEnd, wheelTurned=false;
function settleSwipe(){
  swipeAnimation?.cancel();
  const frame=$('#zoom-frame'),from=swipeOffset;swipeOffset=0;frame.style.transform='';
  if(from && !matchMedia('(prefers-reduced-motion: reduce)').matches)
    swipeAnimation=frame.animate([{transform:`translate3d(${from}px,0,0)`},{transform:'translate3d(0,0,0)'}],{duration:140,easing:'ease-out'});
}
function verticalMove(delta,bounds){
  // Constrain reading scroll without snapping a position established by pinch.
  const target=clamp(camera.y+delta,bounds.min,bounds.max);
  if(camera.y<bounds.min) camera.y=delta>0?Math.min(bounds.max,camera.y+delta):camera.y;
  else if(camera.y>bounds.max) camera.y=delta<0?Math.max(bounds.min,camera.y+delta):camera.y;
  else camera.y=target;
}
let idleHandle=null,wheelBusyUntil=0;
function readerBusy(){
  return !R.doc || !$('#reader').classList.contains('is-active') || document.hidden ||
    !!(pinch || pan || live || erasing || motionFrame || zoomFrame || pageTurning || turnFrame) ||
    performance.now()<Math.max(wheelBusyUntil,readingIdleUntil) || swipeAnimation?.playState==='running';
}
function stopSharpen(){
  PageStore.stopBackground();
  clearTimeout(sharpenTimer);if(idleHandle!==null){window.cancelIdleCallback?.(idleHandle);idleHandle=null;}
  qualityVersion++;qualityTask?.cancel();qualityTask=null;
}
function stopMotion(){cancelAnimationFrame(motionFrame);motionFrame=0;pan=null;}
function scheduleSharpen(){
  clearTimeout(sharpenTimer);
  if(document.hidden || !$('#reader').classList.contains('is-active'))return;
  const baseDelay=isOfflineBook()?60:120;
  const delay=Math.max(baseDelay,readingIdleUntil-performance.now()+10,wheelBusyUntil-performance.now()+10);
  sharpenTimer=setTimeout(async()=>{
    if(readerBusy()){scheduleSharpen();return;}
    const version=renderVersion;
    for(const slot of SLOTS)if(slot.view)PageStore.prepareText(slot.view);
    try{
      // Current-page quality must never wait for neighbours or idle-callback availability.
      await sharpenPages();
      if(version===renderVersion && !readerBusy())PageStore.prefetch(turnDirection);
    }catch(error){
      if(!isCancellation(error))console.warn('Preparazione pagina:',error);
    }finally{
      if(version===renderVersion && R.doc && SLOTS.some(slot=>slot.page && !detailCoversViewport(slot)))scheduleSharpen();
    }
  },delay);
}

const touchDist=(a,b)=>Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
function layoutZoom(){
  $('#spread').style.transform=`translate3d(${camera.x}px,${camera.y}px,0) scale(${R.zoom})`;
  if(pan?.axis==='x') $('#zoom-frame').style.transform=`translate3d(${swipeOffset}px,0,0)`;
  const label=`${Math.round(R.zoom*100)}%`;
  if($('#zoom-reset').textContent!==label) $('#zoom-reset').textContent=label;
}
function paintCamera(){
  if(!zoomFrame) zoomFrame=requestAnimationFrame(()=>{zoomFrame=0;layoutZoom();});
}
function resetView(resetZoom=true){
  stopMotion();stopSharpen();pinch=null;
  swipeAnimation?.cancel();swipeOffset=0;$('#zoom-frame').style.transform='';
  if(resetZoom){
    const spreadW=$('#spread').offsetWidth,stageW=$('#stage').clientWidth-32;
    R.zoom=(NOTE_SLOTS.length && spreadW>stageW && stageW>0)?Math.max(.35,stageW/spreadW):1;
  }
  camera.x=($('#stage').clientWidth-$('#spread').offsetWidth*R.zoom)/2;
  camera.y=16;
  layoutZoom();scheduleSharpen();
}
const MIN_ZOOM = 0.35, MAX_ZOOM = 4;
function spreadPanBounds(){
  const stage = $('#stage'), spread = $('#spread');
  const stageW = stage.clientWidth, stageH = stage.clientHeight;
  const sw = spread.offsetWidth * R.zoom, sh = spread.offsetHeight * R.zoom;
  const minX = sw <= stageW ? (stageW - sw) / 2 : stageW - sw - 24;
  const maxX = sw <= stageW ? (stageW - sw) / 2 : 24;
  const minY = sh <= stageH ? 16 : Math.min(16, stageH - sh - 90);
  const maxY = 16;
  return { stageW, stageH, sw, sh, minX, maxX, minY, maxY };
}
function clampWheelCamera(centerWhenFit = false){
  const b = spreadPanBounds();
  if (b.sw <= b.stageW + 2){
    if (centerWhenFit) camera.x = (b.stageW - b.sw) / 2;
  } else {
    camera.x = clamp(camera.x, b.minX, b.maxX);
  }
  camera.y = clamp(camera.y, b.minY, b.maxY);
}
function zoomAt(z,x,y,anchor){
  const rect=$('#stage').getBoundingClientRect();
  const point=anchor || {x:(x-rect.left-camera.x)/R.zoom,y:(y-rect.top-camera.y)/R.zoom};
  R.zoom=clamp(z,MIN_ZOOM,MAX_ZOOM);
  camera.x=x-rect.left-point.x*R.zoom;
  camera.y=y-rect.top-point.y*R.zoom;
  layoutZoom();scheduleSharpen();
}
function beginPan(t,fromPinch=false){
  swipeAnimation?.cancel();
  const height=$('#spread').offsetHeight*R.zoom,viewport=$('#stage').clientHeight;
  pan={axis:null,fromPinch,bounds:{min:Math.min(16,viewport-height-90),max:16},id:t.identifier,x:t.clientX,y:t.clientY,startX:t.clientX,startY:t.clientY,time:performance.now(),vx:0,vy:0,moved:false};
}
function coast(p){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches || performance.now()-p.time>100) return;
  let vx=0,vy=clamp(p.vy,-2.5,2.5),last=performance.now();
  const tick=now=>{
    const dt=Math.min(32,now-last);last=now;
    const damping=Math.exp(-dt/180);vx*=damping;vy*=damping;
    if(Math.hypot(vx,vy)<.02){motionFrame=0;scheduleSharpen();return;}
    const before=camera.y;verticalMove(vy*dt,p.bounds);layoutZoom();
    if(camera.y===before){motionFrame=0;scheduleSharpen();return;}
    motionFrame=requestAnimationFrame(tick);
  };
  motionFrame=requestAnimationFrame(tick);
}
function clearDetail(slot){
  if(slot.detail){slot.detail.remove();slot.detail.width=0;slot.detail.height=0;}
  slot.detail=null;slot.detailRegion=null;
}
function visibleRegion(slot){
  const bounds=$('#stage').getBoundingClientRect(),rect=slot.wrap.getBoundingClientRect();
  const width=parseFloat(slot.wrap.style.width),height=parseFloat(slot.wrap.style.height);
  const x=clamp((bounds.left-rect.left)/R.zoom,0,width),y=clamp((bounds.top-rect.top)/R.zoom,0,height);
  const right=clamp((bounds.right-rect.left)/R.zoom,0,width),bottom=clamp((bounds.bottom-rect.top)/R.zoom,0,height);
  if(right<=x || bottom<=y)return null;
  // Render screen pixels at native display density, including while zoomed.
  const maxDetailPx = isOfflineBook() ? 8000000 : 6000000;
  const density=Math.min((devicePixelRatio||1)*R.zoom,Math.sqrt(maxDetailPx/((right-x)*(bottom-y))));
  return {x,y,width:right-x,height:bottom-y,density,zoom:R.zoom};
}
function detailCoversViewport(slot){
  const wanted=visibleRegion(slot),r=slot.detailRegion;
  if(!wanted)return true;
  if(slot.view?.isHd && slot.view.canvas.width>=wanted.width*wanted.density*.85)return true;
  return !!(slot.detail && r && r.view===slot.view && r.density>=wanted.density*.99 &&
    r.x<=wanted.x+.5 && r.y<=wanted.y+.5 && r.x+r.width>=wanted.x+wanted.width-.5 && r.y+r.height>=wanted.y+wanted.height-.5);
}
async function sharpenPages(){
  if(readerBusy())return;
  const job=++qualityVersion,version=renderVersion;
  qualityTask?.cancel();
  for(const slot of SLOTS){
    if(!slot.page || !slot.view || detailCoversViewport(slot))continue;
    const view=slot.view,page=await PageStore.ensurePDF(view);
    if(job!==qualityVersion || version!==renderVersion || readerBusy())return;
    const region=visibleRegion(slot);if(!region)continue;
    const {x,y,width,height,density}=region;
    const scale=parseFloat(slot.wrap.style.width)/page.getViewport({scale:1}).width;
    const canvas=document.createElement('canvas');canvas.className='page-detail';
    canvas.width=Math.ceil(width*density);canvas.height=Math.ceil(height*density);
    canvas.style.cssText=`left:${x}px;top:${y}px;width:${width}px;height:${height}px`;
    try{
      const task=qualityTask=page.render({canvasContext:canvas.getContext('2d',{alpha:false}),viewport:page.getViewport({scale}),
        transform:[density,0,0,density,-x*density,-y*density]});
      task.onContinue=resume=>requestAnimationFrame(()=>{
        if(job!==qualityVersion || version!==renderVersion || readerBusy())task.cancel();else resume();
      });
      await task.promise;
      if(job!==qualityVersion || version!==renderVersion || slot.view!==view || readerBusy())return;
      qualityTask=null;clearDetail(slot);slot.detail=canvas;slot.detailRegion={...region,view};
      slot.wrap.insertBefore(canvas,slot.text);
    }finally{if(!canvas.isConnected){canvas.width=0;canvas.height=0;}}
  }
}

$('#stage').addEventListener('touchstart',e=>{
  if(!R.doc) return;
  stageRevealAnim?.cancel();stageRevealAnim=null;
  settleSwipe();stopMotion();stopSharpen();
  if(live?.pointerType==='touch' && e.touches.length===2) cancelInk();
  if(live || erasing){e.preventDefault();return;}
  if(e.touches.length===2){
    e.preventDefault();
    const [a,b]=e.touches,rect=$('#stage').getBoundingClientRect();
    const x=(a.clientX+b.clientX)/2,y=(a.clientY+b.clientY)/2;
    pinch={d0:Math.max(1,touchDist(a,b)),zoom0:R.zoom,left:rect.left,top:rect.top,
      anchor:{x:(x-rect.left-camera.x)/R.zoom,y:(y-rect.top-camera.y)/R.zoom}};
    window.getSelection().removeAllRanges();hidePops();
  }else if(e.touches.length===1 && !pinch){
    if(e.target?.closest?.('.note-page-editor') && document.activeElement===e.target) return;
    beginPan(e.touches[0]);
  }
},{passive:false});
$('#stage').addEventListener('touchmove',e=>{
  if(live || erasing){e.preventDefault();return;}
  if(pinch && e.touches.length===2){
    e.preventDefault();const [a,b]=e.touches;
    R.zoom=clamp(pinch.zoom0*touchDist(a,b)/pinch.d0,MIN_ZOOM,MAX_ZOOM);
    camera.x=(a.clientX+b.clientX)/2-pinch.left-pinch.anchor.x*R.zoom;
    camera.y=(a.clientY+b.clientY)/2-pinch.top-pinch.anchor.y*R.zoom;
    paintCamera();
  }else if(pan && e.touches.length===1){
    const t=e.touches[0];if(t.identifier!==pan.id) return;
    if(!window.getSelection().isCollapsed) return;
    const totalX=t.clientX-pan.startX,totalY=t.clientY-pan.startY;
    if(!pan.axis){
      if(Math.hypot(totalX,totalY)<8) return;
      pan.axis=Math.abs(totalX)>Math.abs(totalY)*1.25?'x':'y';
    }
    e.preventDefault();hidePops();
    const now=performance.now(),dt=Math.max(8,now-pan.time),dx=t.clientX-pan.x,dy=t.clientY-pan.y;
    pan.vx=dx/dt;pan.vy=dy/dt;pan.time=now;pan.x=t.clientX;pan.y=t.clientY;pan.moved=true;
    if(pan.axis==='x'){
      // Horizontal gestures turn pages at every zoom. They never alter camera.x.
      if(!pan.fromPinch){
        const dir=totalX<0?1:-1,canTurn=computePages(adjacentPage(dir, R.page))[0]!==R.page;
        swipeOffset=canTurn ? Math.sign(totalX)*Math.min(Math.abs(totalX)*0.85, 140) : Math.tanh(totalX/180)*24;
      }
    }else verticalMove(dy,pan.bounds);
    paintCamera();
  }
},{passive:false});
for(const type of ['touchend','touchcancel']) $('#stage').addEventListener(type,e=>{
  const wasPinch=!!pinch;
  if(pinch && e.touches.length<2){
    pinch=null;cancelAnimationFrame(zoomFrame);zoomFrame=0;layoutZoom();scheduleSharpen();
    // Continue dragging with the remaining finger without jumping.
    if(e.touches.length===1 && type!=='touchcancel') beginPan(e.touches[0],true);
  }
  if(!e.touches.length){
    const p=pan;pan=null;
    if(p?.axis==='x'){
      cancelAnimationFrame(zoomFrame);zoomFrame=0;
      const dx=p.x-p.startX,dy=p.y-p.startY;
      const flick=Math.abs(dx)>20 && Math.abs(p.vx)>.35 && performance.now()-p.time<120;
      if(!p.fromPinch && !wasPinch && type!=='touchcancel' && Math.abs(dx)>Math.abs(dy)*1.25 && (Math.abs(dx)>45 || flick)) stepPage(dx<0?1:-1);
      else settleSwipe();
    }else if(!wasPinch && p?.moved && type!=='touchcancel') coast(p);
    scheduleSharpen();
  }
},{passive:true});
let gestureZoom = null;
document.addEventListener('gesturestart', e => {
  if ($('#reader').classList.contains('is-active')) e.preventDefault();
}, { passive: false });
$('#stage').addEventListener('gesturestart', e => {
  if (!R.doc) return;
  e.preventDefault();
  stopMotion(); stopSharpen();
  const rect = $('#stage').getBoundingClientRect();
  const x = (Number.isFinite(e.clientX) && e.clientX > 0 ? e.clientX : rect.left + rect.width / 2) - rect.left;
  const y = (Number.isFinite(e.clientY) && e.clientY > 0 ? e.clientY : rect.top + rect.height / 2) - rect.top;
  gestureZoom = { zoom0: R.zoom, x, y, ax: (x - camera.x) / R.zoom, ay: (y - camera.y) / R.zoom };
}, { passive: false });
$('#stage').addEventListener('gesturechange', e => {
  if (!R.doc || !gestureZoom) return;
  e.preventDefault();
  stopMotion(); stopSharpen(); wheelBusyUntil = performance.now() + 220;
  const prevZoom = R.zoom;
  R.zoom = clamp(gestureZoom.zoom0 * (e.scale || 1), MIN_ZOOM, MAX_ZOOM);
  camera.x = gestureZoom.x - gestureZoom.ax * R.zoom;
  camera.y = gestureZoom.y - gestureZoom.ay * R.zoom;
  if (R.zoom < prevZoom) clampWheelCamera(true);
  paintCamera();
}, { passive: false });
for (const type of ['gestureend', 'gesturecancel']){
  $('#stage').addEventListener(type, e => {
    if (!gestureZoom) return;
    e.preventDefault();
    gestureZoom = null;
    cancelAnimationFrame(zoomFrame); zoomFrame = 0;
    layoutZoom(); scheduleSharpen();
  }, { passive: false });
}
$('#stage').addEventListener('wheel',e=>{
  if(!R.doc || live) return;
  e.preventDefault();stopMotion();stopSharpen();wheelBusyUntil=performance.now()+220;
  const unit=e.deltaMode===1?16:e.deltaMode===2?$('#stage').clientHeight:1;
  if(e.ctrlKey || e.metaKey){
    const rect=$('#stage').getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;
    const ax=(x-camera.x)/R.zoom,ay=(y-camera.y)/R.zoom;
    const prevZoom=R.zoom;
    const step=clamp(-e.deltaY*unit*0.008,-0.35,0.35);
    R.zoom=clamp(R.zoom*Math.exp(step),MIN_ZOOM,MAX_ZOOM);
    camera.x=x-ax*R.zoom;camera.y=y-ay*R.zoom;
    if(R.zoom<prevZoom) clampWheelCamera(true);
  }else{
    const b=spreadPanBounds();
    const dx=e.deltaX*unit,dy=e.deltaY*unit;
    const canPanX=b.sw>b.stageW+4;
    if(!canPanX && Math.abs(dx)>Math.abs(dy)*1.25){
      clearTimeout(wheelEnd);wheelEnd=setTimeout(()=>{wheelSwipe=0;wheelTurned=false;},220);
      wheelSwipe+=dx;
      if(!wheelTurned && Math.abs(wheelSwipe)>90){wheelTurned=true;stepPage(wheelSwipe>0?1:-1);}
    }else{
      if(canPanX) camera.x=clamp(camera.x-dx,b.minX,b.maxX);
      verticalMove(-dy,{min:b.minY,max:b.maxY});
    }
  }
  paintCamera();scheduleSharpen();
},{passive:false});

let rs;
window.addEventListener('resize', () => {
  if (!R.doc) return;
  stopSharpen();
  clearTimeout(rs);rs=setTimeout(()=>{PageStore.clear();renderSpread(R.page,true);},200);
});

/* trascina i PDF sulla finestra (Mac) */
['dragover','drop'].forEach(ev => document.addEventListener(ev, e => e.preventDefault()));
document.addEventListener('drop', e => {
  if (e.dataTransfer?.files?.length) { show('library'); addFiles([...e.dataTransfer.files]); }
});

document.addEventListener('visibilitychange',()=>{if(document.hidden) stopSharpen();else scheduleSharpen();});
syncInkColorSelection();
setTool('testo');
let splashDismissed = false;
const splashStart = performance.now();
function dismissSplash(){
  if (splashDismissed) return;
  splashDismissed = true;
  const splash = $('#app-splash');
  if (!splash) return;
  splash.classList.add('is-done');
  setTimeout(() => splash.remove(), 260);
  if (!prefersReducedMotion() && typeof Element.prototype.animate === 'function' && $('#library').classList.contains('is-active')) {
    const cards = [...document.querySelectorAll('#catalog-grid .card, #grid .card')].slice(0, 18);
    cards.forEach((c, i) => c.animate(
      [{ opacity: 0, transform: 'translate3d(0,14px,0) scale(.97)' }, { opacity: 1, transform: 'translate3d(0,0,0) scale(1)' }],
      { duration: 320, delay: Math.min(i * 20, 200), easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' }
    ));
  }
}
function waitForShelfCovers(timeoutMs = 3200){
  const imgs = [...document.querySelectorAll('#catalog-grid img, #grid img')];
  if (!imgs.length) return Promise.resolve();
  const ready = imgs.map(img => {
    const done = img.complete
      ? Promise.resolve()
      : new Promise(resolve => {
          img.addEventListener('load', resolve, { once: true });
          img.addEventListener('error', resolve, { once: true });
        });
    return done.then(() => img.decode?.().catch(() => {}));
  });
  return Promise.race([
    Promise.allSettled(ready),
    new Promise(resolve => setTimeout(resolve, timeoutMs))
  ]);
}
const showWhatsNewIfNeeded = (() => {
  const sheet = $('#whats-new'), closeBtn = $('#wn-close');
  const SEEN_BUILD_KEY = 'scaffale.seenBuild';
  let seenTimer = 0, waitingVisibility = false;
  const markSeen = () => {
    clearTimeout(seenTimer);
    try { localStorage.setItem(SEEN_BUILD_KEY, BUILD_INFO.id); } catch {}
  };
  const closeWhatsNew = () => {
    if (!sheet) return;
    markSeen();
    sheet.classList.remove('is-on');
    sheet.hidden = true;
  };
  if (sheet && closeBtn) {
    closeBtn.onclick = closeWhatsNew;
    sheet.onclick = e => { if (e.target === sheet) closeWhatsNew(); };
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && sheet.classList.contains('is-on')) closeWhatsNew();
    });
  }
  const attempt = () => {
    if (!sheet || !closeBtn) return;
    const isProdBuild = BUILD_INFO.id && !/^__BUILD_.+__$/.test(BUILD_INFO.id);
    if (!isProdBuild || !$('#library').classList.contains('is-active')) return;
    let alreadySeen = false;
    try { alreadySeen = localStorage.getItem(SEEN_BUILD_KEY) === BUILD_INFO.id; } catch { return; }
    if (alreadySeen) return;
    if (document.visibilityState !== 'visible') {
      if (!waitingVisibility) {
        waitingVisibility = true;
        document.addEventListener('visibilitychange', () => { waitingVisibility = false; attempt(); }, { once: true });
      }
      return;
    }
    sheet.removeAttribute('hidden');
    sheet.hidden = false;
    sheet.classList.add('is-on');
    clearTimeout(seenTimer);
    seenTimer = setTimeout(() => {
      if (document.visibilityState === 'visible' && sheet.classList.contains('is-on')) markSeen();
    }, 1200);
  };
  return attempt;
})();
(async () => {
  try {
    await loadLibrary();
    await waitForShelfCovers(3200);
    const minWait = 420 - (performance.now() - splashStart);
    if (!splashDismissed && minWait > 0) await new Promise(r => setTimeout(r, minWait));
  } catch {
    toast('Impossibile caricare la libreria');
  } finally {
    dismissSplash();
    showWhatsNewIfNeeded();
  }
})();
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false, reloadPending = false, registration = null;
  const setUpdateStatus = () => {};
  const isSafeToUpdate=()=>document.visibilityState==='visible' &&
    $('#library').classList.contains('is-active') &&
    !$('#reader').classList.contains('is-active') &&
    !document.querySelector('.sheet.is-on') &&
    !document.querySelector('.pop.is-on') &&
    !$('#panel').classList.contains('is-on') &&
    !importing && !openingBook && !R.book && !R.doc && !live && !erasing &&
    pendingStorageWrites===0 && pendingOfflineOperations===0;
  function applyWaitingUpdate(){
    if(registration?.waiting){
      setUpdateStatus('Aggiornamento pronto');
      if(isSafeToUpdate())registration.waiting.postMessage({type:'SKIP_WAITING'});
    }
  }
  function reloadWhenSafe(){
    if(reloadPending && !reloading && isSafeToUpdate()){
      reloading=true;
      location.reload();
    }
  }
  function checkForUpdates(){
    if(document.visibilityState!=='visible')return;
    registration?.update().catch(error=>console.warn('Controllo aggiornamenti non riuscito:',error));
    applyWaitingUpdate();
  }
  function watchInstallingWorker(){
    const worker=registration?.installing;
    if(!worker)return;
    worker.addEventListener('statechange',()=>{
      if(worker.state==='installed' && navigator.serviceWorker.controller){
        setUpdateStatus('Aggiornamento pronto');
        applyWaitingUpdate();
      }else if(worker.state==='redundant')setUpdateStatus('Aggiornamento non riuscito · versione precedente attiva');
    });
  }
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloadPending=true;
    setUpdateStatus('Aggiornamento installato · riavvio in attesa');
    reloadWhenSafe();
  });
  navigator.serviceWorker.register(new URL('sw.js',document.baseURI),{updateViaCache:'none'}).then(reg=>{
    registration=reg;
    setUpdateStatus('Versione installata');
    reg.addEventListener('updatefound',()=>{
      setUpdateStatus('Aggiornamento in download');
      watchInstallingWorker();
    });
    watchInstallingWorker();
    checkForUpdates();
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden){ checkForUpdates(); showWhatsNewIfNeeded(); }
      reloadWhenSafe();
    });
    window.addEventListener('pageshow', () => { checkForUpdates(); reloadWhenSafe(); showWhatsNewIfNeeded(); });
    window.addEventListener('scaffale:idle-check', () => { applyWaitingUpdate(); reloadWhenSafe(); showWhatsNewIfNeeded(); });
    window.addEventListener('focus',checkForUpdates);
    setInterval(checkForUpdates,60*60*1000);
    setInterval(()=>{if(registration?.waiting || reloadPending){applyWaitingUpdate();reloadWhenSafe();}},3000);
  }).catch(error=>console.error('Registrazione Service Worker non riuscita:',error));
}
