// Small controls used by more than one view.
import { el } from './kit.js';
import { icon } from './icons.js';

export const iconButton = (name, label, onclick, props = {}) =>
  el('button.k-icon', { type: 'button', 'aria-label': label, title: label, onclick, ...props }, icon(name));

let group = 0;
/** One choice out of a few. options: {value: label}. Returns the node with set(value). */
export function choice(label, options, value, onPick) {
  const name = `choice-${++group}`;
  const inputs = Object.entries(options).map(([v, text]) => {
    const input = el('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => onPick(v) });
    return { input, node: el('label', {}, input, el('span', {}, text)) };
  });
  const node = el('div.choice', { role: 'radiogroup', 'aria-label': label }, inputs.map((i) => i.node));
  node.set = (v) => { for (const { input } of inputs) input.checked = input.value === v; };
  return node;
}

export const toggle = (label, checked, onPick) =>
  el('label.ct-switch', {}, el('input', { type: 'checkbox', role: 'switch', checked, onchange: (e) => onPick(e.target.checked) }), label);

const still = matchMedia('(prefers-reduced-motion: reduce)');
/** Sound level to bar height, 0 to 1, on a decibel scale from -50 to -8. */
const height = (rms) => Math.min(1, Math.max(0, (20 * Math.log10(rms || 1e-6) + 50) / 42));

/** The live level: bars that move left, or one steady bar when the person asked for less motion. */
export function wave(bars) {
  const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
  svg.setAttribute('class', 'wave'); svg.setAttribute('viewBox', `0 0 ${bars * 4} 40`); svg.setAttribute('preserveAspectRatio', 'none'); svg.setAttribute('aria-hidden', 'true');
  svg.append(path);
  let levels = [];
  const draw = () => {
    const last = levels.at(-1) ?? 0;
    path.setAttribute('d', still.matches ? `M2 20h${(last * (bars * 4 - 4)).toFixed(1)}`
      : Array.from({ length: bars }, (_, i) => { const h = 0.75 + (levels[levels.length - bars + i] ?? 0) * 18; return `M${i * 4 + 2} ${(20 - h).toFixed(1)}V${(20 + h).toFixed(1)}`; }).join(''));
  };
  draw();
  return {
    node: svg,
    push(rms) { levels = [...levels.slice(1 - bars), height(rms)]; draw(); },
    clear() { levels = []; draw(); },
  };
}
