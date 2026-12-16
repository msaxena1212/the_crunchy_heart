"""Original background music for reels, composed in code (no samples, no licensing).

  python music.py OUT.wav --seconds 10 [--style upbeat|festive|chill] [--seed 7]

An Indian-flavoured groove: synthesised tabla-like bols (dha, na, tin, ge), a shaker, a drone,
and Karplus-Strong "sitar/santoor" plucks improvising on a raag-based scale. Every seed gives a
different melody, so reels don't all sound the same. Output: 44.1 kHz stereo WAV, ends with a
short fade so it can sit under a voiceover.
"""
import argparse
import wave

import numpy as np

SR = 44100

STYLES = {
    # bpm, scale (semitones from Sa), root Hz, swing, pluck brightness
    "upbeat": dict(bpm=104, scale=[0, 2, 4, 5, 7, 9, 10, 12], root=196.0, swing=0.12, bright=0.996),   # Khamaj-ish
    "festive": dict(bpm=118, scale=[0, 2, 4, 7, 9, 12, 14, 16], root=220.0, swing=0.08, bright=0.997),  # Bhupali (pentatonic)
    "chill": dict(bpm=84, scale=[0, 1, 4, 5, 7, 8, 11, 12], root=174.6, swing=0.16, bright=0.994),     # Bhairav colour
}


def env(n, attack, decay):
    t = np.arange(n) / SR
    e = np.minimum(1.0, t / max(attack, 1e-4)) * np.exp(-t / decay)
    return e


def tabla(kind, rng):
    """Synthesised bols. dha = bass + ring, na/tin = bright ring, ge = bass with pitch bend."""
    n = int(SR * 0.6)
    t = np.arange(n) / SR
    out = np.zeros(n)
    if kind in ("dha", "ge"):
        f = 95 * (1 + 0.6 * np.exp(-t / 0.05))  # bayan bend
        out += np.sin(2 * np.pi * np.cumsum(f) / SR) * env(n, 0.002, 0.28) * 0.9
    if kind in ("dha", "na", "tin"):
        base = 520 if kind != "tin" else 610
        for k, a in [(1, 1), (2.01, .5), (2.98, .3), (4.1, .15)]:
            out += np.sin(2 * np.pi * base * k * t + rng.uniform(0, 6)) * a * env(n, 0.001, 0.09 if kind == "tin" else 0.16)
        out += rng.normal(0, 1, n) * env(n, 0.0005, 0.008) * 0.25  # finger slap
    return out * 0.5


def shaker(rng):
    n = int(SR * 0.08)
    noise = rng.normal(0, 1, n)
    noise = np.diff(np.concatenate([[0], noise]))  # crude high-pass
    return noise * env(n, 0.004, 0.025) * 0.08


def pluck(freq, seconds, bright, rng):
    """Karplus-Strong string with a small 'jawari' buzz for a sitar-like tone."""
    n = int(SR * seconds)
    period = max(2, int(SR / freq))
    buf = rng.uniform(-1, 1, period)
    out = np.empty(n)
    for i in range(n):
        out[i] = buf[i % period]
        buf[i % period] = bright * 0.5 * (buf[i % period] + buf[(i + 1) % period])
    out = np.tanh(out * 1.8) * 0.6 + out * 0.4  # buzz
    return out * env(n, 0.002, seconds * 0.45) * 0.32


def drone(root, n):
    t = np.arange(n) / SR
    d = sum(np.sin(2 * np.pi * root / 2 * k * t) * a for k, a in [(1, .5), (1.5, .3), (2, .25), (3, .1)])
    d *= 0.9 + 0.1 * np.sin(2 * np.pi * 0.25 * t)
    return d * 0.05


def place(track, clip, at):
    s = int(at * SR)
    if s >= len(track):
        return
    e = min(len(track), s + len(clip))
    track[s:e] += clip[: e - s]


def compose(seconds, style="upbeat", seed=7):
    cfg = STYLES[style]
    rng = np.random.default_rng(seed)
    n = int(seconds * SR)
    left, right = np.zeros(n), np.zeros(n)
    beat = 60 / cfg["bpm"]
    eighth = beat / 2
    # Keherwa-style 8-beat theka: dha ge na tin | na ka dhi na
    theka = ["dha", "ge", "na", "tin", "na", "ge", "dha", "na"]
    step = 0
    t = 0.0
    while t < seconds:
        swing = cfg["swing"] * eighth if step % 2 else 0
        bol = theka[step % 8]
        if not (step % 16 == 15 and rng.random() < .5):  # small fills / gaps
            hit = tabla(bol, rng) * rng.uniform(.8, 1.0)
            place(left, hit * .9, t + swing)
            place(right, hit, t + swing)
        sh = shaker(rng)
        place(left, sh, t + swing + eighth / 2)
        place(right, sh * .7, t + swing)
        t += eighth
        step += 1
    # Melody: short phrases that walk the scale, resolving to Sa.
    scale = cfg["scale"]
    t = beat * 2
    idx = 0
    while t < seconds - beat:
        phrase = rng.integers(3, 7)
        for _ in range(phrase):
            idx = int(np.clip(idx + rng.choice([-2, -1, 1, 1, 2]), 0, len(scale) - 1))
            f = cfg["root"] * 2 ** (scale[idx] / 12)
            dur = rng.choice([eighth, eighth, beat])
            p = pluck(f, min(1.2, dur * 3), cfg["bright"], rng)
            pan = rng.uniform(.3, .7)
            place(left, p * (1 - pan) * 2, t)
            place(right, p * pan * 2, t)
            t += dur
        place(left, pluck(cfg["root"], 1.0, cfg["bright"], rng), t)  # resolve to Sa
        place(right, pluck(cfg["root"], 1.0, cfg["bright"], rng), t)
        idx = 0
        t += beat * rng.choice([1, 2])
    d = drone(cfg["root"], n)
    left += d
    right += d
    mix = np.stack([left, right], axis=1)
    fade = int(0.8 * SR)
    mix[-fade:] *= np.linspace(1, 0, fade)[:, None]
    mix[: int(.05 * SR)] *= np.linspace(0, 1, int(.05 * SR))[:, None]
    peak = np.abs(mix).max() or 1
    return mix / peak * 0.8


def write_wav(path, stereo):
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(2); wf.setsampwidth(2); wf.setframerate(SR)
        wf.writeframes((np.clip(stereo, -1, 1) * 32767).astype(np.int16).tobytes())


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("out"); p.add_argument("--seconds", type=float, default=10)
    p.add_argument("--style", choices=list(STYLES), default="upbeat"); p.add_argument("--seed", type=int, default=7)
    a = p.parse_args()
    write_wav(a.out, compose(a.seconds, a.style, a.seed))
    print(a.out)


if __name__ == "__main__":
    main()
