// The hotel guest companion (visit.html): a hotel's page (?h=), an area
// (?stay=), any spot (?lat=&lng=&name=), what's on tonight, this week, within
// walking distance and free, the ski helper, and the "Plan with your group"
// link. The site is served from disk on a fake host (so hotels.json loads as
// it does on the real site) and every Supabase call is answered here.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { closeBrowser } from './helpers.mjs';
import { openPage } from './site.mjs';

after(closeBrowser);
const ID = n => `0b9d8f5e-1111-4a2b-9c3d-${String(n).padStart(12, '0')}`;
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

// 5:30pm on Saturday, Dec 19 2026 in Salt Lake City. Tomorrow is Sunday 12-20.
const NOW = '2026-12-19T17:30:00-07:00';
const near = over => ({ deal_id: ID(Math.floor(Math.random() * 1e9)), title: 'Special', description: null, business_name: 'Spot', category: 'restaurant', category_tags: [],
  distance_m: 500, deal_type: 'recurring', recurring_days: [6], start_time: null, end_time: null, valid_from: null, valid_until: null,
  latitude: 40.761, longitude: -111.89, price_info: null, is_boosted: false, ...over });
const around = over => { const { name, ...rest } = over; return { id: ID(Math.floor(Math.random() * 1e9)), title: 'Event', description: null, deal_type: 'limited_run', recurring_days: null,
  valid_from: '2026-12-20', valid_until: null, start_time: '19:00', end_time: null, category_tags: [], price_info: null, distance_m: 3000,
  latitude: 40.77, longitude: -111.88, businesses: { name: name || 'Venue', category: 'venue', city: 'Salt Lake City' }, ...rest }; };

const TODAY_ROWS = () => [
  near({ deal_id: ID(1), title: 'Happy hour', business_name: 'Corner Bar', category: 'bar', start_time: '16:00:00', end_time: '18:30:00', distance_m: 300 }),
  near({ deal_id: ID(2), title: 'Live jazz', business_name: 'Blue Room', category: 'music venue', deal_type: 'limited_run', recurring_days: null, valid_from: '2026-12-19', valid_until: '2026-12-19', start_time: '20:00:00', end_time: '23:00:00', distance_m: 2500 }),
  near({ deal_id: ID(3), title: 'Trivia night', business_name: 'Quarters', category: 'bar', start_time: '19:00:00', distance_m: 1200, price_info: 'Free' }),
  near({ deal_id: ID(4), title: 'Free yoga class', business_name: 'Core Gym', category: 'gym', start_time: '18:00:00', distance_m: 200 }), // never shown
  near({ deal_id: ID(5), title: 'Brunch special', business_name: 'Early Diner', start_time: '09:00:00', end_time: '11:00:00', distance_m: 400 }), // over
  near({ deal_id: ID(6), title: '$5 burgers', business_name: 'Burger Bar', deal_type: 'always_on', recurring_days: null, distance_m: 800 }),
  near({ deal_id: ID(7), title: 'Wing night', business_name: 'Wing Shack', start_time: '17:00:00', end_time: '22:00:00', distance_m: 4000, price_info: '$0.75 wings', is_boosted: true }),
  near({ deal_id: ID(8), title: 'Taco <b>night</b>', business_name: '<img src=x onerror="window.__xss=1">', start_time: '21:00:00', distance_m: 1700 }),
];
const EVENT_ROWS = () => [
  around({ id: ID(11), title: 'Holiday market', name: 'Gallivan Center', valid_from: '2026-12-20', start_time: '10:00:00', category_tags: ['free', 'market'] }),
  around({ id: ID(12), title: 'Jazz concert', name: 'Symphony Hall', valid_from: '2026-12-22', start_time: '19:30:00', distance_m: 9000, price_info: '$25' }),
  around({ id: ID(13), title: 'Big game', name: 'Arena', valid_from: '2026-12-30', start_time: '19:00:00', distance_m: 20000 }),
  around({ id: ID(14), title: 'Tonight only show', name: 'Small Theater', valid_from: '2026-12-19', start_time: '20:00:00' }),
  around({ id: ID(15), title: 'Museum night', name: 'Far Museum', valid_from: '2026-12-21', start_time: '18:00:00', distance_m: 30000, price_info: 'Free admission' }),
];
const WEEKLY_ROWS = () => [
  around({ id: ID(21), title: 'Swing dance lesson', name: 'Dance Hall', deal_type: 'recurring', recurring_days: [0], valid_from: null, start_time: '19:00:00', distance_m: 5000, category_tags: ['free'] }),
  around({ id: ID(22), title: 'Karaoke', name: 'Mic Bar', deal_type: 'recurring', recurring_days: [1], valid_from: null, start_time: '21:00:00', distance_m: 2000 }),
];

