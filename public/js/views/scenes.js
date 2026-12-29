// The collection: search, duration pills, sort, active chips, paginated grid.

import { h, clear } from '../dom.js';
import { api } from '../api.js';
import { navigate, buildUrl } from '../router.js';
import { renderSceneGrid, renderPaginator, skelCards, emptyBlock } from '../ui/grid.js';

const DUR_PILLS = [['20-30', '20–30 min'], ['30-45', '30–45 min'], ['45-60', '45–60 min'], ['60-', '60+ min']];
const SORTS = [['new', 'Newest'], ['long', 'Longest'], ['az', 'A–Z']];

export default async function scenesView(root, ctx) {
  document.title = 'Scenes — ONYX';
  const q0 = ctx.query;
  const state = {
    q: q0.get('q') || '',
    performer: q0.get('performer') || '',
    tag: q0.get('tag') || '',
    dur: q0.get('dur') || '',
    sort: q0.get('sort') || 'new',
    page: Math.max(1, parseInt(q0.get('page') || '1', 10) || 1),
  };

  const wrap = h('div', { class: 'wrap' });
  root.appendChild(wrap);
  const count = h('span', { class: 'count' }, '');
  wrap.appendChild(h('div', { class: 'page-head' }, h('h1', null, 'The collection'), count));

  const input = h('input', {
    class: 'input', type: 'search', placeholder: 'Search titles and stars…',
    value: state.q, 'aria-label': 'Search the collection',
  });
  const form = h('form', { class: 'search-form', role: 'search' },
    input, h('button', { class: 'btn btn-gold', type: 'submit' }, 'Search'));
  form.addEventListener('submit', (ev) => { ev.preventDefault(); apply({ q: input.value.trim(), page: 1 }); });

  const durRow = h('div', { class: 'filter-row' }, h('span', { class: 'label' }, 'Length'));
  for (const [value, label] of DUR_PILLS) {
    const b = h('button', {
      class: `pill${state.dur === value ? ' on' : ''}`,
      type: 'button',
      'aria-pressed': state.dur === value ? 'true' : 'false',
    }, label);
    b.addEventListener('click', () => apply({ dur: state.dur === value ? '' : value, page: 1 }));
    durRow.appendChild(b);
  }

  const sortSelect = h('select', { class: 'input', 'aria-label': 'Sort', style: { width: 'auto', minWidth: '150px' } });
  for (const [value, label] of SORTS) {
    sortSelect.appendChild(h('option', { value, selected: state.sort === value ? '' : null }, label));
  }
  sortSelect.addEventListener('change', () => apply({ sort: sortSelect.value, page: 1 }));
  const sortRow = h('div', { class: 'filter-row' }, h('span', { class: 'label' }, 'Sort'), sortSelect);

  const chips = h('div', { class: 'active-chips' });
  wrap.appendChild(h('div', { class: 'filters' }, form, durRow, sortRow, chips));

  const grid = h('div', { class: 'grid-cards' });
  const paginator = h('div', { class: 'pagination' });
  wrap.append(grid, paginator);

  paintChips();
  grid.append(...skelCards(12));

  const params = new URLSearchParams();
  params.set('page', String(state.page));
  params.set('per', '48');
  if (state.q) params.set('q', state.q);
  if (state.performer) params.set('performer', state.performer);
  if (state.tag) params.set('tag', state.tag);
  if (state.dur) params.set('dur', state.dur);
  params.set('sort', state.sort);

  let data;
  try {
    data = await api(`/api/scenes?${params.toString()}`, { signal: ctx.signal });
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    clear(grid);
    const block = emptyBlock({ title: 'The shelves are stuck.', text: 'Try reloading the page.', actionLabel: 'Reload', onAction: () => window.location.reload() });
    block.style.gridColumn = '1 / -1';
    grid.appendChild(block);
    return;
  }
  if (!ctx.isCurrent()) return;
  count.textContent = `${data.total} film${data.total === 1 ? '' : 's'}`;
  if (!data.scenes.length) {
    clear(grid);
    const block = emptyBlock({
      title: 'Nothing in the vault matches that.',
      text: 'Loosen a filter or try another name.',
      actionLabel: 'Clear filters',
      actionHref: '/scenes',
    });
    block.style.gridColumn = '1 / -1';
    grid.appendChild(block);
    return;
  }
  renderSceneGrid(grid, data.scenes);
  renderPaginator(paginator, { page: data.page, pages: data.pages, onPage: (page) => apply({ page }) });

  function paintChips() {
    clear(chips);
    const add = (label, key) => {
      chips.appendChild(h('span', { class: 'active-chip' },
        label,
        h('button', { type: 'button', 'aria-label': `Remove ${label}`, onclick: () => apply({ [key]: '', page: 1 }) }, '×')));
    };
    if (state.q) add(`“${state.q}”`, 'q');
    if (state.performer) add(`star: ${state.performer.replace(/-/g, ' ')}`, 'performer');
    if (state.tag) add(`tag: ${state.tag}`, 'tag');
    if (state.dur) add(`length: ${state.dur} min`, 'dur');
  }

  function apply(updates) {
    const next = { ...state, ...updates };
    navigate(buildUrl('/scenes', {
      q: next.q,
      performer: next.performer,
      tag: next.tag,
      dur: next.dur,
      sort: next.sort === 'new' ? '' : next.sort,
      page: next.page > 1 ? next.page : '',
    }));
  }
}
