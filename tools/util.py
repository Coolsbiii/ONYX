"""Small shared helpers: durations, slugs, title normalisation, bounded thread pool."""
import re
import unicodedata
from concurrent.futures import ThreadPoolExecutor

# First group up to 3 digits: KVS tubes print 190:19 for 3h10 — the first field is minutes.
DURATION_RE = re.compile(r"(?<![\d:])(\d{1,3}):(\d{2})(?::(\d{2}))?(?![\d:])")
# '1h 2m', '42m 59s', '42m' — the Xm Ys form some tubes print.
MS_RE = re.compile(r"(?:(\d{1,2})\s*h\s*)?(\d{1,3})\s*m(?:\s*(\d{1,2})\s*s)?", re.I)
# Words that carry no identity between a host title and its copies elsewhere.
STOPWORDS = {
    "the", "a", "an", "and", "with", "of", "to", "in", "on", "for", "her", "his",
    "my", "me", "i", "is", "it", "that", "this", "gets", "get", "got", "by",
    "vs", "new", "really", "free", "hd", "video", "mp4", "xxx", "1080p", "720p",
    "porn", "sex", "full", "length", "latest", "watch", "online", "tube", "com",
    "porno", "movies", "movie",
}
POOL_WORKERS = 4


def parse_duration(text):
    """'33:58' or '1:05:21' -> seconds. 0 means couldn't read, never a real runtime."""
    found = DURATION_RE.search(text or "")
    if found:
        a, b, c = found.groups()
        if c is not None:
            return int(a) * 3600 + int(b) * 60 + int(c)
        return int(a) * 60 + int(b)
    ms = MS_RE.search(text or "")
    if ms and (ms.group(1) or ms.group(3)):
        return int(ms.group(1) or 0) * 3600 + int(ms.group(2) or 0) * 60 + int(ms.group(3) or 0)
    return 0


def duration_text(seconds):
    seconds = int(seconds or 0)
    h, rest = divmod(seconds, 3600)
    m, s = divmod(rest, 60)
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m}:{s:02d}"


def slugify(text):
    text = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def clean_title(text):
    """Collapse whitespace, strip control characters, cap the length."""
    text = re.sub(r"[\x00-\x1f\x7f]+", " ", str(text or ""))
    text = re.sub(r"\s+", " ", text).strip()
    return text[:180]


def title_tokens(text):
    """Lowercase words with generic tube noise removed, for matching only."""
    text = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode()
    text = text.lower().replace("\u2019", "'")
    words = re.findall(r"[a-z0-9']+", text)
    return [w for w in words if w not in STOPWORDS]


def name_tokens(name):
    """Tokens of one performer name or a title, no stopword stripping."""
    text = unicodedata.normalize("NFKD", name or "").encode("ascii", "ignore").decode()
    return re.findall(r"[a-z0-9]+", text.lower())


def similarity(a_tokens, b_tokens):
    """Jaccard, or containment (discounted) when one host retitles with extra words."""
    a, b = set(a_tokens), set(b_tokens)
    if not a or not b:
        return 0.0
    inter = len(a & b)
    if not inter:
        return 0.0
    jaccard = inter / len(a | b)
    contain = (inter / min(len(a), len(b))) * 0.9
    return max(jaccard, contain)


def pool_map(func, items, workers=POOL_WORKERS):
    """Ordered map over outside data with a fixed ceiling — results keep input order."""
    items = list(items)
    if not items:
        return []
    with ThreadPoolExecutor(max_workers=min(workers, len(items))) as pool:
        return list(pool.map(func, items))


def pool_map_safe(func, items, workers=POOL_WORKERS):
    """pool_map that turns one item's failure into {'error': ...} instead of killing the batch."""
    def call(item):
        try:
            return func(item)
        except Exception as err:  # noqa: BLE001 - one dead page is not a dead run
            return {"error": str(err), "item": item}

    return pool_map(call, items, workers)
