"""Install clear-pack banner photos (assets/generated/raw/v3b) into the site at each slot's size."""
import sys
from pathlib import Path
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
from recolor_maroon import save_retry

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "assets/generated/raw/v3b"   # default source; install(raw_dir) can point elsewhere
SITE = ROOT / "client/src/assets"


def fit(im, w, h, fx=0.5, fy=0.5):
    """Cover-crop to the target aspect, then resize."""
    sw, sh = im.size
    if sw / sh > w / h:
        cw = int(sh * w / h); left = int((sw - cw) * fx); box = (left, 0, left + cw, sh)
    else:
        ch = int(sw * h / w); top = int((sh - ch) * fy); box = (0, top, sw, top + ch)
    return im.crop(box).resize((w, h), Image.LANCZOS)


JOBS = [  # raw, output (relative to client/src/assets), w, h, focus x, focus y
    ("hero-image", "hero-image.webp", 2000, 1600, .5, .5),
    ("our-story", "our-story.webp", 2000, 1600, .5, .5),
    ("everyday-crunch", "everyday-crunch.webp", 1200, 1200, .5, .5),
    ("festive-box", "festive-box.webp", 1600, 1200, .5, .5),
    ("festive-box", "products/festive-discovery-box.webp", 1200, 1200, .5, .5),
    ("festive-box", "social-festive-gifting.webp", 1080, 1350, .45, .5),
] + [(c, f"categories/{c}.webp", 2400, 1000, .5, .5) for c in
     ["dry-fruits", "spices", "seeds-superfoods", "grains-millets", "whole-spices", "ground-spices", "blended-masalas", "bulk-wholesale"]]

def install(raw_dir=RAW):
    for raw, out, w, h, fx, fy in JOBS:
        im = fit(Image.open(Path(raw_dir) / f"{raw}.png").convert("RGB"), w, h, fx, fy)
        save_retry(im, SITE / out, "WEBP", quality=88, method=6)
        print("ok", out)


if __name__ == "__main__":
    install()
