// The age gate: first visit only, remembered in localStorage.

import { h } from '../dom.js';
import { icon } from './icons.js';
import { isAgeOk, setAgeOk } from '../store.js';

export function showAgeGate() {
  if (isAgeOk()) return;
  document.body.classList.add('gated');
  const gate = h('div', { class: 'agegate', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Age verification' });
  const inner = h('div', { class: 'agegate-inner' },
    h('span', { class: 'wordmark' }, icon('diamond', 34), 'ONYX'),
    h('h1', null, 'The vault opens after dark.'),
    h('p', null, '18+ only — enter'),
    h('div', { class: 'row' },
      h('button', {
        class: 'btn btn-gold',
        type: 'button',
        onclick: () => {
          setAgeOk();
          document.body.classList.remove('gated');
          gate.remove();
        },
      }, 'Enter'),
      h('a', { class: 'btn btn-ghost', href: 'https://www.google.com', rel: 'noopener' }, 'Leave'),
    ),
  );
  gate.appendChild(inner);
  document.body.appendChild(gate);
  const enter = inner.querySelector('button');
  if (enter) enter.focus();
}
