// Holds the one app object, connects the flow to the Mac or to the preview, and swaps the views.
import { SUPPORT, copyText, el, frontApp, installStrip, jsonFile, jxa, openAccessibility, openDesk, run, savedTheme, setIcon, setTheme, toast } from './kit.js';
import { addPage } from './pages.js';
import { HISTORY_LIMIT, LANGS, WORDS, addEntry, parseHistory, parseSettings } from './data.js';
import { createEar, strip } from './ear.js';
import { hasEngine, dropRecordings, hasModel, hearWords, sweep, transcribe } from './engine.js';
import { FAULTS, Fault } from './faults.js';
import { createFlow } from './flow.js';
import { IDLE } from './machine.js';
import { appIcon, trayIcon } from './icons.js';
import { APP_BEHIND } from './mac.js';
import { holdMic, openMic, warmUp, whenReleased } from './recorder.js';
import { sampleHistory, sampleSettings } from './sample.js';
import { settingsView } from './settings-view.js';
import { setupView } from './setup-view.js';
import { canCancel, isFree, newsOf, statusOf } from './status.js';
import { deliver } from './targets.js';
import { clean, clock, countWords, titleFrom } from './text.js';
import { tidyText } from './tidy.js';
import { label } from './shortcut.js';
import { mainView, pill } from './view.js';
import { turnDown, turnUp } from './volume.js';
import { hasSpeech } from './wav.js';

const $ = (id) => document.getElementById(id);
const SIZES = { full: { width: 400, height: 600 }, pill: { width: 260, height: 120 } };
const WINDOW = { frame: false, alwaysOnTop: true, resizable: false, width: 400, height: 600, minWidth: 200, minHeight: 120, dragHeight: 0 }; // without a minimum of its own a window stays at least 360 by 300; 200 by 120 is the least there is
const PANES = { micSettings: 'Privacy_Microphone', automation: 'Privacy_Automation' };
const openPane = (name) => run(app.desk, 'open', [`x-apple.systempreferences:com.apple.preference.security?${PANES[name]}`]);

let settingsFile = null, historyFile = null;   // null in the preview: nothing is written
let early = {};                                // settings chosen in setup before the files could be read
let saving = Promise.resolve();                // settles when everything handed over so far is written
let front = Promise.resolve(''), micHeld = false, screen = null, floating = false, wantsFloat = false, reloading = false;
let retire = false, toldClosed = false;        // the window came up only for one recording; said in this visit that a closed window cannot hear
let waiting = null;                             // a dictation started by voice while the last one was still being typed
let own = '';                                  // this app's bundle id, learned when its window is put away
const shortcutState = { dictate: 'off', journal: 'off' }; // 'on' | 'off' | 'taken' | 'denied'

