import re
from curl_cffi import requests

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36"
r = requests.get("https://www.beatdagame.com/deals/yapoker/", impersonate="chrome", timeout=25, headers={"User-Agent": UA})
imgs = re.findall(r'<img[^>]+src=["\']([^"\']+)["\']', r.text)
cand = [u for u in imgs if any(k in u.lower() for k in ["yapoker", "logo", "brand"])]
print("CAND:", cand[:8] if cand else imgs[:8])