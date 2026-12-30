// Newsletters (newsletter.html): ?n=CODE shows one newsletter and its issues,
// with links made safe and tappable; no code shows the directory, with search
// and topics. Every request is answered here.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { getBrowser, closeBrowser, SUPA_HOST, VOTER } from './helpers.mjs';

after(closeBrowser);
const URL_ = pathToFileURL(resolve(dirname(fileURLToPath(import.meta.url)), '../newsletter.html')).href;
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const CREW = {
  code: 'crew123456', name: 'The Monday Crew', about: 'Plans for the month', emoji: '🍕', topic: 'friends', cadence: 'Weekly', subscribers: 7, issues: 2, by: 'Sam',
  issues_list: [
    { id: 3, title: 'Week 6: tacos', body: 'RSVP at https://example.com/plan. Bring a side.\n<img src=x onerror="window.__xss=1"> javascript:alert(1)', at: '2026-12-18T19:00:00Z', by: 'Jade' },
    { id: 2, title: 'Photos', body: 'In the album: www.example.org/album', at: '2026-12-11T19:00:00Z', by: 'Sam' },
  ],
  me: { subscribed: false, owner: false, can_write: false },
};
const DIR = [
  { code: 'ultimate01', name: 'SLC Ultimate Dispatch', topic: 'sports', subscribers: 214, group: { name: 'SLC Ultimate', emoji: '🥏' }, latest: { title: 'Winter league signups' } },
  { code: 'sugarhouse', name: 'Sugar House Weekly', topic: 'neighborhood', subscribers: 96, about: 'What’s on this weekend' },
];

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile';
async function open(query = '', over = {}, ua = null) {
  const b = await getBrowser();
  const context = await b.newContext({ viewport: { width: 390, height: 900 }, ...(ua ? { userAgent: ua } : {}) });
  const page = await context.newPage();
  const state = { calls: [], errors: [] };
  page.on('pageerror', e => state.errors.push(String(e)));
  page.on('dialog', d => d.accept());
  await context.addInitScript(k => { try { localStorage.setItem('nearby.voter', k); } catch {} }, VOTER);
  const handlers = {
    get_newsletter: () => CREW,
    newsletters_directory: b => DIR.filter(n => (!b.p_topic || n.topic === b.p_topic) && (!b.p_q || n.name.toLowerCase().includes(b.p_q.toLowerCase()))),
    report_newsletter: () => null,
    ...over,
  };
  await context.route('**/*', async route => {
    const req = route.request(), u = new URL(req.url());
    if (u.protocol === 'file:' || u.protocol === 'data:') return route.continue();
    if (u.hostname !== SUPA_HOST) return route.abort();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const fn = u.pathname.split('/').pop(); let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch {}
    state.calls.push({ fn, body });
    const h = handlers[fn];
    let res;
    try { res = h ? await h(body) : undefined; } catch { return route.abort(); } // a handler that throws: the connection fails
    return route.fulfill({ status: h ? 200 : 404, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(res ?? null) });
  });
  await page.goto(URL_ + query);
  return { page, state, context };
}

test('a newsletter shows its issues, with safe links and a way into the app', async () => {
  const { page, state, context } = await open('?n=CREW123456', {}, IPHONE);
  await page.getByRole('heading', { name: 'The Monday Crew' }).waitFor();
  assert.equal(await page.title(), 'The Monday Crew · PowHour');
  assert.deepEqual(state.calls.find(c => c.fn === 'get_newsletter').body, { p_code: 'crew123456', p_key: VOTER });
  assert.match(await page.textContent('.cover'), /Friends · Weekly · 7 subscribers · by Sam/);
  assert.equal(await page.getAttribute('a[href^="nearby://"]', 'href'), 'nearby://newsletter/crew123456');
  // The newest issue is open; its link works and stops before the full stop.
  const link = page.locator('.issue[open] .body a');
  assert.equal(await link.count(), 1);
  assert.equal(await link.getAttribute('href'), 'https://example.com/plan');
  assert.equal(await link.getAttribute('rel'), 'noopener nofollow ugc');
  // HTML in an issue is shown as text, and javascript: isn't a link.
  assert.match(await page.textContent('.issue[open] .body'), /<img src=x/);
  assert.equal(await page.evaluate(() => window.__xss), undefined);
  // The older issue opens, with its www. link.
  await page.click('text=Photos');
  assert.equal(await page.getAttribute('.issue:nth-child(2) .body a', 'href'), 'https://www.example.org/album');
  // Reporting an issue.
  await page.locator('[data-report="3"]').click();
  await page.getByText('Reported. Thanks.').waitFor();
  assert.deepEqual(state.calls.find(c => c.fn === 'report_newsletter').body, { p_code: 'crew123456', p_key: VOTER, p_issue_id: 3, p_reason: 'web' });
  assert.deepEqual(state.errors, []);
  await context.close();
});

test('on Android, subscribing goes to Google Play, never the App Store', async () => {
  const { page, state, context } = await open('?n=crew123456', {}, ANDROID);
  await page.getByRole('heading', { name: 'The Monday Crew' }).waitFor();
  assert.match(await page.getAttribute('.cover a.btn', 'href'), /^https:\/\/play\.google\.com\/store\/apps\/details\?id=com\.nearbyutah\.app$/);
  assert.equal(await page.locator('a[href*="apps.apple.com"]').count(), 0);
  assert.deepEqual(state.errors, []);
  await context.close();
});

