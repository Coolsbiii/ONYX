"""Turn raw host entries into canonical ONYX scenes: roster attribution, the
20:00 floor, the compilation filter and cross-host dedupe (title-token Jaccard
+ runtime ± 5 s) — the same rules as FreakMobMedia's matcher.

A source only counts when the free copy itself is full length and the title
(or its page URL) carries the roster name or one of its aliases. Broken input
produces nothing: a zero runtime fails the floor, an unreadable title fails
no_title, an unattributed entry is dropped.
"""
import hashlib
import re

import util

FULL_LENGTH_S = 20 * 60  # Olivia's floor: full length only; mirrors server.js RUNTIME_FLOOR
DUR_TOLERANCE_S = 5      # same file, same seconds
TITLE_OK = 0.82          # token similarity to merge two host copies of one scene
COMPILATION_RE = re.compile(
    r"\b(compilations?|best[ -]of|vol\.?\s*\d+|mega[ -]?mix|mix|collections?|episodes?|part\s*\d+|#\d+)\b",
    re.I,
)
# KVS hosts first: their flashvars mp4s answer 206 from Cloud Run; eporner's
# dload redirect can bounce to /login for some videos, so it is the fallback.
HOST_RANK = {"pt": 0, "fpo": 1, "ep": 2}
MAX_TAGS = 10
TAG_RULES = (
    ("anal", r"\banal\b"),
    ("bbc", r"\bbbc\b|\bbig black (?:cock|dick)\b"),
    ("interracial", r"\binterracial\b"),
    ("big ass", r"\bbig ass\b|\bbig butt\b|\bpawg\b|\bphat ass\b|\bbubble butt\b|\bthick\b|\bthicc\b"),
    ("lesbian", r"\blesbians?\b"),
    ("pov", r"\bpov\b|\bpoint of view\b"),
    ("squirt", r"\bsquirt(?:ing)?\b"),
    ("creampie", r"\bcreampie\b|\bcream pie\b"),
    ("doggystyle", r"\bdoggy(?:style)?\b|\bfrom behind\b"),
    ("threesome", r"\bthreesome\b|\b3some\b|\bthree[ -]?way\b"),
    ("deepthroat", r"\bdeep ?throat\b"),
    ("toys", r"\btoys?\b|\bdildo\b|\bvibrator\b"),
    ("lingerie", r"\blingerie\b|\bstockings\b|\bpantyhose\b"),
    ("outdoor", r"\boutdoor\b|\bbeach\b|\bpool\b"),
    ("massage", r"\bmassage\b"),
    ("amateur", r"\bamateur"),
    ("hardcore", r"\bhardcore\b"),
)


def build(entries, roster):
    """(scenes, dropped) — canonical scenes from raw host entries."""
    roster_order = {r["slug"]: i for i, r in enumerate(roster)}
    clusters = []
    by_dur = {}
    dropped = {"floor": 0, "compilation": 0, "unattributed": 0, "no_title": 0}
    by_src = {}
    samples = {"floor": [], "unattributed": []}

    def drop(reason, entry, src):
        dropped[reason] += 1
        bucket = by_src.setdefault(src, {})
        bucket[reason] = bucket.get(reason, 0) + 1
        if reason in samples and len(samples[reason]) < 6:
            samples[reason].append({
                "src": src,
                "title": str(entry.get("title", ""))[:60],
                "dur": int(entry.get("dur") or 0),
            })

    for entry in entries or []:
        if not isinstance(entry, dict):
            continue
        src = str(entry.get("src") or "?")
        title = util.clean_title(entry.get("title", ""))
        dur = int(entry.get("dur") or 0)
        if dur < FULL_LENGTH_S:
            drop("floor", entry, src)
            continue
        if COMPILATION_RE.search(title):
            drop("compilation", entry, src)
            continue
        tokens = frozenset(util.title_tokens(title))
        if not tokens:
            drop("no_title", entry, src)
            continue
        who = attribute(entry, roster)
        if not who:
            drop("unattributed", entry, src)
            continue
        placed = None
        for d in range(dur - DUR_TOLERANCE_S, dur + DUR_TOLERANCE_S + 1):
            for cluster in by_dur.get(d, ()):
                if util.similarity(tokens, cluster["tokens"]) >= TITLE_OK:
                    placed = cluster
                    break
            if placed is not None:
                break
        if placed is None:
            placed = {"tokens": set(tokens), "dur": dur, "members": [], "performers": set(), "dates": set()}
            clusters.append(placed)
            by_dur.setdefault(dur, []).append(placed)
        placed["members"].append(entry)
        placed["performers"].add(who["slug"])
        if entry.get("date"):
            placed["dates"].add(str(entry["date"])[:10])
    scenes = []
    for cluster in clusters:
        scene = to_scene(cluster, roster_order)
        if scene:
            scenes.append(scene)
    dropped["by_src"] = by_src
    dropped["samples"] = samples
    return scenes, dropped


