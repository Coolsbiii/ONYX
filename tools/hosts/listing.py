"""Generic tube-listing helpers: anchor harvest with its card window, a bounded pager
and a thumbnail picker.

Every tube site on the list is the same shape under the paint: a listing of
<a href="/video/..."> cards, a duration printed inside the card, pages behind
?page=N or /page/N/. The card window runs from an anchor's end to the next
anchor — that is where the duration and the card thumbnail live. If a host
changes its markup the duration comes back 0 and the matcher drops the entry
(fail closed: a zero duration is "couldn't read", never a runtime).
"""
import re
import time

import net
import util

# Tried in order for page 2+: the first template that yields new cards wins.
PAGE_TEMPLATES = ("{base}?page={n}", "{base}/page/{n}/")
MAX_PAGES_CAP = 4
SLEEP_S = 0.15
WINDOW_CHARS = 4000
PAIR_RE = re.compile(r"(\d{1,2}:\d{2}(?::\d{2})?)\s*/\s*(\d{1,2}:\d{2}(?::\d{2})?)")
IMG_RE = re.compile(
    r"""(?:src|data-original|data-src|data-thumb)\s*=\s*["']"""
    r"""((?:https?:)?//[^"'\s<>]+?\.(?:jpe?g|webp|png)(?:\?[^"'\s<>]*)?|"""
    r"""/(?:contents|thumbs|images)/[^"'\s<>]+?\.(?:jpe?g|webp|png)(?:\?[^"'\s<>]*)?)["']""",
    re.I,
)


def cards(html, href_re):
    """[(url, window)] — one window per card: from the card's first video link to
    the next card's first link, capped. KVS cards carry several anchors for one
    video (thumb, title) and print the runtime in the card meta further down,
    so the window must span the whole card, not stop at the next anchor."""
    hits = list(href_re.finditer(html))
    out = []
    i = 0
    while i < len(hits):
        url = hits[i].group(1)
        j = i + 1
        while j < len(hits) and hits[j].group(1) == url:
            j += 1
        end = hits[j].start() if j < len(hits) else len(html)
        out.append((url, html[hits[i].end(): min(end, hits[i].end() + WINDOW_CHARS)]))
        i = j
    return out


def duration_of(window):
    """Seconds from the card. A preview/total pair ('0:26 / 42:41') yields the total."""
    pairs = PAIR_RE.findall(window or "")
    if pairs:
        return _dur(pairs[-1][1])
    return _dur(window or "")


def _dur(text):
    return util.parse_duration(text)


def thumb_of(window, site):
    """Absolute card thumbnail URL, or '' when the card has none readable."""
    found = IMG_RE.search(window or "")
    if not found:
        return ""
    url = found.group(1)
    if url.startswith("//"):
        return "https:" + url
    if url.startswith("/"):
        return site.rstrip("/") + url
    return url


def crawl(base, href_re, site, max_pages=1):
    """[(url, dur, thumb)] over one listing — bounded pages and polite sleep."""
    seen = {}

    def collect(html):
        fresh = 0
        for url, window in cards(html, href_re):
            dur = duration_of(window)
            if url not in seen:
                seen[url] = {"dur": dur, "thumb": thumb_of(window, site)}
                fresh += 1
            elif dur and not seen[url]["dur"]:
                seen[url]["dur"] = dur
        return fresh

    collect(net.fetch(base))
    for n in range(2, min(max_pages, MAX_PAGES_CAP) + 1):
        grew = False
        for template in PAGE_TEMPLATES:
            url = template.format(base=base.rstrip("/"), n=n)
            try:
                page = net.fetch(url)
            except Exception:  # noqa: BLE001 - a pager that 404s ends the template hunt
                break
            time.sleep(SLEEP_S)
            if collect(page):
                grew = True
                break
        if not grew:
            break
    return [(url, meta["dur"], meta["thumb"]) for url, meta in seen.items()]
