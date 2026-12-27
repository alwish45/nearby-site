// Fixes from the Dec 27 2026 review of every page and tool.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { getBrowser, closeBrowser, openPlan, makePoll, opt, SUPA_HOST } from './helpers.mjs';

after(closeBrowser);
const src = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const url = f => new URL(`../${f}`, import.meta.url).href;

async function startPage(now) {
  const context = await (await getBrowser()).newContext({ timezoneId: 'America/Denver', viewport: { width: 1000, height: 1000 } });
  const page = await context.newPage(), alerts = [], calls = [];
  page.on('dialog', d => { alerts.push(d.message()); d.accept(); });
  await page.clock.setFixedTime(new Date(now));
  await context.route('**/*', async r => {
    const u = new URL(r.request().url());
    if (u.protocol === 'file:') return r.continue();
    if (u.hostname !== SUPA_HOST) return r.abort();
    calls.push(u.pathname.split('/').pop());
    return r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, contentType: 'application/json', body: '[]' });
  });
  await page.goto(url('start.html'));
  await page.waitForSelector('#date', { state: 'attached' });
  return { page, alerts, calls, close: () => context.close() };
}

test('Start a plan: a date can be typed, with no alert halfway', async () => {
  const t = await startPage('2026-12-27T12:00:00-07:00');
  await t.page.focus('#date');
  await t.page.keyboard.type('01022027');
  await t.page.keyboard.press('Enter');
  assert.deepEqual(t.alerts, []);
  assert.equal(await t.page.inputValue('#date'), '2027-01-02');
  await t.close();
});

test('Start a plan: a typed date outside the 60 days is still refused', async () => {
  const t = await startPage('2026-12-27T12:00:00-07:00');
  await t.page.focus('#date');
  await t.page.keyboard.type('01022028');
  await t.page.keyboard.press('Enter');
  assert.deepEqual(t.alerts, ['Pick a day in the next 60 days.']);
  await t.close();
});

test('Start a plan: a time already past, or one a plan can’t keep, is not sent', async () => {
  const t = await startPage('2026-12-27T15:00:00-07:00');
  const go = time => t.page.evaluate(x => { state.picked = [{ own: true, title: 'Bowling' }]; state.time = x; return send(); }, time);
  await go('09:00'); await go('03:00');
  assert.match(t.alerts[0], /9am has passed today/);
  assert.match(t.alerts[1], /5am to 2am/);
  assert.equal(t.calls.includes('create_poll_parts'), false);
  await go('19:00');
  assert.equal(t.calls.includes('create_poll_parts'), true);
  await t.close();
});

test('a first vote goes to the place tapped, not what has its number after the name is typed', async () => {
  const [a, b, c] = [opt({ part: 0 }), opt({ part: 0 }), opt({ part: 0 })];
  const parts = [{ name: 'Dinner', time: '19:00' }];
  const t = await openPlan(makePoll({ parts, options: [a, b, c] }), {});
  await t.page.click('.opt[data-i="1"]');
  await t.page.waitForSelector('#askname-in');
  t.state.poll = { ...t.state.poll, options: [b, c], counts: [0, 0] }; // the first place is taken out meanwhile
  await t.page.evaluate(() => load());
  await t.page.waitForFunction(() => poll.options.length === 2);
  await t.page.fill('#askname-in', 'Sam');
  await t.page.click('#askname-ok');
  await t.page.waitForTimeout(500);
  assert.equal(t.calls('toggle_vote').length, 0);
  assert.match(t.state.dialogs.map(d => d.message || d).join(), /plan just changed/);
  await t.context.close();
});

test('HQ: what’s typed on one ticket stays when the list is redrawn', async () => {
  const s = src('hq.html');
  const fn = s.slice(s.indexOf('function keepTyped('), s.indexOf('function renderInbox()'));
  const context = await (await getBrowser()).newContext();
  const page = await context.newPage();
  await page.setContent('<div id="v"></div>');
  const out = await page.evaluate(code => {
    const html = '<textarea id="treply-1">draft</textarea><textarea id="treply-2">other</textarea><form data-form="flyer" data-code="x"><input name="title"><input type="checkbox" name="day" value="3"></form><form data-form="add"><input name="title"></form>';
    window.$ = id => document.getElementById(id);
    $('v').innerHTML = html;
    const keep = new Function('$', `${code}; return keepTyped;`)(window.$);
    $('treply-1').value = 'My reply'; const f = document.querySelectorAll('form'); f[0].title.value = 'x'; f[0].elements.title.value = 'Show'; f[0].elements.day.checked = true; f[1].elements.title.value = 'gone';
    keep('v', () => { $('v').innerHTML = html; });
    const g = document.querySelectorAll('form');
    return [$('treply-1').value, $('treply-2').value, g[0].elements.title.value, g[0].elements.day.checked, g[1].elements.title.value];
  }, fn);
  assert.deepEqual(out, ['My reply', 'other', 'Show', true, '']);
  await context.close();
});

test('pages say what is true: no catering fee at launch, and owners edit their own details', () => {
  assert.doesNotMatch(src('catering.html'), /10%|at least \$5/);
  assert.doesNotMatch(src('for-business.html'), /tell us if your hours/);
});
