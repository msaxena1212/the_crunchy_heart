# Putting the shop online (Hostinger VPS)

One server runs everything: the website (nginx), the API (Node.js) and the database (PostgreSQL).
Until you run `go-live.sh`, visitors need a preview password.

## 1. Buy and connect

1. Buy a Hostinger **KVM 2** VPS. Choose **Ubuntu 24.04** (plain, no control panel) and an **India** location.
2. In Hostinger's DNS settings for `thecrunchyheart.com`, change the **A** records for `@`, `www` and `api` to the
   new server's IP address. They still point to the old AWS address, which someone else could be given.
   Remove any **AAAA** records for those names.
3. Open the server's terminal from hPanel, or run `ssh root@SERVER_IP`.

## 2. Set up the server

```bash
git clone https://github.com/msaxena1212/the_crunchy_heart.git /opt/the-crunchy-heart
cd /opt/the-crunchy-heart
bash deploy/setup.sh you@example.com
bash deploy/deploy.sh
```

If setup says the domain does not point to the server yet, wait a few minutes and run it again.
It ends by showing the **preview password** and the **backup passphrase**. Save both in a password manager:
backups cannot be opened without the passphrase.

Create your admin login (it asks for the password):

```bash
cd /var/www/thecrunchyheart-api/current
ENV_FILE=/etc/thecrunchyheart/api.env node src/scripts/create-owner.js you@example.com "Your Name"
```

## 3. Backups

Every night at 02:30 the database is backed up, encrypted, and copied off the server with the uploaded photos.
Backups stay 14 days on the server and 60 days in the other place. **The copy off the server only works after this step.**

Run `rclone --config /etc/thecrunchyheart/rclone.conf config` and add storage you own, with the name `backup`. Backblaze B2, Google Drive and many others work.
If the storage needs a bucket, first add it under another name, then add an `alias` called `backup` that points to the
bucket, for example `b2:my-bucket`. Then check it:

```bash
systemctl start thecrunchyheart-backup && journalctl -u thecrunchyheart-backup -n 5
```

Check that a backup opens, or restore it:

```bash
ls /var/backups/thecrunchyheart
tch-restore /var/backups/thecrunchyheart/FILE              # only checks it
tch-restore /var/backups/thecrunchyheart/FILE --replace    # makes it the shop's database
```

## 4. Payments and email

Edit the settings, then restart: `nano /etc/thecrunchyheart/api.env && systemctl restart thecrunchyheart-api`

- **Cashfree:** use the test keys first, with `CASHFREE_ENVIRONMENT=sandbox`. Change to the live keys and `production` before launch.
- **Email:** create a mailbox for the domain, then set `SMTP_USER`, `SMTP_PASSWORD`, `OPS_ALERT_EMAIL_FROM`,
  `OPS_ALERT_EMAIL_TO` and `OPS_ALERTS_ENABLED=true`.
- **Login codes:** create an MSG91 account and get an OTP template approved (Indian rules require DLT registration).
  The template must contain `##OTP##`. Then set `LOGIN_CODE_PROVIDER=msg91`, `MSG91_AUTH_KEY` and `MSG91_TEMPLATE_ID`,
  and sign in with your own phone before launch.
- **Refunds and payment checks:** set `REFUND_WORKER_ENABLED=true` and `RECONCILIATION_WORKER_ENABLED=true` once test payments work.

## 5. Launch

```bash
bash deploy/go-live.sh
```

It removes the preview password, but refuses while the test login code `111111`, test payments, missing email or
missing off-server backups remain.

## Updating the shop

```bash
cd /opt/the-crunchy-heart && git pull && bash deploy/deploy.sh
```

It backs up the database, applies new migrations, and puts the previous version back if the new one does not start.
Database changes are not undone.

## If something is wrong

| Check | Command |
|---|---|
| Is the API running? | `systemctl status thecrunchyheart-api` |
| API log | `journalctl -u thecrunchyheart-api -n 100` |
| Web server log | `tail -n 50 /var/log/nginx/error.log` |
| Last backup | `journalctl -u thecrunchyheart-backup -n 20` |
