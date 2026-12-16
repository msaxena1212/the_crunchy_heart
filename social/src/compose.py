"""Finish generated media so every platform accepts it, and add the brand logo / text.

  still SRC OUT.jpg [--size 1080x1350] [--headline "..."] [--subline "..."] [--no-logo]
      Crop/resize to size, optional headline band, logo top-right. Always writes JPEG
      (Instagram rejects PNG).
  slideshow OUT.mp4 --scene SRC "text" SECONDS [--scene ...] [--size 1080x1920]
      Ken Burns slideshow reel from stills (ffmpeg).
  video SRC OUT.mp4 [--size 1080x1920] [--no-logo]
      Normalise an AI video for Reels/X: H.264 + AAC (silent track added if none), 30 fps,
      cropped to size, faststart, logo watermark.
  cover SRC_VIDEO OUT.jpg [--at 1.0]
      Grab a frame as the reel cover.

Sizes: feed 1080x1350 (4:5), square 1080x1080, reel/story 1080x1920 (9:16), pin 1000x1500 (2:3).
ffmpeg for slideshow/video/cover: system ffmpeg, or the bundled one from `pip install imageio-ffmpeg`
"""
import argparse
import shutil
import subprocess
import sys
import tempfile
import textwrap
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[2]
LOGO = ROOT / "assets" / "logo" / "kit" / "logo-badge.png"
CREAM = (248, 243, 225)


def font(names, size):
    for n in names:
        for base in (Path("C:/Windows/Fonts"), Path("/usr/share/fonts/truetype/dejavu")):
            if (base / n).exists():
                return ImageFont.truetype(str(base / n), size)
    return ImageFont.load_default(size)


HEAD = lambda s: font(["georgiab.ttf", "DejaVuSerif-Bold.ttf"], s)
BODY = lambda s: font(["segoeui.ttf", "DejaVuSans.ttf"], s)


def parse_size(s):
    w, h = s.lower().split("x")
    return int(w), int(h)


def add_logo(img, scale=0.18):
    if not LOGO.exists():
        return img
    w = img.width
    lg = Image.open(LOGO).convert("RGBA")
    lw = int(w * scale)
    lg = lg.resize((lw, round(lw * lg.height / lg.width)), Image.LANCZOS)
    img = img.convert("RGBA")
    img.alpha_composite(lg, (w - lw - int(w * 0.05), int(w * 0.05)))
    return img.convert("RGB")


def card(src, size, headline="", subline="", logo=True):
    w, h = size
    img = ImageOps.fit(Image.open(src).convert("RGB"), size, Image.LANCZOS)
    if headline or subline:
        band = Image.new("L", size, 0)
        d = ImageDraw.Draw(band)
        top = int(h * 0.55)
        for y in range(top, h):
            d.line([(0, y), (w, y)], fill=int(190 * (y - top) / (h - top)))
        img = Image.composite(Image.new("RGB", size, (20, 12, 6)), img, band.filter(ImageFilter.GaussianBlur(8)))
        draw = ImageDraw.Draw(img)
        hf, bf = HEAD(int(w * 0.085)), BODY(int(w * 0.042))
        lines = textwrap.wrap(headline, 18) if headline else []
        sub = textwrap.wrap(subline, 34) if subline else []
        y = h - int(h * 0.07) - len(sub) * bf.size * 1.3 - len(lines) * hf.size * 1.15
        for ln in lines:
            draw.text((w * 0.07, y), ln, font=hf, fill=CREAM)
            y += hf.size * 1.15
        y += hf.size * 0.2 if lines else 0
        for ln in sub:
            draw.text((w * 0.07, y), ln, font=bf, fill=CREAM)
            y += bf.size * 1.3
    return add_logo(img) if logo else img


def ffmpeg_exe():
    exe = shutil.which("ffmpeg")
    if exe:
        return exe
    try:
        import imageio_ffmpeg  # pip install imageio-ffmpeg (bundles ffmpeg)
        return imageio_ffmpeg.get_ffmpeg_exe()
    except ImportError:
        sys.exit("ffmpeg not found - run: python -m pip install imageio-ffmpeg")


