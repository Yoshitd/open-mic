// What the window says about each state. The pill, the panel and the menu bar all read it from here.
import { FAULTS } from './faults.js';
import { plural } from './text.js';

const DONE = {
  typed: (d) => ({ text: `Typed ${plural(d.words, 'word')}.` }),
  journal: (d) => ({ text: `Saved ${plural(d.words, 'word')} to your journal.` }),
  copied: (d) => (d.paste
    ? { text: 'Copied. Press Command+V to paste.', short: 'Copied. Press Command+V.', action: d.blocked }
    : { text: `Copied ${plural(d.words, 'word')}.` }),
};
const BUSY = { cursor: 'Typing', journal: 'Saving', copy: 'Copying' };

const STATUS = {
  idle: (s) => (s.done ? { tone: 'good', ...DONE[s.done.kind](s.done) } : { tone: 'idle', text: '' }),
  recording: (s) => ({ tone: 'live', text: s.since === null ? 'Starting the microphone' : 'Recording' }),
  transcribing: () => ({ tone: 'busy', text: 'Turning speech into text' }),
  tidying: () => ({ tone: 'busy', text: 'Tidying up with Claude' }),
  delivering: (s) => ({ tone: 'busy', text: BUSY[s.job.target] }),
  cancelled: () => ({ tone: 'idle', text: 'Cancelled. Nothing was typed.' }),
  failed: (s) => { const f = FAULTS[s.reason] ?? FAULTS.unknown; return { tone: f.calm ? 'idle' : 'bad', text: f.text, short: f.short, action: f.action }; },
};

/** @returns {{tone:'idle'|'live'|'busy'|'good'|'bad', text:string, short?:string, action?:string}} */
export const statusOf = (state) => STATUS[state.at](state);
/** What to say in a notification while the window is hidden, or ''. Typed text shows for itself, and a paste that failed has its own message. */
export function newsOf(state) {
  if (state.at === 'failed') return statusOf(state).text;
  return state.done && state.done.kind !== 'typed' && !state.done.paste ? statusOf(state).text : '';
}
export const canCancel = (state) => ['recording', 'transcribing', 'tidying'].includes(state.at);
export const isFree = (state) => ['idle', 'cancelled', 'failed'].includes(state.at);
