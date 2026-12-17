// Run: node web/core.test.js
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { matchTracks, norm } from './catalog.js';
import { DEFAULT_CONFIG, parseSave, serializeSave, linearSearch, SearchIndex, syntheticLibrary } from './core.js';

// Round-trip the team's real save file.
const raw = readFileSync(new URL('../save/config2.txt', import.meta.url), 'utf8');
const { lib, state, missing } = parseSave(raw);
assert.equal(missing, 4); // config2 references album "AM", which it renamed to "Suck It and See"
assert.equal(lib.songs.length, 19);
assert.equal(state.current, null); // its current song is one of those dangling refs
assert.equal(state.queue.length, 3);
assert.equal(lib.songs[state.history.at(-1)].title, '505'); // first listed = stack top
assert.deepEqual(state.playlists.map(p => [p.name, p.songs.length]), [['BLACKPINK My Top Three', 3], ['Arctic Monkeys My Top 5', 2], ['Mixed Playlist', 0]]);
const again = parseSave(serializeSave(lib, state));
assert.equal(serializeSave(again.lib, again.state), serializeSave(lib, state));

// Player semantics.
const d = parseSave(DEFAULT_CONFIG);
const p = d.state, [a, b, c] = [0, 1, 2];
p.playSong(a); p.enqueue(b); p.enqueue(c);
assert.ok(p.next()); assert.equal(p.current, b); assert.deepEqual(p.history, [a]);
assert.ok(p.prev()); assert.equal(p.current, a); assert.deepEqual(p.queue, [b, c]);
assert.ok(!p.prev());
assert.ok(p.swap(p.queue, 0, 1)); assert.deepEqual(p.queue, [c, b]);
assert.ok(!p.addToPlaylist(p.playlists[0], p.playlists[0].songs[0])); // no duplicates
assert.equal(p.createPlaylist('my top three'), null); // case-insensitive unique

// Index must return exactly what a full scan returns.
const { lib: big, queries } = syntheticLibrary(5000);
const idx = new SearchIndex(big);
for (const q of [...queries, 'zzz', '', 'BORN pink']) assert.deepEqual(idx.search(q), linearSearch(big, q), q);
assert.deepEqual(new SearchIndex(lib).search('pink ven').map(i => lib.songs[i].title), ['Pink Venom']);

// Catalog matching: tolerant to "(with ...)", "(feat. ...)", " - EP", and prefers the same album.
const r = (trackName, collectionName, artistName = 'BLACKPINK') => ({ kind: 'song', previewUrl: trackName + '@' + collectionName, trackName, collectionName, artistName });
const m = matchTracks(d.lib.songs, [
  r('Pink Venom', 'Pink Venom - Single'), r('Pink Venom', 'BORN PINK'), r('Ice Cream', 'THE ALBUM', 'BLACKPINK & Selena Gomez'),
  r('Bet You Wanna (feat. Cardi B)', 'THE ALBUM'), r('Arabella', 'AM', 'Someone Else'),
]);
const got = Object.fromEntries([...m].map(([id, x]) => [d.lib.songs[id].title, x.previewUrl]));
assert.deepEqual(got, { 'Pink Venom': 'Pink Venom@BORN PINK', 'Ice Cream (with Selena Gomez)': 'Ice Cream@THE ALBUM', 'Bet You Wanna (Feat. Cardi B)': 'Bet You Wanna (feat. Cardi B)@THE ALBUM' });
assert.equal(norm('THE ALBUM - EP'), norm('the album'));

console.log('core tests passed');
