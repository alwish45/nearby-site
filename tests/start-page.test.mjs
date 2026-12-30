// The web plan builder (start.html): pick what for, when and 1 to 6 places,
// then one link to text the group. No app or account.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { getBrowser, closeBrowser, SUPA_HOST, VOTER } from './helpers.mjs';

after(closeBrowser);
const START_URL = pathToFileURL(resolve(dirname(fileURLToPath(import.meta.url)), '../start.html')).href;
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const DEAL_ID = '0b9d8f5e-1111-4a2b-9c3d-123456789abc';

let seq = 0;
const near = over => { seq++; return { deal_id: `t${seq}`, title: `Special ${seq}`, business_name: `Spot ${seq}`, category: 'restaurant', category_tags: [], deal_type: 'always_on',
  recurring_days: null, valid_from: null, valid_until: null, start_time: null, end_time: null, distance_m: 400 + seq, latitude: 40.76, longitude: -111.89, ...over }; };
const around = over => { seq++; const { business_name, category, ...rest } = over; return { id: `n${seq}`, title: `Weekly ${seq}`, deal_type: 'recurring', recurring_days: [0], valid_from: null, valid_until: null,
  start_time: '18:00', end_time: '20:00', category_tags: [], distance_m: 500 + seq, businesses: { name: business_name || `Biz ${seq}`, category: category || 'restaurant' }, ...rest }; };

const TODAY_ROWS = () => [
  near({ deal_id: 'taco', title: 'Taco Tuesday every day', business_name: 'Taco Spot', category: 'restaurant', category_tags: ['taco'] }),
  near({ deal_id: 'bar', title: 'Happy hour', business_name: 'Corner Bar', category: 'bar', category_tags: ['happy hour'], start_time: '16:00', end_time: '23:00' }),
  near({ deal_id: 'bar2', title: 'Wings night', business_name: 'Corner Bar', category: 'bar' }), // same place: one card
  near({ deal_id: 'gym', title: 'Free yoga class', business_name: 'Core Gym', category: 'gym' }), // never offered
  near({ deal_id: 'over', title: 'Breakfast special', business_name: 'Early Diner', category: 'restaurant', start_time: '07:00', end_time: '10:00' }), // over by noon
  near({ deal_id: 'jazz', title: 'Live jazz', business_name: 'Blue Room', category: 'music venue', category_tags: ['live music'], start_time: '20:00', end_time: '23:00' }),
];

async function openStart(query = '', rpc = {}, opts = {}) {
  const b = await getBrowser();
  const context = await b.newContext({ timezoneId: 'America/Denver', viewport: { width: 390, height: 900 } });
  const page = await context.newPage();
  const state = { calls: [], errors: [] };
  page.on('pageerror', e => state.errors.push(String(e)));
  await context.addInitScript(k => { try { localStorage.setItem('nearby.voter', k); } catch {} }, VOTER);
  // Noon on Saturday, Dec 19 2026 in Salt Lake City.
  await page.clock.setFixedTime(new Date('2026-12-19T12:00:00-07:00'));
  const handlers = {
    deals_near_v3: () => TODAY_ROWS(),
    deals_around: body => (body.in_kind === 'weekly' ? [around({ id: 'sun1', business_name: 'Sunday Supper', recurring_days: [0] }), around({ id: 'mon1', business_name: 'Monday Only', recurring_days: [1] })] : []),
    create_poll_parts: () => 'k7m2x9qa4rtd',
    deals: () => [{ id: DEAL_ID, title: 'Show night', start_time: '20:00', end_time: null, businesses: { name: 'Kilby Court', category: 'music venue' } }],
    ...rpc,
  };
  await context.route('**/*', async route => {
    const req = route.request(), u = new URL(req.url());
    if (u.protocol === 'file:') return route.continue();
    if (u.hostname !== SUPA_HOST) return route.abort();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const fn = u.pathname.split('/').pop(); let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch {}
    state.calls.push({ fn, body, search: u.search });
    const h = handlers[fn];
    const reply = (status, data) => route.fulfill({ status, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(data ?? null) });
    if (!h) return reply(404, { message: 'nope' });
    const res = await h(body, state);
    if (res && res.__status) return reply(res.__status, res.__body);
    return reply(200, res);
  });
  await page.goto(`${START_URL}${query}`);
  await page.waitForSelector(opts.waitFor || '[data-pick]');
  const calls = fn => state.calls.filter(c => c.fn === fn);
  return { page, state, calls, context, close: async () => { if (state.errors.length) throw new Error(state.errors.join('; ')); await context.close(); } };
}
const cardNames = page => page.$$eval('[data-pick] .t', els => els.map(e => e.textContent));

