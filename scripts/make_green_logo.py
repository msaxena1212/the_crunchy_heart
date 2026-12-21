"""Derive a red-free logo from the master: red/maroon lettering and the red heart become the logo's own green.
The original master is left untouched.  Output: assets/logo/the-crunchy-heart-logo-green.png"""
import numpy as np
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
src = Image.open(ROOT / "assets/logo/the-crunchy-heart-logo.png").convert("RGBA")
rgb = src.convert("RGB")
hsv = np.asarray(rgb.convert("HSV")).astype(np.float32)
h, s, v = hsv[..., 0] * 360 / 255, hsv[..., 1] / 255, hsv[..., 2] / 255
alpha = np.asarray(src)[..., 3]
green = (h > 110) & (h < 175) & (s > 0.45) & (v < 0.55) & (alpha > 200)
gh = float(np.median(hsv[..., 0][green])); gs = float(np.median(hsv[..., 1][green])); gv = float(np.median(hsv[..., 2][green]))
red = ((h < 22) | (h > 335)) & (s > 0.35) & (alpha > 0)
out = hsv.copy()
w = red.astype(np.float32)
out[..., 0] = np.where(red, gh, hsv[..., 0])
out[..., 1] = np.where(red, np.minimum(255, hsv[..., 1] * 0.95), hsv[..., 1])
# match the existing green lettering's depth, keep the anti-aliasing (edge) variation
ratio = gv / max(1.0, float(np.median(hsv[..., 2][red & (v < 0.62)])))
out[..., 2] = np.where(red, np.clip(hsv[..., 2] * ratio, 0, 255), hsv[..., 2])
rgb2 = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "HSV").convert("RGB")
res = rgb2.convert("RGBA"); res.putalpha(Image.fromarray(alpha))
res.save(ROOT / "assets/logo/the-crunchy-heart-logo-green.png", optimize=True)
print("red pixels recoloured:", int(red.sum()), "green hsv", gh, gs, gv)
