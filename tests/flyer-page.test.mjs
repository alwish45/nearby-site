// Snap a flyer (flyer.html): pick a photo, it's redrawn as a JPEG, flyer-read
// reads it, the sender checks each event, and it's sent in. And HQ's side: each
// event against its photo, put up, turned down or the sender blocked. Every
// request is answered here.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { readFileSync } from 'node:fs';
import { getBrowser, closeBrowser, SUPA_HOST, VOTER } from './helpers.mjs';

after(closeBrowser);
const URL_ = pathToFileURL(resolve(dirname(fileURLToPath(import.meta.url)), '../flyer.html')).href;
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
// A 3000×1500 PNG, made in the page (a phone-sized photo).
// A JPEG's width and height, from its start-of-frame marker.
function jpegSize(buf) {
  for (let i = 2; i + 9 < buf.length;) {
    if (buf[i] !== 0xff) return null;
    const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xc3) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
    i += 2 + len;
  }
  return null;
}
const BIG = async page => page.evaluate(async () => {
  const c = document.createElement('canvas'); c.width = 3000; c.height = 1500;
  const x = c.getContext('2d'); x.fillStyle = '#c93f2a'; x.fillRect(0, 0, 3000, 1500);
  const b = await new Promise(r => c.toBlob(r, 'image/png'));
  return Array.from(new Uint8Array(await b.arrayBuffer()));
});

const soon = n => new Date(Date.now() + n * 864e5).toLocaleDateString('en-CA', { timeZone: 'America/Denver' });
const P1 = { id: '00000000-0000-4000-8000-00000000000a', name: 'The Copper Finch', city: 'Salt Lake City', address: '214 Example Ave', sure: true };
const EV = { kind: 'event', title: 'Open Mic Night', venue: 'Copper Finch', city: '', address: '', day: soon(5), until: '', days: [], start: '19:00', end: '', price: 'Free', about: '', tags: ['live music'], unsure: [], past: false, places: [P1] };
const READ = (events = [EV], o = {}) => ({ code: 'fly123abcd', read: true, events, note: null, ...o });

async function open(query = '', over = {}) {
  const b = await getBrowser();
  const context = await b.newContext({ viewport: { width: 390, height: 900 } });
  const page = await context.newPage();
  const state = { calls: [], errors: [], other: [] };
  page.on('pageerror', e => state.errors.push(String(e)));
  await context.addInitScript(k => { try { localStorage.setItem('nearby.voter', k); } catch {} }, VOTER);
  const handlers = { read: () => READ(), send: b2 => ({ sent: b2.events.length, already: [] }), get_group: () => ({ code: 'k7m2x9', name: 'Wasatch Sluggers' }), flyer_place_match: () => [P1], ...over };
  await context.route('**/*', async route => {
    const req = route.request(), u = new URL(req.url());
    if (u.protocol === 'file:' || u.protocol === 'blob:' || u.protocol === 'data:') return route.continue();
    if (u.hostname !== SUPA_HOST) { state.other.push(u.href); return route.abort(); }
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch {}
    const fn = u.pathname.endsWith('/functions/v1/flyer-read') ? body.step : u.pathname.split('/').pop();
    state.calls.push({ fn, body });
    const res = handlers[fn] ? await handlers[fn](body) : { __status: 404, __body: { message: 'nope' } };
    return route.fulfill({ status: res?.__status || 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(res?.__status ? res.__body : res ?? null) });
  });
  await page.goto(URL_ + query);
  await page.waitForSelector('#file', { state: 'attached' });
  const snap = async () => {
    await page.locator('#file').setInputFiles({ name: 'flyer.png', mimeType: 'image/png', buffer: Buffer.from(await BIG(page)) });
    await page.locator('img.preview').waitFor();
    await page.click('#read');
  };
  return { page, state, context, snap, of: fn => state.calls.filter(c => c.fn === fn).map(c => c.body) };
}
const no = (error, status = 422, more = {}) => ({ __status: status, __body: { error, ...more } });

