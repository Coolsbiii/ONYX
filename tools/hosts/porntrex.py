"""porntrex.com — KVS tube. Per-performer search sorted longest, one bounded page set."""
import re

import util
from hosts import listing

SITE = "https://www.porntrex.com"
VIDEO_RE = re.compile(r'href="(?:https?://(?:www\.)?porntrex\.com)?(/video/(\d+)/[^"]+)"')
MAX_PAGES_LONGEST = 2
MAX_PAGES_PLAIN = 1


def search(names, workers=4):
    queries = []
    for who in names:
        q = util.slugify(who["name"])
        if not q:
            continue
        queries.append((who, SITE + f"/search/{q}/longest/", MAX_PAGES_LONGEST))
        queries.append((who, SITE + f"/search/{q}/", MAX_PAGES_PLAIN))
        for alias in who.get("aliases", []):
            aq = util.slugify(alias)
            if aq and aq != q:
                queries.append((who, SITE + f"/search/{aq}/", MAX_PAGES_PLAIN))

    def one(item):
        who, base, pages = item
        out = []
        try:
            for href, dur, thumb in listing.crawl(base, VIDEO_RE, SITE, max_pages=pages):
                url = href if href.startswith("http") else SITE + href
                found = re.search(r"/video/(\d+)/", url)
                if not found:
                    continue
                slug = url.rstrip("/").rsplit("/", 1)[-1].split("?")[0]
                out.append({
                    "vid": found.group(1),
                    "title": slug.replace("-", " "),
                    "dur": dur,
                    "page": url,
                    "embed": f"{SITE}/embed/{found.group(1)}",
                    "thumb": thumb,
                    "date": "",
                })
        except Exception:  # noqa: BLE001 - one dead query leaves the rest
            return []
        return out

    results = util.pool_map_safe(one, queries, workers=workers)
    entries, seen = [], set()
    for chunk in results:
        if not isinstance(chunk, list):
            continue
        for entry in chunk:
            if entry["page"] in seen:
                continue
            seen.add(entry["page"])
            entries.append(entry)
    return entries
