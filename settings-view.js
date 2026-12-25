// The settings screen. Built fresh each time it opens.
import { el, setTheme, savedTheme, THEMES } from './kit.js';
import { choice, iconButton, toggle } from './pieces.js';
import { MODELS, WORDS } from './data.js';
import { isShort, letters } from './ear.js';
import { downloadModel, hasModel } from './engine.js';
import { fromKeys, label } from './shortcut.js';

export const megabytes = (mib) => Math.round(mib * 1.048576);
export const progressText = (key) => (mib) => `${megabytes(Math.min(mib, MODELS[key].mib))} of ${megabytes(MODELS[key].mib)} MB`;

const section = (title, ...kids) => el('section', {}, el('h2', {}, title), ...kids);

function shortcutRow(app, key, name) {
  const show = el('kbd'), note = el('p.ct-note', { role: 'status' });
  const button = el('button.ct-btn.ct-btn--outline.k-sm', { type: 'button' }, 'Change');
  let stop = null;
  const draw = () => {
    show.textContent = label(app.settings.shortcuts[key]);
    button.textContent = 'Change'; button.setAttribute('aria-label', `Change the ${name} shortcut`);
    note.textContent = app.shortcutProblem(key);
  };
  button.onclick = async () => {
    if (stop) return stop();
    await app.pauseShortcuts();
    show.textContent = 'Press the keys'; button.textContent = 'Cancel'; note.textContent = '';
    const listen = (e) => {
      if (e.key === 'Tab') return stop();
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') return stop();
      const r = fromKeys(e), other = key === 'dictate' ? 'journal' : 'dictate';
      if (r.wait) return;
      if (r.problem) { note.textContent = r.problem; return; }
      if (r.accel === app.settings.shortcuts[other]) { note.textContent = 'The other shortcut already uses these keys.'; return; }
      app.set({ shortcuts: { ...app.settings.shortcuts, [key]: r.accel } }); stop();
    };
    stop = async () => { stop = null; removeEventListener('keydown', listen, true); button.removeEventListener('blur', leave); await app.resumeShortcuts(); draw(); };
    const leave = () => stop?.();
    addEventListener('keydown', listen, true); button.addEventListener('blur', leave);
  };
  draw();
  return { node: el('div.setting', {}, el('span', {}, name), show, button, note), draw: () => { if (!stop) draw(); }, close: () => stop?.() };
}

function modelRow(app, key, redraw) {
  const m = MODELS[key], note = el('p.ct-note', { role: 'status' });
  const pick = el('input', { type: 'radio', name: 'model', value: key, checked: app.settings.model === key, disabled: true, onchange: () => app.set({ model: key }) });
  const button = el('button.ct-btn.ct-btn--outline.k-sm', { type: 'button', hidden: true, 'aria-label': `Download the ${m.name} model` }, 'Download');
  const get = async () => {
    button.disabled = true;
    const text = progressText(key);
    try { await downloadModel(app.desk, key, (n) => { note.textContent = text(n); }); app.set({ model: key }); redraw(); }
    catch (e) { note.textContent = e.message; button.disabled = false; }
  };
  button.onclick = get;
  const size = `${megabytes(m.mib)} MB`;
  if (app.live) hasModel(app.desk, key).then((has) => { pick.disabled = !has; button.hidden = has; note.textContent = has ? `${size}, on this Mac` : size; }, (e) => { note.textContent = e.message; });
  else { pick.disabled = false; note.textContent = size; }
  return el('div.setting.model', {}, el('label', {}, pick, el('span', {}, el('strong', {}, m.name), ` ${m.about}`)), button, note);
}

function replacements(app) {
  const box = el('div.pairs');
  const save = () => app.set({ replacements: rows.map(({ from, to }) => ({ from: from.value, to: to.value })) });
  let rows = [];
  const add = (r = { from: '', to: '' }) => {
    const field = (name, value) => el('input.ct-input.k-input', { value, 'aria-label': name, placeholder: name, oninput: save, spellcheck: false });
    const row = { from: field('When I say', r.from), to: field('Write', r.to) };
    row.node = el('div.pair', {}, row.from, row.to, iconButton('close', 'Remove this replacement', () => { rows = rows.filter((x) => x !== row); row.node.remove(); save(); more.focus(); }));
    rows.push(row); box.append(row.node);
    return row;
  };
  const more = el('button.ct-btn.ct-btn--outline.k-sm', { type: 'button', onclick: () => add().from.focus() }, 'Add Replacement');
  app.settings.replacements.forEach(add);
  return [box, more];
}

