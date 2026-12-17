import { DEFAULT_CONFIG, parseSave, serializeSave, SearchIndex, linearSearch, syntheticLibrary } from './core.js';
import { Catalog } from './catalog.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const KEY = 'wayangwave-save';
const cat = new Catalog();

let lib, st, idx, view = { kind: 'home' };
let playing = false, elapsed = 0, mode = 'clock'; // mode: 'audio' when a preview is loaded, else a silent clock

// ---------- helpers ----------
const song = (id) => lib.songs[id];
const meta = (id) => cat.get(song(id));
// Real length from the catalog when known, else a stable pseudo-length (2:30–4:29).
const length = (id) => {
  const m = meta(id); if (m?.ms) return m.ms / 1000;
  let h = Math.imul(id ^ 0x5bd1e995, 0x27d4eb2d); h ^= h >>> 15; return 150 + (h >>> 0) % 120;
};
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const two = (n) => String(n).padStart(2, '0');
const initial = (s) => esc((s.match(/[A-Za-z0-9]/) ?? ['·'])[0].toUpperCase());
const albumArt = (ids) => { for (const id of ids) { const a = meta(id)?.a; if (a) return a; } return null; };
const duo = (art, label, live) => `<div class="duo${live ? ' live' : ''}">${art ? `<img src="${esc(art)}" alt="" loading="lazy">` : `<span class="ph">${initial(label)}</span>`}</div>`;
function timeIt(fn) { // browsers round performance.now() to ~0.1 ms: repeat for 2 ms and average
  let n = 0; const t = performance.now();
  do { fn(); n++; } while (performance.now() - t < 2);
  return (performance.now() - t) / n;
}
const us = (ms) => ms < 1 ? `${(ms * 1000).toFixed(1)} µs` : `${ms.toFixed(2)} ms`;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 3800);
}

// ---------- load / persist ----------
let refill = Promise.resolve();
function load(text, label) {
  const r = parseSave(text);
  ({ lib, state: st } = r);
  const t = performance.now(); idx = new SearchIndex(lib); const ms = performance.now() - t;
  view = { kind: 'home' }; $('#q').value = '';
  cue(false);
  refill = refill.then(() => cat.prefetch(lib, soon)); // one catalog request per artist, serialized
  if (label) toast(`${label}: ${lib.songs.length} lagu, indeks ${ms.toFixed(1)} ms` + (r.missing ? ` · ${r.missing} rujukan lagu tidak ditemukan` : ''));
}
const persist = () => localStorage.setItem(KEY, serializeSave(lib, st));
let soonH; const soon = () => { clearTimeout(soonH); soonH = setTimeout(render, 120); };

// ---------- catalogue (center) ----------
function rows(ids, opts = {}) {
  if (!ids.length) return `<p class="empty">${opts.empty ?? 'Belum ada lagu.'}</p>`;
  const pls = st.playlists.map((p, i) => `<option value="${i}">${esc(p.name)}</option>`).join('');
  return `<ol class="trk">${ids.map((id, i) => {
    const s = song(id);
    return `<li class="${id === st.current ? 'cur' : ''}">
      <span class="no">${two(i + 1)}</span>
      <button class="ttl" data-act="play" data-id="${id}" aria-label="Putar ${esc(s.title)}">${esc(s.title)}</button>
      <span class="src">${esc(s.album)} — ${esc(s.artist)}</span>
      <span class="dur">${fmt(length(id))}</span>
      <span class="row-acts">
        <button class="t" data-act="enqueue" data-id="${id}">Antri</button>
        ${pls ? `<select data-act="addpl" data-id="${id}" aria-label="Tambah ke daftar putar"><option value="">+ Daftar</option>${pls}</select>` : ''}
        ${opts.pl ? `<span class="ord"><button class="t" data-act="plswap" data-i="${i}" data-d="-1" aria-label="Naik">↑</button><button class="t" data-act="plswap" data-i="${i}" data-d="1" aria-label="Turun">↓</button><button class="t" data-act="plrm" data-i="${i}">Hapus</button></span>` : ''}
      </span>
    </li>`;
  }).join('')}</ol>`;
}

