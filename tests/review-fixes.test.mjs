// Fixes from the site-wide review: things guests, planners and owners type or
// tap that used to get lost, point at the wrong day, or say the wrong thing.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from './site.mjs';
import { closeBrowser, openPlan, dinnerDrinks } from './helpers.mjs';
import { injectMeta } from '../functions/_middleware.js';
after(closeBrowser);

const NOW = '2026-11-26T12:00:00-07:00'; // a Thursday
const ID = '00000000-0000-0000-0000-0000000000aa';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const down = () => ({ __status: 500, __body: {} });

const party = () => ({ title: 'Party', my_rsvp: 'in', my_guests: 0, heads: { heads: 1 }, guests: [], comments: [], activity: [],
  event: { date: '2026-11-28', start: '19:00', kind: 'party', plus_ones: 3, question: 'Diet?', potluck: true, host: 'Ann' } });
test('event: what a guest typed and their +1s survive a refresh and an error, and are sent', async () => {
  let ev = party();
  const p = await openPage('event.html?e=abc1234', { now: NOW, handlers: { get_event: () => ev, get_poll_bring: () => [], rsvp_event: b => ({ ...party(), my_guests: b.p_guests }) } });
  await p.page.waitForSelector('#name');
  for (const [k, v] of [['name', 'Sam'], ['answer', 'No nuts'], ['bring', 'Chili'], ['note', 'See you']]) await p.page.fill('#' + k, v);
  await p.page.click('[aria-label="More guests"]'); await p.page.click('[aria-label="More guests"]');
  await p.page.evaluate(() => document.activeElement.blur());
  ev = { ...party(), heads: { heads: 2 } }; // someone else answered: a real redraw
  await p.page.evaluate(() => load());
  await p.page.waitForFunction(() => /2 going/.test(document.getElementById('step-guests').textContent));
  const typed = () => p.page.evaluate(() => ['name', 'answer', 'bring', 'note'].map(i => document.getElementById(i).value).concat(document.getElementById('gcount').textContent));
  assert.deepEqual(await typed(), ['Sam', 'No nuts', 'Chili', 'See you', '+2']);
  await p.page.fill('#name', ''); await p.page.click('.rsvp button');
  assert.match(await p.page.textContent('.err'), /Add your name/);
  assert.equal(await p.page.inputValue('#answer'), 'No nuts');
  await p.page.fill('#name', 'Sam'); await p.page.click('.rsvp button');
  await p.page.waitForFunction(() => !document.querySelector('.err'));
  const sent = p.calls('rsvp_event')[0].body;
  assert.deepEqual([sent.p_name, sent.p_guests, sent.p_answer], ['Sam', 2, 'No nuts']);
  await p.close();
});

