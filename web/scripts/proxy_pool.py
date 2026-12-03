"""
proxy_pool.py — Optional, zero-cost proxy fallback for curl_cffi.

Non-critical by design: the system keeps working exactly as before if the
free-proxy lists are empty, offline or blocked. Direct requests (no proxy,
Chrome impersonation, short timeout) are always tried first. A free proxy is
only used when the direct request returns 403/429 or fails on a relevant
domain, respecting a per-proxy and per-domain Circuit Breaker (Upstash Redis
when configured, in-memory otherwise). The proxy list is cached ~30 min.

Enhanced with:
- Per-domain/selector metrics (success rate, latency, 403/429 frequency)
- Structured JSON logging for observability
- Persistent metrics in Upstash Redis for cross-run learning
- Adaptive cooldown based on historical performance

Import and use:
    from proxy_pool import fetch
    resp = fetch("https://freerollpass.com/pt")  # curl_cffi Response or None
"""

from __future__ import annotations

import json
import os
import time
import threading
from dataclasses import dataclass, asdict
from typing import Dict, List, Optional, Tuple, Any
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

# Metrics configuration
METRICS_TTL_SECONDS = 24 * 60 * 60  # 24 hours
METRICS_KEY_PREFIX = "pp:metrics:"

_lock = threading.Lock()
_proxy_cache: Tuple[float, List[str]] = (0.0, [])
_breaker_local: Dict[str, float] = {}  # key -> expiry epoch
_metrics_local: Dict[str, Dict[str, Any]] = {}  # in-memory metrics fallback


@dataclass
class ProxyCandidate:
    url: str  # normalized, e.g. http://1.2.3.4:8080

    def as_dict(self) -> Dict[str, str]:
        return {"http": self.url, "https": self.url}


def _log(event: str, **fields: object) -> None:
    # Silent, non-blocking logging (never raises).
    # Structured JSON for observability pipeline
    try:
        log_entry = {
            "timestamp": time.time(),
            "event": event,
            **fields,
        }
        print(json.dumps(log_entry, ensure_ascii=False))
    except Exception:
        pass


def _redis_available() -> bool:
    return bool(os.environ.get("UPSTASH_REDIS_REST_URL") and os.environ.get("UPSTASH_REDIS_REST_TOKEN"))


def _redis_cmd(command: str, *args: str) -> Optional[object]:
    if not _redis_available():
        return None
    try:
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


# --- Metrics Functions ---

def _metrics_key(domain: str, selector: str = "default") -> str:
    """Generate metrics key for domain+selector."""
    return f"{METRICS_KEY_PREFIX}{domain}:{selector}"


def _record_metric(domain: str, selector: str, metric_type: str, value: float, success: bool) -> None:
    """Record a metric for domain+selector combination."""
    key = _metrics_key(domain, selector)
    now = time.time()
    
    metric_entry = {
        "domain": domain,
        "selector": selector,
        "type": metric_type,
        "value": value,
        "success": success,
        "timestamp": now,
    }
    
    if _redis_available():
        try:
            # Use Redis sorted set with timestamp as score for time-series
            _redis_cmd("zadd", key, str(now), json.dumps(metric_entry))
            # Trim old entries (keep last 24h)
            cutoff = now - METRICS_TTL_SECONDS
            _redis_cmd("zremrangebyscore", key, "-inf", str(cutoff))
            # Also maintain aggregate counters
            _redis_cmd("hincrby", f"{key}:agg", f"{metric_type}_total", 1)
            if success:
                _redis_cmd("hincrby", f"{key}:agg", f"{metric_type}_success", 1)
            else:
                _redis_cmd("hincrby", f"{key}:agg", f"{metric_type}_failure", 1)
        except Exception:
            pass
    else:
        # In-memory fallback
        with _lock:
            if key not in _metrics_local:
                _metrics_local[key] = {"entries": [], "aggregates": {}}
            _metrics_local[key]["entries"].append(metric_entry)
            # Trim old entries
            cutoff = now - METRICS_TTL_SECONDS
            _metrics_local[key]["entries"] = [e for e in _metrics_local[key]["entries"] if e["timestamp"] > cutoff]
            agg = _metrics_local[key]["aggregates"]
            agg[f"{metric_type}_total"] = agg.get(f"{metric_type}_total", 0) + 1
            if success:
                agg[f"{metric_type}_success"] = agg.get(f"{metric_type}_success", 0) + 1
            else:
                agg[f"{metric_type}_failure"] = agg.get(f"{metric_type}_failure", 0) + 1


