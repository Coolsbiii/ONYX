// In-brand 404 for any unknown path.

import { h } from '../dom.js';
import { icon } from '../ui/icons.js';

export default function notFoundView(root) {
  document.title = '404 — ONYX';
  const wrap = h('div', { class: 'wrap' }, h('section', { class: 'notfound' },
    h('span', { class: 'code' }, '404 · NOT IN THE VAULT'),
    h('h1', null, 'This scene has left the vault.'),
    h('p', null, 'The link is dead or the film moved. The collection is still open.'),
    h('div', { class: 'row' },
      h('a', { class: 'btn btn-gold', href: '/scenes' }, icon('play', 14), 'The collection'),
      h('a', { class: 'btn', href: '/' }, 'Home'),
      h('a', { class: 'btn btn-ghost', href: '/random' }, icon('dice', 15), 'Random film')),
  ));
  root.appendChild(wrap);
}
