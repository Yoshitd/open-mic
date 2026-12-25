// Listens for the words that start and stop a dictation. It is handed sound in blocks and asks for a look at a piece of it only when somebody has spoken. No page access here.
import { langOf } from './text.js';
import { RATE, join, level } from './wav.js';

export const BLOCK = RATE / 20;     // 50 ms, the size of every block below
const LEAD = 6, GAP = 10;           // kept from before the first sound; quiet that ends a phrase
const HEAD = 44, TAIL = 50;         // the start of a phrase, searched for the first words; its end, searched for the last ones
const KEEP = 200, AFTER = 3;        // sound held while nothing is recorded; kept after Stop, so the last sound is not cut
const QUIET = 300, SPOKEN = 5;      // a dictation started by voice ends after 15 quiet seconds; less sound than this holds no words
const PAUSE = 5, WORD = 24;         // quiet that sets one word apart; longer sound than this is more than one word
const LOW = 0.002, HIGH = 0.05;     // loudness that always counts as quiet, and that always counts as speech
const STEADY = 0.004;               // when even the quieter quarter of the last 10 seconds is louder than this, something plays without a break, such as music
const STEP = 18, SPAN = 46;         // then there are no pauses to go by, and it looks this often at this much
const ROOM = 60;                    // the quietest of the last 3 seconds is how loud the room is; speech has such gaps, a steady hum has only itself

// ---------- finding the words

/** One word, letters only, with spellings that sound the same or close with an accent made equal: "Mike" and "mic", "back" and "wake". */
const fold = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '').replace(/ck|c|q/g, 'k').replace(/ph/g, 'f').replace(/[wb]/g, 'v').replace(/(.)\1+/gu, '$1').replace(/(?<=..)e$/, '');
const foldAll = (phrase) => phrase.trim().split(/\s+/).map(fold).join('');
export const letters = (phrase) => foldAll(phrase).length;
/** A phrase as short as "End" is part of too many sentences. It counts only when it is said on its own, with a pause before and after. */
export const isShort = (phrase) => letters(phrase) < 5;

