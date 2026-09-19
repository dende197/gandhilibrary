/* Scaffale — libreria PDF personale. Tutto resta nel browser (IndexedDB). */
pdfjsLib.GlobalWorkerOptions.workerSrc =
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

const $ = s => document.querySelector(s);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const COLORS = { giallo:'#ffd83d', verde:'#5fd67f', blu:'#69b6ff', rosa:'#ff8fb4' };

/* ---------------- IndexedDB ---------------- */
const DB = (() => {
  let db;
  const open = () => new Promise((res, rej) => {
    if (db) return res(db);
    const r = indexedDB.open('scaffale', 2);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('books')) d.createObjectStore('books', { keyPath:'id' });
      if (!d.objectStoreNames.contains('marks')) {
        d.createObjectStore('marks', { keyPath:'id' }).createIndex('book', 'book');
      }
      if (!d.objectStoreNames.contains('ink')) {
        d.createObjectStore('ink', { keyPath:'id' }).createIndex('book', 'book');
      }
    };
    r.onsuccess = () => { db = r.result; res(db); };
    r.onerror = () => rej(r.error);
  });
  const tx = async (store, mode) => (await open()).transaction(store, mode).objectStore(store);
  const wrap = req => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });
  return {
    async all(store){ return wrap((await tx(store,'readonly')).getAll()); },
    async get(store, id){ return wrap((await tx(store,'readonly')).get(id)); },
    async put(store, val){ return wrap((await tx(store,'readwrite')).put(val)); },
    async del(store, id){ return wrap((await tx(store,'readwrite')).delete(id)); },
    async byBook(id, store = 'marks'){
      const s = await tx(store,'readonly');
      return wrap(s.index('book').getAll(id));
    },
    async delBook(id){
      for (const store of ['marks','ink']){
        for (const row of await DB.byBook(id, store)) await DB.del(store, row.id);
      }
      await DB.del('books', id);
    }
  };
})();

