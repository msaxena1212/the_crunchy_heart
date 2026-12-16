"""Rebuild the flavour-jar, raw-pouch, bulk and lifestyle pack images with the real logo.

Reads the blank-pack generations from assets/generated/raw/v2/ and prints
assets/logo/the-crunchy-heart-logo.png into each blank circle.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from PIL import Image
from print_logo_on_pack import print_logo, square_canvas

ROOT = Path(__file__).resolve().parent.parent
R = ROOT / "assets/generated/raw/v2/"
C = ROOT / "client/src/assets/"
LOGO = square_canvas(Image.open(ROOT / "assets/logo/the-crunchy-heart-logo.png"), fill=0.80)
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

for src, out, cx, cy, d, cyl in ITEMS:
    raw = Image.open(R / src).convert("RGB")
    im = raw.resize((SIZE, SIZE), Image.LANCZOS)
    k = SIZE / raw.width
    im = print_logo(im, LOGO, cx * k, cy * k, d * k, cylinder=cyl, ref=WHITE)
    im.save(C / out, "WEBP", quality=90, method=6)
    prev = im.copy()
    prev.thumbnail((640, 640))
    prev.save(ROOT / f"assets/generated/raw/w_pk_{Path(out).stem}.jpg", quality=88)
    print("ok", out)
