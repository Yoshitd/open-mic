// whisper.cpp on this Mac: finding it, installing it, its models, and turning one recording into text.
import { SUPPORT, abs, run } from './kit.js';
import { MODELS } from './data.js';
import { RATE, boost, encodeWav, hasSpeech } from './wav.js';
import { Fault } from './faults.js';

export const DIR = `${SUPPORT}/openmic`;
const MODEL_DIR = `${SUPPORT}/models`;
const BINS = ['/opt/homebrew/bin', '/usr/local/bin'];
const URL_BASE = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/';
export const BREW_COMMAND = '/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"';

async function find(desk, name) {
  for (const dir of BINS) if (await desk.d.fs.exists(`${dir}/${name}`)) return `${dir}/${name}`;
  return null;
}
export const hasEngine = async (desk) => (await find(desk, 'whisper-cli')) !== null;
export const hasBrew = async (desk) => (await find(desk, 'brew')) !== null;

const lastLine = (s) => s.split(/[\r\n]+/).map((l) => l.trim()).filter(Boolean).pop() ?? '';

/** @param {(line:string) => void} log */
export async function installEngine(desk, log) {
  const brew = await find(desk, 'brew');
  if (!brew) throw new Error('Homebrew is not installed yet. Copy the command above, run it in Terminal, then press Install again.');
  log('Installing whisper-cpp with Homebrew. This can take a few minutes.');
  const show = (s) => { const l = lastLine(s); if (l) log(l.slice(0, 160)); };
  const r = await run(desk, brew, ['install', 'whisper-cpp'], { env: { NONINTERACTIVE: '1', HOMEBREW_NO_ENV_HINTS: '1' }, onOut: show, onErr: show });
  if (!(await hasEngine(desk))) throw new Error(`Homebrew could not install it: ${lastLine(r.err) || lastLine(r.out) || `code ${r.code}`}. Press Install to try again.`);
}

const modelPath = (key) => `${MODEL_DIR}/${MODELS[key].file}`;
export const hasModel = (desk, key) => desk.d.fs.exists(modelPath(key));

const MIB = 1048576;
const CURL = { 6: 'There is no internet connection.', 7: 'The download server did not answer.', 23: 'The file could not be written. Check the free space on your Mac.', 28: 'The connection timed out.' };
const downloads = new Map();

/** Downloads, checks and puts a model in place. A second call for the same model joins the first. onProgress(MiB so far). */
export function downloadModel(desk, key, onProgress) {
  let d = downloads.get(key);
  if (!d) {
    d = { watchers: new Set() };
    d.promise = fetchModel(desk, key, (n) => d.watchers.forEach((f) => f(n))).finally(() => downloads.delete(key));
    downloads.set(key, d);
  }
  d.watchers.add(onProgress);
  return d.promise;
}

async function fetchModel(desk, key, onProgress) {
  const { file, sha1, mib } = MODELS[key], { fs } = desk.d, part = `${modelPath(key)}.part`;
  await fs.mkdir(MODEL_DIR, { recursive: true });
  const size = async () => (await fs.stat(part).catch(() => ({ size: 0 }))).size / MIB;
  onProgress(await size());
  const timer = setInterval(async () => onProgress(await size()), 500);
  let r;
  try { r = await run(desk, 'curl', ['-L', '--fail', '-sS', '-C', '-', '-o', abs(desk, part), URL_BASE + file]); }
  finally { clearInterval(timer); }
  // A part that is already whole makes the server refuse to continue it (22 or 33). The checksum decides then.
  if (r.code !== 0 && !([22, 33].includes(r.code) && await size() >= mib)) throw new Error(`${CURL[r.code] ?? `The download stopped: ${lastLine(r.err) || `code ${r.code}`}.`} Press Download to continue where it stopped.`);
  onProgress(await size());
  const sum = await run(desk, 'shasum', ['-a', '1', abs(desk, part)]);
  if (sum.code !== 0) throw new Error('The downloaded file could not be checked. Press Download to check it again.');
  if (sum.out.trim().split(/\s+/)[0] !== sha1) { await fs.rm(part); throw new Error('The downloaded file was damaged, so it was deleted. Press Download to start again.'); }
  await fs.rename(part, modelPath(key));
}

const onDisk = new Set(); // recordings that exist right now

/** Samples to whisper's raw text. */
export async function transcribe(desk, samples, { lang, model, words }) {
  if (!hasSpeech(samples)) return '';
  const prompt = words.split(/[,\n]/).map((w) => w.trim()).filter(Boolean).join(', ');
  return whisper(desk, samples, model, ['-l', lang, '-nt', ...(prompt ? ['--prompt', prompt] : [])]);
}

/** The words in a few seconds of sound; timed: and where they are, in samples. By the light model when it is here, because this runs each time somebody speaks. */
export async function hearWords(desk, samples, lang, prompt, timed) {
  const out = await whisper(desk, samples, await hasModel(desk, 'light') ? 'light' : 'best', ['-l', lang, '--prompt', prompt, ...(timed ? ['-ml', '1', '-sow'] : ['-nt'])]);
  if (!timed) return out.split(/\s+/).filter(Boolean).map((text) => ({ text }));
  const at = (t) => { const [h, m, s] = t.split(':').map(Number); return Math.round((h * 3600 + m * 60 + s) * RATE); };
  return [...out.matchAll(/^\[([\d:.]+) --> ([\d:.]+)\] *(.*)$/gm)].map(([, from, to, text]) => ({ text: text.trim(), from: at(from), to: at(to) })).filter((w) => w.text);
}

/** Runs whisper on a recording, which is deleted whatever happens. */
async function whisper(desk, samples, model, options) {
  const bin = await find(desk, 'whisper-cli');
  if (!bin) throw new Fault('engine');
  if (!(await hasModel(desk, model))) throw new Fault('model');
  const wav = `${DIR}/rec-${crypto.randomUUID()}.wav`;
  onDisk.add(wav);
  await desk.d.fs.mkdir(DIR, { recursive: true });
  try {
    await desk.d.fs.writeFile(wav, encodeWav(boost(samples)));
    const r = await run(desk, bin, ['-m', abs(desk, modelPath(model)), '-f', abs(desk, wav), '-np', ...options]);
    if (r.code !== 0) throw new Fault('whisper', lastLine(r.err));
    return r.out;
  } finally { await desk.d.fs.rm(wav, { force: true }).catch(console.warn); onDisk.delete(wav); }
}

/** The page is going away: delete what can still be deleted. sweep() gets the rest at the next start. */
export const dropRecordings = (desk) => onDisk.forEach((wav) => desk.d.fs.rm(wav, { force: true }).catch(() => {}));

/** Deletes recordings that a closed window left behind. Only at start. */
export async function sweep(desk) {
  if (!(await desk.d.fs.exists(DIR))) return;
  for (const f of await desk.d.fs.readdir(DIR)) if (/^rec-.*\.wav$/.test(f.name)) await desk.d.fs.rm(`${DIR}/${f.name}`, { force: true });
}
