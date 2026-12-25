# Pipeline A: AI-generated realistic UGC

Needs a video generator connected to the session. Clip limits and quotas differ by tool, so check them.

1. **References first.** Make a photorealistic character sheet (several angles) and a setting image. If the
   user supplied identity photos, those are frozen: use them unchanged.
2. **Pass the original references on every call.** Never chain from the latest output, because drift compounds.
3. **Prompt for each clip:**
   - phone propped at eye level, static with tiny wobbles, natural daylight
   - real skin texture, casual outfit, energetic creator delivery
   - the exact line to say, accent, room audio, no music
   - no subtitles (added later), no cuts or morphing within a take
4. **Longer videos:** generate short clips and join them, with the same person, outfit and setting.
5. **Likeness:** compare frames with the original references. After two drifts, get a still approved first,
   then animate that still.
6. **Failures:** report at once what is saved and what is missing. Regenerate only the missing clips.
   Check whether a job is still running before resubmitting, since it may be charged twice.
