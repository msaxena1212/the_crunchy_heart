# Social posting: Claude creates → admin approval → auto-publish

```
Claude Code session or daily scheduled task ("make tomorrow's social posts")
  └─ skill .claude/skills/social-posts   (Claude Pro: no image/video AI service, no extra cost)
       1. plan 3 posts/day (ideas, format, captions per platform)
       2. design each post in HTML/CSS with the brand kit + real product photos (templates/)
       3. render: src/render_html.py -> JPEG stills, MP4 reels (animated, 1080x1920, Hindi voiceover)
       4. check every image/frame, fix, then src/ingest.mjs -> API (token can ONLY create "review" drafts)
Admin → Social → Needs review
       edit caption · pick a time (or next free slot 09:00/13:00/19:00 IST) · Approve / Publish now / Reject
API worker (SOCIAL_PUBLISH_WORKER_ENABLED=true, every minute)
       posts approved items when due → Instagram, Facebook, X, Pinterest
```

What Claude can make: branded graphics and motion design built from your existing photos (layouts,
typography, product grids, animated reels with pans, zooms and text). It cannot paint new photo-real
scenes or film footage; for that, add new product/lifestyle photos to `client/src/assets` and Claude
will design with them.

Reels get a **lively Hindi voiceover over original Indian music**:
- Claude writes punchy desi lines.
- Microsoft Azure's natural Hindi voices speak them (free tier; set `AZURE_SPEECH_KEY` in `.env`),
  falling back to an offline Piper voice with expressive settings and a radio-style polish (free, runs on
  this PC; voices `priyamvada` female, `rohan` and `pratham` male).
- `src/music.py` composes a fresh tabla/sitar-style groove for each reel (upbeat, festive or chill;
  no licensing), and it dips under the voice.
- Mixed to -14 LUFS, the loudness Instagram plays at.

Samples: `samples/sample-still-garam-masala.jpg`, `samples/sample-reel-chai-hindi-vibrant.mp4`
(before: `sample-reel-chai-hindi-before.mp4`), voice previews `samples/voice-*.m4a`, and
`samples/music-festive-preview.m4a`.

Nothing is posted without an admin's approval. A post interrupted mid-publish is marked failed, not retried,
because the platform may already have it.

## One-time setup

### 1. Database
Apply `database/migrations/add_social_publishing.sql` to staging, then production.

### 2. Server environment (API on AWS)
| Variable | What |
|---|---|
| `SOCIAL_PUBLISH_WORKER_ENABLED=true` | turns the publisher on |
| `SOCIAL_INGEST_TOKEN` | 64 random hex chars; also goes in `social/.env` |
| `PUBLIC_MEDIA_BASE_URL` | default `https://api.thecrunchyheart.com/media`. Instagram/Facebook download media from here, so it must be public. nginx already serves `/media/` from `MEDIA_DIR`. |
| `SOCIAL_POST_SLOTS` | optional, default `09:00,13:00,19:00` (India time) |
| `META_PAGE_ACCESS_TOKEN`, `INSTAGRAM_BUSINESS_ACCOUNT_ID`, `FACEBOOK_PAGE_ID` | Instagram + Facebook |
| `X_API_KEY`, `X_API_SECRET`, `X_ACCESS_TOKEN`, `X_ACCESS_SECRET` | X |
| `PINTEREST_ACCESS_TOKEN`, `PINTEREST_BOARD_ID` | Pinterest (images only) |

The admin page shows which accounts are connected and which variable names are missing (never values).

**Meta:** Instagram must be a Business account linked to the Facebook Page. In developers.facebook.com create
an app, add Instagram Graph API + Pages, request `instagram_basic`, `instagram_content_publish`,
`pages_manage_posts`, `pages_read_engagement`, then make a long-lived **Page** token.
`INSTAGRAM_BUSINESS_ACCOUNT_ID` = `GET /{page-id}?fields=instagram_business_account`.

**X:** developer.x.com project + app with Read and Write, user access token/secret. Posting needs a paid tier.

**TikTok / YouTube:** shown in the admin but not wired yet (TikTok needs an app audit; YouTube an OAuth upload flow).

### 3. This PC (where Claude generates)
- `cd social && npm install`, copy `.env.example` to `.env`, set the same `SOCIAL_INGEST_TOKEN`.
- `python -m pip install playwright imageio-ffmpeg piper-tts` (rendering, bundled video encoder, offline voice). Chrome must be installed.
- `python social/src/get_voices.py` (Hindi voices, ~190 MB, once).

## Daily use
In Claude Code, in this repo: **"make today's social posts"** (or "plan 9 posts for the weekend, Diwali theme").
Claude plans, designs, renders and checks the posts; drafts appear in admin → Social → Needs review.
Or schedule it: a daily Claude Code task (desktop app → Scheduled) with the prompt "make tomorrow's
social posts". It runs on this PC with your Claude login, so the PC must be on and the app open.

Useful commands:
```
node social/src/ingest.mjs recent
python social/src/render_html.py still social/templates/sample-still-garam-masala.html out.jpg
python social/src/render_html.py reel social/templates/sample-reel-chai.html out.mp4 --cover cover.jpg
```
