// Turns this Mac's sound down while somebody dictates, so that music does not cover the voice, and back up afterwards.
import { jxa } from './kit.js';
import { TURN_DOWN, TURN_UP } from './mac.js';

const SHARE = '25';   // percent of the volume that stays
const KEY = 'volume'; // "before after", kept while it is down, so that the next start can put it back if this page went away too early
let line = Promise.resolve();
const next = (work) => (line = line.then(work).catch((e) => console.warn('volume:', e.message)));

/** @param {() => boolean} still  false when the dictation is over before its turn came */
export const turnDown = (desk, still) => next(async () => {
  if (!still() || localStorage.getItem(KEY)) return;
  const was = await jxa(desk, TURN_DOWN, [SHARE]);
  if (was) localStorage.setItem(KEY, was);
});

/** Does nothing when the sound was not turned down. */
export const turnUp = (desk) => next(async () => {
  const was = localStorage.getItem(KEY);
  if (!was) return;
  await jxa(desk, TURN_UP, was.split(' '));
  localStorage.removeItem(KEY);
});
