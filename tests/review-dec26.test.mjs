// The second review's web fixes: nights past midnight, days that are named, and
// answers that say whether they were sent.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { getBrowser, closeBrowser, SUPA_HOST, VOTER } from './helpers.mjs';

after(closeBrowser);
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const ID = 'dd489063-864c-49ac-9969-b22d3e39994f';
async function open(path, handlers, now) {
  const context = await (await getBrowser()).newContext({ timezoneId: 'America/Denver', viewport: { width: 390, height: 900 } });
  const page = await context.newPage();
  const calls = [], dialogs = [], errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
  await context.addInitScript(k => { try { localStorage.setItem('nearby.voter', k); } catch {} }, VOTER);
  await page.clock.setFixedTime(new Date(now));
  await context.route('**/*', async route => {
    const req = route.request(), u = new URL(req.url());
    if (u.protocol === 'file:') return route.continue();
    if (u.hostname !== SUPA_HOST) return route.abort();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const fn = u.pathname.split('/').pop(), body = JSON.parse(req.postData() || '{}');
    calls.push({ fn, body });
    return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(handlers[fn] ? handlers[fn](body) : null) });
  });
  await page.goto(pathToFileURL(resolve(root, path.split('?')[0])).href + '?' + (path.split('?')[1] || ''));
  return { page, calls, dialogs, close: async () => { assert.deepEqual(errors, []); await context.close(); } };
}
const nye = over => ({ id: ID, title: 'New Year’s Eve party', deal_type: 'limited_run', recurring_days: [], valid_from: '2026-12-31', valid_until: '2026-12-31', start_time: '21:00:00', end_time: '02:00:00', is_active: true,
  businesses: { name: 'The Depot', category: 'bar', city: 'Salt Lake City' }, ...over });
async function dealText(d, now) {
  const t = await open(`deal.html?d=${ID}`, { deals: () => [d] }, now);
  await t.page.waitForFunction(() => !/Loading/.test(document.querySelector('#app').textContent));
  const text = await t.page.locator('main').innerText(); await t.close(); return text;
}
const OVER = /ended|is over|no longer/i;

test('a shared party that runs past midnight isn’t over until it ends', async () => {
  assert.doesNotMatch(await dealText(nye(), '2027-01-01T00:40:00-07:00'), OVER);
  assert.match(await dealText(nye(), '2027-01-01T02:30:00-07:00'), OVER);
  assert.match(await dealText(nye({ end_time: '23:00:00' }), '2027-01-01T00:40:00-07:00'), OVER);
});

test('a weekly deal that hasn’t begun says when it does', async () => {
  const d = nye({ title: 'Brunch', deal_type: 'recurring', recurring_days: [6], valid_from: '2027-01-02', valid_until: null, start_time: '10:00:00', end_time: '14:00:00' });
  assert.match(await dealText(d, '2026-12-26T12:00:00-07:00'), /starts Sat, Jan 2/);
  assert.doesNotMatch(await dealText(d, '2027-01-09T12:00:00-07:00'), /starts/);
});

test('the QR menu still shows last night’s party at 12:40am, on now', async () => {
  const t = await open(`menu.html?b=${ID}`, { businesses: () => [{ id: ID, name: 'The Depot', category: 'bar', city: 'Salt Lake City', hours: null }], deals: () => [nye()] }, '2027-01-01T00:40:00-07:00');
  await t.page.waitForSelector('a.item');
  assert.match(await t.page.innerText('#app'), /On now/);
  await t.close();
});

const start = (now, q = '') => open(`start.html?${q}`, { deals_near_v3: () => [{ deal_id: 'taco', title: 'Tacos', business_name: 'Taco Spot', category: 'restaurant', category_tags: [], deal_type: 'always_on', distance_m: 400, latitude: 40.76, longitude: -111.89 }],
  deals_around: () => [{ id: 'taco', title: 'Tacos', deal_type: 'always_on', category_tags: [], distance_m: 400, businesses: { name: 'Taco Spot', category: 'restaurant' } }], create_poll_parts: () => 'k7m2x9qa4rtd' }, now);

test('a plan for tomorrow is named by its day, and the invite says the date', async () => {
  const t = await start('2026-12-19T12:00:00-07:00');
  await t.page.waitForSelector('[data-pick]');
  await t.page.click('[data-day="2026-12-20"]');
  await t.page.click('[data-pick="taco"]');
  assert.equal(await t.page.getAttribute('#title', 'placeholder'), 'Sunday, Dec 20: Taco Spot?');
  await t.page.fill('#title', 'Sunset hike');
  await t.page.click('#send');
  await t.page.waitForSelector('#link');
  assert.match(decodeURIComponent(await t.page.getAttribute('#sms', 'href')), /Sunset hike · Sunday, Dec 20 /);
  await t.close();
});

test('left open past midnight, Today is the new day; 12:30am tonight stays; a picked time stays', async () => {
  const t = await start('2026-12-19T18:40:00-07:00', 'time=00:30');
  await t.page.waitForSelector('[data-pick]');
  assert.equal(await t.page.inputValue('#time'), '00:30');
  await t.page.fill('#time', '21:15'); await t.page.dispatchEvent('#time', 'change');
  await t.page.click('[data-kind="drinks"]');
  assert.equal(await t.page.inputValue('#time'), '21:15');
  await t.page.clock.setFixedTime(new Date('2026-12-20T09:00:00-07:00'));
  await t.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  assert.equal(await t.page.inputValue('#date'), '2026-12-20');
  await t.close();
});

