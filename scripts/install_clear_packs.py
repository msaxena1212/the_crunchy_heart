"""Install the clear (unprinted) pack photos from assets/generated/raw/v3 into the site.

The packs are intentionally blank and transparent: the logo sticker and back sticker are
applied later by the brand team, so nothing is composited here.
"""
import sys
from pathlib import Path
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
from recolor_maroon import save_retry

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "assets/generated/raw/v3"
SITE = ROOT / "client/src/assets"

# raw name -> (site webp, root png, crop focus: 'x' offset fraction for landscape, 'y' offset px for portrait)
ITEMS = {
    "jar-bihari-chat": ("bihari-chat", "BIHARI CHAT.png"),
    "jar-cheese-herbs": ("cheese-herbs", "cheese-herbs.png"),
    "jar-chilli-garlic": ("chilli-garlic", "CHILLI GARLIC.png"),
    "jar-cream-onion": ("cream-onion", "CREAM & ONION.png"),
    "jar-himalayan-salt": ("himalayan-salt", "HIMALAYAN SALT.png"),
    "jar-peri-peri": ("peri-peri", "PERI PERI.png"),
    "jar-pudina": ("pudina", "PUDINA.png"),
    "jar-tomato-tangy": ("tomato-tangy", "TOMATO TANGY.png"),
    "pk-raw100": ("raw-makhana-100g", "RAW MAKHANA - 100g.png"),
    "pk-raw200": ("raw-makhana-200g", "RAW MAKHANA - 200g.png"),
    "pk-raw500": ("raw-makhana-500g", "RAW MAKHANA - 500g.png"),
    "pk-raw1kg": ("raw-makhana-1kg", "RAW MAKHANA - 1kg.png"),
    "pk-igpack": ("instagram-packaging", "INSTAGRAM IMAGE 5 \u2014 PACKAGING + INGREDIENT.png"),
    "pk-igprod": ("instagram-product", "INSTAGRAM IMAGE 1 \u2014 HERO PRODUCT STILL LIFE.png"),
    "pk-workbreak": ("social-work-break", "SOCIAL IMAGE 1 \u2014 WORK BREAK.png"),
    "pk-bulk": ("bulk-makhana", None),
}
LANDSCAPE_X = {"pk-bulk": 0.62, "pk-workbreak": 0.30}   # where the subject sits, 0 = left edge


def square(im, name):
    w, h = im.size
    if h > w:                                  # portrait: keep the zip-lock top, trim the table
        top = min(h - w, int((h - w) * 0.45))
        return im.crop((0, top, w, top + w))
    if w > h:
        left = int((w - h) * LANDSCAPE_X.get(name, 0.5))
        return im.crop((left, 0, left + h, h))
    return im


for name, (site, root_png) in ITEMS.items():
    im = square(Image.open(RAW / f"{name}.png").convert("RGB"), name)
    save_retry(im.resize((1100, 1100), Image.LANCZOS), SITE / f"{site}.webp", "WEBP", quality=90, method=6)
    if root_png:
        save_retry(im.resize((1254, 1254), Image.LANCZOS), ROOT / "assets" / root_png, "PNG", optimize=True)
    print("ok", site)