/* ---------------- Utilità UI ---------------- */
let toastT;
function toast(msg){
  const t = $('#toast'); t.textContent = msg; t.classList.add('is-on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('is-on'), 1900);
}
const show = screen => {
  $('#library').classList.toggle('is-active', screen === 'library');
  $('#reader').classList.toggle('is-active', screen === 'reader');
};

/* ---------------- Libreria ---------------- */
let books = [], sort = 'recent';

async function loadLibrary(){
  books = await DB.all('books');
  renderGrid();
}

function sortBooks(list){
  const c = [...list];
  if (sort === 'title') c.sort((a,b) => a.title.localeCompare(b.title, 'it'));
  else if (sort === 'added') c.sort((a,b) => b.added - a.added);
  else c.sort((a,b) => (b.opened || b.added) - (a.opened || a.added));
  return c;
}

function renderGrid(){
  const grid = $('#grid'); grid.innerHTML = '';
  $('#empty').classList.toggle('is-on', books.length === 0);
  grid.style.display = books.length ? 'grid' : 'none';

  for (const b of sortBooks(books)){
    const card = document.createElement('button');
    card.className = 'card';
    const pct = b.pages ? Math.round((b.page || 1) / b.pages * 100) : 0;
    const cover = document.createElement('div');
    cover.className = 'cover';
    if (b.cover){
      const img = new Image();
      img.src = URL.createObjectURL(b.cover);
      img.alt = '';
      img.onload = () => URL.revokeObjectURL(img.src);
      cover.appendChild(img);
    } else {
      const f = document.createElement('div');
      f.className = 'cover-fallback'; f.textContent = b.title;
      cover.appendChild(f);
    }
    if (pct > 1){
      const p = document.createElement('div');
      p.className = 'bar-progress';
      p.innerHTML = `<i style="width:${pct}%"></i>`;
      cover.appendChild(p);
    }
    const h = document.createElement('h3'); h.textContent = b.title;
    const sub = document.createElement('p');
    sub.textContent = b.pages ? `${b.page || 1} di ${b.pages}` : 'PDF';
    card.append(cover, h, sub);
    card.onclick = () => openBook(b.id);
    card.oncontextmenu = e => { e.preventDefault(); bookMenu(b); };
    let lp; // long press su iPad
    card.addEventListener('touchstart', () => { lp = setTimeout(() => bookMenu(b), 550); }, {passive:true});
    ['touchend','touchmove','touchcancel'].forEach(ev =>
      card.addEventListener(ev, () => clearTimeout(lp), {passive:true}));
    grid.appendChild(card);
  }
}

async function bookMenu(b){
  const a = prompt(`"${b.title}"\n\nScrivi un nuovo titolo, oppure ELIMINA per rimuovere il libro.`, b.title);
  if (a === null) return;
  if (a.trim().toUpperCase() === 'ELIMINA'){
    await DB.delBook(b.id);
    toast('Libro eliminato');
  } else if (a.trim()){
    b.title = a.trim();
    await DB.put('books', b);
    toast('Titolo aggiornato');
  }
  loadLibrary();
}

async function addFiles(files){
  for (const f of files){
    if (f.type !== 'application/pdf' && !f.name.toLowerCase().endsWith('.pdf')) continue;
    const id = uid();
    const title = f.name.replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').trim();
    const book = { id, title, file:f, cover:null, pages:0, page:1, added:Date.now(), opened:0 };
    try {
      const buf = await f.arrayBuffer();
      const doc = await pdfjsLib.getDocument({ data: buf.slice(0) }).promise;
      book.pages = doc.numPages;
      book.cover = await makeCover(doc);
    } catch { toast(`Non riesco a leggere ${f.name}`); }
    await DB.put('books', book);
  }
  await loadLibrary();
}

async function makeCover(doc){
  const page = await doc.getPage(1);
  const vp = page.getViewport({ scale: 1 });
  const scale = 420 / vp.width;
  const v = page.getViewport({ scale });
  const c = document.createElement('canvas');
  c.width = v.width; c.height = v.height;
  await page.render({ canvasContext: c.getContext('2d'), viewport: v }).promise;
  return new Promise(res => c.toBlob(res, 'image/jpeg', 0.8));
}

/* ---------------- Lettore ---------------- */
const R = { book:null, doc:null, page:1, zoom:1, marks:[], ink:[], task:null, pending:null,
            tool:'testo', color:'giallo', size:1, pencilOnly:true, undo:[] };

async function openBook(id){
  const b = await DB.get('books', id);
  if (!b) return;
  R.book = b; R.page = b.page || 1; R.zoom = 1;
  $('#r-title').textContent = b.title;
  show('reader');
  const buf = await b.file.arrayBuffer();
  R.doc = await pdfjsLib.getDocument({ data: buf }).promise;
  if (!b.pages){ b.pages = R.doc.numPages; await DB.put('books', b); }
  R.marks = await DB.byBook(id);
  R.ink = await DB.byBook(id, 'ink');
  R.undo = [];
  $('#slider').max = R.doc.numPages;
  await renderPage(R.page);
  b.opened = Date.now(); await DB.put('books', b);
}

async function renderPage(n){
  n = Math.min(Math.max(1, n), R.doc.numPages);
  R.page = n;
  if (R.task) { try { R.task.cancel(); } catch {} }
  const page = await R.doc.getPage(n);
  const stage = $('#stage');
  const base = page.getViewport({ scale: 1 });
  const fit = (stage.clientWidth - 24) / base.width;
  const scale = Math.max(0.25, fit * R.zoom);
  const vp = page.getViewport({ scale });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  const canvas = $('#canvas'), wrap = $('#page-wrap');
  canvas.width = Math.floor(vp.width * dpr);
  canvas.height = Math.floor(vp.height * dpr);
  canvas.style.width = Math.floor(vp.width) + 'px';
  canvas.style.height = Math.floor(vp.height) + 'px';
  wrap.style.width = Math.floor(vp.width) + 'px';
  wrap.style.height = Math.floor(vp.height) + 'px';

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  R.task = page.render({ canvasContext: ctx, viewport: vp });
  await R.task.promise.catch(() => {});

  const tl = $('#text-layer');
  tl.innerHTML = '';
  tl.style.width = canvas.style.width; tl.style.height = canvas.style.height;
  const tc = await page.getTextContent();
  await pdfjsLib.renderTextLayer({ textContent: tc, container: tl, viewport: vp, textDivs: [] }).promise;

  const svg = $('#ink-layer');
  svg.setAttribute('width', Math.floor(vp.width));
  svg.setAttribute('height', Math.floor(vp.height));
  svg.setAttribute('viewBox', `0 0 ${Math.floor(vp.width)} ${Math.floor(vp.height)}`);

  drawMarks();
  drawInk();
  $('#slider').value = n;
  $('#pageno').textContent = `${n} / ${R.doc.numPages}`;
  $('#btn-prev').disabled = n === 1;
  $('#btn-next').disabled = n === R.doc.numPages;
  stage.scrollTop = 0;

  R.book.page = n;
  DB.put('books', R.book);
}

/* --------- evidenziazioni --------- */
function drawMarks(){
  const layer = $('#mark-layer');
  layer.innerHTML = '';
  for (const m of R.marks.filter(x => x.page === R.page)){
    for (const [x, y, w, h] of m.rects){
      const el = document.createElement('div');
      el.className = 'mark' + (m.note ? ' has-note' : '');
      el.style.cssText =
        `left:${x*100}%;top:${y*100}%;width:${w*100}%;height:${h*100}%;background:${COLORS[m.color]}`;
      el.onclick = e => { e.stopPropagation(); openMarkPop(m, el); };
      layer.appendChild(el);
    }
  }
}

function selectionRects(){
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
  const wrap = $('#page-wrap');
  if (!wrap.contains(sel.anchorNode)) return null;
  const box = wrap.getBoundingClientRect();
  const rects = [...sel.getRangeAt(0).getClientRects()]
    .filter(r => r.width > 1 && r.height > 1)
    .map(r => [(r.left-box.left)/box.width, (r.top-box.top)/box.height, r.width/box.width, r.height/box.height]);
  if (!rects.length) return null;
  return { rects, text: sel.toString().trim(), box, first: sel.getRangeAt(0).getClientRects()[0] };
}

function placePop(pop, rect){
  pop.classList.add('is-on');
  const st = $('#stage').getBoundingClientRect();
  const w = pop.offsetWidth, h = pop.offsetHeight;
  let left = rect.left - st.left + rect.width/2 - w/2;
  let top = rect.top - st.top - h - 10;
  if (top < 8) top = rect.bottom - st.top + 10;
  pop.style.left = Math.max(8, Math.min(left, st.width - w - 8)) + 'px';
  pop.style.top = top + 'px';
}
const hidePops = () => { $('#sel-pop').classList.remove('is-on'); $('#mark-pop').classList.remove('is-on'); };

function onSelectionEnd(){
  const s = selectionRects();
  if (!s){ $('#sel-pop').classList.remove('is-on'); return; }
  R.pending = s;
  placePop($('#sel-pop'), s.first);
}

async function saveMark(color, note = ''){
  const s = R.pending; if (!s) return;
  const m = { id: uid(), book: R.book.id, page: R.page, color, rects: s.rects, text: s.text, note, created: Date.now() };
  R.marks.push(m);
  await DB.put('marks', m);
  window.getSelection().removeAllRanges();
  hidePops(); drawMarks();
  return m;
}

let activeMark = null;
function openMarkPop(m, el){
  activeMark = m;
  placePop($('#mark-pop'), el.getBoundingClientRect());
}

/* --------- inchiostro: Apple Pencil --------- */
const SVGNS = 'http://www.w3.org/2000/svg';
const W_HL  = [0.030, 0.048, 0.072];   // spessore evidenziatore, in frazione di larghezza pagina
const W_PEN = [0.0022, 0.0038, 0.0062];
const pageBox = () => $('#page-wrap').getBoundingClientRect();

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

function strokeEls(s, box){
  // coordinate normalizzate -> pixel della pagina corrente
  const px = s.pts.map(([x,y]) => [x*box.width, y*box.height]);
  const base = s.w * box.width;
  const out = [];
  if (s.tool === 'hl'){
    const el = document.createElementNS(SVGNS,'path');
    el.setAttribute('d', smoothPath(px));
    el.setAttribute('stroke', COLORS[s.color]);
    el.setAttribute('stroke-width', base);
    el.setAttribute('class','hl');
    out.push(el);
  } else {
    // penna: larghezza variabile con la pressione della Pencil
    for (let i = 0; i < px.length - 1; i += 3){
      const seg = px.slice(i, Math.min(i + 5, px.length));
      if (seg.length < 2) break;
      const pr = s.pts.slice(i, i + 5).reduce((a,p) => a + (p[2] ?? .5), 0) / seg.length;
      const el = document.createElementNS(SVGNS,'path');
      el.setAttribute('d', smoothPath(seg));
      el.setAttribute('stroke', COLORS[s.color]);
      el.setAttribute('stroke-width', base * (0.55 + 1.05 * pr));
      out.push(el);
    }
  }
  out.forEach(el => el.dataset.id = s.id);
  return out;
}

function drawInk(){
  const svg = $('#ink-layer'); svg.innerHTML = '';
  const box = { width: parseFloat(svg.getAttribute('width')), height: parseFloat(svg.getAttribute('height')) };
  for (const s of R.ink.filter(x => x.page === R.page))
    for (const el of strokeEls(s, box)) svg.appendChild(el);
}

/* raddrizza un tratto quasi dritto, come fa Markup */
function straighten(pts){
  if (pts.length < 4) return pts;
  const [x0,y0] = pts[0], [x1,y1] = pts[pts.length-1];
  const dx = x1-x0, dy = y1-y0, len = Math.hypot(dx,dy);
  if (len < 0.06) return pts;
  let max = 0;
  for (const [x,y] of pts) max = Math.max(max, Math.abs(dy*x - dx*y + x1*y0 - y1*x0) / len);
  return max < 0.008 ? [[x0,y0,pts[0][2]], [x1,y1,pts[pts.length-1][2]]] : pts;
}

const isDrawTool = () => R.tool === 'hl' || R.tool === 'pen';
let live = null, erasing = false;

function inkDown(e){
  if (R.tool === 'testo') return;
  if (R.pencilOnly && e.pointerType !== 'pen' && e.pointerType !== 'mouse') return;
  if (R.tool === 'erase'){ erasing = true; e.preventDefault(); eraseAt(e); return; }
  e.preventDefault();
  hidePops();
  const box = pageBox();
  const el = document.createElementNS(SVGNS,'path');
  el.setAttribute('stroke', COLORS[R.color]);
  el.setAttribute('stroke-width', (R.tool==='hl' ? W_HL : W_PEN)[R.size] * box.width);
  if (R.tool === 'hl') el.setAttribute('class','hl');
  $('#ink-layer').appendChild(el);
  live = { el, box, px:[], pts:[] };
  inkMove(e);
  $('#page-wrap').setPointerCapture?.(e.pointerId);
}

function inkMove(e){
  if (R.tool === 'erase'){ if (erasing) { e.preventDefault(); eraseAt(e); } return; }
  if (!live) return;
  e.preventDefault();
  const evts = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const ev of evts){
    const x = ev.clientX - live.box.left, y = ev.clientY - live.box.top;
    const last = live.px[live.px.length-1];
    if (last && Math.hypot(x-last[0], y-last[1]) < 1.2) continue;
    live.px.push([x,y]);
    live.pts.push([x/live.box.width, y/live.box.height, ev.pressure || .5]);
  }
  live.el.setAttribute('d', smoothPath(live.px));
}

