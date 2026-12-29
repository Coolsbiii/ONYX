# ONYX

Pure ebony. Full length. Always.

The definitive exclusive-ebony tube: every film in the collection is a full-length
(20:00+) scene of a roster star, streamed free through the ONYX proxy from a
verified free host. Obsidian-and-gold editorial front end, zero-build vanilla
ES modules, Node stdlib server, stdlib-only Python crawler on GitHub Actions.

## Run locally

```bash
node server.js            # http://127.0.0.1:8080  (PORT env overrides)
bash scripts/smoke.sh     # boots the server on :8099 and proves the API contract
```

No dependencies to install and no API keys anywhere — the catalogue is scraped
from public free hosts and committed in `data/`.

## Architecture

```
server.js          Node stdlib HTTP: SPA shell, API, Range stream proxy, thumb proxy,
                   placeholders, sitemap/robots, reports, /api/diag
config.js          every runtime knob in one block (floor, timeouts, host registry)
data/scenes.json   canonical catalogue (written by tools/run_all.py + tools/verify.py)
data/models.json   derived star stats (never hand-edited)
data/status.json   crawl + verify report (per-host, per-performer coverage)
data/sources.json  host registry (pt, ep, fpo) with priorities
data/crawl-state.json  run counter
public/            index.html + css/ + js/ (views, ui modules) + fonts/ + img/
tools/roster.txt   roster: `Name | alias1, alias2` per line
tools/run_all.py   crawl -> match -> merge -> write data/
tools/match.py     attribution, 20:00 floor, COMPILATION_RE, token-Jaccard dedupe
tools/verify.py    range-probes a sample, records verified, prunes twice-dead scenes
tools/resolvers.py Python twin of the server's player-URL extractors
tools/hosts/       listing helpers + one scraper per host (porntrex, eporner, fpo)
tools/check_data.py  schema/floor/dedupe assertions (CI)
scripts/smoke.sh   boot + curl matrix (CI)
.github/workflows/ catalog.yml (crawl+verify+commit+assert) and smoke.yml (every push)
```

## API

| Route | What it returns |
|---|---|
| `GET /api/scenes?page=&per=&q=&performer=&tag=&dur=20-30\|30-45\|45-60\|60-&sort=new\|long\|az` | paged card list |
| `GET /api/scene/:slug` | full scene + `sources[]` + `related[10]` |
| `GET /api/models?letter=&q=` / `GET /api/model/:slug?page=` | star list / profile + paged scenes |
| `GET /api/tags` · `GET /api/random` · `GET /api/stats` · `GET /api/diag` | support endpoints |
| `GET /api/stream/:idOrSlug` | Range proxy → 206 `video/mp4`, fails over across sources; `?probe=1` returns JSON status |
| `GET /api/thumb/:id` | whitelisted thumbnail proxy, 302 to `/api/ph/:id.svg` placeholder on failure |
| `POST /api/report` | `{id, source, note}` → 202, logged |
| `GET /sitemap.xml` · `GET /robots.txt` | generated from data |

## Adding a star

Add one line to `tools/roster.txt` (`Name | aliases, comma separated`), commit,
push. `catalog.yml` runs on pushes touching `tools/**`, crawls the roster,
merges into `data/` (never wipes earlier finds) and commits. Every real,
verifiable adult performer only — all performers on ONYX are 18+.

## How the catalogue stays honest

- Floor: `FULL_LENGTH_S = 1200` s in `tools/match.py`, mirroring `RUNTIME_FLOOR`
  in `config.js`. Scenes below 20:00 never reach the index.
- Compilations are rejected by `COMPILATION_RE` at match time and re-checked in
  `tools/check_data.py`.
- Attribution: a host copy only counts when the title or page URL names a roster
  star (name or alias, token window match).
- Dedupe: clusters merge when title-token similarity ≥ 0.82 and runtimes are
  within ±5 s (same rules as FreakMobMedia's matcher). Merge across runs keeps
  ids, slugs and `addedAt` stable.
- `verify.py` probes never-verified scenes first, then the oldest — two
  consecutive misses on every source and the scene leaves the live index.

## CI

- `catalog.yml` — push on `tools/**` + every 8 h + manual. Crawl → verify sample
  → commit `data/` → assertions → smoke. `timeout-minutes: 25`.
- `smoke.yml` — every push to main (including the bot's data commits): data
  assertions + boot the server + curl matrix (probe a verified stream, random,
  sitemap, shell on every route, 404).
