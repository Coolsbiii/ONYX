// Home: Cover Story hero, performer marquee, continue-watching, shelves, tags.

import { h, clear, fmtDate, fmtClock } from '../dom.js';
import { api } from '../api.js';
import { icon } from '../ui/icons.js';
import { posterImg } from '../ui/cards.js';
import { rail } from '../ui/rail.js';
import { emptyBlock } from '../ui/grid.js';
import { getHistory } from '../store.js';

export default async function homeView(root, ctx) {
  document.title = 'ONYX — Pure ebony. Full length. Always.';
  const wrap = h('div', { class: 'wrap home' });
  root.appendChild(wrap);
  const heroSlot = h('div');
  const shelves = h('div', { class: 'shelves' });
  wrap.append(heroSlot, shelves);
  heroSlot.appendChild(h('div', { class: 'skeleton', style: { height: '58vh', minHeight: '320px' } }));

  const [fresh, longRes, midRes, modelsRes, tagsRes] = await Promise.all([
    api('/api/scenes?sort=new&per=12', { signal: ctx.signal }),
    api('/api/scenes?sort=long&dur=60-&per=12', { signal: ctx.signal }),
    api('/api/scenes?sort=new&dur=30-45&per=12', { signal: ctx.signal }),
    api('/api/models', { signal: ctx.signal }),
    api('/api/tags', { signal: ctx.signal }),
  ]);
  if (!ctx.isCurrent()) return;
  clear(heroSlot);

  if (!fresh.total) {
    const block = emptyBlock({
      title: 'The vault is being stocked.',
      text: 'The catalogue is empty right now — the crawler is filling the shelves. Check back shortly.',
      actionLabel: 'Search anyway',
      actionHref: '/search',
    });
    wrap.appendChild(block);
    return;
  }

  const featured = pickDaily((fresh.scenes || []).slice(0, 12));
  if (featured) heroSlot.appendChild(buildHero(featured));

  const topStars = (modelsRes.models || []).slice(0, 14);
  if (topStars.length) wrap.insertBefore(buildMarquee(topStars), shelves);

  const history = getHistory().slice(0, 10);
  if (history.length) shelves.appendChild(buildContinueRail(history));

  const add = (node) => { if (node) shelves.appendChild(node); };
  add(rail({ title: 'New to the vault', cards: fresh.scenes, href: '/scenes' }));
  add(rail({ title: 'Long & uncut', cards: longRes.scenes, href: '/scenes?dur=60-' }));
  add(rail({ title: 'Between 30 and 45', cards: midRes.scenes, href: '/scenes?dur=30-45' }));
  add(rail({ title: 'Stars of the collection', cards: topStars, href: '/stars', kind: 'star' }));

  const tags = (tagsRes.tags || []).slice(0, 20);
  if (tags.length) {
    shelves.appendChild(h('section', { class: 'rail-wrap', 'aria-label': 'By tag' },
      h('div', { class: 'rail-head' },
        h('h2', null, 'By tag'),
        h('a', { class: 'view-all', href: '/tags' }, 'All tags →')),
      h('div', { class: 'tag-cloud' }, tags.map((t) => h('a', { href: `/tag/${t.key}` },
        t.label, h('span', { class: 'n' }, String(t.count)))))));
  }
}

function pickDaily(list) {
  if (!list.length) return null;
  const now = new Date();
  const seed = now.getUTCFullYear() * 10000 + (now.getUTCMonth() + 1) * 100 + now.getUTCDate();
  return list[seed % list.length];
}

function buildHero(scene) {
  const perfNames = (scene.performers || []).map((p) => p.name).join('  ·  ');
  const img = posterImg(scene.id, scene.thumb, scene.title);
  img.setAttribute('loading', 'eager');
  const art = h('a', { class: 'hero-art', href: `/watch/${scene.slug}`, tabindex: '-1', 'aria-hidden': 'true' }, img);
  return h('section', { class: 'hero', 'aria-label': 'Cover story' },
    h('div', { class: 'hero-copy' },
      h('div', { class: 'hero-overline' },
        h('span', { class: 'overline' }, 'Cover story'),
        h('span', { class: 'rule' })),
      h('h1', null, scene.title),
      perfNames ? h('div', { class: 'hero-perfs' }, perfNames) : null,
      h('div', { class: 'hero-meta' },
        scene.durText ? h('span', null, scene.durText) : null,
        scene.date ? h('span', null, fmtDate(scene.date)) : null,
        scene.srcName ? h('span', null, scene.srcName) : null),
      h('div', { class: 'hero-actions' },
        h('a', { class: 'btn btn-gold', href: `/watch/${scene.slug}` }, icon('play', 14), 'Play the film'),
        h('a', { class: 'btn', href: '/scenes' }, 'Enter the collection')),
    ),
    art,
  );
}

function buildMarquee(models) {
  const track = h('div', { class: 'marquee-track' });
  for (let pass = 0; pass < 2; pass++) {
    for (const model of models) {
      track.append(h('span', null, model.name), h('span', { class: 'dot', 'aria-hidden': 'true' }, '◆'));
    }
  }
  return h('div', { class: 'marquee', 'aria-hidden': 'true' }, track);
}

function buildContinueRail(history) {
  const track = h('div', { class: 'rail-track' });
  for (const entry of history) {
    const pct = entry.dur > 0 ? Math.min(100, Math.round((entry.pos / entry.dur) * 100)) : 0;
    track.appendChild(h('a', { class: 'card', href: `/watch/${entry.slug}` },
      h('div', { class: 'poster' },
        posterImg(entry.id || entry.slug, entry.thumb, entry.title),
        entry.durText ? h('span', { class: 'dur-pill' }, entry.durText) : null),
      h('div', { class: 'card-title' }, entry.title),
      h('div', { class: 'progress' }, h('i', { style: { width: `${Math.max(4, pct)}%` } })),
      h('div', { class: 'card-sub' }, `Continue from ${fmtClock(entry.pos)}`)));
  }
  return h('section', { class: 'rail-wrap', 'aria-label': 'Continue watching' },
    h('div', { class: 'rail-head' },
      h('h2', null, 'Continue watching'),
      h('a', { class: 'view-all', href: '/history' }, 'History →')),
    track);
}
