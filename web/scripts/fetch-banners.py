import os
import re
from curl_cffi import requests

BANNERS = os.path.join(os.path.dirname(__file__), "..", "public", "rooms", "banners")
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

# slug -> list of candidate site URLs to try
SITES = {
    "redstar": ["https://redstarpoker.com/en", "https://redstarpoker.com", "https://www.redstarpoker.com"],
    "suprema": ["https://supremapoker.com", "https://www.supremapoker.com", "https://suprema.com"],
    "7kpoker": ["https://7kpoker.com", "https://www.7kpoker.com"],
    "ignition": ["https://www.ignitioncasino.eu", "https://ignitioncasino.eu"],
    "yapoker": ["https://yapoker.com", "https://www.yapoker.com"],
    "tigergaming": ["https://www.tigergaming.com", "https://tigergaming.com"],
}


def get(url, verify=True):
    return requests.get(url, impersonate="chrome", timeout=25, verify=verify, headers={"User-Agent": UA})


def find_image(html):
    for pat in [
        r'property=["\']og:image["\'][^>]*content=["\']([^"\']+)',
        r'content=["\']([^"\']+)["\'][^>]*property=["\']og:image["\']',
        r'property=["\']twitter:image["\'][^>]*content=["\']([^"\']+)',
        r'name=["\']twitter:image["\'][^>]*content=["\']([^"\']+)',
    ]:
        m = re.search(pat, html)
        if m:
            return m.group(1)
    return None


def save(slug, url, verify=True):
    if url.startswith("//"):
        url = "https:" + url
    r = get(url, verify=verify)
    ct = r.headers.get("content-type", "")
    if "image" not in ct:
        return False, f"not image ({ct})"
    ext = "png" if "png" in ct else "webp" if "webp" in ct else "jpg"
    path = os.path.join(BANNERS, f"{slug}.{ext}")
    with open(path, "wb") as f:
        f.write(r.content)
    return True, f"{slug}.{ext} ({len(r.content)} bytes)"


for slug, urls in SITES.items():
    done = False
    for site in urls:
        try:
            r = get(site, verify=False)
            if r.status_code != 200:
                print(f"{slug}: {site} -> HTTP {r.status_code}")
                continue
            img = find_image(r.text)
            if not img:
                print(f"{slug}: {site} -> no og:image")
                continue
            if img.startswith("/"):
                img = site.rstrip("/") + img
            ok, msg = save(slug, img, verify=False)
            print(f"{slug}: {msg} (from {img})")
            if ok:
                done = True
                break
        except Exception as e:
            print(f"{slug}: {site} -> {type(e).__name__}: {e}")
    if not done:
        # Clearbit fallback (real logo)
        try:
            ok, msg = save(slug, f"https://logo.clearbit.com/{urls[0].split('//')[1].split('/')[0]}")
            print(f"{slug}: clearbit -> {msg}")
        except Exception as e:
            print(f"{slug}: clearbit -> {type(e).__name__}: {e}")