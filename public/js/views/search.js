// Search: instant (350 ms debounce) over scenes and stars, URL-synced.

import { h, clear, debounce } from '../dom.js';
import { api } from '../api.js';
import { navigate, buildUrl } from '../router.js';
import { renderSceneGrid, skelCards, emptyBlock } from '../ui/grid.js';
import { starCard } from '../ui/cards.js';

export default async function searchView(root, ctx) {
  document.title = 'Search — ONYX';
  const q = (ctx.query.get('q') || '').trim();
  const wrap = h('div', { class: 'wrap' });
  root.appendChild(wrap);
  const count = h('span', { class: 'count' }, '');
  wrap.appendChild(h('div', { class: 'page-head' }, h('h1', null, 'Search'), count));

  const input = h('input', {
    class: 'input', type: 'search', placeholder: 'Titles and stars…',
    value: q, 'aria-label': 'Search ONYX',
  });
  const form = h('form', { class: 'search-form', role: 'search' },
    input, h('button', { class: 'btn btn-gold', type: 'submit' }, 'Search'));
  const debounced = debounce(() => {
    navigate(buildUrl('/search', { q: input.value.trim() }), { replace: true });
  }, 350);
  input.addEventListener('input', debounced);
  form.addEventListener('submit', (ev) => {
    ev.preventDefault();
    debounced.cancel();
    navigate(buildUrl('/search', { q: input.value.trim() }), { replace: true });
  });
  wrap.appendChild(h('div', { class: 'filters' }, form));

  const starsSlot = h('div');
  const grid = h('div', { class: 'grid-cards' });
  wrap.append(starsSlot, grid);

  if (!q) {
    count.textContent = '';
    try {
      const tagsRes = await api('/api/tags', { signal: ctx.signal });
      if (!ctx.isCurrent()) return;
      const tags = (tagsRes.tags || []).slice(0, 18);
      grid.appendChild(h('div', { style: { gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: '16px' } },
        h('p', { class: 'muted' }, 'Search the vault by title or star — or start from a tag.'),
        h('div', { class: 'tag-cloud' }, tags.map((t) => h('a', { href: `/tag/${t.key}` },
          t.label, h('span', { class: 'n' }, String(t.count)))))));
    } catch { /* empty suggestion is fine */ }
    return;
  }

  grid.append(...skelCards(8));
  try {
    const [scenes, models] = await Promise.all([
      api(`/api/scenes?q=${encodeURIComponent(q)}&per=48`, { signal: ctx.signal }),
      api(`/api/models?q=${encodeURIComponent(q)}`, { signal: ctx.signal }),
    ]);
    if (!ctx.isCurrent()) return;
    const list = models.models || [];
    count.textContent = `${scenes.total} film${scenes.total === 1 ? '' : 's'} · ${list.length} star${list.length === 1 ? '' : 's'}`;

    if (list.length) {
      const track = h('div', { class: 'rail-track' });
      for (const m of list.slice(0, 10)) track.appendChild(starCard(m));
      starsSlot.appendChild(h('section', { class: 'rail-wrap', style: { marginBottom: 'var(--s-6)' }, 'aria-label': 'Stars matching' },
        h('div', { class: 'rail-head' }, h('h2', null, 'Stars matching')),
        track));
    }

    if (!scenes.scenes.length) {
      clear(grid);
      const block = emptyBlock({
        title: 'Nothing in the vault matches that.',
        text: 'Try fewer words or a star name.',
        actionLabel: 'Clear search',
        onAction: () => { input.value = ''; navigate('/search', { replace: true }); },
      });
      block.style.gridColumn = '1 / -1';
      grid.appendChild(block);
      return;
    }
    renderSceneGrid(grid, scenes.scenes);
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    clear(grid);
    const block = emptyBlock({ title: 'Search is taking a breather.', text: 'Try again in a moment.' });
    block.style.gridColumn = '1 / -1';
    grid.appendChild(block);
  }
}
