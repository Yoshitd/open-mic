// Passes the microphone's samples to the page in blocks of about 50 ms.
registerProcessor('tap', class extends AudioWorkletProcessor {
  constructor() { super(); this.block = new Float32Array(Math.ceil(sampleRate / 20 / 128) * 128); this.at = 0; }
  process([input]) {
    const mono = input[0];
    if (mono) {
      this.block.set(mono, this.at);
      if ((this.at += mono.length) >= this.block.length) { this.port.postMessage(this.block.slice()); this.at = 0; }
    }
    return true;
  }
});
