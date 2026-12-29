"""Assertions over data/*.json before the site may ship. Fails red on anything."""
import json
import os
import re
import sys

TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(TOOLS_DIR)
FLOOR = 20 * 60
KNOWN_SRC = {"pt", "ep", "fpo"}
COMPILATION_RE = re.compile(
    r"\b(compilations?|best[ -]of|vol\.?\s*\d+|mega[ -]?mix|mix|collections?|episodes?|part\s*\d+|#\d+)\b",
    re.I,
)


def main():
    scenes_payload = _load("scenes.json")
    scenes = scenes_payload.get("scenes")
    if not isinstance(scenes, list):
        raise SystemExit("CHECK FAIL: data/scenes.json missing or malformed")
    min_total = int(os.environ.get("MIN_SCENES", "100"))
    if len(scenes) < min_total:
        raise SystemExit(f"CHECK FAIL: catalogue too small ({len(scenes)} < {min_total})")

    ids, slugs = set(), set()
    performers = set()
    for scene in scenes:
        if not isinstance(scene, dict):
            raise SystemExit("CHECK FAIL: non-object scene")
        sid, slug, title = scene.get("id"), scene.get("slug"), scene.get("title")
        if not sid or not slug or not title:
            raise SystemExit(f"CHECK FAIL: scene missing id/slug/title: {scene!r:.120}")
        if sid in ids:
            raise SystemExit(f"CHECK FAIL: duplicate id {sid}")
        if slug in slugs:
            raise SystemExit(f"CHECK FAIL: duplicate slug {slug}")
        ids.add(sid)
        slugs.add(slug)
        runtime = int(scene.get("runtime") or 0)
        if runtime < FLOOR:
            raise SystemExit(f"CHECK FAIL: under floor: {slug} ({runtime}s)")
        if COMPILATION_RE.search(title):
            raise SystemExit(f"CHECK FAIL: compilation slipped in: {slug} ({title})")
        sources = scene.get("sources") or []
        if not sources:
            raise SystemExit(f"CHECK FAIL: no sources: {slug}")
        for src in sources:
            if src.get("src") not in KNOWN_SRC or not (src.get("page") or src.get("embed")):
                raise SystemExit(f"CHECK FAIL: bad source on {slug}: {src!r:.120}")
        perf = scene.get("performers") or []
        if not perf:
            raise SystemExit(f"CHECK FAIL: no performers: {slug}")
        performers.update(perf)

    models_payload = _load("models.json")
    models = (models_payload or {}).get("models") or []
    if not models:
        raise SystemExit("CHECK FAIL: data/models.json empty")
    model_slugs = {m.get("slug") for m in models}
    if model_slugs != performers:
        missing = sorted(performers - model_slugs)[:5]
        extra = sorted(model_slugs - performers)[:5]
        raise SystemExit(f"CHECK FAIL: models/scenes performer mismatch missing={missing} extra={extra}")

    status = _load("status.json") or {}
    print(json.dumps({
        "check": "ok",
        "scenes": len(scenes),
        "models": len(models),
        "updated": scenes_payload.get("generated", ""),
        "crawl_hosts": list((status.get("hosts") or {}).keys()),
    }))


def _load(name):
    path = os.path.join(ROOT, "data", name)
    try:
        with open(path, "r", encoding="utf-8") as handle:
            return json.load(handle)
    except Exception as err:  # noqa: BLE001
        print(f"cannot read {name}: {err}")
        return None


if __name__ == "__main__":
    main()
