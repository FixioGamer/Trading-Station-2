#!/usr/bin/env bash
# Installation de Warren sur une VM Oracle Cloud (Ubuntu). À lancer UNE fois :
#   REPO_URL=https://github.com/TON_COMPTE/TON_DEPOT.git bash install.sh
set -euo pipefail
: "${REPO_URL:?Donne REPO_URL=https://github.com/... avant la commande}"
APP_DIR="$HOME/meridian"
IP="${PUBLIC_IP:-$(curl -s https://api.ipify.org)}"
DOMAIN="${IP//./-}.nip.io"   # ex. 130-61-1-2.nip.io -> pointe vers ton IP, HTTPS gratuit

# Mémoire de secours (2 Go) : utile sur la petite machine gratuite de 1 Go
if ! swapon --show | grep -q .; then
  sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
  grep -q /swapfile /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi
sudo apt-get update -y
sudo apt-get install -y git curl ca-certificates debian-keyring debian-archive-keyring apt-transport-https gpg
# Node 22
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi
# Caddy (HTTPS automatique)
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  sudo apt-get update -y && sudo apt-get install -y caddy
fi

[ -d "$APP_DIR/.git" ] && git -C "$APP_DIR" pull || git clone "$REPO_URL" "$APP_DIR"
cd "$APP_DIR" && npm ci --omit=dev || npm install --omit=dev

# Fichier de configuration (secrets) : à remplir une fois
if [ ! -f "$HOME/meridian.env" ]; then
cat > "$HOME/meridian.env" <<EOF
PORT=3001
DATABASE_URL=COLLE_ICI_L_URL_NEON
ALPACA_API_KEY=
ALPACA_SECRET_KEY=
ALPACA_MODE=paper
BOT_PSEUDO=Warren
BOT_PIN=
ADMIN_PSEUDO=
FRED_API_KEY=
FMP_API_KEY=
FINNHUB_API_KEY=
WARREN_PRIORITY=10
PUBLIC_URL=https://$DOMAIN
CORS_ORIGIN=https://tradingstation2.vercel.app
WARREN_CACHE_DIR=$HOME/warren-cache
EOF
chmod 600 "$HOME/meridian.env"
echo ">>> Édite $HOME/meridian.env puis relance : sudo systemctl restart meridian"
fi
mkdir -p "$HOME/warren-cache"

sudo tee /etc/systemd/system/meridian.service >/dev/null <<EOF
[Unit]
Description=Meridian + Warren
After=network-online.target
Wants=network-online.target
[Service]
User=$USER
WorkingDirectory=$APP_DIR
EnvironmentFile=$HOME/meridian.env
ExecStart=/usr/bin/node --max-old-space-size=700 server.mjs
Restart=always
RestartSec=5
[Install]
WantedBy=multi-user.target
EOF

sudo tee /etc/caddy/Caddyfile >/dev/null <<EOF
$DOMAIN {
  reverse_proxy localhost:3001
}
EOF

# Pare-feu Ubuntu d'Oracle : ouvrir 80 et 443
# Insérées AVANT la règle REJECT d'Oracle (position 5), sinon elles ne servent à rien
sudo iptables -I INPUT 5 -p tcp --dport 80 -j ACCEPT || true
sudo iptables -I INPUT 5 -p tcp --dport 443 -j ACCEPT || true
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y iptables-persistent || true
sudo netfilter-persistent save 2>/dev/null || true

sudo systemctl daemon-reload
sudo systemctl enable --now meridian
sudo systemctl restart caddy
echo
echo "Adresse publique : https://$DOMAIN"
echo "Test : curl https://$DOMAIN/healthz   | logs : journalctl -u meridian -f"
