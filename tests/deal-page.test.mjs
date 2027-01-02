// The shared deal page (deal.html): what a friend sees from a shared deal link.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { getBrowser, closeBrowser, SUPA_HOST } from './helpers.mjs';

after(closeBrowser);
const URL_ = pathToFileURL(resolve(dirname(fileURLToPath(import.meta.url)), '../deal.html')).href;
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const ID = 'dd489063-864c-49ac-9969-b22d3e39994f';

function deal(over = {}) {
  return { id: ID, title: 'Trivia Wednesday 8pm', description: 'Teams up to 6. Prizes for the top 3.', price_info: 'Free', image_url: null, source_url: null,
    deal_type: 'recurring', recurring_days: [3], valid_from: null, valid_until: null, start_time: '20:00:00', end_time: '23:00:00', is_active: true,
    businesses: { name: 'Quarters', category: 'bar', address: '5 E 400 S', city: 'Salt Lake City', phone: '(801) 555-0100', website: 'https://example.com', menu_url: null },
    ...over };
}

async function open(rows, { id = ID, ua = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile' } = {}) {
  const b = await getBrowser();
  const context = await b.newContext({ timezoneId: 'America/Denver', viewport: { width: 390, height: 900 }, userAgent: ua });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.clock.setFixedTime(new Date('2026-11-26T12:00:00-07:00'));
  await context.route('**/*', async route => {
    const u = new URL(route.request().url());
    if (u.protocol === 'file:') return route.continue();
    if (u.hostname !== SUPA_HOST) return route.abort();
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(rows) });
  });
  await page.goto(`${URL_}?d=${id}`);
  await page.waitForFunction(() => !/Loading/.test(document.querySelector('#app').textContent));
  const text = await page.locator('main').innerText();
  const openVisible = await page.locator('#openapp').isVisible();
  const links = await page.$$eval('#app a', as => as.map(a => [a.textContent.trim(), a.getAttribute('href')]));
  await context.close();
  return { text, errors, openVisible, links };
}

test('shows the deal, the place, when it is on, and what to do next', async () => {
  const { text, errors, openVisible, links } = await open([deal()]);
  assert.deepEqual(errors, []);
  assert.match(text, /Trivia Wednesday 8pm/);
  assert.match(text, /Quarters/);
  assert.match(text, /Wed · 8pm–11pm/);
  assert.match(text, /Free/);
  assert.match(text, /Open in Google Maps/);
  assert.match(text, /Send to a friend/);
  assert.match(text, /Plan Wednesday at Quarters/);
  // Add to calendar: the ics edge function, for this deal.
  assert.deepEqual(links.filter(([t]) => /calendar/.test(t)).map(([, h]) => h), [`https://vieoqoczhqbcxpflyjcp.supabase.co/functions/v1/ics?deal=${ID}`]);
  // PowHour is on Google Play: people who have the app can open it there, and nothing says it's coming.
  assert.equal(openVisible, true);
  assert.doesNotMatch(text, /Coming soon to Android/);
});

test('on an iPhone, people who have the app can open it there (a small link, not the main button)', async () => {
  const { openVisible, links } = await open([deal()], { ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148' });
  assert.ok(openVisible);
  assert.deepEqual(links.filter(([t]) => /Open in the PowHour app/.test(t)).map(([, h]) => h), [`nearby://deal/${ID}`]);
});

test('a one-day event shows its date; an every-day offer says so', async () => {
  let r = await open([deal({ deal_type: 'one_time', recurring_days: [], valid_from: '2026-12-05', valid_until: '2026-12-05', start_time: '19:00:00', end_time: null })]);
  assert.match(r.text, /Sat, Dec 5 · 7pm/);
  r = await open([deal({ deal_type: 'always_on', recurring_days: [], start_time: null, end_time: null })]);
  assert.match(r.text, /Every day/);
});

test('an ended or missing deal says so, with no Open in app button', async () => {
  let r = await open([deal({ valid_until: '2026-11-01' })]);
  assert.match(r.text, /This one has ended/);
  r = await open([]);
  assert.match(r.text, /couldn’t find that deal/);
  assert.equal(r.openVisible, false);
  r = await open([], { id: 'nope' });
  assert.match(r.text, /link looks incomplete/);
});

test('text from the database is shown as text, not HTML', async () => {
  const { text, errors } = await open([deal({ title: '<img src=x onerror="window.x=1">Wings' })]);
  assert.deepEqual(errors, []);
  assert.match(text, /<img src=x/);
});

test('website and menu links are http(s) only', async () => {
  const biz = over => deal({ businesses: { ...deal().businesses, ...over } });
  let r = await open([biz({ website: 'javascript:alert(1)', menu_url: 'data:text/html,<b>x</b>' })]);
  assert.ok(!r.links.some(([, h]) => /^(javascript|data):/i.test(h || '')), JSON.stringify(r.links));
  assert.ok(!/Website|Menu/.test(r.text));
  r = await open([biz({ website: 'quarters.bar', menu_url: 'http://quarters.bar/menu' })]);
  assert.deepEqual(r.links.filter(([t]) => /Website|Menu/.test(t)).map(([, h]) => h), ['http://quarters.bar/menu', 'https://quarters.bar']);
  assert.deepEqual(r.errors, []);
});

test('the address has its town once', async () => {
  const at = async b => (await open([deal({ businesses: { ...deal().businesses, ...b } })])).text;
  assert.match(await at({ address: '520 26th St, Ogden, UT', city: 'Ogden' }), /520 26th St, Ogden, UT\n/);
  assert.match(await at({ address: '2371 Kiesel Ave', city: 'Ogden' }), /2371 Kiesel Ave, Ogden\n/);
});

test('a listing PowHour made says so, and that it is not affiliated with the place; a business\'s own post does not', async () => {
  let r = await open([deal({ business_id: 'b1', source: 'admin_entered' })]);
  assert.deepEqual(r.errors, []);
  assert.match(r.text, /PowHour lists this from public information and isn’t affiliated with Quarters\. Check with them before you go\./);
  assert.match(r.text, /Wrong info, or want it removed\? Tell us/);
  r = await open([deal({ business_id: 'b1', source: 'business_posted' })]);
  assert.doesNotMatch(r.text, /isn’t affiliated/);
  const d = deal({ business_id: 'b1', source: 'admin_entered' });
  d.businesses.claimed = true;
  r = await open([d]);
  assert.doesNotMatch(r.text, /isn’t affiliated/);
  assert.match(r.text, /want it removed\? Tell us/);
  assert.match(r.text, /✓ Managed by the business/);
  d.businesses.claimed = false;
  assert.doesNotMatch((await open([d])).text, /Managed by the business/);
});
