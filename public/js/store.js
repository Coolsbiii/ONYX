// Local-only state: favorites, watch history, the age gate. No accounts, no
// cookies, nothing leaves the device. Every storage call is guarded because
// private browsing can throw instead of writing.

const KEYS = {
  fav: 'onyx.favorites.v1',
  hist: 'onyx.history.v1',
  age: 'onyx.age.v1',
};
const MAX_FAVORITES = 400;
const MAX_HISTORY = 60;

function readList(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function write(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or blocked */ }
}

function emit(name, detail) {
  try { window.dispatchEvent(new CustomEvent(name, { detail })); } catch { /* old browser */ }
}

export function isAgeOk() {
  try { return localStorage.getItem(KEYS.age) === '1'; } catch { return false; }
}

export function setAgeOk() {
  try { localStorage.setItem(KEYS.age, '1'); } catch { /* ignore */ }
}

export function getFavorites() { return readList(KEYS.fav); }

export function isFavorite(slug) {
  return getFavorites().some((f) => f && f.slug === slug);
}

export function toggleFavorite(card) {
  const list = getFavorites();
  const idx = list.findIndex((f) => f && f.slug === card.slug);
  let on;
  if (idx >= 0) {
    list.splice(idx, 1);
    on = false;
  } else {
    list.unshift({
      slug: card.slug,
      id: card.id,
      title: card.title,
      durText: card.durText || '',
      thumb: card.thumb || '',
      at: Date.now(),
    });
    on = true;
  }
  write(KEYS.fav, list.slice(0, MAX_FAVORITES));
  emit('onyx:fav', { slug: card.slug, on });
  return on;
}

export function getHistory() { return readList(KEYS.hist); }

export function historyFor(slug) {
  return getHistory().find((e) => e && e.slug === slug) || null;
}

export function recordProgress(card, pos, dur) {
  if (!card || !slugOk(card.slug) || !(dur > 0)) return;
  const list = getHistory().filter((e) => e && e.slug !== card.slug);
  list.unshift({
    slug: card.slug,
    id: card.id,
    title: card.title,
    durText: card.durText || '',
    thumb: card.thumb || '',
    pos: Math.floor(pos || 0),
    dur: Math.floor(dur),
    at: Date.now(),
  });
  write(KEYS.hist, list.slice(0, MAX_HISTORY));
}

export function clearHistory() {
  write(KEYS.hist, []);
  emit('onyx:hist', {});
}

function slugOk(slug) {
  return typeof slug === 'string' && /^[a-z0-9-]+$/.test(slug);
}