def get_domain_metrics(domain: str, selector: str = "default") -> Dict[str, Any]:
    """Get aggregated metrics for a domain+selector."""
    key = _metrics_key(domain, selector)
    
    if _redis_available():
        try:
            agg = _redis_cmd("hgetall", f"{key}:agg")
            if agg and agg[0] and agg[0].get("result"):
                data = agg[0]["result"]
                # Parse hash result
                metrics = {}
                for i in range(0, len(data), 2):
                    metrics[data[i]] = int(data[i+1])
                return metrics
        except Exception:
            pass
    
    # In-memory fallback
    with _lock:
        return _metrics_local.get(key, {}).get("aggregates", {})


def get_domain_success_rate(domain: str, selector: str = "default") -> float:
    """Calculate success rate for a domain+selector."""
    metrics = get_domain_metrics(domain, selector)
    total = metrics.get("request_total", 0)
    if total == 0:
        return 1.0  # No data, assume OK
    success = metrics.get("request_success", 0)
    return success / total


def _adaptive_cooldown(domain: str, base_ttl: int = 120) -> int:
    """Calculate adaptive cooldown based on historical success rate."""
    success_rate = get_domain_success_rate(domain)
    if success_rate >= 0.8:
        return base_ttl
    elif success_rate >= 0.5:
        return base_ttl * 2
    elif success_rate >= 0.2:
        return base_ttl * 4
    else:
        return base_ttl * 8  # Max 16 minutes for very poor domains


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
    _log("proxy_list_refreshed", count=len(collected))
    return [ProxyCandidate(p) for p in collected]


def _try(url: str, proxy: Optional[ProxyCandidate], timeout: int) -> Tuple[bool, Optional[object]]:
    if cffi_requests is None:
        return False, None
    try:
        proxies = proxy.as_dict() if proxy else None
        start = time.time()
        resp = cffi_requests.get(url, impersonate="chrome", timeout=timeout, proxies=proxies)
        latency = time.time() - start
        success = resp.status_code not in RELEVANT_STATUS
        return success, (resp, latency)
    except Exception:
        return False, None


def fetch(url: str, timeout: int = DIRECT_TIMEOUT, impersonate: str = "chrome", selector: str = "default"):
    """
    Direct request first; free-proxy fallback only on 403/429/failure.
    Returns a curl_cffi Response, or None on total failure (silent fallback).
    
    Args:
        url: Target URL
        timeout: Request timeout in seconds
        impersonate: Browser to impersonate
        selector: Selector/pattern identifier for metrics (e.g., "freerollpass", "cardmates")
    """
    if cffi_requests is None:
        return None

    domain = urlparse(url).hostname or url

    # Domain-level cooldown: if this domain is in cooldown, don't even try
    if _breaker_get(f"dom:{domain}"):
        _log("domain_cooldown", domain=domain, selector=selector)
        return None

    # 1) Direct first (short timeout).
    start = time.time()
    ok, result = _try(url, None, min(timeout, DIRECT_TIMEOUT))
    latency = time.time() - start
    
    if ok:
        resp = result[0]
        _record_metric(domain, selector, "request", latency, True)
        _log("direct_ok", domain=domain, selector=selector, latency=round(latency, 3), status=resp.status_code)
        return resp
    
    # Direct failed - record metric
    status = result[0].status_code if result and hasattr(result[0], 'status_code') else 0
    _record_metric(domain, selector, "request", latency, False)
    _log("direct_failed", domain=domain, selector=selector, latency=round(latency, 3), status=status)

    # 2) Only now consider free proxies.
    if _breaker_get("proxy:pool"):
        _log("proxy_pool_cooldown", domain=domain, selector=selector)
        return None

    for cand in get_proxies()[:MAX_PROXY_CANDIDATES]:
        if _breaker_get(f"px:{cand.url}"):
            continue
        start = time.time()
        ok, result = _try(url, cand, min(timeout, PROXY_TIMEOUT))
        latency = time.time() - start
        
        if ok:
            resp = result[0]
            _breaker_close(f"px:{cand.url}")
            _record_metric(domain, selector, "proxy_request", latency, True)
            _log("proxy_ok", proxy=cand.url, domain=domain, selector=selector, latency=round(latency, 3), status=resp.status_code)
            return resp
        _breaker_open(f"px:{cand.url}", ttl=300)
        _record_metric(domain, selector, "proxy_request", latency, False)
        _log("proxy_fail", proxy=cand.url, domain=domain, selector=selector, latency=round(latency, 3))

    # All candidates failed: open domain breaker with adaptive cooldown
    cooldown = _adaptive_cooldown(domain)
    _breaker_open(f"dom:{domain}", ttl=cooldown)
    _log("domain_blocked", domain=domain, selector=selector, cooldown=cooldown, success_rate=round(get_domain_success_rate(domain, selector), 2))
    return None


if __name__ == "__main__":  # manual smoke test
    r = fetch("https://freerollpass.com/pt", selector="freerollpass")
    print("status:", getattr(r, "status_code", None))
    # Print metrics
    print("metrics:", get_domain_metrics("freerollpass.com", "freerollpass"))