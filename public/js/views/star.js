// Star profile: portrait, stats plaques, paged scene grid, more stars.

import { h, clear } from '../dom.js';
import { api } from '../api.js';
import { starCard, posterImg } from '../ui/cards.js';
import { renderSceneGrid, renderPaginator, skelCards, emptyBlock } from '../ui/grid.js';
import { navigate } from '../router.js';

export default async function starView(root, ctx) {
  const slug = ctx.params[0];
  const page = Math.max(1, parseInt(ctx.query.get('page') || '1', 10) || 1);
  const wrap = h('div', { class: 'wrap' });
  root.appendChild(wrap);
  wrap.append(...skelCards(4));

  let data;
  let models = [];
  try {
    const [profile, modelList] = await Promise.all([
      api(`/api/model/${slug}?page=${page}`, { signal: ctx.signal }),
      api('/api/models', { signal: ctx.signal }).catch(() => ({ models: [] })),
    ]);
    data = profile;
    models = modelList.models || [];
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    clear(wrap);
    wrap.appendChild(emptyBlock({
      title: 'No star by that name.',
      text: 'Back to the whole collection.',
      actionLabel: 'All stars',
      actionHref: '/stars',
    }));
    return;
  }
  if (!ctx.isCurrent()) return;
  const model = data.model;
  document.title = `${model.name} — ONYX`;
  clear(wrap);

  const hours = (Math.round((model.minutes / 60) * 10) / 10).toFixed(1);
  wrap.appendChild(h('section', { class: 'profile' },
    h('div', { class: 'profile-portrait' }, posterImg(model.id || model.slug, model.thumb, model.name)),
    h('div', null,
      h('span', { class: 'overline' }, 'Star of the collection'),
      h('h1', null, model.name),
      h('div', { class: 'stats' },
        h('div', { class: 'stat' },
          h('span', { class: 'num' }, String(model.count == null ? data.total : model.count)),
          h('span', { class: 'lbl' }, 'films')),
        h('div', { class: 'stat' },
          h('span', { class: 'num' }, hours),
          h('span', { class: 'lbl' }, 'hours uncut')),
        h('div', { class: 'stat' },
          h('span', { class: 'num' }, `${data.total}`),
          h('span', { class: 'lbl' }, 'in the vault')),
      ),
    ),
  ));

  const grid = h('div', { class: 'grid-cards' });
  const paginator = h('div', { class: 'pagination' });
  wrap.append(grid, paginator);
  if (!data.scenes.length) {
    const block = emptyBlock({ title: 'No films filed yet.', text: 'The crawler will come back around.', actionLabel: 'All stars', actionHref: '/stars' });
    block.style.gridColumn = '1 / -1';
    grid.appendChild(block);
  } else {
    renderSceneGrid(grid, data.scenes);
    renderPaginator(paginator, {
      page: data.page,
      pages: data.pages,
      onPage: (p) => navigate(`/star/${slug}${p > 1 ? `?page=${p}` : ''}`),
    });
  }

  const others = models.filter((m) => m.slug !== slug).slice(0, 10);
  if (others.length) {
    const track = h('div', { class: 'rail-track' });
    for (const m of others) track.appendChild(starCard(m));
    wrap.appendChild(h('section', { class: 'rail-wrap', style: { paddingTop: 'var(--s-8)' }, 'aria-label': 'More stars' },
      h('div', { class: 'rail-head' },
        h('h2', null, 'More of the collection'),
        h('a', { class: 'view-all', href: '/stars' }, 'All stars →')),
      track));
  }
}