def need_ffmpeg():
    ffmpeg_exe()


def run(cmd):
    subprocess.run([ffmpeg_exe(), "-y", "-loglevel", "error", *cmd], check=True)


def cmd_still(a):
    out = Path(a.out).with_suffix(".jpg")
    card(a.src, parse_size(a.size), a.headline, a.subline, not a.no_logo).save(out, "JPEG", quality=92)
    print(out)


def cmd_slideshow(a):
    need_ffmpeg()
    w, h = parse_size(a.size)
    fps = 30
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        clips = []
        for i, (src, text, secs) in enumerate(a.scene):
            frame = tmp / f"s{i}.jpg"
            card(src, (w, h), text, "", True).save(frame, quality=92)
            n = max(2, int(float(secs) * fps))
            clip = tmp / f"s{i}.mp4"
            run(["-loop", "1", "-i", str(frame),
                 "-vf", f"scale={w * 2}:-1,zoompan=z='min(zoom+0.0008,1.12)':d={n}:s={w}x{h}:fps={fps},format=yuv420p",
                 "-frames:v", str(n), "-c:v", "libx264", str(clip)])
            clips.append(clip)
        lst = tmp / "list.txt"
        lst.write_text("".join(f"file '{c.as_posix()}'\n" for c in clips))
        run(["-f", "concat", "-safe", "0", "-i", str(lst), "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo",
             "-shortest", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", a.out])
    print(a.out)


def cmd_video(a):
    need_ffmpeg()
    w, h = parse_size(a.size)
    vf = f"scale={w}:{h}:force_original_aspect_ratio=increase,crop={w}:{h},fps=30,format=yuv420p"
    inputs = ["-i", a.src, "-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo"]
    if not a.no_logo and LOGO.exists():
        lw = int(w * 0.16)
        inputs += ["-i", str(LOGO)]
        fc = f"[0:v]{vf}[v];[2:v]scale={lw}:-1[l];[v][l]overlay=W-w-{int(w * 0.05)}:{int(w * 0.05)}[out]"
        maps = ["-filter_complex", fc, "-map", "[out]"]
    else:
        maps = ["-vf", vf, "-map", "0:v"]
    # Keep the clip's own audio if it has any, else the silent track (Instagram wants an audio stream).
    probe = subprocess.run([ffmpeg_exe(), "-hide_banner", "-i", a.src], capture_output=True, text=True).stderr
    has_audio = "Audio:" in probe
    run([*inputs, *maps, "-map", "0:a" if has_audio else "1:a", "-shortest",
         "-c:v", "libx264", "-profile:v", "high", "-crf", "20", "-c:a", "aac", "-b:a", "128k",
         "-movflags", "+faststart", a.out])
    print(a.out)


def cmd_cover(a):
    need_ffmpeg()
    run(["-ss", str(a.at), "-i", a.src, "-frames:v", "1", "-q:v", "2", a.out])
    print(a.out)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = p.add_subparsers(dest="cmd", required=True)
    s = sp.add_parser("still"); s.add_argument("src"); s.add_argument("out")
    s.add_argument("--size", default="1080x1350"); s.add_argument("--headline", default=""); s.add_argument("--subline", default="")
    s.add_argument("--no-logo", action="store_true"); s.set_defaults(fn=cmd_still)
    s = sp.add_parser("slideshow"); s.add_argument("out"); s.add_argument("--size", default="1080x1920")
    s.add_argument("--scene", nargs=3, action="append", required=True, metavar=("SRC", "TEXT", "SECONDS")); s.set_defaults(fn=cmd_slideshow)
    s = sp.add_parser("video"); s.add_argument("src"); s.add_argument("out"); s.add_argument("--size", default="1080x1920")
    s.add_argument("--no-logo", action="store_true"); s.set_defaults(fn=cmd_video)
    s = sp.add_parser("cover"); s.add_argument("src"); s.add_argument("out"); s.add_argument("--at", default="1.0"); s.set_defaults(fn=cmd_cover)
    a = p.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
