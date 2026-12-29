// Sticky header: wordmark, nav, search, random, favorites badge, mobile sheet.

import { h, clear } from '../dom.js';
import { icon } from './icons.js';
import { api } from '../api.js';
import { navigate } from '../router.js';
import { getFavorites } from '../store.js';
import { toast } from './toast.js';

export function mountChrome(host) {
  clear(host);
  const favBadge = h('span', { class: 'badge', hidden: true });
  const favLink = h('a', { class: 'icon-btn', href: '/favorites', 'aria-label': 'Favorites' }, icon('heart', 20), favBadge);

  const randomBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Random scene', title: 'Random scene' }, icon('dice', 20));
  randomBtn.addEventListener('click', async () => {
    try {
      const r = await api('/api/random');
      if (r && r.slug) navigate(`/watch/${r.slug}`);
    } catch {
      toast('No scene to pick yet');
    }
  });

  const paletteBtn = h('button', { class: 'kbd-hint', type: 'button', 'aria-label': 'Search the vault' }, '⌘K SEARCH');
  paletteBtn.addEventListener('click', () => window.dispatchEvent(new Event('onyx:palette')));

  const menuBtn = h('button', { class: 'icon-btn only-mobile', type: 'button', 'aria-label': 'Open menu' }, icon('menu', 20));
  menuBtn.addEventListener('click', openSheet);

  host.appendChild(h('div', { class: 'head-inner' },
    h('a', { class: 'wordmark', href: '/', 'aria-label': 'ONYX — home' }, icon('diamond', 18), 'ONYX'),
    h('nav', { class: 'nav', 'aria-label': 'Primary' },
      h('a', { href: '/scenes', 'data-nav': '/scenes' }, 'Scenes'),
      h('a', { href: '/stars', 'data-nav': '/stars' }, 'Stars'),
      h('a', { href: '/tags', 'data-nav': '/tags' }, 'Tags'),
    ),
    h('div', { class: 'head-tools' },
      paletteBtn,
      h('a', { class: 'icon-btn', href: '/search', 'aria-label': 'Search' }, icon('search', 20)),
      randomBtn,
      favLink,
      menuBtn,
    ),
  ));

  const onScroll = () => host.classList.toggle('scrolled', window.scrollY > 24);
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const updateFav = () => {
    const n = getFavorites().length;
    favBadge.hidden = n === 0;
    favBadge.textContent = n > 99 ? '99+' : String(n);
  };
  window.addEventListener('onyx:fav', updateFav);
  updateFav();
}

export function setActiveNav(pathname) {
  for (const a of document.querySelectorAll('.nav a[data-nav]')) {
    const target = a.dataset.nav;
    if (pathname === target || pathname.startsWith(target + '/')) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}

function openSheet() {
  const sheet = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Menu' });
  const closeBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close menu' }, icon('x', 22));
  closeBtn.addEventListener('click', () => sheet.remove());
  const links = [
    ['Scenes', '/scenes'], ['Stars', '/stars'], ['Tags', '/tags'],
    ['Search', '/search'], ['Favorites', '/favorites'], ['History', '/history'],
    ['Random', '/random'],
  ];
  const nav = h('nav', { 'aria-label': 'Menu' });
  for (const [label, href] of links) nav.appendChild(h('a', { href }, label));
  sheet.append(
    h('div', { class: 'sheet-head' },
      h('a', { class: 'wordmark', href: '/' }, icon('diamond', 18), 'ONYX'),
      closeBtn),
    nav,
  );
  sheet.addEventListener('click', (ev) => {
    const t = ev.target;
    if ((t.closest && t.closest('a[href]')) || (t.closest && t.closest('button'))) sheet.remove();
  });
  document.body.appendChild(sheet);
}
