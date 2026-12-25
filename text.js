// From what whisper prints to what gets typed. No page access here.

const EDGE_L = '(?<![\\p{L}\\p{N}_])', EDGE_R = '(?![\\p{L}\\p{N}_])'; // \b only knows Latin letters
const SOUNDS = 'music|music playing|applause|laughter|laughs|laughing|silence|blank_audio|noise|background noise|coughs?|coughing|sighs?|sighing|breathing|clapping|inaudible|speaking in foreign language|speaks in foreign language|foreign language|музика|смях|аплодисменти|тишина|шум|кашлица|кашля|въздишка|неразбираемо';
const TAG = new RegExp(`\\[[^\\]\\n]*\\]|\\(\\s*(?:${SOUNDS})\\s*\\)|\\*\\s*(?:${SOUNDS})\\s*\\*|[♪♫]+`, 'giu');

/** Spoken commands. Whisper often puts its own punctuation around them, which goes too. */
const COMMANDS = [
  [/new\s+paragraph|нов\s+абзац/, '\n\n'],
  [/new\s+line|нов\s+ред/, '\n'],
].map(([re, out]) => [new RegExp(`[ ,;]*(?<!${EDGE_L}(?:a|the|this|each|every)\\s+)${EDGE_L}(?:${re.source})${EDGE_R}[ .,!?;:]*`, 'giu'), out]);

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Whole words, any case, longest first, in one pass so that a replacement is never replaced again. */
export function applyReplacements(text, pairs) {
  const map = new Map();
  for (const { from, to } of pairs) { const k = from.trim().replace(/\s+/g, ' ').toLowerCase(); if (k) map.set(k, to); }
  if (!map.size) return text;
  const any = [...map.keys()].sort((a, b) => b.length - a.length).map((k) => escape(k).replace(/ /g, '\\s+')).join('|');
  return text.replace(new RegExp(`${EDGE_L}(?:${any})${EDGE_R}`, 'giu'), (hit) => map.get(hit.replace(/\s+/g, ' ').toLowerCase()) ?? hit);
}

/** Whisper's stdout to clean text. '' means there were no words. A spoken line break at the end is kept. */
export function clean(out, pairs = []) {
  let t = out.replace(TAG, ' ').replace(/\s+/g, ' ').trim();
  for (const [re, to] of COMMANDS) t = t.replace(re, to);
  t = applyReplacements(t, pairs);
  return t.replace(/[ \t]*\n[ \t]*/g, '\n').replace(/^ +| +$/g, '');
}

/** Dictated text ends with one space, so the next sentence can follow, except after a line break. */
export const forCursor = (text) => (text.endsWith('\n') ? text : `${text.trimEnd()} `);

export const countWords = (text) => (text.match(/[\p{L}\p{N}]+(?:['’.-][\p{L}\p{N}]+)*/gu) ?? []).length;
export const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** 'bg' for text with Cyrillic letters, otherwise 'en'. For the lang attribute. */
export const langOf = (text) => (/[\u0400-\u04FF]/.test(text) ? 'bg' : 'en');

/** 'Friday 25 December, 14:05' */
export function journalTitle(date) {
  const part = (o) => date.toLocaleDateString('en-GB', o);
  return `${part({ weekday: 'long' })} ${date.getDate()} ${part({ month: 'long' })}, ${date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
}

/** The first words of a text, as a page title. */
export function titleFrom(text) {
  const line = text.trim().split('\n')[0], words = line.split(' ');
  return words.length <= 7 ? line.replace(/[.,;:]$/, '') : `${words.slice(0, 7).join(' ').replace(/[.,;:]$/, '')}…`;
}

/** 75 seconds to '1:15' */
export const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