async function inkUp(){
  erasing = false;
  if (!live) return;
  const { el, pts } = live; live = null;
  if (pts.length < 2){ el.remove(); return; }
  const s = {
    id: uid(), book: R.book.id, page: R.page, tool: R.tool, color: R.color,
    w: (R.tool==='hl' ? W_HL : W_PEN)[R.size],
    pts: R.tool === 'hl' ? straighten(pts) : pts,
    created: Date.now()
  };
  R.ink.push(s); R.undo.push({ act:'add', s });
  await DB.put('ink', s);
  drawInk();
}

async function eraseAt(e){
  const box = pageBox();
  const x = (e.clientX - box.left) / box.width, y = (e.clientY - box.top) / box.height;
  const rx = 14 / box.width;
  for (const s of R.ink.filter(k => k.page === R.page)){
    const hit = s.pts.some(([px,py],i) => {
      if (Math.hypot(px-x, py-y) < rx + s.w/2) return true;
      const n = s.pts[i+1]; if (!n) return false;                 // controlla anche il segmento
      const t = Math.max(0, Math.min(1, ((x-px)*(n[0]-px) + (y-py)*(n[1]-py)) / (((n[0]-px)**2 + (n[1]-py)**2) || 1e-9)));
      return Math.hypot(px + t*(n[0]-px) - x, py + t*(n[1]-py) - y) < rx + s.w/2;
    });
    if (hit){
      R.ink = R.ink.filter(k => k.id !== s.id);
      R.undo.push({ act:'del', s });
      await DB.del('ink', s.id);
      drawInk();
    }
  }
}