const show = { id: ID, title: 'Jazz Saturday', deal_type: 'limited_run', recurring_days: null, valid_from: '2026-11-28', valid_until: '2026-11-29', start_time: '21:30:00', end_time: null, is_active: true, businesses: { name: 'Far Club', category: 'bar' } };
const start = (q = `?d=${ID}`, opts = {}) => openPage('start.html' + q, { now: NOW, ...opts, handlers: { deals: () => [show], deals_near_v3: () => [], deals_around: () => [], create_poll_parts: () => 'abc1234', ...opts.handlers } });
test('start: a plan from a deal opens on its day and time, and keeps it on another day it runs', async () => {
  const p = await start();
  await p.page.waitForSelector('.pill');
  assert.equal(await p.page.inputValue('#date'), '2026-11-28');
  assert.equal(await p.page.inputValue('#time'), '21:30');
  await p.page.evaluate(() => setDay('2026-11-29'));
  assert.equal(await p.page.locator('.pill').count(), 1);
  await p.page.click('#send'); await p.page.waitForSelector('#link');
  const sent = p.calls('create_poll_parts')[0].body;
  assert.deepEqual([sent.p_day, sent.p_parts[0].time, sent.p_parts[0].deal_ids], ['2026-11-29', '21:30', [ID]]);
  await p.close();
  const q = await start(); // a day it isn't on: it comes out, and the page says why
  await q.page.waitForSelector('.pill');
  await q.page.evaluate(() => setDay('2026-12-02'));
  assert.equal(await q.page.locator('.pill').count(), 0);
  assert.match(await q.page.textContent('.err'), /Pick places again/);
  await q.close();
});
test('start: your own place isn’t wiped or left when the list arrives', async () => {
  let go;
  const p = await start('', { handlers: { deals_near_v3: () => new Promise(r => { go = () => r([]); }) } });
  await p.page.click('#ownopen'); await p.page.fill('#ownname', 'Sam house');
  go(); await p.page.waitForFunction(() => /Nothing like that/.test(document.getElementById('list').textContent));
  assert.equal(await p.page.inputValue('#ownname'), 'Sam house');
  assert.equal(await p.page.evaluate(() => document.activeElement.id), 'ownname');
  await p.close();
});
test('start: late at night it starts on tomorrow, never at a time that’s gone', async () => {
  const p = await start('', { now: '2026-11-26T23:20:00-07:00' });
  assert.deepEqual([await p.page.inputValue('#date'), await p.page.inputValue('#time')], ['2026-11-27', '19:00']);
  await p.page.evaluate(() => setDay('2026-11-26'));
  assert.equal(await p.page.inputValue('#time'), '00:00'); // midnight tonight
  await p.close();
});

test('deal: the plan button names the day and passes it on', async () => {
  const at = async (d, now = NOW) => {
    const p = await openPage(`deal.html?d=${ID}`, { now, handlers: { deals: () => [{ ...show, ...d }] } });
    await p.page.waitForSelector('h1');
    const a = p.page.locator('#planhere'), out = [(await a.textContent()).trim(), await a.getAttribute('href')];
    await p.close(); return out;
  };
  assert.deepEqual(await at({}), ['🗓️ Plan Saturday at Far Club', `start.html?d=${ID}&day=2026-11-28&time=21%3A30`]);
  const thu = { deal_type: 'recurring', recurring_days: [4], valid_from: null, valid_until: null, start_time: '17:00:00', end_time: '18:00:00' };
  assert.match((await at(thu))[0], /Plan tonight at/);
  assert.match((await at(thu, '2026-11-26T18:30:00-07:00'))[1], /day=2026-12-03/); // over for today: next week's
  assert.equal((await at({ is_active: false }))[1], 'start.html');
});

test('claim: it works on every device, and a dead connection isn’t an old link', async () => {
  const open = (ua, handlers = { business_preview: () => ({ name: 'Bar X', city: 'SLC' }) }) => openPage(`claim.html?b=${ID}`, { ua, handlers });
  for (const ua of [ANDROID, undefined]) {
    const p = await open(ua); await p.page.waitForSelector('#f-start');
    assert.match(await p.page.getAttribute('#mail', 'href'), /^mailto:.*Listing/);
    assert.equal(await p.page.locator('a[href^="nearby:"]').count(), 0);
    await p.close();
  }
  const i = await open(IPHONE); await i.page.waitForSelector('#openapp');
  await i.page.waitForSelector('#f-start');
  assert.match(await i.page.getAttribute('#store', 'href'), /apps\.apple\.com/);
  assert.equal(await i.page.getAttribute('#openapp', 'href'), `nearby://claim/${ID}`);
  await i.close();
  let ok = false;
  const f = await open(undefined, { business_preview: () => (ok ? { name: 'Bar X' } : down()), businesses: down });
  await f.page.waitForSelector('#retry');
  assert.doesNotMatch(await f.page.textContent('#bizcard'), /old/);
  ok = true; await f.page.click('#retry');
  await f.page.waitForFunction(() => /Bar X/.test(document.getElementById('bizcard').textContent));
  assert.equal(await f.page.locator('#claimbox').isVisible(), true);
  await f.close();
});
test('claim and menu search: a failed search says so', async () => {
  for (const f of ['claim.html', 'menu.html']) {
    const p = await openPage(f, { handlers: { businesses: down } });
    await p.page.fill('#q', 'Bar X');
    await p.page.waitForFunction(() => /Couldn’t search/.test(document.getElementById('results').textContent));
    await p.close();
  }
});

