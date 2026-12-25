// Line icons for the interface, and the two drawn icons macOS asks for.
const PATHS = {
  mic: 'M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7',
  stop: 'M7 7h10v10H7z', close: 'M6 6l12 12M18 6 6 18', back: 'M14.5 5.5 8 12l6.5 6.5',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M13 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  hide: 'M5 12h14', shrink: 'M4 15h16v5H4zM12 4v7M8.5 7.5 12 11l3.5-3.5', grow: 'M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1', tidy: 'M4 20 14.5 9.5M16 4v4M14 6h4M20 11v3M18.5 12.5h3M8 4v2M7 5h2',
  save: 'M6 3.5h9l4 4v13H6zM12 10v7M9 14l3 3 3-3', trash: 'M4.5 6.5h15M9.5 6.5v-3h5v3M6.5 6.5l1 14h9l1-14M10 10.5v6M14 10.5v6',
  search: 'M4.5 10.5a6 6 0 1 0 12 0 6 6 0 1 0-12 0M15 15l5 5', plus: 'M12 5v14M5 12h14',
};
const NS = 'http://www.w3.org/2000/svg';

export function icon(name) {
  const s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  s.setAttribute('class', 'k-svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', PATHS[name]); s.append(p);
  return s;
}

const load = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

/** Resolves draw(ctx, size) for setIcon: the microphone cutout over the pink sun on midnight. */
export async function appIcon() {
  const [sun, mic] = await Promise.all([load('ds/art/sun-torn.svg'), load('ds/art/microphone.webp')]);
  const probe = document.body.appendChild(document.createElement('i'));
  probe.dataset.theme = 'midnight';
  const night = getComputedStyle(probe).getPropertyValue('--bg').trim();
  probe.remove();
  return (g, n) => {
    const m = n * 0.09, w = n - 2 * m;
    g.beginPath(); g.roundRect(m, m, w, w, n * 0.18); g.fillStyle = night; g.fill(); g.clip();
    g.drawImage(sun, n * 0.17, n * 0.15, n * 0.66, n * 0.66);
    const h = n * 0.86; g.drawImage(mic, n * 0.25, n * 0.15, h * mic.width / mic.height, h);
  };
}

/** The microphone in black on transparent, for the menu bar: with waves while it listens, crossed out while it does not. */
export function trayIcon(listening) {
  const c = Object.assign(document.createElement('canvas'), { width: 72, height: 72 }), g = c.getContext('2d');
  g.scale(3, 3); g.lineWidth = 2; g.lineCap = g.lineJoin = 'round'; g.stroke(new Path2D(PATHS.mic));
  if (listening) g.stroke(new Path2D('M2.6 6.5a9 9 0 0 0 0 8M21.4 6.5a9 9 0 0 1 0 8'));
  else { const line = new Path2D('M4 3.5l16 17'); g.globalCompositeOperation = 'destination-out'; g.lineWidth = 6; g.stroke(line); g.globalCompositeOperation = 'source-over'; g.lineWidth = 2; g.stroke(line); }
  return c.toDataURL('image/png');
}
