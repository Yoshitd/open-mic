// The microphone. Its sound arrives as blocks of 50 ms at 16 kHz. The tracks stop when nobody holds it, so the macOS orange dot goes out.
import { RATE, join, level, resample } from './wav.js';
import { Fault } from './faults.js';

/** Collects sound of any rate and hands it on in blocks of 50 ms at 16 kHz. */
function blocker(onBlock) {
  let parts = [], count = 0;
  return (data, rate) => {
    parts.push(data); count += data.length;
    const size = Math.round(rate / 20);
    if (count < size) return;
    const all = join(parts); let at = 0;
    for (; all.length - at >= size; at += size) onBlock(resample(all.slice(at, at + size), rate));
    parts = [all.slice(at)]; count = all.length - at;
  };
}

/** Reads the track itself. This needs no click in the page, so it works from the moment the app starts and with no window open. */
function readTrack(track, onPart) {
  const reader = new MediaStreamTrackProcessor({ track }).readable.getReader(); let open = true;
  (async () => {
    while (open) {
      const { done, value } = await reader.read();
      if (done) return;
      const part = new Float32Array(value.numberOfFrames), rate = value.sampleRate;
      value.copyTo(part, { planeIndex: 0, format: 'f32-planar' }); value.close();
      if (open) onPart(part, rate);
    }
  })().catch((e) => console.warn('microphone:', e.message));
  return () => { open = false; reader.cancel().catch(() => {}); };
}
const canRead = 'MediaStreamTrackProcessor' in window && 'AudioData' in window;

/** For browsers that cannot do that, in the preview: a worklet in one context for the whole visit. It rests while nobody records. */
let loading = null, resting = Promise.resolve(), users = 0, waiting = [];
function load() {
  return loading ??= (async () => {
    const ctx = new AudioContext({ sampleRate: RATE });
    try { await ctx.audioWorklet.addModule(new URL('./worklet.js', import.meta.url)); }
    catch (e) { loading = null; ctx.close().catch(() => {}); throw new Fault('worklet', e.message); }
    rest(ctx);
    return ctx;
  })();
}
const rest = (ctx) => { if (!users) resting = ctx.suspend().catch(() => {}); };
/** Loads the worklet ahead of time, so that a recording never waits for the network. A failure is tried again when recording. */
export const warmUp = () => (canRead ? undefined : load().catch((e) => console.warn('recorder:', e.message)));
async function tapStream(stream, onPart) {
  const ctx = await load();
  await resting;
  await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 3000))]);
  if (ctx.state !== 'running') throw new Fault('asleep');
  const source = ctx.createMediaStreamSource(stream), tap = new AudioWorkletNode(ctx, 'tap', { numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
  tap.port.onmessage = ({ data }) => onPart(data, ctx.sampleRate);
  source.connect(tap);
  return () => { tap.port.onmessage = null; source.disconnect(); tap.disconnect(); rest(ctx); };
}

/** Resolves when nobody holds the microphone. */
export const whenReleased = () => (users ? new Promise((r) => waiting.push(r)) : Promise.resolve());

const REASONS = { NotAllowedError: 'blocked', SecurityError: 'blocked', NotFoundError: 'noMic', NotReadableError: 'micBusy', AbortError: 'micBusy' };
const endTracks = (stream) => stream.getTracks().forEach((t) => t.stop());

/** Holds the microphone until close(). @param {(block:Float32Array) => void} onBlock  20 times a second */
export function holdMic(onBlock) {
  let stream, leave, closed = false;
  users++;
  const mic = {
    onLost: null,
    close() {
      if (closed) return;
      closed = true; users--;
      leave?.();
      if (stream) endTracks(stream);
      if (!users) { waiting.forEach((r) => r()); waiting = []; }
    },
    ready: (async () => {
      try {
        if (!navigator.mediaDevices) throw new Fault('noMic');
        stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
        if (closed) return endTracks(stream); // macOS was asking, and the recording is long over
        const track = stream.getAudioTracks()[0], feed = blocker(onBlock);
        track.onended = () => mic.onLost?.();
        const off = canRead ? readTrack(track, feed) : await tapStream(stream, feed);
        if (closed) off(); else leave = off;
      } catch (e) {
        mic.close();
        throw e.reason ? e : new Fault(REASONS[e.name] ?? 'micBusy', e.message);
      }
    })(),
  };
  return mic;
}

const TAIL = 3; // blocks kept after stopping, so the last sound is not cut

/** One recording. @param {(level:number) => void} onLevel  20 times a second, 0 to 1 */
export function openMic(onLevel) {
  const blocks = []; let tail = null;
  const mic = holdMic((b) => { blocks.push(b); onLevel(level(b)); if (tail && --tail.left <= 0) tail.over(); });
  return Object.assign(mic, {
    async stop() {
      await mic.ready;
      // Counted in sound, because a timer in a hidden window can take a second. The timer is there for a microphone that went silent.
      await new Promise((over) => { tail = { left: TAIL, over }; setTimeout(over, 400); });
      mic.close();
      return join(blocks);
    },
    cancel: mic.close,
  });
}
