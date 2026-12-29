// Favorites: scenes saved on this device (localStorage).

import { h, clear } from '../dom.js';
import { sceneCard } from '../ui/cards.js';
import { emptyBlock } from '../ui/grid.js';
import { getFavorites } from '../store.js';

export default function favoritesView(root, ctx) {
  document.title = 'Favorites — ONYX';
  const wrap = h('div', { class: 'wrap' });
  root.appendChild(wrap);
  const count = h('span', { class: 'count' }, '');
  wrap.appendChild(h('div', { class: 'page-head' }, h('h1', null, 'Favorites'), count));
  const grid = h('div', { class: 'grid-cards' });
  wrap.appendChild(grid);

  const render = () => {
    const list = getFavorites();
    count.textContent = `${list.length} saved`;
    clear(grid);
    if (!list.length) {
      const block = emptyBlock({
        title: 'Nothing saved yet.',
        text: 'Tap the heart on any film and it waits for you here.',
        actionLabel: 'The collection',
        actionHref: '/scenes',
      });
      block.style.gridColumn = '1 / -1';
      grid.appendChild(block);
      return;
    }
    for (const card of list) grid.appendChild(sceneCard(card));
  };
  render();
  const onFav = () => render();
  window.addEventListener('onyx:fav', onFav);
  ctx.signal.addEventListener('abort', () => window.removeEventListener('onyx:fav', onFav));
}
