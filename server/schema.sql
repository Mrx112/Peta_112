-- Skema database worker AI autonomous (SQLite).
-- Dibuat otomatis oleh ollama_worker.py; file ini hanya referensi.

CREATE TABLE IF NOT EXISTS info (
    id        TEXT PRIMARY KEY,   -- hash dari URL (dedup)
    kat       TEXT,               -- kategori: kriminal, banjir, cuaca, ekonomi, wisata, ...
    judul     TEXT,
    ringkasan TEXT,               -- ringkasan AI, tanpa nama orang
    lokasi    TEXT,               -- nama lokasi yang dikenali
    presisi   TEXT,               -- jalan | kelurahan | kecamatan | kota
    x         REAL,               -- bujur (lng)
    y         REAL,               -- lintang (lat)
    url       TEXT,
    sumber    TEXT,               -- nama media
    tanggal   TEXT,               -- YYYY-MM-DD (dari feed)
    dibuat    TEXT,               -- waktu ISO saat disimpan
    ai_model  TEXT,               -- model Ollama yang dipakai
    dipakai   INTEGER DEFAULT 1   -- 1 = ditampilkan, 0 = tidak relevan/diabaikan
);

CREATE TABLE IF NOT EXISTS runs (
    waktu     TEXT,
    ditemukan INTEGER,  -- total item RSS terlihat
    baru      INTEGER,  -- item yang belum pernah ada
    diproses  INTEGER,  -- item yang dikirim ke Ollama
    error     TEXT
);

CREATE INDEX IF NOT EXISTS idx_info_tanggal ON info(tanggal DESC);
CREATE INDEX IF NOT EXISTS idx_info_kat ON info(kat);