test('lists today’s places near downtown, one card per place, no gyms or finished deals', async () => {
  const t = await openStart();
  assert.deepEqual(await cardNames(t.page), ['Taco Spot', 'Corner Bar', 'Blue Room']);
  assert.deepEqual(t.calls('deals_near_v3')[0].body, { in_lat: 40.7608, in_lng: -111.891, in_radius_m: 8000 });
  assert.equal(await t.page.textContent('#send'), 'Pick a place');
  assert.equal(await t.page.isDisabled('#send'), true);
  await t.close();
});

test('“What for?” narrows the list and sets a usual time; search finds any place', async () => {
  const t = await openStart();
  await t.page.click('[data-kind="drinks"]');
  assert.deepEqual(await cardNames(t.page), ['Corner Bar']);
  assert.equal(await t.page.inputValue('#time'), '20:00');
  await t.page.click('[data-kind="show"]');
  assert.deepEqual(await cardNames(t.page), ['Blue Room']);
  await t.page.fill('#q', 'taco');
  assert.deepEqual(await cardNames(t.page), ['Taco Spot']);
  // The search box keeps focus while the list redraws.
  assert.equal(await t.page.evaluate(() => document.activeElement.id), 'q');
  await t.close();
});

test('picking two places and sending starts a vote with the time, day and name, then offers the link', async () => {
  const t = await openStart();
  await t.page.click('[data-kind="dinner"]');
  await t.page.click('[data-pick="taco"]');
  await t.page.fill('#q', '');
  await t.page.click('[data-kind="place"]');
  await t.page.click('[data-pick="jazz"]');
  assert.equal(await t.page.textContent('#send'), 'Send the vote (2 places)');
  await t.page.fill('#time', '19:30');
  await t.page.dispatchEvent('#time', 'change');
  await t.page.fill('#title', 'Saturday crew');
  await t.page.click('#send');
  await t.page.waitForSelector('#link');
  const body = t.calls('create_poll_parts')[0].body;
  assert.deepEqual(body, {
    p_parts: [{ name: 'Where to?', time: '19:30', deal_ids: ['taco', 'jazz'], own: [] }],
    p_title: 'Saturday crew', p_creator_key: VOTER, p_creator_push: null, p_day: '2026-12-19',
  });
  assert.match(await t.page.textContent('#link'), /vote\.html\?p=k7m2x9qa4rtd$/);
  assert.equal(await t.page.getAttribute('a.btn.dark', 'href'), 'vote.html?p=k7m2x9qa4rtd');
  assert.match(decodeURIComponent(await t.page.getAttribute('#sms', 'href')), /^sms:\?&body=Saturday crew · Today 7:30pm\n.+ or .+\? 🗳️\nVote and say if you’re in \(no app needed\):\n.*vote\.html\?p=k7m2x9qa4rtd$/);
  assert.equal(await t.page.isHidden('#bar'), true);
  // Remembered, so the builder lists it next time.
  await t.page.click('#again');
  assert.match(await t.page.textContent('.recent'), /Saturday crew/);
  await t.close();
});

test('one place makes an invite, and your own place goes in by name', async () => {
  const t = await openStart();
  await t.page.click('#ownopen');
  await t.page.fill('#ownname', 'Liberty Park');
  await t.page.fill('#ownplace', 'Liberty Wells');
  await t.page.click('#ownadd');
  assert.equal(await t.page.textContent('#send'), 'Send the invite');
  assert.equal(await t.page.getAttribute('#title', 'placeholder'), 'Tonight: Liberty Park?');
  await t.page.click('#send');
  await t.page.waitForSelector('#link');
  const body = t.calls('create_poll_parts')[0].body;
  assert.deepEqual(body.p_parts[0].own, [{ title: 'Liberty Park', place: 'Liberty Wells', lat: null, lng: null }]);
  assert.deepEqual(body.p_parts[0].deal_ids, []);
  assert.equal(body.p_title, 'Tonight: Liberty Park?');
  await t.close();
});

test('a street address stays private unless you say so, wherever it was typed', async () => {
  const t = await openStart();
  await t.page.click('#ownopen');
  await t.page.fill('#ownname', 'Hot tub party');
  await t.page.fill('#ownplace', '123 Example Lane, Draper');
  await t.page.click('#ownadd'); // the tap isn't lost while the address moves to its own box
  assert.match(await t.page.textContent('#picked'), /Hot tub party 🔒/);
  await t.page.click('#ownopen');
  await t.page.fill('#ownname', 'Meetup');
  await t.page.fill('#ownaddr', '9 Test Court, Sandy');
  await t.page.check('#ownaddr-open');
  await t.page.click('#ownadd');
  await t.page.click('#send');
  await t.page.waitForSelector('#link');
  assert.deepEqual(t.calls('create_poll_parts')[0].body.p_parts[0].own, [
    { title: 'Hot tub party', place: null, lat: null, lng: null, address: '123 Example Lane, Draper', address_private: true },
    { title: 'Meetup', place: null, lat: null, lng: null, address: '9 Test Court, Sandy', address_private: false },
  ]);
  assert.doesNotMatch(decodeURIComponent(await t.page.getAttribute('#sms', 'href')), /Example Lane|Test Court/);
  await t.close();
});

