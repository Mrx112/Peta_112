#!/usr/bin/env bash
# Deploy Peta Jelajah Semarang ke server via SSH (login KUNCI, tanpa password).
#
# Setelah setup kunci + kepemilikan folder (lihat PRASYARAT), cukup:
#     bash deploy.sh
# dan ia berjalan tanpa password & tanpa sudo.
#
# Pemakaian:
#   bash deploy.sh                       # default mrx112@192.168.1.7 -> /var/www/html/Peta_112
#   bash deploy.sh mrx112@100.68.91.96   # lewat IP Tailscale
#   bash deploy.sh user@host /path       # target & tujuan lain
#   SUDO=1 bash deploy.sh                # paksa pakai sudo (untuk deploy pertama sebelum chown)
#
# PRASYARAT (SEKALI SAJA, dijalankan OLEH ANDA karena butuh password):
#   1) Otorisasi kunci:   ssh-copy-id -i ~/.ssh/id_mxlinux.pub mrx112@192.168.1.7
#   2) Agar tanpa sudo:   ssh mrx112@192.168.1.7 "sudo chown -R mrx112:www-data /var/www/html/Peta_112"
#      (atau jalankan deploy pertama dengan: SUDO=1 bash deploy.sh)
set -euo pipefail
cd "$(dirname "$0")"
TARGET="${1:-mrx112@192.168.1.7}"
DEST="${2:-/var/www/html/Peta_112}"
USER_PART="${TARGET%@*}"
KEY="$HOME/.ssh/id_mxlinux"
SSH=(ssh -i "$KEY" -o StrictHostKeyChecking=accept-new -o ConnectTimeout=12)

# Apa yang disalin: aplikasi web + folder server (worker Ollama) + skrip https.
# Catatan: data/ & server/ TIDAK dihapus total agar output worker & database tetap aman.
PAYLOAD=(index.html css js data server setup-https.sh)

INSTALL="set -e
  mkdir -p '$DEST'; cd '$DEST'
  rm -rf css js index.html setup-https.sh
  tar xzf /tmp/peta_semarang.tgz && rm -f /tmp/peta_semarang.tgz
  find css js data server -type d -exec chmod 755 {} + 2>/dev/null || true
  find css js data server -type f -exec chmod 644 {} + 2>/dev/null || true
  chmod 644 index.html 2>/dev/null || true
  chmod +x setup-https.sh server/ollama_worker.py 2>/dev/null || true
  echo; echo 'Terpasang di $DEST:'; ls -la '$DEST'"

echo "→ [1/2] Mengirim paket ke $TARGET (login kunci)…"
tar czf - "${PAYLOAD[@]}" | "${SSH[@]}" "$TARGET" "cat > /tmp/peta_semarang.tgz"

echo "→ [2/2] Memasang ke $DEST…"
if [ "${SUDO:-}" = "1" ] && [ "$USER_PART" != "root" ]; then
  "${SSH[@]}" -t "$TARGET" "sudo bash -c \"$INSTALL\""
else
  "${SSH[@]}" "$TARGET" "$INSTALL"
fi
echo "✔ Selesai. Buka: http://100.68.91.96/$(basename "$DEST")/   (atau https://… setelah Tailscale serve aktif)"
