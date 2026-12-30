"""Range-probe sampled scenes' resolved MP4s and record the outcome.

Sampling order: never-verified scenes first, then the oldest verification, so
the whole catalogue gets re-checked as the cron cycles.

Two kinds of failure, deliberately kept apart:
  - resolve failure (no host page yields a media URL): a hard miss — three
    hard misses and the scene leaves the live index.
  - probe failure (URL resolved but the CDN answered html/403/0 bytes — often
    a datacenter-IP block on CI runners): the scene stays, verified stays
    null, and the probe result is kept for the diag endpoint.
The verify summary ("unprobed") makes both visible. Stdlib only.
"""
import argparse
import datetime
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import resolvers  # noqa: E402
import util       # noqa: E402

TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(TOOLS_DIR)
DATA_DIR = os.path.join(ROOT, "data")
MAX_MISSES = 3
DEFAULT_SAMPLE = 20


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--sample", type=int, default=DEFAULT_SAMPLE)
    args = parser.parse_args()
    payload = _load("scenes.json") or {"scenes": []}
    scenes = payload.get("scenes") or []
    if not scenes:
        print("VERIFY skipped: empty catalogue")
        return
    candidates = sorted(
        scenes,
        key=lambda s: (
            0 if (s.get("verified") or {}).get("at") else 1,
            ((s.get("verified") or {}).get("at") or ""),
        ),
    )
    sample = candidates[: max(1, min(args.sample, len(candidates)))]

    results = util.pool_map_safe(lambda scene: _check_scene(scene), sample, workers=4)
    by_id = {}
    for scene, result in zip(sample, results):
        if isinstance(result, dict) and result.get("error"):
            by_id[scene.get("id")] = None  # probe crashed: leave the scene untouched
        else:
            by_id[scene.get("id")] = result

    now = _now()
    ok = misses = unprobed = hard = 0
    pruned, keep = [], []
    for scene in scenes:
        if scene.get("id") not in by_id:
            keep.append(scene)
            continue
        result = by_id[scene.get("id")]
        if result is None:
            keep.append(scene)
            continue
        if result.get("ok"):
            scene["verified"] = {
                "at": now,
                "status": result.get("status", 0),
                "mime": result.get("mime", ""),
                "bytes": result.get("bytes", 0),
            }
            scene["misses"] = 0
            scene.pop("probe", None)
            ok += 1
            keep.append(scene)
        elif result.get("resolved"):
            # Media URL exists but did not answer as video (CDN block / hiccup).
            unprobed += 1
            scene["probe"] = {
                "at": now,
                "status": result.get("status", 0),
                "mime": result.get("mime", ""),
            }
            keep.append(scene)
        else:
            hard += 1
            scene["misses"] = int(scene.get("misses") or 0) + 1
            misses += 1
            if scene["misses"] >= MAX_MISSES:
                pruned.append({"id": scene.get("id"), "slug": scene.get("slug"), "misses": scene["misses"]})
            else:
                keep.append(scene)
    payload["scenes"] = keep
    payload["count"] = len(keep)
    payload["generated"] = payload.get("generated") or now
    _write("scenes.json", payload)
    summary = {
        "at": now,
        "sampled": len(sample),
        "ok": ok,
        "unprobed": unprobed,
        "hard_misses": hard,
        "pruned": len(pruned),
        "pruned_examples": pruned[:10],
        "pass_rate": round(ok / max(1, ok + unprobed + hard), 3),
    }
    status = _load("status.json") or {}
    status["verify"] = summary
    status["published_scenes"] = len(keep)
    _write("status.json", status)
    print(json.dumps(summary))


def _check_scene(scene):
    resolved_any = False
    last = {"status": 0, "mime": "", "bytes": 0}
    for source in (scene.get("sources") or [])[:3]:
        url = resolvers.resolve(source)
        if not url:
            continue
        resolved_any = True
        cfg = resolvers.SOURCES.get(source.get("src")) or {}
        probed = resolvers.probe(url, cfg.get("referer"))
        last = {"status": probed.get("status", 0), "mime": probed.get("mime", ""), "bytes": probed.get("bytes", 0)}
        if probed.get("ok"):
            return {**last, "ok": True, "resolved": True}
    return {**last, "ok": False, "resolved": resolved_any}


def _now():
    return datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _load(name):
    try:
        with open(os.path.join(DATA_DIR, name), "r", encoding="utf-8") as handle:
            return json.load(handle)
    except Exception:  # noqa: BLE001
        return None


def _write(name, payload):
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(os.path.join(DATA_DIR, name), "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