const app = {
  desk: null, live: false,      // live: installed on a Mac with full access
  ready: false,                 // the Record button may be pressed
  settings: parseSettings(), history: [], sample: null,
  ui: { query: '', tidying: new Set() },
  get canShrink() { return floating; },
  get hearing() { return hearing; }, // the microphone is on and waits for the words that start a dictation
  get canHide() { return app.live && trayOn; }, // the menu bar item keeps the app running and brings the window back

  actions: {
    micSettings: { label: 'Open Settings', run: () => openPane('micSettings') },
    accessibility: { label: 'Allow Typing', run: () => openAccessibility(app.desk) },
    automation: { label: 'Allow Typing', run: () => openPane('automation') },
    setup: { label: 'Open Setup', run: () => { app.resize('full'); app.show('setup'); } },
  },

  set(patch) {
    app.settings = { ...app.settings, ...patch };
    if (settingsFile) save(settingsFile, app.settings); else early = { ...early, ...patch };
    if (patch.lang || patch.wake || 'listen' in patch) drawTray();
    if ('listen' in patch) { listen(); if (patch.listen && floating && document.hidden) app.comeUp().catch(console.warn); }
    main.settings(); drawStatus();
  },
  setHistory(next) {
    app.history = next;
    if (historyFile) save(historyFile, next);
    main.history();
  },
  record() { if (flow.state.at === 'recording') flow.send({ type: 'stop' }); else app.toggle(app.settings.target); },
  cancel() { flow.send({ type: 'cancel' }); },
  /** Starts a recording for this target, or stops the one that runs. from: where it begins in what the ear holds, when it was started by voice. */
  toggle(target, { byShortcut = false, from, into } = {}) {
    if (!app.ready || micHeld) return;
    if (document.hidden && !into && isFree(flow.state)) { // a closed window gets no sound, so it comes up first
      const id = appInFront();
      id.then(() => { retire = !app.settings.listen; return app.comeUp(); }).then(() => app.toggle(target, { into: id })).catch(console.warn);
      return;
    }
    const { lang, tidy } = app.settings;
    const job = { id: crypto.randomUUID(), target, lang, tidy: tidy && !!app.sample, at: new Date().toISOString(), from };
    if (flow.send({ type: 'toggle', job }).job !== job) return;
    front = target === 'cursor' && app.live ? into ?? appInFront() : Promise.resolve('');
    if (byShortcut && document.body.dataset.size === 'full') app.resize('pill');
  },
  /** Keeps recordings from starting, for setup's test and while the window reloads. False when the microphone is taken. */
  holdMic(on) { if (on && (micHeld || !isFree(flow.state))) return false; micHeld = on; listen(); return true; },

  /** Only the floating window changes size. A normal one, without the overlay permission, stays as it is. */
  resize(size) {
    if (!floating) return;
    document.body.dataset.size = size; drawTray();
    try { localStorage.setItem('size', size); } catch { /* this visit only */ }
    fit();
  },
  /** Closes the window. The shortcuts and the menu bar item go on working, but the Claude app turns the microphone off, so it hears nothing until the window is back. */
  async hide() {
    if (!app.canHide) return;
    if (document.hasFocus()) own = await frontApp(app.desk).catch(() => '');
    await app.desk.d.window.hide().catch((e) => console.warn('hide:', e.message));
  },
  /** Brings a closed window back, small. */
  async comeUp() { await app.desk.d.window.show(); app.resize('pill'); },
  /** The window was closed, whichever way. */
  tellHidden() {
    if (retire) return;
    if (app.settings.listen) {
      if (!toldClosed) notify(`Open Mic cannot hear you while its window is closed. To let it listen, click its microphone in the menu bar and choose ${floating ? 'Small Window' : 'Open Window'}.`);
      toldClosed = true; return;
    }
    once('toldHidden', () => notify(`Open Mic keeps running in the menu bar. ${app.shortcutWorks('dictate') ? `Press ${label(app.settings.shortcuts.dictate)} to dictate.` : 'Choose Dictate there to start.'}`));
  },
  /** From the menu bar. Showing a hidden page that holds the microphone reloads it, so a recording is finished first. */
  async open() {
    if (document.hidden) { if (flow.state.at === 'recording') flow.send({ type: 'stop' }); await ear.free(); pausing = true; listen(); await whenReleased(); }
    await app.desk.d.window.show().catch((e) => console.warn('show:', e.message));
    pausing = false; listen();
    app.resize('full'); // a hidden window refuses to change size, so after showing it
  },
  show(name) {
    screen?.close?.();
    screen = SCREENS[name](app);
    $('panel').replaceChildren(screen.node);
    if (screen === main) { main.settings(); main.history(); main.render(flow.state); }
    if (name !== 'main') screen.node.querySelector('button:not(:disabled)')?.focus({ focusVisible: false });
  },

  copyPlain: (text) => (app.desk.home ? copyText(app.desk, text) : navigator.clipboard.writeText(text)),
  copy(e) { app.copyPlain(e.text).then(() => toast('Copied.'), () => toast('Copying did not work. Select the text and press Command+C.')); },
  async tidyEntry(e) {
    app.ui.tidying.add(e.id); main.history();
    const text = await tidyText(app.sample, e.text);
    app.ui.tidying.delete(e.id);
    if (text === null) { main.history(); toast('Claude did not answer. The text is unchanged.'); return; }
    patchEntry(e.id, { text, raw: e.raw ?? e.text, words: countWords(text) });
    toast('Tidied.', { label: 'Undo', run: () => patchEntry(e.id, { text: e.text, raw: e.raw, words: e.words }) });
  },
  async saveEntry(e) {
    if (!app.live) { toast('Saving to Ledge works in the app on your Mac.'); return; }
    try { patchEntry(e.id, { saved: await addPage(app.desk, { kind: 'page', title: titleFrom(e.text), body: e.text }) }); toast('Saved to Ledge, in Pages.'); }
    catch (err) { toast(`It was not saved: ${err.message}`); }
  },
  removeEntry(e) {
    const now = app.history.find((x) => x.id === e.id) ?? e;
    app.setHistory(app.history.filter((x) => x.id !== e.id));
    toast('Deleted.', { label: 'Undo', run: () => app.setHistory(addEntry(app.history, now)) });
  },
  clearHistory() {
    const old = app.history;
    if (!old.length) { toast('The history is already empty.'); return; }
    app.setHistory([]);
    toast('History deleted.', { label: 'Undo', run: () => app.setHistory([...app.history, ...old].slice(0, HISTORY_LIMIT)) });
  },

  shortcutWorks: (key) => shortcutState[key] === 'on',
  shortcutProblem: (key) => ({ taken: 'Another app uses these keys. Pick different ones.', denied: 'Shortcuts are not allowed yet. Open Permissions below.' }[shortcutState[key]] ?? ''),
  async pauseShortcuts() { if (app.live) await app.desk.d.globalShortcut.unregisterAll().catch(() => {}); },
  resumeShortcuts: () => registerShortcuts(),

  async hasAccess() { return (await app.desk.d.permissions.state('full-access')) === 'granted'; },
  async permissions() {
    const p = app.desk.d.permissions, all = await p.state();
    await (Object.values(all).includes('prompt') ? p.request() : p.manage());
    await registerShortcuts();
    await usePermissions();
  },
  /** Right after full access is granted in setup. */
  async onAccess() {
    app.desk.home ||= await app.desk.d.os.homedir();
    await openFiles();
    await float();
  },
  async finishSetup() {
    if (app.ready) { app.show('main'); return; } // setup was only checked again
    await startOnMac();
    if (floating) await app.desk.d.window.place({ anchor: 'bottom_right', margin: 24, ...SIZES.full }).catch(() => {});
  },
};

