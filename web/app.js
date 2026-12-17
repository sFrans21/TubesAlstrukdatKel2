import { DEFAULT_CONFIG, parseSave, serializeSave, SearchIndex, linearSearch, syntheticLibrary } from './core.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const KEY = 'wayangwave-save';

let lib, st, idx, view = { kind: 'home' };
let playing = false, elapsed = 0;

function load(text, label) {
  const r = parseSave(text);
  ({ lib, state: st } = r);
  const t = performance.now();
  idx = new SearchIndex(lib);
  const ms = performance.now() - t;
  elapsed = 0; playing = false; view = { kind: 'home' };
  $('#q').value = '';
  render();
  if (label) toast(`${label}: ${lib.songs.length} lagu, indeks dibangun dalam ${ms.toFixed(2)} ms` + (r.missing ? ` · ${r.missing} rujukan lagu tidak ditemukan dilewati` : ''));
}

const persist = () => localStorage.setItem(KEY, serializeSave(lib, st));
// Fake but stable song length (no audio files ship with the project): 2:30–4:29.
const duration = (id) => { let h = Math.imul(id ^ 0x5bd1e995, 0x27d4eb2d); h ^= h >>> 15; return 150 + (h >>> 0) % 120; };
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const song = (id) => lib.songs[id];
// Browsers round performance.now() to ~0.1 ms, so repeat until 2 ms has passed and average.
function timeIt(fn) {
  let n = 0; const t = performance.now();
  do { fn(); n++; } while (performance.now() - t < 2);
  return (performance.now() - t) / n;
}
const us = (ms) => ms < 1 ? `${(ms * 1000).toFixed(1)} µs` : `${ms.toFixed(2)} ms`;

function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 3500);
}

// ---------- rendering ----------
function songRows(ids, opts = {}) {
  if (!ids.length) return `<p class="empty">${opts.empty ?? 'Tidak ada lagu.'}</p>`;
  const plOpts = st.playlists.map((p, i) => `<option value="${i}">${esc(p.name)}</option>`).join('');
  return `<ol class="songs">${ids.map((id, i) => {
    const s = song(id);
    return `<li class="${id === st.current ? 'cur' : ''}">
      <span class="n">${i + 1}</span>
      <button class="icon" data-act="play" data-id="${id}" aria-label="Putar ${esc(s.title)}">▶</button>
      <div class="meta"><b>${esc(s.title)}</b><small>${esc(s.artist)} · ${esc(s.album)}</small></div>
      <span class="dur">${fmt(duration(id))}</span>
      <button class="icon" data-act="enqueue" data-id="${id}" title="Tambah ke antrian" aria-label="Tambah ke antrian">＋</button>
      ${plOpts ? `<select data-act="addpl" data-id="${id}" aria-label="Tambah ke playlist"><option value="">♡</option>${plOpts}</select>` : ''}
      ${opts.pl ? `<span class="ord">
        <button class="icon" data-act="plswap" data-i="${i}" data-d="-1" aria-label="Naik">↑</button>
        <button class="icon" data-act="plswap" data-i="${i}" data-d="1" aria-label="Turun">↓</button>
        <button class="icon" data-act="plrm" data-i="${i}" aria-label="Hapus dari playlist">✕</button></span>` : ''}
    </li>`;
  }).join('')}</ol>`;
}

