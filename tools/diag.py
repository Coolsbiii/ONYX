"""Run diagnostics folded into data/status.json so CI runs stay inspectable.

Records a raw look at what porntrex serves (card markup around the first video
link) and whether eporner's watch page still carries a dload link from a
runner — both depend on the host's edge and change without notice.
"""
import json
import os
import re
import urllib.request

TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(TOOLS_DIR)
DATA_DIR = os.path.join(ROOT, "data")
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36")
PT_RE = re.compile(r'href="(?:https?://(?:www\.)?porntrex\.com)?(/video/(\d+)/[^"]+)"')


def main():
    out = {"pt": pt_probe(), "ep": ep_probe()}
    status = _load("status.json") or {}
    status["probeDiag"] = out
    _write("status.json", status)
    print(json.dumps(out)[:1500])


def pt_probe():
    url = "https://www.porntrex.com/search/kira-noir/longest/"
    out = {"url": url}
    try:
        html = _fetch(url)
        out["len"] = len(html)
        hits = list(PT_RE.finditer(html))
        out["hits"] = len(hits)
        if hits:
            hit = hits[0]
            out["url1"] = hit.group(1)[:90]
            out["window"] = _clip(html[hit.end(): hit.end() + 600])
            gaps = []
            for i in range(min(5, len(hits))):
                nxt = hits[i + 1].start() if i + 1 < len(hits) else len(html)
                gaps.append(f"{hits[i].group(1).split('/')[-1][:18]}:{nxt - hits[i].end()}")
            out["gaps"] = gaps
        m = re.search(r">\s*\d{1,3}:\d{2}(?::\d{2})?\s*<", html) or re.search(r"\d{1,3}:\d{2}", html)
        if m:
            out["durAt"] = m.start()
            out["durAround"] = _clip(html[max(0, m.start() - 300): m.start() + 160])
        else:
            out["durAround"] = "no duration-ish token found"
    except Exception as exc:  # noqa: BLE001 - a dead host is a report, not a crash
        out["error"] = repr(exc)[:200]
    return out


def ep_probe():
    out = {}
    for label, url in (
        ("page", "https://www.eporner.com/video-pA0EYzxG4oq/teanna-trump/"),
        ("embed", "https://www.eporner.com/embed/pA0EYzxG4oq/"),
    ):
        item = {"url": url}
        try:
            html = _fetch(url)
            item["len"] = len(html)
            item["dload"] = "dload" in html
            m = re.search(r"/dload/[A-Za-z0-9]+/\d+/\d+-\d+p", html)
            item["match"] = m.group(0) if m else ""
        except Exception as exc:  # noqa: BLE001
            item["error"] = repr(exc)[:160]
        out[label] = item
    return out


def _fetch(url):
    req = urllib.request.Request(url, headers={
        "User-Agent": UA,
        "Accept": "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
    })
    with urllib.request.urlopen(req, timeout=20) as res:
        return res.read(3_000_000).decode("utf-8", "replace")


def _clip(text):
    return " ".join(str(text).split())[:600]


def _load(name):
    try:
        with open(os.path.join(DATA_DIR, name), "r", encoding="utf-8") as handle:
            return json.load(handle)
    except Exception:  # noqa: BLE001
        return None


def _write(name, payload):
    with open(os.path.join(DATA_DIR, name), "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
