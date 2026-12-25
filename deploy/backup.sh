#!/usr/bin/env bash
# Encrypted database backup, kept here for 14 days and copied off the server for 60.
# Runs every night (thecrunchyheart-backup.timer) as tch-backup.
#   tch-backup            back up and copy to the rclone remote named "backup"
#   tch-backup --local    back up on this server only (used before each deploy)
set -euo pipefail
DIR="${TCH_BACKUP_DIR:-/var/backups/thecrunchyheart}"
PASSPHRASE="${TCH_BACKUP_PASSPHRASE:-/etc/thecrunchyheart/backup-passphrase}"
MEDIA=/var/www/thecrunchyheart-media
REMOTE=backup:thecrunchyheart
# One fixed place, so it does not matter which user connected the storage.
export RCLONE_CONFIG=/etc/thecrunchyheart/rclone.conf
umask 077

FILE="$DIR/db-$(date +%Y%m%d-%H%M%S).dump.gpg"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
dump() { if [ -n "${TCH_BACKUP_DB:-}" ]; then pg_dump -Fc "$TCH_BACKUP_DB"; else runuser -u postgres -- pg_dump -Fc crunchy_heart; fi; }
dump > "$TMP/db.dump"
pg_restore --list "$TMP/db.dump" >/dev/null
gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-file "$PASSPHRASE" --symmetric --cipher-algo AES256 -o "$FILE.part" "$TMP/db.dump"
mv "$FILE.part" "$FILE"
find "$DIR" -name 'db-*.dump.gpg' -mtime +14 -delete
echo "Saved $FILE"
[ "${1:-}" = "--local" ] && exit 0

if ! rclone listremotes | grep -qx 'backup:'; then
    echo "Not copied off this server: no rclone remote named 'backup'. See 'Backups' in deploy/README.md." >&2
    exit 1
fi
rclone copy "$DIR" "$REMOTE/database" --include 'db-*.dump.gpg'
rclone copy "$MEDIA" "$REMOTE/media"
rclone delete "$REMOTE/database" --min-age 60d
date -Is > "$DIR/last-offsite"
echo "Copied to $REMOTE"
