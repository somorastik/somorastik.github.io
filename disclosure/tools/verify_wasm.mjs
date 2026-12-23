// Checks that the browser build (WebAssembly) renders the same samples as the CLI.
// usage: node tools/verify_wasm.mjs <disclosure.wasm> <preset.json> <cli.wav>
// The preset must have no ramps. Compares 16-bit samples away from the 10 ms fades.
import { readFileSync } from 'node:fs';

const [wasmPath, presetPath, wavPath] = process.argv.slice(2);
const { instance } = await WebAssembly.instantiate(readFileSync(wasmPath), {});
const x = instance.exports;
const preset = JSON.parse(readFileSync(presetPath, 'utf8'));
const sr = preset.sample_rate ?? 48000;
x.dz_init(sr);
const len = x.dz_params_json();
const params = JSON.parse(new TextDecoder().decode(new Uint8Array(x.memory.buffer, x.dz_params_json_ptr(), len)));
for (const [id, v] of Object.entries(preset.params)) x.dz_set(params.findIndex((p) => p.id === id), v);

const total = Math.floor((preset.seconds ?? 8) * sr);
const web = new Int16Array(total);
for (let pos = 0; pos < total; pos += 64) {
  const n = x.dz_process(Math.min(64, total - pos));
  const out = new Float32Array(x.memory.buffer, x.dz_out_ptr(), n);
  for (let k = 0; k < n; k++) web[pos + k] = Math.max(-32767, Math.min(32767, Math.round(out[k] * 32768)));
}
const wav = readFileSync(wavPath);
const cli = new Int16Array(wav.buffer, wav.byteOffset + 44, (wav.length - 44) / 2).filter((_, i) => i % 2 === 0);
const fade = sr / 100;
let worst = 0;
for (let i = fade; i < total - fade; i++) worst = Math.max(worst, Math.abs(cli[i] - web[i]));
console.log(`${params.length} params, ${total} samples, imports: ${WebAssembly.Module.imports(new WebAssembly.Module(readFileSync(wasmPath))).length}, worst difference vs CLI: ${worst} LSB`);
process.exit(worst <= 1 ? 0 : 1);
