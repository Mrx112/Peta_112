#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Worker autonomous: mengumpulkan INFORMASI PUBLIK tentang Kota Semarang dari
feed berita publik (Google News RSS), lalu memakai model Ollama untuk
meringkas + mengklasifikasi + mengenali lokasi, menyimpannya ke database
SQLite, dan mengekspor JSON yang dibaca aplikasi peta.

PENTING (batas etis yang disengaja):
  - Hanya memproses BERITA/INFORMASI PUBLIK. Bukan alat pelacak/pemantau individu.
  - Ringkasan dibuat TANPA nama korban/pelaku/orang pribadi.
  - Tidak menilai rekaman CCTV sebagai "kejahatan" dan tidak menyimpan data orang.

Hanya memakai pustaka standar Python 3 (tidak perlu pip install).

Jalankan di SERVER (bukan dari aplikasi web). Contoh:
  OLLAMA_URL=http://187.77.141.241:11434 OLLAMA_MODEL=qwen3.5-abliterated:4b \
  OUT_PATH=/var/www/html/Peta_112/data/auto/auto_info.json \
  DB_PATH=/var/lib/peta112/auto.db \
  python3 ollama_worker.py --once
Tambah --loop untuk berjalan terus (pakai INTERVAL detik).
"""
import os, sys, json, time, sqlite3, hashlib, re, html, urllib.request, urllib.parse
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))

# ---------------- Konfigurasi (via environment variable) ----------------
OLLAMA_URL   = os.environ.get("OLLAMA_URL", "http://187.77.141.241:11434").rstrip("/")
OLLAMA_MODEL = os.environ.get("OLLAMA_MODEL", "qwen3.5-abliterated:4b")
DB_PATH      = os.environ.get("DB_PATH", os.path.join(HERE, "auto.db"))
OUT_PATH     = os.environ.get("OUT_PATH", os.path.join(HERE, "..", "data", "auto", "auto_info.json"))
GEO_PATH     = os.environ.get("GEO_PATH", os.path.join(HERE, "geo_index.json"))
INTERVAL     = int(os.environ.get("INTERVAL", "1800"))        # detik antar siklus (mode --loop)
MAX_PER_RUN  = int(os.environ.get("MAX_PER_RUN", "20"))       # batas item baru yang diproses Ollama / siklus
OUT_LIMIT    = int(os.environ.get("OUT_LIMIT", "250"))        # item terbaru yang diekspor ke JSON
TIMEOUT      = int(os.environ.get("HTTP_TIMEOUT", "60"))
UA           = "PetaSemarangBot/1.0 (+autonomous public-news aggregator)"

# Kueri pencarian publik per kategori (Google News RSS, bahasa Indonesia).
# Kategori legit yang disetujui: berita/kejadian, bisnis/ekonomi/wisata, cuaca/peringatan.
QUERIES = {
    "kejadian":   ["kriminal Semarang", "kecelakaan Semarang", "kebakaran Semarang",
                   "banjir Semarang", "bencana Semarang", "tawuran Semarang"],
    "lalulintas": ["lalu lintas Semarang", "macet Semarang", "perbaikan jalan Semarang"],
    "acara":      ["acara Semarang", "event Semarang", "festival Semarang"],
    "pembangunan":["pembangunan Semarang", "proyek Semarang diresmikan"],
    "ekonomi":    ["ekonomi Semarang", "bisnis UMKM Semarang", "investasi Semarang"],
    "wisata":     ["wisata Semarang", "destinasi Semarang", "kuliner Semarang"],
    "cuaca":      ["cuaca ekstrem Semarang BMKG", "rob Semarang", "peringatan dini Semarang"],
}
# Kategori final yang diizinkan diklasifikasikan model:
ALLOWED_KAT = {"kriminal","kecelakaan","kebakaran","banjir","bencana","lalulintas",
               "acara","pembangunan","ekonomi","wisata","cuaca","lainnya"}

# ---------------- Util ----------------
def log(*a): print(datetime.now().strftime("%H:%M:%S"), *a, flush=True)

def http_get(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
        return r.read()

def http_post_json(url, payload):
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers={"User-Agent": UA, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
        return json.loads(r.read().decode("utf-8", "replace"))

def strip_tags(s):
    return html.unescape(re.sub(r"<[^>]+>", " ", s or "")).strip()

def norm(s):
    return re.sub(r"[^a-z0-9 ]", " ", (s or "").lower()).strip()

# ---------------- Geocoding dari data aplikasi ----------------
def load_geo():
    with open(GEO_PATH, "r", encoding="utf-8") as f:
        g = json.load(f)
    # siapkan daftar (nama_normal, lng, lat, tingkat) — jalan dulu (paling spesifik), lalu kel, lalu kec
    idx = []
    for r in g.get("jalan", []):   idx.append((norm(r["name"]), r["lng"], r["lat"], "jalan", r["name"]))
    for r in g.get("kelurahan", []): idx.append((norm(r["name"]), r["lng"], r["lat"], "kelurahan", r["name"]))
    for r in g.get("kecamatan", []): idx.append((norm(r["name"]), r["lng"], r["lat"], "kecamatan", r["name"]))
    return idx

def geocode(name, idx):
    """Cocokkan nama lokasi (teks dari model) ke koordinat data aplikasi."""
    n = norm(name)
    if not n or len(n) < 4:
        return None
    # 1) kecocokan frasa penuh (nama data terkandung dalam teks lokasi, atau sebaliknya)
    best = None
    for key, lng, lat, lvl, disp in idx:
        if len(key) < 4:
            continue
        if key in n or n in key:
            # prioritas: jalan > kelurahan > kecamatan; lalu nama terpanjang
            score = {"jalan": 3, "kelurahan": 2, "kecamatan": 1}[lvl] * 100 + len(key)
            if not best or score > best[0]:
                best = (score, lng, lat, lvl, disp)
    if best:
        return {"x": best[1], "y": best[2], "presisi": best[3], "match": best[4]}
    return None

# ---------------- Database ----------------
def db_open():
    os.makedirs(os.path.dirname(DB_PATH) or ".", exist_ok=True)
    con = sqlite3.connect(DB_PATH)
    con.execute("""CREATE TABLE IF NOT EXISTS info(
        id TEXT PRIMARY KEY,          -- hash url
        kat TEXT, judul TEXT, ringkasan TEXT,
        lokasi TEXT, presisi TEXT, x REAL, y REAL,
        url TEXT, sumber TEXT, tanggal TEXT,
        dibuat TEXT, ai_model TEXT, dipakai INTEGER DEFAULT 1)""")
    con.execute("""CREATE TABLE IF NOT EXISTS runs(
        waktu TEXT, ditemukan INTEGER, baru INTEGER, diproses INTEGER, error TEXT)""")
    con.commit()
    return con

# ---------------- Sumber: Google News RSS ----------------
def fetch_rss(query):
    url = "https://news.google.com/rss/search?" + urllib.parse.urlencode(
        {"q": query + " when:30d", "hl": "id", "gl": "ID", "ceid": "ID:id"})
    items = []
    try:
        root = ET.fromstring(http_get(url))
        for it in root.iter("item"):
            title = strip_tags(it.findtext("title"))
            link  = (it.findtext("link") or "").strip()
            pub   = (it.findtext("pubDate") or "").strip()
            src_el = it.find("{*}source") if it.find("{*}source") is not None else it.find("source")
            source = strip_tags(src_el.text) if src_el is not None else ""
            desc  = strip_tags(it.findtext("description"))
            if title and link:
                items.append({"judul": title, "url": link, "pub": pub, "sumber": source, "desc": desc})
    except Exception as e:
        log("  ! RSS gagal:", query, "-", e)
    return items

def pub_to_date(pub):
    for fmt in ("%a, %d %b %Y %H:%M:%S %Z", "%a, %d %b %Y %H:%M:%S %z"):
        try: return datetime.strptime(pub, fmt).strftime("%Y-%m-%d")
        except Exception: pass
    return datetime.now().strftime("%Y-%m-%d")

# ---------------- Ollama: ringkas + klasifikasi + lokasi ----------------
PROMPT = """Anda asisten pemetaan berita Kota Semarang. Dari judul & cuplikan berikut, balas HANYA JSON valid dengan kunci:
"relevan" (true/false — true hanya jika tentang Kota Semarang, Jawa Tengah),
"kat" (salah satu: kriminal, kecelakaan, kebakaran, banjir, bencana, lalulintas, acara, pembangunan, ekonomi, wisata, cuaca, lainnya),
"ringkasan" (1-2 kalimat bahasa Indonesia, TANPA menyebut nama orang/korban/pelaku/tersangka),
"lokasi" (nama jalan/kelurahan/kecamatan yang disebut, atau "" jika tidak ada).
Judul: {judul}
Cuplikan: {desc}"""

def ollama_analyze(judul, desc):
    payload = {"model": OLLAMA_MODEL, "stream": False, "format": "json",
               "options": {"temperature": 0.1},
               "prompt": PROMPT.format(judul=judul, desc=(desc or "")[:600])}
    res = http_post_json(OLLAMA_URL + "/api/generate", payload)
    raw = res.get("response", "").strip()
    obj = json.loads(raw)
    kat = (obj.get("kat") or "lainnya").lower().strip()
    if kat not in ALLOWED_KAT: kat = "lainnya"
    return {
        "relevan": bool(obj.get("relevan", True)),
        "kat": kat,
        "ringkasan": strip_tags(obj.get("ringkasan", ""))[:400],
        "lokasi": strip_tags(obj.get("lokasi", ""))[:120],
    }

# ---------------- Satu siklus ----------------
def run_once(con, idx):
    found = new = done = 0
    err = ""
    cur = con.cursor()
    for group, queries in QUERIES.items():
        for q in queries:
            for it in fetch_rss(q):
                found += 1
                hid = hashlib.sha1(it["url"].encode("utf-8")).hexdigest()[:16]
                if cur.execute("SELECT 1 FROM info WHERE id=?", (hid,)).fetchone():
                    continue
                if done >= MAX_PER_RUN:
                    continue
                new += 1
                try:
                    a = ollama_analyze(it["judul"], it["desc"])
                except Exception as e:
                    log("  ! Ollama gagal:", e); err = str(e); continue
                done += 1
                if not a["relevan"]:
                    # tetap catat agar tidak diproses ulang, tapi tandai tak dipakai
                    cur.execute("INSERT OR IGNORE INTO info(id,kat,judul,url,dibuat,dipakai) VALUES(?,?,?,?,?,0)",
                                (hid, a["kat"], it["judul"], it["url"], datetime.now(timezone.utc).isoformat()))
                    con.commit(); continue
                geo = geocode(a["lokasi"], idx) or {}
                cur.execute("""INSERT OR REPLACE INTO info
                    (id,kat,judul,ringkasan,lokasi,presisi,x,y,url,sumber,tanggal,dibuat,ai_model,dipakai)
                    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,1)""",
                    (hid, a["kat"], it["judul"], a["ringkasan"], a["lokasi"] or geo.get("match",""),
                     geo.get("presisi","kota"), geo.get("x"), geo.get("y"),
                     it["url"], it["sumber"], pub_to_date(it["pub"]),
                     datetime.now(timezone.utc).isoformat(), OLLAMA_MODEL))
                con.commit()
                log(f"  + [{a['kat']}] {it['judul'][:60]}  @ {geo.get('match','?')}")
    cur.execute("INSERT INTO runs VALUES(?,?,?,?,?)",
                (datetime.now(timezone.utc).isoformat(), found, new, done, err))
    con.commit()
    log(f"Siklus selesai: ditemukan {found}, baru {new}, diproses Ollama {done}.")
    return found, new, done

def export_json(con):
    os.makedirs(os.path.dirname(OUT_PATH) or ".", exist_ok=True)
    rows = con.execute("""SELECT id,kat,judul,ringkasan,lokasi,presisi,x,y,url,sumber,tanggal
        FROM info WHERE dipakai=1 AND x IS NOT NULL
        ORDER BY tanggal DESC, dibuat DESC LIMIT ?""", (OUT_LIMIT,)).fetchall()
    kejadian = [{
        "id": r[0], "kat": r[1], "judul": r[2], "ringkasan": r[3],
        "lokasi": r[4], "presisi": r[5], "x": r[6], "y": r[7],
        "sumber": [{"url": r[8], "judul": r[9] or r[2]}], "tanggal": r[10], "ai": True
    } for r in rows]
    out = {"diperbarui": datetime.now().strftime("%Y-%m-%d %H:%M"),
           "worker": "ollama", "model": OLLAMA_MODEL,
           "catatan": "Dikumpulkan otomatis oleh AI dari berita publik. BELUM diverifikasi manusia.",
           "kejadian": kejadian}
    tmp = OUT_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False)
    os.replace(tmp, OUT_PATH)
    log(f"Ekspor {len(kejadian)} item -> {OUT_PATH}")

def main():
    loop = "--loop" in sys.argv
    log(f"Worker mulai. Ollama={OLLAMA_URL} model={OLLAMA_MODEL}")
    log(f"DB={DB_PATH}  OUT={OUT_PATH}")
    idx = load_geo()
    log(f"Geo index: {len(idx)} nama lokasi.")
    con = db_open()
    while True:
        try:
            run_once(con, idx)
            export_json(con)
        except Exception as e:
            log("! Siklus error:", e)
        if not loop:
            break
        log(f"Tidur {INTERVAL} detik…")
        time.sleep(INTERVAL)

if __name__ == "__main__":
    main()
