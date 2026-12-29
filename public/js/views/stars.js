// Stars index: search + A-Z + grid, filtered locally (the full star list is small).

import { h, clear, debounce } from '../dom.js';
import { api } from '../api.js';
import { starCard } from '../ui/cards.js';
import { emptyBlock } from '../ui/grid.js';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export default async function starsView(root, ctx) {
  document.title = 'Stars — ONYX';
  const wrap = h('div', { class: 'wrap' });
  root.appendChild(wrap);
  const count = h('span', { class: 'count' }, '');
  wrap.appendChild(h('div', { class: 'page-head' }, h('h1', null, 'Stars'), count));

  const input = h('input', { class: 'input', type: 'search', placeholder: 'Find a star…', 'aria-label': 'Search stars' });
  const form = h('form', { class: 'search-form', role: 'search' }, input, h('button', { class: 'btn btn-gold', type: 'submit' }, 'Find'));

  const letters = h('div', { class: 'filter-row', role: 'group', 'aria-label': 'Jump to letter' });
  const allBtn = h('button', { class: 'pill on', type: 'button' }, 'All');
  letters.appendChild(allBtn);
  const letterBtns = LETTERS.map((ch) => {
    const btn = h('button', { class: 'pill', type: 'button' }, ch);
    letters.appendChild(btn);
    return { ch, btn };
  });
  wrap.appendChild(h('div', { class: 'filters' }, form, letters));

  const grid = h('div', { class: 'grid-stars' });
  wrap.appendChild(grid);
  grid.append(...starSkeletons(10));

  const data = await api('/api/models', { signal: ctx.signal });
  if (!ctx.isCurrent()) return;
  const all = data.models || [];
  let letter = '';
  let q = '';

  allBtn.addEventListener('click', () => { letter = ''; render(); });
  for (const { ch, btn } of letterBtns) {
    btn.addEventListener('click', () => { letter = letter === ch ? '' : ch; render(); });
  }
  const debounced = debounce(() => { q = input.value.trim(); render(); }, 200);
  input.addEventListener('input', debounced);
  form.addEventListener('submit', (ev) => { ev.preventDefault(); debounced.cancel(); q = input.value.trim(); render(); });

  render();

  function render() {
    allBtn.classList.toggle('on', !letter);
    for (const { ch, btn } of letterBtns) btn.classList.toggle('on', ch === letter);
    const needle = q.toLowerCase();
    const list = all.filter((m) => (!letter || m.name.toUpperCase().startsWith(letter))
      && (!needle || m.name.toLowerCase().includes(needle)));
    count.textContent = `${list.length} star${list.length === 1 ? '' : 's'}`;
    clear(grid);
    if (!list.length) {
      const block = emptyBlock({
        title: 'No star by that name.',
        text: 'Try another letter or spelling.',
        actionLabel: 'All stars',
        onAction: () => { letter = ''; q = ''; input.value = ''; render(); },
      });
      block.style.gridColumn = '1 / -1';
      grid.appendChild(block);
      return;
    }
    for (const model of list) grid.appendChild(starCard(model));
  }
}

function starSkeletons(count) {
  const out = [];
  for (let i = 0; i < count; i++) {
    out.push(h('div', { class: 'skel-card' },
      h('div', { class: 'skeleton', style: { aspectRatio: '4 / 5' } }),
      h('div', { class: 'line skeleton' }),
      h('div', { class: 'line short skeleton' })));
  }
  return out;
}
