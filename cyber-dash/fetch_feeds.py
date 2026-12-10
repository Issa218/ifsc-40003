#!/usr/bin/env python3
"""Collect every RSS/Atom feed server-side and write data/feeds.json.

The dashboard reads one file, so the browser never has to talk to 22
different sites (which browsers block with CORS anyway).

Usage:  python3 fetch_feeds.py          # one run
Needs:  Python 3.8+, no extra packages.
"""

# collects every feed on the server in parallel into data/feeds.json.
#  The page then makes one request for that file, and serve.py re-collects every 15 minutes.

import gzip
import html
import json
import os
import re
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime

FEEDS = [
    ("AhnLab ASEC", "https://asec.ahnlab.com/en/feed/"),
    ("Unit 42", "https://unit42.paloaltonetworks.com/feed/"),
    ("Microsoft Security", "https://www.microsoft.com/en-us/security/blog/feed/"),
    ("Industrial Cyber", "https://industrialcyber.co/feed/"),
    ("Cyber Security News", "https://cybersecuritynews.com/feed/"),
    ("The DFIR Report", "https://thedfirreport.com/feed/"),
    ("SOCRadar", "https://socradar.io/feed/"),
    ("Dark Reading", "https://www.darkreading.com/rss.xml"),
    ("Red Packet Security", "https://www.redpacketsecurity.com/feed/"),
    ("GovTech Security", "https://www.govtech.com/security/rss"),
    ("ReliaQuest", "https://reliaquest.com/feed/"),
    ("ThreatBeaconX", "https://www.threatbeaconx.com/feed/"),
    ("The Register", "https://www.theregister.com/security/headlines.atom"),
    ("SecurityWeek", "https://www.securityweek.com/feed/"),
    ("The Hacker News", "https://feeds.feedburner.com/TheHackersNews"),
    ("Securelist", "https://securelist.com/feed/"),
    ("BleepingComputer", "https://www.bleepingcomputer.com/feed/"),
    ("SANS ISC", "https://isc.sans.edu/rssfeed.xml"),
    ("Security Magazine", "https://www.securitymagazine.com/rss"),
    ("CyberScoop", "https://cyberscoop.com/feed/"),
    ("GBHackers", "https://gbhackers.com/feed/"),
    ("Google News: ransomware", "https://news.google.com/rss/search?q=ransomware&hl=en-US&gl=US&ceid=US:en"),
]

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "feeds.json")
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
KEEP_DAYS = 120  # items from a feed that failed this run are carried over from the last run for this long
MAX_PER_FEED = 60
TAG_RE = re.compile(r"<[^>]+>")


def local(tag):
    return tag.rsplit("}", 1)[-1] if isinstance(tag, str) else ""


def clean(text):
    return re.sub(r"\s+", " ", html.unescape(TAG_RE.sub(" ", text or ""))).strip()


def parse_date(s):
    if not s:
        return None
    s = s.strip()
    try:
        d = parsedate_to_datetime(s)
    except (TypeError, ValueError):
        try:
            d = datetime.fromisoformat(s.replace("Z", "+00:00"))
        except ValueError:
            return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    return int(d.timestamp() * 1000)


def parse_feed(data, source):
    root = ET.fromstring(data)
    items = []
    for node in root.iter():
        if local(node.tag) not in ("item", "entry"):
            continue
        f = {}
        link = ""
        for ch in node:
            name = local(ch.tag)
            if name == "link":
                href = ch.get("href")
                if href:
                    if not link or ch.get("rel") in (None, "alternate"):
                        link = href
                elif ch.text and not link:
                    link = ch.text.strip()
            elif name not in f and (ch.text or "").strip():
                f[name] = ch.text
        title = clean(f.get("title"))
        desc = clean(f.get("description") or f.get("summary") or f.get("encoded") or f.get("content"))[:700]
        ts = parse_date(f.get("pubDate") or f.get("published") or f.get("updated") or f.get("date"))
        if title and link:
            items.append({
                "title": title,
                "link": link,
                "desc": desc,
                "ts": ts or int(datetime.now(timezone.utc).timestamp() * 1000),
                "source": source,
            })
        if len(items) >= MAX_PER_FEED:
            break
    return items


def fetch(feed):
    name, url = feed
    err = ""
    for attempt in range(2):  # one retry: many sites answer 403/429/5xx once and then succeed
        try:
            req = urllib.request.Request(url, headers={
                "User-Agent": UA,
                "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
                "Accept-Language": "en-US,en;q=0.9",
                "Accept-Encoding": "gzip",
            })
            with urllib.request.urlopen(req, timeout=20) as r:
                body = r.read()
                if r.headers.get("Content-Encoding") == "gzip" or body[:2] == b"\x1f\x8b":
                    body = gzip.decompress(body)
            items = parse_feed(body, name)
            return {"name": name, "url": url, "ok": True, "count": len(items)}, items
        except Exception as e:  # keep going; one bad feed must not stop the rest
            err = str(e)[:120]
            if attempt == 0:
                time.sleep(2)
    return {"name": name, "url": url, "ok": False, "count": 0, "error": err}, []


def load_previous():
    """Items from the last successful run, so a feed that is blocked right now keeps its older stories."""
    try:
        with open(OUT, encoding="utf-8") as fh:
            return json.load(fh).get("items", [])
    except Exception:
        return []


def run():
    with ThreadPoolExecutor(max_workers=10) as ex:
        results = list(ex.map(fetch, FEEDS))
    status = [r[0] for r in results]
    seen, items = set(), []
    for _, its in results:
        for it in its:
            if it["link"] not in seen:
                seen.add(it["link"])
                items.append(it)
    # a feed that failed this run keeps the stories it had last time (instead of vanishing from the dashboard)
    failed = {s["name"] for s in status if not s["ok"]}
    cutoff = int((datetime.now(timezone.utc).timestamp() - KEEP_DAYS * 86400) * 1000)
    for it in load_previous():
        if it.get("source") in failed and it.get("ts", 0) >= cutoff and it["link"] not in seen:
            seen.add(it["link"])
            items.append(it)
    for s in status:
        if not s["ok"]:
            s["cached"] = sum(1 for it in items if it["source"] == s["name"])
    items.sort(key=lambda i: i["ts"], reverse=True)
    out = {
        "updated": datetime.now(timezone.utc).isoformat(),
        "feeds": status,
        "items": items,
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    tmp = OUT + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False)
    os.replace(tmp, OUT)  # atomic: the page never reads a half-written file
    ok = sum(1 for s in status if s["ok"])
    print(f"[{out['updated']}] {ok}/{len(status)} feeds OK, {len(items)} stories -> {OUT}")
    for s in status:
        if not s["ok"]:
            print(f"   FAILED {s['name']}: {s.get('error')} (kept {s.get('cached', 0)} older stories)")


if __name__ == "__main__":
    run()
    sys.exit(0)