/* ==========================================================================
   iPod Classic — Cover Flow Controller for Scaffale
   - Easter egg activated by long-pressing (1.2s) or triple-tapping "Scaffale"
   - Replicates authentic Apple iPod Classic OS and Cover Flow
   - Synthetic Web Audio mechanical click sound
   - Full keyboard, touch, mouse wheel and circular scrub support
   ========================================================================== */

(function () {
  'use strict';

  /* ─── State ─── */
  let active = false;
  let inCoverflow = false;
  let menuIdx = 0;
  const menuItems = [
    { id: 'scaffale', label: 'Scaffale' },
    { id: 'pdf', label: 'File PDF' },
    { id: 'exit', label: 'Chiudi iPod' }
  ];
  let coverItems = [];
  let cfIdx = 0;
  let currentMode = 'scaffale'; // 'scaffale' | 'pdf'

  /* ─── Synthetic iPod Click Audio (Web Audio API) ─── */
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

  function playClickSound() {
    try {
      const ctx = getAudioContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();

      // Sharp, muffled high-frequency click (~2.2kHz pulse decaying in 4ms)
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(2200, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(400, ctx.currentTime + 0.005);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1800, ctx.currentTime);
      filter.Q.setValueAtTime(3, ctx.currentTime);

      gain.gain.setValueAtTime(0.08, ctx.currentTime);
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
      try { navigator.vibrate(8); } catch (_) {}
    }
  }

  /* ─── DOM Construction ─── */
  function buildDOM() {
    if (document.getElementById('ipod-overlay')) return;

    const overlay = document.createElement('div');
    overlay.id = 'ipod-overlay';
    overlay.innerHTML = `
      <div class="ipod-exit-bar">
        <span class="ipod-badge">iPod Classic · Scaffale Edition</span>
        <button class="ipod-close-btn" id="ipod-close-btn" aria-label="Chiudi iPod">
          <span>Chiudi</span> &times;
        </button>
      </div>

      <div class="ipod-body" id="ipod-body">
        <!-- LCD Display -->
        <div class="ipod-screen">
          <div class="ipod-status">
            <div class="ipod-status-left">
              <span class="ipod-play-icon" id="ipod-play-icon">▶</span>
              <span class="ipod-status-title" id="ipod-screen-title">Scaffale</span>
            </div>
            <div class="ipod-battery">
              <div class="ipod-battery-icon">
                <span class="ipod-battery-fill"></span>
              </div>
            </div>
          </div>

          <!-- Split Menu View -->
          <div class="ipod-menu-view" id="ipod-menu-view">
            <div class="ipod-menu-list" id="ipod-menu-list"></div>
            <div class="ipod-menu-preview" id="ipod-menu-preview">
              <div class="ipod-menu-preview-cover" id="ipod-menu-preview-cover"></div>
            </div>
          </div>

          <!-- Cover Flow View -->
          <div class="ipod-coverflow-view" id="ipod-coverflow-view">
            <div class="coverflow-stage" id="coverflow-stage">
              <div class="coverflow-track" id="coverflow-track"></div>
              <div class="cf-empty-msg" id="cf-empty-msg">
                <h3>Nessun PDF personale</h3>
                <p>Aggiungi PDF dalla schermata principale di Scaffale.</p>
                <button class="cf-empty-btn" id="cf-add-pdf-btn">Aggiungi PDF</button>
              </div>
            </div>
            <div class="coverflow-info">
              <div class="coverflow-title" id="cf-title">Caricamento…</div>
              <div class="coverflow-meta" id="cf-meta"></div>
            </div>
          </div>
        </div>

        <!-- Apple Click Wheel -->
        <div class="ipod-wheel" id="ipod-wheel">
          <div class="wheel-btn top" id="wb-menu">MENU</div>
          <div class="wheel-btn right" id="wb-next">▶▶|</div>
          <div class="wheel-btn bottom" id="wb-play">▶||</div>
          <div class="wheel-btn left" id="wb-prev">|◀◀</div>
          <div class="ipod-wheel-center" id="ipod-select"></div>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);
    bindEvents();
  }

  /* ─── Event Binding ─── */
  function bindEvents() {
    const overlay = document.getElementById('ipod-overlay');
    const closeBtn = document.getElementById('ipod-close-btn');
    const wheel = document.getElementById('ipod-wheel');
    const select = document.getElementById('ipod-select');
    const stage = document.getElementById('coverflow-stage');
    const addPdfBtn = document.getElementById('cf-add-pdf-btn');

    // Close actions
    closeBtn.onclick = deactivate;
    overlay.onclick = e => {
      if (e.target === overlay) deactivate();
    };

    if (addPdfBtn) {
      addPdfBtn.onclick = () => {
        deactivate();
        const fi = document.getElementById('file-input');
        if (fi) fi.click();
      };
    }

    // Wheel Quadrant Click Buttons
    document.getElementById('wb-menu').onclick = e => {
      e.stopPropagation();
      playClickSound();
      hapticTick();
      goBack();
    };
    document.getElementById('wb-next').onclick = e => {
      e.stopPropagation();
      playClickSound();
      hapticTick();
      navigate(1);
    };
    document.getElementById('wb-prev').onclick = e => {
      e.stopPropagation();
      playClickSound();
      hapticTick();
      navigate(-1);
    };
    document.getElementById('wb-play').onclick = e => {
      e.stopPropagation();
      playClickSound();
      hapticTick();
      if (inCoverflow) selectAction();
    };

    // Center Select Button
    select.onclick = e => {
      e.stopPropagation();
      playClickSound();
      hapticTick();
      selectAction();
    };

    // Circular Touch & Mouse Wheel Scrubbing
    let tracking = false;
    let wheelAngleAccum = 0;
    let lastAngle = null;

    function getAngle(clientX, clientY) {
      const rect = wheel.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      return Math.atan2(clientY - cy, clientX - cx) * (180 / Math.PI);
    }

    function onWheelStart(e) {
      if (e.target === select || select.contains(e.target)) return;
      tracking = true;
      const pt = e.touches ? e.touches[0] : e;
      lastAngle = getAngle(pt.clientX, pt.clientY);
      wheelAngleAccum = 0;
      getAudioContext();
    }

    function onWheelMove(e) {
      if (!tracking) return;
      const pt = e.touches ? e.touches[0] : e;
      const angle = getAngle(pt.clientX, pt.clientY);

      if (lastAngle !== null) {
        let diff = angle - lastAngle;
        if (diff > 180) diff -= 360;
        if (diff < -180) diff += 360;

        wheelAngleAccum += diff;
        const stepThreshold = 26; // Degrees per item step

        if (Math.abs(wheelAngleAccum) >= stepThreshold) {
          const dir = wheelAngleAccum > 0 ? 1 : -1;
          navigate(dir);
          playClickSound();
          hapticTick();
          wheelAngleAccum = 0;
        }
      }
      lastAngle = angle;
    }

    function onWheelEnd() {
      tracking = false;
      lastAngle = null;
      wheelAngleAccum = 0;
    }

    wheel.addEventListener('mousedown', onWheelStart);
    wheel.addEventListener('touchstart', onWheelStart, { passive: true });
    window.addEventListener('mousemove', onWheelMove);
    window.addEventListener('touchmove', onWheelMove, { passive: true });
    window.addEventListener('mouseup', onWheelEnd);
    window.addEventListener('touchend', onWheelEnd, { passive: true });

    // Mouse scroll wheel on iPod body
    document.getElementById('ipod-body').addEventListener('wheel', e => {
      e.preventDefault();
      const dir = e.deltaY > 0 ? 1 : -1;
      navigate(dir);
      playClickSound();
      hapticTick();
    }, { passive: false });

    // Touch Swipe directly on the Cover Flow Stage
    let stageStartX = null;
    stage.addEventListener('touchstart', e => {
      stageStartX = e.touches[0].clientX;
    }, { passive: true });

    stage.addEventListener('touchend', e => {
      if (stageStartX === null) return;
      const dx = e.changedTouches[0].clientX - stageStartX;
      stageStartX = null;
      if (Math.abs(dx) > 30) {
        navigate(dx > 0 ? -1 : 1);
        playClickSound();
        hapticTick();
      }
    }, { passive: true });

    // Keyboard support
    window.addEventListener('keydown', e => {
      if (!active) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        navigate(1);
        playClickSound();
        hapticTick();
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        navigate(-1);
        playClickSound();
        hapticTick();
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        playClickSound();
        hapticTick();
        selectAction();
      } else if (e.key === 'Escape' || e.key === 'Backspace') {
        e.preventDefault();
        playClickSound();
        hapticTick();
        goBack();
      }
    });
  }

  /* ─── Navigation Logic ─── */
  function navigate(dir) {
    if (!inCoverflow) {
      menuIdx = Math.max(0, Math.min(menuItems.length - 1, menuIdx + dir));
      renderMenu();
    } else {
      if (!coverItems.length) return;
      cfIdx = Math.max(0, Math.min(coverItems.length - 1, cfIdx + dir));
      renderCoverflow();
    }
  }

  function selectAction() {
    if (!inCoverflow) {
      const selected = menuItems[menuIdx];
      if (selected.id === 'scaffale') {
        enterCoverflow('scaffale');
      } else if (selected.id === 'pdf') {
        enterCoverflow('pdf');
      } else if (selected.id === 'exit') {
        deactivate();
      }
    } else {
      const b = coverItems[cfIdx];
      if (b && typeof openBook === 'function') {
        deactivate();
        openBook(b.id);
      }
    }
  }

  function goBack() {
    if (inCoverflow) {
      inCoverflow = false;
      document.getElementById('ipod-coverflow-view').classList.remove('is-active');
      document.getElementById('ipod-menu-view').classList.remove('is-hidden');
      document.getElementById('ipod-screen-title').textContent = 'Scaffale';
      renderMenu();
    } else {
      deactivate();
    }
  }

  /* ─── Menu Rendering ─── */
  function renderMenu() {
    const list = document.getElementById('ipod-menu-list');
    list.innerHTML = '';

    menuItems.forEach((item, i) => {
      const row = document.createElement('div');
      row.className = 'ipod-menu-item' + (i === menuIdx ? ' is-selected' : '');
      row.innerHTML = `
        <span>${item.label}</span>
        <span class="menu-arrow">›</span>
      `;
      row.onclick = () => {
        menuIdx = i;
        renderMenu();
        playClickSound();
        setTimeout(selectAction, 150);
      };
      list.appendChild(row);
    });

    // Preview in right pane
    renderMenuPreview();
  }

  function renderMenuPreview() {
    const preview = document.getElementById('ipod-menu-preview-cover');
    preview.innerHTML = '';

    const booksSource = (typeof includedBooks !== 'undefined' && includedBooks.length)
      ? includedBooks
      : (typeof books !== 'undefined' ? books : []);

    if (booksSource.length) {
      const firstBook = booksSource[0];
      const img = new Image();
      img.src = firstBook.coverUrl || (firstBook.cover ? URL.createObjectURL(firstBook.cover instanceof ArrayBuffer ? new Blob([firstBook.cover], {type:'image/jpeg'}) : firstBook.cover) : '');
      img.alt = firstBook.title || 'Cover';
      preview.appendChild(img);
    }
  }

  /* ─── Cover Flow Rendering ─── */
  function enterCoverflow(mode) {
    currentMode = mode;
    inCoverflow = true;

    const source = mode === 'scaffale'
      ? (typeof includedBooks !== 'undefined' ? includedBooks : [])
      : (typeof books !== 'undefined' ? books : []);

    coverItems = source.slice();
    cfIdx = 0;

    document.getElementById('ipod-menu-view').classList.add('is-hidden');
    document.getElementById('ipod-coverflow-view').classList.add('is-active');
    document.getElementById('ipod-screen-title').textContent = mode === 'scaffale' ? 'Libri Inclusi' : 'I Tuoi PDF';

    const track = document.getElementById('coverflow-track');
    const emptyMsg = document.getElementById('cf-empty-msg');

    if (!coverItems.length) {
      track.style.display = 'none';
      emptyMsg.classList.add('is-on');
      document.getElementById('cf-title').textContent = 'Nessun PDF';
      document.getElementById('cf-meta').innerHTML = '';
      return;
    }

    track.style.display = 'flex';
    emptyMsg.classList.remove('is-on');

    buildCoverflowItems();
    renderCoverflow();
  }

  function buildCoverflowItems() {
    const track = document.getElementById('coverflow-track');
    track.innerHTML = '';

    coverItems.forEach((b, i) => {
      const item = document.createElement('div');
      item.className = 'coverflow-item';
      item.dataset.index = i;

      // Card wrapper
      const card = document.createElement('div');
      card.className = 'cf-card';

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
          fb.className = 'cf-fallback';
          fb.innerHTML = `<div>${b.title}</div><span>${b.subject || 'PDF'}</span>`;
          card.appendChild(fb);
          const refCard = reflection.querySelector('.cf-card');
          if (refCard) {
            refCard.innerHTML = '';
            refCard.appendChild(fb.cloneNode(true));
          }
        };
        card.appendChild(img);
      } else {
        const fb = document.createElement('div');
        fb.className = 'cf-fallback';
        fb.innerHTML = `<div>${b.title}</div><span>${b.subject || 'PDF'}</span>`;
        card.appendChild(fb);
      }

      item.appendChild(card);

      // Mirror reflection below
      const reflection = document.createElement('div');
      reflection.className = 'cf-reflection';
      reflection.appendChild(card.cloneNode(true));
      item.appendChild(reflection);

      // Direct cover click
      item.onclick = () => {
        const clickedIdx = parseInt(item.dataset.index, 10);
        if (clickedIdx === cfIdx) {
          selectAction();
        } else {
          cfIdx = clickedIdx;
          renderCoverflow();
          playClickSound();
          hapticTick();
        }
      };

      track.appendChild(item);
    });
  }

  function renderCoverflow() {
    const items = document.querySelectorAll('#coverflow-track .coverflow-item');
    const total = coverItems.length;

    items.forEach((item, i) => {
      const offset = i - cfIdx;
      let tx = 0;
      let ry = 0;
      let tz = 0;
      let scale = 1;
      let op = 1;
      let zIndex = 100 - Math.abs(offset);

      if (offset === 0) {
        // Center Active Cover
        tx = 0;
        ry = 0;
        tz = 35;
        scale = 1.06;
        op = 1;
        zIndex = 200;
      } else if (offset < 0) {
        // Stack to the Left
        tx = offset * 36 - 54;
        ry = 60;
        tz = -15;
        scale = 1;
        op = Math.max(0, 1 + offset * 0.16);
      } else {
        // Stack to the Right
        tx = offset * 36 + 54;
        ry = -60;
        tz = -15;
        scale = 1;
        op = Math.max(0, 1 - offset * 0.16);
      }

      item.style.transform = `translateX(${tx}px) rotateY(${ry}deg) translateZ(${tz}px) scale(${scale})`;
      item.style.opacity = Math.abs(offset) > 5 ? 0 : op;
      item.style.zIndex = zIndex;
      item.style.pointerEvents = Math.abs(offset) > 3 ? 'none' : 'auto';
    });

    // Update info bar below
    const current = coverItems[cfIdx];
    const titleEl = document.getElementById('cf-title');
    const metaEl = document.getElementById('cf-meta');

    if (current) {
      titleEl.textContent = current.title;
      const pages = current.pages ? `${current.pages} pagine` : '';
      const subject = current.subject || 'PDF';
      metaEl.innerHTML = `
        <span class="coverflow-badge">${subject}</span>
        ${pages ? `<span>· ${pages}</span>` : ''}
        <span>· ${cfIdx + 1} di ${total}</span>
      `;
    }
  }

  /* ─── Mode Activation & Deactivation ─── */
  function activate() {
    if (active) return;
    active = true;
    buildDOM();
    getAudioContext();

    menuIdx = 0;
    inCoverflow = false;
    document.getElementById('ipod-coverflow-view').classList.remove('is-active');
    document.getElementById('ipod-menu-view').classList.remove('is-hidden');
    document.getElementById('ipod-screen-title').textContent = 'Scaffale';
    renderMenu();

    const overlay = document.getElementById('ipod-overlay');
    overlay.classList.add('is-active');

    playClickSound();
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

  /* ─── Discrete Activation Handlers (Easter Egg) ─── */
  function setupActivationTriggers() {
    const title = document.querySelector('.lib-head h1');
    if (!title) return;

    // 1. Long press (1.2s) on "Scaffale" or its book icon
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

    // 2. Triple-tap (3 clicks within 800ms) on the book icon
    let tapCount = 0;
    let tapTimer = null;

    title.addEventListener('click', e => {
      if (didTrigger) return;
      const rect = title.getBoundingClientRect();
      // Near the book icon (left 48px)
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

    // 3. Desktop Keyboard Shortcut: Key 'i' (when not typing in an input)
    window.addEventListener('keydown', e => {
      if (active) return;
      if ((e.key === 'i' || e.key === 'I') && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
        activate();
      }
    });
  }

  /* ─── Initialization ─── */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', setupActivationTriggers);
  } else {
    setupActivationTriggers();
  }

  // Global exposure for testing or explicit triggering
  window.iPodMode = { activate, deactivate };
})();
