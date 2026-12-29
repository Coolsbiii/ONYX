// Grid + paginator + skeleton helpers shared by every listing view.

import { h, clear } from '../dom.js';
import { sceneCard } from './cards.js';

export function renderSceneGrid(container, cards) {
  clear(container);
  for (const card of cards) container.appendChild(sceneCard(card));
}

export function renderPaginator(container, { page, pages, onPage }) {
  clear(container);
  if (!pages || pages <= 1) return;
  const btn = (label, target, opts = {}) => {
    const b = h('button', {
      class: `page-btn${opts.on ? ' on' : ''}`,
      type: 'button',
      disabled: opts.disabled || null,
      'aria-label': opts.label || null,
      'aria-current': opts.on ? 'page' : null,
    }, String(label));
    b.addEventListener('click', () => { if (!opts.disabled && !opts.on) onPage(target); });
    return b;
  };
  container.appendChild(btn('←', page - 1, { disabled: page <= 1, label: 'Previous page' }));
  for (const n of pageWindow(page, pages)) {
    if (n === '…') container.appendChild(h('span', { class: 'page-gap' }, '…'));
    else container.appendChild(btn(n, n, { on: n === page, label: `Page ${n}` }));
  }
  container.appendChild(btn('→', page + 1, { disabled: page >= pages, label: 'Next page' }));
}

function pageWindow(page, pages) {
  const wanted = new Set([1, pages, page - 1, page, page + 1]);
  const sorted = [...wanted].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  const out = [];
  let prev = 0;
  for (const n of sorted) {
    if (n - prev > 1) out.push('…');
    out.push(n);
    prev = n;
  }
  return out;
}

export function skelCards(count = 12) {
  const out = [];
  for (let i = 0; i < count; i++) {
    out.push(h('div', { class: 'skel-card' },
      h('div', { class: 'poster skeleton' }),
      h('div', { class: 'line skeleton' }),
      h('div', { class: 'line short skeleton' }),
    ));
  }
  return out;
}

export function emptyBlock({ title, text, actionLabel, actionHref, onAction }) {
  const action = actionLabel
    ? (onAction
      ? h('button', { class: 'btn btn-gold', type: 'button', onclick: onAction }, actionLabel)
      : h('a', { class: 'btn btn-gold', href: actionHref }, actionLabel))
    : null;
  return h('div', { class: 'empty' }, h('h2', null, title), h('p', null, text), action);
}
