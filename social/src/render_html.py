"""Render a post designed in HTML/CSS (by Claude) to a JPEG or an MP4 reel.

  python render_html.py still DESIGN.html OUT.jpg [--size 1080x1350]
  python render_html.py reel  DESIGN.html OUT.mp4 [--size 1080x1920] [--fps 30] [--seconds N] [--cover OUT_cover.jpg]

Reels: the design animates with CSS animations/transitions or the Web Animations API.
Length comes from --seconds or <body data-duration="8">. Every animation is paused and stepped
to each frame's time, so frames are exact (no dropped frames, no timing drift), then encoded
to H.264 + silent AAC, 30 fps, faststart: what Instagram Reels, Facebook and X accept.

Designs can use local files with relative paths (product photos, logo) and the brand Google
Fonts; the renderer waits for fonts and images before capturing.

Voiceover (optional, Hindi by default): put this in the reel's HTML and it is spoken with an offline
Piper voice (social/voices/*.onnx) and mixed in at each line's start time:
  <script type="application/json" id="voiceover">
    {"voice": "priyamvada", "speed": 1.0,
     "lines": [{"at": 0.3, "text": "चाय तैयार है..."}, {"at": 3.0, "text": "..."}]}
  </script>
Voices: priyamvada (female), rohan (male), pratham (male). A line that would run into the next one
or past the end of the reel stops the render with the exact overrun, so the script can be shortened.

Sound design (all optional keys in the same JSON, defaults shown):
  "speed": 1.05          pace (0.9-1.15)
  "pause": 1.0           scales the silences added at , ! ? । … and '|' (use '|' for a pause with no punctuation)
  "energy": 0.8          0-1: more pitch/rhythm variation from the voice model (livelier, less flat)
  "pitch": 1.0           semitones up (brighter, more upbeat); duration is unchanged
  "music": {"style": "upbeat", "seed": 7, "volume": 0.9}   original Indian groove (music.py),
           styles upbeat | festive | chill; it ducks automatically under the voice. "music": false = none.
The voice gets a radio-style chain (high-pass, presence boost, compression, a touch of room), and the
final mix is loudness-normalised to -14 LUFS, the level Instagram/YouTube play at.
"""
import argparse
import shutil
import subprocess
from pathlib import Path

from playwright.sync_api import sync_playwright


def ffmpeg_exe():
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    import imageio_ffmpeg  # pip install imageio-ffmpeg (bundles ffmpeg)
    return imageio_ffmpeg.get_ffmpeg_exe()


def parse_size(s):
    w, h = s.lower().split("x")
    return int(w), int(h)


READY = """async () => {
  await document.fonts.ready;
  await Promise.all([...document.images].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; })));
}"""

PAUSE_ALL = "() => document.getAnimations().forEach(a => a.pause())"
SEEK = "t => { document.getAnimations().forEach(a => { a.currentTime = t; }); window.__seek && window.__seek(t); }"


VOICES = Path(__file__).resolve().parents[1] / "voices"


AZURE_VOICES = {"swara": "hi-IN-SwaraNeural", "madhur": "hi-IN-MadhurNeural",
                "aarti": "hi-IN-AartiNeural", "arjun": "hi-IN-ArjunNeural", "kavya": "hi-IN-KavyaNeural"}


def social_env():
    """Read social/.env (KEY=VALUE lines) without printing anything from it."""
    import os
    env = dict(os.environ)
    f = Path(__file__).resolve().parents[1] / ".env"
    if f.exists():
        for raw in f.read_text(encoding="utf8").splitlines():
            if "=" in raw and not raw.lstrip().startswith("#"):
                k, v = raw.split("=", 1)
                env.setdefault(k.strip(), v.strip().strip('"').strip("'"))
    return env


def azure_ssml(text, voice, spec):
    """Warm, natural delivery: real pauses at punctuation, a slightly relaxed pace and gentle pitch."""
    import re
    from xml.sax.saxutils import escape
    pause = float(spec.get("pause", 1.0))
    body = escape(text.replace("|", ","))
    body = re.sub(r"(,)\s*", lambda m: f",<break time='{int(180 * pause)}ms'/>", body)
    body = re.sub(r"([!?।]|\.\.\.|…)\s*", lambda m: f"{m.group(1)}<break time='{int(260 * pause)}ms'/>", body)
    rate = f"{(float(spec.get('speed', 1.0)) - 1) * 100:+.0f}%"
    pitch = f"{float(spec.get('pitch', 0.0)) * 3:+.0f}%"  # ~3% per semitone, kept subtle
    style = spec.get("style", "cheerful")
    inner = f"<prosody rate='{rate}' pitch='{pitch}'>{body}</prosody>"
    if style and style != "none":
        inner = f"<mstts:express-as style='{style}' styledegree='{spec.get('style_degree', 1.3)}'>{inner}</mstts:express-as>"
    return ("<speak version='1.0' xml:lang='hi-IN' xmlns='http://www.w3.org/2001/10/synthesis' "
            "xmlns:mstts='https://www.w3.org/2001/mstts'>"
            f"<voice name='{voice}'>{inner}</voice></speak>")


