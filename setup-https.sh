#!/usr/bin/env bash
# =========================================================
#  HTTPS untuk Peta_112 lewat Tailscale (agar GPS berfungsi di HP).
#  JALANKAN DI SERVER LINUX (100.68.91.96), dengan sudo:
#       sudo bash setup-https.sh
#  Tidak bisa dijalankan dari aplikasi/Windows — ini perintah server.
# =========================================================
set -euo pipefail

echo "== Setup HTTPS Peta_112 via Tailscale =="

# 0) Harus root (tailscale serve butuh root)
if [ "$(id -u)" -ne 0 ]; then
  echo "Jalankan dengan sudo:  sudo bash setup-https.sh" >&2
  exit 1
fi

# 1) Tailscale terpasang?
if ! command -v tailscale >/dev/null 2>&1; then
  echo "Tailscale belum terpasang. Memasang…"
  curl -fsSL https://tailscale.com/install.sh | sh
fi

# 2) Tailscale aktif & login?
if ! tailscale status >/dev/null 2>&1; then
  echo "Tailscale belum login. Menjalankan 'tailscale up' (ikuti tautan login yang muncul)…"
  tailscale up
fi

# 3) nginx melayani di port 80? (situs Peta_112 ada di /var/www/html/Peta_112)
if ! curl -fsS -o /dev/null http://127.0.0.1:80/ 2>/dev/null; then
  echo "PERINGATAN: tidak ada layanan di http://127.0.0.1:80 — pastikan nginx jalan dan melayani Peta_112." >&2
fi

# 4) Nama domain tailnet mesin ini
DNS=$(tailscale status --json | grep -oE '"DNSName":"[^"]+"' | head -1 | sed 's/"DNSName":"//; s/"//; s/\.$//')
echo "Domain tailnet mesin ini: ${DNS:-<tidak terdeteksi>}"

# 5) Aktifkan Tailscale Serve (HTTPS) mem-proksi nginx lokal (port 80)
echo "Mengaktifkan HTTPS (tailscale serve) untuk port 80…"
if tailscale serve --bg 80 2>/tmp/ts_serve_err; then
  echo "OK (sintaks baru)."
else
  echo "Sintaks baru gagal, mencoba sintaks eksplisit…"
  cat /tmp/ts_serve_err >&2 || true
  tailscale serve --bg --https=443 http://127.0.0.1:80
fi

echo
echo "== Status serve =="
tailscale serve status || true
echo
if [ -n "${DNS:-}" ]; then
  echo ">>> Buka di HP (yang juga terpasang Tailscale & satu tailnet):"
  echo ">>>   https://${DNS}/Peta_112/"
else
  echo ">>> Lihat 'tailscale serve status' di atas untuk URL https-nya, lalu tambahkan /Peta_112/"
fi
echo
echo "Jika muncul error soal SERTIFIKAT/HTTPS: buka admin console Tailscale"
echo "  https://login.tailscale.com/admin/dns  -> aktifkan 'MagicDNS' DAN 'HTTPS Certificates',"
echo "lalu jalankan skrip ini lagi."
