// Everything that can go wrong with a dictation, what the person reads, and the button that helps.
export class Fault extends Error {
  /** @param {keyof FAULTS} reason */
  constructor(reason, detail = '') { super(detail || reason); this.reason = reason; this.detail = detail; }
}

/** `short` is for the bar, where there is room for a few words. `calm` marks an outcome that is not an error. `action` names an entry of ACTIONS in app.js. */
export const FAULTS = {
  nothing: { text: "Didn't hear anything.", calm: true },
  preview: { text: 'The microphone works. The app on your Mac turns speech into text.', short: 'The microphone works here.', calm: true },
  blocked: { text: 'The microphone is blocked. Allow it in System Settings.', short: 'The microphone is blocked.', action: 'micSettings' },
  blockedHere: { text: 'The microphone is blocked on this page.' },
  noMic: { text: 'No microphone found. Connect one and try again.', short: 'No microphone found.' },
  micBusy: { text: 'The microphone did not start. Close other apps that use it and try again.', short: 'The microphone did not start.' },
  worklet: { text: 'Part of Open Mic did not load. Check the internet connection and try again.', short: 'Part of the app did not load. Try again.' },
  asleep: { text: 'The microphone did not start. Click Record in the window once.', short: 'Click the microphone once to start it.' },
  engine: { text: 'The speech engine is missing. Install it in setup.', short: 'The speech engine is missing.', action: 'setup' },
  model: { text: 'The voice model is missing. Download it in setup.', short: 'The voice model is missing.', action: 'setup' },
  whisper: { text: 'The speech engine stopped before it finished. Try again.' },
  deliver: { text: 'The clipboard did not take the text. Try again.' },
  journal: { text: 'The journal entry was not saved. Its text is on the clipboard.', short: 'Not saved. The text is on the clipboard.' },
  unknown: { text: 'Something went wrong. Try again.' },
};
