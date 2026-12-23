// Browser test of the whole flow in preview mode, on a phone-sized touch screen.
// Run from the repository root with a static server on :8000 (python3 -m http.server 8000):
//   node community-synth/tests/e2e.mjs [chromium|firefox] [screenshot-dir]
// Needs the playwright package (NODE_PATH may point at its node_modules); set PW_EXECUTABLE to use a
// browser build other than the one bundled with that playwright version.

import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const pw = require('playwright');

const which = process.argv[2] || 'chromium';
const shots = process.argv[3] || null;
const BASE = process.env.BASE || 'http://127.0.0.1:8000/community-synth/';
const browser = await pw[which].launch({ executablePath: process.env.PW_EXECUTABLE || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: which === 'chromium' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const shot = async (name) => { if (shots) await page.screenshot({ path: `${shots}/${which}-${name}.png`, fullPage: true }); };
const ok = (cond, msg) => { if (!cond) throw new Error('FAIL: ' + msg); console.log('ok -', msg); };

await page.goto(BASE);
await page.waitForSelector('#s-welcome:not([hidden])');
await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
await page.reload();
await page.waitForSelector('#s-welcome:not([hidden])');
ok(await page.isVisible('#preview-banner'), 'preview banner shown without config');
ok((await page.textContent('[data-final]')).includes('No submissions yet'), 'empty final definition');
await shot('1-welcome');

await page.tap('[data-provider=google]');
await page.waitForSelector('#s-quiz:not([hidden])');
ok((await page.textContent('#q-step')).includes('1 of 7'), 'quiz has 7 questions');

await page.tap('#q-next');
ok((await page.textContent('#q-err')).includes('Pick one'), 'an answer is required');
await page.tap('text=I design or build synths');
await page.tap('#q-next');
await page.locator('input[type=range]').fill('8');
await shot('2-slider');
await page.tap('#q-next');
await page.tap('text=Analog hardware');
await page.tap('text=Eurorack or modular');
await page.tap('#q-next');
await page.tap('text=boosts the frequencies around the cutoff');
await page.tap('#q-next');
await page.tap('label:has-text("vibrato")');
await page.tap('#q-next');
await page.tap('text=the level held while the key is down');
await page.tap('#q-next');
ok((await page.textContent('#q-next')) === 'Finish', 'last question shows Finish');

// Patch: tap VCO TRI → OUTPUT IN, drag LFO TRI → VCO FM.
const jack = (id) => page.locator(`[data-jack="${id}"] .hit`);
await jack('vco.tri').tap();
await jack('out.in').tap();
const a = await jack('lfo.tri').boundingBox(), b = await jack('vco.fm').boundingBox();
await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
await page.mouse.down();
await page.mouse.move(a.x + 40, a.y + 60, { steps: 5 });
await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
await page.mouse.up();
ok(await page.locator('.patch .cable:not(.ghost)').count() === 2, 'two cables patched (tap and drag)');
await shot('3-patch');
await page.tap('#q-next');
await page.waitForSelector('#s-result:not([hidden])');
ok(Number(await page.textContent('#r-score')) >= 90, 'high score for correct answers: ' + await page.textContent('#r-score'));
ok((await page.getAttribute('#r-patch', 'class')) === 'patch-msg-pass', 'patch judged correct');
await page.waitForTimeout(700);
await shot('4-result');

await page.tap('#r-go');
await page.waitForSelector('#s-studio:not([hidden])');
await page.tap('.tag[data-tag=wavetable]');
ok((await page.inputValue('#c-text')).includes('[Wavetable]'), 'tapping a tag adds it');
// drag a tag into the box
await page.locator('.tag[data-tag=reverb]').scrollIntoViewIfNeeded();
const t = await page.locator('.tag[data-tag=reverb]').boundingBox(), box = await page.locator('#c-text').boundingBox();
await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2);
await page.mouse.down();
await page.mouse.move(t.x + 30, t.y + 5, { steps: 4 });
await page.mouse.move(box.x + 60, box.y + 40, { steps: 10 });
await page.mouse.up();
ok((await page.inputValue('#c-text')).includes('[Reverb]'), 'dragging a tag into the box adds it');
await page.locator('#c-text').evaluate((el) => { el.value += ' Poly pads with big knobs.'; el.dispatchEvent(new Event('input')); });
await page.setInputFiles('#c-img', new URL('../../assets/six-pot-synth.jpg', import.meta.url).pathname);
await page.waitForSelector('#c-preview:not([hidden])');
await shot('5-compose');
await page.tap('#c-send');
await page.waitForFunction(() => document.querySelector('#c-status').textContent.startsWith('Done'));
ok((await page.textContent('#mine')).includes('wavetable'), 'member definition shows the engine');
ok((await page.textContent('#s-studio [data-final]')).includes('Version 1'), 'final definition regenerated');
ok(await page.locator('#history-list img').count() === 1, 'image kept with the submission');
await shot('6-studio');

// Returning member goes straight to the studio.
await page.reload();
await page.waitForSelector('#s-studio:not([hidden])');
ok(true, 'returning member lands in the studio');

const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
ok(overflow <= 0, 'no sideways scrolling on a 390 px phone');
ok(errors.length === 0, 'no console errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
