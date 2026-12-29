// Horizontal snap rails with a section head and a "View all" link.

import { h } from '../dom.js';
import { sceneCard, starCard } from './cards.js';

export function rail({ title, cards, href, kind = 'scene' }) {
  if (!Array.isArray(cards) || !cards.length) return null;
  const render = kind === 'star' ? starCard : sceneCard;
  const track = h('div', { class: 'rail-track' });
  for (const card of cards) track.appendChild(render(card));
  const head = h('div', { class: 'rail-head' },
    title ? h('h2', null, title) : null,
    href ? h('a', { class: 'view-all', href }, 'View all →') : null,
  );
  return h('section', { class: 'rail-wrap', 'aria-label': title || 'collection rail' }, head, track);
}
