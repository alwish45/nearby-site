// Bugs found Dec 25 2026: locking a plan, half-typed comments, links that spent themselves, tall sheets.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname, extname } from 'node:path';
import { openPlan, closeBrowser, getBrowser, makePoll, opt, SUPA_HOST, VOTER, FRI, SAT } from './helpers.mjs';

after(closeBrowser);
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
// Pages open at a web address, not file://: there Chromium can lose what the page
// just saved (localStorage) when it's reloaded right away, as the wedding test does.
const SITE = 'https://site.test/', root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
async function openPage(path, rpc) {
  const context = await (await getBrowser()).newContext({ timezoneId: 'America/Denver', viewport: { width: 390, height: 800 } });
  const page = await context.newPage(), calls = [], errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await context.addInitScript(k => { try { localStorage.setItem('nearby.voter', k); } catch {} }, VOTER);
  await context.route('**/*', async route => {
    const u = new URL(route.request().url());
    if (u.origin + '/' === SITE) {
      const path = resolve(root, '.' + u.pathname);
      return existsSync(path) ? route.fulfill({ path, contentType: TYPES[extname(path)] }) : route.fulfill({ status: 404 });
    }
    if (u.hostname !== SUPA_HOST) return route.abort();
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const fn = u.pathname.split('/').pop(), body = JSON.parse(route.request().postData() || '{}');
    calls.push({ fn, body });
    const res = rpc[fn] ? await rpc[fn](body) : { __status: 404, message: 'nope' };
    if (res === 'drop') return route.abort();
    return route.fulfill({ status: res?.__status || 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(res ?? null) });
  });
  const [f, q] = path.split('?');
  await page.goto(`${SITE}${f}?${q}`);
  return { page, calls, n: fn => calls.filter(c => c.fn === fn).length, close: async () => { assert.deepEqual(errors, []); await context.close(); } };
}
const friday = (over = {}) => makePoll({ plan_day: FRI, is_organizer: true, parts: [{ name: 'Dinner', time: '18:00', date: FRI }, { name: 'Drinks', time: '20:00', date: FRI }],
  options: [opt({ business: 'Zest', part: 0 }), opt({ business: 'Bar X', part: 1 })],
  times: [{ day: FRI, time: '18:00', planned: true }, { day: SAT, time: '18:00' }], time_counts: [0, 3], time_people: 3, ...over });

test('Make it final goes by the day vote, even when the stops carry a date', async () => {
  const t = await openPlan(friday(), {});
  await t.page.evaluate(() => { lockIn(); });
  assert.equal((await t.waitCall('lock_poll')).p_final.day, SAT);
  await t.close();
  const none = await openPlan(friday({ time_counts: [0, 0], time_people: 0 }), {});
  await none.page.evaluate(() => { lockIn(); });
  assert.equal((await none.waitCall('lock_poll')).p_final.day, FRI);
  await none.close();
});

test('keeping one day takes nothing out if the stops changed while picking', async () => {
  const poll = friday({ parts: [{ name: 'Dinner', time: '18:00', date: FRI }, { name: 'Dinner', time: '18:00', date: SAT }], time_counts: [2, 0] });
  const t = await openPlan(poll, {});
  await t.page.evaluate(() => { lockIn(); });
  await t.page.waitForSelector('#pick-ok');
  t.state.poll = { ...t.state.poll, parts: [{ name: 'Coffee', time: '09:00', date: FRI }, ...poll.parts], options: [opt({ business: 'Cafe', part: 0 }), ...poll.options.map(o => ({ ...o, part: o.part + 1 }))], counts: [0, 0, 0] };
  await t.page.click('#pick-ok');
  await t.page.waitForFunction(() => /Coffee|9am/.test(document.getElementById('app').innerText));
  assert.equal(t.calls('remove_poll_stop').length, 0);
  assert.equal(t.calls('lock_poll').length, 0);
  assert.ok(t.state.dialogs.some(d => /plan just changed/.test(d.message)));
  await t.close();
});

test('a half-typed comment follows its stop when a stop is added in front', async () => {
  const t = await openPlan(friday(), {});
  await t.page.click('[data-thread="1"]');
  await t.page.fill('#note-1', 'Can we sit outside?');
  t.state.poll = { ...t.state.poll, parts: [{ name: 'Coffee', time: '09:00', date: FRI }, ...t.state.poll.parts], options: [opt({ business: 'Cafe', part: 0 }), ...t.state.poll.options.map(o => ({ ...o, part: o.part + 1 }))], counts: [0, 0, 0] };
  await t.page.click('[data-postpart="1"]');
  await t.page.waitForSelector('#note-2');
  assert.equal(await t.page.inputValue('#note-2'), 'Can we sit outside?');
  assert.equal(await t.page.locator('#note-1').count(), 0);
  await t.close();
});