const openSite = (path, { rpc = {}, ...opts } = {}) => openPage(path, { now: NOW, ...opts, handlers: {
  deals_near_v3: () => TODAY_ROWS(),
  deals_around: body => (body.in_kind === 'events' ? EVENT_ROWS() : body.in_kind === 'weekly' ? WEEKLY_ROWS() : []),
  ...rpc,
} });
const texts = (page, sel) => page.locator(sel).allTextContents();
const titles = (page, section) => page.locator(`#${section} .item .t`).evaluateAll(els => els.map(e => e.childNodes[0].textContent));

test('a hotel’s page: welcome, Sample badge, front desk picks first, listings near the hotel', async () => {
  const t = await openSite('visit.html?h=demo');
  const { page } = t;
  await page.locator('#tonight .item').first().waitFor();
  assert.match(await page.textContent('h1'), /^Welcome, guests of Sample Hotel/);
  assert.equal(await page.textContent('h1 .badge'), 'Sample');
  assert.match(await page.textContent('#head .sub'), /This is a sample of what your guests see/);
  assert.equal(await page.title(), 'Sample Hotel guests · Your Salt Lake companion');
  // Picks come first on the page, and open their own pages.
  const order = await page.$$eval('main > section:not([hidden])', els => els.map(e => e.id));
  assert.deepEqual(order, ['picks', 'tonight', 'week', 'walk', 'free', 'ski', 'around', 'know']);
  assert.deepEqual(await titles(page, 'picks'), ['Natural History Museum of Utah', 'Utah Museum of Fine Arts', 'Red Butte Garden']);
  assert.equal(await page.getAttribute('#picks .item a.main >> nth=0', 'href'), 'https://nhmu.utah.edu/visit/hours');
  assert.equal(await page.textContent('#jump a >> nth=0'), '⭐ Front desk picks');
  // Every call is around the hotel's spot.
  assert.deepEqual(t.calls('deals_near_v3').map(c => c.body), [{ in_lat: 40.7608, in_lng: -111.891, in_radius_m: 8000 }]);
  assert.deepEqual(t.calls('deals_around').map(c => c.body).sort((a, b) => a.in_kind.localeCompare(b.in_kind)),
    [{ in_lat: 40.7608, in_lng: -111.891, in_radius_m: 48280, in_kind: 'events' }, { in_lat: 40.7608, in_lng: -111.891, in_radius_m: 16093, in_kind: 'weekly' }]);
  // Plan with your group starts near the hotel.
  assert.equal(await page.getAttribute('#plan', 'href'), 'start.html?lat=40.76080&lng=-111.89100&near=Sample+Hotel');
  await t.close();
});

test('Tonight: on now first, then by time; no gyms, nothing that’s over, nothing put first for being boosted', async () => {
  const t = await openSite('visit.html?h=demo');
  const { page } = t;
  await page.locator('#tonight .item').first().waitFor();
  assert.deepEqual(await titles(page, 'tonight'), ['Happy hour', 'Wing night', 'Trivia night', 'Live jazz', 'Taco <b>night</b>']);
  assert.deepEqual(await texts(page, '#tonight .when'), ['On now · until 6:30pm', 'On now · until 10pm', '7pm', '8pm–11pm', '9pm']);
  assert.equal(await page.textContent('#tonight .item >> nth=0 >> .m'), 'Corner Bar · 0.2 mi');
  // Each opens its listing page, with directions beside it.
  assert.equal(await page.getAttribute('#tonight .item >> nth=0 >> a.main', 'href'), `deal.html?d=${ID(1)}`);
  assert.equal(await page.getAttribute('#tonight .item >> nth=0 >> .acts a', 'href'), 'https://www.google.com/maps/dir/?api=1&destination=40.761,-111.89');
  // A business name with HTML in it is just text.
  assert.equal(await page.evaluate(() => window.__xss), undefined);
  assert.match(await page.textContent('#tonight .item >> nth=4 >> .m'), /<img src=x/);
  await t.close();
});

