// Bottom pill toasts — short, mono, gone in a couple of seconds.

export function toast(message, { ms = 2600 } = {}) {
  const host = document.getElementById('toasts');
  if (!host) return;
  const node = document.createElement('div');
  node.className = 'toast';
  node.textContent = message;
  host.appendChild(node);
  setTimeout(() => { if (node.parentNode) node.parentNode.removeChild(node); }, ms);
}
