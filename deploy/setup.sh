#!/usr/bin/env bash
# Prepares a new Ubuntu 24.04 server (Hostinger VPS) for the shop. Safe to run again.
#   sudo bash deploy/setup.sh you@example.com      (the email is for Let's Encrypt notices)
set -euo pipefail
cd "$(dirname "$0")/.."
[ "$EUID" -eq 0 ] || { echo "Run this as root: sudo bash deploy/setup.sh you@example.com"; exit 1; }

DOMAINS="thecrunchyheart.com www.thecrunchyheart.com api.thecrunchyheart.com"
CERT=/etc/letsencrypt/live/thecrunchyheart.com/fullchain.pem
ENV_FILE=/etc/thecrunchyheart/api.env
EMAIL="${1:-}"
[ -f "$CERT" ] || [ -n "$EMAIL" ] || { echo "Add your email address: sudo bash deploy/setup.sh you@example.com"; exit 1; }

echo ">>> [1/7] Installing software"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -yq curl git ufw fail2ban nginx certbot postgresql rclone gnupg openssl
if ! /usr/bin/node -v 2>/dev/null | grep -q '^v22\.'; then
    curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
    apt-get install -yq nodejs
fi

echo ">>> [2/7] Creating users and folders"
id tch-api &>/dev/null || useradd --system --no-create-home --shell /bin/false tch-api
id tch-build &>/dev/null || useradd --system --create-home --shell /bin/bash tch-build
install -d -o tch-api -g tch-api /var/www/thecrunchyheart-api/releases
install -d /var/www/thecrunchyheart /var/www/certbot
install -d -o tch-api -g www-data -m 2755 /var/www/thecrunchyheart-media /var/www/thecrunchyheart-media/products
install -d -m 700 /etc/thecrunchyheart /var/backups/thecrunchyheart

echo ">>> [3/7] Creating the database"
systemctl enable -q --now postgresql
if [ ! -f "$ENV_FILE" ]; then
    # Settings are written last, so a run that stops halfway starts this step again.
    DB_PASSWORD=$(openssl rand -hex 24)
    pg() { runuser -u postgres -- psql -qv ON_ERROR_STOP=1 "$@"; }
    [ -n "$(pg -tAc "SELECT 1 FROM pg_roles WHERE rolname='tch_app'")" ] || pg -c "CREATE ROLE tch_app LOGIN"
    echo "ALTER ROLE tch_app PASSWORD '$DB_PASSWORD'" | pg
    [ -n "$(pg -tAc "SELECT 1 FROM pg_database WHERE datname='crunchy_heart'")" ] || pg -c "CREATE DATABASE crunchy_heart OWNER tch_app"
    TMP=$(mktemp /etc/thecrunchyheart/api.env.XXXXXX)
    DB_URL="postgresql://tch_app:$DB_PASSWORD@127.0.0.1:5432/crunchy_heart"
    sed -e "s|^DATABASE_URL=.*|DATABASE_URL=$DB_URL|" \
        -e "s|^DATABASE_URL_UNPOOLED=.*|DATABASE_URL_UNPOOLED=$DB_URL|" \
        -e "s|^ORDER_TOKEN_SECRET=.*|ORDER_TOKEN_SECRET=$(openssl rand -hex 32)|" \
        -e "s|^OWNER_SESSION_SECRET=.*|OWNER_SESSION_SECRET=$(openssl rand -hex 32)|" \
        -e "s|^RECOVERY_CODE_SECRET=.*|RECOVERY_CODE_SECRET=$(openssl rand -hex 32)|" \
        deploy/production.env.example | tr -d '\r' > "$TMP"
    chmod 600 "$TMP"
    mv "$TMP" "$ENV_FILE"
fi

echo ">>> [4/7] Setting up daily backups"
[ -f /etc/thecrunchyheart/backup-passphrase ] || (umask 077; openssl rand -hex 24 > /etc/thecrunchyheart/backup-passphrase)
install -m 755 deploy/backup.sh /usr/local/sbin/tch-backup
install -m 755 deploy/restore.sh /usr/local/sbin/tch-restore
cp deploy/systemd/*.service deploy/systemd/*.timer /etc/systemd/system/
systemctl daemon-reload
systemctl enable -q --now thecrunchyheart-backup.timer
systemctl enable -q thecrunchyheart-api

echo ">>> [5/7] Locking the site with a preview password until launch"
if [ ! -f /etc/thecrunchyheart/launched ] && [ ! -f /etc/thecrunchyheart/preview-password ]; then
    (umask 077; openssl rand -hex 6 > /etc/thecrunchyheart/preview-password)
    echo "preview:$(openssl passwd -apr1 -in /etc/thecrunchyheart/preview-password)" > /etc/nginx/tch-preview.htpasswd
    chown root:www-data /etc/nginx/tch-preview.htpasswd
    chmod 640 /etc/nginx/tch-preview.htpasswd
    cat > /etc/nginx/snippets/tch-preview.conf <<'CONF'
auth_basic "The Crunchy Heart preview";
auth_basic_user_file /etc/nginx/tch-preview.htpasswd;
CONF
fi

echo ">>> [6/7] Firewall"
ufw allow OpenSSH >/dev/null
ufw allow 'Nginx Full' >/dev/null
ufw --force enable
systemctl enable -q --now fail2ban

echo ">>> [7/7] HTTPS certificate and web server"
rm -f /etc/nginx/sites-enabled/default
if [ ! -f "$CERT" ]; then
    MY_IP=$(curl -4fsS https://api.ipify.org)
    for d in $DOMAINS; do
        [ "$(getent ahostsv4 "$d" | awk 'NR==1{print $1}')" = "$MY_IP" ] && continue
        echo
        echo "Almost done: $d does not point to this server yet."
        echo "In Hostinger's DNS settings, point $DOMAINS to $MY_IP, wait a few minutes, and run this again."
        exit 1
    done
    cp deploy/nginx/thecrunchyheart-bootstrap.conf /etc/nginx/sites-available/thecrunchyheart.conf
    ln -sfn /etc/nginx/sites-available/thecrunchyheart.conf /etc/nginx/sites-enabled/thecrunchyheart.conf
    nginx -t && systemctl reload-or-restart nginx
    # shellcheck disable=SC2046
    certbot certonly --webroot -w /var/www/certbot --non-interactive --agree-tos -m "$EMAIL" \
        --deploy-hook "systemctl reload nginx" $(printf -- '-d %s ' $DOMAINS)
fi
cp deploy/nginx/thecrunchyheart.conf /etc/nginx/sites-available/thecrunchyheart.conf
ln -sfn /etc/nginx/sites-available/thecrunchyheart.conf /etc/nginx/sites-enabled/thecrunchyheart.conf
nginx -t && systemctl reload-or-restart nginx

echo
echo "Server ready. Next: bash deploy/deploy.sh"
if [ -f /etc/thecrunchyheart/preview-password ]; then
    echo "Preview login for the site: preview / $(cat /etc/thecrunchyheart/preview-password)"
fi
echo "Backup passphrase (keep a copy somewhere else; without it backups cannot be opened):"
cat /etc/thecrunchyheart/backup-passphrase
