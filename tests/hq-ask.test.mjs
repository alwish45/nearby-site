// HQ tools › Ask Restaurants in a real browser, with a stand-in for the
// database, and the For cities page.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getBrowser, closeBrowser } from './helpers.mjs';

after(closeBrowser);
const at = f => new URL(`../${f}`, import.meta.url);
const STUB = `window.calls = [];
const rows = [{ id: 'b1', name: 'Taco <b>Spot</b>', city: 'Murray', phone: '801', waiting: 2,
  link: { opened_at: null, expires_at: '2027-01-20T00:00:00Z' }, answers: [{ id: 7, answer: 'ended', title: 'Taco Tuesday', note: 'we stopped', handled: false }] }];
const chain = new Proxy(function () {}, { get: (t, k) => (k === 'then' ? r => r({ data: [], error: null, count: 0 }) : chain), apply: () => chain });
window.supabase = { createClient: () => ({ from: () => chain, auth: { getSession: async () => ({ data: { session: { user: { email: 'hq@example.com' } } } }) },
  rpc: async (n, a) => { calls.push([n, a]); return { error: null, data: n === 'is_admin' ? true : n === 'hq_confirm_places' ? rows : n === 'hq_confirm_link' ? 'a'.repeat(24) : true }; } }) };`;

test('Ask Restaurants lists places, copies a message and marks an answer done', async () => {
  const page = await (await getBrowser()).newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route(/^https?:/, r => (r.request().resourceType() === 'script' ? r.fulfill({ contentType: 'text/javascript', body: STUB }) : r.fulfill({ status: 200, body: '' })));
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { window.copied = t; } } }));
  // The page pins its script by hash, so the stand-in needs that taken off.
  await page.route(/hq-tools\.html$/, r => r.fulfill({ contentType: 'text/html', body: readFileSync(at('hq-tools.html'), 'utf8').replace(/ integrity="[^"]+" crossorigin="anonymous"/, '') }));
  await page.goto(at('hq-tools.html').href);
  await page.getByRole('button', { name: /Ask Restaurants/ }).click();
  const box = page.locator('#ask-table');
  await box.getByText('Taco <b>Spot</b>').waitFor(); // shown as text, never run as HTML
  assert.match(await box.innerText(), /2 waiting for review[\s\S]*not opened yet[\s\S]*Ended: Taco Tuesday “we stopped”/);
  await box.getByRole('button', { name: 'Copy message' }).click();
  await page.waitForFunction(() => window.copied);
  assert.match(await page.evaluate(() => window.copied), /still right\?.*confirm\.html#k=a{24}$/);
  await box.getByRole('button', { name: 'Done' }).click();
  await page.waitForFunction(() => window.calls.some(c => c[0] === 'hq_confirm_handled' && c[1].p_answer === 7));
  await box.getByRole('button', { name: 'Turn off link' }).click();
  await page.waitForFunction(() => window.calls.some(c => c[0] === 'hq_confirm_revoke' && c[1].p_business === 'b1'));
  assert.deepEqual(errors, []);
  await page.close();
});

test('For cities: fits a phone, and its links go to pages that exist', async () => {
  const page = await (await getBrowser()).newPage({ viewport: { width: 360, height: 740 } });
  await page.goto(at('cities.html').href);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const links = await page.$$eval('a[href]', as => as.map(a => a.getAttribute('href')).filter(h => !/^(mailto|https):/.test(h)));
  for (const l of links) readFileSync(at(l));
  assert.match(readFileSync(at('index.html'), 'utf8'), /href="cities\.html"/);
  await page.close();
});
