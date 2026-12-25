// The panel's main screen and the bar. Both draw what the state says and nothing else.
import { el, isToday, when } from './kit.js';
import { icon } from './icons.js';
import { choice, iconButton, wave } from './pieces.js';
import { LANGS, TARGETS } from './data.js';
import { canCancel, isFree, statusOf } from './status.js';
import { clock, langOf, plural } from './text.js';
import { label } from './shortcut.js';

/** How to start, for the status line while nothing is recorded. */
const howTo = (app) => (app.hearing ? `Say "${app.settings.wake}" to dictate` : app.shortcutWorks('dictate') ? `${label(app.settings.shortcuts.dictate)} to dictate` : 'Ready');

const elapsed = (state) => clock(state.at === 'recording' && state.since !== null ? Date.now() - state.since : 0);

/** The status line and its button, shared by the panel and the bar. */
function statusLine(app) {
  const text = el('span'), action = el('button.k-link', { type: 'button', hidden: true });
  const node = el('p.status', { role: 'status' }, text, action);
  return {
    node,
    render(state, idleText, brief = false, instead = '') {
      const s = statusOf(state), a = app.actions[s.action];
      node.dataset.tone = s.tone; text.textContent = instead || (brief && s.short) || s.text || idleText;
      action.hidden = !a; action.textContent = a?.label ?? ''; action.onclick = a?.run ?? null;
    },
  };
}

export function pill(app) {
  const main = el('button.dot', { type: 'button', onclick: () => app.record() });
  const bars = wave(30), time = el('span.time'), where = el('span.where'), status = statusLine(app);
  const name = el('span.name', {}, 'Open Mic'), cancel = el('button.k-link', { type: 'button', onclick: () => app.cancel() }, 'Cancel');
  const grow = iconButton('grow', 'Open the full window', () => app.resize('full')), hide = iconButton('close', 'Close the window', () => app.hide());
  const live = el('div.live', {}, bars.node, el('div.when', {}, time, where));
  const node = el('div.pill.k-drag', {}, el('div.top', {}, name, cancel, grow, hide), el('div.now', {}, main, live, status.node));
  return {
    node, push: bars.push, tick: (state) => { time.textContent = elapsed(state); },
    render(state) {
      const recording = state.at === 'recording', on = recording && state.since !== null;
      node.dataset.at = state.at;
      main.replaceChildren(icon(recording ? 'stop' : 'mic'));
      main.setAttribute('aria-label', recording ? 'Stop and transcribe' : 'Record'); main.title = main.getAttribute('aria-label');
      main.disabled = !app.ready || !(recording || isFree(state));
      live.hidden = !on; status.node.hidden = on;
      if (!recording) bars.clear();
      where.textContent = recording ? { cursor: 'Cursor', journal: 'Journal', copy: 'Copy' }[state.job.target] : '';
      cancel.hidden = !canCancel(state); name.hidden = !cancel.hidden;
      status.render(state, howTo(app), true);
      grow.hidden = !app.canShrink; hide.hidden = !app.canHide; rename(hide, closeName(app));
      this.tick(state);
    },
  };
}

const closeName = (app) => (app.hearing ? 'Close the window and stop listening' : 'Close the window');
const rename = (button, name) => { button.title = name; button.setAttribute('aria-label', name); };

