# Worker AI autonomous (Ollama) — Peta Semarang

Mengumpulkan **informasi publik** Kota Semarang (berita & kejadian, bisnis/ekonomi/wisata,
cuaca/peringatan dini) dari feed berita publik, lalu memakai model **Ollama** untuk
meringkas + mengklasifikasi + mengenali lokasi, menyimpannya ke **database SQLite**, dan
mengekspor **JSON** yang dibaca aplikasi peta.

> **Batas yang disengaja:** hanya berita/informasi publik. Ringkasan dibuat tanpa nama
> orang. Tidak menilai rekaman CCTV sebagai "kejahatan" dan tidak menyimpan data individu.
> Setiap item ditandai di aplikasi sebagai "otomatis — belum diverifikasi".

## Arsitektur

```
Google News RSS (publik)                 server (187.77.141.241 / host Peta_112)
        │  fetch                     ┌───────────────────────────────────────┐
        └───────────────────────────►  ollama_worker.py                      │
                                     │     │ POST /api/generate               │
   Ollama (187.77.141.241:11434) ◄──┼─────┘ (ringkas, klasifikasi, lokasi)   │
                                     │     │ geocode via geo_index.json       │
                                     │     ▼                                  │
                                     │  auto.db (SQLite)  ──►  auto_info.json │
                                     └───────────────────────────────────────┘
                                                                    │ (disajikan nginx)
   aplikasi peta  (js/auto.js)  ◄── fetch data/auto/auto_info.json ─┘
```

Front-end **tidak** memanggil Ollama langsung (menghindari CORS & mixed-content). Semua
pemanggilan Ollama dilakukan server-to-server oleh worker.

## Prasyarat
- Python 3 (hanya pustaka standar — tidak perlu `pip install`).
- Server Ollama aktif & model sudah ter-*pull*. Cek:
  ```bash
  curl http://187.77.141.241:11434/api/tags
  ```
- `geo_index.json` (sudah ada di folder ini; dibuat dari data wilayah/jalan aplikasi).

## Konfigurasi (environment variable)
| Variabel | Default | Keterangan |
|---|---|---|
| `OLLAMA_URL` | `http://187.77.141.241:11434` | Alamat server Ollama |
| `OLLAMA_MODEL` | `qwen3.5-abliterated:4b` | Model yang dipakai (sesuaikan dgn `api/tags`) |
| `OUT_PATH` | `../data/auto/auto_info.json` | File JSON yang dibaca aplikasi (arahkan ke folder Peta_112 di web root) |
| `DB_PATH` | `./auto.db` | File database SQLite |
| `GEO_PATH` | `./geo_index.json` | Indeks geocoding |
| `INTERVAL` | `1800` | Jeda antar siklus (detik) saat mode `--loop` |
| `MAX_PER_RUN` | `20` | Maksimum item baru yang diproses Ollama per siklus |

## Menjalankan

Sekali (uji):
```bash
cd /path/ke/Peta_112/server
OLLAMA_URL=http://187.77.141.241:11434 \
OLLAMA_MODEL=qwen3.5-abliterated:4b \
OUT_PATH=/var/www/html/Peta_112/data/auto/auto_info.json \
DB_PATH=/var/lib/peta112/auto.db \
python3 ollama_worker.py --once
```

Terus-menerus (autonomous):
```bash
... python3 ollama_worker.py --loop
```

### Jadikan layanan systemd (disarankan, 24 jam)
`/etc/systemd/system/peta-ollama.service`:
```ini
[Unit]
Description=Peta Semarang - worker AI Ollama
After=network-online.target

[Service]
Type=simple
Environment=OLLAMA_URL=http://187.77.141.241:11434
Environment=OLLAMA_MODEL=qwen3.5-abliterated:4b
Environment=OUT_PATH=/var/www/html/Peta_112/data/auto/auto_info.json
Environment=DB_PATH=/var/lib/peta112/auto.db
WorkingDirectory=/var/www/html/Peta_112/server
ExecStart=/usr/bin/python3 ollama_worker.py --loop
Restart=on-failure
RestartSec=30

[Install]
WantedBy=multi-user.target
```
Lalu:
```bash
sudo mkdir -p /var/lib/peta112
sudo systemctl daemon-reload
sudo systemctl enable --now peta-ollama.service
journalctl -u peta-ollama -f      # lihat log
```

### Alternatif cron (satu siklus tiap 30 menit)
```
*/30 * * * * cd /var/www/html/Peta_112/server && OUT_PATH=/var/www/html/Peta_112/data/auto/auto_info.json DB_PATH=/var/lib/peta112/auto.db /usr/bin/python3 ollama_worker.py --once >> /var/log/peta-ollama.log 2>&1
```

## Memperbarui indeks geocoding
Bila data wilayah/jalan aplikasi berubah, buat ulang `geo_index.json` dari root proyek:
```bash
node -e 'global.window={};require("./data/wilayah.js");require("./data/jalan.js");
const W=window.DATA_WILAYAH,J=window.DATA_JALAN;
const kec=W.kecamatan.features.map(f=>({name:f.properties.name,id:f.properties.id,lng:f.properties.label[0],lat:f.properties.label[1]}));
const by=Object.fromEntries(kec.map(k=>[k.id,k.name]));
const kel=W.kelurahan.features.map(f=>({name:f.properties.name,kec:by[f.properties.kec]||"",lng:f.properties.label[0],lat:f.properties.label[1]}));
const seen={},jalan=[];for(const r of J){if(!r.n||seen[r.n])continue;seen[r.n]=1;jalan.push({name:r.n,lng:r.x,lat:r.y});}
require("fs").writeFileSync("server/geo_index.json",JSON.stringify({generated:new Date().toISOString().slice(0,10),kecamatan:kec,kelurahan:kel,jalan:jalan}));'
```

## Database
Tabel `info` (satu baris per berita): `id, kat, judul, ringkasan, lokasi, presisi, x, y,
url, sumber, tanggal, dibuat, ai_model, dipakai`. Tabel `runs` mencatat tiap siklus
(`waktu, ditemukan, baru, diproses, error`). Lihat `schema.sql`.

## Catatan
- Model Ollama **tidak** punya akses internet; yang mengambil berita adalah worker (RSS),
  model hanya meringkas/mengklasifikasi teks yang diberikan.
- Item yang tidak relevan dengan Kota Semarang otomatis diabaikan.
- Hormati volume permintaan ke sumber publik; `MAX_PER_RUN` membatasi beban.