const once = (key, run) => { try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1'); } catch { return; } run(); };
const patchEntry = (id, patch) => app.setHistory(app.history.map((x) => (x.id === id ? { ...x, ...patch } : x)));
const save = (file, value) => { saving = Promise.all([saving, file.save(value).catch(cannotSave)]); };
const cannotSave = (e) => { console.warn(e); toast('Your change was not saved. Check the free space on your Mac.'); };

/** For when there is no window to show it in. */
const notify = (body) => app.desk.d.notification.show({ body }).catch((e) => console.warn('notification:', e.message));

/** Bundle id of the app to type into, or ''. When this app is in front, with its window or still after hiding it, that is the app behind it. */
async function appInFront() {
  try {
    const id = document.hasFocus() ? '' : await frontApp(app.desk);
    return id && id !== own ? id : await jxa(app.desk, APP_BEHIND);
  } catch (e) { console.warn('front app:', e.message); return ''; }
}

// ---------- the flow, on the Mac and in the preview
const ON_MAC = {
  async transcribe(samples, job) {
    const text = clean(await transcribe(app.desk, samples, { ...app.settings, lang: job.lang }), app.settings.replacements);
    return job.heard ? strip(text, app.settings) : text;
  },
  async deliver(text, job, raw) {
    const entry = { id: job.id, at: job.at, text, raw: raw === text ? null : raw, target: job.target, words: countWords(text), saved: null };
    if (app.settings.keep && entry.words) app.setHistory(addEntry(app.history, entry));
    const done = await deliver(app.desk, text, job, front);
    if (done.path && app.settings.keep) patchEntry(job.id, { saved: done.path });
    return done;
  },
};
const PREVIEW = {
  async transcribe(samples) { throw new Fault(hasSpeech(samples) ? 'preview' : 'nothing'); },
  async deliver() { throw new Fault('preview'); },
};
const side = () => (app.live ? ON_MAC : PREVIEW);
const flow = createFlow({
  record(job) {
    const onLevel = (l) => { main.push(l); bar.push(l); tick(); };
    if (hearing) { job.heard = true; return ear.record(onLevel, job.from); }
    const mic = openMic(onLevel);
    if (!app.live) mic.ready.catch((e) => { if (e.reason === 'blocked') e.reason = 'blockedHere'; });
    return mic;
  },
  transcribe: (samples, job) => side().transcribe(samples, job),
  tidy: async (text) => await tidyText(app.sample, text) ?? text,
  deliver: (text, job, raw) => side().deliver(text, job, raw),
  onChange(state, before) {
    if (app.live && (state.at === 'recording') !== (before.at === 'recording')) loudness(state);
    drawStatus(); drawTray(); listen();
    if (isFree(state) && waiting) { const { from, till } = waiting; waiting = null; if (Date.now() < till) setTimeout(() => begin(from)); }
    const news = document.hidden && app.live && newsOf(state);
    if (news) notify(news);
    if (retire && isFree(state)) app.hide().finally(() => { retire = false; });
  },
});

const main = mainView(app), bar = pill(app);
const SCREENS = { main: () => main, settings: settingsView, setup: setupView };

const drawStatus = () => { main.render(flow.state); bar.render(flow.state); };

// ---------- starting and stopping by voice
let held = null, hearing = false, pausing = false; // the microphone while the ear listens; it hears once sound arrives; paused while the window comes back
const ear = createEar({
  phrases: () => app.settings,
  hear: (...what) => hearWords(app.desk, ...what),
  wake(from) { if (isFree(flow.state)) begin(from); else waiting = { from, till: Date.now() + 8000 }; }, // the last text is still being typed
  end(spoken) { flow.send({ type: spoken ? 'stop' : 'cancel' }); turnUp(app.desk).then(() => cue('Pop')); },
});
const cue = (name) => run(app.desk, 'afplay', ['-v', '0.4', `/System/Library/Sounds/${name}.aiff`]).catch(() => {});
const begin = (from) => app.toggle(app.settings.target, { from });

/** A recording began or ended. The sound that says it began is played first, at the volume it always has. */
async function loudness(state) {
  if (state.at !== 'recording') { turnUp(app.desk); return; }
  if (state.job.from !== undefined) await cue('Tink');
  if (app.settings.quieter) turnDown(app.desk, () => flow.state.at === 'recording');
}

/** Holds the microphone while Open Mic should listen, and lets go of it otherwise. A recording that runs is finished first. */
function listen() {
  if (!(app.live && app.ready && app.settings.listen) || micHeld || pausing || reloading || document.hidden) {
    if (!held || ear.busy) return;
    held.close(); held = null; hearing = false; drawStatus(); drawTray();
    return;
  }
  if (held) return;
  const mic = held = holdMic((b) => ear.push(b)), gone = () => { if (held !== mic) return false; held = null; hearing = false; drawStatus(); drawTray(); return true; };
  mic.onLost = () => { ear.lost(); mic.close(); if (gone()) setTimeout(listen, 2000); }; // unplugged: the next microphone takes over
  mic.ready.then(() => { if (held === mic) { hearing = true; drawStatus(); drawTray(); } }, (e) => {
    const f = FAULTS[e.reason] ?? FAULTS.unknown;
    if (!gone()) return;
    const text = `Open Mic cannot listen for "${app.settings.wake}". ${f.text}`;
    if (document.hidden || document.body.dataset.size === 'pill') notify(text); else toast(text, app.actions[f.action]);
  });
}

let shown = '';
/** The running time. The microphone calls it too, because timers in a hidden window can slow down to one a minute. */
function tick() {
  if (flow.state.at !== 'recording') return;
  main.tick(flow.state); bar.tick(flow.state);
  if (trayTitle() !== shown) drawTray();
}
setInterval(() => { if (wantsFloat && flow.state === IDLE) float(); tick(); }, 200);

// ---------- what the installed window adds
const allowed = async (name) => (await app.desk.d.permissions.state(name)) === 'granted';

/** Makes the window float. That can reload the page, so it waits until nothing is recorded, shown or half written. */
async function float() {
  wantsFloat = false;
  if (floating || !(await allowed('overlay'))) return;
  await saving;
  if (flow.state !== IDLE || !app.holdMic(true)) { wantsFloat = true; return; }
  try {
    ({ reloading } = await app.desk.d.window.setOptions(WINDOW));
    floating = true;
    app.desk.d.window.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }).catch(() => {}); // out of sight behind a full-screen app it would hear nothing
  } catch (e) { console.warn('window:', e.message); }
  finally { if (reloading) stayOpen(); else app.holdMic(false); }
}

