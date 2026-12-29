// Watch: native stream with resume, mirror fallback, hotkeys, share, report, up next.

import { h, clear, fmtDate, fmtClock, setMeta, setJsonLd, slugify } from '../dom.js';
import { api } from '../api.js';
import { icon } from '../ui/icons.js';
import { toast } from '../ui/toast.js';
import { sceneCard } from '../ui/cards.js';
import { navigate } from '../router.js';
import { isFavorite, toggleFavorite, recordProgress, historyFor } from '../store.js';
import { emptyBlock, skelCards } from '../ui/grid.js';

const HOTKEYS = 'Space play · ←/→ 5 s · F fullscreen · M mute · N next · R random · S save';

export default async function watchView(root, ctx) {
  const slug = ctx.params[0];
  const wrap = h('div', { class: 'wrap' });
  root.appendChild(wrap);
  wrap.append(...skelCards(4));

  let data;
  try {
    data = await api(`/api/scene/${slug}`, { signal: ctx.signal });
  } catch (err) {
    if (err && err.name === 'AbortError') return;
    clear(wrap);
    wrap.appendChild(emptyBlock({
      title: err && err.status === 404 ? 'This scene has left the vault.' : 'The vault is slow to open.',
      text: 'Try the collection instead.',
      actionLabel: 'Back to the collection',
      actionHref: '/scenes',
    }));
    return;
  }
  if (!ctx.isCurrent()) return;
  const scene = data.scene;
  const related = data.related || [];

  document.title = `${scene.title} — ONYX`;
  setMeta({
    title: `${scene.title} — ONYX`,
    description: `${scene.title} — ${scene.durText} full length, free on ONYX.`,
    canonical: location.href,
  });
  setJsonLd({
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    name: scene.title,
    description: `${scene.title} — ${scene.durText} full-length scene on ONYX.`,
    thumbnailUrl: [location.origin + (scene.thumb || `/api/ph/${scene.id}.svg`)],
    uploadDate: scene.date || undefined,
    duration: isoDuration(scene.runtime),
    contentUrl: `${location.origin}/api/stream/${scene.id}`,
    embedUrl: `${location.origin}/watch/${scene.slug}`,
  });
  ctx.signal.addEventListener('abort', () => setJsonLd(null));

  clear(wrap);
  const layout = h('div', { class: 'watch-layout' });
  wrap.appendChild(layout);
  const left = h('div', { class: 'watch-main' });
  const side = h('aside', { class: 'watch-side' });
  layout.append(left, side);

  left.appendChild(h('div', { class: 'watch-over' },
    h('span', null, `Scene ${scene.id.slice(0, 6).toUpperCase()}`),
    scene.durText ? h('span', { class: 'dim' }, scene.durText) : null,
    scene.date ? h('span', { class: 'dim' }, fmtDate(scene.date)) : null));
  left.appendChild(h('h1', { class: 'watch-title' }, scene.title));

  const theater = h('div', { class: 'theater' });
  const spinner = h('div', { class: 'spinner', 'aria-hidden': 'true' });
  const video = h('video', {
    controls: true,
    playsinline: true,
    preload: 'metadata',
    poster: scene.thumb || `/api/ph/${scene.id}.svg`,
  });
  video.setAttribute('controls', '');
  video.setAttribute('playsinline', '');
  video.src = `/api/stream/${scene.id}`;
  theater.append(video, spinner);

  const prior = historyFor(scene.slug);
  const resumeAt = prior && prior.dur > 0 && prior.pos > 40 && prior.pos < prior.dur * 0.95 ? prior.pos : 0;
  if (resumeAt) {
    const pill = h('button', { class: 'btn btn-gold btn-sm resume-pill', type: 'button' }, `Continue from ${fmtClock(resumeAt)}`);
    pill.addEventListener('click', () => {
      try { video.currentTime = resumeAt; } catch { /* metadata not ready yet */ }
      video.play().catch(() => {});
      pill.remove();
    });
    theater.appendChild(pill);
  }
  left.appendChild(theater);

  video.addEventListener('loadeddata', () => spinner.classList.add('hide'));
  video.addEventListener('canplay', () => spinner.classList.add('hide'));
  video.addEventListener('playing', () => spinner.classList.add('hide'));
  video.addEventListener('waiting', () => spinner.classList.remove('hide'));

  let mirrorTried = false;
  video.addEventListener('error', () => {
    if (mirrorTried) return;
    mirrorTried = true;
    const embed = scene.sources && scene.sources[0] && scene.sources[0].embed;
    spinner.classList.add('hide');
    if (embed) {
      toast('Switching to mirror');
      const frame = h('iframe', { src: embed, allow: 'autoplay; fullscreen', allowfullscreen: true, title: scene.title });
      if (video.parentNode === theater) theater.replaceChild(frame, video);
      window.removeEventListener('keydown', onKey);
    } else {
      toast('This stream is down — try another scene');
    }
  });

  let lastSaved = 0;
  video.addEventListener('timeupdate', () => {
    const t = video.currentTime;
    if (!video.duration || video.seeking) return;
    if (Math.abs(t - lastSaved) < 5) return;
    lastSaved = t;
    recordProgress(cardSnapshot(), t, video.duration);
  });
  const cardSnapshot = () => ({
    slug: scene.slug, id: scene.id, title: scene.title,
    durText: scene.durText, thumb: scene.thumb,
  });
  const saveNow = () => {
    if (video.readyState >= 1 && video.duration > 0 && video.currentTime > 1) {
      recordProgress(cardSnapshot(), video.currentTime, video.duration);
    }
  };
  ctx.signal.addEventListener('abort', saveNow);
  window.addEventListener('pagehide', saveNow);
  ctx.signal.addEventListener('abort', () => window.removeEventListener('pagehide', saveNow));

  left.appendChild(h('div', { class: 'watch-meta' },
    scene.durText ? h('span', { class: 'gold' }, scene.durText) : null,
    scene.sources && scene.sources[0] ? h('span', null, `via ${scene.sources[0].name}`) : null,
    scene.verified && scene.verified.status >= 200 && scene.verified.status < 300
      ? h('span', { class: 'gold' }, 'Verified stream') : null,
  ));

  if (scene.performers && scene.performers.length) {
    const row = h('div', { class: 'watch-perfs' });
    for (const p of scene.performers) row.appendChild(h('a', { href: `/star/${p.slug}` }, icon('user', 14), p.name));
    left.appendChild(row);
  }
  if (scene.tags && scene.tags.length) {
    const row = h('div', { class: 'watch-tags' });
    for (const tag of scene.tags) row.appendChild(h('a', { class: 'pill', href: `/tag/${slugify(tag)}` }, `#${tag}`));
    left.appendChild(row);
  }

  const favBtn = h('button', { class: 'btn', type: 'button' });
  const paintFav = () => {
    const on = isFavorite(scene.slug);
    clear(favBtn);
    favBtn.append(icon(on ? 'heart-filled' : 'heart', 15), on ? 'Saved' : 'Save');
  };
  paintFav();
  favBtn.addEventListener('click', () => {
    const on = toggleFavorite(scene);
    paintFav();
    toast(on ? 'Saved to favorites' : 'Removed from favorites');
  });

  const copyBtn = h('button', { class: 'btn btn-ghost', type: 'button' }, icon('copy', 15), 'Copy link');
  copyBtn.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(location.href); toast('Link copied'); }
    catch { toast('Could not copy'); }
  });

  const shareX = h('a', {
    class: 'btn btn-ghost',
    href: `https://twitter.com/intent/tweet?url=${encodeURIComponent(location.href)}&text=${encodeURIComponent(scene.title)}`,
    target: '_blank',
    rel: 'noopener',
  }, icon('external', 15), 'Share on X');

  const reportBtn = h('button', { class: 'btn btn-ghost', type: 'button' }, icon('flag', 15), 'Report a broken stream');
  reportBtn.addEventListener('click', () => {
    fetch('/api/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: scene.id,
        source: scene.sources && scene.sources[0] ? scene.sources[0].src : '',
        note: 'broken stream',
      }),
    }).then((r) => {
      if (!r.ok) throw new Error('http');
      toast('Reported — thank you');
    }).catch(() => toast('Report failed — try again'));
  });

  left.appendChild(h('div', { class: 'watch-actions' }, favBtn, copyBtn, shareX, reportBtn));
  left.appendChild(h('div', { class: 'watch-credit' },
    'Full length — streaming from ',
    h('span', { class: 'gold' }, scene.sources && scene.sources[0] ? scene.sources[0].name : 'the host'),
    scene.sources && scene.sources[0] && scene.sources[0].page
      ? h('a', { href: scene.sources[0].page, target: '_blank', rel: 'noopener', style: { marginLeft: '10px', textDecoration: 'underline' } }, 'source page')
      : null));
  left.appendChild(h('div', { class: 'watch-credit', style: { marginTop: '10px' } }, HOTKEYS));

  if (related.length) {
    side.appendChild(h('h2', null, 'Up next'));
    const stack = h('div', { class: 'side-rail' });
    for (const card of related) stack.appendChild(sceneCard(card));
    side.appendChild(stack);
  }

  function onKey(ev) {
    const el = ev.target;
    const tagName = el && el.tagName ? el.tagName : '';
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(tagName) || (el && el.isContentEditable)) return;
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const key = ev.key;
    if (key === ' ' || key === 'Spacebar') {
      ev.preventDefault();
      if (video.paused) video.play().catch(() => {});
      else video.pause();
    } else if (key === 'ArrowLeft') {
      ev.preventDefault();
      video.currentTime = Math.max(0, video.currentTime - 5);
    } else if (key === 'ArrowRight') {
      ev.preventDefault();
      video.currentTime = Math.min(video.duration || Number.MAX_SAFE_INTEGER, video.currentTime + 5);
    } else if (key === 'f' || key === 'F') {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (theater.requestFullscreen) theater.requestFullscreen().catch(() => {});
    } else if (key === 'm' || key === 'M') {
      video.muted = !video.muted;
    } else if (key === 'n' || key === 'N') {
      if (related[0]) navigate(`/watch/${related[0].slug}`);
    } else if (key === 'r' || key === 'R') {
      api('/api/random').then((r) => { if (r && r.slug) navigate(`/watch/${r.slug}`); }).catch(() => {});
    } else if (key === 's' || key === 'S') {
      favBtn.click();
    }
  }
  window.addEventListener('keydown', onKey);
  ctx.signal.addEventListener('abort', () => window.removeEventListener('keydown', onKey));
}

function isoDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return `PT${hh ? `${hh}H` : ''}${mm ? `${mm}M` : ''}${ss || (!hh && !mm) ? `${ss}S` : ''}`;
}
