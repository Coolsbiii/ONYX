"""Python twin of server.js's player-URL resolvers, for tools/verify.py.

Keep the extractors in lockstep with server.js (extractKvsVideo /
extractEpornerDload): if a host changes its flashvars, both sides change.
"""
import re
import urllib.error
import urllib.request

import net

SOURCES = {
    "pt": {"referer": "https://www.porntrex.com/", "kind": "kvs"},
    "ep": {"referer": "https://www.eporner.com/", "kind": "ep"},
    "fpo": {"referer": "https://www.fpo.xxx/", "kind": "kvs"},
}

KVS_NAMES = ("video_url", "video_alt_url", "video_alt_url2", "video_alt_url3")
EP_DLOAD_RE = re.compile(
    r"(?:https?://(?:www\.)?eporner\.com)?(/dload/[A-Za-z0-9]+/\d+/\d+-\d+p)(-av1)?\.mp4"
)


def resolve(source):
    """Direct progressive MP4 URL for one stored source, or None."""
    cfg = SOURCES.get(source.get("src"))
    if not cfg:
        return None
    referer = cfg["referer"]
    for page_url in (source.get("page"), source.get("embed")):
        if not page_url:
            continue
        html = _page(page_url, referer)
        if not html:
            continue
        url = _extract(html, cfg["kind"])
        if url:
            return url
    return None


def _page(url, referer):
    """One bounded, single-attempt page fetch: verify must never stall a run."""
    headers = {"User-Agent": net.USER_AGENT, "Accept": "text/html,application/xhtml+xml"}
    if referer:
        headers["Referer"] = referer
    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=8) as res:
            return res.read(2_000_000).decode("utf-8", "replace")
    except Exception:  # noqa: BLE001 - next page or next source
        return ""


def _extract(html, kind):
    if kind == "ep":
        return _extract_ep(html)
    return _extract_kvs(html)


def _extract_kvs(html):
    text = (html or "").replace("\\/", "/")
    looks = re.compile(r"\.(?:mp4|m3u8|webm)(?:[?#]|$)|/get_file/", re.I)
    fallback = None
    for name in ("video_url", "video_alt_url", "video_alt_url2", "video_alt_url3"):
        m = re.search(name + r"\s*:\s*'([^']+)'", text)
        if not m:
            continue
        url = m.group(1)
        if url.startswith("//"):
            url = "https:" + url
        if not url.startswith("http"):
            continue
        if looks.search(url):
            return url
        if fallback is None:
            fallback = url
    return fallback


def _extract_ep(html):
    found = {}
    for m in EP_DLOAD_RE.finditer(html or ""):
        if m.group(2):
            continue  # skip av1 variant
        try:
            q = int(m.group(1).rsplit("-", 1)[-1].rstrip("p"))
        except ValueError:
            continue
        if q not in found:
            found[q] = "https://www.eporner.com" + m.group(1) + ".mp4"
    for q in (1080, 720, 480, 360, 240):
        if q in found:
            return found[q]
    return next(iter(found.values()), None)


def probe(url, referer):
    """Range probe the media URL. ok=True only for 2xx + a video/* content type.

    Some CDNs answer an HTML page when a Referer is present; one retry without
    it recovers the video (bounded: two attempts, never a loop).
    """
    result = _probe_once(url, referer)
    if not result.get("ok") and result.get("status") not in (0, 403, 404) and referer:
        retry = _probe_once(url, None)
        if retry.get("ok"):
            return retry
    return result


def _probe_once(url, referer):
    headers = {"User-Agent": net.USER_AGENT, "Accept": "*/*", "Range": "bytes=0-1"}
    if referer:
        headers["Referer"] = referer
    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=8) as res:
            ctype = (res.headers.get("Content-Type") or "").split(",")[0].strip()
            cr = res.headers.get("Content-Range") or ""
            cl = res.headers.get("Content-Length") or "0"
            m = re.search(r"/(\d+)$", cr)
            try:
                size = int(m.group(1)) if m else int(cl or 0)
            except ValueError:
                size = 0
            status = res.status
            res.read(64)
            ok = 200 <= status < 300 and ctype.lower().startswith("video/")
            return {"ok": ok, "status": status, "mime": ctype, "bytes": size}
    except urllib.error.HTTPError as err:
        return {"ok": False, "status": err.code, "mime": "", "bytes": 0}
    except Exception:  # noqa: BLE001 - timeouts and resets are all the same to verify
        return {"ok": False, "status": 0, "mime": "", "bytes": 0}