async function inkUndo(){
  const u = R.undo.pop();
  if (!u) return;
  if (u.act === 'add'){ R.ink = R.ink.filter(k => k.id !== u.s.id); await DB.del('ink', u.s.id); }
  else { R.ink.push(u.s); await DB.put('ink', u.s); }
  if (u.s.page !== R.page) await renderPage(u.s.page); else drawInk();
}

function setTool(t){
  R.tool = t;
  document.querySelectorAll('.ink-tool[data-tool]').forEach(b => b.classList.toggle('is-on', b.dataset.tool === t));
  $('#ink-bar').dataset.tool = t;
  $('#reader').classList.toggle('drawing', t !== 'testo');
  $('#reader').classList.toggle('erasing', t === 'erase');
  $('#ink-layer').style.pointerEvents = t === 'testo' ? 'none' : 'auto';
  $('#stage').style.touchAction = (isDrawTool() && !R.pencilOnly) ? 'none' : 'auto';
}

/* --------- note --------- */
let noteTarget = null;
function openNote(m){
  noteTarget = m;
  $('#note-quote').textContent = m.text || '';
  $('#note-quote').style.borderColor = COLORS[m.color];
  $('#note-text').value = m.note || '';
  $('#note-sheet').classList.add('is-on');
  setTimeout(() => $('#note-text').focus(), 60);
}

