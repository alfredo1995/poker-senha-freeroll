"""Recolor black icon silhouettes to the site accent green (#42d36f).

Replaces the RGB of dark opaque pixels while preserving the alpha channel,
so anti-aliased edges stay clean. Overwrites files in place.
"""
import base64
import io
import re
from PIL import Image

GREEN = (66, 211, 111)  # #42d36f
DARK = 80  # channels below this count as silhouette

def recolor(im: Image.Image) -> Image.Image:
    im = im.convert("RGBA")
    px = im.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a > 0 and r < DARK and g < DARK and b < DARK:
                px[x, y] = (GREEN[0], GREEN[1], GREEN[2], a)
    return im

pngs = [
    "web/public/icons/icon-192.png",
    "web/public/icons/icon-512.png",
    "web/public/icons/icon-maskable-512.png",
    "web/public/icon-192x192.png",
    "web/public/icon-512x512.png",
    "web/public/icon-maskable-512x512.png",
    "web/public/splash-icon.png",
]

for path in pngs:
    im = recolor(Image.open(path))
    im.save(path)
    print("recolor ok:", path)

# favicon.ico: recolor from the 256px layer
ico_in = Image.open("web/public/favicon.ico")
big = ico_in.resize((256, 256), Image.LANCZOS)
big = recolor(big)
big.save("web/public/favicon.ico", format="ICO",
         sizes=[(256, 256), (48, 48), (32, 32), (16, 16)])
print("recolor ok: web/public/favicon.ico")

# favicon.svg: it embeds the master 512 PNG as base64; re-embed recolored one
master = recolor(Image.open("web/public/icons/icon-512.png"))
buf = io.BytesIO()
master.save(buf, format="PNG")
b64 = base64.b64encode(buf.getvalue()).decode()
svg = open("web/public/favicon.svg", encoding="utf-8").read()
svg, n = re.subn(r'data:image/png;base64,[A-Za-z0-9+/=]+', "data:image/png;base64," + b64, svg, count=1)
assert n == 1, "base64 payload not found in favicon.svg"
open("web/public/favicon.svg", "w", encoding="utf-8").write(svg)
print("recolor ok: web/public/favicon.svg")
