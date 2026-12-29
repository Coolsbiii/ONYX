// Tags index: the whole tag cloud.

import { h } from '../dom.js';
import { api } from '../api.js';

export default async function tagsView(root, ctx) {
  document.title = 'Tags — ONYX';
  const wrap = h('div', { class: 'wrap' });
  root.appendChild(wrap);
  const count = h('span', { class: 'count' }, '');
  wrap.appendChild(h('div', { class: 'page-head' }, h('h1', null, 'Tags'), count));

  const data = await api('/api/tags', { signal: ctx.signal });
  if (!ctx.isCurrent()) return;
  const tags = data.tags || [];
  count.textContent = `${tags.length} tags`;
  const cloud = h('div', { class: 'tag-cloud' });
  for (const t of tags) cloud.appendChild(h('a', { href: `/tag/${t.key}` }, t.label, h('span', { class: 'n' }, String(t.count))));
  wrap.appendChild(cloud);
}