test('one clear flyer: photo, Read, Send', async () => {
  const t = await open('?g=K7M2X9');
  await t.page.getByText('For Wasatch Sluggers', { exact: false }).waitFor();
  assert.equal(await t.page.locator('#read').isDisabled(), true);
  assert.match(await t.page.innerText('#app'), /AI provider, Anthropic, reads the photo/);
  await t.snap();
  await t.page.getByText('Did we get it right?').waitFor();
  const r = t.of('read')[0], jpg = Buffer.from(r.photo, 'base64');
  assert.equal(r.device_id, VOTER); assert.equal(r.group, 'k7m2x9');
  assert.equal(jpg.subarray(0, 2).toString('hex'), 'ffd8'); assert.deepEqual(jpegSize(jpg), [2000, 1000], '3000×1500 shrinks to 2000×1000');
  assert.equal(await t.page.inputValue('#title0'), 'Open Mic Night');
  assert.equal(await t.page.inputValue('#venue0'), 'The Copper Finch', 'a sure match is filled in');
  await t.page.fill('#contact', 'coach@example.com');
  await t.page.click('#send');
  await t.page.getByText('Thanks! We’ve got it.').waitFor();
  const s = t.of('send')[0];
  assert.equal(s.photo, r.photo); assert.equal(s.code, 'fly123abcd'); assert.equal(s.contact, 'coach@example.com');
  assert.deepEqual(s.events, [{ from: '0', kind: 'event', title: 'Open Mic Night', venue: 'The Copper Finch', city: 'Salt Lake City', address: '', business_id: P1.id, day: EV.day, until: '', days: [], start: '19:00', end: '', price: 'Free', about: '', tags: ['live music'] }]);
  await t.page.click('#again');
  assert.equal(await t.page.locator('#read').isDisabled(), true);
  assert.deepEqual(t.state.errors, []); assert.deepEqual(t.state.other, []);
  await t.context.close();
});

test('several on one flyer: past ones are off, a missing date has to be picked, and it says what to check', async () => {
  const t = await open('', { read: () => READ([EV, { ...EV, title: 'Halloween Bash', day: '2026-10-31', past: true }, { ...EV, title: 'Jazz', venue: 'Juniper', day: '', unsure: ['day'], places: [{ ...P1, sure: false }] }]) });
  await t.snap();
  await t.page.getByText('This date has passed', { exact: false }).waitFor();
  assert.equal(await t.page.innerText('#send'), 'Send 2 events');
  assert.equal(await t.page.locator('.event').nth(2).locator('.look').innerText(), 'check this');
  await t.page.click('#send');
  await t.page.getByText('Which city is it in?').waitFor();
  await t.page.locator('.event').nth(2).getByRole('button', { name: /The Copper Finch/ }).click();
  await t.page.click('#send');
  await t.page.locator('#bad2').getByText('Pick the day.').waitFor();
  assert.equal(t.of('send').length, 0);
  await t.page.fill('#day2', soon(9));
  await t.page.click('#send');
  await t.page.getByText('Thanks! We’ve got it.').waitFor();
  assert.deepEqual(t.of('send')[0].events.map(e => [e.from, e.title, e.venue, e.day]), [['0', 'Open Mic Night', 'The Copper Finch', EV.day], ['2', 'Jazz', 'The Copper Finch', soon(9)]]);
  assert.deepEqual(t.state.errors, []);
  await t.context.close();
});

test('typing it in, a weekly one, looking up the place, and the server’s own words', async () => {
  let n = 0;
  const t = await open('', { read: () => ({ code: 'c', read: false, events: [], note: 'We couldn’t read this one, so please type in what it says.' }), send: b => (n++ ? { sent: 1, already: [] } : no('Leave out drink prices and drink specials: PowHour doesn’t list those.', 422, { at: 1 })) });
  await t.snap();
  await t.page.getByText('What does it say?').waitFor();
  await t.page.fill('#title0', 'Trivia and $3 beers');
  await t.page.locator('#venue0').pressSequentially('copper fin');
  await t.page.getByRole('button', { name: /The Copper Finch/ }).click();
  assert.deepEqual(t.of('flyer_place_match').at(-1), { p_name: 'copper fin', p_city: null });
  await t.page.fill('#day0', soon(3));
  await t.page.getByText('It’s on every week').click();
  const dow = new Date(soon(3) + 'T12:00:00Z').getUTCDay();
  assert.equal(await t.page.locator(`[data-day="${dow}"]`).isChecked(), true, 'the day it starts is ticked');
  await t.page.click('#send');
  await t.page.locator('#bad0').getByText('Leave out drink prices', { exact: false }).waitFor();
  await t.page.fill('#title0', 'Trivia');
  await t.page.click('#send');
  await t.page.getByText('Thanks! We’ve got it.').waitFor();
  const e = t.of('send')[1].events[0];
  assert.equal(e.from, ''); assert.deepEqual(e.days, [dow]); assert.equal(e.business_id, P1.id);
  await t.context.close();
});

