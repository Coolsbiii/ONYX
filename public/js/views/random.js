// /random: roll a film and jump straight to it.

import { h } from '../dom.js';
import { api } from '../api.js';
import { navigate } from '../router.js';
import { toast } from '../ui/toast.js';

export default async function randomView(root, ctx) {
  root.appendChild(h('div', { class: 'wrap' }, h('div', { class: 'empty' }, h('h2', null, 'Rolling the dice…'))));
  try {
    const r = await api('/api/random', { signal: ctx.signal });
    if (!ctx.isCurrent()) return;
    if (r && r.slug) {
      navigate(`/watch/${r.slug}`, { replace: true });
      return;
    }
    throw new Error('no slug');
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    toast('No scene to pick yet');
    navigate('/scenes', { replace: true });
  }
}
