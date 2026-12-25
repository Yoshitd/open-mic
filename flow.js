// Runs the work each state calls for and reports back to the machine. Everything it touches is passed in.
import { IDLE, step } from './machine.js';

/**
 * @param {Object} deps
 * @param {(job) => {ready:Promise<void>, stop():Promise<Float32Array>, cancel():void, onLost?:Function}} deps.record
 * @param {(samples:Float32Array, job) => Promise<string>} deps.transcribe
 * @param {(text:string) => Promise<string>} deps.tidy       never rejects: gives the text back as it was
 * @param {(text:string, job, raw:string) => Promise<import('./machine.js').Done>} deps.deliver
 * @param {(state, previous) => void} deps.onChange
 */
export function createFlow({ record, transcribe, tidy, deliver, onChange, limitMs = 600_000, settleMs = 6000 }) {
  let state = IDLE, session = null, raw = '', limit;

  function send(event) {
    const before = state, next = step(state, event);
    if (next === before) return state;
    state = next;
    onChange(state, before);
    if (state === next) enter(before);
    return state;
  }
  /** Runs one job step and turns a rejection into the machine's error event. */
  const work = (id, promise, then) => promise.then(then).catch((e) => {
    if (!e.reason) console.warn(e);
    send({ type: 'error', id, reason: e.reason ?? 'unknown', detail: e.detail ?? e.message });
  });

  const ENTER = {
    recording(job, before) {
      if (before.at === 'recording') return;
      session = record(job);
      session.onLost = () => send({ type: 'stop' });
      work(job.id, session.ready, () => {
        if (send({ type: 'live', id: job.id, since: Date.now() }).job?.id !== job.id) return;
        limit = setTimeout(() => { if (state.at === 'recording' && state.job.id === job.id) send({ type: 'stop' }); }, limitMs);
      });
    },
    transcribing(job) {
      work(job.id, session.stop().then((samples) => transcribe(samples, job)), (text) => { if (state.job?.id === job.id) { raw = text; send({ type: 'transcribed', id: job.id, text }); } });
    },
    tidying(job) { work(job.id, tidy(state.text), (text) => send({ type: 'tidied', id: job.id, text })); },
    delivering(job) { work(job.id, deliver(state.text, job, raw), (done) => send({ type: 'delivered', id: job.id, done })); },
  };
  function enter(before) {
    if (state.at !== 'recording') clearTimeout(limit);
    if (state.job) return ENTER[state.at](state.job, before);
    if (before.at === 'recording') session.cancel();
    const shown = state;
    if (shown !== IDLE) setTimeout(() => { if (state === shown) send({ type: 'settle' }); }, settleMs);
  }
  return { send, get state() { return state; } };
}
