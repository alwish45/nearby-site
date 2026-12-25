// confirm.html: a restaurant checks its own listings from a private link.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { openPage } from './site.mjs';
import { closeBrowser } from './helpers.mjs';
after(closeBrowser);

const K = 'a1b2c3d4e5f6a1b2c3d4e5f6';
const place = () => ({ id: '00000000-0000-0000-0000-000000000001', name: 'Test <b>Cafe</b>', city: 'Salt Lake City', claimed: false, deals: [
  { id: 'd1', title: 'Taco Tuesday', price_info: '$3 tacos', deal_type: 'recurring', recurring_days: [2], start_time: '16:00:00', end_time: '20:00:00', live: true, answer: null },
  { id: 'd2', title: 'Sunday brunch', deal_type: 'recurring', recurring_days: [0], live: false, answer: null },
] });
const open = (handlers = {}, hash = `#k=${K}`) => openPage(`confirm.html${hash}`, { handlers: { confirm_page: place, confirm_answer: () => ({ ok: true, live: true }), ...handlers } });

test('opening the page only reads; yes sends one answer and can be changed', async () => {
  const p = await open();
  await p.page.waitForSelector('.card h3');
  assert.equal(p.calls('confirm_answer').length, 0);
  assert.match(await p.page.textContent('h1'), /Test <b>Cafe<\/b>: is this still right\?/);
  assert.match(await p.page.textContent('[data-id=d1] .when'), /Tue · 4pm to 8pm/);
  assert.match(await p.page.textContent('[data-id=d2]'), /Not showing yet/);
  assert.equal(await p.page.getAttribute('meta[name=robots]', 'content'), 'noindex, nofollow');
  await p.page.click('[data-id=d2] [data-do=yes]');
  await p.page.waitForSelector('[data-id=d2] .done');
  assert.deepEqual(p.calls('confirm_answer')[0].body, { p_token: K, p_deal: 'd2', p_answer: 'yes', p_fix: {} });
  await p.page.click('[data-id=d2] [data-do=undo]');
  await p.page.click('[data-id=d2] [data-do=ended]');
  await p.page.waitForFunction(() => /Taken down/.test(document.querySelector('[data-id=d2]').textContent));
  assert.ok(await p.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.close();
});

test('a fix sends only what changed, and an untouched form asks for something', async () => {
  const p = await open();
  await p.page.click('[data-id=d1] [data-do=fix]');
  await p.page.click('[data-id=d1] [type=submit]');
  assert.match(await p.page.textContent('[data-id=d1] .err'), /Change something/);
  await p.page.click('[data-id=d1] .days label:nth-child(4)');
  await p.page.fill('[data-id=d1] [name=price]', '$4 tacos');
  await p.page.click('[data-id=d1] [type=submit]');
  await p.page.waitForSelector('[data-id=d1] .done');
  assert.deepEqual(p.calls('confirm_answer')[0].body.p_fix, { recurring_days: [2, 3], price_info: '$4 tacos' });
  await p.close();
});

test('a missed special is sent, and a refusal is shown without losing the text', async () => {
  let ok = false;
  const p = await open({ confirm_answer: () => (ok ? { ok: true } : { __status: 400, __body: { code: 'P0001', message: 'That\'s a lot of changes for one day.' } }) });
  await p.page.fill('#new-note', 'Trivia Thursdays 7pm');
  await p.page.click('#new [type=submit]');
  await p.page.waitForSelector('#new .err');
  assert.match(await p.page.textContent('#new .err'), /a lot of changes/);
  assert.equal(await p.page.inputValue('#new-note'), 'Trivia Thursdays 7pm');
  ok = true;
  await p.page.click('#new [type=submit]');
  await p.page.waitForSelector('#new .done');
  assert.equal(p.calls('confirm_answer')[1].body.p_answer, 'new');
  await p.close();
});

test('incomplete, expired and failed links say so', async () => {
  let p = await open({}, '');
  assert.match(await p.page.textContent('h1'), /looks incomplete/); assert.equal(p.state.calls.length, 0); await p.close();
  p = await open({ confirm_page: () => null });
  await p.page.waitForFunction(() => /expired/.test(document.body.textContent)); await p.close();
  p = await open({ confirm_page: () => ({ __status: 500, __body: { message: 'secret detail' } }) });
  await p.page.waitForSelector('[data-do=retry]');
  assert.doesNotMatch(await p.page.textContent('main'), /secret detail/); await p.close();
});