function renderView() {
  const v = $('#view');
  if (view.kind === 'search') {
    const ids = idx.search(view.q);
    const ti = timeIt(() => idx.search(view.q)), tl = timeIt(() => linearSearch(lib, view.q));
    $('#qstat').textContent = `${ids.length} hasil · indeks ${us(ti)} · scan linear ${us(tl)}`;
    v.innerHTML = `<h2>Hasil untuk “${esc(view.q)}”</h2>${songRows(ids.slice(0, 500), { empty: 'Tidak ada yang cocok.' })}`;
    return;
  }
  $('#qstat').textContent = '';
  if (view.kind === 'artist') {
    const albums = lib.artists.get(view.artist);
    if (!albums) { view = { kind: 'home' }; return renderView(); }
    v.innerHTML = `<h2>${esc(view.artist)}</h2>` + [...albums].map(([album, ids]) =>
      `<section class="album"><div class="ahead"><h3>${esc(album)}</h3><small>${ids.length} lagu</small>
        <button class="btn" data-act="playall" data-album="${esc(album)}">▶ Putar album</button></div>${songRows(ids)}</section>`).join('');
  } else if (view.kind === 'playlist') {
    const pl = st.playlists[view.i];
    if (!pl) { view = { kind: 'home' }; return renderView(); }
    v.innerHTML = `<div class="ahead"><h2>${esc(pl.name)}</h2><small>${pl.songs.length} lagu</small>
      <button class="btn accent" data-act="plplay">▶ Putar</button>
      <button class="btn" data-act="plqueue">Masukkan ke antrian</button>
      <button class="btn danger" data-act="pldel">Hapus playlist</button></div>
      ${songRows(pl.songs, { pl: true, empty: 'Playlist kosong. Tambahkan lagu lewat tombol ♡.' })}`;
  } else {
    v.innerHTML = `<h2>Semua lagu</h2><p class="hint">${lib.songs.length} lagu dari ${lib.artists.size} penyanyi. Tekan <kbd>/</kbd> untuk mencari, <kbd>Spasi</kbd> putar/jeda, <kbd>Shift</kbd>+<kbd>←/→</kbd> pindah lagu.</p>${songRows(lib.songs.map(s => s.id))}`;
  }
}

function renderSide() {
  $('#artists').innerHTML = [...lib.artists.keys()].map(a =>
    `<li><button data-act="artist" data-artist="${esc(a)}" class="${view.artist === a ? 'on' : ''}">${esc(a)}</button></li>`).join('');
  $('#playlists').innerHTML = st.playlists.map((p, i) =>
    `<li><button data-act="pl" data-i="${i}" class="${view.kind === 'playlist' && view.i === i ? 'on' : ''}">${esc(p.name)} <small>${p.songs.length}</small></button></li>`).join('');
  const mini = (ids, q) => ids.map((id, i) => `<li><span>${esc(song(id).title)}<small>${esc(song(id).artist)}</small></span>${q ? `
    <button class="icon" data-act="qswap" data-i="${i}" data-d="-1" aria-label="Naik">↑</button>
    <button class="icon" data-act="qswap" data-i="${i}" data-d="1" aria-label="Turun">↓</button>
    <button class="icon" data-act="qrm" data-i="${i}" aria-label="Hapus dari antrian">✕</button>` : ''}</li>`).join('');
  $('#queue').innerHTML = mini(st.queue, true) || '<li class="empty">Antrian kosong</li>';
  $('#history').innerHTML = mini([...st.history].reverse(), false) || '<li class="empty">Belum ada</li>';
  const c = st.current;
  $('#now').innerHTML = c === null ? '<span class="empty">Tidak ada lagu yang diputar</span>'
    : `<b>${esc(song(c).title)}</b><small>${esc(song(c).artist)} · ${esc(song(c).album)}${st.source ? ` · dari playlist “${esc(st.source)}”` : ''}</small>`;
  renderProgress();
}

function renderProgress() {
  const d = st.current === null ? 0 : duration(st.current);
  $('#toggle').textContent = playing ? '⏸' : '▶';
  $('#t0').textContent = fmt(elapsed); $('#t1').textContent = fmt(d);
  $('#bar i').style.width = d ? `${(elapsed / d) * 100}%` : '0';
}

function render() { renderView(); renderSide(); persist(); }

// ---------- playback clock ----------
let last = performance.now();
setInterval(() => {
  const now = performance.now(), dt = (now - last) / 1000; last = now;
  if (!playing || st.current === null) return;
  elapsed += dt;
  if (elapsed >= duration(st.current)) {
    elapsed = 0;
    if (!st.next()) playing = false;
    render();
  } else renderProgress();
}, 250);

function start(fn) { fn(); elapsed = 0; playing = st.current !== null; render(); }