/* --------- pannello note / ricerca --------- */
function openPanel(mode){
  $('#panel').classList.add('is-on');
  $('#scrim').classList.add('is-on');
  $('#panel-title').textContent = mode === 'search' ? 'Cerca' : 'Note';
  $('#panel-search').style.display = mode === 'search' ? 'block' : 'none';
  if (mode === 'search'){ $('#search-input').value = ''; $('#panel-body').innerHTML = ''; setTimeout(() => $('#search-input').focus(), 250); }
  else renderMarkList();
}
const closePanel = () => { $('#panel').classList.remove('is-on'); $('#scrim').classList.remove('is-on'); };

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
      `<div class="item-top"><span class="dot" style="background:${COLORS[m.color]}"></span>
       <span class="item-page">Pagina ${m.page}</span></div>
       <p class="item-quote"></p>${m.note ? '<p class="item-note"></p>' : ''}`;
    it.querySelector('.item-quote').textContent = m.text || '(evidenziazione)';
    if (m.note) it.querySelector('.item-note').textContent = m.note;
    it.onclick = () => { closePanel(); renderPage(m.page); };
    body.appendChild(it);
  }
}

let searchT;
async function runSearch(q){
  const body = $('#panel-body');
  if (q.trim().length < 2){ body.innerHTML = ''; return; }
  body.innerHTML = '<p class="panel-empty">Cerco…</p>';
  const needle = q.toLowerCase(), hits = [];
  for (let p = 1; p <= R.doc.numPages && hits.length < 120; p++){
    const tc = await R.doc.getPage(p).then(pg => pg.getTextContent());
    const text = tc.items.map(i => i.str).join(' ');
    const low = text.toLowerCase();
    let i = low.indexOf(needle);
    while (i !== -1 && hits.length < 120){
      hits.push({ page: p, snip: text.slice(Math.max(0, i - 45), i + needle.length + 55).trim() });
      i = low.indexOf(needle, i + needle.length);
    }
  }
  body.innerHTML = '';
  if (!hits.length){ body.innerHTML = '<p class="panel-empty">Nessun risultato.</p>'; return; }
  for (const h of hits){
    const it = document.createElement('button');
    it.className = 'item';
    it.innerHTML = `<div class="item-top"><span class="item-page">Pagina ${h.page}</span></div><p class="item-quote"></p>`;
    it.querySelector('.item-quote').textContent = '…' + h.snip + '…';
    it.onclick = () => { closePanel(); renderPage(h.page); };
    body.appendChild(it);
  }
}