/** Starts in the menu bar. The window stays after a reload the person did not ask for, and when dictating without it would not work. */
async function startHidden() {
  if (!app.settings.background || reloading || document.hidden || !app.shortcutWorks('dictate')) return;
  let last = 0; try { last = Number(localStorage.getItem('stayOpen')); } catch { /* a normal start */ }
  if (performance.timeOrigin - last > 10_000) await (floating && app.settings.listen ? app.resize('pill') : app.hide()); // closed it would not hear the words
}
const stayOpen = () => { try { localStorage.setItem('stayOpen', String(Date.now())); } catch { /* starts hidden */ } };
const fit = () => app.desk.d.window.place({ pin: 'bottom_right', ...SIZES[document.body.dataset.size] }).catch((e) => console.warn('resize:', e.message));

/** Takes up whatever has been allowed since the last look. */
async function usePermissions() {
  if (!app.live) return;
  trayOn = await allowed('menu-bar');
  drawTray();
  if (Object.values(shortcutState).includes('denied') && await allowed('shortcuts')) await registerShortcuts();
  await float();
  listen();
  main.settings(); drawStatus(); screen.refresh?.();
}

async function openFiles() {
  if (settingsFile) return;
  let from = 2; // 0: written before Open Mic could listen, 1: with the first words it had
  const files = [jsonFile(app.desk, `${SUPPORT}/openmic/settings.json`, (d) => { if (d?.lang) from = d.v ?? ('listen' in d ? 1 : 0); return parseSettings(d); }), jsonFile(app.desk, `${SUPPORT}/openmic/history.json`, parseHistory)];
  [app.settings, app.history] = await Promise.all(files.map((f) => f.load()));
  [settingsFile, historyFile] = files;
  if (Object.keys(early).length) app.set(early);
  if (from < 2 && app.settings.wake === 'Open mic' && app.settings.end === 'Close mic') { app.set(WORDS); toast(`Say "${WORDS.wake}" to start and "${WORDS.end}" to finish now.`); }
  if (from < 1 && app.settings.model === 'light' && await hasModel(app.desk, 'best')) { app.set({ model: 'best' }); toast('Open Mic writes with the Best model now, which makes fewer mistakes. You can change it in settings.'); }
  await sweep(app.desk).catch(console.warn);
}

