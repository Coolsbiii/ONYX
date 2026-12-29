// Boot: chrome, footer, palette, age gate, routes.

import { route, startRouter } from './router.js';
import { mountChrome, setActiveNav } from './ui/header.js';
import { showAgeGate } from './ui/agegate.js';
import { initPalette } from './ui/palette.js';
import { h } from './dom.js';
import { icon } from './ui/icons.js';

import homeView from './views/home.js';
import scenesView from './views/scenes.js';
import watchView from './views/watch.js';
import starsView from './views/stars.js';
import starView from './views/star.js';
import tagsView from './views/tags.js';
import tagView from './views/tag.js';
import searchView from './views/search.js';
import favoritesView from './views/favorites.js';
import historyView from './views/history.js';
import legalView from './views/legal.js';
import notFoundView from './views/notfound.js';
import randomView from './views/random.js';

mountChrome(document.getElementById('chrome'));
appendFooter();
initPalette();
window.addEventListener('onyx:routed', (ev) => setActiveNav(ev.detail.path));
showAgeGate();

route(/^\/$/, homeView);
route(/^\/scenes$/, scenesView);
route(/^\/watch\/([a-z0-9-]+)$/, watchView);
route(/^\/stars$/, starsView);
route(/^\/star\/([a-z0-9-]+)$/, starView);
route(/^\/tags$/, tagsView);
route(/^\/tag\/([a-z0-9-]+)$/, tagView);
route(/^\/search$/, searchView);
route(/^\/favorites$/, favoritesView);
route(/^\/history$/, historyView);
route(/^\/random$/, randomView);
route(/^\/(2257|dmca|terms|privacy|contact)$/, legalView);
route(/.*/, notFoundView);

startRouter();

function appendFooter() {
  const foot = h('footer', { class: 'site-foot' },
    h('div', { class: 'wrap' },
      h('div', { class: 'foot-grid' },
        h('div', { class: 'foot-brand' },
          h('a', { class: 'wordmark', href: '/', 'aria-label': 'ONYX home' }, icon('diamond', 18), 'ONYX'),
          h('p', null, 'Pure ebony. Full length. Always. Every film in the collection streams in full from its free host — no teasers, no trailers.')),
        footCol('The vault', [
          ['Scenes', '/scenes'], ['Stars', '/stars'], ['Tags', '/tags'],
          ['Random film', '/random'], ['Favorites', '/favorites'], ['History', '/history'], ['Search', '/search'],
        ]),
        footCol('By length', [
          ['20–30 min', '/scenes?dur=20-30'], ['30–45 min', '/scenes?dur=30-45'],
          ['45–60 min', '/scenes?dur=45-60'], ['60+ min', '/scenes?dur=60-'],
          ['Longest first', '/scenes?sort=long'],
        ]),
        footCol('Legal', [
          ['18 U.S.C. § 2257', '/2257'], ['DMCA', '/dmca'], ['Terms', '/terms'],
          ['Privacy', '/privacy'], ['Contact', '/contact'],
        ]),
      ),
      h('div', { class: 'foot-legal' },
        h('span', null, `© ${new Date().getFullYear()} ONYX — all performers 18+ adults`),
        h('span', { class: 'badge-18' }, '18+')),
    ),
  );
  document.body.insertBefore(foot, document.getElementById('toasts'));
}

function footCol(title, links) {
  const col = h('div', { class: 'foot-col' }, h('h3', null, title));
  for (const [label, href] of links) col.appendChild(h('a', { href }, label));
  return col;
}