/* ---------------- Eventi ---------------- */
$('#btn-add').onclick = $('#btn-add-empty').onclick = () => $('#file-input').click();
$('#file-input').onchange = e => { addFiles([...e.target.files]); e.target.value = ''; };
document.querySelectorAll('.seg-btn').forEach(b => b.onclick = () => {
  document.querySelectorAll('.seg-btn').forEach(x => x.classList.remove('is-on'));
  b.classList.add('is-on'); sort = b.dataset.sort; renderGrid();
});

$('#btn-back').onclick = () => { closePanel(); hidePops(); setTool('testo');
  $('#ink-bar').classList.remove('is-on'); $('#btn-ink').style.background = ''; show('library'); loadLibrary(); };
$('#btn-prev').onclick = () => renderPage(R.page - 1);
$('#btn-next').onclick = () => renderPage(R.page + 1);
$('#slider').oninput = e => {
  $('#pageno').textContent = `${e.target.value} / ${R.doc.numPages}`;
  const pill = $('#page-pill');
  pill.textContent = `Pagina ${e.target.value}`;
  pill.classList.add('is-on');
};
$('#slider').onchange = e => { renderPage(+e.target.value); $('#page-pill').classList.remove('is-on'); };
['pointerup','pointercancel','blur'].forEach(ev =>
  $('#slider').addEventListener(ev, () => setTimeout(() => $('#page-pill').classList.remove('is-on'), 260)));

$('#grid').addEventListener('scroll', () => {
  $('.lib-head').classList.toggle('is-stuck', $('#grid').scrollTop > 12);
}, { passive:true });
$('#btn-zin').onclick = () => { R.zoom = Math.min(R.zoom * 1.25, 4); renderPage(R.page); };
$('#btn-zout').onclick = () => { R.zoom = Math.max(R.zoom / 1.25, 0.5); renderPage(R.page); };
$('#btn-notes').onclick = () => openPanel('notes');
$('#btn-search').onclick = () => openPanel('search');
$('#panel-close').onclick = $('#scrim').onclick = closePanel;
$('#search-input').oninput = e => { clearTimeout(searchT); const v = e.target.value; searchT = setTimeout(() => runSearch(v), 350); };

/* palette Pencil */
$('#btn-ink').onclick = () => {
  const on = $('#ink-bar').classList.toggle('is-on');
  $('#btn-ink').style.background = on ? 'var(--fill)' : '';
  if (!on) setTool('testo');
  else if (R.tool === 'testo') setTool('hl');
};
document.querySelectorAll('.ink-tool[data-tool]').forEach(b => b.onclick = () => setTool(b.dataset.tool));
$('#ink-bar').querySelectorAll('.ink-colors .swatch').forEach(b => b.onclick = () => {
  R.color = b.dataset.c;
  $('#ink-bar').querySelectorAll('.ink-colors .swatch').forEach(x => x.classList.toggle('is-on', x === b));
  if (!isDrawTool()) setTool('hl');
});
$('#ink-sizes').querySelectorAll('.size').forEach(b => b.onclick = () => {
  R.size = +b.dataset.s;
  $('#ink-sizes').querySelectorAll('.size').forEach(x => x.classList.toggle('is-on', x === b));
});
$('#ink-undo').onclick = inkUndo;
$('#ink-pencil-only').onclick = e => {
  R.pencilOnly = !R.pencilOnly;
  e.currentTarget.classList.toggle('is-on', R.pencilOnly);
  setTool(R.tool);
  toast(R.pencilOnly ? 'Disegna solo con Pencil' : 'Disegna anche con il dito');
};

