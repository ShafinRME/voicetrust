// Runs next to the microphone and passes the sound on in pieces of about 50 ms.
registerProcessor("recorder", class extends AudioWorkletProcessor {
  constructor() { super(); this.size = Math.round(sampleRate / 20); this.piece = new Float32Array(this.size); this.used = 0; }
  process([input]) {
    const x = input[0];
    if (x) for (const v of x) {
      this.piece[this.used++] = v;
      if (this.used === this.size) {
        this.port.postMessage(this.piece, [this.piece.buffer]);
        this.piece = new Float32Array(this.size);
        this.used = 0;
      }
    }
    return true;
  }
});
