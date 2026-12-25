// What Open Mic keeps, and how it is read back. No page access here.
import { countWords } from './text.js';

/**
 * @typedef {'bg'|'en'|'auto'} Lang
 * @typedef {'cursor'|'journal'|'copy'} Target
 *
 * @typedef {Object} Settings           support folder, openmic/settings.json
 * @property {2} v                       what the file was last written by; none before the words changed
 * @property {Lang} lang
 * @property {Target} target            what Record and the Dictate shortcut do; the Journal shortcut always adds a journal entry
 * @property {{dictate:string, journal:string}} shortcuts   accelerators, e.g. 'Alt+Shift+D'
 * @property {'best'|'light'} model
 * @property {string} words             names and terms the recogniser should expect
 * @property {{from:string, to:string}[]} replacements
 * @property {boolean} tidy             send the text to Claude before delivering
 * @property {boolean} keep             add what was said to the history
 * @property {boolean} background       start in the menu bar, with the window hidden
 * @property {boolean} listen           start and stop a dictation by voice, with the two phrases below
 * @property {string} wake
 * @property {string} end
 * @property {boolean} quieter          turn this Mac's sound down while recording
 * @property {boolean} micTested        the microphone test in setup heard something
 *
 * @typedef {Object} Entry              support folder, openmic/history.json, newest first
 * @property {string} id
 * @property {string} at                ISO, when the recording started
 * @property {string} text
 * @property {string|null} raw          the text before Claude tidied it, or null
 * @property {Target} target
 * @property {number} words
 * @property {string|null} saved        path of the Ledge page it was written to, or null
 */

export const LANGS = { bg: 'Bulgarian', en: 'English', auto: 'Auto' };
export const TARGETS = { cursor: 'At My Cursor', journal: 'Journal', copy: 'Copy Only' };
export const MODELS = {
  best: { name: 'Best', file: 'ggml-large-v3-turbo-q5_0.bin', mib: 547, sha1: 'e050f7970618a659205450ad97eb95a18d69c9ee', about: 'More accurate, most of all in Bulgarian.' },
  light: { name: 'Light', file: 'ggml-base.bin', mib: 142, sha1: '465707469ff3a37a2b9b8d8f89f2f99de7299dac', about: 'Smaller and faster, with more mistakes.' },
};
export const WORDS = { wake: 'Wake up', end: 'End' };
export const HISTORY_LIMIT = 300;

const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
const oneOf = (x, map, other) => (typeof x === 'string' && Object.hasOwn(map, x) ? x : other);
const text = (x, other = '') => (typeof x === 'string' ? x : other);

/** @returns {Settings} */
export function parseSettings(data) {
  const d = obj(data), keys = obj(d.shortcuts);
  return {
    v: 2,
    lang: oneOf(d.lang, LANGS, 'auto'),
    target: oneOf(d.target, TARGETS, 'cursor'),
    shortcuts: { dictate: text(keys.dictate, 'Alt+Shift+D'), journal: text(keys.journal, 'Alt+Shift+J') },
    model: oneOf(d.model, MODELS, 'best'),
    words: text(d.words),
    replacements: (Array.isArray(d.replacements) ? d.replacements : []).map(obj).map((r) => ({ from: text(r.from), to: text(r.to) })),
    tidy: d.tidy === true,
    keep: d.keep !== false,
    background: d.background === true,
    listen: d.listen !== false,
    wake: text(d.wake).trim() || WORDS.wake,
    end: text(d.end).trim() || WORDS.end,
    quieter: d.quieter !== false,
    micTested: d.micTested === true,
  };
}

/** @returns {Entry[]} */
export function parseHistory(data) {
  return (Array.isArray(data) ? data : []).map(obj)
    .filter((e) => typeof e.id === 'string' && typeof e.text === 'string' && !isNaN(Date.parse(e.at)))
    .map((e) => ({
      id: e.id, at: e.at, text: e.text, raw: typeof e.raw === 'string' ? e.raw : null,
      target: oneOf(e.target, TARGETS, 'copy'), words: countWords(e.text), saved: typeof e.saved === 'string' ? e.saved : null,
    }))
    .slice(0, HISTORY_LIMIT);
}

/** Puts an entry in its place by time, so undoing a delete restores the order. */
export const addEntry = (history, entry) =>
  [...history, entry].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, HISTORY_LIMIT);
