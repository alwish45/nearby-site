// The local guide (guide.html): sources by topic and area, search, safe
// links, and suggesting a source. Every request is answered here.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { getBrowser, closeBrowser, SUPA_HOST, VOTER } from './helpers.mjs';

after(closeBrowser);
const URL_ = pathToFileURL(resolve(dirname(fileURLToPath(import.meta.url)), '../guide.html')).href;
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const SOURCES = [
  { id: 1, name: 'The Daily Paper', url: 'https://dailypaper.example.com/', host: 'dailypaper.example.com', area: 'Salt Lake', category: 'news', kind: 'newspaper', about: 'Local news every day' },
  { id: 2, name: 'Ogden Eats', url: 'https://ogdeneats.example.com/', host: 'ogdeneats.example.com', area: 'Ogden', category: 'food', kind: 'blog', about: 'Where to eat in Ogden' },
  { id: 3, name: 'Road Report', url: 'https://roads.example.gov/', host: 'roads.example.gov', area: 'Statewide', category: 'weather_safety', kind: 'official', about: 'Traffic and road conditions' },
  { id: 4, name: 'Bad <b>Link</b>', url: 'javascript:alert(1)', host: 'x', area: 'Salt Lake', category: 'news', kind: null, about: null },
];

async function open(over = {}) {
  const b = await getBrowser();
  const context = await b.newContext({ viewport: { width: 390, height: 900 } });
  const page = await context.newPage();
  const state = { calls: [], errors: [] };
  page.on('pageerror', e => state.errors.push(String(e)));
  await context.addInitScript(k => { try { localStorage.setItem('nearby.voter', k); } catch {} }, VOTER);
  const handlers = { local_sources: () => SOURCES, suggest_local_source: () => ({ ok: true, already: false, status: 'pending' }), ...over };
  await context.route('**/*', async route => {
    const req = route.request(), u = new URL(req.url());
    if (u.protocol === 'file:' || u.protocol === 'data:') return route.continue();
    if (u.hostname !== SUPA_HOST) return route.abort();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const fn = u.pathname.split('/').pop(); let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch {}
    state.calls.push({ fn, body });
    const h = handlers[fn];
    const res = h ? await h(body) : undefined;
    if (res && res.__status) return route.fulfill({ status: res.__status, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(res.__body) });
    return route.fulfill({ status: h ? 200 : 404, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(res ?? null) });
  });
  await page.goto(URL_);
  return { page, state, context };
}

test('sources show by topic, filter by area, topic and search, with only https links', async () => {
  const { page, state, context } = await open();
  await page.getByText('The Daily Paper').waitFor();
  assert.deepEqual(await page.locator('#list h2').allTextContents(), ['🗞️ News', '🍴 Food & drink', '⚠️ Weather, roads & safety']);
  assert.equal(await page.getAttribute('a.src:has-text("The Daily Paper")', 'href'), 'https://dailypaper.example.com/');
  assert.equal(await page.getAttribute('a.src:has-text("The Daily Paper")', 'rel'), 'noopener');
  // HTML in a name is text, and a non-https link isn't a link.
  assert.equal(await page.locator('a.src:has-text("Bad <b>Link</b>")').getAttribute('href'), null);
  // Ogden shows Ogden and statewide sources.
  await page.getByRole('button', { name: 'Ogden', exact: true }).click();
  assert.deepEqual(await page.locator('a.src b').allTextContents(), ['Ogden Eats', 'Road Report']);
  await page.getByRole('button', { name: '📍 Everywhere' }).click();
  await page.fill('#q', 'traffic');
  await page.waitForFunction(() => document.querySelectorAll('a.src').length === 1);
  assert.equal(await page.textContent('a.src b'), 'Road Report');
  await page.fill('#q', 'zzzz');
  await page.getByText('Nothing matches.', { exact: false }).waitFor();
  assert.deepEqual(state.errors, []);
  await context.close();
});

test('anyone can suggest a source; the form checks it first', async () => {
  const { page, state, context } = await open();
  await page.getByText('The Daily Paper').waitFor();
  await page.fill('#s-name', 'Avenues Gazette');
  await page.fill('#s-url', 'not a site');
  await page.click('#s-send');
  await page.getByText('Add the website, like example.com.').waitFor();
  assert.equal(await page.inputValue('#s-name'), 'Avenues Gazette');
  await page.fill('#s-url', 'avenuesgazette.com');
  await page.selectOption('#s-cat', 'neighborhood');
  await page.fill('#s-contact', 'editor@example.com');
  await page.click('#s-send');
  await page.getByText('Thanks! We’ll take a quick look and add it.').waitFor();
  assert.deepEqual(state.calls.find(c => c.fn === 'suggest_local_source').body, { p_key: VOTER, p_details: {
    name: 'Avenues Gazette', url: 'avenuesgazette.com', category: 'neighborhood', area: 'Salt Lake', about: null, contact: 'editor@example.com' } });
  await context.close();
});

test('a limit from the server is shown as it says', async () => {
  const { page, context } = await open({ suggest_local_source: () => ({ __status: 400, __body: { code: 'P0001', message: 'that\'s plenty of suggestions for today' } }) });
  await page.getByText('The Daily Paper').waitFor();
  await page.fill('#s-name', 'Another One');
  await page.fill('#s-url', 'another.example.com');
  await page.click('#s-send');
  await page.getByText('That\'s plenty of suggestions for today.').waitFor();
  await context.close();
});
