"""Recolour the maroon packaging in an image to the brand forest green, leaving food untouched.

Maroon pack panels are large, smooth and flat, whereas red food (chillies, cranberries, dates) is
textured or small. So we find maroon pixels, keep only big smooth components, grow them a little to
catch highlights/edges, and shift hue inside that region.

Usage:  python scripts/recolor_maroon.py <in> <out>         (single image, for testing)
"""
import sys
import numpy as np
from PIL import Image, ImageFilter

try:
    from scipy import ndimage as ndi
except ImportError:  # pragma: no cover
    ndi = None

GREEN_HUE = 150 / 360 * 255   # forest green
V_SCALE = 0.80                # maroon is lighter than the brand's forest green


def save_retry(im, path, *a, **kw):
    """Windows occasionally refuses a write ([Errno 22]) while something else holds the file: retry."""
    import time
    for i in range(6):
        try:
            return im.save(path, *a, **kw)
        except OSError:
            if i == 5:
                raise
            time.sleep(1.5)


def _hsv(im):
    a = np.asarray(im.convert("RGB").convert("HSV")).astype(np.float32)
    return a[..., 0] * 360 / 255, a[..., 1] / 255, a[..., 2] / 255


def maroon_mask(im, min_area=0.0012, smooth_std=0.045, grow=7):
    h, s, v = _hsv(im)
    core = ((h < 18) | (h > 340)) & (s > 0.50) & (v > 0.18) & (v < 0.62)
    small = im.convert("L").resize((im.width // 2, im.height // 2))
    lum = np.asarray(im.convert("L")).astype(np.float32) / 255
    mean = ndi.uniform_filter(lum, 7); sq = ndi.uniform_filter(lum * lum, 7)
    std = np.sqrt(np.maximum(sq - mean * mean, 0))
    flat = std < smooth_std
    cand = core & flat
    cand = ndi.binary_opening(cand, iterations=2)
    lab, n = ndi.label(cand)
    if n == 0:
        return np.zeros(core.shape, bool)
    sizes = ndi.sum(cand, lab, range(1, n + 1))
    keep = np.zeros(n + 1, bool)
    keep[1:] = sizes >= min_area * core.size
    region = keep[lab]
    region = ndi.binary_dilation(region, iterations=grow)
    return region


def recolor(im, **kw):
    im = im.convert("RGB")
    region = maroon_mask(im, **kw)
    h, s, v = _hsv(im)
    reddish = ((h < 32) | (h > 335)) & (s > 0.22)
    sel = region & reddish
    # soft edge so there is no hard halo
    w = ndi.gaussian_filter(sel.astype(np.float32), 1.2)
    hsv = np.asarray(im.convert("HSV")).astype(np.float32)
    new = hsv.copy()
    new[..., 0] = hsv[..., 0] * (1 - w) + GREEN_HUE * w
    new[..., 2] = hsv[..., 2] * (1 - w * (1 - V_SCALE))
    out = Image.fromarray(np.clip(new, 0, 255).astype(np.uint8), "HSV").convert("RGB")
    return out, float(sel.mean())


def windows_mask(shape, anchors):
    """anchors: (cx, cy, d, kind) in this image's pixel coords; kind 'pouch' or 'jar'.
    d is the logo circle diameter. Returns a per-pixel hue limit (0 = not a window) and the thin-ring mask.
    Jars get separate small windows (cap, two label bands) so red-seasoned contents are never touched.
    Pouches get a generous window above the circle (lit fabric reads orange-brown, so a wider hue limit)
    plus a strict-hue strip below its centre for big pouches whose maroon runs down beside the logo."""
    H, W = shape
    lim = np.zeros((H, W), np.float32)
    ring = np.zeros((H, W), bool)
    yy, xx = np.mgrid[0:H, 0:W]

    def box(x0, x1, y0, y1, hue):
        sl = (slice(max(0, int(y0)), max(0, int(y1))), slice(max(0, int(x0)), max(0, int(x1))))
        lim[sl] = np.maximum(lim[sl], hue)

    for cx, cy, d, kind in anchors:
        if kind == "jar":
            box(cx - 0.80 * d, cx + 0.80 * d, cy - 1.66 * d, cy - 1.14 * d, 17)   # cap
            box(cx - 0.84 * d, cx + 0.84 * d, cy - 0.76 * d, cy - 0.56 * d, 17)   # upper band
            box(cx - 0.84 * d, cx + 0.84 * d, cy + 0.43 * d, cy + 0.70 * d, 17)   # lower band
            r = np.hypot(xx - cx, yy - cy)
            ring |= np.abs(r - 0.5 * d) < 0.07 * d
        else:
            box(cx - 1.30 * d, cx + 1.30 * d, cy - 1.50 * d, cy - 0.22 * d, 19)   # maroon top
            box(cx - 1.30 * d, cx + 1.30 * d, cy - 0.22 * d, cy + 0.48 * d, 18)   # strict strip beside the logo
    return lim, ring


def bottom_strip_mask(shape, anchors):
    """Pouch only: the thin edge between the cream panel and the green base sometimes reads brown-red."""
    H, W = shape
    m = np.zeros((H, W), bool)
    for cx, cy, d, kind in anchors:
        if kind != "jar":
            m[max(0, int(cy + 0.25 * d)):max(0, int(cy + 0.95 * d)), max(0, int(cx - 1.3 * d)):max(0, int(cx + 1.3 * d))] = True
    return m


def anchors_from_items(items):
    """Items are (cx, cy, d, cylinder[, ...]); curved (cylinder > 0.2) means a jar."""
    return [(it[0], it[1], it[2], "jar" if it[3] > 0.2 else "pouch") for it in items]


def recolor_guided(im, anchors, exclude=()):
    """Recolour red/maroon packaging to green, only inside windows derived from the logo anchors.
    exclude: boxes (x0, y0, x1, y1) never touched (e.g. a hand that overlaps a window)."""
    im = im.convert("RGB")
    h, s, v = _hsv(im)
    lim, ring = windows_mask(h.shape, anchors)
    for x0, y0, x1, y1 in exclude:
        lim[int(y0):int(y1), int(x0):int(x1)] = 0
        ring[int(y0):int(y1), int(x0):int(x1)] = False
    win = lim > 0
    sel = win & ((h < lim) | (h > 336)) & (s > 0.26) & (v > 0.08)
    sel = ndi.binary_opening(sel, iterations=1)
    lab, n = ndi.label(sel)
    if n:
        sizes = ndi.sum(sel, lab, range(1, n + 1))
        keep = np.zeros(n + 1, bool); keep[1:] = sizes >= 0.00025 * sel.size
        sel = keep[lab]
    slack = np.where(lim <= 17, 1.0, 3.0)   # jars sit against orange makhana: no hue slack
    sel = ndi.binary_dilation(sel, iterations=1) & win & ((h < lim + slack) | (h > 333)) & (s > 0.2)
    low = bottom_strip_mask(h.shape, anchors)
    base = low & (h > 110) & (h < 180) & (s > 0.4) & (v < 0.55)            # the pouch's forest-green base
    if base.any():
        near = ndi.binary_dilation(base, iterations=14)
        sel |= near & low & ((h < 20) | (h > 336)) & (s > 0.3) & (v > 0.08)
    sel |= ring & ((h < 22) | (h > 336)) & (s > 0.26) & (v > 0.08)
    w = ndi.gaussian_filter(sel.astype(np.float32), 0.8)
    hsv = np.asarray(im.convert("HSV")).astype(np.float32)
    new = hsv.copy()
    new[..., 0] = hsv[..., 0] * (1 - w) + GREEN_HUE * w
    new[..., 2] = hsv[..., 2] * (1 - w * (1 - V_SCALE))
    return Image.fromarray(np.clip(new, 0, 255).astype(np.uint8), "HSV").convert("RGB"), float(sel.mean())


if __name__ == "__main__":
    src, dst = sys.argv[1], sys.argv[2]
    out, frac = recolor(Image.open(src))
    out.save(dst)
    print(f"recoloured {frac*100:.2f}% of pixels")
