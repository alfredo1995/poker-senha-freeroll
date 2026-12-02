import os
import re
from curl_cffi import requests

BANNERS = os.path.join(os.path.dirname(__file__), "..", "public", "rooms", "banners")
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36"

PAGES = {
    "redstar": "https://br.pokernews.com/redstar-poker/",
    "suprema": "https://brasilpoker.com.br/oonudah-e-o-grande-campeao-do-main-event-da-suprema-poker-series-e-leva-mais-de-r-500-mil/",
    "yapoker": "https://www.beatdagame.com/deals/yapoker/",
}


def find_image(html):
    for pat in [
        r'property=["\']og:image["\'][^>]*content=["\']([^"\']+)',
        r'content=["\']([^"\']+)["\'][^>]*property=["\']og:image["\']',
        r'property=["\']twitter:image["\'][^>]*content=["\']([^"\']+)',
    ]:
        m = re.search(pat, html)
        if m:
            return m.group(1)
    return None


for slug, page in PAGES.items():
    try:
        r = requests.get(page, impersonate="chrome", timeout=25, headers={"User-Agent": UA})
        print(f"{slug}: HTTP {r.status_code}")
        img = find_image(r.text)
        if not img:
            print(f"{slug}: no og:image")
            continue
        if img.startswith("//"):
            img = "https:" + img
        elif img.startswith("/"):
            img = page.rstrip("/") + img
        ir = requests.get(img, impersonate="chrome", timeout=25, headers={"User-Agent": UA})
        ct = ir.headers.get("content-type", "")
        if "image" not in ct:
            print(f"{slug}: not image ({ct})")
            continue
        ext = "png" if "png" in ct else "webp" if "webp" in ct else "jpg"
        path = os.path.join(BANNERS, f"{slug}.{ext}")
        with open(path, "wb") as f:
            f.write(ir.content)
        print(f"{slug}: saved {slug}.{ext} ({len(ir.content)} bytes) from {img}")
    except Exception as e:
        print(f"{slug}: {type(e).__name__}: {e}")