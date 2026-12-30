'use strict';
// ONYX — pure ebony, full length, always.
// Node stdlib only: serves the static SPA, the catalogue API over data/*.json,
// /api/stream (server-side resolve of each free host's player URL + Range
// proxy with failover) and /api/thumb (whitelisted thumbnail proxy with an
// on-brand SVG placeholder — a broken image never reaches the page).

const http = require('node:http');
const dns = require('node:dns');
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');

const C = require('./config.js');

// Cloud Run resolves AAAA first; some tube CDNs stall on IPv6 from Google egress.
dns.setDefaultResultOrder('ipv4first');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const SCENES_FILE = path.join(DATA_DIR, 'scenes.json');
const MODELS_FILE = path.join(DATA_DIR, 'models.json');
const STATUS_FILE = path.join(DATA_DIR, 'status.json');
const REPORTS_FILE = '/tmp/onyx-reports.jsonl';
const MAX_REPORT_BYTES = 4096;
const MAX_QUERY_CHARS = 80;

/* ------------------------------- helpers ------------------------------- */

function slugify(text) {
  return String(text == null ? '' : text)
    .normalize('NFKD')
    .replace(/[^\x20-\x7e]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function formatDur(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

function prettifyName(slug) {
  return String(slug || '')
    .split('-')
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

function clampInt(value, lo, hi, dflt) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return dflt;
  return Math.min(hi, Math.max(lo, n));
}

function str(value, max) {
  return String(value == null ? '' : value).slice(0, max);
}

/* ------------------------------ catalogue ------------------------------ */

function emptyCatalogue() {
  return {
    scenes: [], bySlug: new Map(), byId: new Map(),
    models: [], modelBySlug: new Map(),
    tags: [], tagScenes: new Map(), performerScenes: new Map(),
    generated: '', error: 'catalogue not loaded',
  };
}

function loadModelNames() {
  try {
    const parsed = JSON.parse(fs.readFileSync(MODELS_FILE, 'utf8'));
    const names = new Map();
    for (const m of parsed.models || []) {
      if (m && m.slug && m.name) names.set(slugify(m.slug), str(m.name, 80));
    }
    return names;
  } catch {
    return new Map();
  }
}

function loadCrawlStatus() {
  try {
    return JSON.parse(fs.readFileSync(STATUS_FILE, 'utf8'));
  } catch {
    return { note: 'no crawl report yet' };
  }
}

function loadCatalogue() {
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(SCENES_FILE, 'utf8'));
  } catch (err) {
    console.warn(`[catalogue] data/scenes.json not usable: ${err.message}`);
    return emptyCatalogue();
  }
  const names = loadModelNames();
  const scenes = [];
  const bySlug = new Map();
  const byId = new Map();
  const performerScenes = new Map();
  const tagScenes = new Map();
  const modelCounts = new Map();
  const tagCounts = new Map();

  for (const raw of Array.isArray(parsed.scenes) ? parsed.scenes : []) {
    if (!raw || typeof raw !== 'object' || !raw.title || !raw.id) continue;
    const runtime = Math.round(Number(raw.runtime) || 0);
    if (runtime < C.RUNTIME_FLOOR) continue; // floor is the product promise; drop quietly
    const sources = (Array.isArray(raw.sources) ? raw.sources : [])
      .filter((s) => s && s.src && C.SOURCES[s.src] && (s.page || s.embed))
      .map((s) => ({
        src: s.src,
        id: str(s.id, 64),
        page: str(s.page, 500),
        embed: str(s.embed, 500),
        dur: Math.round(Number(s.dur) || runtime),
      }));
    if (!sources.length) continue;
    const id = str(raw.id, 32);
    if (byId.has(id)) continue;
    let slug = slugify(raw.slug || raw.title) || `scene-${id}`;
    if (bySlug.has(slug)) slug = `${slug}-${id}`;
    const performers = (Array.isArray(raw.performers) ? raw.performers : [])
      .map((p) => slugify(p))
      .filter(Boolean)
      .map((ps) => ({ slug: ps, name: names.get(ps) || prettifyName(ps) }));
    const scene = {
      id,
      slug,
      title: str(raw.title, 200),
      performers,
      runtime,
      durText: formatDur(runtime),
      date: str(raw.date, 10),
      studio: str(raw.studio, 80),
      tags: (Array.isArray(raw.tags) ? raw.tags : [])
        .map((t) => str(t, 40).trim().toLowerCase())
        .filter(Boolean)
        .slice(0, 24),
      thumb: str(raw.thumb, 500),
      addedAt: str(raw.addedAt, 24),
      verified: raw.verified && typeof raw.verified === 'object'
        ? {
          at: str(raw.verified.at, 24),
          status: Number(raw.verified.status) || 0,
          mime: str(raw.verified.mime, 60),
          bytes: Number(raw.verified.bytes) || 0,
        }
        : null,
      sources,
      srcName: C.SOURCES[sources[0].src].name,
    };
    scenes.push(scene);
    bySlug.set(slug, scene);
    byId.set(id, scene);
    for (const p of scene.performers) {
      if (!performerScenes.has(p.slug)) performerScenes.set(p.slug, []);
      performerScenes.get(p.slug).push(scene);
      const entry = modelCounts.get(p.slug) || { slug: p.slug, name: p.name, count: 0, minutes: 0, thumb: '' };
      entry.count += 1;
      entry.minutes += Math.round(runtime / 60);
      if (!entry.thumb && scene.thumb) entry.thumb = `/api/thumb/${scene.id}`;
      modelCounts.set(p.slug, entry);
    }
    for (const tag of scene.tags) {
      const key = slugify(tag);
      if (!key) continue;
      if (!tagScenes.has(key)) tagScenes.set(key, []);
      tagScenes.get(key).push(scene);
      const entry = tagCounts.get(key) || { key, label: tag, count: 0 };
      entry.count += 1;
      tagCounts.set(key, entry);
    }
  }
  scenes.sort((a, b) => (b.addedAt || '').localeCompare(a.addedAt || '') || b.id.localeCompare(a.id));
  const models = [...modelCounts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const tags = [...tagCounts.values()]
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, 200);
  return {
    scenes, bySlug, byId,
    models, modelBySlug: new Map(models.map((m) => [m.slug, m])),
    tags, tagScenes, performerScenes,
    generated: str(parsed.generated, 24), error: '',
  };
}

const catalogue = loadCatalogue();
console.log(`[catalogue] ${catalogue.scenes.length} full-length scenes, ${catalogue.models.length} stars`);
const STARTED_AT = Date.now();

/* ---------------------------- response helpers ---------------------------- */

function json(res, status, body, extra) {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
    ...(extra || {}),
  });
  res.end(text);
}