def azure_speak(text, spec, env):
    """One line through Azure neural TTS (REST). Returns float32 mono at 24 kHz."""
    import io, urllib.request, wave
    import numpy as np
    name = spec.get("voice", "swara")
    voice = AZURE_VOICES.get(name, name)
    region = env.get("AZURE_SPEECH_REGION", "centralindia")
    req = urllib.request.Request(
        f"https://{region}.tts.speech.microsoft.com/cognitiveservices/v1",
        data=azure_ssml(text, voice, spec).encode("utf8"), method="POST",
        headers={"Ocp-Apim-Subscription-Key": env["AZURE_SPEECH_KEY"],
                 "Content-Type": "application/ssml+xml",
                 "X-Microsoft-OutputFormat": "riff-24khz-16bit-mono-pcm",
                 "User-Agent": "crunchy-social-render"})
    import http.client, time
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                data = r.read()
            break
        except urllib.error.HTTPError as e:
            if e.code in (429, 500, 502, 503, 504) and attempt < 3:
                time.sleep(2 * (attempt + 1)); continue
            raise SystemExit(f"Azure speech failed: HTTP {e.code} {e.reason} (check AZURE_SPEECH_KEY / AZURE_SPEECH_REGION)")
        except (http.client.IncompleteRead, ConnectionError, TimeoutError, urllib.error.URLError) as e:
            if attempt == 3:
                raise SystemExit(f"Azure speech failed after 4 tries: {type(e).__name__}")
            time.sleep(2 * (attempt + 1))
    with wave.open(io.BytesIO(data)) as wf:
        pcm = np.frombuffer(wf.readframes(wf.getnframes()), dtype=np.int16)
    audio = pcm.astype(np.float32) / 32768.0
    loud = np.where(np.abs(audio) > 0.01)[0]
    if len(loud):
        audio = audio[max(0, loud[0] - 480): loud[-1] + 2400]
    return audio, 24000


def voiceover_track(spec, seconds, out_wav):
    env = social_env()
    engine = spec.get("engine") or ("azure" if env.get("AZURE_SPEECH_KEY") else "piper")
    if engine == "azure":
        if not env.get("AZURE_SPEECH_KEY"):
            raise SystemExit("engine 'azure' needs AZURE_SPEECH_KEY in social/.env")
        spec["_natural"] = True  # tells build_soundtrack to keep processing light
        return place_lines(spec, seconds, out_wav, lambda t: azure_speak(t, spec, env))
    if spec.get("voice") in AZURE_VOICES:  # Azure voice named but no key: fall back to the offline voice
        print("note: AZURE_SPEECH_KEY not set, using the offline Piper voice instead")
        spec = dict(spec, voice="priyamvada")
    return piper_track(spec, seconds, out_wav)


def place_lines(spec, seconds, out_wav, speak_fn):
    """Place each spoken line at its start time; report overruns instead of overlapping."""
    import wave
    import numpy as np
    lines = sorted(spec["lines"], key=lambda l: float(l["at"]))
    clips = [speak_fn(l["text"]) for l in lines]
    sr = clips[0][1]
    track = np.zeros(int(seconds * sr), dtype=np.float32)
    problems = []
    for i, (line, (audio, _)) in enumerate(zip(lines, clips)):
        start = int(float(line["at"]) * sr)
        end = start + len(audio)
        limit = int(float(lines[i + 1]["at"]) * sr) if i + 1 < len(lines) else len(track)
        if end > limit:
            problems.append(f'line {i + 1} lasts {len(audio) / sr:.2f}s and runs {(end - limit) / sr:.2f}s into '
                            f'{"the next line" if i + 1 < len(lines) else "the end of the reel"}')
        track[start:min(end, len(track))] += audio[: max(0, min(end, len(track)) - start)]
    if problems:
        return problems
    peak = float(np.abs(track).max()) or 1.0
    track = np.clip(track / peak * 0.89, -1, 1)
    with wave.open(str(out_wav), "wb") as wf:
        wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(sr)
        wf.writeframes((track * 32767).astype(np.int16).tobytes())
    return None