function renderView() {
  const v = $('#view');
  const cur = st.current;
  if (view.kind === 'search') {
    const ids = idx.search(view.q);
    const ti = timeIt(() => idx.search(view.q)), tl = timeIt(() => linearSearch(lib, view.q));
    $('#qstat').textContent = `${ids.length} hasil — indeks ${us(ti)} · pindai linear ${us(tl)}`;
    v.innerHTML = `<div class="hero"><div><p class="k">Pencarian</p><h1>“${esc(view.q)}”</h1></div></div>${rows(ids.slice(0, 500), { empty: 'Tidak ada yang cocok.' })}`;
    return;
  }
  $('#qstat').textContent = '';
  if (view.kind === 'artist' && lib.artists.has(view.artist)) {
    const albums = lib.artists.get(view.artist);
    const n = [...albums.values()].reduce((a, ids) => a + ids.length, 0);
    v.innerHTML = `<div class="hero"><div><p class="k">Penyanyi</p><h1>${esc(view.artist)}</h1></div>
        <p class="meta">${albums.size} album · ${n} lagu</p></div>` +
      [...albums].map(([album, ids]) => `<section class="album">
        <div class="side">${duo(albumArt(ids), album, ids.includes(cur))}<div><h3>${esc(album)}</h3><p class="meta">${ids.length} lagu · ${fmt(ids.reduce((a, id) => a + length(id), 0))}</p>
        <button class="t" data-act="playall" data-album="${esc(album)}">Putar album →</button></div></div>
        ${rows(ids)}</section>`).join('');
  } else if (view.kind === 'playlist' && st.playlists[view.i]) {
    const pl = st.playlists[view.i];
    v.innerHTML = `<div class="hero"><div><p class="k">Daftar putar</p><h1><em>${esc(pl.name)}</em></h1></div>
      <div class="acts"><button class="t" data-act="plplay">Putar</button><button class="t" data-act="plqueue">Ke antrian</button><button class="t" data-act="pldel">Hapus daftar</button></div></div>
      <p class="meta" style="margin:.8rem 0 0">${pl.songs.length} lagu · ${fmt(pl.songs.reduce((a, id) => a + length(id), 0))}</p>
      ${rows(pl.songs, { pl: true, empty: 'Masih kosong. Tambahkan lewat “+ Daftar” di samping lagu mana pun.' })}`;
  } else {
    view = { kind: 'home' };
    const albums = [...lib.artists].flatMap(([artist, al]) => [...al].map(([album, ids]) => ({ artist, album, ids })));
    v.innerHTML = `<div class="hero"><div><p class="k">Katalog</p><h1>Semua <em>lagu</em></h1></div>
        <p class="meta">${lib.artists.size} penyanyi · ${albums.length} album · ${lib.songs.length} lagu</p></div>
      <p class="lede">Pilih judul untuk memutar pratinjau 30 detik. Tekan <kbd>/</kbd> untuk mencari, <kbd>spasi</kbd> untuk jeda, <kbd>shift</kbd>+<kbd>←</kbd><kbd>→</kbd> untuk pindah lagu.</p>
      <div class="shelf">${albums.map(a => `<button data-act="artist" data-artist="${esc(a.artist)}">${duo(albumArt(a.ids), a.album, a.ids.includes(cur))}<b>${esc(a.album)}</b><small>${esc(a.artist)}</small></button>`).join('')}</div>
      ${rows(lib.songs.map(s => s.id))}`;
  }
}

