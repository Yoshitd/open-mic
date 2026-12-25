// Where the text goes. deliver(desk, target, text, job, app) resolves what happened, as the machine's Done.
import { copyText, pasteInto } from './kit.js';
import { addPage } from './pages.js';
import { countWords, forCursor, journalTitle } from './text.js';
import { Fault } from './faults.js';

const PASTE = 'Copied. Press Command+V to paste.';

const DELIVER = {
  /** app: promise of the bundle id to type into, '' when unknown. Then, or when it does not come forward, nothing is pressed. */
  async cursor(desk, text, job, app) {
    await copyText(desk, forCursor(text));
    try { await pasteInto(desk, await app); return { kind: 'typed' }; }
    catch (e) {
      desk.d.notification.show({ body: PASTE }).catch(() => {});
      return { kind: 'copied', paste: true, blocked: ['accessibility', 'automation'].includes(e.kind) ? e.kind : undefined };
    }
  },
  async journal(desk, text, job) {
    try { return { kind: 'journal', path: await addPage(desk, { kind: 'journal', title: journalTitle(new Date(job.at)), body: text }) }; }
    catch (e) { await copyText(desk, text); throw new Fault('journal', e.message); }
  },
  async copy(desk, text) { await copyText(desk, text); return { kind: 'copied' }; },
};

export async function deliver(desk, text, job, app) {
  try { return { words: countWords(text), ...await DELIVER[job.target](desk, text, job, app) }; }
  catch (e) { throw e.reason ? e : new Fault('deliver', e.message); }
}