/** The phrase that starts or stops a dictation. A bad one is not saved, and the note says why. */
function phraseField(app, key, name) {
  const note = el('small', { role: 'status' }), input = el('input.ct-input.k-input', { value: app.settings[key], maxLength: 40, spellcheck: false, autocomplete: 'off', placeholder: WORDS[key] });
  input.oninput = () => {
    const v = input.value.trim() || WORDS[key], other = app.settings[key === 'wake' ? 'end' : 'wake'];
    const problem = letters(v) < 3 ? 'Too short to be heard well. Use a longer word.' : v.toLowerCase() === other.toLowerCase() ? 'Use different words to start and to finish.' : '';
    note.textContent = problem || alone(v);
    if (!problem) app.set({ [key]: v });
  };
  const alone = (v) => (isShort(v) ? 'Say it on its own, with a pause before it.' : '');
  note.textContent = alone(app.settings[key]);
  return el('label.ct-field', {}, name, input, note);
}

export function settingsView(app) {
  const keys = [shortcutRow(app, 'dictate', 'Dictate'), shortcutRow(app, 'journal', 'Journal entry')];
  const tidying = section('Tidying', toggle('Tidy up with Claude', app.settings.tidy, (v) => app.set({ tidy: v })),
    el('p.hint', {}, 'Sends the text to Claude to fix punctuation and remove filler words. The sound is never sent.'));
  const models = el('div', { role: 'radiogroup', 'aria-label': 'Voice model' });
  const drawModels = () => models.replaceChildren(...Object.keys(MODELS).map((k) => modelRow(app, k, drawModels)));
  drawModels();
  const theme = Object.fromEntries(THEMES.map((t) => [t, t[0].toUpperCase() + t.slice(1)]));
  const node = el('div.view', {},
    el('header.bar.k-drag', {}, iconButton('back', 'Back', () => app.show('main')), el('h1', {}, 'Settings')),
    el('div.settings', {},
      section('Shortcuts', ...keys.map((k) => k.node),
        el('p.hint', {}, 'Press once to start and again to stop. Say "new line" or "нов ред" to break the line, and "new paragraph" or "нов абзац" to leave an empty one.')),
      section('Start And Finish By Voice', toggle('Listen for my words', app.settings.listen, (v) => app.set({ listen: v })),
        phraseField(app, 'wake', 'To start, say'), phraseField(app, 'end', 'To finish, say'),
        el('p.hint', {}, 'Say the first words after a short pause, then go on speaking. 15 seconds of quiet also finish. Open Mic hears you only while its window is open, but that can be the small one. The microphone stays on while it listens, so the orange dot stays too, and the microphone in the menu bar has waves beside it. The sound is checked on this Mac and then deleted.')),
      section('Music', toggle('Turn the sound down while I speak', app.settings.quieter, (v) => app.set({ quieter: v })),
        el('p.hint', {}, 'What plays on this Mac gets quieter while you dictate and goes back up when you finish. Open Mic also hears your words through music, but not through singing that is as loud as you are.')),
      app.live && section('Window', toggle('Start with the window hidden', app.settings.background, (v) => app.set({ background: v })),
        el('p.hint', {}, 'The shortcuts and the menu bar go on working. While Open Mic listens for your words it starts as a small window instead, because it cannot hear with its window closed.')),
      section('Voice Model', models),
      section('Words To Recognise',
        el('label.ct-field', {}, el('small', {}, 'Names and terms you use often, with commas between them.'),
          el('textarea.ct-input', { rows: 3, value: app.settings.words, oninput: (e) => app.set({ words: e.target.value }), 'aria-label': 'Words to recognise' }))),
      section('Replacements', el('p.hint', {}, 'Whole words, in any case.'), ...replacements(app)),
      tidying,
      section('History', toggle('Keep what I say', app.settings.keep, (v) => app.set({ keep: v })),
        el('p.hint', {}, 'The newest 300 texts stay on this Mac. Recordings are deleted once they are text.'),
        el('button.ct-btn.ct-btn--danger.k-sm', { type: 'button', onclick: () => app.clearHistory() }, 'Delete History')),
      section('Theme', choice('Theme', theme, savedTheme(), setTheme)),
      app.live && section('On This Mac', el('div.row.start', {},
        el('button.ct-btn.ct-btn--outline.k-sm', { type: 'button', onclick: () => app.show('setup') }, 'Check Setup'),
        el('button.ct-btn.ct-btn--outline.k-sm', { type: 'button', onclick: () => app.permissions() }, 'Permissions')))));
  /** Permissions and Claude can arrive while the screen is open. */
  const refresh = () => { keys.forEach((k) => k.draw()); tidying.hidden = !app.sample; };
  refresh();
  return { node, refresh, close: () => keys.forEach((k) => k.close()) };
}
