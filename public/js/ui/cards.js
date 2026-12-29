// Scene and star cards: poster with duration pill, hover play pill, fav button,
// 2-line title clamp. Thumb fails over to the on-brand SVG placeholder.

import { h, clear, durTextOf } from '../dom.js';
import { icon } from './icons.js';
import { toast } from './toast.js';
import { isFavorite, toggleFavorite } from '../store.js';

export function posterImg(id, src, alt) {
  const fallback = `/api/ph/${encodeURIComponent(id || 'none')}.svg`;
  const img = h('img', {
    src: src || fallback,
    alt: alt || '',
    loading: 'lazy',
    decoding: 'async',
    draggable: 'false',
  });
  img.addEventListener('load', () => img.classList.add('loaded'));
  if (src) {
    img.addEventListener('error', () => {
      if (img.dataset.fell !== '1') {
        img.dataset.fell = '1';
        img.setAttribute('src', fallback);
      }
    });
  }
  return img;
}

export function sceneCard(card) {
  const durText = durTextOf(card);
  const link = h('a', { class: 'card', href: `/watch/${card.slug}`, 'aria-label': card.title });
  const poster = h('div', { class: 'poster' }, posterImg(card.id || card.slug, card.thumb, card.title));
  if (durText) poster.appendChild(h('span', { class: 'dur-pill' }, durText));
  poster.appendChild(h('span', { class: 'play-pill' }, durText ? `PLAY · ${durText}` : 'PLAY'));

  const fav = h('button', { class: 'fav-btn', type: 'button', 'aria-label': 'Save to favorites', title: 'Save' });
  const paint = (on) => {
    fav.classList.toggle('on', on);
    clear(fav);
    fav.appendChild(icon(on ? 'heart-filled' : 'heart', 17));
  };
  paint(isFavorite(card.slug));
  fav.addEventListener('click', (ev) => {
    ev.preventDefault();
    ev.stopPropagation();
    const on = toggleFavorite(card);
    paint(on);
    toast(on ? 'Saved to favorites' : 'Removed from favorites');
  });
  poster.appendChild(fav);

  link.appendChild(poster);
  link.appendChild(h('div', { class: 'card-title' }, card.title));
  const names = Array.isArray(card.performers) ? card.performers.map((p) => p && p.name).filter(Boolean) : [];
  if (names.length) {
    link.appendChild(h('div', { class: 'card-sub' }, h('span', { class: 'card-perf' }, names.slice(0, 2).join(' · '))));
  } else if (card.srcName) {
    link.appendChild(h('div', { class: 'card-sub' }, card.srcName));
  }
  return link;
}

export function starCard(model) {
  const link = h('a', { class: 'star-card', href: `/star/${model.slug}`, 'aria-label': model.name });
  link.append(
    h('div', { class: 'portrait' }, posterImg(model.id || model.slug, model.thumb, model.name)),
    h('div', { class: 'name' }, model.name),
    h('div', { class: 'count' }, `${model.count == null ? 0 : model.count} scenes`),
  );
  return link;
}
