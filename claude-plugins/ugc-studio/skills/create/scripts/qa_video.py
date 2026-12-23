"""Technical check for a finished video. Needs ffmpeg on PATH or `pip install imageio-ffmpeg`.

  python qa_video.py final.mp4 [--target 30] [--size 1080x1920] [--frames 5] [--frames-dir frames]

Exit codes: 0 pass, 1 a check failed, 2 could not run.
"""
import argparse
import re
import shutil
import subprocess
import sys
from pathlib import Path


def find_ffmpeg():
    path = shutil.which("ffmpeg")
    if path:
        return path
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except (ImportError, RuntimeError):
        return None


def run(ffmpeg, *args):
    done = subprocess.run([ffmpeg, "-hide_banner", "-nostdin", *args],
                          capture_output=True, text=True, encoding="utf-8", errors="replace")
    return done.returncode, done.stderr


def last_number(pattern, text):
    found = re.findall(pattern, text)
    return float(found[-1]) if found else None


def main():
    ap = argparse.ArgumentParser(description="Technical check for a finished video.")
    ap.add_argument("video", type=Path)
    ap.add_argument("--target", type=float, help="intended length in seconds (tolerance 2s)")
    ap.add_argument("--size", default="1080x1920")
    ap.add_argument("--frames", type=int, default=5)
    ap.add_argument("--frames-dir", type=Path, help="default: frames/ beside the video")
    args = ap.parse_args()

    if not args.video.is_file():
        print(f"ERROR: no such file: {args.video}")
        return 2
    ffmpeg = find_ffmpeg()
    if not ffmpeg:
        print("ERROR: ffmpeg not found. Install it, or: python -m pip install imageio-ffmpeg")
        return 2

    video = str(args.video)
    info = run(ffmpeg, "-i", video)[1]
    length = re.search(r"Duration: (\d+):(\d+):([\d.]+)", info)
    stream = re.search(r"Stream #.*Video: .*", info)
    if not length or not stream:
        print(f"ERROR: not a readable video: {args.video}")
        return 2
    seconds = int(length[1]) * 3600 + int(length[2]) * 60 + float(length[3])
    size = re.search(r"\b(\d{2,5}x\d{2,5})\b", stream[0])
    fps = re.search(r"([\d.]+) fps", stream[0])
    has_audio = bool(re.search(r"Stream #.*Audio: ", info))

    failed = False

    def check(name, ok, detail):
        nonlocal failed
        failed = failed or not ok
        print(f"{'PASS' if ok else 'FAIL'}  {name}: {detail}")

    if args.target is None:
        print(f"INFO  duration: {seconds:.1f}s (no --target given)")
    else:
        check("duration", abs(seconds - args.target) <= 2, f"{seconds:.1f}s, target {args.target:g}s")
    check("size", bool(size) and size[1] == args.size, f"{size[1] if size else 'unknown'}, want {args.size}")
    check("frame rate", bool(fps) and float(fps[1]) >= 23.9, f"{fps[1] if fps else 'unknown'} fps")
    check("audio track", has_audio, "present" if has_audio else "missing")

    code, log = run(ffmpeg, "-v", "error", "-i", video, "-f", "null", "-")
    check("decodes cleanly", code == 0 and not log.strip(), log.strip()[:300] or "no errors")

    if has_audio:
        log = run(ffmpeg, "-i", video, "-vn", "-af", "ebur128=peak=true", "-f", "null", "-")[1]
        summary = log[log.rfind("Summary:"):]
        loud = last_number(r"I:\s+(-?[\d.]+) LUFS", summary)
        peak = last_number(r"Peak:\s+(-?[\d.]+) dBFS", summary)
        check("loudness", loud is not None and -15.5 <= loud <= -12.5,
              "silent or unreadable" if loud is None else f"{loud} LUFS, want about -14")
        check("true peak", peak is not None and peak <= -0.5,
              "silent or unreadable" if peak is None else f"{peak} dBTP, want below -0.5")

    out = args.frames_dir or args.video.parent / "frames"
    out.mkdir(parents=True, exist_ok=True)
    count = max(2, args.frames)
    first, last = min(0.5, seconds / 4), max(seconds - 0.5, seconds * 3 / 4)
    saved = []
    for i in range(count):
        at = first + (last - first) * i / (count - 1)
        target = out / f"{args.video.stem}-{at:05.1f}s.jpg"
        run(ffmpeg, "-y", "-ss", f"{at:.3f}", "-i", video, "-frames:v", "1", "-q:v", "3", str(target))
        if target.is_file():
            saved.append(target)
    check("frames saved", len(saved) == count, f"{len(saved)} of {count}")
    for path in saved:
        print(f"      {path}")

    print("RESULT: FAIL" if failed else "RESULT: PASS (now look at the frames)")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
