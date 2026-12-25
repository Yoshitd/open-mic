// Global shortcuts as the desktop API names them ('Alt+Shift+D'). No page access here.
const MODS = [['metaKey', 'Command'], ['ctrlKey', 'Control'], ['altKey', 'Alt'], ['shiftKey', 'Shift']];
const NAMED = { Space: 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right' };

function keyOf(code) {
  const m = /^(?:Key([A-Z])|Digit(\d)|(F(?:[1-9]|1\d|20)))$/.exec(code);
  return m ? m[1] ?? m[2] ?? m[3] : NAMED[code] ?? null;
}

/**
 * Reads a key press. {accel} when it can be used, {wait:true} while only modifiers are down, {problem} otherwise.
 * Uses the key's position, so it works on a Bulgarian layout.
 */
export function fromKeys(e) {
  if (/^(Meta|Control|Alt|Shift)/.test(e.code)) return { wait: true };
  const mods = MODS.filter(([flag]) => e[flag]).map(([, name]) => name), key = keyOf(e.code);
  if (!key) return { problem: 'Use a letter, a number, an arrow, Space or an F key.' };
  if (mods.length < 2) return { problem: 'Hold two of Command, Control, Option and Shift with the key.' };
  if (mods.includes('Control') && mods.includes('Alt')) return { problem: 'Control with Option belongs to VoiceOver. Pick another pair.' };
  return { accel: [...mods, key].join('+') };
}

/** 'Alt+Shift+D' to 'Option+Shift+D', the name on the key. */
export const label = (accel) => accel.replace('Alt', 'Option');
