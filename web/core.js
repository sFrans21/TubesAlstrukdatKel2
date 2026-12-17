// WayangWave core: library, player state, save format, and search index.
// Pure module (no DOM) so it runs in the browser and in Node tests.

export const DEFAULT_CONFIG = `2
2 BLACKPINK
4 BORN PINK
Pink Venom
Shut Down
Typa Girl
Ready For Love
3 THE ALBUM
How You Like That
Ice Cream (with Selena Gomez)
Bet You Wanna (Feat. Cardi B)
3 Arctic Monkeys
5 Favourite Worst Nightmare
Brianstorm
Teddy Picker
Fluorescent Adolescent
Old Yellow Bricks
505
4 Humbug
My Propeller
Crying Lightning
Secret Door
Pretty Visitors
3 AM
Do I Wanna Know?
R U Mine?
Arabella
-
0
0
1
3 My Top Three
BLACKPINK;THE ALBUM;How You Like That
BLACKPINK;BORN PINK;Typa Girl
Arctic Monkeys;AM;R U Mine?
`;

const songKey = (artist, album, title) => `${artist};${album};${title}`;

// Library: flat song array + O(1) key lookup (the C version scanned artist→album→song).
export class Library {
  constructor() {
    this.songs = [];          // {id, artist, album, title, key}
    this.byKey = new Map();   // "artist;album;title" -> id
    this.artists = new Map(); // artist -> Map(album -> [songId])
  }
  add(artist, album, title) {
    const key = songKey(artist, album, title);
    if (this.byKey.has(key)) return this.byKey.get(key);
    const id = this.songs.length;
    this.songs.push({ id, artist, album, title, key });
    this.byKey.set(key, id);
    if (!this.artists.has(artist)) this.artists.set(artist, new Map());
    const albums = this.artists.get(artist);
    if (!albums.has(album)) albums.set(album, []);
    albums.get(album).push(id);
    return id;
  }
  find(key) {
    const [a = '', b = '', c = ''] = key.split(';').map(s => s.trim());
    return this.byKey.get(songKey(a, b, c));
  }
}

const header = (line, what) => {
  const m = /^(\d+)\s+(.+)$/.exec(line.trim());
  if (!m) throw new Error(`Format ${what} tidak valid: "${line}"`);
  return [Number(m[1]), m[2].trim()];
};

// Parses the WayangWave save format (see save/*.txt). Library section is required,
// player sections (current song, queue, history, playlists) are optional.
export function parseSave(text) {
  const lines = text.split(/\r?\n/);
  let i = 0;
  const next = () => (i < lines.length ? lines[i++] : undefined);
  const count = (what) => {
    const v = next();
    if (v === undefined || v.trim() === '') return 0;
    const n = parseInt(v, 10);
    if (Number.isNaN(n) || n < 0) throw new Error(`Jumlah ${what} tidak valid: "${v}"`);
    return n;
  };
  const lib = new Library();
  const nArtist = count('penyanyi');
  for (let a = 0; a < nArtist; a++) {
    const [nAlbum, artist] = header(next() ?? '', 'penyanyi');
    for (let b = 0; b < nAlbum; b++) {
      const [nSong, album] = header(next() ?? '', 'album');
      for (let s = 0; s < nSong; s++) {
        const title = next();
        if (title === undefined) throw new Error('File berakhir sebelum semua lagu terbaca');
        lib.add(artist, album, title.trim());
      }
    }
  }
  const state = new Player(lib);
  let missing = 0;
  const resolve = (k) => { const id = lib.find(k); if (id === undefined) missing++; return id; };
  const cur = next();
  if (cur !== undefined && cur.trim() && cur.trim() !== '-') state.current = resolve(cur) ?? null;
  for (let n = count('queue'); n > 0; n--) { const id = resolve(next() ?? ''); if (id !== undefined) state.queue.push(id); }
  const hist = [];
  for (let n = count('riwayat'); n > 0; n--) { const id = resolve(next() ?? ''); if (id !== undefined) hist.push(id); }
  state.history = hist.reverse(); // file lists the stack top first
  for (let n = count('playlist'); n > 0; n--) {
    const [nSong, name] = header(next() ?? '', 'playlist');
    const pl = state.createPlaylist(name);
    for (let s = 0; s < nSong; s++) { const id = resolve(next() ?? ''); if (id !== undefined) state.addToPlaylist(pl, id); }
  }
  return { lib, state, missing };
}

export function serializeSave(lib, st) {
  const out = [String(lib.artists.size)];
  for (const [artist, albums] of lib.artists) {
    out.push(`${albums.size} ${artist}`);
    for (const [album, ids] of albums) {
      out.push(`${ids.length} ${album}`);
      for (const id of ids) out.push(lib.songs[id].title);
    }
  }
  const k = (id) => lib.songs[id].key;
  out.push(st.current === null ? '-' : k(st.current));
  out.push(String(st.queue.length), ...st.queue.map(k));
  out.push(String(st.history.length), ...[...st.history].reverse().map(k));
  out.push(String(st.playlists.length));
  for (const pl of st.playlists) out.push(`${pl.songs.length} ${pl.name}`, ...pl.songs.map(k));
  return out.join('\n') + '\n';
}

