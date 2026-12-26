#!/usr/bin/env bash
# Opens the shop to everyone by removing the preview password. Refuses while a launch blocker is left.
set -euo pipefail
[ "$EUID" -eq 0 ] || { echo "Run this as root: sudo bash deploy/go-live.sh"; exit 1; }
ENV_FILE=/etc/thecrunchyheart/api.env
BLOCKED=
block() { echo "NOT READY: $1"; BLOCKED=1; }

grep -q '^LOGIN_CODE_PROVIDER=msg91[[:space:]]*$' "$ENV_FILE" || block "customers can still sign in to any account with the test code 111111 (LOGIN_CODE_PROVIDER in $ENV_FILE)."
{ grep -q '^MSG91_AUTH_KEY=.' "$ENV_FILE" && grep -q '^MSG91_TEMPLATE_ID=.' "$ENV_FILE"; } || block "the MSG91 key or template is missing in $ENV_FILE."
grep -q '^CASHFREE_ENVIRONMENT=production' "$ENV_FILE" || block "Cashfree is still in test mode (CASHFREE_ENVIRONMENT in $ENV_FILE)."
grep -q '^CASHFREE_CLIENT_SECRET=.' "$ENV_FILE" || block "the Cashfree keys are missing in $ENV_FILE."
grep -q '^SMTP_PASSWORD=.' "$ENV_FILE" || block "email is not set up (SMTP settings in $ENV_FILE)."
[ -n "$(find /var/backups/thecrunchyheart/last-offsite -mtime -2 2>/dev/null)" ] || block "no backup has been copied off this server in the last 2 days."
[ -z "$BLOCKED" ] || exit 1

rm -f /etc/nginx/snippets/tch-preview.conf
nginx -t && systemctl reload nginx
touch /etc/thecrunchyheart/launched
rm -f /etc/thecrunchyheart/preview-password
echo "The shop is open: https://thecrunchyheart.com"
