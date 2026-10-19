/* ==========================================================================
   Fullscreen iPod OS & Cover Flow Controller for Scaffale
   - Fullscreen authentic iPod OS interface without device frame or wheel
   - Classic metallic status bar with battery and play icon
   - Split-screen menu with Apple blue highlight and artwork preview
   - 3D Cover Flow with gestures, trackpad/wheel, keyboard, and sound
   ========================================================================== */

(function () {
  'use strict';

  /* ─── State ─── */
  let active = false;
  let inCoverflow = false;
  let menuIdx = 0;
  const menuItems = [
    { id: 'scaffale', title: 'Scaffale', sub: '12 libri inclusi' },
    { id: 'pdf', title: 'File PDF', sub: 'Documenti personali' },
    { id: 'exit', title: 'Chiudi iPod', sub: 'Torna alla libreria classica' }
  ];
  let coverItems = [];
  let cfIdx = 0;
  let currentMode = 'scaffale'; // 'scaffale' | 'pdf'

  /* ─── Web Audio API Mechanical Click Feedback ─── */
  let audioCtx = null;
  function getAudioContext() {
    if (!audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) audioCtx = new AudioContext();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTickSound() {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(2200, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(350, ctx.currentTime + 0.005);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1900, ctx.currentTime);
      filter.Q.setValueAtTime(3, ctx.currentTime);

      gain.gain.setValueAtTime(0.07, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.006);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      osc.stop(ctx.currentTime + 0.007);
    } catch (_) {}
  }

  function hapticTick() {
    if (navigator.vibrate) {
      try { navigator.vibrate(6); } catch (_) {}
    }
  }

  /* ─── Build Fullscreen iPod DOM ─── */
  function buildDOM() {
    if (document.getElementById('ipod-overlay')) return;

    const overlay = document.createElement('div');
    overlay.id = 'ipod-overlay';
    overlay.innerHTML = `
      <!-- Classic iPod OS Metallic Status Bar -->
      <div class="ipod-os-statusbar">
        <div class="ipod-os-left">
          <button class="ipod-back-btn" id="ipod-back-btn">
            <span>‹ Menu</span>
          </button>
          <span class="ipod-play-sym" id="ipod-play-sym">▶</span>
        </div>
        <div class="ipod-os-title" id="ipod-os-title">Scaffale</div>
        <div class="ipod-os-right">
          <div class="ipod-os-battery" title="Batteria">
            <span class="ipod-os-battery-fill"></span>
          </div>
          <button class="ipod-os-close" id="ipod-os-close" aria-label="Chiudi iPod">
            Chiudi &times;
          </button>
        </div>
      </div>

      <!-- Screen 1: Split Menu View -->
      <div class="ipod-split-view" id="ipod-split-view">
        <div class="ipod-list-pane">
          <div class="ipod-menu-heading">Menu Principale</div>
          <div id="ipod-rows-container"></div>
        </div>
        <div class="ipod-preview-pane">
          <div class="ipod-preview-box">
            <div class="ipod-preview-card" id="ipod-preview-card"></div>
            <div class="ipod-preview-reflection" id="ipod-preview-reflection"></div>
          </div>
        </div>
      </div>

      <!-- Screen 2: Fullscreen Cover Flow View -->
      <div class="ipod-flow-view" id="ipod-flow-view">
        <div class="ipod-flow-stage" id="ipod-flow-stage">
          <div class="ipod-flow-track" id="ipod-flow-track"></div>
          <div class="ipod-empty-state" id="ipod-empty-state">
            <h3>Nessun PDF personale</h3>
            <p>Carica documenti PDF per sfogliarli in Cover Flow.</p>
            <button class="ipod-open-pill" id="ipod-add-pdf-btn">Aggiungi PDF</button>
          </div>
        </div>

        <div class="ipod-flow-bottom">
          <div class="ipod-book-title" id="ipod-book-title">Titolo libro</div>
          <div class="ipod-book-meta" id="ipod-book-meta">
            <span class="ipod-book-badge" id="ipod-book-subject">Materia</span>
            <span id="ipod-book-detail">· 1 di 12</span>
          </div>
          <button class="ipod-open-pill" id="ipod-open-pill">
            <span>Apri libro</span> ↗
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    bindEvents();
  }

  /* ─── Event Binding ─── */
  function bindEvents() {
    const overlay = document.getElementById('ipod-overlay');
    const closeBtn = document.getElementById('ipod-os-close');
    const backBtn = document.getElementById('ipod-back-btn');
    const openBtn = document.getElementById('ipod-open-pill');
    const stage = document.getElementById('ipod-flow-stage');
    const addPdfBtn = document.getElementById('ipod-add-pdf-btn');

    closeBtn.onclick = deactivate;
    backBtn.onclick = () => {
      playTickSound();
      hapticTick();
      goToMenu();
    };

    openBtn.onclick = openCurrentBook;

    if (addPdfBtn) {
      addPdfBtn.onclick = () => {
        deactivate();
        const fi = document.getElementById('file-input');
        if (fi) fi.click();
      };
    }

    // Touch & Mouse Drag on 3D Stage
    let isDragging = false;
    let startX = 0;
    let accumX = 0;

    function onPointerDown(e) {
      if (e.target.closest('button')) return;
      isDragging = true;
      startX = e.clientX || (e.touches && e.touches[0].clientX) || 0;
      accumX = 0;
      getAudioContext();
    }

    function onPointerMove(e) {
      if (!isDragging) return;
      const currentX = e.clientX || (e.touches && e.touches[0].clientX) || 0;
      const deltaX = currentX - startX;
      startX = currentX;
      accumX += deltaX;

      const threshold = 35;
      if (Math.abs(accumX) >= threshold) {
        const step = accumX > 0 ? -1 : 1;
        navigate(step);
        playTickSound();
        hapticTick();
        accumX = 0;
      }
    }

    function onPointerUp() {
      isDragging = false;
      accumX = 0;
    }

    stage.addEventListener('mousedown', onPointerDown);
    stage.addEventListener('touchstart', onPointerDown, { passive: true });
    window.addEventListener('mousemove', onPointerMove);
    window.addEventListener('touchmove', onPointerMove, { passive: true });
    window.addEventListener('mouseup', onPointerUp);
    window.addEventListener('touchend', onPointerUp, { passive: true });

    // Trackpad / Mouse Wheel Scroll
    overlay.addEventListener('wheel', e => {
      if (!inCoverflow) return;
      e.preventDefault();
      const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(delta) > 12) {
        navigate(delta > 0 ? 1 : -1);
        playTickSound();
        hapticTick();
      }
    }, { passive: false });

    // Keyboard support
    window.addEventListener('keydown', e => {
      if (!active) return;
      if (e.key === 'Escape') {
        if (inCoverflow) goToMenu();
        else deactivate();
        playTickSound();
      } else if (!inCoverflow) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          menuIdx = Math.min(menuItems.length - 1, menuIdx + 1);
          renderMenu();
          playTickSound();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          menuIdx = Math.max(0, menuIdx - 1);
          renderMenu();
          playTickSound();
        } else if (e.key === 'Enter') {
          e.preventDefault();
          selectMenuItem(menuIdx);
        }
      } else {
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
          e.preventDefault();
          navigate(1);
          playTickSound();
          hapticTick();
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
          e.preventDefault();
          navigate(-1);
          playTickSound();
          hapticTick();
        } else if (e.key === 'Enter') {
          e.preventDefault();
          openCurrentBook();
        }
      }
    });
  }

  /* ─── Menu Navigation ─── */
  function renderMenu() {
    const container = document.getElementById('ipod-rows-container');
    container.innerHTML = '';

    menuItems.forEach((item, i) => {
      const row = document.createElement('div');
      row.className = 'ipod-row' + (i === menuIdx ? ' is-selected' : '');
      row.innerHTML = `
        <div>
          <div>${item.title}</div>
          <div class="ipod-row-sub">${item.sub}</div>
        </div>
        <span class="ipod-row-arrow">›</span>
      `;

      row.onmouseenter = () => {
        if (menuIdx !== i) {
          menuIdx = i;
          renderMenu();
          playTickSound();
        }
      };

      row.onclick = () => {
        selectMenuItem(i);
      };

      container.appendChild(row);
    });

    updatePreview();
  }

  function selectMenuItem(idx) {
    const item = menuItems[idx];
    playTickSound();
    hapticTick();
    if (item.id === 'scaffale') {
      enterCoverflow('scaffale');
    } else if (item.id === 'pdf') {
      enterCoverflow('pdf');
    } else if (item.id === 'exit') {
      deactivate();
    }
  }

  function updatePreview() {
    const card = document.getElementById('ipod-preview-card');
    const refl = document.getElementById('ipod-preview-reflection');
    card.innerHTML = '';
    refl.innerHTML = '';

    const booksSource = (typeof includedBooks !== 'undefined' && includedBooks.length)
      ? includedBooks
      : (typeof books !== 'undefined' ? books : []);

    const selected = menuItems[menuIdx];
    let book = null;

    if (selected.id === 'scaffale' && booksSource.length) {
      book = booksSource[0];
    } else if (selected.id === 'pdf' && typeof books !== 'undefined' && books.length) {
      book = books[0];
    }

    if (book && (book.coverUrl || book.cover)) {
      const img = new Image();
      img.src = book.coverUrl || (book.cover ? URL.createObjectURL(book.cover instanceof ArrayBuffer ? new Blob([book.cover], { type: 'image/jpeg' }) : book.cover) : '');
      img.alt = book.title;
      card.appendChild(img);
      refl.appendChild(img.cloneNode(true));
    } else {
      const fb = document.createElement('div');
      fb.className = 'ipod-cover-fallback';
      fb.innerHTML = `<div>${selected.title}</div><span>Cover Flow</span>`;
      card.appendChild(fb);
      refl.appendChild(fb.cloneNode(true));
    }
  }

  function goToMenu() {
    inCoverflow = false;
    document.getElementById('ipod-flow-view').classList.remove('is-active');
    document.getElementById('ipod-split-view').classList.remove('is-hidden');
    document.getElementById('ipod-back-btn').classList.remove('is-visible');
    document.getElementById('ipod-os-title').textContent = 'Scaffale';
    renderMenu();
  }

  /* ─── Cover Flow View ─── */
  function enterCoverflow(mode) {
    currentMode = mode;
    inCoverflow = true;

    const source = mode === 'scaffale'
      ? (typeof includedBooks !== 'undefined' ? includedBooks : [])
      : (typeof books !== 'undefined' ? books : []);

    coverItems = source.slice();
    cfIdx = 0;

    document.getElementById('ipod-split-view').classList.add('is-hidden');
    document.getElementById('ipod-flow-view').classList.add('is-active');
    document.getElementById('ipod-back-btn').classList.add('is-visible');
    document.getElementById('ipod-os-title').textContent = mode === 'scaffale' ? 'Scaffale' : 'File PDF';

    const track = document.getElementById('ipod-flow-track');
    const emptyState = document.getElementById('ipod-empty-state');
    const openBtn = document.getElementById('ipod-open-pill');

    if (!coverItems.length) {
      track.style.display = 'none';
      emptyState.classList.add('is-on');
      openBtn.style.display = 'none';
      document.getElementById('ipod-book-title').textContent = 'Nessun file PDF disponibile';
      document.getElementById('ipod-book-meta').innerHTML = '';
      return;
    }

    track.style.display = 'flex';
    emptyState.classList.remove('is-on');
    openBtn.style.display = 'inline-flex';

    buildCoverflowItems();
    renderCoverflow();
  }

  function buildCoverflowItems() {
    const track = document.getElementById('ipod-flow-track');
    track.innerHTML = '';

    coverItems.forEach((b, i) => {
      const item = document.createElement('div');
      item.className = 'ipod-cover-item';
      item.dataset.index = i;

      const card = document.createElement('div');
      card.className = 'ipod-cover-card';

      if (b.coverUrl || b.cover) {
        const img = document.createElement('img');
        const isLocal = !!b.cover;
        img.src = isLocal
          ? URL.createObjectURL(b.cover instanceof ArrayBuffer ? new Blob([b.cover], { type: 'image/jpeg' }) : b.cover)
          : b.coverUrl;
        img.alt = b.title;
        img.loading = 'eager';
        img.onerror = () => {
          card.innerHTML = '';
          const fb = document.createElement('div');
          fb.className = 'ipod-cover-fallback';
          fb.innerHTML = `<div>${b.title}</div><span>${b.subject || 'PDF'}</span>`;
          card.appendChild(fb);
          const refCard = reflection.querySelector('.ipod-cover-card');
          if (refCard) {
            refCard.innerHTML = '';
            refCard.appendChild(fb.cloneNode(true));
          }
        };
        card.appendChild(img);
      } else {
        const fb = document.createElement('div');
        fb.className = 'ipod-cover-fallback';
        fb.innerHTML = `<div>${b.title}</div><span>${b.subject || 'PDF'}</span>`;
        card.appendChild(fb);
      }

      item.appendChild(card);

      // Mirror reflection below
      const reflection = document.createElement('div');
      reflection.className = 'ipod-cover-reflection';
      reflection.appendChild(card.cloneNode(true));
      item.appendChild(reflection);

      // Direct cover click
      item.onclick = () => {
        const clickedIdx = parseInt(item.dataset.index, 10);
        if (clickedIdx === cfIdx) {
          openCurrentBook();
        } else {
          cfIdx = clickedIdx;
          renderCoverflow();
          playTickSound();
          hapticTick();
        }
      };

      track.appendChild(item);
    });
  }

  function renderCoverflow() {
    const items = document.querySelectorAll('#ipod-flow-track .ipod-cover-item');
    const total = coverItems.length;

    const vpWidth = window.innerWidth;
    const stepX = vpWidth < 600 ? 54 : (vpWidth < 1000 ? 75 : 95);
    const centerOffset = vpWidth < 600 ? 80 : 130;

    items.forEach((item, i) => {
      const offset = i - cfIdx;
      let tx = 0, ry = 0, tz = 0, scale = 1, op = 1;
      let zIndex = 100 - Math.abs(offset);

      if (offset === 0) {
        // Active Center Cover
        item.classList.add('is-active-cover');
        tx = 0;
        ry = 0;
        tz = 75;
        scale = 1.07;
        op = 1;
        zIndex = 300;
      } else if (offset < 0) {
        // Cascading to the Left
        item.classList.remove('is-active-cover');
        tx = offset * stepX - centerOffset;
        ry = 65;
        tz = -40;
        scale = 0.95;
        op = Math.max(0, 1 + offset * 0.14);
      } else {
        // Cascading to the Right
        item.classList.remove('is-active-cover');
        tx = offset * stepX + centerOffset;
        ry = -65;
        tz = -40;
        scale = 0.95;
        op = Math.max(0, 1 - offset * 0.14);
      }

      item.style.transform = `translateX(${tx}px) rotateY(${ry}deg) translateZ(${tz}px) scale(${scale})`;
      item.style.opacity = Math.abs(offset) > 7 ? 0 : op;
      item.style.zIndex = zIndex;
      item.style.pointerEvents = Math.abs(offset) > 4 ? 'none' : 'auto';
    });

    // Update bottom meta
    const current = coverItems[cfIdx];
    const titleEl = document.getElementById('ipod-book-title');
    const subjectEl = document.getElementById('ipod-book-subject');
    const detailEl = document.getElementById('ipod-book-detail');

    if (current) {
      titleEl.textContent = current.title;
      subjectEl.textContent = current.subject || 'PDF';
      const pages = current.pages ? `${current.pages} pag.` : '';
      detailEl.textContent = `· ${pages ? `${pages} · ` : ''}${cfIdx + 1} di ${total}`;
    }
  }

  function navigate(dir) {
    if (!coverItems.length) return;
    const nextIdx = Math.max(0, Math.min(coverItems.length - 1, cfIdx + dir));
    if (nextIdx !== cfIdx) {
      cfIdx = nextIdx;
      renderCoverflow();
    }
  }

  function openCurrentBook() {
    const b = coverItems[cfIdx];
    if (b && typeof openBook === 'function') {
      deactivate();
      openBook(b.id);
    }
  }

  /* ─── Mode Activation & Deactivation ─── */
  function activate() {
    if (active) return;
    active = true;
    buildDOM();
    getAudioContext();

    goToMenu();
    const overlay = document.getElementById('ipod-overlay');
    overlay.classList.add('is-active');

    playTickSound();
    hapticTick();
  }

  function deactivate() {
    if (!active) return;
    active = false;
    const overlay = document.getElementById('ipod-overlay');
    if (overlay) {
      overlay.classList.remove('is-active');
    }
  }

  /* ─── Secret Triggers in Scaffale UI ─── */
  function setupActivationTriggers() {
    const title = document.querySelector('.lib-head h1');
    if (!title) return;

    // 1. Long-press (1.2s) on "Scaffale" or its icon
    let pressTimer = null;
    let didTrigger = false;

    function startPress() {
      didTrigger = false;
      title.classList.add('is-activating');
      pressTimer = setTimeout(() => {
        didTrigger = true;
        title.classList.remove('is-activating');
        activate();
      }, 1200);
    }

    function cancelPress() {
      clearTimeout(pressTimer);
      title.classList.remove('is-activating');
    }

    title.addEventListener('mousedown', startPress);
    title.addEventListener('touchstart', startPress, { passive: true });
    window.addEventListener('mouseup', cancelPress);
    window.addEventListener('touchend', cancelPress, { passive: true });
    window.addEventListener('touchcancel', cancelPress, { passive: true });

    // 2. Triple-tap on book icon (left 50px)
    let tapCount = 0;
    let tapTimer = null;

    title.addEventListener('click', e => {
      if (didTrigger) return;
      const rect = title.getBoundingClientRect();
      if (e.clientX - rect.left < 50) {
        tapCount++;
        clearTimeout(tapTimer);
        if (tapCount >= 3) {
          tapCount = 0;
          activate();
        } else {
          tapTimer = setTimeout(() => { tapCount = 0; }, 800);
        }
      }
    });

    // 3. Desktop Keyboard Shortcut: Key 'i' or 'c'
    window.addEventListener('keydown', e => {
      if (active) return;
      if ((e.key === 'i' || e.key === 'I' || e.key === 'c' || e.key === 'C') &&
          !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
        activate();
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setupActivationTriggers);
  } else {
    setupActivationTriggers();
  }

  // Global exposure
  window.iPodMode = { activate, deactivate };
})();
