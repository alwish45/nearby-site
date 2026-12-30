// Link previews for when powhour.com runs on Cloudflare Pages
// (functions/_middleware.js, DEPLOY_PREVIEWS.md): which links get one, what
// they say, and that the page served still works.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { routeOf, PREVIEW, injectMeta, swapAddress, onRequest } from '../functions/_middleware.js';
import { getBrowser, closeBrowser, SUPA_HOST, makePoll, opt } from './helpers.mjs';

after(closeBrowser);
const here = dirname(fileURLToPath(import.meta.url));
const read = f => readFileSync(resolve(here, '..', f), 'utf8');
const ID = '0b9d8f5e-1111-4a2b-9c3d-123456789abc';

test('short and long links to plans, events, groups, deals and newsletters get a preview; nothing else does', () => {
  assert.deepEqual(routeOf('https://powhour.com/p/K7M2X9QA4RTD'), { kind: 'plan', code: 'k7m2x9qa4rtd', page: 'vote', short: true });
  assert.deepEqual(routeOf('https://powhour.com/vote.html?p=k7m2x9qa4rtd'), { kind: 'plan', code: 'k7m2x9qa4rtd', page: 'vote', short: false });
  assert.deepEqual(routeOf('https://powhour.com/vote?p=k7m2x9qa4rtd'), { kind: 'plan', code: 'k7m2x9qa4rtd', page: 'vote', short: false });
  assert.equal(routeOf('https://powhour.com/e/ev12345/').kind, 'event');
  assert.equal(routeOf('https://powhour.com/group.html?c=grp2345678&org=abcdefgh12').kind, 'group');
  assert.equal(routeOf(`https://powhour.com/d/${ID}`).kind, 'deal');
  assert.equal(routeOf('https://powhour.com/n/news234567').kind, 'newsletter');
  for (const u of ['https://powhour.com/', 'https://powhour.com/start', 'https://powhour.com/p/bad!code', 'https://powhour.com/d/notauuid',
    'https://powhour.com/vote.html', 'https://powhour.com/group.html', 'https://powhour.com/img/share.png', 'https://powhour.com/p/abc/extra']) {
    assert.equal(routeOf(u), null, u);
  }
});

test('a plan’s preview never carries an address', () => {
  const p = PREVIEW.plan(makePoll({ title: 'Party', options: [{ title: 'Hot tub party', business: 'Sam’s place', own: true, address: '123 Example Lane, Draper', address_private: false }] }));
  assert.match(p.description, /Hot tub party/);
  assert.doesNotMatch(JSON.stringify(p), /Example Lane/);
});

test('a plan’s preview says when, where and how many are going', () => {
  const parts = [{ name: 'Dinner', time: '19:00' }, { name: 'Show', time: '21:00' }];
  const options = [opt({ business: 'Red Iguana', part: 0 }), opt({ business: 'Pago', part: 0 }), opt({ business: 'Kilby Court', part: 1 })];
  let p = PREVIEW.plan(makePoll({ title: 'Friday crew', plan_day: '2026-12-26', parts, options, rsvp: { in: ['Sam', 'Jo', 'Lee', 'Kai'], maybe: [], out: [] } }));
  assert.equal(p.title, 'Friday crew 🗳️');
  assert.equal(p.description, 'Sat, Dec 26 · 7pm · Red Iguana or Pago, then Kilby Court · 4 going. Tap to vote and say if you’re in, no app needed.');
  // Set: the picked places, in order.
  p = PREVIEW.plan(makePoll({ title: 'Friday crew', plan_day: '2026-12-26', parts, options, final: { parts: [0, 2] }, rsvp: { in: ['Sam'], maybe: [], out: [] } }));
  assert.equal(p.title, 'Friday crew ✅');
  assert.match(p.description, /^Sat, Dec 26 · 7pm · Red Iguana, then Kilby Court · 1 going\. It’s final\./);
  // One place: an invite. Nothing to say yet: just the ask.
  p = PREVIEW.plan(makePoll({ title: 'Tacos?', plan_day: null, options: [opt({ business: 'Taco Spot' })] }));
  assert.equal(p.title, 'Tacos? 🙌');
  assert.equal(p.description, 'Taco Spot. Tap to say if you’re in, no app needed.');
});

