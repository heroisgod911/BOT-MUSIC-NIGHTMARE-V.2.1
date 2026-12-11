# HERTOD BOT (Ultra-Lightweight Edition)
<img width="1536" height="308" alt="1795311126571" src="https://github.com/user-attachments/assets/5edbec42-c791-4651-9e72-b25b07443983" />



[![CI](https://github.com/heroisgod911/BOT-MUSIC-NIGHTMARE-V.2.1/actions/workflows/ci.yml/badge.svg)](https://github.com/heroisgod911/BOT-MUSIC-NIGHTMARE-V.2.1/actions/workflows/ci.yml)
![Node.js](https://img.shields.io/badge/node-%3E%3D20.0.0-brightgreen)
![License](https://img.shields.io/badge/license-MIT-blue)

Bot musik Discord berbasis **Node.js (ESM)** dengan arsitektur **Zero-Bloat & Offloaded Processing** menggunakan **discord.js v14**, **Kazagumo + Shoukaku**, dan **External Lavalink v4 Nodes**. Dirancang ringan dan stabil untuk shared hosting / Pterodactyl (RAM 512 MB, Disk 1 GB, CPU 35%).

## Fitur Utama

- **Pemutaran & Antrean:** `join (j/connect)`, `leave (dc/disconnect/kick)`, `play (p)`, `pause`, `resume`, `skip (s)`, `stop`, `previous (prev)`, `seek`, `volume (vol)`, `queue (q)` dengan tombol pagination, `shuffle`, `loop` (`none` / `track` / `queue`), `remove (rm)`, `clear`, `nowplaying (np)` dengan tombol kontrol interaktif.
- **Filter Audio Real-Time (Lavalink Eksternal):** `filter (fx)` serta perintah langsung `bassboost`, `nightcore`, `vaporwave`, `8d`, `karaoke`, `tremolo`, `reset`.
- **Pengaturan Server & Status:** `247` (mode 24/7), `autoplay`, `djrole (dj)`, `nodes (status/ping)`, `help (h)`.
- **Dual Command Support:** Mendukung **Slash Command (`/`)** dan **Prefix Command** (default `h!`).
- **Multi-Instance Ready:** Jalankan beberapa token bot sekaligus dalam 1 proses Node.js lewat `DISCORD_TOKENS` (atau `DISCORD_TOKEN` dipisahkan koma).
- **Optimasi Memori & Shutdown Aman:** Pembatasan cache `discord.js` (`keepOverLimit` untuk bot dan listener voice), `sweepers` berkala, error guard global, cache database maksimal 500 guild, graceful shutdown (`SIGINT`/`SIGTERM`), serta flag V8 `--max-old-space-size=380 --optimize-for-size`.

## Struktur Proyek

```text
.
├── .github/
│   └── workflows/
│       └── ci.yml             # CI check sintaks, slash command, dan unit test
├── src/
│   ├── commands/
│   │   ├── filters.js         # Preset filter audio (Lavalink)
│   │   ├── index.js           # Loader command & builder Slash Command
│   │   ├── music.js           # Perintah musik & antrean
│   │   └── settings.js        # 24/7, autoplay, DJ role, status node, help
│   ├── events/
│   │   ├── discordEvents.js   # Ready, message, interaction, voice state
│   │   └── kazagumoEvents.js  # Lavalink node & player events
│   ├── utils/
│   │   ├── database.js        # MongoDB Atlas atau fallback JSON lokal
│   │   ├── helpers.js         # Embed, Now Playing, Queue, DJ check, player guards
│   │   └── nodeChecker.js     # Ringkasan node Lavalink & penggunaan RAM
│   ├── config.js              # Konfigurasi env & default public nodes
│   └── index.js               # Entry point, cache limits, graceful shutdown
├── tests/
│   └── bot.test.mjs           # Unit test bawaan Node.js (node:test, 0 devDependencies)
├── .editorconfig
├── .env.example               # Template environment variables
├── .gitattributes
├── .gitignore
├── LICENSE
├── package.json
├── package-lock.json
└── README.md
```

## Prasyarat

- **Node.js `>=20.0.0`**
- **Bot Token Discord** dari [Discord Developer Portal](https://discord.com/developers/applications)
  - Aktifkan **Message Content Intent** pada tab *Bot -> Privileged Gateway Intents* jika ingin menggunakan prefix command (misalnya `h!play`).
  - Undang bot dengan scope `bot` + `applications.commands` serta izin suara (`Connect`, `Speak`, `Send Messages`, `Embed Links`).

## Persiapan & Menjalankan Bot

1. **Clone repository dan install dependensi produksi saja:**
   ```bash
   git clone https://github.com/heroisgod911/BOT-MUSIC-NIGHTMARE-V.2.1.git
   cd BOT-MUSIC-NIGHTMARE-V.2.1
   npm ci --omit=dev
   ```
2. **Salin template environment:**
   ```bash
   cp .env.example .env
   ```
3. **Isi file `.env`:**
   - `DISCORD_TOKEN`: Token bot Discord Anda (untuk multi-instance, gunakan `DISCORD_TOKENS=TOKEN_1,TOKEN_2` atau pisahkan koma).
   - `PREFIX`: Prefix command (default `h!`).
   - `MONGODB_URI`: *(Opsional)* URI MongoDB Atlas. Jika kosong, bot otomatis memakai penyimpanan JSON lokal ringan (`data/settings.json`).
   - `LAVALINK_NODES`: *(Opsional)* JSON array node Lavalink v4 kustom. Jika kosong, menggunakan 3 node publik bawaan di `src/config.js`.
   - `DEFAULT_VOLUME`: Volume awal `1`–`150` (default `80`).
4. **Jalankan bot:**
   ```bash
   node --max-old-space-size=380 --optimize-for-size src/index.js
   ```

> **Tip Pterodactyl (RAM 500–512 MB):** Isi Startup Command panel dengan `node --max-old-space-size=380 --optimize-for-size src/index.js` secara langsung (tanpa `npm start`) agar tidak ada overhead RAM dari proses wrapper `npm`.

## Pengujian (Unit Test & Validasi)

Tidak membutuhkan `devDependencies` tambahan (memakai `node:test` bawaan Node.js):

```bash
npm run check:commands
npm test
```

## Lisensi

Proyek ini dirilis di bawah lisensi [MIT](LICENSE).