def piper_track(spec, seconds, out_wav):
    """Speak each line with Piper and place it at its start time. Returns the overrun report or None."""
    import wave
    import numpy as np
    from piper import PiperVoice, SynthesisConfig

    voice = PiperVoice.load(str(VOICES / f"hi_IN-{spec.get('voice', 'priyamvada')}-medium.onnx"))
    energy = min(max(float(spec.get("energy", 0.8)), 0.0), 1.0)
    # noise_scale adds intonation (livelier); noise_w varies rhythm. High noise_w rushes and blurs
    # syllables together, so it stays near Piper's default (0.8) while noise_scale carries the energy.
    cfg = SynthesisConfig(length_scale=1.0 / float(spec.get("speed", 1.05)),
                          noise_scale=0.6 + 0.3 * energy, noise_w_scale=0.7 + 0.15 * energy)
    sr = voice.config.sample_rate
    gaps = {",": 0.22, "|": 0.22, ";": 0.25, "…": 0.3, "...": 0.3, "!": 0.32, "?": 0.32, "।": 0.32, ".": 0.32}
    gap_scale = float(spec.get("pause", 1.0))

    def speak(text):
        """Speak phrase by phrase: split at punctuation (or '|') and insert real silence, so list items
        like 'पेरी पेरी, पुदीना' stay separate instead of running together."""
        import re
        parts = re.findall(r"[^,;!?।|…\.]+(?:\.\.\.|[,;!?।|…\.])?", text)
        pieces = []
        for part in parts:
            phrase = part.strip()
            mark = next((m for m in ("...", "…", ",", ";", "!", "?", "।", "|", ".") if phrase.endswith(m)), "")
            spoken = phrase.rstrip("|").strip()
            if not spoken.strip(",;!?।|…. "):
                continue
            pcm = np.concatenate([np.frombuffer(c.audio_int16_bytes, dtype=np.int16) for c in voice.synthesize(spoken, cfg)])
            audio = pcm.astype(np.float32) / 32768.0
            # trim the model's own leading/trailing silence so the gap we add is the gap you hear
            loud = np.where(np.abs(audio) > 0.02)[0]
            if len(loud):
                audio = audio[max(0, loud[0] - int(0.02 * sr)): loud[-1] + int(0.06 * sr)]
            pieces.append(audio)
            pieces.append(np.zeros(int(gaps.get(mark, 0.12) * gap_scale * sr), dtype=np.float32))
        if pieces:
            pieces.pop()  # no pause after the last phrase
        return np.concatenate(pieces) if pieces else np.zeros(1, dtype=np.float32)

    track = np.zeros(int(seconds * sr), dtype=np.float32)
    lines = sorted(spec["lines"], key=lambda l: float(l["at"]))
    problems = []
    for i, line in enumerate(lines):
        audio = speak(line["text"])
        start = int(float(line["at"]) * sr)
        end = start + len(audio)
        limit = int(float(lines[i + 1]["at"]) * sr) if i + 1 < len(lines) else len(track)
        if end > limit:
            problems.append(f'line {i + 1} ("{line["text"][:30]}...") lasts {len(audio) / sr:.2f}s and runs '
                            f'{(end - limit) / sr:.2f}s into {"the next line" if i + 1 < len(lines) else "the end of the reel"}')
        track[start:min(end, len(track))] += audio[: max(0, min(end, len(track)) - start)]
    if problems:
        return problems
    peak = float(np.abs(track).max()) or 1.0
    track = np.clip(track / peak * 0.89, -1, 1)  # about -1 dBFS
    with wave.open(str(out_wav), "wb") as wf:
        wf.setnchannels(1); wf.setsampwidth(2); wf.setframerate(sr)
        wf.writeframes((track * 32767).astype(np.int16).tobytes())
    return None


