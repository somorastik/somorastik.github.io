// AudioWorklet: runs the Disclosure fixed-point core (WebAssembly) on the audio thread.
// Messages in:  {wasm: ArrayBuffer} once, then {norm: [[index, value0to1], ...]}, {reset: true},
//               {record: true|false}.
// Messages out: {ready: true}, {rec: Float32Array} chunks while recording.
class DisclosureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.x = null;
    this.pending = [];
    this.recording = false;
    this.recBuf = new Float32Array(4096);
    this.recPos = 0;
    this.port.onmessage = (e) => this.onMessage(e.data);
  }

  async onMessage(m) {
    if (m.wasm) {
      const { instance } = await WebAssembly.instantiate(m.wasm, {});
      this.x = instance.exports;
      this.x.dz_init(sampleRate);
      for (const p of this.pending) this.apply(p);
      this.pending = [];
      this.port.postMessage({ ready: true });
      return;
    }
    if (!this.x) { this.pending.push(m); return; }
    this.apply(m);
  }

  apply(m) {
    if (m.norm) for (const [i, v] of m.norm) this.x.dz_set_norm(i, v);
    if (m.reset) this.x.dz_reset();
    if ('record' in m) {
      if (!m.record && this.recPos) this.flushRec();
      this.recording = m.record;
    }
  }

  flushRec() {
    this.port.postMessage({ rec: this.recBuf.slice(0, this.recPos) });
    this.recPos = 0;
  }

  process(_inputs, outputs) {
    const out = outputs[0];
    const n = out[0].length;
    if (!this.x) { for (const ch of out) ch.fill(0); return true; }
    for (let pos = 0; pos < n; pos += 64) {
      const k = this.x.dz_process(Math.min(64, n - pos));
      const src = new Float32Array(this.x.memory.buffer, this.x.dz_out_ptr(), k);
      for (const ch of out) ch.set(src, pos);
      if (this.recording) {
        if (this.recPos + k > this.recBuf.length) this.flushRec();
        this.recBuf.set(src, this.recPos);
        this.recPos += k;
      }
    }
    return true;
  }
}
registerProcessor('disclosure', DisclosureProcessor);
