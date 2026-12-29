// Command palette (⌘K / Ctrl+K / "/"): scenes and stars, arrow keys, enter, esc.

import { h, clear, debounce } from '../dom.js';
import { api } from '../api.js';
import { navigate } from '../router.js';

let overlay = null;
let input = null;
let list = null;
let items = [];
let selected = 0;
let seq = 0;

const search = debounce(runSearch, 220);

export function initPalette() {
  window.addEventListener('keydown', (ev) => {
    const el = ev.target;
    const tag = el && el.tagName ? el.tagName : '';
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(tag) || (el && el.isContentEditable);
    const key = (ev.key || '').toLowerCase();
    if ((key === 'k' && (ev.metaKey || ev.ctrlKey)) || (ev.key === '/' && !typing)) {
      ev.preventDefault();
      openPalette();
    }
  });
  window.addEventListener('onyx:palette', () => openPalette());
}

export function openPalette() {
  if (overlay) return;
  overlay = h('div', { class: 'palette-backdrop', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Search ONYX' });
  input = h('input', { class: 'palette-input', type: 'search', placeholder: 'Search scenes and stars…', autocomplete: 'off', spellcheck: 'false' });
  list = h('div', { class: 'palette-list' });
  const panel = h('div', { class: 'palette' },
    input,
    list,
    h('div', { class: 'palette-foot' },
      h('span', null, '↑↓ navigate'), h('span', null, '↵ open'), h('span', null, 'esc close')),
  );
  overlay.appendChild(panel);
  overlay.addEventListener('mousedown', (ev) => { if (ev.target === overlay) closePalette(); });
  input.addEventListener('input', () => search(input.value.trim()));
  input.addEventListener('keydown', onKey);
  document.body.appendChild(overlay);
  renderItems('');
  input.focus();
}

export function closePalette() {
  if (!overlay) return;
  overlay.remove();
  overlay = null;
  input = null;
  list = null;
  items = [];
}

function onKey(ev) {
  if (ev.key === 'Escape') { ev.preventDefault(); closePalette(); return; }
  if (ev.key === 'Tab') { ev.preventDefault(); if (input) input.focus(); return; }
  if (!items.length) return;
  if (ev.key === 'ArrowDown') { ev.preventDefault(); selected = (selected + 1) % items.length; paint(); }
  else if (ev.key === 'ArrowUp') { ev.preventDefault(); selected = (selected - 1 + items.length) % items.length; paint(); }
  else if (ev.key === 'Enter') { ev.preventDefault(); go(items[selected]); }
}

async function runSearch(q) {
  const mine = ++seq;
  if (!overlay) return;
  if (!q) { items = []; selected = 0; renderItems(''); return; }
  try {
    const [scenes, models] = await Promise.all([
      api(`/api/scenes?q=${encodeURIComponent(q)}&per=6`),
      api(`/api/models?q=${encodeURIComponent(q)}`),
    ]);
    if (mine !== seq || !overlay) return;
    const next = [];
    for (const m of (models.models || []).slice(0, 4)) {
      next.push({ kind: 'star', label: m.name, meta: `${m.count} scenes`, href: `/star/${m.slug}` });
    }
    for (const s of (scenes.scenes || []).slice(0, 6)) {
      next.push({ kind: 'scene', label: s.title, meta: s.durText || '', href: `/watch/${s.slug}` });
    }
    items = next;
    selected = 0;
    renderItems(q);
  } catch {
    if (mine === seq && overlay) renderItems(q, 'Search is taking a breather.');
  }
}

function renderItems(q, note) {
  if (!list) return;
  clear(list);
  if (!q) { list.appendChild(h('div', { class: 'palette-empty' }, 'Type to search titles and stars.')); return; }
  if (note) { list.appendChild(h('div', { class: 'palette-empty' }, note)); return; }
  if (!items.length) { list.appendChild(h('div', { class: 'palette-empty' }, 'Nothing in the vault matches that.')); return; }
  items.forEach((item, i) => {
    const row = h('button', { class: `pal-item${i === selected ? ' on' : ''}`, type: 'button' },
      h('span', { class: 'kind' }, item.kind),
      h('span', { class: 'name' }, item.label),
      h('span', { class: 'meta' }, item.meta || ''));
    row.addEventListener('click', () => go(item));
    row.addEventListener('mousemove', () => { if (selected !== i) { selected = i; paint(); } });
    list.appendChild(row);
  });
}

function paint() {
  if (!list) return;
  const rows = list.querySelectorAll('.pal-item');
  rows.forEach((row, i) => row.classList.toggle('on', i === selected));
  const active = rows[selected];
  if (active && active.scrollIntoView) active.scrollIntoView({ block: 'nearest' });
}

function go(item) {
  if (!item) return;
  closePalette();
  navigate(item.href);
}