test('another day lists that day’s places and drops places picked for the old day', async () => {
  const t = await openStart();
  await t.page.click('[data-pick="taco"]');
  await t.page.click('[data-day="2026-12-20"]');
  await t.page.waitForSelector('[data-pick="sun1"]');
  assert.deepEqual(await cardNames(t.page), ['Sunday Supper']);
  assert.equal(await t.page.$$eval('.pill', p => p.length), 0);
  assert.match(await t.page.textContent('.err'), /Pick places again/);
  assert.equal(t.calls('deals_around').length, 3);
  await t.close();
});

test('a venue link starts with that place picked', async () => {
  const t = await openStart(`?d=${DEAL_ID}&for=show`);
  await t.page.waitForSelector('.pill');
  assert.match(await t.page.textContent('#picked'), /Kilby Court/);
  assert.equal(await t.page.getAttribute('[data-kind="show"]', 'aria-pressed'), 'true');
  assert.match(t.calls('deals')[0].search, new RegExp(`id=eq.${DEAL_ID}`));
  await t.close();
});

test('a refusal says why in plain words and keeps the picks', async () => {
  const t = await openStart('', { create_poll_parts: () => ({ __status: 400, __body: { message: 'too many votes started; try again later' } }) });
  await t.page.click('[data-pick="taco"]');
  await t.page.click('#send');
  await t.page.waitForSelector('.err');
  assert.match(await t.page.textContent('.err'), /started a lot of plans/);
  assert.equal(await t.page.$$eval('.pill', p => p.length), 1);
  await t.close();
});

test('?lat=&lng=&near= (from a hotel guest page) lists places near that spot; anywhere outside Utah starts downtown', async () => {
  const t = await openStart('?lat=40.6461&lng=-111.498&near=Sample%20%3Cb%3EHotel%3C%2Fb%3E');
  assert.deepEqual(t.calls('deals_near_v3')[0].body, { in_lat: 40.6461, in_lng: -111.498, in_radius_m: 8000 });
  assert.equal(await t.page.textContent('.near span'), 'Near Sample <b>Hotel</b>');
  await t.close();
  for (const q of ['?lat=48.85&lng=2.35&near=Paris', '?lat=40.7&near=Half', '?lat=abc&lng=def']) {
    const o = await openStart(q);
    assert.deepEqual(o.calls('deals_near_v3')[0].body, { in_lat: 40.7608, in_lng: -111.891, in_radius_m: 8000 }, q);
    assert.equal(await o.page.textContent('.near span'), 'Near downtown Salt Lake');
    await o.close();
  }
});

test('a name goes on the plan, so friends see who’s asking; without one the plan still sends', async () => {
  const t = await openStart('', { set_down: () => ({}) });
  await t.page.click('[data-pick="taco"]');
  await t.page.fill('#who', ' Sam ');
  await t.page.click('#send');
  await t.page.waitForSelector('#link');
  assert.deepEqual(t.calls('set_down').map(c => c.body), [{ p_code: 'k7m2x9qa4rtd', p_voter_key: VOTER, p_down: true, p_name: 'Sam', p_status: 'in' }]);
  await t.page.click('#again');
  assert.equal(await t.page.inputValue('#who'), 'Sam', 'remembered for the next one');
  await t.close();
  const u = await openStart('', { set_down: () => ({}) });
  await u.page.click('[data-pick="taco"]');
  await u.page.click('#send');
  await u.page.waitForSelector('#link');
  assert.equal(u.calls('set_down').length, 0);
  await u.close();
});

test('a bar found by its trivia is listed even when its happy hour comes first, still as one card', async () => {
  const t = await openStart('', { deals_near_v3: () => [
    near({ deal_id: 'hh', title: 'Happy hour', business_name: 'Corner Bar', category: 'bar', distance_m: 300 }),
    near({ deal_id: 'quiz', title: 'Pub trivia', business_name: 'Corner Bar', category: 'bar', distance_m: 300 }),
  ] });
  assert.deepEqual(await cardNames(t.page), ['Corner Bar']);
  await t.page.fill('#q', 'trivia');
  assert.deepEqual(await cardNames(t.page), ['Corner Bar']);
  await t.page.click('[data-pick="quiz"]');
  await t.page.fill('#q', '');
  assert.equal(await t.page.getAttribute('[data-pick]', 'data-pick'), 'quiz'); // the picked one stays the card
  await t.close();
});

test('no connection for another day says so, with Try again, not “nothing nearby”', async () => {
  const t = await openStart('', { deals_around: () => ({ __status: 500, __body: { message: 'down' } }) });
  await t.page.click('[data-day="2026-12-20"]');
  await t.page.waitForSelector('#retry');
  await t.close();
});