def attribute(entry, roster):
    """The roster row named by the entry's title or page URL, or None."""
    hay = util.name_tokens(str(entry.get("title", "")) + " " + str(entry.get("page", "")))
    if not hay:
        return None
    for who in roster:
        candidates = [who.get("name", "")] + list(who.get("aliases", []))
        for candidate in candidates:
            toks = util.name_tokens(candidate)
            if not toks:
                continue
            if len(toks) == 1:
                if len(toks[0]) >= 4 and toks[0] in hay:
                    return who
            elif _contains(hay, toks):
                return who
    return None


def _contains(hay, needle):
    n = len(needle)
    for i in range(0, len(hay) - n + 1):
        if hay[i:i + n] == needle:
            return True
    return False


def to_scene(cluster, roster_order):
    members = cluster["members"]
    best = _best_member(members)
    if not best:
        return None
    title = util.clean_title(best.get("title") or "")
    if not title:
        return None
    runtime = _pick_runtime(members)
    if runtime < FULL_LENGTH_S:
        return None
    performers = sorted(cluster["performers"], key=lambda s: roster_order.get(s, 999))
    sources = _sources(members)
    if not sources:
        return None
    slug = util.slugify(title)[:72].strip("-")
    if not slug:
        slug = "-".join(performers[:2]) or "scene"
    key = "|".join(sorted(cluster["tokens"])) or util.slugify(title)
    sid = hashlib.sha1(key.encode("utf-8")).hexdigest()[:12]
    return {
        "id": sid,
        "slug": slug,
        "title": title,
        "performers": performers,
        "runtime": runtime,
        "date": max(cluster["dates"]) if cluster["dates"] else "",
        "studio": "",
        "tags": _tags(title),
        "thumb": _pick_thumb(members),
        "addedAt": "",
        "verified": None,
        "misses": 0,
        "sources": sources,
    }


def _best_member(members):
    """Prefer the clean API title (eporner), then the richest title."""
    def key(entry):
        return (
            1 if entry.get("src") == "ep" else 0,
            len(util.title_tokens(entry.get("title", ""))),
            len(str(entry.get("title", ""))),
        )
    return max(members, key=key)


def _pick_runtime(members):
    durs = [int(m.get("dur") or 0) for m in members if int(m.get("dur") or 0) >= FULL_LENGTH_S]
    if not durs:
        return 0
    counts = {}
    for d in durs:
        counts[d] = counts.get(d, 0) + 1
    return sorted(counts.items(), key=lambda kv: (-kv[1], -kv[0]))[0][0]


def _sources(members):
    best = {}
    for m in members:
        src = m.get("src")
        if src not in HOST_RANK:
            continue
        cur = best.get(src)
        if cur is None or int(m.get("dur") or 0) > int(cur.get("dur") or 0):
            best[src] = m
    out = []
    for src in sorted(best, key=lambda s: HOST_RANK.get(s, 9)):
        m = best[src]
        out.append({
            "src": src,
            "id": str(m.get("vid") or ""),
            "page": str(m.get("page") or ""),
            "embed": str(m.get("embed") or ""),
            "dur": int(m.get("dur") or 0),
            "quality": "",
        })
    return out


def _pick_thumb(members):
    for src in ("ep", "pt", "fpo"):
        for m in members:
            if m.get("src") == src and m.get("thumb"):
                return str(m["thumb"])
    return ""


def _tags(title):
    tags = ["ebony"]
    low = title.lower()
    for name, pattern in TAG_RULES:
        if len(tags) >= MAX_TAGS:
            break
        if re.search(pattern, low) and name not in tags:
            tags.append(name)
    return tags
