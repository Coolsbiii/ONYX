"""Catalog run: roster -> free-host searches -> canonical data/ (scenes, models, status).

Merges into the existing data/scenes.json (never wipes scenes an earlier run found),
keeps ids/slugs/addedAt stable, writes data/models.json (derived, never hand-edited)
and data/status.json (per-host notes + per-performer coverage). Stdlib only.
"""
import datetime
import hashlib
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import match    # noqa: E402
import util     # noqa: E402
from hosts import scrape  # noqa: E402

TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(TOOLS_DIR)
DATA_DIR = os.path.join(ROOT, "data")
MAX_SCENES = 4000


def main():
    now = _now()
    roster = load_roster()
    existing = (_load("scenes.json") or {}).get("scenes") or []
    entries, host_notes = scrape(roster, workers=4)
    fresh, dropped = match.build(entries, roster)
    scenes, added = merge(existing, fresh, now)
    scenes.sort(key=lambda s: (s.get("addedAt") or "", s.get("id") or ""), reverse=True)
    scenes = scenes[:MAX_SCENES]

    names = {r["slug"]: r["name"] for r in roster}
    models = build_models(scenes, names)
    write_json("scenes.json", {
        "generated": now,
        "floorSeconds": match.FULL_LENGTH_S,
        "count": len(scenes),
        "scenes": scenes,
    })
    write_json("models.json", {"generated": now, "models": models})

    status = {
        "generated": now,
        "roster": {
            "total": len(roster),
            "covered": len(models),
            "coverage": coverage(roster, scenes),
        },
        "hosts": host_notes,
        "raw_entries": len(entries),
        "dropped": dropped,
        "fresh_clusters": len(fresh),
        "added_this_run": added,
        "published_scenes": len(scenes),
        "scenes_size_bytes": os.path.getsize(os.path.join(DATA_DIR, "scenes.json")),
        "sample": [
            {"id": s["id"], "slug": s["slug"], "runtime": s["runtime"],
             "sources": [x["src"] for x in s["sources"]]}
            for s in scenes[:8]
        ],
    }
    previous = _load("status.json") or {}
    if "verify" in previous:
        status["verify"] = previous["verify"]  # kept until verify.py refreshes it
    write_json("status.json", status)
    bump_state(now)
    print(json.dumps({k: status[k] for k in (
        "generated", "raw_entries", "dropped", "fresh_clusters", "added_this_run", "published_scenes",
    )}))


def load_roster():
    path = os.path.join(TOOLS_DIR, "roster.txt")
    rows, seen = [], set()
    with open(path, encoding="utf-8") as handle:
        for raw in handle:
            line = raw.strip()
            if not line or line.startswith("#"):
                continue
            name, _, alias_part = line.partition("|")
            name = name.strip()
            slug = util.slugify(name)
            if not name or not slug or slug in seen:
                continue
            seen.add(slug)
            aliases = [a.strip() for a in alias_part.split(",") if a.strip()]
            rows.append({"slug": slug, "name": name, "aliases": aliases})
    return rows


def merge(existing, fresh, now):
    """Fold fresh clusters into the existing catalogue by similarity; keep identity stable."""
    kept = {}
    for scene in existing:
        if isinstance(scene, dict) and scene.get("id"):
            kept[scene["id"]] = scene
    index = {}
    for scene in kept.values():
        toks = frozenset(util.title_tokens(scene.get("title", "")))
        index.setdefault(int(scene.get("runtime") or 0), []).append((scene, toks))
    taken_slugs = {s.get("slug") for s in kept.values() if s.get("slug")}
    added = 0
    for scene in fresh:
        toks = frozenset(util.title_tokens(scene.get("title", "")))
        found = None
        for d in range(int(scene["runtime"]) - match.DUR_TOLERANCE_S,
                       int(scene["runtime"]) + match.DUR_TOLERANCE_S + 1):
            for other, other_toks in index.get(d, ()):
                if util.similarity(toks, other_toks) < match.TITLE_OK:
                    continue
                if not (set(scene["performers"]) & set(other.get("performers") or [])):
                    continue
                found = other
                break
            if found is not None:
                break
        if found is not None:
            have = {(s.get("src"), s.get("page")) for s in found.get("sources") or []}
            grew = False
            for source in scene["sources"]:
                key = (source.get("src"), source.get("page"))
                if key not in have:
                    found.setdefault("sources", []).append(source)
                    have.add(key)
                    grew = True
            if grew:
                found["sources"] = sort_sources(found["sources"])
            if not found.get("thumb") and scene.get("thumb"):
                found["thumb"] = scene["thumb"]
            if len(scene.get("performers") or []) > len(found.get("performers") or []):
                found["performers"] = scene["performers"]
            if not found.get("date") and scene.get("date"):
                found["date"] = scene["date"]
            continue
        sid = scene["id"]
        if sid in kept:
            sid = hashlib.sha1((scene["title"] + ":" + str(scene["runtime"])).encode()).hexdigest()[:12]
        scene["id"] = sid
        base = scene.get("slug") or "scene"
        slug, n = base, 1
        while slug in taken_slugs:
            n += 1
            slug = f"{base[:66]}-{n}"
        scene["slug"] = slug
        taken_slugs.add(slug)
        scene["addedAt"] = now
        scene.setdefault("verified", None)
        scene.setdefault("misses", 0)
        kept[sid] = scene
        index.setdefault(int(scene["runtime"]), []).append((scene, toks))
        added += 1
    return list(kept.values()), added


def sort_sources(sources):
    """One source per host (best dur), best host first — mirrors server.js priority."""
    best = {}
    for s in sources or []:
        if not isinstance(s, dict) or s.get("src") not in match.HOST_RANK:
            continue
        cur = best.get(s["src"])
        if cur is None or int(s.get("dur") or 0) > int(cur.get("dur") or 0):
            best[s["src"]] = s
    return [best[src] for src in sorted(best, key=lambda x: match.HOST_RANK.get(x, 9))]


def build_models(scenes, names):
    counts = {}
    for scene in scenes:
        runtime = int(scene.get("runtime") or 0)
        for slug in scene.get("performers") or []:
            entry = counts.get(slug) or {
                "slug": slug,
                "name": names.get(slug) or slug.replace("-", " ").title(),
                "count": 0,
                "minutes": 0,
                "thumb": "",
            }
            entry["count"] += 1
            entry["minutes"] += round(runtime / 60)
            if not entry["thumb"] and scene.get("thumb"):
                entry["thumb"] = scene["thumb"]
            counts[slug] = entry
    return sorted(counts.values(), key=lambda m: (-m["count"], m["name"]))


def coverage(roster, scenes):
    counts = {}
    for scene in scenes:
        for slug in scene.get("performers") or []:
            counts[slug] = counts.get(slug, 0) + 1
    rows = [{"slug": who["slug"], "name": who["name"], "scenes": counts.get(who["slug"], 0)} for who in roster]
    rows.sort(key=lambda r: (-r["scenes"], r["name"]))
    return rows


def bump_state(now):
    state = _load("crawl-state.json") or {}
    state["lastRunAt"] = now
    state["runs"] = int(state.get("runs") or 0) + 1
    write_json("crawl-state.json", state)


def _now():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _load(name):
    try:
        with open(os.path.join(DATA_DIR, name), "r", encoding="utf-8") as handle:
            return json.load(handle)
    except Exception:  # noqa: BLE001 - a missing file is the normal first run
        return None


def write_json(name, payload):
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(os.path.join(DATA_DIR, name), "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
