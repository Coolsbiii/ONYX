// Client-side router over real paths: pushState, back/forward, one cleanup
// per view (the abort signal), stale-render guard via a token.

import { clear } from './dom.js';

const routes = [];
let currentCleanup = null;
let renderToken = 0;
let started = false;

export function route(pattern, view) {
  routes.push({ pattern, view });
}

export function navigate(path, { replace = false } = {}) {
  if (replace) history.replaceState({}, '', path);
  else history.pushState({}, '', path);
  render();
}

export function reload() {
  render();
}

async function render() {
  const token = ++renderToken;
  const path = safeDecode(location.pathname);
  const query = new URLSearchParams(location.search);
  let match = null;
  for (const r of routes) {
    const m = path.match(r.pattern);
    if (m) { match = { r, params: m.slice(1) }; break; }
  }
  const app = document.getElementById('app');
  if (!app) return;
  if (currentCleanup) {
    try { currentCleanup(); } catch { /* ignore */ }
    currentCleanup = null;
  }
  clear(app);
  const ctrl = new AbortController();
  currentCleanup = () => ctrl.abort();
  window.dispatchEvent(new CustomEvent('onyx:routed', { detail: { path } }));
  window.scrollTo(0, 0);
  if (!match) return;
  try {
    await match.r.view(app, {
      params: match.params,
      query,
      signal: ctrl.signal,
      isCurrent: () => token === renderToken,
      navigate,
    });
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    if (token !== renderToken) return;
    console.error(err);
    clear(app);
    const box = document.createElement('div');
    box.className = 'empty wrap';
    const h2 = document.createElement('h2');
    h2.textContent = 'Something broke in the vault.';
    const p = document.createElement('p');
    p.textContent = 'Reload and it should sort itself out.';
    box.append(h2, p);
    app.appendChild(box);
  }
}

export function startRouter() {
  if (started) return;
  started = true;
  document.addEventListener('click', (ev) => {
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    const target = ev.target;
    const a = target && target.closest ? target.closest('a[href]') : null;
    if (!a) return;
    const href = a.getAttribute('href');
    if (!href || !href.startsWith('/') || a.target === '_blank' || a.hasAttribute('download')) return;
    let url;
    try { url = new URL(a.href, location.href); } catch { return; }
    if (url.origin !== location.origin) return;
    if (url.pathname.startsWith('/api/')) return;
    ev.preventDefault();
    const next = url.pathname + url.search;
    if (next === location.pathname + location.search) return;
    navigate(next);
  });
  window.addEventListener('popstate', () => render());
  render();
}

function safeDecode(text) {
  try { return decodeURIComponent(text); } catch { return text; }
}

export function buildUrl(base, updates) {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(updates || {})) {
    if (value == null || value === '') continue;
    q.set(key, String(value));
  }
  const qs = q.toString();
  return qs ? `${base}?${qs}` : base;
}
