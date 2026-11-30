"""
Python crawler for dynamic pages using Playwright.
Run as a separate service or subprocess from Node.js.
"""

import asyncio
import json
import sys
import os
from typing import Dict, List, Optional
from dataclasses import dataclass, asdict
from playwright.async_api import async_playwright
import hashlib
from urllib.parse import urljoin, urlparse
import redis
import logging

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# Redis connection for job queue
redis_client = redis.Redis(
    host=os.getenv("REDIS_HOST", "localhost"),
    port=int(os.getenv("REDIS_PORT", "6379")),
    password=os.getenv("REDIS_PASSWORD") or None,
    db=int(os.getenv("REDIS_DB", "0")),
    decode_responses=True,
)

@dataclass
class CrawlResult:
    url: str
    title: Optional[str]
    content_hash: str
    raw_text: str
    published_at: Optional[str]
    links: List[Dict]
    metadata: Dict

async def crawl_dynamic_page(url: str, wait_for: Optional[str] = None) -> CrawlResult:
    """Crawl a page that requires JavaScript rendering."""
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context(
            user_agent=os.getenv("CRAWLER_USER_AGENT", "FreerollDiscoveryBot/1.0"),
            viewport={"width": 1280, "height": 720},
        )
        page = await context.new_page()

        try:
            # Set timeout
            timeout = int(os.getenv("CRAWLER_TIMEOUT_MS", "30000"))
            page.set_default_timeout(timeout)

            # Navigate
            response = await page.goto(url, wait_until="networkidle")
            if not response or response.status >= 400:
                raise Exception(f"HTTP {response.status if response else 'No response'}")

            # Wait for specific selector if provided
            if wait_for:
                await page.wait_for_selector(wait_for, timeout=5000)

            # Extract content
            title = await page.title()

            # Remove unwanted elements
            await page.evaluate("""
                () => {
                    const selectors = ['script', 'style', 'nav', 'footer', 'header', 'aside', '.ads', '.advertisement', '.cookie', '.popup', '.modal'];
                    selectors.forEach(sel => {
                        document.querySelectorAll(sel).forEach(el => el.remove());
                    });
                }
            """)

            # Get main content
            raw_text = await page.evaluate("""
                () => {
                    const selectors = ['main', 'article', '.content', '.post', '.entry', '#content', '.main'];
                    for (const sel of selectors) {
                        const el = document.querySelector(sel);
                        if (el) return el.innerText;
                    }
                    return document.body.innerText;
                }
            """)

            raw_text = " ".join(raw_text.split())

            # Extract links
            links = await page.evaluate("""
                () => {
                    const links = [];
                    document.querySelectorAll('a[href]').forEach(a => {
                        try {
                            const href = new URL(a.href, window.location.href).href;
                            const text = a.innerText.toLowerCase();
                            let classification = null;
                            if (text.includes('freeroll') || text.includes('password') || text.includes('senha')) {
                                classification = 'freeroll';
                            } else if (text.includes('poker') || text.includes('tournament')) {
                                classification = 'poker';
                            }
                            links.push({url: href, classification});
                        } catch {}
                    });
                    return links;
                }
            """)

            # Detect published date
            published_at = None
            date_selectors = [
                'meta[property="article:published_time"]',
                'meta[name="pubdate"]',
                'time[datetime]',
            ]
            for selector in date_selectors:
                element = await page.query_selector(selector)
                if element:
                    datetime = await element.get_attribute("datetime") or await element.get_attribute("content")
                    if datetime:
                        try:
                            from datetime import datetime as dt
                            published_at = dt.fromisoformat(datetime.replace('Z', '+00:00')).isoformat()
                            break
                        except:
                            pass

            content_hash = hashlib.sha256(raw_text.encode()).hexdigest()[:32]

            return CrawlResult(
                url=url,
                title=title,
                content_hash=content_hash,
                raw_text=raw_text,
                published_at=published_at,
                links=links,
                metadata={"rendered": True},
            )

        finally:
            await browser.close()

async def process_crawl_job(job_data: Dict) -> Dict:
    """Process a crawl job from the queue."""
    url = job_data.get("url")
    source_type = job_data.get("source_type", "web")

    if source_type == "web":
        result = await crawl_dynamic_page(url)
    else:
        # For static pages, use simple HTTP (handled by Node.js)
        result = None

    return asdict(result) if result else {}

async def worker_loop():
    """Main worker loop listening for crawl jobs."""
    queue_name = "crawl:dynamic"
    logger.info(f"Starting dynamic crawler worker, listening on {queue_name}")

    while True:
        try:
            # Blocking pop from Redis queue
            job = redis_client.blpop(queue_name, timeout=30)
            if not job:
                continue

            _, job_json = job
            job_data = json.loads(job_json)
            logger.info(f"Processing job: {job_data.get('url')}")

            try:
                result = await process_crawl_job(job_data)
                # Push result to parse queue
                redis_client.rpush("parse:dynamic", json.dumps({
                    "source_document_id": job_data.get("source_document_id"),
                    "source_id": job_data.get("source_id"),
                    "url": job_data.get("url"),
                    "raw_text": result.get("raw_text", ""),
                    "source_type": job_data.get("source_type"),
                    "crawl_result": result,
                }))
                logger.info(f"Job completed: {job_data.get('url')}")
            except Exception as e:
                logger.error(f"Job failed: {job_data.get('url')}, error: {e}")
                # Requeue with retry count
                retry_count = job_data.get("retry_count", 0) + 1
                if retry_count < 3:
                    job_data["retry_count"] = retry_count
                    await asyncio.sleep(2 ** retry_count)
                    redis_client.rpush(queue_name, json.dumps(job_data))

        except Exception as e:
            logger.error(f"Worker error: {e}")
            await asyncio.sleep(5)

if __name__ == "__main__":
    asyncio.run(worker_loop())