const wrap = $('#page-wrap');
wrap.addEventListener('pointerdown', inkDown);
wrap.addEventListener('pointermove', inkMove);
['pointerup','pointercancel'].forEach(ev => wrap.addEventListener(ev, inkUp));
window.addEventListener('pointerup', inkUp);
// alla prima Pencil rilevata apri gli strumenti sull'evidenziatore
wrap.addEventListener('pointerdown', e => {
  if (e.pointerType === 'pen' && !$('#ink-bar').classList.contains('is-on')){
    $('#ink-bar').classList.add('is-on');
    $('#btn-ink').style.background = 'var(--fill)';
    setTool('hl');
  }
}, true);

$('#text-layer').addEventListener('mouseup', () => setTimeout(onSelectionEnd, 10));
$('#text-layer').addEventListener('touchend', () => setTimeout(onSelectionEnd, 260));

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
  if (sw){ activeMark.color = sw.dataset.c; await DB.put('marks', activeMark); drawMarks(); hidePops(); }
  else if (btn?.dataset.act === 'note'){ hidePops(); openNote(activeMark); }
  else if (btn?.dataset.act === 'del'){
    await DB.del('marks', activeMark.id);
    R.marks = R.marks.filter(m => m.id !== activeMark.id);
    activeMark = null; hidePops(); drawMarks(); toast('Evidenziazione eliminata');
  }
});

$('#note-cancel').onclick = () => $('#note-sheet').classList.remove('is-on');
$('#note-save').onclick = async () => {
  if (noteTarget){
    noteTarget.note = $('#note-text').value.trim();
    await DB.put('marks', noteTarget);
    drawMarks();
    if ($('#panel').classList.contains('is-on')) renderMarkList();
  }
  $('#note-sheet').classList.remove('is-on');
  toast('Nota salvata');
};

// tocco sul foglio: nasconde i popover, doppio tocco al centro nasconde le barre
$('#stage').addEventListener('click', e => {
  if (e.target.closest('.mark') || e.target.closest('.pop')) return;
  if (window.getSelection().isCollapsed) hidePops();
});
let lastTap = 0;
$('#stage').addEventListener('pointerdown', e => {
  if (e.pointerType === 'pen' || R.tool !== 'testo') return;
  const now = Date.now();
  if (now - lastTap < 320) $('#reader').classList.toggle('bars-hidden');
  lastTap = now;
});

document.addEventListener('keydown', e => {
  if (!$('#reader').classList.contains('is-active')) return;
  if (e.target.matches('input,textarea')) return;
  if (e.key === 'ArrowRight' || e.key === 'PageDown'){ e.preventDefault(); renderPage(R.page + 1); }
  if (e.key === 'ArrowLeft' || e.key === 'PageUp'){ e.preventDefault(); renderPage(R.page - 1); }
  if (e.key === 'Escape'){ closePanel(); hidePops(); }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z'){ e.preventDefault(); inkUndo(); }
  if (e.key === '1') setTool('testo');
  if (e.key === '2') setTool('hl');
  if (e.key === '3') setTool('pen');
  if (e.key === '4') setTool('erase');
  if ((e.metaKey || e.ctrlKey) && e.key === 'f'){ e.preventDefault(); openPanel('search'); }
});

// swipe orizzontale per cambiare pagina
let sx = 0, sy = 0;
$('#stage').addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, {passive:true});
$('#stage').addEventListener('touchend', e => {
  if (!window.getSelection().isCollapsed || R.tool !== 'testo') return;
  const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
  if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2) renderPage(R.page + (dx < 0 ? 1 : -1));
}, {passive:true});

let rs;
window.addEventListener('resize', () => {
  if (!R.doc) return;
  clearTimeout(rs); rs = setTimeout(() => renderPage(R.page), 200);
});

// trascina i PDF sulla finestra (Mac)
['dragover','drop'].forEach(ev => document.addEventListener(ev, e => e.preventDefault()));
document.addEventListener('drop', e => {
  if (e.dataTransfer?.files?.length) { show('library'); addFiles([...e.dataTransfer.files]); }
});

setTool('testo');
loadLibrary();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
