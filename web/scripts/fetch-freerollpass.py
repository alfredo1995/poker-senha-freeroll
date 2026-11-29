import concurrent.futures
import json
import os
import sys
import urllib.error
import urllib.request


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
]
USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)


def fetch_page(url):
    request = urllib.request.Request(
        url,
        headers={"User-Agent": USER_AGENT, "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8"},
    )
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            html = response.read(300_001).decode("utf-8", errors="replace")
            if len(html) > 300_000:
                return url, None, "page exceeded size limit"
            if "security verification" in html.lower() or "just a moment" in html.lower():
                return url, None, "site security verification blocked the request"
            return url, html, None
    except (TimeoutError, urllib.error.URLError, urllib.error.HTTPError) as error:
        status = getattr(error, "code", None)
        return url, None, f"HTTP {status}" if status else type(error).__name__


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
    print(f"Fetched {len(pages)} of {len(PAGES)} FreerollPass pages.")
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
        print(f"Import failed: {type(error).__name__}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
