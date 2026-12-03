"""
proxy_pool.py — Optional, zero-cost proxy fallback for curl_cffi.

Non-critical by design: the system keeps working exactly as before if the
free-proxy lists are empty, offline or blocked. Direct requests (no proxy,
Chrome impersonation, short timeout) are always tried first. A free proxy is
only used when the direct request returns 403/429 or fails on a relevant
domain, respecting a per-proxy and per-domain Circuit Breaker (Upstash Redis
when configured, in-memory otherwise). The proxy list is cached ~30 min.

Import and use:
    from proxy_pool import fetch
    resp = fetch("https://freerollpass.com/pt")  # curl_cffi Response or None
"""

from __future__ import annotations

import os
import time
import threading
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple
from urllib.parse import urlparse

try:
    from curl_cffi import requests as cffi_requests  # type: ignore
except Exception:  # pragma: no cover - curl_cffi optional
    cffi_requests = None  # type: ignore

PROXY_SOURCES = [
    # ProxyScrape API (free, no key)
    "https://api.proxyscrape.com/v2/?request=displayproxies&protocol=http&timeout=4000&country=all&ssl=all&anonymity=all",
    # iplocate/free-proxy-list (GitHub raw)
    "https://raw.githubusercontent.com/iplocate/free-proxy-list/main/protocols/http.txt",
]

# Optional iplocate API key (free tier). Non-critical: if empty/invalid the
# GitHub raw source still works and the system behaves exactly as before.
IPLOCATE_API_KEY = os.environ.get("IPLOCATE_API_KEY", "ipk_bse35MUVpTtfsTazpYaVxVSs")

CACHE_TTL_SECONDS = 30 * 60
DIRECT_TIMEOUT = 4
PROXY_TIMEOUT = 4
MAX_PROXY_CANDIDATES = 3
RELEVANT_STATUS = (403, 429)

_lock = threading.Lock()
_proxy_cache: Tuple[float, List[str]] = (0.0, [])
_breaker_local: Dict[str, float] = {}  # key -> expiry epoch


@dataclass
class ProxyCandidate:
    url: str  # normalized, e.g. http://1.2.3.4:8080

    def as_dict(self) -> Dict[str, str]:
        return {"http": self.url, "https": self.url}


def _log(event: str, **fields: object) -> None:
    # Silent, non-blocking logging (never raises).
    try:
        print(f"[proxy_pool] {event} " + " ".join(f"{k}={v}" for k, v in fields.items()))
    except Exception:
        pass


def _redis_available() -> bool:
    return bool(os.environ.get("UPSTASH_REDIS_REST_URL") and os.environ.get("UPSTASH_REDIS_REST_TOKEN"))


def _redis_cmd(command: str, *args: str) -> Optional[object]:
    if not _redis_available():
        return None
    try:
        import json
        from urllib.request import Request, urlopen

        base = os.environ["UPSTASH_REDIS_REST_URL"].rstrip("/")
        token = os.environ["UPSTASH_REDIS_REST_TOKEN"]
        payload = json.dumps([command, *args]).encode()
        req = Request(f"{base}/pipeline", data=payload, method="POST")
        req.add_header("Authorization", f"Bearer {token}")
        with urlopen(req, timeout=3) as resp:  # noqa: S310
            return json.loads(resp.read().decode())
    except Exception:
        return None


def _breaker_get(key: str) -> bool:
    """Return True if the key is in cooldown (circuit open)."""
    if _redis_available():
        val = _redis_cmd("get", f"pp:brk:{key}")
        try:
            return bool(val and val[0] and val[0].get("result"))
        except Exception:
            return False
    with _lock:
        return _breaker_local.get(key, 0.0) > time.time()


def _breaker_open(key: str, ttl: int = 300) -> None:
    if _redis_available():
        _redis_cmd("set", f"pp:brk:{key}", "1", "ex", str(ttl))
        return
    with _lock:
        _breaker_local[key] = time.time() + ttl


