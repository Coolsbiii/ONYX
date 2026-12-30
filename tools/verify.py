"""Probe sampled scenes through the real server code path.

Spawns `node server.js` on a loopback port and calls /api/stream/<id>?probe=1
for a sample of scenes (never-verified first, then oldest verification). The
server resolves each stored source and range-probes the media; only a video/*
answer is recorded as `verified`.

Pruning is conservative: only a scene whose sources cannot be resolved at all
("last": null — no source answered with video) counts a miss, three misses and
it leaves the live index. A media probe that returns html/403 (a CDN blocking
CI runner IPs) marks the scene unprobed instead. Stdlib only.
"""
import argparse
import datetime
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import util  # noqa: E402

TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(TOOLS_DIR)
DATA_DIR = os.path.join(ROOT, "data")
PORT = int(os.environ.get("VERIFY_PORT", "8098"))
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
    server = _start_server()
    try:
        base = f"http://127.0.0.1:{PORT}"
        pairs = util.pool_map_safe(
            lambda scene: {"id": scene["id"], "result": _probe(base, scene["id"])},
            sample, workers=4,
        )
    finally:
        _stop_server(server)
    results = {}
    for pair in pairs:
        if isinstance(pair, dict) and pair.get("id"):
            results[pair["id"]] = pair.get("result") or {}

    now = _now()
    ok = unprobed = hard = 0
    pruned, keep = [], []
    for scene in scenes:
        result = results.get(scene.get("id"))
        if result is None:
            keep.append(scene)
            continue
        if result.get("ok"):
            scene["verified"] = {
                "at": now,
                "status": int(result.get("status") or 0),
                "mime": str(result.get("mime") or ""),
                "bytes": int(result.get("bytes") or 0),
            }
            scene["misses"] = 0
            scene.pop("probe", None)
            ok += 1
            keep.append(scene)
        elif result.get("last"):
            unprobed += 1
            scene["probe"] = {
                "at": now,
                "status": int((result.get("last") or {}).get("status") or 0),
                "mime": str((result.get("last") or {}).get("mime") or ""),
            }
            keep.append(scene)
        else:
            hard += 1
            scene["misses"] = int(scene.get("misses") or 0) + 1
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


def _start_server():
    env = dict(os.environ)
    env["PORT"] = str(PORT)
    log = open(os.path.join(ROOT, "verify-server.log"), "wb")
    proc = subprocess.Popen(["node", "server.js"], cwd=ROOT, env=env, stdout=log, stderr=subprocess.STDOUT)
    for _ in range(60):
        if proc.poll() is not None:
            raise SystemExit("verify: server exited before it came up (see verify-server.log)")
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/api/stats", timeout=2) as res:
                if res.status == 200:
                    return proc
        except Exception:  # noqa: BLE001 - not up yet
            time.sleep(0.4)
    raise SystemExit("verify: server did not start in time")


def _stop_server(proc):
    try:
        proc.terminate()
        proc.wait(timeout=5)
    except Exception:  # noqa: BLE001 - best-effort teardown
        try:
            proc.kill()
        except Exception:  # noqa: BLE001
            pass


def _probe(base, scene_id):
    url = f"{base}/api/stream/{scene_id}?probe=1"
    try:
        with urllib.request.urlopen(url, timeout=90) as res:
            return json.load(res)
    except urllib.error.HTTPError as err:
        try:
            return json.load(err)
        except Exception:  # noqa: BLE001
            return {"ok": False, "last": {"status": 0, "mime": ""}}
    except Exception:  # noqa: BLE001 - a timed-out probe leaves the scene untouched
        return {"ok": False, "last": {"status": 0, "mime": ""}}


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
