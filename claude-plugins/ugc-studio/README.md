# ugc-studio

A Claude Code plugin for making UGC, explainer and hybrid vertical videos, from brief to checked MP4.

| Command | What it does |
|---|---|
| `/ugc-studio:setup` | Creates a `ugc-channel/` folder with your brand facts, palette and logo. Run once per brand. |
| `/ugc-studio:create` | Makes a video: brief, script, build, captions, end card, check. Also starts when you ask for a UGC or explainer video. |

## Install

From the folder that contains `claude-plugins/`:

```
claude plugin marketplace add ./claude-plugins
claude plugin install ugc-studio@crunchy-heart-plugins
```

To try it for one session without installing: `claude --plugin-dir ./claude-plugins/ugc-studio`

## Requirements

- Python 3 with ffmpeg on PATH, or `python -m pip install imageio-ffmpeg` (used by the quality check).
- Code-animated videos need the third-party `doorlessai/explainer-video` repo. It is not bundled.
  Claude asks before downloading or running it.
- Realistic speaking people need an AI video generator connected to Claude. This plugin does not include one.

## Quality check on its own

```
python claude-plugins/ugc-studio/skills/create/scripts/qa_video.py final.mp4 --target 30
```

Checks duration, resolution, frame rate, audio and loudness, and saves frames to look at.
Exit code 0 = pass, 1 = a check failed, 2 = could not run.
