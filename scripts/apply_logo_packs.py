"""Rebuild the flavour-jar, raw-pouch, bulk and lifestyle pack images with the real logo.

Reads the blank-pack generations from assets/generated/raw/v2/ and prints
assets/logo/the-crunchy-heart-logo-green.png (red-free) into each blank circle.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from PIL import Image
from print_logo_on_pack import print_logo, square_canvas
from recolor_maroon import recolor_guided, anchors_from_items, save_retry

ROOT = Path(__file__).resolve().parent.parent
R = ROOT / "assets/generated/raw/v2/"
C = ROOT / "client/src/assets/"
LOGO = square_canvas(Image.open(ROOT / "assets/logo/the-crunchy-heart-logo-green.png"), fill=0.80)
WHITE = (255, 255, 255)
SIZE = 1100

# (raw file, output file, circle centre x, y, diameter, cylinder curvature) in the 1024px source
ITEMS = [
    ("jar-bihari-chat.png",    "bihari-chat.webp",    508, 525, 262, 0.25),
    ("jar-cheese-herbs.png",   "cheese-herbs.webp",   514, 515, 262, 0.25),
    ("jar-chilli-garlic.png",  "chilli-garlic.webp",  507, 530, 278, 0.25),
    ("jar-cream-onion.png",    "cream-onion.webp",    539, 552, 278, 0.25),
    ("jar-himalayan-salt.png", "himalayan-salt.webp", 555, 552, 293, 0.25),
    ("jar-peri-peri.png",      "peri-peri.webp",      506, 528, 277, 0.25),
    ("jar-pudina.png",         "pudina.webp",         514, 528, 259, 0.25),
    ("jar-tomato-tangy.png",   "tomato-tangy.webp",   490, 557, 259, 0.25),
    ("pk-raw100.png",          "raw-makhana-100g.webp", 595, 531, 248, 0),
    ("pk-raw200.png",          "raw-makhana-200g.webp", 643, 486, 322, 0),
    ("pk-raw500.png",          "raw-makhana-500g.webp", 397, 501, 299, 0),
    ("pk-raw1kg.png",          "raw-makhana-1kg.webp",  578, 496, 363, 0),
    ("pk-bulk.png",            "bulk-makhana.webp",     374, 462, 371, 0),
    ("pk-igpack.png",          "instagram-packaging.webp", 634, 427, 283, 0),
    ("pk-igprod.png",          "instagram-product.webp",   598, 482, 298, 0),
    ("pk-workbreak.png",       "social-work-break.webp",   778, 504, 251, 0),
]

ROOT_NAMES = {
    "bihari-chat.webp": "BIHARI CHAT.png",
    "cheese-herbs.webp": "cheese-herbs.png",
    "chilli-garlic.webp": "CHILLI GARLIC.png",
    "cream-onion.webp": "CREAM & ONION.png",
    "himalayan-salt.webp": "HIMALAYAN SALT.png",
    "peri-peri.webp": "PERI PERI.png",
    "pudina.webp": "PUDINA.png",
    "tomato-tangy.webp": "TOMATO TANGY.png",
    "raw-makhana-100g.webp": "RAW MAKHANA - 100g.png",
    "raw-makhana-200g.webp": "RAW MAKHANA - 200g.png",
    "raw-makhana-500g.webp": "RAW MAKHANA - 500g.png",
    "raw-makhana-1kg.webp": "RAW MAKHANA - 1kg.png",
    "instagram-packaging.webp": "INSTAGRAM IMAGE 5 \u2014 PACKAGING + INGREDIENT.png",
    "instagram-product.webp": "INSTAGRAM IMAGE 1 \u2014 HERO PRODUCT STILL LIFE.png",
    "social-work-break.webp": "SOCIAL IMAGE 1 \u2014 WORK BREAK.png",
}

to_root = "--root" in sys.argv   # also rebuild the 1254px source PNGs in assets/

for src, out, cx, cy, d, cyl in ITEMS:
    if to_root:
        if out not in ROOT_NAMES:
            continue
        size = 1254
        dest = ROOT / "assets" / ROOT_NAMES[out]
    else:
        size = SIZE
        dest = C / out
    raw = Image.open(R / src).convert("RGB")
    raw = recolor_guided(raw, anchors_from_items([(cx, cy, d, cyl)]))[0]   # maroon packaging -> forest green
    im = raw.resize((size, size), Image.LANCZOS)
    k = size / raw.width
    im = print_logo(im, LOGO, cx * k, cy * k, d * k, cylinder=cyl, ref=WHITE)
    if to_root:
        save_retry(im, dest, "PNG", optimize=True)
    else:
        save_retry(im, dest, "WEBP", quality=90, method=6)
        prev = im.copy()
        prev.thumbnail((640, 640))
        prev.save(ROOT / f"assets/generated/raw/w_pk_{Path(out).stem}.jpg", quality=88)
    print("ok", dest.name)
