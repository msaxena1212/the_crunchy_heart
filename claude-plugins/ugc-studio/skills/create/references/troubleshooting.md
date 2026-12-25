# Troubleshooting

| Problem | Fix |
|---|---|
| Playwright can't start the system Chrome | Ask, then install Playwright's Chromium and point `CHROME_PATH` at it |
| Voice is silent, or no Hindi | Call edge-tts directly with a `hi-IN-*` voice. Check proxy and certificates. Never ship the silent fallback |
| Text overlaps | `readcheck` names the elements. Cut copy, lengthen the scene or shrink the type |
| Captions out of sync | Realign from the final narration, and burn in after the final cut |
| Broken Devanagari | Use a font that has it (Noto Sans Devanagari) and check a frame |
| Slow render | Fewer particles, simpler 3D, render 9:16 only |
| No ffmpeg on PATH | `python -m pip install imageio-ffmpeg`. The check script finds it |
| Loudness fails | `ffmpeg -i in.mp4 -c:v copy -af loudnorm=I=-14:TP=-1.5:LRA=11 -c:a aac -ar 48000 out.mp4` |
