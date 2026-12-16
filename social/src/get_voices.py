"""Download the offline Hindi voices (Piper, MIT licensed, from rhasspy/piper-voices on Hugging Face)
into social/voices/. About 190 MB. Run once per PC:  python social/src/get_voices.py"""
import urllib.request
from pathlib import Path

DEST = Path(__file__).resolve().parents[1] / "voices"
BASE = "https://huggingface.co/rhasspy/piper-voices/resolve/main/hi/hi_IN"
DEST.mkdir(exist_ok=True)
for name in ["priyamvada", "rohan", "pratham"]:
    for ext in ["onnx", "onnx.json"]:
        f = DEST / f"hi_IN-{name}-medium.{ext}"
        if not f.exists():
            print("downloading", f.name)
            urllib.request.urlretrieve(f"{BASE}/{name}/medium/{f.name}", f)
print("voices ready in", DEST)