def _breaker_close(key: str) -> None:
    if _redis_available():
        _redis_cmd("del", f"pp:brk:{key}")
        return
    with _lock:
        _breaker_local.pop(key, None)


def normalize_proxy(line: str) -> Optional[ProxyCandidate]:
    line = line.strip()
    if not line or line.startswith("#"):
        return None
    if "://" in line:
        parsed = urlparse(line)
        if parsed.hostname and parsed.port:
            scheme = "socks5" if "socks" in line.lower() else "http"
            return ProxyCandidate(f"{scheme}://{parsed.hostname}:{parsed.port}")
        return None
    if ":" in line:
        host, _, port = line.partition(":")
        port = port.split("/")[0]
        if host and port.isdigit():
            return ProxyCandidate(f"http://{host}:{port}")
    return None


def _download_list(url: str, api_key: Optional[str] = None, timeout: int = 6) -> List[str]:
    if cffi_requests is None:
        return []
    try:
        headers = {}
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"
        resp = cffi_requests.get(url, impersonate="chrome", timeout=timeout, headers=headers or None)
        if resp.status_code != 200:
            return []
        return [ln for ln in resp.text.splitlines() if ln.strip()]
    except Exception:
        return []


def get_proxies(force: bool = False) -> List[ProxyCandidate]:
    """Cached (~30 min) list of free proxies. Never raises."""
    global _proxy_cache
    now = time.time()
    with _lock:
        ts, cached = _proxy_cache
        if not force and cached and (now - ts) < CACHE_TTL_SECONDS:
            return [ProxyCandidate(p) for p in cached]

    collected: List[str] = []
    for src in PROXY_SOURCES:
        key = IPLOCATE_API_KEY if "iplocate" in src else None
        for line in _download_list(src, api_key=key):
            cand = normalize_proxy(line)
            if cand:
                collected.append(cand.url)
        if collected:
            break  # first working source is enough

    with _lock:
        _proxy_cache = (now, collected)
    _log("list", count=len(collected))
    return [ProxyCandidate(p) for p in collected]


def _try(url: str, proxy: Optional[ProxyCandidate], timeout: int) -> Tuple[bool, Optional[object]]:
    if cffi_requests is None:
        return False, None
    try:
        proxies = proxy.as_dict() if proxy else None
        resp = cffi_requests.get(url, impersonate="chrome", timeout=timeout, proxies=proxies)
        return resp.status_code not in RELEVANT_STATUS, resp
    except Exception:
        return False, None


def fetch(url: str, timeout: int = DIRECT_TIMEOUT, impersonate: str = "chrome"):
    """
    Direct request first; free-proxy fallback only on 403/429/failure.
    Returns a curl_cffi Response, or None on total failure (silent fallback).
    """
    if cffi_requests is None:
        return None

    domain = urlparse(url).hostname or url
    if _breaker_get(f"dom:{domain}"):
        _log("domain_open", domain=domain)
        return None

    # 1) Direct first (short timeout).
    ok, resp = _try(url, None, min(timeout, DIRECT_TIMEOUT))
    if ok:
        return resp

    # 2) Only now consider free proxies.
    if _breaker_get(f"proxy:pool"):
        return None

    for cand in get_proxies()[:MAX_PROXY_CANDIDATES]:
        if _breaker_get(f"px:{cand.url}"):
            continue
        ok, resp = _try(url, cand, min(timeout, PROXY_TIMEOUT))
        if ok:
            _breaker_close(f"px:{cand.url}")
            _log("proxy_ok", proxy=cand.url, domain=domain)
            return resp
        _breaker_open(f"px:{cand.url}", ttl=300)
        _log("proxy_fail", proxy=cand.url)

    # All candidates failed: open domain breaker briefly to avoid hammering.
    _breaker_open(f"dom:{domain}", ttl=120)
    return None


if __name__ == "__main__":  # manual smoke test
    r = fetch("https://freerollpass.com/pt")
    print("status:", getattr(r, "status_code", None))