"""Print the approved logo onto a blank pack label so it reads as ink on the pack,
not a sticker pasted over the photo.

The logo artwork is never redrawn. It is only: resized, multiplied with the local
colour/lighting of the pack surface (so cream becomes the pack's own cream and
shadows carry through), given fine paper grain, and, for jars, bent around the
cylinder.

Usage (library):
    from print_logo_on_pack import print_logo
    print_logo(base_rgb_image, logo_rgba, cx, cy, diameter, cylinder=0.0)
"""
import numpy as np
from PIL import Image, ImageFilter

LOGO_CREAM = np.array([248.0, 243.0, 225.0])  # paper colour inside the logo artwork


def _cylinder_warp(logo: Image.Image, strength: float) -> Image.Image:
    """Compress the logo toward its left/right edges as if wrapped on a jar."""
    if strength <= 0:
        return logo
    a = np.asarray(logo).astype(np.float32)
    h, w = a.shape[:2]
    xs = (np.arange(w) + 0.5) / w * 2 - 1  # -1..1 across the output
    k = min(strength, 0.95)
    src = np.arcsin(xs * k) / np.arcsin(k)  # -1..1 source coordinate
    sx = (src + 1) / 2 * w - 0.5
    x0 = np.clip(np.floor(sx).astype(int), 0, w - 1)
    x1 = np.clip(x0 + 1, 0, w - 1)
    f = (sx - x0)[None, :, None]
    out = a[:, x0] * (1 - f) + a[:, x1] * f
    return Image.fromarray(out.astype(np.uint8), "RGBA")


def print_logo(base: Image.Image, logo: Image.Image, cx, cy, diameter, cylinder=0.0,
               ink=0.96, grain=0.035, seed=7, paper=None, ref=None):
    base = base.convert("RGB")
    d = int(diameter)
    w = int(d * (1 - 0.12 * cylinder)) if cylinder else d
    lg = logo.convert("RGBA").resize((w, d), Image.LANCZOS)
    lg = _cylinder_warp(lg, cylinder)
    x0, y0 = int(cx - w / 2), int(cy - d / 2)

    # lighting of the pack surface under the logo
    pad = 6
    box = (x0 - pad, y0 - pad, x0 + w + pad, y0 + d + pad)
    patch = base.crop(box)
    surface = np.asarray(patch.filter(ImageFilter.GaussianBlur(max(6, d // 10)))).astype(np.float32)
    surface = surface[pad:pad + d, pad:pad + w]

    if paper is not None:
        # clear jar/glass: print on a cream paper label that carries the jar's lighting
        lum = surface.mean(axis=2, keepdims=True)
        shade = np.clip((lum / lum.mean()) ** 0.35, 0.85, 1.12)
        xs = np.linspace(1.04, 0.90, w, dtype=np.float32)[None, :, None]  # light from the left
        surface = np.array(paper, dtype=np.float32) * shade * xs

    arr = np.asarray(lg).astype(np.float32)
    rgb, alpha = arr[..., :3], arr[..., 3:4] / 255.0

    # printed look: logo paper -> pack surface colour, inks stay inks, slightly matte
    norm = np.clip(rgb / (LOGO_CREAM if ref is None else np.array(ref, dtype=np.float32)), 0, 1.08)
    printed = surface * norm
    gray = printed.mean(axis=2, keepdims=True)
    printed = gray + (printed - gray) * 0.93  # tame the glossy over-saturation

    # fine grain so it shares the pack's texture
    rng = np.random.default_rng(seed)
    n = rng.normal(0, grain, (d, w, 1)).astype(np.float32)
    printed = printed * (1 + n)

    # soften the cut edge a touch
    a_img = Image.fromarray((alpha[..., 0] * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))
    alpha = np.asarray(a_img).astype(np.float32)[..., None] / 255.0 * ink

    region = np.asarray(base.crop((x0, y0, x0 + w, y0 + d))).astype(np.float32)
    out = region * (1 - alpha) + np.clip(printed, 0, 255) * alpha
    res = base.copy()
    res.paste(Image.fromarray(out.astype(np.uint8)), (x0, y0))
    return res


def square_canvas(logo: Image.Image, fill=0.80, size=1024) -> Image.Image:
    """Trim a transparent wordmark and centre it in a square canvas (fill = width fraction)."""
    logo = logo.convert("RGBA")
    logo = logo.crop(logo.getbbox())
    w = int(size * fill)
    h = int(w * logo.height / logo.width)
    if h > size * fill:
        h = int(size * fill); w = int(h * logo.width / logo.height)
    c = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    c.alpha_composite(logo.resize((w, h), Image.LANCZOS), ((size - w) // 2, (size - h) // 2))
    return c


def paper_disc(base: Image.Image, cx, cy, diameter, color=(246, 238, 220), cylinder=0.0):
    """Paint a cream paper label (lit like the surface under it) for clear glass jars."""
    from PIL import ImageDraw
    d = int(diameter); w = int(d * (1 - 0.12 * cylinder)) if cylinder else d
    x0, y0 = int(cx - w / 2), int(cy - d / 2)
    m = Image.new("L", (w * 4, d * 4), 0)
    ImageDraw.Draw(m).ellipse([0, 0, w * 4 - 1, d * 4 - 1], fill=255)
    m = m.resize((w, d), Image.LANCZOS)
    xs = np.linspace(1.04, 0.90, w, dtype=np.float32)[None, :, None]
    disc = np.broadcast_to(np.array(color, dtype=np.float32), (d, w, 3)) * xs
    out = base.copy()
    out.paste(Image.fromarray(np.clip(disc, 0, 255).astype(np.uint8)), (x0, y0), m)
    return out
