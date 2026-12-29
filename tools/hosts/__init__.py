"""Host registry for ONYX's first-party scraping.

Every host module exposes `search(names)` where names is a list of roster rows
({slug, name, aliases}); it returns a flat list of entries:
  {src, host, vid, title, dur, page, embed, thumb, date}
The caller (match.py) does attribution, the runtime floor and dedupe.
"""
import time

from . import eporner, fpo, porntrex

HOSTS = (
    ("pt", "PornTrex", porntrex),
    ("ep", "Eporner", eporner),
    ("fpo", "FPO.XXX", fpo),
)


def scrape(names, workers=4):
    entries, notes = [], {}
    for src, host_name, module in HOSTS:
        started = time.time()
        try:
            got = module.search(names, workers=workers)
        except Exception as err:  # noqa: BLE001 - a dead host is a note, not a crash
            notes[src] = {"host": host_name, "error": str(err), "entries": 0,
                          "seconds": round(time.time() - started, 1)}
            continue
        for entry in got:
            entry["src"] = src
            entry["host"] = host_name
        entries.extend(got)
        notes[src] = {"host": host_name, "entries": len(got),
                      "seconds": round(time.time() - started, 1)}
    return entries, notes
