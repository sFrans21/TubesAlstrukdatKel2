// Audio previews + artwork from the iTunes Search API (free, no key, CORS-enabled, 30 s previews).
// One request per artist covers most of the library; only misses are looked up per song.

const API = 'https://itunes.apple.com/search';

// "Ice Cream (with Selena Gomez)" and "Ice Cream" should match; so should "THE ALBUM" and "THE ALBUM - EP".
export const norm = (s) => s.toLowerCase()
  .replace(/\s+-\s+(single|ep)$/, '')
  .replace(/[([].*?[)\]]/g, '')
  .replace(/\s(feat|ft|with)\.?\s.*$/, '')
  .replace(/[^a-z0-9]+/g, '');

const art = (url) => url?.replace(/\/\d+x\d+bb\./, '/600x600bb.');
export const toMeta = (r) => ({ u: r.previewUrl, a: art(r.artworkUrl100), ms: r.trackTimeMillis });

// Pure: pick the best iTunes result for each song. Returns Map(songId -> result).
export function matchTracks(songs, results) {
  const byTitle = new Map();
  for (const r of results) {
    if (r.kind !== 'song' || !r.previewUrl) continue;
    const k = norm(r.trackName);
    if (!byTitle.has(k)) byTitle.set(k, []);
    byTitle.get(k).push(r);
  }
  const out = new Map();
  for (const s of songs) {
    const artist = norm(s.artist);
    const cands = (byTitle.get(norm(s.title)) ?? []).filter(r => norm(r.artistName).startsWith(artist));
    const best = cands.find(r => norm(r.collectionName) === norm(s.album)) ?? cands[0];
    if (best) out.set(s.id, best);
  }
  return out;
}

async function search(term, limit) {
  const res = await fetch(`${API}?${new URLSearchParams({ term, entity: 'song', limit, country: 'US' })}`);
  if (!res.ok) throw new Error(`iTunes ${res.status}`);
  return (await res.json()).results;
}

export class Catalog {
  constructor(storageKey = 'wayangwave-meta') {
    this.key = storageKey;
    try { this.cache = JSON.parse(localStorage.getItem(storageKey)) ?? {}; } catch { this.cache = {}; }
    this.pending = new Map();
  }
  get(song) { return this.cache[song.key] || null; } // {u: previewUrl, a: artworkUrl, ms} or null
  known(song) { return song.key in this.cache; }
  save() { localStorage.setItem(this.key, JSON.stringify(this.cache)); }

  // Bulk: one request per artist that still has unresolved songs.
  async prefetch(lib, onUpdate) {
    const todo = new Map();
    for (const s of lib.songs) if (!this.known(s)) (todo.get(s.artist) ?? todo.set(s.artist, []).get(s.artist)).push(s);
    for (const [artist, songs] of todo) {
      try {
        const hits = matchTracks(songs, await search(artist, 200));
        for (const [id, r] of hits) this.cache[lib.songs[id].key] = toMeta(r);
        this.save(); onUpdate();
      } catch { /* offline or rate-limited: songs fall back to the silent clock */ }
    }
    // shortcut: misses are resolved one by one with a pause to respect iTunes' ~20 req/min; fine for small libraries.
    for (const s of lib.songs) {
      if (this.known(s)) continue;
      await this.resolve(s);
      onUpdate();
      await new Promise(r => setTimeout(r, 3000));
    }
  }

  // Single song lookup, deduplicated while in flight. Caches misses as 0 so we don't ask again.
  resolve(song) {
    if (this.known(song)) return Promise.resolve(this.get(song));
    if (!this.pending.has(song.key)) {
      this.pending.set(song.key, search(`${song.artist} ${song.title}`, 10).then(results => {
        const r = matchTracks([{ ...song, id: 0 }], results).get(0);
        this.cache[song.key] = r ? toMeta(r) : 0;
        this.save();
        return this.get(song);
      }).catch(() => null).finally(() => this.pending.delete(song.key)));
    }
    return this.pending.get(song.key);
  }

  // Import a whole artist from the catalog: albums -> tracks in track order.
  async importArtist(lib, query) {
    const results = (await search(query, 200)).filter(r => r.kind === 'song' && r.previewUrl);
    if (!results.length) return null;
    const q = norm(query);
    const count = new Map();
    for (const r of results) if (norm(r.artistName).includes(q)) count.set(r.artistName, (count.get(r.artistName) ?? 0) + 1);
    const artist = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? results[0].artistName;
    const mine = results.filter(r => r.artistName === artist)
      .sort((a, b) => a.collectionName.localeCompare(b.collectionName) || a.discNumber - b.discNumber || a.trackNumber - b.trackNumber);
    let added = 0;
    for (const r of mine) {
      const album = r.collectionName.replace(/\s+-\s+(Single|EP)$/, '');
      const before = lib.songs.length;
      const id = lib.add(artist, album, r.trackName);
      if (lib.songs.length > before) added++;
      this.cache[lib.songs[id].key] = toMeta(r);
    }
    this.save();
    return { artist, added };
  }
}
