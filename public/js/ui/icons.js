// Hand-made inline SVG sprite: 1.5 px stroke, 24 px grid, no icon library.

const ICONS = {
  diamond: '<path d="M12 3 L20 9.5 L12 21 L4 9.5 Z"/><path d="M4 9.5 H20 M12 3 L8.5 9.5 L12 21 L15.5 9.5 Z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M16.5 16.5 L21 21"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="2"/><circle cx="8.5" cy="8.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="15.5" cy="15.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none"/>',
  heart: '<path d="M12 20 C12 20 4 14.5 4 8.8 C4 6 6.2 4 8.7 4 C10.2 4 11.4 4.8 12 5.8 C12.6 4.8 13.8 4 15.3 4 C17.8 4 20 6 20 8.8 C20 14.5 12 20 12 20 Z"/>',
  'heart-filled': '<path d="M12 20 C12 20 4 14.5 4 8.8 C4 6 6.2 4 8.7 4 C10.2 4 11.4 4.8 12 5.8 C12.6 4.8 13.8 4 15.3 4 C17.8 4 20 6 20 8.8 C20 14.5 12 20 12 20 Z"/>',
  play: '<path d="M8 5 L19 12 L8 19 Z" fill="currentColor" stroke="none"/>',
  menu: '<path d="M4 7 H20 M4 12 H20 M4 17 H20"/>',
  x: '<path d="M6 6 L18 18 M18 6 L6 18"/>',
  'arrow-left': '<path d="M19 12 H5 M11 6 L5 12 L11 18"/>',
  'arrow-right': '<path d="M5 12 H19 M13 6 L19 12 L13 18"/>',
  'chevron-left': '<path d="M14 6 L8 12 L14 18"/>',
  'chevron-right': '<path d="M10 6 L16 12 L10 18"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7 V12 L15.5 14"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15 V6 a2 2 0 0 1 2 -2 h9"/>',
  flag: '<path d="M5 21 V4 M5 4 H16 L14 8 L16 12 H5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 20 C4 15.6 7.6 13 12 13 C16.4 13 20 15.6 20 20"/>',
  tag: '<path d="M20 13 L13 20 L3 10 V4 H9 L20 13 Z"/><circle cx="7.5" cy="8.5" r="1.3"/>',
  external: '<path d="M14 4 H20 V10 M20 4 L11 13 M9 6 H5 V19 H18 V15"/>',
};

export function icon(name, size = 20) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', name === 'heart-filled' || name === 'play' ? 'currentColor' : 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.5');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ICONS[name] || '';
  return svg;
}