test('Walk to it: specials within a mile with walking minutes, one per place; free things are marked', async () => {
  const t = await openSite('visit.html?h=demo');
  const { page } = t;
  await page.locator('#walk .item').first().waitFor();
  assert.deepEqual(await titles(page, 'walk'), ['Happy hour', '$5 burgers', 'Trivia night']);
  assert.deepEqual(await page.locator('#walk .m').allTextContents(), ['Corner Bar · 5 min walk', 'Burger Bar · 13 min walk', 'Quarters · 19 min walk']);
  assert.equal(await page.textContent('#walk .item >> nth=1 >> .when'), 'All day');
  assert.match(await page.getAttribute('#walk .item >> nth=0 >> .acts a', 'href'), /travelmode=walking$/);
  assert.equal(await page.textContent('#walk .item >> nth=2 >> .tag'), 'Free');
  await t.close();
});

test('This week: one-time events by day from tomorrow, with day chips and add to calendar', async () => {
  const t = await openSite('visit.html?h=demo');
  const { page } = t;
  await page.locator('#week .item').first().waitFor();
  assert.deepEqual(await titles(page, 'week'), ['Holiday market', 'Museum night', 'Jazz concert']);
  assert.deepEqual(await texts(page, '#week h3'), ['Tomorrow', 'Monday, Dec 21', 'Tuesday, Dec 22']);
  assert.equal(await page.getAttribute('#week .item >> nth=0 >> .acts a >> nth=1', 'href'), `https://vieoqoczhqbcxpflyjcp.supabase.co/functions/v1/ics?deal=${ID(11)}`);
  await page.click('[data-days="3"]');
  assert.deepEqual(await titles(page, 'week'), ['Holiday market', 'Museum night', 'Jazz concert']);
  await page.click('[data-days="14"]');
  assert.deepEqual(await titles(page, 'week'), ['Holiday market', 'Museum night', 'Jazz concert', 'Big game']);
  assert.equal(await page.getAttribute('[data-days="14"]', 'aria-pressed'), 'true');
  await t.close();
});

test('Free things: free listings within 10 miles over the stay, soonest first', async () => {
  const t = await openSite('visit.html?h=demo');
  const { page } = t;
  await page.locator('#free .item').first().waitFor();
  // Museum night is free but 18 miles away; the gym's "free yoga" is never shown.
  assert.deepEqual(await titles(page, 'free'), ['Trivia night', 'Holiday market', 'Swing dance lesson']);
  assert.deepEqual(await texts(page, '#free .when'), ['Today · 7pm', 'Tomorrow · 10am', 'Tomorrow · 7pm']);
  await t.close();
});

test('skiing: pass or tickets advice that changes with days and where, resorts near the stay, sources linked', async () => {
  const t = await openSite('visit.html?stay=parkcity');
  const { page } = t;
  await page.locator('#advice li').first().waitFor();
  assert.equal(await page.getAttribute('[data-skiwhere="parkcity"]', 'aria-pressed'), 'true');
  assert.match(await page.textContent('#advice li >> nth=0'), /^🎟️Day tickets\. Buy them online/);
  assert.match(await page.textContent('#advice'), /Park City’s free buses link Main Street/);
  assert.deepEqual(await page.locator('.resorts b').allTextContents(), ['Park City Mountain', 'Deer Valley', 'Woodward Park City']);
  assert.doesNotMatch(await page.textContent('#advice'), /Alta is skiers only/);
  await page.click('[data-skidays="6+"]');
  // A pass that can't be bought any more isn't recommended (the app's advice too).
  assert.match(await page.textContent('#advice li >> nth=0'), /The Epic Pass is off sale for this season/);
  assert.equal(await page.getAttribute('#advice li >> nth=0 >> a', 'href'), 'https://www.skiutah.com/blog/authors/erika/scoring-the-best-deal-on-daily-lift');
  await page.click('[data-skiwhere="cottonwoods"]');
  const said = (days, where, day) => page.evaluate(a => skiAdvice(...a).map(x => x.text).join(' '), [days, where, day]);
  assert.match(await said('6+', 'cottonwoods', '2026-12-17'), /An Ikon Pass covers Solitude/);
  assert.match(await said('6+', 'cottonwoods', '2026-12-18'), /The Ikon Pass is off sale/);
  assert.match(await said('6+', 'parkcity', '2026-12-06'), /An Epic Pass is unlimited/);
  assert.doesNotMatch(await said('3-5', 'mix', '2026-12-18'), /Mountain Collective/);
  assert.match(await page.textContent('#advice'), /Alta is skiers only/);
  const resorts = await page.locator('.resorts b').allTextContents();
  assert.deepEqual(resorts, ['Solitude', 'Brighton', 'Alta', 'Snowbird']);
  assert.equal(await page.getAttribute('.resorts a >> nth=0', 'href'), 'https://www.solitudemountain.com');
  assert.match(await page.textContent('#ski-src'), /Checked Nov 28, 2026/);
  // Park City's free buses come first under Getting around there.
  assert.equal(await page.getAttribute('#around .tip >> nth=0', 'data-around'), 'parkcity');
  assert.deepEqual(t.calls('deals_near_v3').map(c => c.body), [{ in_lat: 40.6461, in_lng: -111.498, in_radius_m: 8000 }]);
  await t.close();
});