function cardView(s) {
  return {
    id: s.id,
    slug: s.slug,
    title: s.title,
    performers: s.performers,
    runtime: s.runtime,
    durText: s.durText,
    date: s.date,
    thumb: `/api/thumb/${s.id}`,
    tags: s.tags.slice(0, 12),
    srcName: s.srcName,
    sourcesCount: s.sources.length,
  };
}

/* ------------------------------ listing API ------------------------------ */

// duration pills: the floor is enforced at load, so the bands are fixed edges.
const DUR_RANGES = {
  '20-30': [1200, 1800],
  '30-45': [1800, 2700],
  '45-60': [2700, 3600],
  '60-': [3600, Infinity],
};

function listScenes(params) {
  const page = clampInt(params.get('page'), 1, 100000, 1);
  const per = clampInt(params.get('per'), 1, C.MAX_PER, C.PAGE_SIZE);
  const q = str(params.get('q') || '', MAX_QUERY_CHARS).trim().toLowerCase();
  const performer = slugify(str(params.get('performer') || '', 60));
  const tag = slugify(str(params.get('tag') || '', 40));
  const dur = str(params.get('dur') || '', 8);
  const sort = str(params.get('sort') || 'new', 12);

  let list = catalogue.scenes;
  if (performer) list = catalogue.performerScenes.get(performer) || [];
  if (tag) {
    const allowed = new Set((catalogue.tagScenes.get(tag) || []).map((s) => s.id));
    list = list.filter((s) => allowed.has(s.id));
    if (performer && list === catalogue.scenes) list = [];
  }
  list = list.slice(); // never sort the live catalogue array in place
  if (dur && DUR_RANGES[dur]) {
    const [lo, hi] = DUR_RANGES[dur];
    list = list.filter((s) => s.runtime >= lo && s.runtime < hi);
  }
  if (q) {
    list = list.filter((s) => s.title.toLowerCase().includes(q)
      || s.performers.some((p) => p.name.toLowerCase().includes(q)));
  }
  if (sort === 'long') list.sort((a, b) => b.runtime - a.runtime || a.title.localeCompare(b.title));
  else if (sort === 'az') list.sort((a, b) => a.title.localeCompare(b.title));

  const total = list.length;
  const pages = Math.max(1, Math.ceil(total / per));
  const safePage = Math.min(page, pages);
  const slice = list.slice((safePage - 1) * per, safePage * per);
  return { page: safePage, per, pages, total, scenes: slice.map(cardView) };
}

