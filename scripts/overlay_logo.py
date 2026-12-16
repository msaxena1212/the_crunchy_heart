"""Overlay the approved Crunchy Heart logo onto a generated image.

The logo PNG is composited as-is (only resized, never redrawn).

Usage:
  python scripts/overlay_logo.py INPUT OUTPUT [--position bottom-right]
         [--scale 0.14] [--margin 0.04] [--logo PATH] [--size WxH] [--quality 90]

  --scale   logo width as a fraction of the image's shorter side (default 0.14)
  --margin  edge margin as a fraction of the shorter side (default 0.04)
  --size    optionally resize/cover-crop the result to exact checklist
            dimensions first, e.g. 2400x1000
  Positions: top-left, top-right, bottom-left, bottom-right, top-center,
             bottom-center, center

Batch mode (every image in a folder, same settings):
  python scripts/overlay_logo.py --batch SRC_DIR DEST_DIR [options]
"""
import argparse
import sys
from pathlib import Path

from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_LOGO = ROOT / "assets" / "logo" / "the-crunchy-heart-logo.png"
EXTS = {".png", ".jpg", ".jpeg", ".webp"}


def place(img_size, logo_size, position, margin):
    w, h = img_size
    lw, lh = logo_size
    x = {"left": margin, "right": w - lw - margin, "center": (w - lw) // 2}
    y = {"top": margin, "bottom": h - lh - margin, "center": (h - lh) // 2}
    if position == "center":
        return x["center"], y["center"]
    v, _, hz = position.partition("-")
    return x[hz], y[v]


def overlay(src, dest, logo_path, position, scale, margin, size, quality):
    img = Image.open(src).convert("RGBA")
    if size:
        img = ImageOps.fit(img, size, Image.LANCZOS)
    short = min(img.size)
    lw = max(1, round(short * scale))
    logo = Image.open(logo_path).convert("RGBA")
    logo = logo.resize((lw, round(lw * logo.height / logo.width)), Image.LANCZOS)
    pos = place(img.size, logo.size, position, round(short * margin))
    img.alpha_composite(logo, pos)
    dest = Path(dest)
    dest.parent.mkdir(parents=True, exist_ok=True)
    out = img.convert("RGB")
    if dest.suffix.lower() == ".webp":
        out.save(dest, "WEBP", quality=quality, method=6)
    else:
        out.save(dest)
    print(f"{src} -> {dest} ({out.width}x{out.height})")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("input")
    p.add_argument("output")
    p.add_argument("--batch", action="store_true", help="treat INPUT/OUTPUT as folders")
    p.add_argument("--logo", default=str(DEFAULT_LOGO))
    p.add_argument("--position", default="bottom-right",
                   choices=["top-left", "top-right", "bottom-left", "bottom-right",
                            "top-center", "bottom-center", "center"])
    p.add_argument("--scale", type=float, default=0.14)
    p.add_argument("--margin", type=float, default=0.04)
    p.add_argument("--size", help="WxH, e.g. 2400x1000")
    p.add_argument("--quality", type=int, default=90)
    a = p.parse_args()

    size = tuple(int(n) for n in a.size.lower().split("x")) if a.size else None
    if not Path(a.logo).is_file():
        sys.exit(f"Logo not found: {a.logo}")

    if a.batch:
        src_dir, dest_dir = Path(a.input), Path(a.output)
        files = sorted(f for f in src_dir.rglob("*") if f.suffix.lower() in EXTS)
        if not files:
            sys.exit(f"No images in {src_dir}")
        for f in files:
            dest = dest_dir / f.relative_to(src_dir).with_suffix(".webp")
            overlay(f, dest, a.logo, a.position, a.scale, a.margin, size, a.quality)
    else:
        overlay(a.input, a.output, a.logo, a.position, a.scale, a.margin, size, a.quality)


if __name__ == "__main__":
    main()