def build_soundtrack(spec, seconds, vo_wav, out_wav):
    """Voice chain + optional generated music with ducking, normalised to -14 LUFS, 44.1 kHz stereo."""
    import sys
    sys.path.insert(0, str(Path(__file__).parent))
    pitch = float(spec.get("pitch", 1.0))
    ratio = 2 ** (pitch / 12)
    if spec.get("_natural"):
        # Neural voice: no pitch shift or room effect; just clean up lows, a little warmth and gentle levelling.
        voice_fx = ("[0:a]aresample=44100,highpass=f=80,equalizer=f=180:t=q:w=1:g=1.5,"
                    "equalizer=f=3000:t=q:w=1.4:g=1.5,acompressor=threshold=-22dB:ratio=2:attack=8:release=150:makeup=2,"
                    "pan=stereo|c0=c0|c1=c0,asplit=2[v][key]")
    else:
      voice_fx = (f"[0:a]aresample=44100,asetrate={44100 * ratio:.0f},aresample=44100,atempo={1 / ratio:.5f},"
                "highpass=f=90,equalizer=f=220:t=q:w=1:g=-2,equalizer=f=3200:t=q:w=1.2:g=4,"
                "equalizer=f=9000:t=q:w=1:g=2,acompressor=threshold=-20dB:ratio=3.5:attack=4:release=90:makeup=5,"
                "aecho=0.85:0.6:28:0.08,pan=stereo|c0=c0|c1=c0,asplit=2[v][key]")
    music = spec.get("music", {"style": "upbeat"})
    cmd = [ffmpeg_exe(), "-y", "-loglevel", "error", "-i", str(vo_wav)]
    if music:
        from music import compose, write_wav
        music_wav = Path(out_wav).with_name("music.wav")
        write_wav(music_wav, compose(seconds, music.get("style", "upbeat"), int(music.get("seed", 7))))
        vol = float(music.get("volume", 0.9))
        graph = (voice_fx + f";[1:a]volume={vol}[m];"
                 "[m][key]sidechaincompress=threshold=0.05:ratio=4:attack=25:release=300[duck];"
                 "[v][duck]amix=inputs=2:duration=longest:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11[out]")
        cmd += ["-i", str(music_wav)]
    else:
        graph = voice_fx + ";[key]anullsink;[v]loudnorm=I=-14:TP=-1.5:LRA=11[out]"
    cmd += ["-filter_complex", graph, "-map", "[out]", "-ar", "44100", "-t", str(seconds), str(out_wav)]
    subprocess.run(cmd, check=True)


def open_page(pw, design, size):
    browser = pw.chromium.launch(channel="chrome")
    page = browser.new_page(viewport={"width": size[0], "height": size[1]}, device_scale_factor=1)
    page.goto(Path(design).resolve().as_uri())
    page.evaluate(READY)
    return browser, page


def still(a):
    size = parse_size(a.size)
    with sync_playwright() as pw:
        browser, page = open_page(pw, a.design, size)
        # Freeze any animation at its end state for a still.
        page.evaluate(PAUSE_ALL)
        page.evaluate(SEEK, 600000)
        page.screenshot(path=a.out, type="jpeg", quality=92, clip={"x": 0, "y": 0, "width": size[0], "height": size[1]})
        browser.close()
    print(a.out)


def reel(a):
    size = parse_size(a.size)
    with sync_playwright() as pw:
        browser, page = open_page(pw, a.design, size)
        seconds = a.seconds or float(page.evaluate("() => document.body.dataset.duration || 8"))
        vo_json = page.evaluate("() => document.getElementById('voiceover')?.textContent || ''")
        vo_wav = None
        if vo_json.strip() and not a.no_voice:
            import json, tempfile
            vo_wav = Path(tempfile.mkdtemp()) / "vo.wav"
            spec = json.loads(vo_json)
            problems = voiceover_track(spec, seconds, vo_wav)
            if problems:
                browser.close()
                raise SystemExit("Voiceover does not fit:\n  " + "\n  ".join(problems))
            mixed = vo_wav.with_name("mix.wav")
            build_soundtrack(spec, seconds, vo_wav, mixed)
            vo_wav = mixed
        frames = int(round(seconds * a.fps))
        page.evaluate(PAUSE_ALL)
        cmd = [ffmpeg_exe(), "-y", "-loglevel", "error",
               "-f", "image2pipe", "-framerate", str(a.fps), "-c:v", "mjpeg", "-i", "-",
               *(["-i", str(vo_wav), "-af", "apad"] if vo_wav
                 else ["-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo"]), "-shortest",
               "-vf", "scale=in_range=full:out_range=tv,format=yuv420p", "-c:v", "libx264", "-profile:v", "high", "-crf", "19", "-color_range", "tv",
               "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", a.out]
        enc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
        clip = {"x": 0, "y": 0, "width": size[0], "height": size[1]}
        for i in range(frames):
            page.evaluate(SEEK, i * 1000 / a.fps)
            enc.stdin.write(page.screenshot(type="jpeg", quality=95, clip=clip))
        enc.stdin.close()
        if enc.wait() != 0:
            raise SystemExit("ffmpeg failed")
        if a.cover:
            page.evaluate(SEEK, seconds * 1000 * 0.6)
            page.screenshot(path=a.cover, type="jpeg", quality=92, clip=clip)
        browser.close()
    print(a.out)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = p.add_subparsers(dest="cmd", required=True)
    s = sp.add_parser("still"); s.add_argument("design"); s.add_argument("out"); s.add_argument("--size", default="1080x1350")
    s.set_defaults(fn=still)
    r = sp.add_parser("reel"); r.add_argument("design"); r.add_argument("out"); r.add_argument("--size", default="1080x1920")
    r.add_argument("--fps", type=int, default=30); r.add_argument("--no-voice", action="store_true"); r.add_argument("--seconds", type=float); r.add_argument("--cover")
    r.set_defaults(fn=reel)
    a = p.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
