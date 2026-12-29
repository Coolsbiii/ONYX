"""eporner.com — the public JSON search API. One call per roster name: the
longest uploads first, which is where full-length scenes live."""
import json
import urllib.parse

import net
import util

SITE = "https://www.eporner.com"
API = SITE + "/api/v2/video/search/"
PER_PAGE = 100  # API maximum
MAX_PAGES = 1   # one page per query per run keeps the budget bounded


def search(names, workers=4):
    queries = []
    for who in names:
        queries.append(who["name"])
        for alias in who.get("aliases", []):
            if alias and alias.strip() and alias.strip().lower() != who["name"].strip().lower():
                queries.append(alias.strip())

    def one(query):
        out = []
        url = (f"{API}?query={urllib.parse.quote_plus(query)}&per_page={PER_PAGE}"
               f"&page=1&order=longest&format=json")
        try:
            payload = json.loads(net.fetch(url))
        except Exception:  # noqa: BLE001 - one bad query is not a dead host
            return []
        for video in payload.get("videos") or []:
            if not isinstance(video, dict):
                continue
            vid = str(video.get("id") or "")
            if not vid:
                continue
            dur = int(video.get("length_sec") or 0)
            if dur <= 0:
                continue  # fail closed: "got a zero" is a different thing from "couldn't read"
            thumb = _thumb(video)
            out.append({
                "vid": vid,
                "title": util.clean_title(video.get("title") or vid),
                "dur": dur,
                "page": str(video.get("url") or f"{SITE}/video-{vid}/"),
                "embed": str(video.get("embed") or f"{SITE}/embed/{vid}/"),
                "thumb": thumb,
                "date": str(video.get("added") or "")[:10],
            })
        return out

    results = util.pool_map_safe(one, queries, workers=workers)
    entries, seen = [], set()
    for chunk in results:
        if not isinstance(chunk, list):
            continue
        for entry in chunk:
            if entry["vid"] in seen:
                continue
            seen.add(entry["vid"])
            entries.append(entry)
    return entries


def _thumb(video):
    dt = video.get("default_thumb")
    if isinstance(dt, dict) and dt.get("src"):
        return str(dt["src"])
    thumbs = video.get("thumbs")
    if isinstance(thumbs, list):
        for item in thumbs:
            if isinstance(item, dict) and item.get("src"):
                return str(item["src"])
    return ""
