"""Renders the background art: first light on a dark curve of water. horizon.py OUT_DIR"""
import sys
import numpy as np
from PIL import Image

SCENES = {  # colors of the light, from left to right, and where it is brightest
    'dawn': (((0.10, 0.62, 1.0), (1, 0.97, 0.93), (1.0, 0.22, 0.04)), 0.62),
    'ice': (((0.16, 0.45, 1.0), (0.93, 0.99, 1), (0.35, 0.95, 0.88)), 0.40),
    'ember': (((1.0, 0.62, 0.22), (1, 0.97, 0.9), (0.95, 0.16, 0.12)), 0.55),
}

def render(colors, peak, w=1920, h=1200):
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    x = x / w; y = y / w
    top, r = 0.415, 1.35
    d = r - np.hypot(x - 0.5, y - (top + r))            # above the water is negative
    a, m, b = (np.array(c, np.float32) for c in colors)
    t = np.clip((x - peak) / 0.42, -1, 1)[..., None]
    side = np.where(t < 0, a, b)
    k = 1 - np.exp(-(np.abs(t) / 0.33) ** 1.6)
    hue = m * (1 - k) + side * k
    along = np.exp(-((x - peak) / 0.25) ** 2) + 0.22 * np.exp(-((x - peak) / 0.55) ** 2)
    sky = np.where(d < 0, -d, 0); sea = np.where(d > 0, d, 0)
    line = np.exp(-sky / 0.0011) * (d < 0) + np.exp(-sea / 0.0007) * (d >= 0)
    glow = (0.62 * np.exp(-sky / 0.007) + 0.17 * np.exp(-sky / 0.032) + 0.018 * np.exp(-sky / 0.13)) * (d < 0)
    # The water catches the light in thin broken strokes that spread toward the viewer.
    rng = np.random.default_rng(7)
    wave = np.zeros_like(d)
    for f, s in ((420, 17), (760, 38), (1300, 71)):
        p = rng.uniform(0, 6.28, 4)
        wave += np.sin(sea ** 0.6 * f + np.sin(x * s + p[0]) * 1.7 + np.sin(x * s * 2.7 + p[1]) * 0.8)
    wave = np.clip(wave / 3 - 0.2, 0, 1) ** 1.6
    spread = np.exp(-((x - peak) / (0.05 + sea * 0.75)) ** 2)
    water = (0.30 * wave * spread * np.exp(-sea / 0.07) + 0.10 * np.exp(-sea / 0.014) * along) * (d >= 0)
    img = np.array([0.0004, 0.0005, 0.0010], np.float32) + hue * ((line * 1.5 + glow) * along + water)[..., None]
    white = np.ones(3, np.float32)
    img += white * (line * along ** 2 * 0.9)[..., None]
    img = 1 - np.exp(-img * 1.35)
    img = np.clip(img, 0, 1) ** (1 / 1.9)
    img += rng.uniform(-0.5, 0.5, (h, w, 1)) / 255      # a hair of noise, so the dark never shows bands
    return Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8))

for name, (colors, peak) in SCENES.items():
    render(colors, peak).save(f'{sys.argv[1]}/{name}.webp', lossless=True, quality=100, method=6)  # lossy near-black shows white specks on some software renderers
