#!/usr/bin/env bash
# Checks or restores a backup made by tch-backup.
#   tch-restore FILE             open it in a temporary database, show what is inside, then remove that copy
#   tch-restore FILE --replace   make it the shop's database (the current one is kept under another name)
set -euo pipefail
[ "$EUID" -eq 0 ] || { echo "Run this as root."; exit 1; }
FILE="${1:?Usage: tch-restore FILE [--replace]}"
PASSPHRASE="${TCH_BACKUP_PASSPHRASE:-/etc/thecrunchyheart/backup-passphrase}"
STAMP=$(date +%Y%m%d_%H%M%S)
NEW="crunchy_heart_check_$STAMP"
OLD="crunchy_heart_before_$STAMP"
pg() { runuser -u postgres -- psql -qv ON_ERROR_STOP=1 "$@"; }

TMP=$(mktemp -d)
KEEP=
trap 'rm -rf "$TMP"; [ -n "$KEEP" ] || runuser -u postgres -- dropdb --if-exists "$NEW"' EXIT
gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$PASSPHRASE" -d "$FILE" > "$TMP/db.dump"
pg -c "CREATE DATABASE $NEW OWNER tch_app"
runuser -u postgres -- pg_restore --exit-on-error --no-owner --role=tch_app -d "$NEW" < "$TMP/db.dump"
pg -d "$NEW" -c "SELECT (SELECT COUNT(*) FROM products) AS products, (SELECT COUNT(*) FROM orders) AS orders, (SELECT MAX(created_at) FROM orders) AS newest_order"

if [ "${2:-}" != "--replace" ]; then echo "This backup opens correctly. Nothing was changed."; exit 0; fi
read -rp "Replace the shop's database with this backup? Type REPLACE: " answer
[ "$answer" = REPLACE ] || { echo "Nothing was changed."; exit 1; }
systemctl stop thecrunchyheart-api
pg -c "ALTER DATABASE crunchy_heart RENAME TO $OLD" -c "ALTER DATABASE $NEW RENAME TO crunchy_heart" || {
    pg -c "ALTER DATABASE $OLD RENAME TO crunchy_heart" 2>/dev/null || true
    systemctl start thecrunchyheart-api
    echo "The restore failed. The shop still uses its previous database."
    exit 1
}
KEEP=1
systemctl start thecrunchyheart-api
echo "Restored. The previous database is kept as $OLD."