// ---------- index + kelir ----------
function renderSide() {
  $('#artists').innerHTML = [...lib.artists].map(([a, al]) =>
    `<li><button data-act="artist" data-artist="${esc(a)}" class="${view.kind === 'artist' && view.artist === a ? 'on' : ''}">${esc(a)}<small>${al.size}</small></button></li>`).join('');
  $('#playlists').innerHTML = st.playlists.map((p, i) =>
    `<li><button data-act="pl" data-i="${i}" class="${view.kind === 'playlist' && view.i === i ? 'on' : ''}">${esc(p.name)}<small>${p.songs.length}</small></button></li>`).join('');
  const item = (id, i, q) => `<li><span><b>${esc(song(id).title)}</b><small>${esc(song(id).artist)}</small></span>${q ? `<span class="ord">
    <button data-act="qswap" data-i="${i}" data-d="-1" aria-label="Naik">↑</button><button data-act="qswap" data-i="${i}" data-d="1" aria-label="Turun">↓</button><button data-act="qrm" data-i="${i}" aria-label="Hapus dari antrian">×</button></span>` : '<span></span>'}</li>`;
  $('#queue').innerHTML = st.queue.map((id, i) => item(id, i, true)).join('') || '<li class="none">Antrian kosong.</li>';
  $('#history').innerHTML = [...st.history].reverse().map((id, i) => item(id, i, false)).join('') || '<li class="none">Belum ada.</li>';

  const c = st.current, m = c === null ? null : meta(c);
  const cover = $('#cover');
  const want = m?.a ?? '';
  if (cover.dataset.src !== want || !cover.innerHTML) {
    cover.dataset.src = want;
    cover.innerHTML = want ? `<img src="${esc(want)}" alt="">` : `<span class="ph">${c === null ? '' : initial(song(c).album)}</span>`;
  }
  $('#npk').textContent = c === null ? 'Kelir kosong' : (mode === 'audio' ? 'Pratinjau 30 detik' : (cat.known(song(c)) ? 'Tanpa pratinjau · senyap' : 'Mencari pratinjau…')) + (st.source ? ` · ${st.source}` : '');
  $('#npt').innerHTML = c === null ? '<em>Belum ada lagu</em>' : esc(song(c).title);
  $('#nps').textContent = c === null ? 'Pilih judul di katalog.' : `${song(c).artist} — ${song(c).album}`;
  renderProgress();
}

