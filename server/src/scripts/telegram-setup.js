/*
 * One-time Telegram bot setup. Run on the server from the API folder (reads /etc/thecrunchyheart/api.env
 * through the environment, e.g. `sudo -u tch-api env $(sudo cat /etc/thecrunchyheart/api.env | xargs) node ...`
 * or simply export TELEGRAM_BOT_TOKEN for the `whoami` step).
 *
 *   node src/scripts/telegram-setup.js whoami     -> lists who has messaged the bot (their Telegram user ids)
 *   node src/scripts/telegram-setup.js webhook    -> points the bot at https://<API_PUBLIC_URL>/api/telegram/webhook
 *   node src/scripts/telegram-setup.js status     -> shows the webhook Telegram has on file
 *
 * Never prints the bot token or the webhook secret.
 */
const token = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
const secret = String(process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
const base = String(process.env.API_PUBLIC_URL || 'https://api.thecrunchyheart.com').replace(/\/$/, '');
if (!token) {
    console.error('Set TELEGRAM_BOT_TOKEN first.');
    process.exit(1);
}
const call = async (method, body) => {
    const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}),
    });
    const data = await res.json();
    if (!data.ok) throw new Error(`${method}: ${data.description}`);
    return data.result;
};

const cmd = process.argv[2];
if (cmd === 'whoami') {
    const hook = await call('getWebhookInfo');
    if (hook.url) await call('deleteWebhook'); // getUpdates only works without a webhook; run `webhook` again after
    const updates = await call('getUpdates', { timeout: 0 });
    const seen = new Map();
    for (const u of updates) {
        const f = u.message?.from || u.callback_query?.from;
        if (f) seen.set(f.id, `${f.first_name || ''} ${f.last_name || ''}`.trim() + (f.username ? ` (@${f.username})` : ''));
    }
    if (!seen.size) console.log('Nobody has messaged the bot yet. Send it "hi" in Telegram, then run this again.');
    for (const [id, name] of seen) console.log(`${id}  ${name}`);
    if (hook.url) console.log('\nThe webhook was removed to read messages: run `webhook` again now.');
} else if (cmd === 'webhook') {
    if (secret.length < 32) {
        console.error('Set TELEGRAM_WEBHOOK_SECRET (32+ characters) first.');
        process.exit(1);
    }
    await call('setWebhook', {
        url: `${base}/api/telegram/webhook`, secret_token: secret,
        allowed_updates: ['message', 'callback_query'], drop_pending_updates: true,
    });
    await call('setMyCommands', { commands: [] });
    console.log(`Webhook set to ${base}/api/telegram/webhook`);
} else if (cmd === 'status') {
    const h = await call('getWebhookInfo');
    console.log({ url: h.url, pending: h.pending_update_count, lastError: h.last_error_message || null });
} else {
    console.log('Usage: node src/scripts/telegram-setup.js whoami | webhook | status');
}