// ---------- actions ----------
const actions = {
  play: (e) => start(() => st.playSong(+e.dataset.id)),
  enqueue: (e) => { st.enqueue(+e.dataset.id); toast(`“${song(+e.dataset.id).title}” masuk antrian`); render(); },
  playall: (e) => start(() => { const ids = lib.artists.get(view.artist).get(e.dataset.album); st.playSong(ids[0]); ids.slice(1).forEach(id => st.enqueue(id)); }),
  artist: (e) => { view = { kind: 'artist', artist: e.dataset.artist }; $('#q').value = ''; render(); $('#view').focus(); },
  pl: (e) => { view = { kind: 'playlist', i: +e.dataset.i }; $('#q').value = ''; render(); $('#view').focus(); },
  plplay: () => { const pl = st.playlists[view.i]; if (!pl.songs.length) return toast('Playlist masih kosong'); start(() => st.playPlaylist(pl)); },
  plqueue: () => { st.queuePlaylist(st.playlists[view.i]); toast('Playlist dimasukkan ke antrian'); render(); },
  pldel: () => { const pl = st.playlists[view.i]; if (!confirm(`Hapus playlist “${pl.name}”?`)) return; st.deletePlaylist(pl); view = { kind: 'home' }; toast('Playlist dihapus'); render(); },
  plswap: (e) => { const i = +e.dataset.i; st.swap(st.playlists[view.i].songs, i, i + +e.dataset.d); render(); },
  plrm: (e) => { st.removeFromPlaylist(st.playlists[view.i], +e.dataset.i); render(); },
  qswap: (e) => { const i = +e.dataset.i; st.swap(st.queue, i, i + +e.dataset.d); render(); },
  qrm: (e) => { st.removeQueue(+e.dataset.i); render(); },
  qclear: () => { st.clearQueue(); render(); },
  // within the first 3 s go to the previous song, otherwise restart the current one (like most players)
  prev: () => { if (elapsed <= 3) st.prev(); elapsed = 0; render(); },
  next: () => { if (st.next()) { elapsed = 0; render(); } else toast('Antrian kosong'); },
  toggle: () => { if (st.current === null) return toast('Pilih lagu dulu'); playing = !playing; renderProgress(); },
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
};

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-act]');
  if (el && el.tagName !== 'SELECT' && actions[el.dataset.act]) actions[el.dataset.act](el);
});
document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.dataset.act !== 'addpl' || el.value === '') return;
  const pl = st.playlists[+el.value];
  toast(st.addToPlaylist(pl, +el.dataset.id) ? `Ditambahkan ke “${pl.name}”` : `Sudah ada di “${pl.name}”`);
  el.value = ''; render();
});

$('#newpl').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const name = ev.target.name.value;
  const pl = st.createPlaylist(name);
  if (!pl) return toast(name.trim() ? 'Nama playlist sudah dipakai' : 'Nama playlist kosong');
  ev.target.reset();
  view = { kind: 'playlist', i: st.playlists.length - 1 };
  render();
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
});

// ---------- benchmark ----------
const tick = () => new Promise(r => setTimeout(r));
$('#brun').addEventListener('click', async () => {
  const out = $('#bout'), btn = $('#brun'), n = +$('#bsize').value;
  btn.disabled = true;
  const line = (s) => { out.innerHTML += `<div>${s}</div>`; };
  out.innerHTML = '';
  line(`Membuat ${n.toLocaleString('id')} lagu…`); await tick();
  const { lib: big, queries } = syntheticLibrary(n);
  const qs = queries.slice(0, 50);
  let t = performance.now(); const index = new SearchIndex(big); const build = performance.now() - t;
  line(`Indeks dibangun: <b>${build.toFixed(0)} ms</b> (${index.map.size.toLocaleString('id')} prefix, sekali saja)`); await tick();
  linearSearch(big, 'x'); // warm the token cache so we time searching only
  t = performance.now(); let hits = 0; for (const q of qs) hits += linearSearch(big, q).length; const lin = (performance.now() - t) / qs.length; await tick();
  let hits2 = 0; for (const q of qs) hits2 += index.search(q).length;
  const ix = timeIt(() => { for (const q of qs) index.search(q); }) / qs.length;
  line(`Scan linear: <b>${us(lin)}</b>/kueri · Indeks: <b>${us(ix)}</b>/kueri`);
  line(`<span class="big">${(lin / ix).toFixed(0)}× lebih cepat</span> — jumlah hasil sama: ${hits === hits2 ? '✔' : '✘'} (${qs.length} kueri, rata-rata ${(hits / qs.length).toFixed(0)} hasil)`);
  btn.disabled = false;
});

// ---------- boot ----------
try { load(localStorage.getItem(KEY) ?? DEFAULT_CONFIG); }
catch { load(DEFAULT_CONFIG, 'Save lokal rusak, memakai pustaka bawaan'); }
