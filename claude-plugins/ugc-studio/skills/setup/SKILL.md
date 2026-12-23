---
name: setup
description: Set up a UGC video channel for a brand - creates the ugc-channel folder with verified brand facts, palette, logo and video rules. Run once per brand, before the first video.
disable-model-invocation: true
argument-hint: "[brand name]"
---

# Set up a UGC video channel

Brand: $ARGUMENTS (if blank, infer it from the project, else ask).

1. If `ugc-channel/` already exists, read it and only fill gaps. Never overwrite brand files.
2. Gather facts from the project first (site config, README, brand CSS, logo files). Ask the user, in
   one message, only for what is missing: calls to action, contact, language and voice, claims to avoid.
3. Create this layout from `${CLAUDE_SKILL_DIR}/templates/`:

   ```
   ugc-channel/
     CLAUDE.md          from templates/channel-claude.md
     brand/facts.md     from templates/facts.md
     brand/palette.md   from templates/palette.md
     brand/logo.png     exact copy of the real logo, never redrawn
     templates/         scene HTML that worked, added over time
     references/        reference videos, each with a short README
     videos/
   ```
4. Fill every `[bracket]`. Put where each fact came from in its Source column. If two sources disagree
   (a handle, price or phone number), list it under "Excluded" and tell the user.
5. If the project uses git, suggest ignoring `ugc-channel/videos/**/takes/`, `frames/` and `*.mp4`.
6. Finish by listing what was filled, what is excluded and what still needs the user.

Known brand: for The Crunchy Heart, start from `${CLAUDE_SKILL_DIR}/templates/the-crunchy-heart.md`.
