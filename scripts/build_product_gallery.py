"""Extra gallery pictures for product pages, made only from the approved product photos.

For each product: a close-up crop and a "how to enjoy it" card (text from
database/content/product-content.json). For each makhana flavour: the labelled jar and a close-up.
The logo is placed as-is, never redrawn. Output: client/src/assets/products/gallery/.

Pictures that already exist are kept; delete one to build it again.

    python scripts/build_product_gallery.py [--art DIR]   # DIR: a checkout holding the current pack art
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
ART = Path(sys.argv[sys.argv.index("--art") + 1]).resolve() if "--art" in sys.argv else ROOT
SITE = ART / "client/src/assets"
OUT = ROOT / "client/src/assets/products/gallery"
CONTENT = json.loads((ROOT / "database/content/product-content.json").read_text(encoding="utf-8"))
NAMES = json.loads((ROOT / "database/content/product-names.json").read_text(encoding="utf-8"))

GREEN, GOLD, PAPER, INK = (20, 86, 60), (197, 160, 82), (251, 246, 236), (73, 54, 41)
SIZE = 1080
FLAVOURS = ["himalayan-salt", "peri-peri", "pudina", "cream-onion", "tomato-tangy", "chilli-garlic", "bihari-chat", "cheese-herbs"]
SPECIAL = {"flavoured-makhana": "everyday-crunch.webp", "raw-makhana": "raw-makhana-500g.webp", "bulk-raw-makhana": "bulk-makhana.webp"}
HEADINGS = {"festive-discovery-box": "Made for", "heritage-mithila-royal-pantry-box": "Made for", "bulk-raw-makhana": "Three sizes",
            "pistachio-roasted-salted": "Good for", "flavoured-makhana": "Good for", "whole-in-shell-walnut": "Good for"}
# Close-up window as fractions of the photo: the pieces lying in front of the bowl, seen near full size.
# Shorter names where the full one would be too small to read on the card.
CARD_NAMES = {"bulk-raw-makhana": "Bulk Raw Makhana", "lakadong-turmeric-powder": "Lakadong Turmeric",
              "royal-white-quinoa": "Royal White Quinoa", "festive-discovery-box": "The Crunch Box",
              "green-cardamom-bold-8mm": "Idukki Bold Cardamom", "foxtail-millet-unpolished": "Foxtail Millet (Kangni)"}
CLOSE = (0.03, 0.42, 0.58, 0.97)
CLOSE_FOR = {"flavoured-makhana": None, "raw-makhana": None, "bulk-raw-makhana": None,
             "festive-discovery-box": None, "heritage-mithila-royal-pantry-box": None,
             "sweet-basil-seeds-sabja": (0.10, 0.35, 0.65, 0.90), "royal-kitchen-king-masala": (0.05, 0.42, 0.60, 0.97)}

LOGO = Image.open(ART / "assets/logo/the-crunchy-heart-logo-green.png").convert("RGBA")
LOGO = LOGO.crop(LOGO.getbbox())


def font(name, size):
    return ImageFont.truetype(f"C:/Windows/Fonts/{name}.ttf", size)


def photo(slug):
    p = SITE / SPECIAL[slug] if slug in SPECIAL else SITE / f"products/{slug}.webp"
    im = Image.open(p).convert("RGB")
    s = min(im.size)
    return im.crop(((im.width - s) // 2, (im.height - s) // 2, (im.width + s) // 2, (im.height + s) // 2)).resize((SIZE, SIZE), Image.LANCZOS)


def crop(im, box, size=1000):
    return im.crop([int(v * im.width) for v in box[:1]] + [int(box[1] * im.height), int(box[2] * im.width), int(box[3] * im.height)]).resize((size, size), Image.LANCZOS)


def fit(draw, text, name, size, width):
    while draw.textlength(text, font=font(name, size)) > width:
        size -= 2
    return font(name, size)


def card(slug, im):
    c = Image.new("RGB", (SIZE, SIZE), PAPER)
    c.paste(im.crop((0, 60, SIZE, 700)), (0, 0))
    d = ImageDraw.Draw(c)
    d.rectangle([0, 640, SIZE, 645], fill=GOLD)
    lg = LOGO.resize((230, int(230 * LOGO.height / LOGO.width)), Image.LANCZOS)
    c.paste(lg, (SIZE - 60 - lg.width, 690), lg)
    name = CARD_NAMES.get(slug, NAMES[slug])
    x, w = 64, SIZE - 64 - 60 - 230 - 40
    d.text((x, 680), HEADINGS.get(slug, "How to enjoy"), font=font("segoeuib", 28), fill=GOLD)
    d.text((x, 716), name, font=fit(d, name, "georgiab", 54, w), fill=GREEN)
    for i, use in enumerate(CONTENT[slug]["uses"]):
        y = 822 + i * 72
        d.ellipse([x, y + 12, x + 16, y + 28], fill=GOLD)
        d.text((x + 38, y), use, font=fit(d, use, "segoeui", 38, SIZE - 2 * x - 38), fill=INK)
    return c


def done(name):
    return (OUT / f"{name}.webp").exists()


def save(im, name):
    im.save(OUT / f"{name}.webp", "WEBP", quality=84, method=4)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    for slug in CONTENT:
        box = CLOSE_FOR.get(slug, CLOSE)
        if done(f"{slug}-uses") and (not box or done(f"{slug}-closeup")):
            continue
        im = photo(slug)
        save(card(slug, im), f"{slug}-uses")
        if box:
            save(crop(im, box), f"{slug}-closeup")
        print("ok", slug, flush=True)
    base = ART / "assets/templates"
    for f in FLAVOURS:
        if done(f"makhana-{f}-jar") and done(f"makhana-{f}-closeup"):
            continue
        save(Image.open(base / f"flavours/{f}/jar-front.webp").convert("RGB"), f"makhana-{f}-jar")
        save(crop(Image.open(base / f"bases/jar-{f}.webp").convert("RGB"), (0.30, 0.40, 0.70, 0.80), 900), f"makhana-{f}-closeup")
    if not done("raw-makhana-pouch"):
        save(Image.open(base / "flavours/plain/pouch-front.webp").convert("RGB").crop((0, 130, 1024, 1154)), "raw-makhana-pouch")
    if not done("raw-makhana-closeup"):
        save(crop(Image.open(base / "bases/jar-plain.webp").convert("RGB"), (0.30, 0.40, 0.70, 0.80), 900), "raw-makhana-closeup")


if __name__ == "__main__":
    main()
