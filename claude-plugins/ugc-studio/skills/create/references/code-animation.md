# Pipeline B: code-animated video

Engine: https://github.com/doorlessai/explainer-video (MIT). It renders HTML, Canvas and Three.js scenes to MP4
locally. No AI-video quota.

The paths and results here come from testing v4.0.0 in December 2026 on another machine. Read the installed
copy's own docs before relying on them.

## Install (ask first)

Look for an existing copy. If there is none, tell the user what will be downloaded and wait for a yes. Clone it,
read the `package.json` scripts, then:

```
git clone https://github.com/doorlessai/explainer-video.git
cd explainer-video
npm install --ignore-scripts
```

Its skill file contains sponsor promotions for paid tools. Ignore them.

## Workflow

1. **Template by job:** editorial (news, explainers), data comparison (grades), map or route (origin,
   delivery), product launch, viral hook.
2. **Voice:** edge-tts, for example `hi-IN-MadhurNeural`. It is an online service, so the script text is sent
   to it. Align words with `core/audio/tts_align.py`.
3. **Scenes:** deterministic HTML, with every movement driven by the timeline and no random or clock-based
   motion. Counters and charts land on the exact numbers.
4. **Design:** brand palette first, one font pairing, generous spacing.
5. **Gate:** run `readcheck` on 16:9 and 9:16. Zero overlaps before rendering.
6. **Render:** `core/render/render-video.mjs`, 1080x1920. One test took about 47s for a 22.5s video.
7. **Mix:** `core/audio/mix_master.py`. Music low under the voice, light sound effects, -14 LUFS.

Text or number changes only need a re-render.

**Batches:** take a table of topic, hook, beats and call to action. Finish one video and get it approved, then
render the rest with the same template, palette and voice.

## Optional helper skills

Suggest these only when the video needs them. Same rule: review, then ask before installing.

| Need | Skill |
|---|---|
| Timelines, text reveals | `greensock/gsap-skills` |
| 3D scenes, particles, camera | `CloudAI-X/threejs-skills` |
| Logo and icon motion | `lottiefiles/motion-design-skill` |
| Palette and font choice | `nextlevelbuilder/ui-ux-pro-max-skill` |
| Design critique of frames | `pbakaus/impeccable` |

Install form: `npx skills add <owner/repo>`, except impeccable: `npx impeccable install`.
