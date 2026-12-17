# Tugas Besar Alstrukdat Kel 2: WayangWave

```
int main(){
      printf("semoga ga keos aminnnn");
}
```

### Partisipan:

Samuel Franciscus Togar Hasurungan

Muhammad Faishal Firdaus

Khayla Belva Annandira

Adinda Khairunnisa Indraputri

Muhammad Daffa Kusuma Atmaja

### Deskripsi Singkat:

**WayangWave adalah sebuah program service pemutaran musik yang terinspirasi dari aplikasi pemutar lagu ternama seperti**

**Spotify, Apple Music, dan software- lainnya.**

**WayangWave memiliki 5 fungsi utama:**

1.Memutar lagu

2.Menampilkan daftar lagu

3.Membuat dan menghapus playlist

4.Mengatur urutan dimainkannya lagu

5.Menampilkan status dari aplikasi

### Versi Web (`web/`)

Versi web statis WayangWave (HTML + JavaScript, tanpa server/build). Fitur yang sama dengan versi C:
LIST, PLAY SONG/ALBUM/PLAYLIST, QUEUE (tambah, hapus, tukar urutan, kosongkan, masukkan playlist),
SONG NEXT/PREV, PLAYLIST (create, add, swap, remove, delete), STATUS (bar "sedang diputar"),
serta LOAD/SAVE memakai **format file `.txt` yang sama** dengan folder `save/`. State juga tersimpan otomatis di browser.

Lagu benar-benar berbunyi: pratinjau 30 detik + cover album diambil otomatis dari iTunes Search API
(gratis, tanpa API key). Penyanyi baru bisa ditambahkan lewat "+ penyanyi dari katalog" tanpa mengetik lagu satu per satu.
Lagu yang tidak tersedia di katalog tetap bisa "diputar" dalam mode senyap.

Optimasi:
- **Pencarian instan dengan indeks prefix** (hash map `prefix kata → daftar ID lagu` + irisan biner).
  Versi C memindai penyanyi → album → lagu satu per satu (O(jumlah lagu)); indeks hanya bergantung pada jumlah hasil.
  Tombol **Uji kecepatan** membandingkan keduanya pada 10k–300k lagu sintetis (ratusan kali lebih cepat di 100k lagu).
- Metadata audio diambil **1 request per penyanyi** (bukan per lagu), dicocokkan ke pustaka, dan di-cache di browser.
- Lookup `Penyanyi;Album;Lagu` → lagu O(1) memakai `Map` saat memuat queue/riwayat/playlist.
- Cek duplikat lagu di playlist O(1) memakai `Set`.

Jalankan lokal:

```
python -m http.server 8173 --directory web
```

Tes: `node web/core.test.js`

Deploy: setiap push ke `main` otomatis terbit ke GitHub Pages lewat `.github/workflows/pages.yml`
(aktifkan sekali di *Settings → Pages → Source: GitHub Actions*). Folder `web/` juga bisa langsung diunggah ke Netlify/Vercel.