function relatedScenes(scene, limit) {
  const perf = new Set(scene.performers.map((p) => p.slug));
  const tags = new Set(scene.tags.map(slugify));
  const scored = [];
  for (const other of catalogue.scenes) {
    if (other.id === scene.id) continue;
    let score = 0;
    for (const p of other.performers) if (perf.has(p.slug)) score += 3;
    for (const t of other.tags) if (tags.has(slugify(t))) score += 1;
    if (score > 0) scored.push([score, other]);
  }
  scored.sort((a, b) => b[0] - a[0] || b[1].runtime - a[1].runtime);
  const picked = scored.slice(0, limit).map(([, s]) => s);
  if (picked.length < limit) {
    const seen = new Set(picked.map((s) => s.id).concat(scene.id));
    for (const s of catalogue.scenes) {
      if (picked.length >= limit) break;
      if (!seen.has(s.id)) { seen.add(s.id); picked.push(s); }
    }
  }
  return picked.map(cardView);
}

function modelsList(params) {
  const letter = str(params.get('letter') || '', 1).toUpperCase();
  const q = str(params.get('q') || '', MAX_QUERY_CHARS).trim().toLowerCase();
  let list = catalogue.models;
  if (letter && /^[A-Z]$/.test(letter)) list = list.filter((m) => m.name.toUpperCase().startsWith(letter));
  if (q) list = list.filter((m) => m.name.toLowerCase().includes(q));
  return list.map((m) => ({
    slug: m.slug,
    name: m.name,
    count: m.count,
    minutes: m.minutes,
    thumb: m.thumb || null,
  }));
}

/* --------------------------- host source resolver --------------------------- */

function baseHeaders(referer) {
  return {
    'User-Agent': C.UA,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    Referer: referer,
    Origin: new URL(referer).origin,
  };
}

async function fetchText(url, referer, timeoutMs = C.FETCH_TIMEOUT_MS) {
  const r = await fetch(url, {
    headers: baseHeaders(referer),
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!r.ok) throw new Error(`upstream ${r.status} for ${url}`);
  const reader = r.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > C.MAX_UPSTREAM_BYTES) {
      await reader.cancel();
      break; // watch pages are well under the cap; stop rather than buffer forever
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks).toString('utf8');
}

function isVideoUrl(u) {
  return /^https?:\/\//i.test(u) || u.startsWith('//');
}

function absolutise(u) {
  return u.startsWith('//') ? `https:${u}` : u;
}