async function registerShortcuts() {
  if (!app.live) return;
  const g = app.desk.d.globalShortcut, may = await allowed('shortcuts');
  const DO = { dictate: () => app.toggle(app.settings.target, { byShortcut: true }), journal: () => app.toggle('journal', { byShortcut: true }) };
  if (may) await g.unregisterAll().catch(() => {});
  for (const key in DO) {
    shortcutState[key] = !may ? 'denied' : await g.register(app.settings.shortcuts[key], DO[key]).then((ok) => (ok ? 'on' : 'taken'), () => 'taken');
    if (shortcutState[key] === 'taken') toast(`${label(app.settings.shortcuts[key])} is used by another app. Change it in settings.`);
  }
  main.render(flow.state); bar.render(flow.state);
}

/** Beside the menu bar icon: the running time, then dots while the text is made, or a mark when it failed. */
function trayTitle() {
  const { state } = flow;
  if (state.at === 'recording') return state.since === null ? '' : clock(Date.now() - state.since);
  return { busy: '…', bad: '!' }[statusOf(state).tone] ?? '';
}
const trayPictures = {}; let trayOn = false;
async function drawTray() {
  if (!trayOn) return;
  const { state } = flow, recording = state.at === 'recording', free = isFree(state);
  shown = trayTitle();
  app.desk.d.tray.set({
    icon: trayPictures[hearing || recording] ??= trayIcon(hearing || recording), iconIsTemplate: true, title: shown, toolTip: hearing ? `Open Mic listens for "${app.settings.wake}"` : 'Open Mic is not listening',
    menu: [
      { label: recording ? !hearing ? 'Recording' : `Recording. Say "${app.settings.end}" to finish` : hearing ? `Listening. Say "${app.settings.wake}" to start` : app.settings.listen && document.hidden ? 'Not listening while the window is closed' : 'Not listening. The shortcuts work', enabled: false },
      { type: 'separator' },
      recording ? { label: 'Stop and Transcribe', click: () => flow.send({ type: 'stop' }) } : { label: 'Dictate', enabled: free, click: () => app.toggle(app.settings.target) },
      canCancel(state) ? { label: 'Cancel', click: () => app.cancel() } : { label: 'Journal Entry', enabled: free, click: () => app.toggle('journal') },
      { type: 'separator' },
      { label: `Listen for "${app.settings.wake}"`, type: 'checkbox', checked: app.settings.listen, click: () => app.set({ listen: !app.settings.listen }) },
      { label: 'Language', submenu: Object.entries(LANGS).map(([v, name]) => ({ label: name, type: 'radio', checked: app.settings.lang === v, click: () => app.set({ lang: v }) })) },
      { type: 'separator' },
      { label: 'Open Window', click: () => app.open() },
      ...(floating ? [{ label: 'Small Window', enabled: document.hidden || document.body.dataset.size !== 'pill', click: () => app.comeUp().catch(console.warn) }] : []),
      { label: 'Close Window', enabled: !document.hidden, click: () => app.hide() },
    ],
  }).catch((e) => console.warn('menu bar:', e.message));
}

