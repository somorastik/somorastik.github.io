// Headless browser test of the web synth: loads the page, starts audio, checks that sound
// comes out, presets/mutation/patch work, there are no console errors, and saves a screenshot.
// usage: node tools/test_web.mjs <url> <screenshot.png>   (needs the playwright package)
import { chromium } from 'playwright';

const [url, shot] = process.argv.slice(2);
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(url);
await page.waitForFunction(() => document.querySelector('#status').textContent.startsWith('ready'));
const rms = () => page.evaluate(() => {
  const a = window.__disclosure.analyser, x = new Float32Array(a.fftSize);
  a.getFloatTimeDomainData(x);
  return Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
});
const fail = (m) => { console.error('FAIL:', m); process.exitCode = 1; };

await page.click('#power');
await page.waitForFunction(() => window.__disclosure.running);
await page.waitForTimeout(1500);
const r1 = await rms();
console.log('running, rms', r1.toFixed(3), '|', await page.textContent('#status'));
if (!(r1 > 0.02)) fail('no sound after start');

for (let k = 0; k < 6; k++) {
  await page.keyboard.press(String(k + 1));
  await page.waitForTimeout(700);
  const r = await rms();
  const name = await page.evaluate((k) => window.__disclosure.presets[k].name, k);
  console.log(`preset ${k + 1} ${name.padEnd(22)} rms ${r.toFixed(3)}`);
  if (!(r > 0.01) || !(r < 1)) fail(`preset ${name} level ${r}`);
}

const before = await page.evaluate(() => [...window.__disclosure.base]);
await page.click('#mutate');
await page.waitForTimeout(800);
const after = await page.evaluate(() => [...window.__disclosure.base]);
const moved = before.filter((v, i) => Math.abs(v - after[i]) > 1e-6).length;
console.log('mutation changed', moved, 'parameters, rms', (await rms()).toFixed(3));
if (moved < 3) fail('mutation did nothing');

// Drag the PM 2→1 cable up and check the parameter rose.
await page.keyboard.press('1');
await page.waitForTimeout(300);
const i = await page.evaluate(() => window.__disclosure.idx.pm_2_1);
const v0 = await page.evaluate((i) => window.__disclosure.base[i], i);
// A point on the cable itself (the bounding-box centre of a curve is off the stroke).
const pt = await page.evaluate(() => {
  const p = document.querySelector('[data-cable="pm_2_1"]');
  const q = p.getPointAtLength(p.getTotalLength() * 0.3);
  const m = p.getScreenCTM();
  return { x: q.x * m.a + q.y * m.c + m.e, y: q.x * m.b + q.y * m.d + m.f };
});
const hb = { x: pt.x, y: pt.y, width: 0, height: 0 };
await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
await page.mouse.down();
await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2 - 60, { steps: 6 });
await page.mouse.up();
const v1 = await page.evaluate((i) => window.__disclosure.base[i], i);
console.log(`cable drag pm_2_1: ${v0.toFixed(3)} -> ${v1.toFixed(3)}`);
if (!(v1 > v0 + 0.1)) fail('cable drag did not raise pm_2_1');

await page.keyboard.press('1');
await page.waitForTimeout(2500); // let the spectrogram fill for the screenshot
await page.screenshot({ path: shot });
if (errors.length) fail('console errors: ' + errors.join(' | '));
console.log(errors.length ? '' : 'no console errors');
await browser.close();