function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let k = 1; k <= b.length; k++) next[k] = Math.min(row[k] + 1, next[k - 1] + 1, row[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** What whisper is told to expect. It hears short phrases badly without this, most of all with an accent. The sentences around them matter: with the phrases alone it hears them in a cough. */
const expect = ({ wake, end }, lang) => (lang === 'bg' ? `Здравей. ${wake}. Да, така мисля. ${end}. Благодаря, до утре.` : `Hello. ${wake}. Yes, I think so. ${end}. Thank you, see you tomorrow.`);

/** Finds the phrase in a list of words. 'wake' has to be how they begin, after one other word at most, and 'end' how they end; 'any' may be among other words, such as a song's. @returns {{at:number, to:number}|null} the first word and the one after the last */
export function findPhrase(words, phrase, kind) {
  const heard = words.map((w, i) => ({ i, f: fold(w) })).filter((w) => w.f), want = foldAll(phrase), n = phrase.trim().split(/\s+/).length, slack = want.length < 7 ? 0 : Math.floor(want.length / 4);
  if (isShort(phrase) && kind === 'any') { // the last word, and a sentence of its own
    const last = heard.at(-1);
    return want && last?.f === want && (heard.length === 1 || /[.!?…]$/.test(words[last.i - 1])) ? { at: last.i, to: last.i + 1 } : null;
  }
  if (isShort(phrase)) return want && heard.map((w) => w.f).join('') === want ? { at: heard[0].i, to: heard.at(-1).i + 1 } : null;
  let best = null;
  if (want) for (let size = Math.max(1, n - 1); size <= n + 1; size++) {
    for (const s of kind === 'any' ? heard.keys() : kind === 'wake' ? [0, 1] : [heard.length - size]) {
      if (s < 0 || s + size > heard.length) continue;
      const off = distance(heard.slice(s, s + size).map((w) => w.f).join(''), want);
      if (off <= slack && off < (best?.off ?? 99)) best = { off, at: heard[s].i, to: heard[s + size - 1].i + 1 };
    }
  }
  return best && { at: best.at, to: best.to };
}

/** Takes the phrases off the ends of a text, for when a word was only partly cut from the sound. */
export function strip(text, { wake, end }) {
  const words = (t) => [...t.matchAll(/\S+/g)], look = (w, phrase, kind) => findPhrase(w.map((m) => m[0]), phrase, kind);
  let w = words(text), hit = isShort(end) ? /(^|[.!?…]\s+)\S+$/u.test(text) && look(w.slice(-1), end, 'end') && { at: w.length - 1 } : look(w, end, 'end'); // a short one only as a sentence of its own
  if (hit) { text = text.slice(0, w[hit.at].index).replace(/[\s,;:–-]+$/, ''); w = words(text); }
  hit = look(w, wake, 'wake');
  if (hit?.at === 0) { text = text.slice(w[hit.to]?.index ?? text.length); text = text.charAt(0).toUpperCase() + text.slice(1); }
  return text;
}

// ---------- hearing them

/**
 * @param {Object} on
 * @param {() => {wake:string, end:string}} on.phrases
 * @param {(samples:Float32Array, lang:string, expected:string, timed:boolean) => Promise<{text:string, from?:number, to?:number}[]>} on.hear   the words in a piece of sound; timed: with their places, in samples
 * @param {(at:number) => void} on.wake        the first words were said; `at` is where the dictation begins, for record()
 * @param {(spoken:boolean) => void} on.end    the last words were said, or a dictation started by voice went quiet
 */
export function createEar(on) {
  let blocks = [], first = 0, talk = null, before = null, take = null, line = Promise.resolve(), newest = 0;
  let floor = 0, music = false, looked = 0, since = 0, through = false; // the quieter quarter of the last 10 seconds; whether it is steady sound; the last look in it; what was already used; whether the first words were heard through it
  const now = () => first + blocks.length;
  const part = (a, b) => blocks.slice(Math.max(0, a - first), Math.max(0, b - first));
  const sound = (a, b) => join(part(a, b).map((x) => x.data));
  const spoken = (a, b) => part(a, b).filter((x) => x.loud).length >= SPOKEN;
  /** Where to cut near i, because word times are a little off: the nearest pause within `far` blocks, or else i itself. A bit of the phrase that stays is taken off the text by strip(); a word that is lost stays lost. */
  function pauseNear(i, far) {
    for (let d = 0; d <= far; d++) for (const at of [i - d, i + d]) if (at >= first && at < now() && !blocks[at - first].loud) return at;
    return Math.max(first, Math.min(i, now()));
  }

  /** Where the phrase is in a piece of sound, in samples, or null. Whisper hears less well when it also has to tell the times, so it is asked for them only once the phrase is there. */
  async function spot(kind, samples, any) {
    const phrases = on.phrases(), lang = langOf(phrases[kind]), hear = (timed) => on.hear(samples, lang, expect(phrases, lang), timed), find = (words) => findPhrase(words.map((w) => w.text), phrases[kind], any ? 'any' : kind);
    const words = await hear(false), hit = find(words);
    if (!hit) return null;
    if (isShort(phrases[kind]) && !any) return { from: 0, to: samples.length };
    const timed = await hear(true), t = find(timed);
    if (t) return { from: timed[t.at].from, to: timed[t.to - 1].to };
    const until = (n) => words.slice(0, n).reduce((sum, w) => sum + w.text.length, 0) / words.reduce((sum, w) => sum + w.text.length, 0) * samples.length;
    return { from: until(hit.at), to: until(hit.to) }; // about right, by the share of letters
  }

  /** One look at a time. A look for the first words is skipped when a newer phrase is waiting. */
  function ask(kind, a, b, any = false) {
    const mine = kind === 'wake' || any ? ++newest : 0, t = take, samples = sound(a, b);
    line = line.then(async () => {
      if (take !== t || t?.cut || (mine && mine !== newest)) return;
      const hit = await spot(kind, samples, any);
      if (!hit || take !== t || t?.cut) return;
      if (kind === 'wake') { const i = a + Math.round(hit.to / BLOCK); since = i; through = any; on.wake(pauseNear(i, 5)); return; }
      const i = a + Math.round(hit.from / BLOCK);
      t.cut = Math.max(t.from, pauseNear(i, 5)); since = now(); on.end(spoken(t.from, t.cut) || (t.music && t.cut - t.from > 24)); // in loud music a voice may hardly stand out
    }).catch((e) => console.warn('ear:', e.message));
  }

  /** Where the last thing that was said begins, when a pause sets it apart and it is no longer than a word. Otherwise -1. */
  function lastWord(from, to) {
    const loud = (i) => blocks[i - first]?.loud; let i = to - 1, quiet = 0;
    while (i >= from && !loud(i)) i--;
    const last = i; let start = i;
    for (; i >= from && quiet < PAUSE && last - start <= WORD; i--) if (loud(i)) { start = i; quiet = 0; } else quiet++;
    return start < from || last - start > WORD ? -1 : Math.max(from, start - 3);
  }
  function askEnd(from, to) {
    if (!isShort(on.phrases().end)) return ask('end', Math.max(from, to - TAIL), to);
    const at = lastWord(from, to); if (at >= 0) ask('end', at, to);
  }
  function askWake(from, to, over) {
    if (!isShort(on.phrases().wake)) return ask('wake', from, Math.min(to, from + HEAD));
    const at = over ? lastWord(from, to) : -1; if (at >= 0 && at - from <= LEAD) ask('wake', at, to);
  }

  /** In steady sound: a look at the last seconds, wherever the words are in them, as long as something in there stands out a little. */
  function scan(n) {
    const kind = take ? 'end' : 'wake', a = Math.max(first, since, take?.from ?? 0, n + 1 - SPAN);
    if (n - looked < STEP || n + 1 - a < 12 || take?.cut || (!take && isShort(on.phrases().wake))) return;
    looked = n;
    if (part(n - STEP - 6, n + 1).some((x) => x.l > floor * 1.5)) ask(kind, a, n + 1, true);
  }

  function hear(n, loud) {
    if (loud) { talk ??= { from: n - LEAD, last: n, asked: false }; talk.last = n; }
    if (take && loud && (!take.music || blocks.at(-1).l > take.floor * 3)) take.quiet = 0;
    else if (take?.voice && !take.cut && ++take.quiet >= QUIET) { take.cut = since = n; on.end(spoken(take.from, n)); }
    if (take ? take.music : music || (talk?.asked && n - talk.from >= HEAD)) scan(n);
    if (!talk) return;
    const over = n - talk.last >= GAP, to = Math.min(n + 1, talk.last + 5);
    if (take ? over : !talk.asked && (over || n - talk.from >= HEAD)) {
      talk.asked = true;
      if (take) askEnd(take.from, to); else if (!music || isShort(on.phrases().wake)) askWake(Math.max(first, talk.from), to, over);
    }
    if (over) { before = { to }; talk = null; }
  }

  return {
    push(data) {
      const l = level(data), n = now(), room = blocks.slice(-ROOM).reduce((min, x) => Math.min(min, x.l), l);
      const levels = blocks.slice(-KEEP).map((x) => x.l).sort((a, b) => a - b);
      floor = levels.length < ROOM ? 0 : levels[levels.length >> 2]; music = floor > STEADY;
      if (take) { take.floor = Math.min(take.floor, floor || Infinity); take.music ||= music; } // it may have begun only now
      const loud = l > (music ? Math.max(room, floor) * 2.2 : Math.min(HIGH, Math.max(LOW, room * 2.2)));
      blocks.push({ data, l, loud });
      hear(n, loud);
      if (take) { take.onLevel(l); if (take.left && !--take.left) take.over(); }
      const keep = take ? Math.min(take.from, now() - KEEP) : now() - KEEP;
      if (keep - first > 100) { blocks.splice(0, keep - first); first = keep; }
    },
    /** Records from `from`, or from now on. The same shape as openMic(). */
    record(onLevel, from) {
      const t = take = { from: Math.max(from ?? now(), first), cut: 0, voice: from !== undefined, music: music || through, floor: floor || Infinity, quiet: 0, onLevel, left: 0, over: null };
      const session = {
        onLost: null, ready: Promise.resolve(),
        async stop() {
          if (!t.cut) { await new Promise((over) => { t.left = AFTER; t.over = over; setTimeout(over, 400); }); t.cut ||= now(); }
          const samples = sound(t.from, t.cut);
          session.cancel();
          return samples;
        },
        cancel() { if (take !== t) return; take = null; t.freed?.(); },
      };
      if (before && from !== undefined && before.to > t.from && !talk) askEnd(t.from, before.to); // all of it was said before the first words were recognised
      t.session = session;
      return session;
    },
    get busy() { return !!take; },
    free: () => (take ? new Promise((r) => { take.freed = r; }) : Promise.resolve()),
    /** The microphone went away. What was said so far is still turned into text. */
    lost() { take?.session.onLost?.(); talk = before = null; },
  };
}
