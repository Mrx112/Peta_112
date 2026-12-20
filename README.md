# Peta_112 — Peta Jelajah Semarang

Sistem peta Kota Semarang: situs web 3D (MapLibre) + server (worker AI Ollama) + **aplikasi Android (Flutter)**.

## Isi repo
- `index.html`, `css/`, `js/`, `data/` — aplikasi web (dideploy ke server, HTTPS via Tailscale).
- `data/api/*.json` — endpoint data (dikonsumsi aplikasi Android).
- `server/` — worker AI Ollama (systemd), skrip setup server, geo index.
- `android_app/` — aplikasi Android native (Flutter).
- `.github/workflows/build-apk.yml` — build APK otomatis di cloud.
- `deploy_all.bat` — deploy web + server dari Windows (satu perintah).

## Aplikasi Android (Flutter)
Fitur: Peta (MapLibre/OSM), **Posisi saya (GPS)**, **Jelajah otomatis** (fog-of-war: area yang dilewati ditandai + tanggal, tersimpan lokal), **Pencarian tempat & alamat** (gaya Google Maps, data OpenStreetMap/Nominatim), **Berita**, **Dashboard AI**, **Lapor kejadian**. Terhubung ke server: `https://mrx112.tailb051db.ts.net/Peta_112`.

- Minimal Android 5.0 (API 21) ke atas — mendukung banyak versi.
- APK dibangun otomatis oleh GitHub Actions (tak perlu Flutter di PC).

### Cara mendapatkan APK
1. Push repo ini ke GitHub.
2. Buka tab **Actions → Build APK Peta Semarang** (jalan otomatis, atau tekan *Run workflow*).
3. Setelah selesai, unduh artifact **`peta-semarang-apk`** (berisi `app-release.apk`).
4. Pasang di HP (aktifkan "Install dari sumber tak dikenal").

Membuat rilis ber-APK: beri tag `vX.Y.Z` lalu push tag — APK dilampirkan ke GitHub Release.

## Deploy web + server
Jalankan `deploy_all.bat` di Windows (butuh password sudo server sekali).
