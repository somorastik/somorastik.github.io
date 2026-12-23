# somorastik.github.io

Browser instruments and projects, served at https://somorastik.github.io/.

| Project | Play | Source |
|---|---|---|
| LubkaM1, six-voice drum synth (study port of open-source drum-synth firmware, GPL-3.0) | [/lubkam1/](https://somorastik.github.io/lubkam1/) | [`lubkam1/`](lubkam1/) |
| Squelchbox, 16-step acid groovebox | [/squelchbox/](https://somorastik.github.io/squelchbox/) | [`squelchbox/`](squelchbox/) |
| Six-Pot Synth, a browser model of the hexagonal analog synth | [/six-pot-synth/](https://somorastik.github.io/six-pot-synth/) | [`six-pot-synth/`](six-pot-synth/) |
| Disclosure, an experimental alien sound synthesizer (fixed-point Rust core as WebAssembly) | [/disclosure/](https://somorastik.github.io/disclosure/) | [`disclosure/`](disclosure/) |
| cool-whip-clone, a two-layer pad synth (string / wavetable / FM texture + dual-oscillator lines) | [/cool-whip-clone/](https://somorastik.github.io/cool-whip-clone/) | [`cool-whip-clone/`](cool-whip-clone/) |
| Community Synth, a synth designed by its community: sign-in, a 7-question assessment with a patch puzzle, weighted AI-built definitions (Supabase + GitHub Models) | [/community-synth/](https://somorastik.github.io/community-synth/) | [`community-synth/`](community-synth/) |
| Great Chess, Tamerlane's chess | [/great-chess/](https://somorastik.github.io/great-chess/) | [`great-chess/`](great-chess/) |
| Playwright Demo, a task list with an end-to-end test suite (online, not listed on the home page) | [/playwright-demo/](https://somorastik.github.io/playwright-demo/) | [`playwright-demo/`](playwright-demo/) |

## How the site is put together

- `main` holds the site shell (`index.html`: side menu, gallery and a viewer that runs each project in a frame) and the gallery screenshots in `assets/`.
- Each project is an ordinary folder on `main` (`lubkam1/`, `squelchbox/`, `six-pot-synth/`, `disclosure/`, `cool-whip-clone/`, `community-synth/`, `great-chess/`, `playwright-demo/`). Edit it in place; a push to `main` publishes it. Each folder carries its project's history from before 2026-12-23, when the projects lived in their own branches (`git log -- <folder>`).
- Workflows live in `.github/workflows/` at the root, one per project that needs one, filtered to its folder (`playwright-demo.yml` runs the Playwright suite when `playwright-demo/` changes).
- To add a project: create a folder with an `index.html`, add it to the `PROJECTS` list in `index.html`, and add a screenshot as `assets/<folder>.jpg`.

Each project's licence and credits are in its folder's README.
