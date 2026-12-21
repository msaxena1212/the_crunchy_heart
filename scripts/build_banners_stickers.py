"""Put the real logo sticker on every pack in the hero and banner photos, then install them.

Input : assets/generated/raw/v3b/*.png  (clear, unprinted packs, one ingredient per pack)
Output: assets/generated/raw/v3c/*.png  (same scenes + logo stickers) and the site webps.

The logo is never redrawn: build_pack_templates.front_sticker() places the real artwork.
Large packs (diameter >= 170 px) also get a small name tag; smaller ones get the logo only.
Anchors are (centre x, centre y, sticker diameter, tag, is_jar) in each raw image's pixels.
"""
import sys
from pathlib import Path

from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
from build_pack_templates import front_sticker, place
from install_clear_banners import install
from recolor_maroon import save_retry

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "assets/generated/raw/v3b"
DST = ROOT / "assets/generated/raw/v3c"

J, P = True, False   # jar / pouch-or-bag
ANCHORS = {
    "hero-image": [(152, 590, 130, None, J), (356, 590, 115, None, J), (640, 470, 250, "MAKHANA", P),
                   (906, 640, 120, None, J), (1125, 600, 170, "CASHEWS", P)],
    "our-story": [(412, 520, 260, "MAKHANA", P), (727, 590, 170, "MAKHANA", J)],
    "everyday-crunch": [(740, 470, 300, "MAKHANA", P)],
    "festive-box": [(515, 305, 110, None, P), (775, 350, 120, None, J), (1060, 360, 110, None, P),
                    (450, 545, 120, None, J), (730, 580, 120, None, P), (1015, 620, 120, None, J)],
    "dry-fruits": [(1108, 330, 190, "CASHEWS", P), (1366, 380, 140, None, J), (1610, 400, 140, None, J)],
    "spices": [(1100, 340, 190, "CARDAMOM", P), (1362, 390, 140, None, J), (1596, 400, 140, None, J)],
    "seeds-superfoods": [(1122, 300, 190, "CHIA", P), (1402, 400, 150, None, J), (1648, 440, 140, None, J)],
    "grains-millets": [(1115, 340, 200, "FOXTAIL MILLET", P), (1369, 400, 140, None, J), (1608, 410, 140, None, J)],
    "whole-spices": [(1168, 330, 190, "CINNAMON", P), (1430, 410, 140, None, J), (1652, 420, 140, None, J)],
    "ground-spices": [(1095, 330, 190, "TURMERIC", P), (1352, 380, 140, None, J), (1592, 390, 140, None, J)],
    "blended-masalas": [(1112, 340, 190, "GARAM MASALA", P), (1354, 430, 130, None, J), (1580, 440, 140, None, J)],
    "bulk-wholesale": [(978, 380, 190, "MAKHANA", P), (1243, 400, 200, "ALMONDS", P), (1530, 400, 200, "FOXTAIL MILLET", P)],
}

DST.mkdir(parents=True, exist_ok=True)
for name in SRC.glob("*.png"):
    if name.stem not in ANCHORS:
        Image.open(name).save(DST / name.name)

for name, items in ANCHORS.items():
    im = Image.open(SRC / f"{name}.png").convert("RGB")
    for cx, cy, d, tag, jar in items:
        art = front_sticker(flavour=tag if (tag and d >= 170) else None)
        im = place(im, art, cx, cy, d, d, cylinder=0.25 if jar else 0.0)
    save_retry(im, DST / f"{name}.png", "PNG")
    print("stickered", name)

install(DST)