export function mainView(app) {
  const record = el('button.ct-btn.record', { type: 'button', onclick: () => app.record() });
  const keys = el('kbd'), cancel = el('button.ct-btn.ct-btn--outline.k-sm', { type: 'button', onclick: () => app.cancel() }, 'Cancel');
  const bars = wave(64), time = el('span.time'), status = statusLine(app);
  const shrink = iconButton('hide', 'Make the window small', () => app.resize('pill'));
  const hide = iconButton('close', 'Close the window', () => app.hide());
  const lang = choice('Language', LANGS, app.settings.lang, (v) => app.set({ lang: v }));
  const target = choice('Where the text goes', TARGETS, app.settings.target, (v) => app.set({ target: v }));
  const count = el('span.ct-note'), list = el('ul.entries'), empty = el('div.empty');
  const search = el('input.ct-input.k-input', { type: 'search', placeholder: 'Search what you said', 'aria-label': 'Search what you said', oninput: () => { app.ui.query = search.value; history(); } });
  const searchBox = el('div.search', {}, icon('search'), search);

  const node = el('div.view', {},
    el('header.bar.k-drag', {}, el('h1', {}, 'Open Mic'), iconButton('gear', 'Settings', () => app.show('settings')), shrink, hide),
    el('div.deck', {},
      el('div.row', {}, record, keys, cancel),
      el('div.meter', {}, bars.node, el('div.row', {}, status.node, time, count)),
      lang, target),
    el('div.past', {}, el('div.row', {}, el('h2', {}, 'History'), searchBox), list, empty));

  function entry(e) {
    const long = e.text.length > 200 || e.text.split('\n').length > 4;
    const text = el('p.k-text.said', { lang: langOf(e.text) }, e.text);
    if (long) text.classList.add('short');
    const more = long && el('button.k-link', { type: 'button', 'aria-expanded': 'false', onclick: () => {
      const open = !text.classList.toggle('short'); more.textContent = open ? 'Show Less' : 'Show All'; more.setAttribute('aria-expanded', String(open));
    } }, 'Show All');
    const busy = app.ui.tidying.has(e.id);
    return el('li.entry', { 'aria-busy': busy ? 'true' : null }, text, more,
      el('div.row', {},
        el('span.ct-note', {}, busy ? 'Tidying up' : `${when(e.at)}, ${plural(e.words, 'word')}${e.saved ? ', in Ledge' : ''}`),
        el('span.tools', {},
          iconButton('copy', 'Copy', () => app.copy(e)),
          app.sample && iconButton('tidy', 'Tidy with Claude', () => app.tidyEntry(e), { disabled: busy }),
          !e.saved && iconButton('save', 'Save to Ledge', () => app.saveEntry(e)),
          iconButton('trash', 'Delete', () => app.removeEntry(e)))));
  }
  function history() {
    const all = app.history, q = app.ui.query.trim().toLocaleLowerCase();
    const found = q ? all.filter((e) => e.text.toLocaleLowerCase().includes(q)) : all;
    const today = all.filter((e) => isToday(e.at)).reduce((n, e) => n + e.words, 0);
    count.textContent = all.length ? `${plural(today, 'word')} today` : '';
    searchBox.hidden = !all.length;
    list.replaceChildren(...found.map(entry)); list.hidden = !found.length;
    empty.hidden = !!found.length || !app.ready;
    empty.replaceChildren(...(all.length ? [el('p', {}, `Nothing you said contains "${app.ui.query.trim()}".`)] : [
      el('div.art', { 'aria-hidden': 'true' }, el('img', { src: 'ds/art/sun-torn.svg', alt: '' }), el('img', { src: 'ds/art/microphone.webp', alt: '' })),
      el('div', {}, el('h3', {}, app.settings.keep ? 'Nothing Said Yet' : 'History Is Off'),
        el('p', {}, app.settings.keep ? `Click into any app, ${app.settings.listen ? `say "${app.settings.wake}" or ` : ''}press the shortcut and speak. What you say is listed here.` : 'What you say is typed but not kept. Turn history on in settings.'))]));
  }
  const view = {
    node, push: bars.push, history, tick: (state) => { time.textContent = elapsed(state); },
    settings() {
      lang.set(app.settings.lang); target.set(app.settings.target);
      keys.textContent = label(app.settings.shortcuts.dictate); shrink.hidden = !app.canShrink; hide.hidden = !app.canHide;
    },
    render(state) {
      const recording = state.at === 'recording';
      record.replaceChildren(icon(recording ? 'stop' : 'mic'), recording ? 'Stop' : 'Record');
      record.disabled = !app.ready || !(recording || isFree(state));
      cancel.hidden = !canCancel(state); keys.hidden = !cancel.hidden || !app.shortcutWorks('dictate');
      if (!recording) bars.clear();
      rename(hide, closeName(app));
      time.hidden = !recording; count.hidden = !isFree(state); node.dataset.at = state.at;
      status.render(state, app.ready ? howTo(app) : 'Opening', false, app.hearing && state.since ? `Say "${app.settings.end}" to finish` : '');
      view.tick(state);
    },
  };
  return view;
}
