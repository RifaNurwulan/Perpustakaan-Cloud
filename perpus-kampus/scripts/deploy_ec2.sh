#!/usr/bin/env bash
# Deploy Perpustakaan Kampus ke EC2 Ubuntu 24.04 (jalankan sekali: sudo bash scripts/deploy_ec2.sh)
# Nginx (port 80) menyajikan frontend statis dan meneruskan /api ke Gunicorn (127.0.0.1:5000).
set -euo pipefail

APP_DIR="/opt/perpus-kampus"
SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

[ "$(id -u)" -eq 0 ] || { echo "Jalankan dengan sudo"; exit 1; }

echo "[1/5] Install paket..."
apt-get update -y -qq
DEBIAN_FRONTEND=noninteractive apt-get install -y -qq python3-venv nginx rsync

echo "[2/5] Salin aplikasi ke $APP_DIR..."
mkdir -p "$APP_DIR"
rsync -a --delete --exclude '.git' --exclude 'venv' --exclude '__pycache__' "$SRC_DIR/" "$APP_DIR/"
echo 'window.APP_CONFIG = { API_BASE: "" };' > "$APP_DIR/frontend/config.js"   # origin sama lewat Nginx

echo "[3/5] Siapkan virtualenv + dependensi..."
python3 -m venv "$APP_DIR/venv"
"$APP_DIR/venv/bin/pip" install -q -r "$APP_DIR/backend/requirements.txt"

echo "[4/5] Buat service systemd (1 worker karena data di memori)..."
cat > /etc/systemd/system/perpus.service <<UNIT
[Unit]
Description=Perpustakaan Kampus API (Gunicorn)
After=network.target

[Service]
WorkingDirectory=$APP_DIR/backend
ExecStart=$APP_DIR/venv/bin/gunicorn -w 1 -b 127.0.0.1:5000 app:app
Restart=always
User=www-data

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now perpus
systemctl restart perpus

echo "[5/5] Konfigurasi Nginx..."
cat > /etc/nginx/sites-available/perpus <<NGINX
server {
    listen 80 default_server;
    root $APP_DIR/frontend;
    index index.html;
    location / { try_files \$uri \$uri/ /index.html; }
    location /api/ {
        proxy_pass http://127.0.0.1:5000;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
    }
}
NGINX
ln -sf /etc/nginx/sites-available/perpus /etc/nginx/sites-enabled/perpus
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

sleep 2
if curl -fs http://127.0.0.1/api/health >/dev/null; then
  echo "BERHASIL. Buka http://<Public-IP-EC2>/  (login: admin@perpus.example / admin123)"
else
  echo "GAGAL: cek 'journalctl -u perpus -n 50'"; exit 1
fi