test('after answering an event, a changed +1 offers Update and sends it', async () => {
  const ev = { code: 'ev12345', title: 'Sam turns 30', kind: 'event', is_organizer: false, my_rsvp: 'in', my_guests: 0, comments: [], heads: { heads: 1 }, guests: [],
    event: { kind: 'birthday', date: '2026-12-28', start: '19:00', place: { title: 'My place' }, plus_ones: 2, show_guests: true } };
  const t = await open('event.html?e=ev12345', { get_event: () => ev, get_poll_bring: () => [], rsvp_event: b => ({ ...ev, my_guests: b.p_guests }) }, '2026-12-26T12:00:00-07:00');
  await t.page.waitForSelector('#name');
  await t.page.evaluate(() => localStorage.setItem('nearby.name', 'Pat'));
  await t.page.reload(); await t.page.waitForSelector('#name');
  assert.equal(await t.page.isHidden('#rsvp-update'), true);
  await t.page.click('[aria-label="More guests"]');
  assert.equal(await t.page.isVisible('#rsvp-update'), true);
  await t.page.click('#rsvp-update');
  await t.page.waitForFunction(() => document.getElementById('rsvp-update').hidden);
  const sent = t.calls.filter(c => c.fn === 'rsvp_event');
  assert.equal(sent.length, 1);
  assert.deepEqual([sent[0].body.p_status, sent[0].body.p_guests, sent[0].body.p_name], ['in', 1, 'Pat']);
  await t.close();
});

const site = { locked: false, code: 'abc12345', name1: 'Sam', name2: 'Riley', wedding_date: '2027-06-12', theme: 'sage', registry: [], meal_options: [], messages: [], bad_invite: false, household: null,
  events: [{ id: 'e1', kind: 'ceremony', name: 'Ceremony', event_date: '2027-06-12', start_time: '16:00' }] };
test('a wrong wedding password says so; a right 6-letter one opens with no code error', async () => {
  const t = await open('wedding.html?w=abc12345', { get_wedding_site: b => (b.p_password === 'sunset' ? { ...site, bad_invite: !!b.p_invite } : { locked: true, name1: 'Sam', name2: 'Riley', bad_invite: !!b.p_invite }) }, '2026-12-26T12:00:00-07:00');
  await t.page.waitForSelector('#pw');
  assert.doesNotMatch(await t.page.innerText('#app'), /didn’t work/);
  await t.page.fill('#pw', 'wrong-one'); await t.page.click('#unlock');
  await t.page.waitForSelector('text=That didn’t work');
  await t.page.fill('#pw', 'sunset'); await t.page.click('#unlock');
  await t.page.waitForSelector('text=Ceremony');
  assert.doesNotMatch(await t.page.innerText('#app'), /didn’t work/);
  await t.close();
});

test('an allergy note for someone with no answer isn’t dropped: it asks for their answer', async () => {
  const household = { name: 'The Parkers', guests: [{ id: 'g1', first_name: 'Ann', rsvps: {} }, { id: 'g2', first_name: 'Bob', rsvps: {} }] };
  const t = await open('wedding.html?w=abc12345&i=K7Q2ZP', { get_wedding_site: () => ({ ...site, household }), submit_wedding_rsvp: () => ({ ...site, household }) }, '2026-12-26T12:00:00-07:00');
  await t.page.click('button[data-g="g1"][data-s="yes"]');
  await t.page.fill('#d-g2', 'Peanuts');
  await t.page.click('#send');
  assert.match(t.dialogs.at(-1), /for Bob/);
  assert.equal(t.calls.filter(c => c.fn === 'submit_wedding_rsvp').length, 0);
  await t.page.click('button[data-g="g2"][data-s="no"]');
  await t.page.click('#send');
  await t.page.waitForSelector('text=Your RSVP is in');
  assert.equal(t.calls.find(c => c.fn === 'submit_wedding_rsvp').body.p_answers.find(a => a.guest_id === 'g2').dietary, 'Peanuts');
  await t.close();
});

test('links in a newsletter stop before > and quotes', async () => {
  const t = await open('newsletter.html?n=crew123456', { get_newsletter: () => ({ code: 'crew123456', name: 'Crew', subscribers: 1, issues: 1, me: {}, issues_list: [{ id: 1, title: 'Hi', body: 'See <https://x.com/a?b=1&c=2> or "www.y.org"', at: '2026-12-18T19:00:00Z' }] }) }, '2026-12-26T12:00:00-07:00');
  await t.page.waitForSelector('a[rel*="ugc"]');
  assert.deepEqual(await t.page.$$eval('a[rel*="ugc"]', a => a.map(x => x.href)), ['https://x.com/a?b=1&c=2', 'https://www.y.org/']);
  await t.close();
});

test('nothing promises a vendor listing the app can’t make', () => {
  for (const f of ['vendors.html', 'for-business.html']) assert.doesNotMatch(readFileSync(resolve(root, f), 'utf8'), /(create|make) an event listing/);
});