function progress() {
  if (st.current === null) return [0, 0];
  if (mode === 'audio') return [audio.currentTime || 0, audio.duration || 30];
  return [elapsed, length(st.current)];
}
function renderProgress() {
  const [t, d] = progress();
  document.body.classList.toggle('playing', playing);
  $('#ppath').setAttribute('d', playing ? 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z' : 'M8 5l11 7-11 7z');
  $('#toggle').setAttribute('aria-label', playing ? 'Jeda' : 'Putar');
  $('#t0').textContent = fmt(t); $('#t1').textContent = fmt(d);
  $('#bar i').style.width = d ? `${Math.min(100, (t / d) * 100)}%` : '0';
}

function render() { renderView(); renderSide(); persist(); }

// ---------- audio ----------
const audio = new Audio();
audio.crossOrigin = 'anonymous'; // iTunes previews send CORS headers, so the analyser can read them
audio.preload = 'auto';
let actx, analyser, bins, cueToken = 0;

function graph() { // must run inside a user gesture
  if (!actx) {
    try {
      actx = new AudioContext();
      analyser = actx.createAnalyser(); analyser.fftSize = 256; analyser.smoothingTimeConstant = .78;
      actx.createMediaElementSource(audio).connect(analyser).connect(actx.destination);
      bins = new Uint8Array(analyser.frequencyBinCount);
    } catch { actx = null; }
  }
  actx?.resume();
}

// Load whatever st.current is; autoplay keeps the transport running.
async function cue(autoplay) {
  const tok = ++cueToken, id = st.current;
  audio.pause(); audio.removeAttribute('src'); audio.load();
  elapsed = 0; mode = 'clock'; playing = autoplay && id !== null;
  render();
  if (id === null) return;
  const m = await cat.resolve(song(id));
  if (tok !== cueToken) return; // user moved on while we were looking it up
  if (m?.u) {
    mode = 'audio'; audio.src = m.u;
    if (playing) audio.play().catch(() => { playing = false; renderProgress(); });
  }
  render();
}
function advance() { if (st.next()) cue(true); else { playing = false; elapsed = 0; audio.pause(); renderProgress(); } }
audio.addEventListener('ended', advance);
audio.addEventListener('timeupdate', renderProgress);

let last = performance.now();
setInterval(() => { // silent clock for songs without a preview
  const now = performance.now(), dt = (now - last) / 1000; last = now;
  if (!playing || mode !== 'clock' || st.current === null) return;
  elapsed += dt;
  if (elapsed >= length(st.current)) advance(); else renderProgress();
}, 250);

// Spectrum drawn as thin "shadow" strokes rising from the foot of the kelir.
const cv = $('#wave'), g = cv.getContext('2d');
let level = new Float32Array(48);
(function draw() {
  requestAnimationFrame(draw);
  if (!cv.offsetParent) return;
  const dpr = devicePixelRatio || 1, w = cv.clientWidth * dpr, h = cv.clientHeight * dpr;
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const live = playing && mode === 'audio' && analyser;
  if (live) analyser.getByteFrequencyData(bins);
  g.clearRect(0, 0, w, h);
  const n = level.length, step = w / n, tnow = performance.now() / 1000;
  for (let i = 0; i < n; i++) {
    const target = live ? bins[Math.floor(i * bins.length * .7 / n)] / 255
      : playing ? .12 + .08 * Math.sin(tnow * 2.2 + i * .5) : .03;
    level[i] += (target - level[i]) * .25;
    const bh = Math.max(1, level[i] * h * .95);
    g.fillStyle = `rgba(237,229,214,${.25 + level[i] * .6})`;
    g.fillRect(i * step + step * .35, h - bh, Math.max(1, step * .3), bh);
  }
})();

// ---------- actions ----------
const start = (fn) => { graph(); fn(); cue(true); };
const actions = {
  home: () => { view = { kind: 'home' }; $('#q').value = ''; render(); $('#view').scrollTo(0, 0); },
  play: (e) => start(() => st.playSong(+e.dataset.id)),
  enqueue: (e) => { st.enqueue(+e.dataset.id); toast(`“${song(+e.dataset.id).title}” masuk antrian.`); render(); },
  playall: (e) => start(() => { const ids = lib.artists.get(view.artist).get(e.dataset.album); st.playSong(ids[0]); ids.slice(1).forEach(id => st.enqueue(id)); }),
  artist: (e) => { view = { kind: 'artist', artist: e.dataset.artist }; $('#q').value = ''; render(); $('#view').scrollTo(0, 0); },
  pl: (e) => { view = { kind: 'playlist', i: +e.dataset.i }; $('#q').value = ''; render(); $('#view').scrollTo(0, 0); },
  plplay: () => { const pl = st.playlists[view.i]; if (!pl.songs.length) return toast('Daftar putar masih kosong.'); start(() => st.playPlaylist(pl)); },
  plqueue: () => { st.queuePlaylist(st.playlists[view.i]); toast('Daftar putar dimasukkan ke antrian.'); render(); },
  pldel: () => { const pl = st.playlists[view.i]; if (!confirm(`Hapus daftar putar “${pl.name}”?`)) return; st.deletePlaylist(pl); view = { kind: 'home' }; render(); },
  plswap: (e) => { const i = +e.dataset.i; st.swap(st.playlists[view.i].songs, i, i + +e.dataset.d); render(); },
  plrm: (e) => { st.removeFromPlaylist(st.playlists[view.i], +e.dataset.i); render(); },
  qswap: (e) => { const i = +e.dataset.i; st.swap(st.queue, i, i + +e.dataset.d); render(); },
  qrm: (e) => { st.removeQueue(+e.dataset.i); render(); },
  qclear: () => { st.clearQueue(); render(); },
  // within the first 3 s go to the previous song, otherwise restart this one
  prev: () => { graph(); if (progress()[0] <= 3 && st.prev()) return cue(playing); elapsed = 0; audio.currentTime = 0; renderProgress(); },
  next: () => { graph(); if (st.next()) cue(true); else toast('Antrian kosong.'); },
  toggle: () => {
    if (st.current === null) return toast('Pilih judul dulu.');
    graph();
    playing = !playing;
    if (mode === 'audio') playing ? audio.play().catch(() => { playing = false; renderProgress(); }) : audio.pause();
    renderProgress();
  },
  save: () => {
    const name = (prompt('Nama file save:', 'wayangwave.txt') || '').trim();
    if (!name) return;
    const a = Object.assign(document.createElement('a'), {
      href: URL.createObjectURL(new Blob([serializeSave(lib, st)], { type: 'text/plain' })),
      download: name.endsWith('.txt') ? name : name + '.txt',
    });
    a.click(); URL.revokeObjectURL(a.href);
  },
  reset: () => { if (confirm('Kembali ke pustaka bawaan? State saat ini akan diganti.')) load(DEFAULT_CONFIG, 'Pustaka bawaan'); },
  bench: () => $('#bench').showModal(),
  sheet: () => document.body.classList.remove('sheet'),
};

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (el && el.tagName !== 'SELECT' && actions[el.dataset.act]) { ev.preventDefault(); actions[el.dataset.act](el); }
});
document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.dataset.act !== 'addpl' || el.value === '') return;
  const pl = st.playlists[+el.value];
  toast(st.addToPlaylist(pl, +el.dataset.id) ? `Ditambahkan ke “${pl.name}”.` : `Sudah ada di “${pl.name}”.`);
  el.value = ''; render();
});
$('.np').addEventListener('click', () => document.body.classList.toggle('sheet'));