test('claim and menu search: name, then city or street, with either apostrophe', async () => {
  for (const f of ['claim.html', 'menu.html']) {
    const p = await openPage(f, { handlers: { businesses: () => [{ id: ID, name: 'Moe’s', city: 'Sandy' }] } });
    const ask = async q => {
      const [r] = await Promise.all([p.page.waitForRequest(x => x.url().includes('/businesses?')), p.page.fill('#q', q)]);
      return new URL(r.url()).searchParams;
    };
    let u = await ask("Moe's Sandy");
    assert.equal(u.get('name'), 'ilike.*Moe_s*');
    assert.deepEqual(u.getAll('or'), ['(name.ilike.*Sandy*,city.ilike.*Sandy*,address.ilike.*Sandy*)']);
    await p.page.waitForFunction(() => /Moe’s/.test(document.getElementById('results').textContent));
    u = await ask('Bar (X),*& y=1'); // nothing typed can add a filter of its own
    assert.deepEqual([...u.keys()].sort(), ['limit', 'name', 'or', 'or', 'or', 'order', 'select']);
    await p.close();
  }
});

test('Android is never sent to the App Store from the guide or the weekend page', async () => {
  for (const f of ['guide.html', 'weekend.html']) {
    const p = await openPage(f, { ua: ANDROID });
    assert.equal(await p.page.locator('a[href*="apps.apple.com"]').count(), 0, f);
    assert.ok(await p.page.locator('a[href*="play.google.com/store/apps/details?id=com.nearbyutah.app"]').count(), f);
    assert.doesNotMatch(await p.page.textContent('body'), /Coming soon to Android/);
    await p.close();
  }
});

test('plan: a refresh keeps the focused button, and leaves an unchanged page alone', async () => {
  const p = await openPlan(dinnerDrinks(), { name: 'Sam' });
  await p.page.waitForTimeout(200);
  await p.page.focus('[data-rsvp=maybe]');
  await p.page.evaluate(() => { document.querySelector('#app h1').dataset.same = '1'; });
  await p.page.evaluate(() => load()); await p.page.waitForTimeout(200);
  assert.equal(await p.page.locator('h1[data-same]').count(), 1);
  p.state.poll.title = 'New name';
  await p.page.evaluate(() => load());
  await p.page.waitForFunction(() => document.querySelector('#app h1').textContent === 'New name');
  assert.equal(await p.page.evaluate(() => document.activeElement.dataset.rsvp), 'maybe');
  await p.close();
});

test('confirm: emptying the end time is a fix', async () => {
  const p = await openPage('confirm.html#k=a1b2c3d4e5f6a1b2c3d4e5f6', { handlers: { confirm_answer: () => ({ ok: true }),
    confirm_page: () => ({ id: ID, name: 'X', deals: [{ id: 'd1', title: 'HH', deal_type: 'recurring', recurring_days: [2], start_time: '16:00', end_time: '20:00', live: true }] }) } });
  await p.page.click('[data-do=fix]'); await p.page.fill('[name=end]', '');
  await p.page.click('[data-id=d1] [type=submit]'); await p.page.waitForSelector('.done');
  assert.deepEqual(p.calls('confirm_answer')[0].body.p_fix, { note: 'No end time.' });
  await p.close();
});

test('flyer: a saved photo can be chosen, not only the camera', async () => {
  const p = await openPage('flyer.html');
  assert.equal(await p.page.getAttribute('#file', 'capture'), null);
  await p.close();
});

test('link previews keep dollar signs as written', () => {
  const out = injectMeta('<head><title>x</title></head>', { title: 'Pay $$ less $& now', description: 'd', image: '/img/share-a.png', url: 'u' });
  assert.match(out, /<title>Pay \$\$ less \$&amp; now<\/title>/);
});