test('getting around and good to know link to their official sources', async () => {
  const t = await openSite('visit.html?stay=downtown');
  const { page } = t;
  await page.locator('#know .tip').first().waitFor();
  assert.deepEqual(await page.locator('#around .tip').evaluateAll(els => els.map(e => e.dataset.around)), ['airport', 'frontrunner', 'skibus', 'parkcity', 'ridetime', 'parking']);
  for (const href of await page.locator('#around a.src, #know a.src').evaluateAll(els => els.map(a => a.getAttribute('href')))) assert.match(href, /^https:\/\//);
  assert.equal(await page.getAttribute('[data-tip="alcohol"] a', 'href'), 'https://abs.utah.gov');
  assert.equal(await page.textContent('[data-tip="canyon"] a'), 'Source: cottonwoodcanyons.udot.utah.gov ↗');
  assert.equal(await page.locator('[data-tip="altitude"] a').count(), 0);
  await t.close();
});

test('with nothing given: area chips, starting on downtown; picking an area reloads there and remembers it', async () => {
  const t = await openSite('visit.html');
  const { page } = t;
  await page.locator('#tonight .item').first().waitFor();
  assert.equal(await page.textContent('h1'), 'What’s good tonight?');
  assert.equal(await page.getAttribute('[data-base="downtown"]', 'aria-pressed'), 'true');
  assert.equal(await page.locator('#picks').isHidden(), true);
  assert.equal(await page.getAttribute('#plan', 'href'), 'start.html?lat=40.76080&lng=-111.89100&near=Downtown+Salt+Lake');
  await page.click('[data-base="ogden"]');
  await page.waitForFunction(() => document.querySelector('[data-base="ogden"]').getAttribute('aria-pressed') === 'true');
  await page.locator('#tonight .item').first().waitFor();
  assert.deepEqual(t.calls('deals_near_v3').map(c => c.body.in_lat), [40.7608, 41.223]);
  assert.match(page.url(), /visit\.html\?stay=ogden$/);
  assert.equal(await page.evaluate(() => localStorage.getItem('powhour.visit_base')), 'ogden');
  // Ogden's resorts and ski where.
  assert.equal(await page.getAttribute('[data-skiwhere="mix"]', 'aria-pressed'), 'true');
  assert.equal(await page.textContent('.resorts b >> nth=0'), 'Snowbasin');
  await t.close();
});

test('an unknown hotel, or hotels.json not loading, falls back to an area page', async () => {
  for (const hotels of [undefined, new Error('down')]) {
    const t = await openSite('visit.html?h=no-such-hotel', { hotels });
    const { page } = t;
    await page.locator('#tonight .item').first().waitFor();
    assert.match(await page.textContent('.notice'), /couldn’t find that hotel’s page/);
    assert.equal(await page.getAttribute('[data-base="downtown"]', 'aria-pressed'), 'true');
    assert.equal(t.calls('deals_near_v3')[0].body.in_lat, 40.7608);
    await t.close();
  }
  // A bad key isn't even looked up.
  const t = await openSite('visit.html?h=../etc&stay=provo');
  await t.page.locator('#tonight .item').first().waitFor();
  assert.equal(await t.page.getAttribute('[data-base="provo"]', 'aria-pressed'), 'true');
  assert.equal(t.state.files.includes('hotels.json'), false);
  await t.close();
});

test('any spot: ?lat=&lng=&name=, measured from there; outside Utah is ignored', async () => {
  const t = await openSite('visit.html?lat=40.7700&lng=-111.9000&name=The%20Inn%20%3Cb%3E');
  const { page } = t;
  await page.locator('#tonight .item').first().waitFor();
  assert.equal(await page.textContent('h1'), 'Near The Inn <b>');
  assert.deepEqual(t.calls('deals_near_v3')[0].body, { in_lat: 40.77, in_lng: -111.9, in_radius_m: 8000 });
  assert.equal(await page.getAttribute('#plan', 'href'), 'start.html?lat=40.77000&lng=-111.90000&near=The+Inn+%3Cb%3E');
  await t.close();
  const o = await openSite('visit.html?lat=48.85&lng=2.35&name=Paris');
  await o.page.locator('#tonight .item').first().waitFor();
  assert.equal(o.calls('deals_near_v3')[0].body.in_lat, 40.7608);
  await o.close();
});

test('a hotel’s own picks: listing, offer line, phone; links are https only', async () => {
  const hotels = { updated: '2026-12-20', hotels: [{ key: 'grand', name: 'Grand <i>Test</i> Hotel', area: 'parkcity', lat: 40.6461, lng: -111.498, address: '1 Main St, Park City', phone: '(435) 555-0100',
    welcome: 'Hi!', picks: [{ title: 'Listing pick', note: 'Great tacos', deal: ID(99), url: 'https://tacos.example.com' }, { title: 'Offer pick', note: null, deal: '10% off with your room key', url: 'javascript:alert(1)' }] }] };
  const t = await openSite('visit.html?h=grand', { hotels });
  const { page } = t;
  await page.locator('#picks .item').first().waitFor();
  assert.equal(await page.textContent('h1'), 'Welcome, guests of Grand <i>Test</i> Hotel');
  assert.equal(await page.locator('h1 .badge').count(), 0);
  assert.equal(await page.getAttribute('#picks .item >> nth=0 >> a.main', 'href'), `deal.html?d=${ID(99)}`);
  assert.equal(await page.getAttribute('#picks .item >> nth=0 >> .acts a >> nth=1', 'href'), 'https://tacos.example.com');
  assert.equal(await page.textContent('#picks .offer'), '🏷️ 10% off with your room key');
  assert.equal(await page.locator('#picks .item >> nth=1 >> a.main').count(), 0);
  assert.equal(await page.getAttribute('.hotelline a', 'href'), 'tel:4355550100');
  assert.equal(await page.getAttribute('[data-skiwhere="parkcity"]', 'aria-pressed'), 'true');
  await t.close();
});

test('when listings don’t load: the guide still shows, each list offers a retry', async () => {
  let fail = true;
  const err = () => (fail ? { __status: 500, __body: { message: 'down' } } : null);
  const t = await openSite('visit.html?h=demo', { rpc: { deals_near_v3: () => err() || TODAY_ROWS(), deals_around: body => err() || (body.in_kind === 'events' ? EVENT_ROWS() : WEEKLY_ROWS()) } });
  const { page } = t;
  await page.locator('#tonight [data-retry]').waitFor();
  assert.equal(await page.locator('[data-retry]').count(), 4);
  assert.equal(await page.locator('#picks .item').count(), 3);
  assert.ok(await page.locator('#advice li').count() > 2);
  assert.equal(await page.locator('#know .tip').count(), 6);
  fail = false;
  await page.click('#tonight [data-retry]');
  await page.locator('#tonight .item').first().waitFor();
  assert.equal(await page.locator('[data-retry]').count(), 0);
  await t.close();
});

test('the app gets one quiet line, and only after the guest does something', async () => {
  const t = await openSite('visit.html?h=demo', { ua: IPHONE });
  const { page } = t;
  await page.locator('#tonight .item').first().waitFor();
  assert.equal(await page.locator('#appline a').count(), 0);
  assert.equal(await page.locator('.ph-over, .ph-sheet').count(), 0);
  await page.click('[data-skidays="3-5"]');
  assert.equal(await page.getAttribute('#appline a', 'href'), 'https://apps.apple.com/us/app/id6812937568');
  assert.match(await page.textContent('#appline'), /^In town a few days\?/);
  assert.equal(await page.locator('.ph-over, .ph-sheet').count(), 0);
  await t.close();
});