// KVS tubes (porntrex, fpo.xxx) expose the progressive mp4 in flashvars.
// The alt_url fields on porntrex now hold *redirect pages* (they bounce to the
// watch page), so prefer a value that looks like media and fall back to the
// first URL at all — the page-URL value only ever yields HTML.
function extractKvsVideo(html) {
  const text = String(html || '').replace(/\\\//g, '/');
  const grab = (name) => {
    const re = new RegExp(`${name}\\s*:\\s*'([^']+)'`);
    const m = text.match(re);
    return m ? absolutise(m[1]) : null;
  };
  const looksMedia = (u) => /\.(?:mp4|m3u8|webm)(?:[?#]|$)/i.test(u) || /\/get_file\//i.test(u);
  let fallback = null;
  for (const name of ['video_url', 'video_alt_url', 'video_alt_url2', 'video_alt_url3']) {
    const u = grab(name);
    if (!u || !isVideoUrl(u)) continue;
    if (looksMedia(u)) return u;
    if (!fallback) fallback = u;
  }
  return fallback;
}

// Eporner watch pages carry /dload/<vid>/<quality>/<fid>-<quality>p.mp4 links.
function extractEpornerDload(html) {
  const linkRe = /(?:https?:\/\/(?:www\.)?eporner\.com)?(\/dload\/[A-Za-z0-9]+\/\d+\/\d+-\d+p)(-av1)?\.mp4/g;
  const found = new Map();
  let m;
  while ((m = linkRe.exec(String(html || '')))) {
    if (m[2]) continue; // skip av1 variant
    const q = Number(m[1].match(/-(\d+)p$/)[1]);
    if (!found.has(q)) found.set(q, `https://www.eporner.com${m[1]}.mp4`);
  }
  for (const q of [1080, 720, 480, 360, 240]) if (found.has(q)) return found.get(q);
  return found.size ? [...found.values()][0] : null;
}

const resolveCache = new Map(); // `${slug}:${src}` -> { url, at }
const MAX_RESOLVE_ENTRIES = 5000;

function cacheResolve(key, url) {
  if (resolveCache.size >= MAX_RESOLVE_ENTRIES) {
    const oldest = resolveCache.keys().next().value;
    resolveCache.delete(oldest);
  }
  resolveCache.set(key, { url, at: Date.now() });
}

async function resolveSource(scene, source, timeoutMs = C.FETCH_TIMEOUT_MS) {
  const key = `${scene.slug}:${source.src}`;
  const cached = resolveCache.get(key);
  if (cached && Date.now() - cached.at < C.RESOLVE_TTL_MS) return cached.url;
  const cfg = C.SOURCES[source.src];
  if (!cfg) return null;
  let url = null;
  try {
    if (cfg.kind === 'ep') {
      if (source.page) url = extractEpornerDload(await fetchText(source.page, cfg.referer, timeoutMs));
      if (!url && source.embed) url = extractEpornerDload(await fetchText(source.embed, cfg.referer, timeoutMs));
    } else if (cfg.kind === 'kvs') {
      if (source.page) url = extractKvsVideo(await fetchText(source.page, cfg.referer, timeoutMs));
      if (!url && source.embed) url = extractKvsVideo(await fetchText(source.embed, cfg.referer, timeoutMs));
    }
  } catch (err) {
    console.error(`[resolve] ${scene.slug} (${source.src}): ${err.message}`);
  }
  if (url) cacheResolve(key, url);
  return url;
}

// Follow the tube's redirect chain by hand so the Referer survives to the CDN.
async function followSigned(url, referer, range, timeoutMs = C.FETCH_TIMEOUT_MS) {
  const headers = { 'User-Agent': C.UA, Accept: '*/*' };
  if (referer) headers.Referer = referer;
  if (range) headers.Range = range;
  let current = url;
  for (let hop = 0; hop < C.MAX_REDIRECTS; hop++) {
    let r;
    try {
      r = await fetch(current, { headers, redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
    } catch {
      return fetch(current, { headers, redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) });
    }
    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers.get('location');
      if (!loc) return r;
      if (r.body) r.body.cancel().catch(() => {});
      current = new URL(loc, current).href;
      continue;
    }
    return r;
  }
  return fetch(current, { headers, redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) });
}

/* ------------------------------ stream proxy ------------------------------ */

// Some CDNs hand a request an HTML page when a Referer is present; one retry
// without it recovers the video (bounded: two attempts, never a loop).
async function fetchMedia(url, referer, range, timeoutMs = C.FETCH_TIMEOUT_MS) {
  let r = await followSigned(url, referer, range, timeoutMs);
  const kind = (r.headers.get('content-type') || '').split(',')[0].trim().toLowerCase();
  if (r.ok && referer && !kind.startsWith('video/')) {
    if (r.body) r.body.cancel().catch(() => {});
    r = await followSigned(url, null, range, timeoutMs);
  }
  return r;
}

let activeStreams = 0;
const streamWaiters = [];

function acquireStreamSlot() {
  if (activeStreams < C.MAX_CONCURRENT_STREAMS) {
    activeStreams += 1;
    return Promise.resolve(true);
  }
  if (streamWaiters.length >= C.MAX_WAITERS) return Promise.resolve(false);
  return new Promise((resolve) => streamWaiters.push(resolve));
}

function releaseStreamSlot() {
  if (streamWaiters.length) {
    const next = streamWaiters.shift();
    next(true);
    return;
  }
  activeStreams = Math.max(0, activeStreams - 1);
}

async function openUpstream(scene, range) {
  for (const source of scene.sources) {
    const cfg = C.SOURCES[source.src];
    if (!cfg) continue;
    const url = await resolveSource(scene, source);
    if (!url) continue;
    let r;
    try {
      r = await fetchMedia(url, cfg.referer, range);
    } catch (err) {
      console.error(`[stream] ${scene.slug} (${source.src}): ${err.message}`);
      continue;
    }
    const kind = (r.headers.get('content-type') || '').split(',')[0].trim().toLowerCase();
    if (r.ok && r.body && (kind.startsWith('video/') || kind === '' || kind === 'application/octet-stream')) return r;
    if (r.body) r.body.cancel().catch(() => {});
    resolveCache.delete(`${scene.slug}:${source.src}`);
  }
  return null;
}

async function probeScene(res, scene) {
  const deadline = Date.now() + C.PROBE_BUDGET_MS;
  let last = null;
  for (const source of scene.sources) {
    if (Date.now() > deadline) break;
    const cfg = C.SOURCES[source.src];
    if (!cfg) continue;
    const url = await resolveSource(scene, source, C.PROBE_TIMEOUT_MS);
    if (!url) continue;
    if (Date.now() > deadline) break;
    try {
      const r = await fetchMedia(url, cfg.referer, 'bytes=0-1', C.PROBE_TIMEOUT_MS);
      const type = (r.headers.get('content-type') || '').split(',')[0].trim();
      const cr = r.headers.get('content-range') || '';
      const m = cr.match(/\/(\d+)$/);
      const bytes = m ? Number(m[1]) : Number(r.headers.get('content-length') || 0);
      const status = r.status;
      if (r.body) r.body.cancel().catch(() => {});
      last = { status, mime: type, bytes, src: source.src, url: url.slice(0, 180) };
      if (r.ok && type.toLowerCase().startsWith('video/')) {
        return json(res, 200, { ok: true, slug: scene.slug, src: source.src, status, mime: type, bytes });
      }
    } catch (err) {
      console.error(`[probe] ${scene.slug} (${source.src}): ${err.message}`);
    }
  }
  // Always 200: a probe is a diagnostic answer, and the preview edge replaces
  // 5xx responses with its own error page, hiding the JSON from callers.
  return json(res, 200, { ok: false, slug: scene.slug, error: 'no source answered with video', last });
}

async function handleStream(req, res, scene, urlObj) {
  if (urlObj.searchParams.get('probe') === '1') return probeScene(res, scene);
  const range = req.headers.range || 'bytes=0-';
  const upstream = await openUpstream(scene, range);
  if (!upstream) {
    return json(res, 502, {
      ok: false,
      slug: scene.slug,
      embed: scene.sources[0] ? scene.sources[0].embed : null,
      error: 'no playable source',
    });
  }
  if (!(await acquireStreamSlot())) {
    upstream.body.cancel().catch(() => {});
    return json(res, 503, { ok: false, error: 'busy' });
  }
  let released = false;
  const release = () => {
    if (!released) {
      released = true;
      releaseStreamSlot();
    }
  };
  // Some CDNs send two content-types joined ("video/mp4, application/octet-stream");
  // iOS video rejects that, so keep only the first one.
  const rawType = (upstream.headers.get('content-type') || 'video/mp4').split(',')[0].trim();
  const headers = {
    'Content-Type': rawType === 'application/octet-stream' ? 'video/mp4' : rawType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
  };
  const cr = upstream.headers.get('content-range');
  const cl = upstream.headers.get('content-length');
  if (cr) headers['Content-Range'] = cr;
  if (cl) headers['Content-Length'] = cl;
  res.writeHead(upstream.status === 206 ? 206 : upstream.status === 200 ? 200 : upstream.status, headers);
  if (req.method === 'HEAD') {
    upstream.body.cancel().catch(() => {});
    release();
    return res.end();
  }
  const nodeStream = Readable.fromWeb(upstream.body);
  nodeStream.on('error', () => { release(); res.destroy(); });
  nodeStream.on('end', release);
  res.on('close', () => { nodeStream.destroy(); release(); });
  nodeStream.pipe(res);
}

/* ------------------------------ thumb proxy ------------------------------ */

function placeholderSvg(scene) {
  const seed = scene ? String(scene.id) : 'onyx';
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  const hue = 34 + (h % 24); // golds and warm ambers only
  const sat = 34 + (h % 20);
  const words = (scene ? scene.title : 'ONYX')
    .replace(/[^A-Za-z ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const initials = (words.slice(0, 2).map((w) => w[0].toUpperCase()).join('') || 'ON')
    .replace(/[<>&"']/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">`
    + `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">`
    + `<stop offset="0" stop-color="hsl(${hue} ${sat}% 10%)"/>`
    + `<stop offset="1" stop-color="hsl(${(hue + 16) % 360} ${sat}% 4%)"/>`
    + `</linearGradient></defs>`
    + `<rect width="1600" height="1000" fill="url(#g)"/>`
    + `<g fill="none" stroke="hsl(${hue} 46% 46%)" stroke-opacity="0.55" stroke-width="3">`
    + `<path d="M800 240 L1090 470 L800 800 L510 470 Z"/>`
    + `<path d="M510 470 L1090 470 M800 240 L688 470 L800 800 L912 470 Z"/>`
    + `</g>`
    + `<text x="800" y="900" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-size="76" letter-spacing="16" fill="hsl(${hue} 44% 68%)">${initials}</text>`
    + `<text x="800" y="150" text-anchor="middle" font-family="monospace" font-size="26" letter-spacing="10" fill="hsl(${hue} 30% 55%)">ONYX</text>`
    + `</svg>`;
}

function redirectPlaceholder(res, scene) {
  res.writeHead(302, {
    Location: `/api/ph/${scene ? scene.id : 'none'}.svg`,
    'Cache-Control': 'no-store',
  });
  res.end();
}

async function handleThumb(res, scene) {
  if (!scene.thumb) return redirectPlaceholder(res, scene);
  const dir = C.THUMB_CACHE_DIR;
  const binPath = path.join(dir, `${scene.id}.bin`);
  const metaPath = path.join(dir, `${scene.id}.json`);
  try {
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    const stat = fs.statSync(binPath);
    if (stat.size > 0 && Date.now() - meta.at < C.THUMB_TTL_MS) {
      res.writeHead(200, {
        'Content-Type': meta.type || 'image/jpeg',
        'Content-Length': stat.size,
        'Cache-Control': 'public, max-age=86400',
      });
      return fs.createReadStream(binPath).pipe(res);
    }
  } catch { /* a cache miss is the normal path */ }

  let buf;
  let type;
  try {
    const host = new URL(scene.thumb).hostname;
    if (!C.THUMB_HOST_RE.test(host)) throw new Error(`thumb host not allowed: ${host}`);
    const r = await fetch(scene.thumb, {
      headers: { 'User-Agent': C.UA, Accept: 'image/*,*/*;q=0.8', Referer: `https://${host}/` },
      redirect: 'follow',
      signal: AbortSignal.timeout(C.FETCH_TIMEOUT_MS),
    });
    if (!r.ok || !r.body) throw new Error(`thumb upstream ${r.status}`);
    type = (r.headers.get('content-type') || 'image/jpeg').split(',')[0].trim();
    if (!/^image\//i.test(type)) {
      r.body.cancel().catch(() => {});
      throw new Error(`thumb type ${type}`);
    }
    const reader = r.body.getReader();
    const chunks = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > C.THUMB_MAX_BYTES) {
        await reader.cancel();
        throw new Error('thumb too big');
      }
      chunks.push(Buffer.from(value));
    }
    buf = Buffer.concat(chunks);
  } catch (err) {
    console.warn(`[thumb] ${scene.id}: ${err.message}`);
    return redirectPlaceholder(res, scene);
  }
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(binPath, buf);
    fs.writeFileSync(metaPath, JSON.stringify({ at: Date.now(), type }));
  } catch { /* ephemeral fs: the cache is an optimisation only */ }
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': buf.length,
    'Cache-Control': 'public, max-age=86400',
  });
  res.end(buf);
}

/* ------------------------------ reports / seo ------------------------------ */

let reportCount = 0;
try {
  reportCount = fs.readFileSync(REPORTS_FILE, 'utf8').split('\n').filter(Boolean).length;
} catch { reportCount = 0; }

async function handleReport(req, res) {
  let raw = '';
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_REPORT_BYTES) return json(res, 413, { error: 'report too large' });
    raw += chunk;
  }
  let body;
  try {
    body = JSON.parse(raw || '{}');
  } catch {
    return json(res, 400, { error: 'bad json' });
  }
  const line = JSON.stringify({
    at: new Date().toISOString(),
    id: str(body.id, 64),
    source: str(body.source, 64),
    note: str(body.note, 500),
  });
  try {
    fs.appendFileSync(REPORTS_FILE, `${line}\n`);
  } catch { /* best effort log */ }
  reportCount += 1;
  console.log(`[report] ${line}`);
  return json(res, 202, { ok: true });
}

