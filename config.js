'use strict';
// Every runtime knob lives here. Values tied to the host sites or to tools/
// carry a comment naming what they depend on so the two sides cannot drift.

module.exports = {
  PORT: Number(process.env.PORT) || 8080, // Cloud Run / FreeMilk inject $PORT
  HOST: '0.0.0.0',

  // Floor: mirror of tools/match.py FULL_LENGTH_S — every published scene is 20:00+.
  RUNTIME_FLOOR: 1200,
  PAGE_SIZE: 48,
  MAX_PER: 60,

  FETCH_TIMEOUT_MS: 8000,
  // /api/stream?probe=1 must answer inside the preview edge's request timeout:
  // short per-step timeouts plus a hard budget on the whole probe.
  PROBE_TIMEOUT_MS: 4000,
  PROBE_BUDGET_MS: 14000,
  RESOLVE_TTL_MS: 10 * 60 * 1000, // host player URLs expire/sign; re-resolve after this
  MAX_UPSTREAM_BYTES: 256 * 1024, // watch pages are ~100-250 KB; cap beats a hang
  MAX_REDIRECTS: 4,
  MAX_CONCURRENT_STREAMS: 8, // 512 MiB container: 8 pipes keeps RAM bounded
  MAX_WAITERS: 24,

  THUMB_CACHE_DIR: '/tmp/onyx-thumbs',
  THUMB_TTL_MS: 7 * 24 * 60 * 60 * 1000,
  THUMB_MAX_BYTES: 5 * 1024 * 1024,

  UA: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',

  // `src` keys match tools/run_all.py HOSTS. referer is what the tube checks on
  // its own pages/CDN; kind picks the player-URL extractor.
  SOURCES: {
    pt: { name: 'PornTrex', referer: 'https://www.porntrex.com/', kind: 'kvs' },
    ep: { name: 'Eporner', referer: 'https://www.eporner.com/', kind: 'ep' },
    fpo: { name: 'FPO.XXX', referer: 'https://www.fpo.xxx/', kind: 'kvs' },
  },

  // Thumbnails are proxied only from the hosts' own CDNs.
  THUMB_HOST_RE: /(^|\.)(cdntrex\.com|eporner\.com|fpo\.xxx|porntrex\.com|fullporner\.com)$/i,

  CONTACT_EMAIL: 'dmca@onyx.example', // shown on /dmca, /2257, /contact
};
