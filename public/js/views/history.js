// History: continue-watching list with progress bars, kept on this device.

import { h, clear, fmtClock } from '../dom.js';
import { posterImg } from '../ui/cards.js';
import { emptyBlock } from '../ui/grid.js';
import { getHistory, clearHistory } from '../store.js';

export default function historyView(root, ctx) {
  document.title = 'History — ONYX';
  const wrap = h('div', { class: 'wrap' });
  root.appendChild(wrap);
  const count = h('span', { class: 'count' }, '');
  const clearBtn = h('button', { class: 'btn btn-ghost btn-sm', type: 'button' }, 'Clear history');
  wrap.appendChild(h('div', { class: 'page-head' },
    h('h1', null, 'History'),
    h('div', { style: { display: 'flex', alignItems: 'center', gap: '14px' } }, count, clearBtn)));
  const grid = h('div', { class: 'grid-cards' });
  wrap.appendChild(grid);

  const render = () => {
    const list = getHistory();
    count.textContent = `${list.length} watched`;
    clear(grid);
    if (!list.length) {
      clearBtn.hidden = true;
      const block = emptyBlock({
        title: 'Nothing watched yet.',
        text: 'Start a film and it will wait for you here.',
        actionLabel: 'The collection',
        actionHref: '/scenes',
      });
      block.style.gridColumn = '1 / -1';
      grid.appendChild(block);
      return;
    }
    clearBtn.hidden = false;
    for (const entry of list) {
      const pct = entry.dur > 0 ? Math.min(100, Math.round((entry.pos / entry.dur) * 100)) : 0;
      grid.appendChild(h('a', { class: 'card', href: `/watch/${entry.slug}` },
        h('div', { class: 'poster' },
          posterImg(entry.id || entry.slug, entry.thumb, entry.title),
          entry.durText ? h('span', { class: 'dur-pill' }, entry.durText) : null),
        h('div', { class: 'card-title' }, entry.title),
        h('div', { class: 'progress' }, h('i', { style: { width: `${Math.max(4, pct)}%` } })),
        h('div', { class: 'card-sub' }, `Continue from ${fmtClock(entry.pos)} · ${pct}%`)));
    }
  };
  clearBtn.addEventListener('click', () => {
    clearHistory();
    render();
  });
  render();
  const onHist = () => render();
  window.addEventListener('onyx:hist', onHist);
  ctx.signal.addEventListener('abort', () => window.removeEventListener('onyx:hist', onHist));
}