test('an event’s preview never shows a private address, and names no guests', () => {
  const ev = { title: 'Sam turns 30', cancelled: false, heads: { heads: 5 }, guests: [{ name: 'Pat' }],
    event: { kind: 'birthday', date: '2026-12-27', start: '19:00', place: { title: 'My place' }, address_hidden: true } };
  const p = PREVIEW.event(ev);
  assert.equal(p.title, 'You’re invited: Sam turns 30 🎂');
  assert.equal(p.description, 'Sun, Dec 27 · 7pm · My place · 5 going. Tap Going, Maybe or Can’t go. No app needed.');
  assert.doesNotMatch(p.description, /Pat/);
  assert.match(PREVIEW.event({ ...ev, cancelled: true }).title, /^Cancelled: /);
});

test('group, deal and newsletter previews', () => {
  assert.deepEqual(PREVIEW.group({ name: 'Wasatch Run Club', emoji: '🏃', schedule: 'Tuesdays 6pm, Liberty Park', area: 'Sugar House', members: 31, events: [{ date: '2026-12-22', start: '18:00' }] }), {
    title: 'Join Wasatch Run Club 🏃',
    description: 'Tuesdays 6pm, Liberty Park · Sugar House · 31 members · Next: Tue, Dec 22 6pm. Join free from the link, no app or account needed.',
    image: 'img/share-group.png',
  });
  const d = PREVIEW.deal({ title: 'Trivia', price_info: 'Free', deal_type: 'recurring', recurring_days: [3], start_time: '20:00:00', end_time: '23:00:00', businesses: { name: 'Quarters', city: 'Salt Lake City' }, image_url: 'javascript:x' });
  assert.equal(d.title, 'Trivia at Quarters 👀');
  assert.match(d.description, /^Wed · 8pm–11pm · Free · Salt Lake City\. /);
  assert.equal(d.image, 'img/share-deal.png');
  const n = PREVIEW.newsletter({ name: 'Monday Crew', emoji: '🍕', about: 'Plans for the month', issues_list: [{ title: 'Week 6: tacos' }] });
  assert.equal(n.title, '🍕 Monday Crew');
  assert.equal(n.description, 'Latest: “Week 6: tacos”. Plans for the month Read it free, no app needed.');
});

test('the preview replaces the page’s generic tags, escaped', () => {
  const html = injectMeta(read('vote.html'), { title: 'Sam’s <b>"plan"</b>', description: 'A & B', image: 'https://powhour.com/img/share-plan.png', url: 'https://powhour.com/p/abc12' });
  assert.match(html, /<title>Sam’s &lt;b&gt;&quot;plan&quot;&lt;\/b&gt;<\/title>/);
  assert.match(html, /<meta property="og:title" content="Sam’s &lt;b&gt;&quot;plan&quot;&lt;\/b&gt;">/);
  assert.match(html, /<meta property="og:description" content="A &amp; B">/);
  assert.match(html, /<meta name="description" content="A &amp; B">/);
  assert.match(html, /<meta property="og:url" content="https:\/\/powhour.com\/p\/abc12">/);
  assert.equal((html.match(/property="og:title"/g) || []).length, 1);
  assert.match(swapAddress(html, '/vote.html?p=abc12'), /<head>\n<script>history\.replaceState\(null, '', "\/vote\.html\?p=abc12" \+ location\.hash\);<\/script>/);
});

// onRequest with a fake Pages environment: the site's files, and Supabase answering (or not).
async function serve(url, answer) {
  const realFetch = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (u, o) => { asked.push(String(u)); if (answer instanceof Error) throw answer; return new Response(JSON.stringify(answer), { status: 200 }); };
  const env = { ASSETS: { fetch: async u => {
    const path = new URL(u).pathname;
    if (path.endsWith('.html')) return new Response(null, { status: 308, headers: { location: path.replace(/\.html$/, '') } }); // Pages' pretty URLs
    if (path.endsWith('.json')) return new Response(read(path.slice(1)), { status: 200 });
    return new Response(read(`${path.slice(1)}.html`), { status: 200 });
  } } };
  try {
    const res = await onRequest({ request: new Request(url), env, next: async () => new Response('next', { status: 404 }) });
    return { status: res.status, html: await res.text(), asked };
  } finally { globalThis.fetch = realFetch; }
}

