#!/usr/bin/env bash
# Boot the server and prove the API contract against it. Fails red on anything.
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${PORT:-8099}"
export PORT
BASE="http://127.0.0.1:${PORT}"
node server.js > server.log 2>&1 &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT
ready=0
for _ in $(seq 1 30); do
  if curl -fsS "$BASE/api/stats" -o /dev/null 2>/dev/null; then ready=1; break; fi
  sleep 0.4
done
if [ "$ready" != "1" ]; then
  cat server.log
  echo "server did not come up"
  exit 1
fi
grep -q "\[onyx\] listening" server.log
node --check server.js
curl -fsS -o /dev/null "$BASE/"
curl -fsS -o /dev/null "$BASE/scenes"
curl -fsS -o /dev/null "$BASE/stars"
curl -fsS "$BASE/api/scenes" -o /tmp/onyx_scenes.json
curl -fsS "$BASE/api/models" -o /tmp/onyx_models.json
curl -fsS "$BASE/api/tags" -o /tmp/onyx_tags.json
BASE="$BASE" python3 - <<'PY'
import json, os, urllib.request, urllib.error, xml.etree.ElementTree as ET

base = os.environ["BASE"]
min_total = int(os.environ.get("MIN_SCENES", "100"))

def get_json(path, timeout=60):
    with urllib.request.urlopen(base + path, timeout=timeout) as res:
        return json.load(res)

listing = json.load(open("/tmp/onyx_scenes.json"))
assert listing["total"] >= min_total, f"scenes total {listing['total']} < {min_total}"
assert listing["scenes"], "no scenes on page 1"
first = listing["scenes"][0]
assert first["slug"] and first["thumb"].startswith("/api/thumb/")

models = json.load(open("/tmp/onyx_models.json"))["models"]
assert models, "models empty"

scene = get_json(f"/api/scene/{first['slug']}")
assert scene["scene"]["slug"] == first["slug"]
assert scene["scene"]["sources"], "no sources"
assert len(scene["related"]) == 10, f"related is {len(scene['related'])}"

candidates = []
for card in listing["scenes"][:40]:
    probe_scene = get_json(f"/api/scene/{card['slug']}")["scene"]
    verified = probe_scene.get("verified") or {}
    srcs = [s.get("src") for s in probe_scene.get("sources", [])]
    if 200 <= int(verified.get("status") or 0) < 300:
        rank = 0
    elif any(s != "ep" for s in srcs):
        rank = 1
    else:
        rank = 2
    candidates.append((rank, probe_scene))
candidates.sort(key=lambda item: item[0])
probe = None
for _, candidate in candidates[:5]:
    got = get_json(f"/api/stream/{candidate['id']}?probe=1", timeout=90)
    if got.get("ok"):
        probe = got
        break
assert probe is not None, "no sampled scene probed ok"
assert str(probe.get("mime", "")).startswith("video/"), f"mime: {probe}"

rand = get_json("/api/random")
assert rand.get("slug"), "random failed"

stats = get_json("/api/stats")
assert stats["scenes"] == listing["total"], "stats mismatch"
diag = get_json("/api/diag")
assert diag.get("ok") is True

with urllib.request.urlopen(base + "/sitemap.xml", timeout=20) as res:
    ET.fromstring(res.read())

for path in ("/", "/scenes", "/stars", "/tags", f"/watch/{first['slug']}", "/2257", "/dmca"):
    with urllib.request.urlopen(base + path, timeout=20) as res:
        assert res.status == 200, (path, res.status)
        body = res.read().decode("utf-8", "replace")
        assert "ONYX" in body, f"{path} is not the shell"

try:
    urllib.request.urlopen(base + "/definitely-not-a-page", timeout=20)
    raise AssertionError("unknown path returned 200")
except urllib.error.HTTPError as err:
    assert err.code == 404, err.code

print("SMOKE OK", listing["total"], "scenes | probe", probe["status"], probe["mime"], probe.get("src", ""))
PY