test('a tall pick sheet scrolls inside the screen', async () => {
  const t = await openPlan(friday(), {});
  await t.page.evaluate(() => { askPick('Which place?', 'Pick one.', Array.from({ length: 12 }, (_, i) => ({ v: i, label: `Place ${i}` })), 'OK'); });
  const box = await t.page.evaluate(() => { const s = document.querySelector('.askname .sheet'); return { top: s.getBoundingClientRect().top, scrolls: s.scrollHeight > s.clientHeight, h: innerHeight }; });
  assert.ok(box.top >= 0 && box.scrolls, JSON.stringify(box));
  await t.close();
});

test('newsletter: an unsubscribe on a dropped connection can be tried again', async () => {
  let up = false; const tok = 'a'.repeat(64);
  const t = await openPage(`newsletter.html?n=crew123456&unsub=${tok}`, { 'newsletter-email': () => (up ? { newsletter: 'The Monday Crew', code: 'crew123456' } : 'drop') });
  await t.page.getByText('You’re still subscribed').waitFor();
  assert.ok(t.page.url().includes('unsub='), 'the link stays for another try');
  up = true;
  await t.page.click('#mail-again');
  await t.page.getByText('You’re unsubscribed').waitFor();
  assert.ok(!t.page.url().includes('unsub='));
  await t.close();
  const old = await openPage(`newsletter.html?n=crew123456&confirm=${tok}`, { 'newsletter-email': () => ({ __status: 404, error: 'That link has expired.' }) });
  await old.page.getByText('That link didn’t work').waitFor();
  assert.ok(!old.page.url().includes('confirm='));
  await old.close();
});

test('group: the organizer link survives a dropped connection', async () => {
  const t = await openPage('group.html?c=run1234567&org=tok123', { get_group: () => null, accept_group_invite: () => 'drop' });
  await t.page.waitForTimeout(600);
  assert.ok(t.n('accept_group_invite') >= 1);
  assert.ok(t.page.url().includes('org=tok123'));
  await t.close();
});

test('event: an older refresh doesn’t undo a just-tapped Going', async () => {
  const ev = { code: 'ev12345', title: 'Sam turns 30', kind: 'event', is_organizer: false, my_rsvp: null, comments: [], heads: { going: 0, maybe: 0, no: 0, heads: 0 }, guests: [],
    event: { kind: 'birthday', date: '2099-11-28', start: '19:00', place: { title: 'My place' }, plus_ones: 0, show_guests: true, host: 'Sam' } };
  let hold = null, n = 0;
  const t = await openPage('event.html?e=ev12345', { rsvp_event: () => ({ ...ev, my_rsvp: 'in' }),
    get_event: () => (n++ === 0 ? ev : new Promise(r => { hold = () => r(ev); })) });
  await t.page.waitForSelector('#name');
  await t.page.evaluate(() => { load(); });
  await t.page.fill('#name', 'Pat');
  await t.page.evaluate(() => answerRsvp('in'));
  hold();
  await t.page.waitForTimeout(300);
  assert.equal(await t.page.evaluate(() => ev.my_rsvp), 'in');
  await t.close();
});

test('wedding: a change after sending says it isn’t sent; a wrong password isn’t remembered', async () => {
  const site = { locked: false, name1: 'Sam', name2: 'Riley', meal_options: [], messages: [], registry: [], events: [{ id: 'e1', name: 'Ceremony', event_date: '2027-06-12', start_time: '16:00' }],
    household: { name: 'Parkers', guests: [{ id: 'g1', first_name: 'Ann', rsvps: {} }] } };
  const t = await openPage('wedding.html?w=abc12345&i=K7Q2ZP', { get_wedding_site: () => site, submit_wedding_rsvp: () => site });
  await t.page.click('button[data-g="g1"][data-s="yes"]');
  await t.page.click('#send');
  await t.page.waitForSelector('.ok');
  await t.page.fill('#d-g1', 'No nuts');
  assert.match(await t.page.innerText('#unsent'), /Not sent yet/);
  await t.close();
  const p = await openPage('wedding.html?w=abc12345', { get_wedding_site: b => (b.p_password === 'sunflower' ? site : { locked: true, name1: 'Sam', name2: 'Riley' }) });
  await p.page.fill('#pw', 'sunflour'); await p.page.click('#unlock');
  await p.page.getByText('That didn’t work').waitFor();
  await p.page.reload(); await p.page.waitForSelector('#pw');
  assert.equal(await p.page.getByText('That didn’t work').count(), 0);
  await p.page.fill('#pw', 'sunflower'); await p.page.click('#unlock');
  await p.page.getByText('Ceremony').first().waitFor();
  await p.page.reload(); await p.page.getByText('Ceremony').first().waitFor(); // the right one is
  await p.close();
});