test('turned away, offline, already listed, and not a photo', async () => {
  let t = await open('', { read: () => no('That’s plenty of flyers for today. Send more tomorrow!', 429) });
  await t.snap();
  await t.page.getByText('That’s plenty of flyers for today. Send more tomorrow!').waitFor();
  assert.equal(await t.page.locator('#read').isDisabled(), false, 'the photo is still there');
  await t.context.close();
  t = await open('', { read: () => ({ __status: 500, __body: {} }) });
  await t.snap(); await t.page.getByText('We couldn’t reach PowHour', { exact: false }).waitFor();
  await t.context.close();
  t = await open('', { send: () => ({ sent: 0, already: ['Open Mic Night'] }) });
  await t.snap(); await t.page.click('#send'); await t.page.getByText('It’s already on PowHour.').waitFor();
  await t.context.close();
  t = await open();
  await t.page.locator('#file').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await t.page.getByText('We couldn’t open that photo.', { exact: false }).waitFor();
  assert.equal(t.state.calls.length, 0);
  await t.context.close();
});

test('words from a flyer are shown as text, never run, and the page fits a phone', async () => {
  const bad = '<img src=x onerror=window.hit=1>"\'><b>';
  const t = await open('?e=abc', { read: () => READ([{ ...EV, title: bad, venue: bad, city: bad, price: bad, about: bad + '</textarea>', places: [{ ...P1, name: bad, address: bad, sure: false }] }], { note: bad }) });
  await t.page.getByText('This listing came from a flyer someone sent in.').waitFor();
  await t.snap();
  await t.page.getByText('Did we get it right?').waitFor();
  assert.equal(await t.page.inputValue('#title0'), bad);
  assert.equal(await t.page.evaluate(() => window.hit), undefined);
  assert.ok(await t.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await t.context.close();
});

// --- HQ ---
const HQ = new URL('../hq.html', import.meta.url);
const QUEUE = [{ code: 'fly1', created_at: new Date().toISOString(), path: 'f/a.jpg', contact: 'me@example.com', status: 'pending', typed: false, group: null, sent_before: 0, turned_down_before: 2, events: [
  { id: 'e1', kind: 'event', title: 'Open <i>Mic</i>', venue: 'The Copper Finch', city: 'Salt Lake City', address: null, business_id: P1.id, day: soon(5), until: soon(5), days: [], start: '19:00', end: null, price: 'Free', about: null, tags: [], flags: ['changed_date'], status: 'pending' },
  { id: 'e2', kind: 'event', title: 'Poetry', venue: 'Nowhere Hall', city: 'Murray', address: '1 Example St', business_id: null, day: soon(6), until: soon(6), days: [], start: null, end: null, price: null, about: null, tags: [], flags: ['new_place', 'typed_in'], status: 'pending' }] }];
async function hq(over = {}) {
  const context = await (await getBrowser()).newContext({ viewport: { width: 390, height: 900 } });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message)); page.on('dialog', d => d.accept());
  const answers = { hq_flyers: QUEUE, hq_flyer_switch: { open: true, reading: true, cap_usd: 10, usd: 0.42, sent: 14 }, hq_flyer_approve: { ok: true, photo_done: false }, hq_flyer_drop: { ok: true, photo_done: true, removed: 1 }, is_admin: true, ...over };
  const STUB = `window.calls = []; const A = ${JSON.stringify(answers)};
  const box = { createSignedUrls: async p => { calls.push(['sign', p]); return { data: p.map(x => ({ path: x, signedUrl: 'https://${SUPA_HOST}/signed/' + x })) }; }, remove: async p => { calls.push(['remove', p]); return { error: null }; } };
  const chain = new Proxy(function () {}, { get: (t, k) => (k === 'then' ? r => r({ data: [], error: null, count: 0 }) : chain), apply: () => chain });
  window.supabase = { createClient: () => ({ from: () => chain, storage: { from: () => box }, auth: { getSession: async () => ({ data: { session: { user: { email: 'hq@example.com' } } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    rpc: async (n, a) => { calls.push([n, a]); return { error: null, data: n in A ? A[n] : null }; } }) };`;
  await page.route(/^https?:/, r => {
    const u = r.request().url();
    if (r.request().resourceType() === 'script') return r.fulfill({ contentType: 'text/javascript', body: STUB });
    if (u.includes('photon')) return r.fulfill({ headers: CORS, json: { features: [{ geometry: { coordinates: [-111.88, 40.66] }, properties: { name: 'Nowhere Hall', city: 'Murray' } }] } });
    return r.fulfill({ status: 200, contentType: 'image/png', body: '' });
  });
  await page.route(/hq\.html/, r => r.fulfill({ contentType: 'text/html', body: readFileSync(HQ, 'utf8').replace(/ integrity="[^"]+" crossorigin="anonymous"/, '') }));
  await page.goto(HQ.href + '#groups');
  await page.getByText('📸 Flyers').waitFor();
  return { page, errors, context, calls: n => page.evaluate(k => window.calls.filter(c => c[0] === k).map(c => c[1]), n) };
}

test('HQ: the photo by a private link, flags, put one up, place a new one, block a sender', async () => {
  const t = await hq();
  const card = t.page.locator('.card', { has: t.page.locator('form[data-form=flyer]') }).first();
  assert.match(await card.locator('img').getAttribute('src'), /signed\/f\/a\.jpg$/);
  const words = await card.innerText();
  assert.match(words, /The sender changed the date/); assert.match(words, /2 turned down before/); assert.match(words, /Place isn’t on PowHour yet/);
  const one = t.page.locator('form[data-id=e1]'), two = t.page.locator('form[data-id=e2]');
  assert.equal(await one.locator('[name=title]').inputValue(), 'Open <i>Mic</i>');
  await one.locator('[name=title]').fill('Open Mic');
  await one.getByRole('button', { name: 'Put it up' }).click();
  await t.page.getByText('It’s on PowHour').waitFor();
  const a = (await t.calls('hq_flyer_approve'))[0];
  assert.equal(a.p_event, 'e1'); assert.equal(a.p.title, 'Open Mic'); assert.equal(a.p.business_id, P1.id); assert.equal(a.p.start, '19:00');
  assert.deepEqual(await t.calls('remove'), [], 'the photo stays while another event waits');
  await two.getByRole('button', { name: 'Find it on the map' }).click();
  await two.getByText('Found: Nowhere Hall, Murray.', { exact: false }).waitFor();
  await two.getByRole('button', { name: 'Put it up' }).click();
  await t.page.waitForFunction(() => window.calls.filter(c => c[0] === 'hq_flyer_approve').length === 2);
  const b = (await t.calls('hq_flyer_approve'))[1]; assert.equal(b.p.lat, 40.66); assert.equal(b.p.business_id, null);
  await t.page.getByRole('button', { name: 'Turn down and block sender' }).click();
  await t.page.getByText('Turned down and blocked; 1 taken down').waitFor();
  assert.deepEqual((await t.calls('hq_flyer_drop'))[0], { p_code: 'fly1', p_event: null, p_ban: true });
  assert.deepEqual(await t.calls('remove'), [['f/a.jpg']]);
  await t.page.getByRole('button', { name: 'Pause flyers' }).click();
  await t.page.waitForFunction(() => window.calls.some(c => c[0] === 'hq_flyer_switch' && c[1].p_open === false));
  assert.ok(await t.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(t.errors, []);
  await t.context.close();
});

test('only one event and its date has passed: nothing is sent until it’s changed', async () => {
  const t = await open('', { read: () => READ([{ ...EV, day: '2026-10-31', past: true }]) });
  await t.snap();
  await t.page.getByText('This date has passed', { exact: false }).waitFor();
  await t.page.click('#send');
  await t.page.locator('#bad0').getByText('That date has passed.').waitFor();
  assert.equal(t.of('send').length, 0);
  const box = await t.page.locator('.event').boundingBox(), end = await t.page.locator('#end0').boundingBox();
  assert.ok(end.x + end.width < box.x + box.width, 'the boxes stay inside the card');
  await t.context.close();
});