test('a connection problem offers to try again instead of saying the newsletter is gone', async () => {
  let fail = true;
  const { page, context } = await open('?n=crew123456', { get_newsletter: () => { if (fail) throw new Error('offline'); return CREW; } });
  await page.getByText('Couldn’t load this newsletter').waitFor();
  fail = false;
  await page.click('#retry');
  await page.getByRole('heading', { name: 'The Monday Crew' }).waitFor();
  await context.close();
});

test('a newsletter that is gone says so', async () => {
  const { page, context } = await open('?n=gone123456', { get_newsletter: () => null });
  await page.getByText('This newsletter isn’t available').waitFor();
  assert.equal(await page.getAttribute('a.btn', 'href'), 'newsletter.html');
  await context.close();
});

test('the directory lists public newsletters, with search and topics', async () => {
  const { page, state, context } = await open('');
  await page.getByText('SLC Ultimate Dispatch').waitFor();
  assert.equal(await page.locator('#list a.row').count(), 2);
  assert.equal(await page.getAttribute('#list a.row >> nth=0', 'href'), 'newsletter.html?n=ultimate01');
  assert.match(await page.textContent('#list'), /🥏 SLC Ultimate · 214 subscribers/);
  await page.getByRole('button', { name: '🏘️ Neighborhood' }).click();
  await page.waitForFunction(() => document.querySelectorAll('#list a.row').length === 1);
  assert.equal(state.calls.filter(c => c.fn === 'newsletters_directory').at(-1).body.p_topic, 'neighborhood');
  await page.getByRole('button', { name: 'Everything' }).click();
  await page.fill('#q', 'zzz');
  await page.getByText('Nothing matches yet.', { exact: false }).waitFor();
  assert.equal(state.calls.filter(c => c.fn === 'newsletters_directory').at(-1).body.p_q, 'zzz');
  assert.deepEqual(state.errors, []);
  await context.close();
});

test('get it by email: signs up, says to check the inbox, and explains errors', async () => {
  let n = 0;
  const { page, state, context } = await open('?n=crew123456', {
    subscribe_newsletter_email: () => (n++ === 0 ? { status: 'check_email' } : { status: 'active' }),
  });
  await page.getByRole('heading', { name: 'The Monday Crew' }).waitFor();
  await page.fill('#mailin', 'nope');
  await page.click('#mailform button');
  assert.match(await page.textContent('#mailmsg'), /doesn’t look like an email/);
  assert.equal(state.calls.filter(c => c.fn === 'subscribe_newsletter_email').length, 0);
  await page.fill('#mailin', 'ann@example.com');
  await page.click('#mailform button');
  await page.getByText('Check ann@example.com for a confirmation email').waitFor();
  assert.deepEqual(state.calls.find(c => c.fn === 'subscribe_newsletter_email').body, { p_code: 'crew123456', p_email: 'ann@example.com', p_name: null });
  await page.fill('#mailin', 'ann@example.com');
  await page.click('#mailform button');
  await page.getByText('You’re already on the email list').waitFor();
  assert.deepEqual(state.errors, []);
  await context.close();
});

test('the confirm and unsubscribe links from the emails work, then show the newsletter', async () => {
  const TOK = 'a'.repeat(64);
  const { page, state, context } = await open(`?n=crew123456&confirm=${TOK}`, {
    'newsletter-email': b => (b.confirm_token ? { status: 'active', newsletter: 'The Monday Crew', code: 'crew123456' } : { newsletter: 'The Monday Crew', code: 'crew123456' }),
  });
  await page.getByText('You’re on the list').waitFor();
  assert.deepEqual(state.calls.find(c => c.fn === 'newsletter-email').body, { confirm_token: TOK });
  await page.getByRole('heading', { name: 'The Monday Crew' }).waitFor();
  assert.ok(!page.url().includes('confirm='), 'the token leaves the address bar');
  await context.close();
  const u = await open(`?n=crew123456&unsub=${TOK}`, { 'newsletter-email': () => ({ newsletter: 'The Monday Crew', code: 'crew123456' }) });
  await u.page.getByText('You’re unsubscribed').waitFor();
  assert.deepEqual(u.state.calls.find(c => c.fn === 'newsletter-email').body, { unsubscribe_token: TOK });
  await u.context.close();
  // A made-up token isn't sent anywhere.
  const bad = await open('?n=crew123456&unsub=<script>');
  await bad.page.getByRole('heading', { name: 'The Monday Crew' }).waitFor();
  assert.equal(bad.state.calls.filter(c => c.fn === 'newsletter-email').length, 0);
  await bad.context.close();
});

test('a newsletter with no issues yet says it can come by email as well as in the app', async () => {
  const { page, context } = await open('?n=crew123456', { get_newsletter: () => ({ ...CREW, issues: 0, issues_list: [] }) });
  await page.getByRole('heading', { name: 'The Monday Crew' }).waitFor();
  assert.equal((await page.textContent('.empty')).trim(), 'No issues yet. Subscribe in the app or by email above to get the first one.');
  await context.close();
});
