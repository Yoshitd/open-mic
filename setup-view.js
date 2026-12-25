// The setup screen: what has to be in place before the first dictation, checked for real.
import { askAccess, el, jxa, openAccessibility, setupList } from './kit.js';
import { choice, wave } from './pieces.js';
import { MODELS } from './data.js';
import { BREW_COMMAND, downloadModel, hasBrew, hasEngine, hasModel, installEngine } from './engine.js';
import { FAULTS } from './faults.js';
import { MAY_TYPE } from './mac.js';
import { openMic } from './recorder.js';
import { megabytes, progressText } from './settings-view.js';

const HEARD = 0.01, NEEDED = 8, TEST_MS = 10_000; // eight loud blocks are about 0.4 s of speech

/** Resolves once speech is heard. Rejects with what to do when it is not. */
async function testMic(onLevel) {
  let loud = 0, heard;
  const speech = new Promise((ok) => { heard = ok; });
  const mic = openMic((l) => { onLevel(l); if (l >= HEARD && ++loud === NEEDED) heard(true); });
  try {
    await mic.ready;
    const ok = await Promise.race([speech, new Promise((r) => setTimeout(() => r(false), TEST_MS))]);
    if (!ok) throw new Error('Nothing was heard. Speak closer to the Mac, or pick another microphone in System Settings, Sound.');
  } catch (e) {
    throw e.reason ? new Error(FAULTS[e.reason].text) : e;
  } finally { mic.cancel(); }
}

export function setupView(app) {
  const { desk } = app, bars = wave(40);
  const start = el('button.ct-btn', { type: 'button', disabled: true, onclick: () => app.finishSetup() }, app.ready ? 'Done' : 'Start Dictating');
  const copied = el('span.ct-note', { role: 'status' });
  const brew = el('span.brew', { hidden: true }, 'It needs Homebrew, from https://brew.sh. Run this in Terminal:', el('code.k-text', {}, BREW_COMMAND),
    el('button.k-link', { type: 'button', onclick: () => app.copyPlain(BREW_COMMAND).then(() => { copied.textContent = 'Copied'; }) }, 'Copy Command'), copied);
  const model = choice('Voice model', { best: 'Best', light: 'Light' }, app.settings.model, (k) => { app.set({ model: k }); pickModel(k); refresh(); });
  const size = el('span'), pickModel = (k) => { size.textContent = `${MODELS[k].about} ${megabytes(MODELS[k].mib)} MB. A stopped download continues where it was.`; };
  pickModel(app.settings.model);
  const list = el('ul.k-steps');
  const steps = [
    { id: 'access', title: 'Access To Your Mac', detail: 'To save files, run the speech engine, answer shortcuts and float above other windows.', label: 'Allow',
      check: async () => app.hasAccess(),
      act: async () => {
        if ((await desk.d.permissions.state('full-access')) === 'denied') await desk.d.permissions.manage(); else await askAccess(desk);
        if (!(await app.hasAccess())) throw new Error('Full access is off. Press Allow and turn it on to go on.');
        await app.onAccess();
        model.set(app.settings.model); pickModel(app.settings.model);
      } },
    { id: 'engine', title: 'Speech Engine', detail: el('span', {}, 'whisper.cpp turns speech into text on this Mac. ', brew), label: 'Install',
      check: async () => { const ok = await hasEngine(desk); brew.hidden = ok || await hasBrew(desk); return ok; },
      act: (log) => installEngine(desk, log) },
    { id: 'model', title: 'Voice Model', label: 'Download',
      detail: el('span', {}, size, model),
      check: () => hasModel(desk, app.settings.model),
      act: (log) => { const k = app.settings.model, text = progressText(k); return downloadModel(desk, k, (n) => log(text(n))); } },
    { id: 'mic', title: 'Microphone', detail: el('span', {}, 'Press Test and say a sentence. The bars show what the microphone hears.', bars.node), label: 'Test',
      check: async () => app.settings.micTested,
      act: async (log) => {
        if (!app.holdMic(true)) throw new Error('Finish the recording first.');
        log('Listening. Say something.');
        try { await testMic(bars.push); app.set({ micTested: true }); } finally { app.holdMic(false); }
      } },
    { id: 'typing', title: 'Typing Into Other Apps', optional: true, label: 'Open Settings',
      detail: 'Optional. Turn on Open Mic under Privacy & Security, Accessibility. It may be listed as Claude. Without it the text is copied and you press Command+V.',
      check: async () => (await jxa(desk, MAY_TYPE)) === 'yes',
      act: async () => { await openAccessibility(desk); } },
  ];
  let working = 0; // a check while a step runs would offer its button a second time
  for (const s of steps) { const { act } = s; s.act = async (log) => { working++; try { await act(log); } finally { working--; } }; }
  const setup = setupList(list, steps, (all) => { start.disabled = !all; });
  const refresh = () => { if (!working) setup.refresh(); };
  addEventListener('focus', refresh); // back from System Settings or Terminal
  return {
    node: el('div.view.setup', {},
      el('header.bar.k-drag', {}, el('h1', {}, 'Set Up Open Mic')),
      el('div.setup-body', {},
        el('div.cover', { 'aria-hidden': 'true' }, el('img', { src: 'ds/art/sun-torn.svg', alt: '' }), el('img', { src: 'ds/art/microphone.webp', alt: '' })),
        el('div.setup-list', {}, el('p', {}, 'Your voice stays on this Mac. It is turned into text here, and the recording is then deleted.'), list)),
      el('footer.foot', {}, start)),
    close: () => removeEventListener('focus', refresh),
  };
}
