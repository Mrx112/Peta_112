#!/usr/bin/env bash
# Dijalankan DI SERVER sebagai root (dipanggil otomatis oleh deploy_all.bat).
# Memasang file web + mengaktifkan worker AI Ollama (systemd).
set -euo pipefail

DEST=/var/www/html/Peta_112
OWNER=mrx112
MODEL="${OLLAMA_MODEL:-qwen2.5:7b}"
OLLAMA="${OLLAMA_URL:-http://187.77.141.241:11434}"

echo "[remote] Memasang file ke $DEST ..."
mkdir -p "$DEST" "$DEST/data/auto" /var/lib/peta112
tar xzf /tmp/peta.tgz -C "$DEST"
chown -R "$OWNER":www-data "$DEST" /var/lib/peta112
find "$DEST" -type d -exec chmod 755 {} +
find "$DEST" -type f -exec chmod 644 {} +
chmod +x "$DEST/server/ollama_worker.py" "$DEST/setup-https.sh" 2>/dev/null || true

echo "[remote] Membuat layanan worker AI (model=$MODEL, ollama=$OLLAMA) ..."
cat >/etc/systemd/system/peta-ollama.service <<EOF
[Unit]
Description=Peta Semarang - worker AI Ollama (agregator berita publik otonom)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
Environment=OLLAMA_URL=$OLLAMA
Environment=OLLAMA_MODEL=$MODEL
Environment=OUT_PATH=$DEST/data/auto/auto_info.json
Environment=DB_PATH=/var/lib/peta112/auto.db
Environment=GEO_PATH=$DEST/server/geo_index.json
Environment=INTERVAL=1800
WorkingDirectory=$DEST/server
ExecStart=/usr/bin/python3 ollama_worker.py --loop
Restart=on-failure
RestartSec=30

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now peta-ollama.service
sleep 2
echo "[remote] Status worker:"
systemctl --no-pager --full status peta-ollama.service 2>&1 | head -12 || true
rm -f /tmp/peta.tgz /tmp/remote_setup.sh /tmp/rs.sh 2>/dev/null || true
echo "[remote] SELESAI. Worker berjalan & mengisi data/auto/auto_info.json secara berkala."
