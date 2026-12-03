import concurrent.futures
import json
import os
import subprocess
import sys
import urllib.error
import urllib.request


try:
    # curl_cffi impersonates a real Chrome TLS fingerprint, which bypasses
    # Cloudflare bot detection that plain curl/urllib cannot (HTTP 403).
    from curl_cffi import requests as cffi_requests
    print("curl_cffi loaded (Chrome impersonation enabled)", file=sys.stderr)
except ImportError:
    cffi_requests = None
    print("curl_cffi not available; falling back to curl", file=sys.stderr)

# Optional zero-cost proxy fallback (direct first, free proxies only on 403/429).
sys.path.insert(0, os.path.dirname(__file__))
try:
    from proxy_pool import fetch as proxy_fetch
except Exception:  # noqa: BLE001 - proxy_pool is optional
    proxy_fetch = None


PAGES = [
    "https://freerollpass.com/pt",
    "https://freerollpass.com/pt/coinpoker",
    "https://freerollpass.com/pt/redstarpoker",
    "https://freerollpass.com/pt/ggpoker",
    "https://freerollpass.com/pt/acrpoker",
    "https://freerollpass.com/pt/wptglobal",
    "https://freerollpass.com/pt/pokerstars",
    "https://freerollpass.com/pt/888poker",
    "https://freerollpass.com/pt/partypoker",
    "https://freerollpass.com/pt/pokerking",
    "https://freerollpass.com/yapoker",
    "https://freerollpass.com/betonlinepoker",
    "https://freerollpass.com/tigergaming",
    "https://freerollsdb.com/poker-freeroll-passwords",
    "https://freeroll.today/redstar-poker-freeroll-passwords/",
    "https://freeroll.today/pokerking-freeroll-passwords/",
    "https://cardmates.com.br/freerolls/cardmates",
    "https://www.freerolltracker.com/",
]
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
REQUEST_HEADERS = [
    "Accept: text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language: pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
    "Sec-CH-UA: \"Google Chrome\";v=\"131\", \"Chromium\";v=\"131\", \"Not_A Brand\";v=\"24\"",
    "Sec-CH-UA-Mobile: ?0",
    "Sec-CH-UA-Platform: \"Windows\"",
    "Sec-Fetch-Dest: document",
    "Sec-Fetch-Mode: navigate",
    "Sec-Fetch-Site: none",
    "Upgrade-Insecure-Requests: 1",
]


def _proxies():
    # Optional residential/datacenter proxy to bypass Cloudflare 403.
    # Set PROXY_URL in GitHub Actions secrets, e.g. http://user:pass@host:port
    proxy = os.environ.get("PROXY_URL")
    if not proxy:
        return None
    return {"http": proxy, "https": proxy}


def fetch_page(url):
    proxies = _proxies()
    # Preferred path: proxy_pool.fetch (direct first, free-proxy fallback on 403/429).
    if proxy_fetch is not None:
        try:
            response = proxy_fetch(url, timeout=4)
            if response is None:
                return url, None, "direct and proxy fetch failed"
            if response.status_code != 200:
                return url, None, f"HTTP {response.status_code}"
            html = response.text
            if "security verification" in html.lower() or "just a moment" in html.lower():
                return url, None, "site security verification blocked the request"
            return url, html, None
        except Exception as error:  # noqa: BLE001 - fall back to curl below
            print(f"proxy_pool failed for {url}: {type(error).__name__}: {error}", file=sys.stderr)

    try:
        command = ["curl", "--silent", "--show-error", "--location", "--max-time", "15", "--max-filesize", "800000", "--user-agent", USER_AGENT]
        if proxies and proxies.get("https"):
            command.extend(["--proxy", proxies["https"]])
        for header in REQUEST_HEADERS:
            command.extend(["--header", header])
        command.extend(["--write-out", "\n__STATUS__%{http_code}", url])
        response = subprocess.run(command, capture_output=True, text=True, timeout=18, check=False)
        if response.returncode:
            if response.returncode == 22:
                return url, None, "HTTP 403"
            if response.returncode == 63:
                return url, None, "page exceeded size limit"
            return url, None, f"curl exit {response.returncode}"
        html, separator, status = response.stdout.rpartition("\n__STATUS__")
        if not separator or status != "200":
            return url, None, f"HTTP {status or 'unknown'}"
        if "security verification" in html.lower() or "just a moment" in html.lower():
            return url, None, "site security verification blocked the request"
        return url, html, None
    except (TimeoutError, subprocess.TimeoutExpired, OSError) as error:
        return url, None, type(error).__name__


def main():
    token = os.environ.get("CRON_SECRET")
    endpoint = os.environ.get("VERCEL_ENDPOINT")
    if not token or not endpoint:
        print("Missing required workflow configuration.", file=sys.stderr)
        return 1

    with concurrent.futures.ThreadPoolExecutor(max_workers=len(PAGES)) as pool:
        results = list(pool.map(fetch_page, PAGES))
    pages = [{"url": url, "html": html} for url, html, error in results if html]
    failures = [(url, error) for url, html, error in results if error]
    print(f"Fetched {len(pages)} of {len(PAGES)} public tournament pages.")
    for url, error in failures:
        print(f"Source unavailable: {url} ({error})")
    if not pages:
        return 0

    body = json.dumps({"pages": pages}, separators=(",", ":")).encode("utf-8")
    request = urllib.request.Request(
        endpoint,
        data=body,
        method="POST",
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "Content-Length": str(len(body)),
        },
    )
    try:
        with urllib.request.urlopen(request, timeout=40) as response:
            result = json.loads(response.read().decode("utf-8"))
            print(f"Imported {result.get('imported', 0)} tournament records from {result.get('pages', 0)} pages.")
    except (TimeoutError, urllib.error.URLError, urllib.error.HTTPError) as error:
        # Best-effort collector: a failed import (e.g. upstream 5xx) must not
        # fail the whole workflow and spam failure emails every 5 minutes.
        print(f"Import failed: {type(error).__name__} (continuing)", file=sys.stderr)
        return 0
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
