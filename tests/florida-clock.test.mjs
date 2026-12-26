// Shared pages for a Florida place run on Eastern time, not Utah's.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { openPlan, closeBrowser, makePoll, opt, FRI } from './helpers.mjs';
after(closeBrowser);

function kit() {
  const window = {}; const el = () => ({ style: {}, setAttribute() {}, appendChild() {} });
  const doc = { addEventListener() {}, querySelector: () => null, getElementById: () => null, createElement: el, head: el(), body: el(), documentElement: el() };
  const ctx = { window, document: doc, navigator: { userAgent: '' }, location: { href: '', search: '' }, URLSearchParams, Date, DataView, ArrayBuffer, console };
  vm.runInNewContext(readFileSync(new URL('../share-kit.js', import.meta.url), 'utf8'), ctx);
  return window.PH;
}
const ewkb = (lat, lng) => { const b = Buffer.alloc(25); b[0] = 1; b.writeUInt32LE(0x20000001, 1); b.writeUInt32LE(4326, 5); b.writeDoubleLE(lng, 9); b.writeDoubleLE(lat, 17); return b.toString('hex').toUpperCase(); };

test('the clock follows the place', () => {
  const PH = kit();
  assert.equal(PH.zoneOf(ewkb(29.39, -82.45)), 'America/New_York'); // Williston
  assert.equal(PH.zoneOf({ coordinates: [-81.38, 28.54] }), 'America/New_York'); // Orlando
  assert.equal(PH.zoneOf(ewkb(40.76, -111.89)), 'America/Denver');
  assert.equal(PH.zoneOf(null), 'America/Denver');
  assert.equal(PH.zoneAt(null, null), 'America/Denver');
  // At 12:30am Friday in Florida it's still Thursday in Utah: an everyday special's next day is Friday there.
  const at = z => new Date(new Date('2026-11-27T05:30:00Z').toLocaleString('en-US', { timeZone: z }));
  assert.equal(PH.nextRun({ deal_type: 'always_on' }, at(PH.zoneOf(ewkb(29.39, -82.45)))).day, '2026-11-27');
  assert.equal(PH.nextRun({ deal_type: 'always_on' }, at('America/Denver')).day, '2026-11-26');
});

const plan = o => makePoll({ options: [opt({ ...o, deal_id: 'a1' })], final: { option: 0, day: FRI, time: '19:00' }, closed: true });
async function calendar(o, timezoneId) {
  const t = await openPlan(plan(o), { timezoneId });
  assert.deepEqual(t.state.errors, []);
  const links = await t.page.$$eval('a', as => as.map(a => a.href));
  return { text: await t.page.innerText('body'), google: links.find(h => /calendar\.google/.test(h)), outlook: links.find(h => /outlook\.live/.test(h)) };
}
test('a Florida plan: Eastern calendar entries, and the note names Eastern time', async () => {
  const fl = await calendar({ lat: 29.65, lng: -82.32, city: 'Gainesville' }, 'America/Denver');
  assert.match(fl.google, /ctz=America\/New_York/);
  assert.match(decodeURIComponent(fl.outlook), /startdt=2026-11-27T19:00:00-05:00/);
  assert.match(fl.text, /Times are Eastern time \(ET\)/);
  const ut = await calendar({}, 'America/New_York');
  assert.match(ut.google, /ctz=America\/Denver/);
  assert.match(decodeURIComponent(ut.outlook), /startdt=2026-11-27T19:00:00-07:00/);
  assert.match(ut.text, /Times are Utah time \(MT\)/);
});