function sitemapXml(req) {
  const host = (req.headers.host || 'localhost').replace(/[^a-z0-9.:-]/gi, '');
  const proto = (req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim() === 'http' ? 'http' : 'https';
  const base = `${proto}://${host}`;
  const lastmod = (catalogue.generated || '').slice(0, 10);
  const esc = (u) => u.replace(/&/g, '&amp;');
  const urls = [];
  const add = (loc) => urls.push(
    `<url><loc>${esc(base + loc)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`,
  );
  for (const p of ['/', '/scenes', '/stars', '/tags']) add(p);
  for (const s of catalogue.scenes.slice(0, 20000)) add(`/watch/${s.slug}`);
  for (const m of catalogue.models.slice(0, 2000)) add(`/star/${m.slug}`);
  for (const t of catalogue.tags.slice(0, 200)) add(`/tag/${t.key}`);
  for (const p of ['/2257', '/dmca', '/terms', '/privacy', '/contact']) add(p);
  return '<?xml version="1.0" encoding="UTF-8"?>\n'
    + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + `${urls.join('\n')}\n</urlset>\n`;
}

async function handleDiagPage(res, urlObj) {
  // Debug helper: show the player-markup snippets of a host page (whitelisted hosts only).
  const target = str(urlObj.searchParams.get('u') || '', 300);
  let parsed;
  try {
    parsed = new URL(target);
  } catch {
    return json(res, 400, { error: 'bad url' });
  }
  if (parsed.protocol !== 'https:' || !/(^|\.)(porntrex\.com|fpo\.xxx|eporner\.com)$/i.test(parsed.hostname)) {
    return json(res, 400, { error: 'host not allowed' });
  }
  let html = '';
  try {
    html = await fetchText(parsed.href, `https://${parsed.hostname}/`, 6000);
  } catch (err) {
    return json(res, 200, { len: 0, error: err.message, snippets: [] });
  }
  const out = { len: html.length, snippets: [] };
  const re = /(video_url|video_alt_url3|video_alt_url2|video_alt_url|preview_url|video_url_text|\.mp4|dload)/g;
  let m;
  let count = 0;
  while ((m = re.exec(html)) && count < 14) {
    out.snippets.push(html.slice(Math.max(0, m.index - 95), m.index + 95).replace(/\s+/g, ' '));
    count += 1;
  }
  return json(res, 200, out);
}

/* -------------------------------- static -------------------------------- */

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

const SPA_ROUTES = [
  /^\/$/,
  /^\/scenes$/,
  /^\/watch\/[a-z0-9-]+$/,
  /^\/stars$/,
  /^\/star\/[a-z0-9-]+$/,
  /^\/tags$/,
  /^\/tag\/[a-z0-9-]+$/,
  /^\/search$/,
  /^\/favorites$/,
  /^\/history$/,
  /^\/2257$/,
  /^\/dmca$/,
  /^\/terms$/,
  /^\/privacy$/,
  /^\/contact$/,
];
const SPA_EXACT = new Set(['/2257', '/dmca', '/terms', '/privacy', '/contact']);

function serveFile(res, baseDir, relPath, statusOverride) {
  const safe = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '');
  const file = path.join(baseDir, safe);
  if (!file.startsWith(baseDir)) return false;
  let stat;
  try {
    stat = fs.statSync(file);
  } catch {
    return false;
  }
  if (!stat.isFile()) return false;
  const ext = path.extname(file).toLowerCase();
  const longCache = ext === '.ttf' || ext === '.woff2' || ext === '.svg' || ext === '.png';
  res.writeHead(statusOverride || 200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': ext === '.html' ? 'no-cache' : longCache ? 'public, max-age=2592000' : 'public, max-age=3600',
  });
  fs.createReadStream(file).pipe(res);
  return true;
}

