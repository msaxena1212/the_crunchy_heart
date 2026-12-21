"""Rebuild every logo'd image from the raw generations using assets/logo/the-crunchy-heart-logo.png."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from PIL import Image, ImageDraw, ImageOps
from print_logo_on_pack import print_logo, square_canvas, paper_disc
from recolor_maroon import recolor_guided, anchors_from_items, save_retry

ROOT = Path(__file__).resolve().parent.parent
R = ROOT / "assets/generated/raw/v2/"
G = ROOT / "assets/generated/"
C = ROOT / "client/src/assets/"
LOGO = square_canvas(Image.open(ROOT / "assets/logo/the-crunchy-heart-logo-green.png"), fill=0.80)
WHITE = (255, 255, 255)

def put(im, cx, cy, d, cyl=0.0, disc=False):
    if disc:
        im = paper_disc(im, cx, cy, d, cylinder=cyl)
    return print_logo(im, LOGO, cx, cy, d, cylinder=cyl, ref=WHITE)

def save(im, path):
    path.parent.mkdir(parents=True, exist_ok=True)
    save_retry(im, path, "WEBP", quality=90, method=6)

def standard(src, size, items, out, wide=False):
    raw = recolor_guided(Image.open(R / src).convert("RGB"), anchors_from_items(items))[0]   # red packs -> green
    if wide:
        im = ImageOps.fit(raw, size, Image.LANCZOS); k = size[0] / raw.width; off = (raw.height * k - size[1]) / 2
    else:
        im = raw.resize(size, Image.LANCZOS); k = size[0] / raw.width; off = 0
    for cx, cy, d, cyl in items:
        im = put(im, cx * k, cy * k - off, d * k, cyl)
    save(im, out)

# 1 hero
k = 2000 / 1280
_h = [(459, 410, 232, 0), (978, 422, 170, 0), (1034, 660, 92, .55), (1182, 683, 100, .55), (138, 480, 116, .55)]
base = recolor_guided(Image.open(R / "1.png").convert("RGB"), anchors_from_items(_h), exclude=[(620, 0, 880, 200)])[0].resize((2000, 1600), Image.LANCZOS)
orig = base.copy()
S = lambda v: v * k
im = put(base, S(459), S(410), S(232))
im = put(im, S(978), S(422), S(170))   # nudged up so the jar in front does not cover the tagline
bx = (int(S(976)), int(S(490)), int(S(1100)), int(S(780)))   # turmeric jar sits in front of pouch 2
m = Image.new("L", (bx[2] - bx[0], bx[3] - bx[1]), 0)
ImageDraw.Draw(m).rounded_rectangle([0, 0, m.width - 1, m.height + 30], radius=14, fill=255)
im.paste(orig.crop(bx), bx[:2], m)
im = put(im, S(1034), S(660), S(92), 0.55)
im = put(im, S(1182), S(683), S(100), 0.55)
im = put(im, S(138), S(480), S(116), 0.55, disc=True)
save(im, C / "hero-image.webp")

standard("2.png", (2000, 1600), [(824, 452, 248, 0), (1108, 597, 168, .55)], C / "our-story.webp")
standard("3.png", (1200, 1200), [(738, 387, 342, 0)], C / "everyday-crunch.webp")
standard("4.png", (2400, 1000), [(1277, 295, 240, 0), (1596, 400, 138, .55)], C / "categories/dry-fruits.webp", True)
standard("5.png", (2400, 1000), [(1251, 310, 246, 0), (1533, 418, 142, .55)], C / "categories/spices.webp", True)
standard("6.png", (2400, 1000), [(1273, 325, 262, 0), (1588, 445, 152, .55)], C / "categories/seeds-superfoods.webp", True)
standard("7.png", (2400, 1000), [(1168, 348, 238, 0), (1453, 450, 132, .55)], C / "categories/grains-millets.webp", True)

standard("9.png", (2400, 1000), [(1347, 295, 216, 0), (1617, 436, 126, .55)], C / "categories/whole-spices.webp", True)

standard("10.png", (2400, 1000), [(1213, 328, 232, 0), (1527, 422, 142, .55)], C / "categories/ground-spices.webp", True)

standard("11.png", (2400, 1000), [(1311, 292, 222, 0), (1573, 435, 136, .55)], C / "categories/blended-masalas.webp", True)

standard("12.png", (1600, 1200), [(751,148,238,0),(487,398,92,0),(702,425,100,.5),(932,437,98,0),(420,585,100,0),(653,632,106,.5),(905,634,102,0)], C / "festive-box.webp")

standard("67.png", (1200, 1200), [(157,530,72,0),(250,543,78,0),(345,555,78,0),(442,570,82,0),(543,584,84,0),(651,600,86,0),(763,615,86,0),(881,632,90,0)], C / "products/festive-discovery-box.webp")
standard("72.png", (1080, 1350), [(567,540,215,0)], C / "social-festive-gifting.webp")
for _n, _f in [("69","social-chai-dry-fruits"),("70","social-kitchen-spices"),("71","social-breakfast-seeds"),("73","instagram-pantry-flatlay"),("74","instagram-macro-spice")]:
    _im = Image.open(R / f"{_n}.png").convert("RGB").resize((1080, 1350), Image.LANCZOS)
    save(_im, C / f"{_f}.webp")

# 8 bulk: the chilli sack overlaps sack 2, so restore it after printing
raw = recolor_guided(Image.open(R / "8.png").convert("RGB"), anchors_from_items([(1031, 458, 224, 0), (1396, 440, 170, 0)]), exclude=[(1440, 250, 1792, 768)])[0]
size = (2400, 1000)
base8 = ImageOps.fit(raw, size, Image.LANCZOS); k8 = size[0] / raw.width; off = (raw.height * k8 - size[1]) / 2
im = put(base8, 1031 * k8, 458 * k8 - off, 224 * k8)
im = put(im, 1396 * k8, 440 * k8 - off, 170 * k8)   # kept left of the chilli sack that overlaps this sack
bx = (int(1466 * k8), int(340 * k8 - off), size[0], size[1])
im.paste(base8.crop(bx), bx[:2])
save(im, C / "categories/bulk-wholesale.webp")
print("done")