test('a short plan link is served with HTTP 200 and the plan in its preview', async () => {
  const poll = makePoll({ title: 'Friday crew', plan_day: '2026-12-26', options: [opt({ business: 'Red Iguana' }), opt({ business: 'Pago' })] });
  const r = await serve('https://powhour.com/p/k7m2x9qa4rtd', poll);
  assert.equal(r.status, 200);
  assert.match(r.html, /<meta property="og:title" content="Friday crew 🗳️">/);
  assert.match(r.html, /<meta property="og:image" content="https:\/\/powhour.com\/img\/share-plan.png">/);
  assert.match(r.html, /history\.replaceState\(null, '', "\/vote\.html\?p=k7m2x9qa4rtd"/);
  assert.match(r.asked[0], /\/rest\/v1\/rpc\/get_poll\?p_code=k7m2x9qa4rtd$/);
  // A long link keeps its address.
  const l = await serve('https://powhour.com/vote.html?p=k7m2x9qa4rtd', poll);
  assert.match(l.html, /og:title" content="Friday crew 🗳️"/);
  assert.doesNotMatch(l.html, /replaceState\(null, '', "\/vote/);
});

test('when Supabase is down or the plan is gone, the page is still served, with its usual preview', async () => {
  for (const answer of [new Error('down'), null]) {
    const r = await serve('https://powhour.com/e/ev12345', answer);
    assert.equal(r.status, 200);
    assert.match(r.html, /og:title" content="You’re invited 🎉 Tap to RSVP"/);
    assert.match(r.html, /replaceState\(null, '', "\/event\.html\?e=ev12345"/);
  }
  const n = await serve('https://powhour.com/about', null);
  assert.equal(n.html, 'next');
});

test('the page served for a short link loads the plan in a browser', async () => {
  const poll = makePoll({ title: 'Friday crew', options: [opt({ business: 'Red Iguana' }), opt({ business: 'Pago' })] });
  const { html } = await serve('https://powhour.test/p/k7m2x9qa4rtd', poll);
  const b = await getBrowser();
  const context = await b.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors = [], calls = [];
  page.on('pageerror', e => errors.push(String(e)));
  const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  await context.route('**/*', route => {
    const u = new URL(route.request().url());
    // Every other file (share-kit.js, app-links.js) comes back empty: the plan must still work without them.
    if (u.hostname === 'powhour.test') return u.pathname === '/p/k7m2x9qa4rtd' ? route.fulfill({ status: 200, contentType: 'text/html', body: html }) : route.fulfill({ status: 200, body: '' });
    if (u.hostname !== SUPA_HOST) return route.abort();
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const fn = u.pathname.split('/').pop(); calls.push([fn, route.request().postData()]);
    return route.fulfill({ status: 200, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(fn === 'get_poll' ? poll : []) });
  });
  await page.goto('https://powhour.test/p/k7m2x9qa4rtd#hangout');
  await page.getByRole('heading', { name: 'Friday crew' }).waitFor();
  assert.equal(page.url(), 'https://powhour.test/vote.html?p=k7m2x9qa4rtd#hangout');
  assert.ok(calls.some(([fn, body]) => fn === 'get_poll' && JSON.parse(body).p_code === 'k7m2x9qa4rtd'));
  assert.deepEqual(errors, []);
  await context.close();
});

test('hotel guest pages: /v/KEY and visit.html?h=KEY get a preview; bad keys don’t', () => {
  assert.deepEqual(routeOf('https://powhour.com/v/demo'), { kind: 'hotel', code: 'demo', page: 'visit', short: true });
  assert.deepEqual(routeOf('https://powhour.com/v/Grand-Hotel-SLC/'), { kind: 'hotel', code: 'grand-hotel-slc', page: 'visit', short: true });
  assert.deepEqual(routeOf('https://powhour.com/visit.html?h=demo'), { kind: 'hotel', code: 'demo', page: 'visit', short: false });
  assert.deepEqual(routeOf('https://powhour.com/visit?h=demo&x=1'), { kind: 'hotel', code: 'demo', page: 'visit', short: false });
  for (const u of ['https://powhour.com/visit', 'https://powhour.com/visit?stay=parkcity', 'https://powhour.com/v/-bad', 'https://powhour.com/v/a%2Fb',
    'https://powhour.com/v/' + 'x'.repeat(41), 'https://powhour.com/v/demo/extra']) assert.equal(routeOf(u), null, u);
  assert.deepEqual(PREVIEW.hotel({ name: 'Sample Hotel', area: 'downtown' }), {
    title: 'Sample Hotel guests: tonight in Salt Lake 🌙',
    description: 'What’s on tonight near the hotel, happy hours you can walk to, events this week, ski tips and local know-how. Free, no app needed.',
    image: 'img/share-visit.png',
  });
  assert.equal(PREVIEW.hotel({ name: 'Lodge', area: 'parkcity' }).title, 'Lodge guests: tonight in Park City 🌙');
});

test('a hotel short link is served with HTTP 200, its name in the preview from hotels.json, and no Supabase call', async () => {
  const r = await serve('https://powhour.com/v/demo', new Error('should not be asked'));
  assert.equal(r.status, 200);
  assert.deepEqual(r.asked, []);
  assert.match(r.html, /<title>Sample Hotel guests: tonight in Salt Lake 🌙<\/title>/);
  assert.match(r.html, /<meta property="og:title" content="Sample Hotel guests: tonight in Salt Lake 🌙">/);
  assert.match(r.html, /<meta property="og:image" content="https:\/\/powhour.com\/img\/share-visit.png">/);
  assert.match(r.html, /<meta property="og:url" content="https:\/\/powhour.com\/v\/demo">/);
  assert.match(r.html, /history\.replaceState\(null, '', "\/visit\.html\?h=demo"/);
  // An unknown hotel: the page with its generic preview, still at the full address.
  const u = await serve('https://powhour.com/v/no-such-hotel', null);
  assert.equal(u.status, 200);
  assert.match(u.html, /og:title" content="Your Salt Lake companion"/);
  assert.match(u.html, /replaceState\(null, '', "\/visit\.html\?h=no-such-hotel"/);
});

test('a QR menu: /m/ID and menu.html?b=ID get a preview with the place’s name and the specials it lists', async () => {
  assert.deepEqual(routeOf(`https://powhour.com/m/${ID.toUpperCase()}`), { kind: 'menu', code: ID, page: 'menu', short: true });
  assert.deepEqual(routeOf(`https://powhour.com/menu.html?b=${ID}`), { kind: 'menu', code: ID, page: 'menu', short: false });
  for (const u of ['https://powhour.com/m/abc', 'https://powhour.com/menu', 'https://powhour.com/menu.html?b=nope', `https://powhour.com/m/${ID}/x`]) assert.equal(routeOf(u), null, u);
  assert.deepEqual(PREVIEW.menu({ name: 'Quarters', city: 'Salt Lake City', deals: [{ title: 'Happy Hour' }, { title: 'Trivia Night' }, { title: 'Happy Hour' }, { title: 'Wings' }, { title: 'Late' }] }), {
    title: 'Quarters: today’s specials 🍻',
    description: 'Happy Hour · Trivia Night · Wings · Salt Lake City. Specials, hours and directions, no app needed.',
    image: 'img/share-deal.png',
  });
  // Nothing listed: no specials are made up.
  assert.equal(PREVIEW.menu({ name: 'Quarters', city: 'Salt Lake City', deals: [] }).description, 'Hours, directions and the menu in Salt Lake City. No app needed.');

  const r = await serve(`https://powhour.com/m/${ID}`, [{ name: 'Quarters', city: 'Salt Lake City', deals: [{ title: 'Happy Hour' }] }]);
  assert.equal(r.status, 200);
  assert.match(r.html, /<title>Quarters: today’s specials 🍻<\/title>/);
  assert.match(r.html, /<meta property="og:description" content="Happy Hour · Salt Lake City\. Specials, hours and directions, no app needed\.">/);
  assert.match(r.html, /<meta property="og:url" content="https:\/\/powhour.com\/m\/0b9d8f5e-1111-4a2b-9c3d-123456789abc">/);
  assert.match(r.html, /history\.replaceState\(null, '', "\/menu\.html\?b=0b9d8f5e-1111-4a2b-9c3d-123456789abc"/);
  const asked = new URL(r.asked[0]);
  assert.equal(asked.pathname, '/rest/v1/businesses');
  assert.equal(asked.searchParams.get('id'), `eq.${ID}`);
  assert.equal(asked.searchParams.get('select'), 'name,city,deals(title,valid_until)');
  assert.equal(asked.searchParams.get('deals.is_active'), 'eq.true');
  assert.match(asked.searchParams.get('deals.or'), /^\(valid_until\.is\.null,valid_until\.gte\.\d{4}-\d{2}-\d{2}\)$/);
  // Down or unknown: the page's own generic preview.
  for (const answer of [new Error('down'), []]) {
    const d = await serve(`https://powhour.com/m/${ID}`, answer);
    assert.equal(d.status, 200);
    assert.match(d.html, /og:title" content="Today’s specials and the menu 🍻"/);
  }
  assert.ok(JSON.parse(read('_routes.json')).include.includes('/m/*'));
});
