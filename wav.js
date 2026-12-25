// Sound samples (Float32Array, -1 to 1, mono) to a file whisper reads. No page access here.
export const RATE = 16000;

/** Averages when going down in rate, which also keeps most of the hiss above the new range out. */
export function resample(samples, from, to = RATE) {
  if (from === to) return samples;
  const ratio = from / to, out = new Float32Array(Math.floor(samples.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const a = i * ratio, b = a + ratio;
    if (ratio < 1) { const k = Math.floor(a), f = a - k; out[i] = samples[k] * (1 - f) + (samples[k + 1] ?? samples[k]) * f; continue; }
    let sum = 0, n = 0;
    for (let k = Math.floor(a); k < b && k < samples.length; k++) { sum += samples[k]; n++; }
    out[i] = sum / n;
  }
  return out;
}

export function join(chunks) {
  const out = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

export function level(samples) {
  let sum = 0;
  for (const s of samples) sum += s * s;
  return samples.length ? Math.sqrt(sum / samples.length) : 0;
}

/** The level of the loudest tenth of a second. */
export function loudest(samples, rate = RATE) {
  const n = Math.round(rate / 10);
  let max = 0;
  for (let i = 0; i < samples.length; i += n) max = Math.max(max, level(samples.subarray(i, i + n)));
  return max;
}

const MIN_SECONDS = 0.4, MIN_LEVEL = 0.005; // about -46 dB: a quiet room stays below, quiet speech is above
const FAINT = 0.0015, STANDS_OUT = 4; // a Mac with its input volume turned down: fainter than that room, but far above its own silence
export function hasSpeech(samples) {
  if (samples.length < MIN_SECONDS * RATE) return false;
  const loud = loudest(samples); let quiet = loud;
  for (let i = 0, n = RATE / 10; i + n <= samples.length; i += n) quiet = Math.min(quiet, level(samples.subarray(i, i + n)));
  return loud >= MIN_LEVEL || (loud >= FAINT && loud >= quiet * STANDS_OUT);
}

/** Faint sound made louder, because whisper hears it better. */
export function boost(samples) {
  let peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  const gain = Math.min(30, 0.4 / (peak || 1));
  return gain > 4 ? samples.map((s) => s * gain) : samples;
}

/** 16-bit PCM WAV. Padded with silence to minSeconds, because whisper skips recordings under a second. */
export function encodeWav(samples, { rate = RATE, minSeconds = 1.25 } = {}) {
  const n = Math.max(samples.length, Math.ceil(minSeconds * rate)), v = new DataView(new ArrayBuffer(44 + n * 2));
  const str = (at, s) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  str(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, Math.round(s < 0 ? s * 0x8000 : s * 0x7fff), true);
  }
  return new Uint8Array(v.buffer);
}
