#!/bin/sh
# Build the web synth: WebAssembly core → disclosure.wasm, preset list → presets/index.json.
set -e
cd "$(dirname "$0")/.."
cargo build -p disclosure-wasm --target wasm32-unknown-unknown --profile wasm
cp target/wasm32-unknown-unknown/wasm/disclosure_wasm.wasm disclosure.wasm
python3 -c "import json,os; json.dump(sorted(f for f in os.listdir('presets') if f.endswith('.json') and f!='index.json'), open('presets/index.json','w'), indent=1)"
echo "disclosure.wasm $(wc -c < disclosure.wasm) bytes, $(python3 -c "import json;print(len(json.load(open('presets/index.json'))))") presets"