// Player state: queue (array FIFO), history (stack), playlists (ordered lists + Set for O(1) duplicate check).
export class Player {
  constructor(lib) {
    this.lib = lib;
    this.current = null;
    this.queue = [];
    this.history = [];
    this.playlists = []; // {name, songs: [id], set: Set<id>}
    this.source = null;  // playlist name the queue came from (STATUS)
  }
  playSong(id) { this.current = id; this.queue = []; this.history = []; this.source = null; }
  playPlaylist(pl) {
    if (!pl.songs.length) return false;
    [this.current, ...this.queue] = pl.songs;
    this.history = [];
    this.source = pl.name;
    return true;
  }
  next() {
    if (!this.queue.length) return false; // C version: replays the current song
    if (this.current !== null) this.history.push(this.current);
    this.current = this.queue.shift();
    return true;
  }
  prev() {
    if (!this.history.length) return false;
    if (this.current !== null) this.queue.unshift(this.current);
    this.current = this.history.pop();
    return true;
  }
  enqueue(id) { this.queue.push(id); }
  removeQueue(i) { return i >= 0 && i < this.queue.length ? this.queue.splice(i, 1)[0] : undefined; }
  swap(list, i, j) {
    if (i < 0 || j < 0 || i >= list.length || j >= list.length) return false;
    [list[i], list[j]] = [list[j], list[i]];
    return true;
  }
  clearQueue() { this.queue = []; this.source = null; }
  queuePlaylist(pl) { this.queue.push(...pl.songs); }
  createPlaylist(name) {
    name = name.trim();
    if (!name || this.playlists.some(p => p.name.toLowerCase() === name.toLowerCase())) return null;
    const pl = { name, songs: [], set: new Set() };
    this.playlists.push(pl);
    return pl;
  }
  addToPlaylist(pl, id) {
    if (pl.set.has(id)) return false;
    pl.set.add(id); pl.songs.push(id);
    return true;
  }
  removeFromPlaylist(pl, i) {
    const [id] = pl.songs.splice(i, 1);
    if (id !== undefined) pl.set.delete(id);
  }
  deletePlaylist(pl) { this.playlists = this.playlists.filter(p => p !== pl); }
}

// ---------- Search ----------
const MAX_PREFIX = 16;
export const tokenize = (s) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .split(/[^a-z0-9]+/).filter(Boolean);
const haystack = (song) => tokenize(`${song.title} ${song.album} ${song.artist}`);

// Baseline: what the C program does conceptually — visit every song, compare words.
export function linearSearch(lib, query) {
  const q = tokenize(query);
  if (!q.length) return [];
  const res = [];
  for (const song of lib.songs) {
    const words = (song.words ??= haystack(song)); // cached so the benchmark compares search, not tokenizing
    if (q.every(t => words.some(w => w.startsWith(t.slice(0, MAX_PREFIX))))) res.push(song.id);
  }
  return res;
}

// Inverted prefix index: every word prefix -> sorted posting list of song ids.
// Query cost depends on result size, not library size.
export class SearchIndex {
  constructor(lib) {
    this.map = new Map();
    for (const song of lib.songs) {
      for (const w of new Set(haystack(song))) {
        for (let n = 1; n <= Math.min(w.length, MAX_PREFIX); n++) {
          const p = w.slice(0, n);
          let list = this.map.get(p);
          if (!list) this.map.set(p, (list = []));
          if (list[list.length - 1] !== song.id) list.push(song.id); // ids arrive ascending
        }
      }
    }
  }
  search(query) {
    const lists = [];
    for (const t of new Set(tokenize(query))) {
      const l = this.map.get(t.slice(0, MAX_PREFIX));
      if (!l) return [];
      lists.push(l);
    }
    if (!lists.length) return [];
    lists.sort((a, b) => a.length - b.length);
    let res = lists[0];
    for (let k = 1; k < lists.length; k++) res = intersect(res, lists[k]);
    return res;
  }
}

// Galloping intersection of two ascending lists: O(small * log(big)).
function intersect(small, big) {
  const out = [];
  let lo = 0;
  for (const x of small) {
    let hi = big.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (big[mid] < x) lo = mid + 1; else hi = mid; }
    if (lo === big.length) break;
    if (big[lo] === x) out.push(x);
  }
  return out;
}

// Synthetic library for the benchmark (deterministic PRNG so runs are comparable).
export function syntheticLibrary(nSongs, seed = 42) {
  let s = seed >>> 0;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const syl = ['ka', 'ra', 'ma', 'si', 'wa', 'yang', 'ge', 'lo', 'nu', 'ta', 'ri', 'pe', 'do', 'ban', 'su', 'lin', 'kar', 'ja', 'mo', 'te'];
  const word = () => Array.from({ length: 2 + Math.floor(rnd() * 2) }, () => syl[Math.floor(rnd() * syl.length)]).join('');
  const phrase = (n) => Array.from({ length: n }, word).map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
  const lib = new Library();
  while (lib.songs.length < nSongs) {
    const artist = phrase(2);
    for (let a = 0; a < 3 && lib.songs.length < nSongs; a++) {
      const album = phrase(2);
      for (let t = 0; t < 12 && lib.songs.length < nSongs; t++) lib.add(artist, album, phrase(3));
    }
  }
  return { lib, queries: Array.from({ length: 200 }, () => word().slice(0, 2 + Math.floor(rnd() * 4)) + (rnd() < 0.4 ? ' ' + word().slice(0, 3) : '')) };
}
