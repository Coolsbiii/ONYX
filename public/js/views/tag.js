// One tag shelf: paged grid filtered by tag.

import { h, clear } from '../dom.js';
import { api } from '../api.js';
import { navigate } from '../router.js';
import { renderSceneGrid, renderPaginator, skelCards, emptyBlock } from '../ui/grid.js';

export default async function tagView(root, ctx) {
  const tag = ctx.params[0];
  const page = Math.max(1, parseInt(ctx.query.get('page') || '1', 10) || 1);
  const wrap = h('div', { class: 'wrap' });
  root.appendChild(wrap);
  let label = tag.replace(/-/g, ' ');
  const heading = h('h1', null, `#${label}`);
  const count = h('span', { class: 'count' }, '');
  wrap.appendChild(h('div', { class: 'page-head' }, heading, count));
  document.title = `#${label} — ONYX`;

  const grid = h('div', { class: 'grid-cards' });
  const paginator = h('div', { class: 'pagination' });
  wrap.append(grid, paginator);
  grid.append(...skelCards(12));

  let data;
  try {
    const [list, tagsRes] = await Promise.all([
      api(`/api/scenes?tag=${encodeURIComponent(tag)}&page=${page}&per=48`, { signal: ctx.signal }),
      api('/api/tags', { signal: ctx.signal }).catch(() => ({ tags: [] })),
    ]);
    data = list;
    const found = (tagsRes.tags || []).find((t) => t.key === tag);
    if (found) {
      label = found.label;
      heading.textContent = `#${label}`;
      document.title = `#${label} — ONYX`;
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    clear(grid);
    const block = emptyBlock({ title: 'That tag is out of reach.', text: 'Try another shelf.', actionLabel: 'All tags', actionHref: '/tags' });
    block.style.gridColumn = '1 / -1';
    grid.appendChild(block);
    return;
  }
  if (!ctx.isCurrent()) return;
  count.textContent = `${data.total} film${data.total === 1 ? '' : 's'}`;
  if (!data.scenes.length) {
    clear(grid);
    const block = emptyBlock({ title: 'Nothing on this shelf yet.', text: 'Try the whole collection.', actionLabel: 'The collection', actionHref: '/scenes' });
    block.style.gridColumn = '1 / -1';
    grid.appendChild(block);
    return;
  }
  renderSceneGrid(grid, data.scenes);
  renderPaginator(paginator, {
    page: data.page,
    pages: data.pages,
    onPage: (p) => navigate(`/tag/${tag}${p > 1 ? `?page=${p}` : ''}`),
  });
}