const isSetUp = async () => app.settings.micTested && await hasEngine(app.desk) && await hasModel(app.desk, app.settings.model);

/** Everything a page load has to put back: shortcuts, menu bar item, window size. */
async function startOnMac() {
  app.live = app.ready = true;
  app.show('main');
  let size; try { size = localStorage.getItem('size'); } catch { /* full */ }
  app.resize(size in SIZES ? size : 'full');
  await registerShortcuts();
  await usePermissions();
}

function startPreview() {
  document.body.dataset.kind = 'web';
  app.settings = { ...app.settings, ...sampleSettings };
  app.history = sampleHistory();
  app.ready = true;
  app.show('main'); bar.render(flow.state);
}

addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || e.defaultPrevented) return;
  if (canCancel(flow.state)) app.cancel();
  else if (screen !== main && app.ready) app.show('main');
});

// Back from the Permissions dialog, or shown again after a size change that a hidden window refused.
addEventListener('focus', () => { usePermissions().catch(console.warn); });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { if (floating) fit(); }
  else {
    if (flow.state.at === 'recording') flow.send({ type: 'stop' }); // no more sound comes; what was said is still written
    if (app.canHide) app.tellHidden();
  }
  listen(); drawTray();
});
// Showing the hidden window from the Dock while the microphone is on reloads the page.
addEventListener('pagehide', () => { if (flow.state.at === 'recording') stayOpen(); app.cancel(); if (app.live) dropRecordings(app.desk); });

async function boot() {
  setTheme(savedTheme());
  $('pill').append(bar.node);
  app.show('main'); bar.render(flow.state);
  const sample = window.claude?.use('sample').catch(() => null);
  app.desk = await openDesk();
  sample?.then((s) => { app.sample = s; if (s) { main.history(); screen.refresh?.(); } });
  warmUp();
  if (app.desk.kind === 'web') { startPreview(); return installStrip($('strip'), app.desk, 'Open Mic'); }
  if (!app.desk.mac) {
    startPreview();
    $('strip').append(el('span', {}, 'Open Mic needs a Mac for dictation and typing. On this computer you see sample data only.'));
    $('strip').hidden = false;
    return;
  }
  document.body.dataset.kind = 'app';
  appIcon().then((draw) => setIcon(app.desk, draw)).catch(console.warn);
  if (!app.desk.home) return app.show('setup');
  turnUp(app.desk); // still down when the app went away in the middle of a recording
  await openFiles();
  await float();
  if (!await isSetUp()) return app.show('setup');
  await startOnMac();
  await startHidden();
}
boot().catch((e) => { console.error(e); toast(`Open Mic could not start: ${e.message}`, null, 60_000); });
