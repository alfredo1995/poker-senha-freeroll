import os
import re
from curl_cffi import requests

BANNERS = os.path.join(os.path.dirname(__file__), "..", "public", "rooms", "banners")

SITES = {
    "coinpoker": "https://coinpoker.com",
    "redstar": "https://redstarpoker.com",
    "suprema": "https://suprema.com",
    "7kpoker": "https://7kpoker.com",
    "championpoker": "https://championpoker.com",
    "kkpoker": "https://kkpoker.com",
    "pokerking": "https://pokerking.com",
    "ignition": "https://www.ignitioncasino.eu",
    "yapoker": "https://yapoker.com",
    "betonline": "https://www.betonline.ag",
    "tigergaming": "https://www.tigergaming.com",
}

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"


def find_image(html, base):
    # og:image
    m = re.search(r'property=["\']og:image["\'][^>]*content=["\']([^"\']+)', html)
    if not m:
        m = re.search(r'content=["\']([^"\']+)["\'][^>]*property=["\']og:image["\']', html)
    if m:
        return m.group(1)
    # twitter:image
    m = re.search(r'property=["\']twitter:image["\'][^>]*content=["\']([^"\']+)', html)
    if m:
        return m.group(1)
    # first logo-ish image
    m = re.search(r'<img[^>]+src=["\']([^"\']+)["\']', html)
    if m:
        return m.group(1)
    return None


def download(url, dest_base):
    try:
        r = requests.get(url, impersonate="chrome", timeout=25, headers={"User-Agent": UA})
        ct = r.headers.get("content-type", "")
        if "image" not in ct and not re.search(r"\.(png|jpe?g|webp)$", url, re.I):
            return None, f"not image ({ct})"
        ext = "png" if "png" in ct else "webp" if "webp" in ct else "jpg"
        path = os.path.join(dest_base, f"{dest_base and ''}")
        return r.content, ext
    except Exception as e:
        return None, f"{type(e).__name__}: {e}"


for slug, site in SITES.items():
    try:
        r = requests.get(site, impersonate="chrome", timeout=25, headers={"User-Agent": UA})
        if r.status_code != 200:
            print(f"{slug}: HTTP {r.status_code}")
            continue
        img = find_image(r.text, site)
        if not img:
            print(f"{slug}: no image found")
            continue
        if img.startswith("//"):
            img = "https:" + img
        elif img.startswith("/"):
            img = site.rstrip("/") + img
        data, ext = download(img, BANNERS)
        if data is None:
            print(f"{slug}: download failed ({ext})")
            continue
        path = os.path.join(BANNERS, f"{slug}.{ext}")
        with open(path, "wb") as f:
            f.write(data)
        print(f"{slug}: saved {slug}.{ext} ({len(data)} bytes) from {img}")
    except Exception as e:
        print(f"{slug}: {type(e).__name__}: {e}")