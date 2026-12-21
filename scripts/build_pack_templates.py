"""Standard clear jar + clear pouch templates with the real logo front sticker and a back sticker.

- Bases: assets/templates/base-jar.png / base-pouch.png (clear, unprinted packs on a plain backdrop).
- The logo is never redrawn: assets/logo/the-crunchy-heart-logo-green.png is placed as-is.
- Back sticker fields are blank placeholders (____) to be filled per product. Nothing is invented.

Outputs (assets/templates/): front/back sticker artwork (transparent PNG) and the four mockups.
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

sys.path.insert(0, str(Path(__file__).parent))
from print_logo_on_pack import _cylinder_warp, square_canvas

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets/templates"
LOGO = Image.open(ROOT / "assets/logo/the-crunchy-heart-logo-green.png").convert("RGBA")

GREEN = (20, 86, 60)
GOLD = (197, 160, 82)
PAPER = (246, 238, 220)
INK_SOFT = (73, 54, 41)
FONTS = Path("C:/Windows/Fonts")


def font(size, bold=False):
    for name in (("segoeuib.ttf" if bold else "segoeui.ttf"), ("arialbd.ttf" if bold else "arial.ttf")):
        try:
            return ImageFont.truetype(str(FONTS / name), size)
        except OSError:
            continue
    return ImageFont.load_default()


def trimmed_logo(width):
    lg = LOGO.crop(LOGO.getbbox())
    return lg.resize((width, int(width * lg.height / lg.width)), Image.LANCZOS)


# ---------- artwork ----------

def front_sticker(d=1000, flavour=None):
    """Round paper sticker: gold ring + the real logo (+ an optional flavour name pill)."""
    s = 3
    img = Image.new("RGBA", (d * s, d * s), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    dr.ellipse([0, 0, d * s - 1, d * s - 1], fill=PAPER + (255,))
    ring = int(d * s * 0.035)
    dr.ellipse([ring, ring, d * s - 1 - ring, d * s - 1 - ring], outline=GOLD + (255,), width=int(d * s * 0.008))
    img = img.resize((d, d), Image.LANCZOS)
    if not flavour:
        lg = trimmed_logo(int(d * 0.74))
        img.alpha_composite(lg, ((d - lg.width) // 2, (d - lg.height) // 2))
        return img
    lg = trimmed_logo(int(d * 0.64))
    top = int(d * 0.17)
    img.alpha_composite(lg, ((d - lg.width) // 2, top))
    dr = ImageDraw.Draw(img)
    f = font(int(d * 0.062), True)
    txt = flavour.upper()
    tw = dr.textlength(txt, font=f)
    ph, pw = int(d * 0.105), int(tw + d * 0.12)
    px, py = (d - pw) // 2, int(d * 0.745)
    dr.rounded_rectangle([px, py, px + pw, py + ph], radius=ph // 2, fill=GREEN)
    dr.text((d / 2, py + ph / 2), txt, font=f, fill=PAPER, anchor="mm")
    return img


def veg_mark(dr, x, y, size, width=5):
    """The standard Indian vegetarian mark: green outlined square with a green dot."""
    dr.rectangle([x, y, x + size, y + size], outline=(0, 128, 0), width=width)
    r = size * 0.30
    cx, cy = x + size / 2, y + size / 2
    dr.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(0, 128, 0))


def back_sticker(w=900, h=1180, name="[ Product name ]", variant="[ Flavour / variant ]"):
    s = 2
    img = Image.new("RGBA", (w * s, h * s), (0, 0, 0, 0))
    dr = ImageDraw.Draw(img)
    dr.rounded_rectangle([0, 0, w * s - 1, h * s - 1], radius=48 * s, fill=PAPER + (255,))
    inset = 16 * s
    dr.rounded_rectangle([inset, inset, w * s - 1 - inset, h * s - 1 - inset], radius=36 * s,
                         outline=GOLD + (255,), width=3 * s)
    img = img.resize((w, h), Image.LANCZOS)
    dr = ImageDraw.Draw(img)

    pad = 56
    lg = trimmed_logo(300)
    img.alpha_composite(lg, (pad, 50))
    veg_mark(dr, w - pad - 64, 56, 64)
    dr.text((w - pad - 32, 130), "VEG", font=font(24, True), fill=(0, 128, 0), anchor="mm")

    y = 50 + lg.height + 26
    dr.line([pad, y, w - pad, y], fill=GOLD, width=3)
    y += 22
    dr.text((pad, y), name, font=font(46, True), fill=GREEN)
    y += 62
    dr.text((pad, y), variant, font=font(30), fill=INK_SOFT)
    y += 64

    dr.text((pad, y), "INGREDIENTS", font=font(24, True), fill=GREEN)
    y += 34
    for _ in range(2):
        dr.line([pad, y + 24, w - pad, y + 24], fill=(190, 178, 150), width=2)
        y += 40
    y += 16

    dr.text((pad, y), "NUTRITION INFORMATION  (per 100 g)", font=font(24, True), fill=GREEN)
    y += 40
    rows = ["Energy (kcal)", "Protein (g)", "Carbohydrate (g)", "   of which sugars (g)", "Total fat (g)",
            "   Saturated fat (g)", "Sodium (mg)"]
    tx0, tx1, rh = pad, w - pad, 40
    top = y
    for i, r in enumerate(rows):
        yy = top + i * rh
        if i % 2 == 0:
            dr.rectangle([tx0, yy, tx1, yy + rh], fill=(238, 228, 204))
        dr.text((tx0 + 14, yy + rh / 2), r, font=font(24), fill=INK_SOFT, anchor="lm")
        dr.text((tx1 - 14, yy + rh / 2), "____", font=font(24), fill=INK_SOFT, anchor="rm")
    dr.rectangle([tx0, top, tx1, top + rh * len(rows)], outline=GREEN, width=2)
    y = top + rh * len(rows) + 26

    col = (w - 2 * pad) // 2
    fields = [("Net wt.", "____ g"), ("MRP  \u20b9", "____"), ("Mfd.", "__ / __"), ("Best before", "__ / __")]
    for i, (k, v) in enumerate(fields):
        fx = pad + (i % 2) * col
        fy = y + (i // 2) * 44
        dr.text((fx, fy), f"{k}  {v}", font=font(25, True), fill=GREEN)
    y += 44 * 2 + 14
    dr.text((pad, y), "FSSAI Lic. No. ______________", font=font(25), fill=INK_SOFT)
    y += 40
    dr.text((pad, y), "Storage: keep airtight, cool and dry.", font=font(22), fill=INK_SOFT)
    y += 36
    dr.text((pad, y), "Marketed by: The Crunchy Heart, __________________", font=font(22), fill=INK_SOFT)
    y += 34
    dr.text((pad, y), "Customer care: ______________", font=font(22), fill=INK_SOFT)

    bx1, by1 = w - pad, h - 44
    bx0, by0 = bx1 - 230, by1 - 120
    dr.rectangle([bx0, by0, bx1, by1], outline=(160, 148, 120), width=2)
    dr.text(((bx0 + bx1) / 2, (by0 + by1) / 2), "BARCODE", font=font(22), fill=(160, 148, 120), anchor="mm")
    return img


# ---------- compositing ----------

def place(base, art, cx, cy, w, h, cylinder=0.0):
    """Stick `art` (RGBA) on the pack at (cx, cy), lit like the paper it is: left-bright, with a soft contact shadow."""
    art = art.resize((w, h), Image.LANCZOS)
    if cylinder:
        art = _cylinder_warp(art, cylinder)
        # the wrap also foreshortens the edges, so narrow the sticker slightly
        art = art.resize((int(w * (1 - 0.10 * cylinder)), h), Image.LANCZOS)
        w = art.width
    a = np.asarray(art).astype(np.float32)
    xs = np.linspace(1.04, 0.92, w, dtype=np.float32)[None, :, None]
    if cylinder:
        edge = np.cos(np.linspace(-1, 1, w) * 1.1 * cylinder * 1.6)[None, :, None].astype(np.float32)
        xs = xs * (0.90 + 0.10 * edge)
    a[..., :3] = np.clip(a[..., :3] * xs, 0, 255)
    art = Image.fromarray(a.astype(np.uint8), "RGBA")

    x0, y0 = int(cx - w / 2), int(cy - h / 2)
    base = base.convert("RGBA")
    shadow = Image.new("RGBA", base.size, (0, 0, 0, 0))
    sh = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    sh.putalpha(art.getchannel("A").point(lambda v: int(v * 0.35)))
    shadow.paste(sh, (x0 + 5, y0 + 7), sh)
    shadow = shadow.filter(ImageFilter.GaussianBlur(7))
    base = Image.alpha_composite(base, shadow)
    base.alpha_composite(art, (x0, y0))
    return base.convert("RGB")


FLAVOURS = [  # slug, display name
    ("plain", "Plain"),
    ("peri-peri", "Peri Peri"),
    ("himalayan-salt", "Himalayan Salt"),
    ("cream-onion", "Cream & Onion"),
    ("tomato-tangy", "Tomato Tangy"),
    ("chilli-garlic", "Chilli Garlic"),
    ("pudina", "Pudina"),
    ("bihari-chat", "Bihari Chat"),
    ("cheese-herbs", "Cheese & Herbs"),
]


def build(slug, label):
    d = OUT / "flavours" / slug
    d.mkdir(parents=True, exist_ok=True)
    plain = slug == "plain"
    front = front_sticker(flavour=None if plain else label)
    back = back_sticker(name="Roasted Makhana (Fox Nut)" if not plain else "Raw Makhana (Fox Nut)",
                        variant="Flavour: " + label if not plain else "Plain, unflavoured")
    front.save(d / "sticker-front.png")
    back.save(d / "sticker-back.png")
    jar = Image.open(OUT / "bases" / f"jar-{slug}.webp").convert("RGB")
    pouch = Image.open(OUT / "bases" / f"pouch-{slug}.webp").convert("RGB")
    bh = lambda w: int(w * back.height / back.width)
    views = {
        "jar-front": place(jar, front, 512, 560, 360, 360, cylinder=0.25),
        "jar-back": place(ImageOps.mirror(jar), back, 512, 560, 430, bh(430), cylinder=0.25),
        "pouch-front": place(pouch, front, 512, 690, 440, 440),
        "pouch-back": place(ImageOps.mirror(pouch), back, 512, 690, 470, bh(470)),
    }
    for k, im in views.items():
        im.save(d / f"{k}.webp", "WEBP", quality=92, method=6)
    return views


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    all_views = {}
    for slug, label in FLAVOURS:
        all_views[slug] = build(slug, label)
        print("ok", slug)
    T = 330
    for n, chunk in enumerate([FLAVOURS[:5], FLAVOURS[5:]]):
        sheet = Image.new("RGB", (4 * T, len(chunk) * T), (250, 246, 238))
        for r, (slug, _) in enumerate(chunk):
            for c, k in enumerate(["jar-front", "jar-back", "pouch-front", "pouch-back"]):
                im = all_views[slug][k].copy()
                im.thumbnail((T, T))
                sheet.paste(im, (c * T + (T - im.width) // 2, r * T + (T - im.height) // 2))
        sheet.save(ROOT / f"assets/generated/raw/w_templates_flavours_{n + 1}.jpg", quality=88)
    print("done")


if __name__ == "__main__":
    main()