function serveSpa(res, status) {
  if (!serveFile(res, PUBLIC_DIR, 'index.html', status)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('not built');
  }
}

/* -------------------------------- routing -------------------------------- */

const apiSceneRe = /^\/api\/(scene|stream|thumb|diag)\/([a-z0-9-]+)$/;
const apiModelRe = /^\/api\/model\/([a-z0-9-]+)$/;
const placeholderRe = /^\/api\/ph\/([a-z0-9-]+)\.svg$/;

function sceneByKey(key) {
  return catalogue.bySlug.get(key) || catalogue.byId.get(key) || null;
}

async function route(req, res) {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  let pathname;
  try {
    pathname = decodeURIComponent(urlObj.pathname);
  } catch {
    pathname = urlObj.pathname;
  }

  if (req.method === 'POST') {
    if (pathname === '/api/report') return handleReport(req, res);
    return json(res, 405, { error: 'method not allowed' });
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return json(res, 405, { error: 'method not allowed' });
  }

  if (pathname === '/api/scenes') return json(res, 200, listScenes(urlObj.searchParams));

  if (pathname === '/api/models') return json(res, 200, { models: modelsList(urlObj.searchParams) });

  if (pathname === '/api/tags') return json(res, 200, { tags: catalogue.tags });

  if (pathname === '/api/stats') {
    const minutes = catalogue.scenes.reduce((n, s) => n + s.runtime, 0) / 60;
    const bySource = {};
    for (const s of catalogue.scenes) {
      for (const src of s.sources) bySource[src.src] = (bySource[src.src] || 0) + 1;
    }
    return json(res, 200, {
      scenes: catalogue.scenes.length,
      models: catalogue.models.length,
      tags: catalogue.tags.length,
      minutes: Math.round(minutes),
      hours: Math.round((minutes / 60) * 10) / 10,
      sources: bySource,
      updated: catalogue.generated || '',
    });
  }

  if (pathname === '/api/random') {
    if (!catalogue.scenes.length) return json(res, 404, { error: 'empty catalogue' });
    const pick = catalogue.scenes[Math.floor(Math.random() * catalogue.scenes.length)];
    return json(res, 200, { slug: pick.slug });
  }

  if (pathname === '/api/diag/page') return handleDiagPage(res, urlObj);

  if (pathname === '/api/diag') {
    const verified = catalogue.scenes.filter((s) => s.verified && s.verified.status >= 200 && s.verified.status < 300).length;
    const bySource = {};
    for (const s of catalogue.scenes) {
      for (const src of s.sources) bySource[src.src] = (bySource[src.src] || 0) + 1;
    }
    return json(res, 200, {
      ok: true,
      scenes: catalogue.scenes.length,
      models: catalogue.models.length,
      tags: catalogue.tags.length,
      floorSeconds: C.RUNTIME_FLOOR,
      generated: catalogue.generated || '',
      loadError: catalogue.error || '',
      sources: bySource,
      verified: {
        sampled: catalogue.scenes.filter((s) => s.verified).length,
        ok: verified,
        pct: catalogue.scenes.length ? Math.round((verified / catalogue.scenes.length) * 100) : 0,
      },
      reports: reportCount,
      crawl: loadCrawlStatus(),
      activeStreams,
      uptimeSeconds: Math.round((Date.now() - STARTED_AT) / 1000),
    });
  }

  const modelMatch = pathname.match(apiModelRe);
  if (modelMatch) {
    const slug = modelMatch[1];
    const model = catalogue.modelBySlug.get(slug);
    const scenes = catalogue.performerScenes.get(slug) || [];
    if (!model && !scenes.length) return json(res, 404, { error: 'model not found' });
    const page = clampInt(urlObj.searchParams.get('page'), 1, 100000, 1);
    const per = clampInt(urlObj.searchParams.get('per'), 1, C.MAX_PER, C.PAGE_SIZE);
    const pages = Math.max(1, Math.ceil(scenes.length / per));
    const safePage = Math.min(page, pages);
    return json(res, 200, {
      model: model
        ? { slug: model.slug, name: model.name, count: model.count, minutes: model.minutes, thumb: model.thumb || null }
        : { slug, name: prettifyName(slug), count: scenes.length, minutes: 0, thumb: null },
      page: safePage,
      pages,
      total: scenes.length,
      scenes: scenes.slice((safePage - 1) * per, safePage * per).map(cardView),
    });
  }

  const placeholder = pathname.match(placeholderRe);
  if (placeholder) {
    const scene = sceneByKey(placeholder[1]);
    const svg = placeholderSvg(scene);
    res.writeHead(200, {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Content-Length': Buffer.byteLength(svg),
      'Cache-Control': 'public, max-age=86400',
    });
    return res.end(svg);
  }

  const apiScene = pathname.match(apiSceneRe);
  if (apiScene) {
    const [, kind, key] = apiScene;
    const scene = sceneByKey(key);
    if (!scene) return json(res, 404, { error: 'scene not found' });
    if (kind === 'diag') {
      return json(res, 200, {
        slug: scene.slug,
        sources: scene.sources.map((s) => s.src),
        verified: scene.verified,
        thumb: scene.thumb ? 'set' : 'none',
      });
    }
    if (kind === 'scene') {
      return json(res, 200, {
        scene: {
          ...cardView(scene),
          studio: scene.studio,
          addedAt: scene.addedAt,
          verified: scene.verified,
          sources: scene.sources.map((s) => ({
            src: s.src,
            name: C.SOURCES[s.src].name,
            page: s.page,
            embed: s.embed,
            dur: s.dur,
          })),
        },
        related: relatedScenes(scene, 10),
      });
    }
    if (kind === 'thumb') return handleThumb(res, scene);
    return handleStream(req, res, scene, urlObj);
  }

  if (pathname === '/sitemap.xml') {
    const xml = sitemapXml(req);
    res.writeHead(200, {
      'Content-Type': 'application/xml; charset=utf-8',
      'Content-Length': Buffer.byteLength(xml),
      'Cache-Control': 'public, max-age=3600',
    });
    return res.end(xml);
  }
  if (pathname === '/robots.txt') {
    const host = (req.headers.host || 'localhost').replace(/[^a-z0-9.:-]/gi, '');
    const proto = (req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim() === 'http' ? 'http' : 'https';
    const text = `User-agent: *\nAllow: /\nSitemap: ${proto}://${host}/sitemap.xml\n`;
    res.writeHead(200, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Length': Buffer.byteLength(text),
      'Cache-Control': 'public, max-age=3600',
    });
    return res.end(text);
  }

  if (pathname === '/random') {
    if (!catalogue.scenes.length) return serveSpa(res, 200);
    const pick = catalogue.scenes[Math.floor(Math.random() * catalogue.scenes.length)];
    res.writeHead(302, { Location: `/watch/${pick.slug}`, 'Cache-Control': 'no-store' });
    return res.end();
  }

  if (pathname.startsWith('/api/')) return json(res, 404, { error: 'not found' });

  // Static file first (css/js/img/fonts/manifest), then the SPA shell.
  if (pathname !== '/' && serveFile(res, PUBLIC_DIR, pathname.slice(1))) return;
  if (SPA_ROUTES.some((re) => re.test(pathname))) return serveSpa(res, 200);
  // Unknown path: the shell renders the in-brand 404 view, the status is 404.
  return serveSpa(res, 404);
}

const server = http.createServer(async (req, res) => {
  try {
    await route(req, res);
  } catch (err) {
    console.error(`[http] ${req.method} ${req.url}: ${err && err.stack ? err.stack : err}`);
    if (!res.headersSent) json(res, 500, { error: 'server error' });
    else res.end();
  }
});

server.listen(C.PORT, C.HOST, () => {
  console.log(`[onyx] listening on ${C.HOST}:${C.PORT}`);
});

process.on('SIGTERM', () => {
  // Ordered teardown: stop accepting, then exit once sockets drain.
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
});
