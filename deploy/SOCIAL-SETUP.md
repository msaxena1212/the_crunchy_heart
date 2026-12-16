# Social posting: one-time server setup

Follow these in order. Steps 2–5 run on the AWS EC2 server (SSH in as `ubuntu`).

## 1. Get the code onto the server (on your PC)

The social posting code isn't committed yet. Commit **only** the social-related files, push, and
merge to the branch the server deploys from (`main`). Claude can do this for you; just say so.

## 2. Pull and deploy

```bash
cd /home/ubuntu/the-crunchy-heart
git pull
./deploy/aws-deploy.sh
```

## 3. Update nginx (allows reel uploads up to 100 MB)

The repo config already includes the SSL lines, so it is safe to copy over the live one. Keep a backup anyway:

```bash
sudo cp /etc/nginx/sites-available/thecrunchyheart.conf ~/thecrunchyheart.conf.bak
sudo cp deploy/nginx/thecrunchyheart.conf /etc/nginx/sites-available/thecrunchyheart.conf
sudo nginx -t && sudo systemctl reload nginx
```

If `nginx -t` fails, restore the backup (`sudo cp ~/thecrunchyheart.conf.bak /etc/nginx/sites-available/thecrunchyheart.conf`) and tell Claude what the error said.

## 4. Apply the database change (safe to run twice)

```bash
sudo apt-get install -y postgresql-client   # only if psql is missing
DBURL="$(sudo grep -m1 '^DATABASE_URL=' /etc/thecrunchyheart/api.env | cut -d= -f2- | tr -d "\"'")"
PGSSLROOTCERT=/etc/ssl/certs/global-bundle.pem psql "$DBURL" -v ON_ERROR_STOP=1 -f database/migrations/add_social_publishing.sql
unset DBURL
```

## 5. Add the settings and restart

On your PC, open `E:\The Crunchy Heart\social\.env` in Notepad and copy the long value after
`SOCIAL_INGEST_TOKEN=`. On the server:

```bash
sudo nano /etc/thecrunchyheart/api.env
```

Add these lines at the end (the token must be exactly the same as in `social/.env`):

```
SOCIAL_PUBLISH_WORKER_ENABLED=true
SOCIAL_INGEST_TOKEN=paste-the-token-here
PUBLIC_MEDIA_BASE_URL=https://api.thecrunchyheart.com/media
```

Save (Ctrl+O, Enter, Ctrl+X), then:

```bash
sudo systemctl restart thecrunchyheart-api
sudo journalctl -u thecrunchyheart-api -n 30 --no-pager   # look for "social_publish" worker started, no errors
```

**Check it worked**: on your PC, run `node social/src/ingest.mjs recent`. It should print a list (empty is fine), not "401".

At this point the daily task delivers posts to **Admin → Social → Needs review**. Approving works once an account is connected (step 6).

## 6. Connect the accounts (add each to api.env, then restart the API again)

### Instagram + Facebook (one Meta token covers both)
1. Instagram must be a **Business or Creator** account, linked to your Facebook **Page**
   (Instagram app → Settings → Account type and tools; then link it in Page settings → Linked accounts).
2. At developers.facebook.com create an app (type **Business**) and add **Instagram Graph API** and **Facebook Login for Business**.
3. In **Graph API Explorer**: pick your app, then add permissions `pages_show_list`, `pages_read_engagement`,
   `pages_manage_posts`, `instagram_basic`, `instagram_content_publish`, `business_management` → Generate token → choose your Page.
4. Exchange it for a **long-lived** token (Access Token Debugger → "Extend access token"), then call
   `me/accounts` in the Explorer: copy your Page's `access_token` (a Page token doesn't expire) and `id`.
5. Call `<page-id>?fields=instagram_business_account` and copy the Instagram id.
6. In api.env:
   ```
   META_PAGE_ACCESS_TOKEN=...
   FACEBOOK_PAGE_ID=...
   INSTAGRAM_BUSINESS_ACCOUNT_ID=...
   ```
   While the app is in Development mode, it can post to Pages and accounts you admin. That's enough for your own brand, so you don't need App Review.

### X (Twitter)
1. At developer.x.com create a Project and App. Under **User authentication settings**, set permissions to **Read and write**.
2. Under **Keys and tokens**, copy the API Key and Secret, then generate an **Access Token and Secret**.
   Generate them *after* setting Read and write, or posting will be refused.
3. In api.env: `X_API_KEY`, `X_API_SECRET`, `X_ACCESS_TOKEN`, `X_ACCESS_SECRET`.
   Check your plan's posting and media-upload limits: X has changed its free tier several times, and 3 posts a day may need a paid plan.

After adding any of them: `sudo systemctl restart thecrunchyheart-api`. The Admin → Social page shows
each account as connected once its settings are present.

## 7. Approve from Telegram (optional)

New posts arrive in Telegram with the image or the reel itself, which plays in the chat, plus buttons:
**✅ Approve (next slot)**, **🚀 Post now** (asks you to confirm), **✏️ Edit caption** (reply with the new text)
and **❌ Reject**. You also get a message when each post goes live or fails. The admin page keeps working,
and both always show the same status. Every action is logged as "via telegram".

1. In Telegram, message **@BotFather** → `/newbot` → pick a name, e.g. *Crunchy Heart Posts*, and a username
   ending in `bot`. Copy the token it gives you. Don't paste it in chat.
2. Open your new bot and send it **hi**. Anyone else who should approve sends it hi too.
3. On the server, add to `/etc/thecrunchyheart/api.env`:
   ```
   TELEGRAM_BOT_TOKEN=the-token-from-botfather
   TELEGRAM_WEBHOOK_SECRET=   # paste the output of: openssl rand -hex 32
   ```
4. Find your Telegram user id:
   ```bash
   cd /var/www/thecrunchyheart-api/current
   sudo bash -c 'set -a; . /etc/thecrunchyheart/api.env; set +a; node src/scripts/telegram-setup.js whoami'
   ```
   It lists the id of everyone who said hi. Add them to api.env, each paired with their **admin
   login email**:
   ```
   TELEGRAM_APPROVERS=123456789:you@yourmail.com
   ```
5. Connect the bot to the server and restart:
   ```bash
   sudo bash -c 'set -a; . /etc/thecrunchyheart/api.env; set +a; node src/scripts/telegram-setup.js webhook'
   sudo systemctl restart thecrunchyheart-api
   ```
6. Test: send the bot any message. It should reply "Use the buttons under each post…". The next daily
   run's posts will then arrive in Telegram. `telegram-setup.js status` shows any delivery errors.

Only the listed Telegram accounts can act. Anyone else who messages the bot is told it's private, and that's all.

## Never
- Never paste tokens into chat, git, or screenshots.
- Never set `SOCIAL_INGEST_TOKEN` shorter than 32 characters. The server refuses it, and the daily task gets "401".
