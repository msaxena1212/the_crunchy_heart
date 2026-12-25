#!/usr/bin/env bash
# Puts the code in this folder live. Run it again after every update:
#   git pull && sudo bash deploy/deploy.sh
# If the new version does not start, the previous one is put back.
set -euo pipefail
cd "$(dirname "$0")/.."
[ "$EUID" -eq 0 ] || { echo "Run this as root: sudo bash deploy/deploy.sh"; exit 1; }

ENV_FILE=/etc/thecrunchyheart/api.env
API=/var/www/thecrunchyheart-api
RELEASE="$API/releases/$(date +%Y%m%d_%H%M%S)"
BUILD=$(mktemp -d /home/tch-build/build.XXXXXX)
trap 'rm -rf "$BUILD"' EXIT

echo ">>> [1/5] Building (a few minutes)"
# Built from committed files only, by a user that cannot read the shop's settings.
git -c safe.directory="$PWD" archive HEAD client server database deploy | tar -x -C "$BUILD"
chown -R tch-build:tch-build "$BUILD"
as_build() { runuser -u tch-build -- env HOME=/home/tch-build NG_CLI_ANALYTICS=false "$@"; }
as_build npm --prefix "$BUILD/client" ci --no-audit --no-fund
(cd "$BUILD/client" && as_build npm run build -- --configuration production)
as_build npm --prefix "$BUILD/server" ci --omit=dev --no-audit --no-fund
[ -f "$BUILD/client/dist/the-crunchy-heart/browser/index.html" ] || { echo "The website build has no index.html. Nothing was changed."; exit 1; }

echo ">>> [2/5] Backing up the database"
/usr/local/sbin/tch-backup --local

echo ">>> [3/5] Updating the database"
DATABASE_URL=$(sed -n 's/^DATABASE_URL=//p' "$ENV_FILE") node "$BUILD/database/shop-database.mjs"

echo ">>> [4/5] Switching to the new version"
mkdir -p "$RELEASE"
cp -r "$BUILD"/server/{src,node_modules,package.json,package-lock.json} "$RELEASE/"
cp -r "$BUILD/client/dist/the-crunchy-heart/browser" "$RELEASE/browser"
chown -R root:root "$RELEASE"
chmod -R u=rwX,go=rX "$RELEASE"
PREVIOUS=$(readlink -f "$API/current" || true)
use() {
    ln -sfn "$1" "$API/current"
    ln -sfn "$1/browser" /var/www/thecrunchyheart/browser
    systemctl restart thecrunchyheart-api
}
healthy() {
    for _ in $(seq 1 30); do
        curl -fsS -m 3 http://127.0.0.1:5001/api/health >/dev/null 2>&1 && return 0
        sleep 1
    done
    return 1
}
use "$RELEASE"
if ! healthy; then
    journalctl -u thecrunchyheart-api -n 30 --no-pager
    if [ -d "$PREVIOUS" ]; then use "$PREVIOUS"; echo "The new version did not start, so the previous one was put back."; fi
    rm -rf "$RELEASE"
    exit 1
fi

echo ">>> [5/5] Reloading the web server"
install -m 755 "$BUILD/deploy/backup.sh" /usr/local/sbin/tch-backup
install -m 755 "$BUILD/deploy/restore.sh" /usr/local/sbin/tch-restore
cp "$BUILD/deploy/nginx/thecrunchyheart.conf" /etc/nginx/sites-available/thecrunchyheart.conf
nginx -t && systemctl reload nginx
# Keep the five newest versions.
find "$API/releases" -mindepth 1 -maxdepth 1 -type d | sort -r | tail -n +6 | xargs -r rm -rf

echo
echo "Live: https://thecrunchyheart.com"
[ -f /etc/thecrunchyheart/launched ] || echo "Visitors need the preview password until you run deploy/go-live.sh."
[ -f /var/backups/thecrunchyheart/last-offsite ] || echo "WARNING: no backup has been copied off this server yet. See 'Backups' in deploy/README.md."
