// One dictation at a time. Pure: step(state, event) returns the next state, or the same object when the event means nothing now.

/**
 * @typedef {{id:string, target:import('./data.js').Target, lang:import('./data.js').Lang, tidy:boolean, at:string}} Job
 * @typedef {{kind:'typed'|'copied'|'journal', words:number, path?:string, paste?:boolean, blocked?:'accessibility'|'automation'}} Done
 *   path: the journal page. paste: the person still has to press Command+V. blocked: which macOS switch stopped the typing.
 *
 * @typedef {{at:'idle', done:Done|null}
 *   | {at:'recording', job:Job, since:number|null}     since is null until the microphone is live
 *   | {at:'transcribing', job:Job}
 *   | {at:'tidying', job:Job, text:string}
 *   | {at:'delivering', job:Job, text:string}
 *   | {at:'cancelled'}
 *   | {at:'failed', reason:string, detail:string}} State
 *
 * Events from the person: {type:'toggle', job} {type:'stop'} {type:'cancel'}
 * Events from the work, each with the job's id so that late answers are ignored:
 *   live(since) transcribed(text) tidied(text) delivered(done) error(reason, detail)
 * {type:'settle'} clears a finished, cancelled or failed message.
 */

/** @type {State} */
export const IDLE = { at: 'idle', done: null };

const start = (s, e) => ({ at: 'recording', job: e.job, since: null });
const fail = (s, e) => ({ at: 'failed', reason: e.reason, detail: e.detail ?? '' });
const drop = () => ({ at: 'cancelled' });
const clear = () => IDLE;
const stop = (s) => (s.since === null ? { at: 'cancelled' } : { at: 'transcribing', job: s.job });

const RULES = {
  idle: { toggle: start, settle: (s) => (s.done ? IDLE : s) },
  recording: {
    toggle: stop, // any shortcut stops, whatever the target switch says by now
    stop, cancel: drop, error: fail,
    live: (s, e) => ({ ...s, since: e.since }),
  },
  transcribing: {
    cancel: drop, error: fail,
    transcribed: (s, e) => (e.text === '' ? { at: 'failed', reason: 'nothing', detail: '' } : { at: s.job.tidy ? 'tidying' : 'delivering', job: s.job, text: e.text }),
  },
  tidying: { cancel: drop, tidied: (s, e) => ({ at: 'delivering', job: s.job, text: e.text }) },
  delivering: { delivered: (s, e) => ({ at: 'idle', done: e.done }), error: fail },
  cancelled: { toggle: start, settle: clear },
  failed: { toggle: start, settle: clear },
};

export function step(state, event) {
  if (event.id !== undefined && event.id !== state.job?.id) return state;
  return RULES[state.at][event.type]?.(state, event) ?? state;
}