$('#newpl').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const name = ev.target.name.value;
  if (!st.createPlaylist(name)) return toast(name.trim() ? 'Nama itu sudah dipakai.' : 'Nama daftar putar kosong.');
  ev.target.reset();
  view = { kind: 'playlist', i: st.playlists.length - 1 };
  render();
});

$('#addartist').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const input = ev.target.q, q = input.value.trim();
  if (!q) return;
  input.disabled = true; toast(`Mencari “${q}” di katalog…`);
  try {
    const r = await cat.importArtist(lib, q);
    if (!r) return toast(`“${q}” tidak ditemukan di katalog.`);
    idx = new SearchIndex(lib);
    view = { kind: 'artist', artist: r.artist };
    toast(`${r.artist}: ${r.added} lagu baru ditambahkan.`);
    input.value = ''; render();
  } catch { toast('Katalog tidak bisa dihubungi. Coba lagi sebentar.'); }
  finally { input.disabled = false; }
});

$('#q').addEventListener('input', (ev) => {
  const q = ev.target.value.trim();
  view = q ? { kind: 'search', q } : { kind: 'home' };
  renderView(); renderSide();
});

$('#file').addEventListener('change', async (ev) => {
  const f = ev.target.files[0];
  ev.target.value = '';
  if (!f) return;
  try { load(await f.text(), f.name); } catch (err) { toast(`Gagal memuat ${f.name}: ${err.message}`); }
});

document.addEventListener('keydown', (ev) => {
  if (ev.target.matches('input, select, textarea') || $('#bench').open) return;
  if (ev.key === '/') { ev.preventDefault(); $('#q').focus(); }
  else if (ev.key === ' ') { ev.preventDefault(); actions.toggle(); }
  else if (ev.shiftKey && ev.key === 'ArrowRight') actions.next();
  else if (ev.shiftKey && ev.key === 'ArrowLeft') actions.prev();
  else if (ev.key === 'Escape') document.body.classList.remove('sheet');
});

// ---------- benchmark ----------
const tick = () => new Promise(r => setTimeout(r, 30));
$('#brun').addEventListener('click', async () => {
  const out = $('#bout'), btn = $('#brun'), n = +$('#bsize').value;
  btn.disabled = true;
  const log = (s) => { out.insertAdjacentHTML('beforeend', `<p class="log">${s}</p>`); };
  out.innerHTML = '';
  log(`Membuat ${n.toLocaleString('id')} lagu…`); await tick();
  const { lib: big, queries } = syntheticLibrary(n);
  const qs = queries.slice(0, 50);
  let t = performance.now(); const index = new SearchIndex(big); const build = performance.now() - t;
  log(`Indeks dibangun sekali: ${build.toFixed(0)} ms, ${index.map.size.toLocaleString('id')} prefix.`); await tick();
  linearSearch(big, 'x'); // warm the token cache so only searching is timed
  t = performance.now(); let hits = 0; for (const q of qs) hits += linearSearch(big, q).length; const lin = (performance.now() - t) / qs.length; await tick();
  let hits2 = 0; for (const q of qs) hits2 += index.search(q).length;
  const ix = timeIt(() => { for (const q of qs) index.search(q); }) / qs.length;
  out.insertAdjacentHTML('beforeend', `<p class="x">${Math.round(lin / ix)}×<small>lebih cepat</small></p>
    <div class="cmp"><span>Pindai linear</span><i style="width:100%"></i><span>${us(lin)}</span>
    <span>Indeks prefix</span><i class="fast" style="width:${Math.max(.3, (ix / lin) * 100)}%"></i><span>${us(ix)}</span></div>
    <p class="log">${qs.length} kueri, rata-rata ${Math.round(hits / qs.length).toLocaleString('id')} hasil per kueri. Jumlah hasil kedua cara ${hits === hits2 ? 'identik' : 'BERBEDA'}.</p>`);
  btn.disabled = false;
});

// ---------- boot ----------
try { load(localStorage.getItem(KEY) ?? DEFAULT_CONFIG); }
catch { load(DEFAULT_CONFIG, 'Save lokal rusak, memakai pustaka bawaan'); }
