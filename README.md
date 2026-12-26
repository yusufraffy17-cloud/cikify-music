# Cikify — Obsidian, Violet & Gold Music Web App (iPhone PWA + 24/7 Cloud Ready)

Web musik pribadi bernuansa hitam obsidian, ungu velvet, dan emas dengan:
- **1.032+ lagu terkurasi lintas 10 genre** + pencarian judul, artis, & identifikasi sepenggal lirik.
- **Lirik tersinkronisasi real-time** (gulir ke atas otomatis + geser timing `-0.5 / +0.5s`).
- **Antrean Putar Kustom** (tambah dari semua lagu, naik/turun urutan, hapus, acak) sinkron iPhone ↔ Laptop.
- **Pemilih 3 Jalur Audio** (Audio iPhone · Bluetooth / Headset · Audio Laptop).
- **Mode Background iPhone & Dynamic Island** (streaming audio native `HTTP 206` tanpa memenuhi memori HP).

---

## Cara Upload & Online 24 Jam (100% GRATIS, Tanpa Kartu Kredit, Tanpa Install Git)

Total proyek ini hanya **24 file (~3,1 MB)** dan **0 dependensi npm**, jadi bisa langsung di-upload lewat browser!

### Langkah 1 — Upload ke GitHub (Gratis, 1 Menit)
1. Buka **[github.com](https://github.com)** lalu login / daftar akun gratis.
2. Klik tombol **`+`** di kanan atas → **New repository**.
3. Isi **Repository name**: `cikify-music`, pilih **Public**, lalu klik **Create repository**.
4. Di halaman repo baru, klik tautan **`uploading an existing file`**.
5. Buka folder `d:\kumpulan project\musik cik` di File Explorer Windows, pilih **semua file & folder di dalamnya** (`data`, `public`, `scripts`, `uploads`, `.gitignore`, `package.json`, `README.md`, `render.yaml`, `server.js`), lalu **seret (drag & drop)** ke kotak upload di GitHub.
6. Tunggu semua 24 file terunggah, lalu klik tombol hijau **Commit changes**.

### Langkah 2 — Online-kan 24 Jam di Render.com (Gratis, Tanpa Kartu Kredit)
1. Buka **[render.com](https://render.com)** → klik **Get Started for Free** → pilih **Sign in with GitHub**.
2. Klik **New +** → pilih **Blueprint** (atau **Web Service**).
   - Jika pilih **Blueprint**: pilih repo `cikify-music` → klik **Apply** (otomatis membaca `render.yaml` dengan paket **Free**).
   - Jika pilih **Web Service**: pilih repo `cikify-music` → pastikan **Runtime: Node**, **Start Command: `node server.js`**, **Instance Type: Free ($0/month)** → klik **Deploy Web Service**.
3. Tunggu ~1 menit sampai status berubah menjadi **Live**.
4. Kamu langsung mendapat link HTTPS permanen seperti `https://cikify-music-xxxx.onrender.com`!

### Langkah 3 — Pasang di iPhone (4G/5G Tanpa Laptop)
1. Buka link `https://cikify-music-xxxx.onrender.com` di **Safari iPhone**.
2. Ketuk tombol **Share** (ikon kotak panah ke atas) → **Add to Home Screen** → **Add**.
3. Selesai! Cikify sekarang aktif 24 jam lewat 4G/5G tanpa perlu menyalakan laptop lagi.

### Langkah 4 (Opsional, Gratis) — Agar Tidak Pernah Tidur (24/7 Instan)
Di paket gratis Render, server tidur jika 15 menit tidak dibuka (bangun ~25 detik saat dibuka lagi). Agar selalu siap instan:
1. Daftar gratis di **[uptimerobot.com](https://uptimerobot.com)** (tanpa kartu kredit).
2. Klik **Add New Monitor** → **HTTP(s)** → masukkan URL `https://cikify-music-xxxx.onrender.com/health` → interval **5 minutes** → **Create Monitor**.

### Langkah 5 (Opsional, Gratis Tanpa Kartu Kredit) — Lagu Background & Dynamic Island
Untuk lagu yang **bebas iklan**, tetap bunyi saat **layar iPhone mati / pindah app**, dan muncul di **Dynamic Island** (0 MB memori iPhone):
1. Di repo GitHub `cikify-music` kamu → klik **Releases** (kanan) → **Create a new release** → isi tag `audio-v1` → seret file `.mp3` / `.m4a` ke kotak **Attach binaries** → klik **Publish release**.
2. Klik kanan file `.mp3` di halaman release → **Copy link address**.
3. Di Cikify → buka menu **Koleksi → Background iPhone → `+ Upload MP3 / Link Cloud` → tab Link Stream Cloud** → tempel link tersebut → simpan!

---

## Menjalankan Secara Lokal di Laptop
```bash
node server.js
```
Buka `http://localhost:3000` di Laptop, atau alamat `http://<ip-lan>.sslip.io:3000` di Safari iPhone pada Wi-Fi yang sama.
