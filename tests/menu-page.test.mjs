// The free QR menu page (menu.html?b=ID): what a guest at the table sees.
// Today's specials and happy hour first, then the week; the place's own full
// menu, hours, directions and "Plan a night here"; only what the business and
// its listings say. With no id: how it works and a search to find your place.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { closeBrowser } from './helpers.mjs';
import { openPage } from './site.mjs';

after(closeBrowser);
const ID = '02b8548a-5c27-4ab3-a121-ff87cfbd47db';
// Wednesday, Dec 23 2026, 4:30pm in Salt Lake.
const NOW = '2026-12-23T16:30:00-07:00';
const WEEK = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
// What anon may read (column grants on businesses and deals, checked 2026-12-20).
const BIZ_COLS = 'address, category, city, claimed, cuisines, google_rating, hours, id, location, logo_url, menu_url, name, phone, price_level, slug, website'.split(', ');
const DEAL_COLS = 'business_id, category_tags, deal_type, description, end_time, id, image_url, is_active, price_info, recurring_days, schedule_type, source_url, start_time, title, valid_from, valid_until'.split(', ');

function biz(over = {}) {
  return { id: ID, name: 'Billy Blanco’s', category: 'bar', cuisines: ['mexican'], address: '8208 Gorgoza Pines Rd, Park City, UT', city: 'Park City',
    phone: '(435) 575-0846', website: 'https://billyblancos.com/', menu_url: null, claimed: false,
    location: '0101000020E6100000B7442E3883E05BC0268E3C1059544440', // lng -111.5080, lat 40.6590
    hours: WEEK.map(day => ({ day, hours: day === 'Monday' ? 'Closed' : '11:00 AM – 10:00 PM' })), ...over };
}
let seq = 0;
const deal = over => ({ id: `d${++seq}`, title: `Special ${seq}`, description: null, price_info: null, deal_type: 'recurring', recurring_days: [], valid_from: null, valid_until: null,
  start_time: null, end_time: null, category_tags: [], ...over });
const LISTINGS = () => [
  deal({ id: 'trivia', title: 'Trivia Night', price_info: 'Free', recurring_days: [3], start_time: '19:00:00', end_time: '21:00:00' }),
  deal({ id: 'apps', title: 'Half-price apps', recurring_days: [1, 2, 3, 4, 5], start_time: '16:00:00', end_time: '18:00:00' }),
  deal({ id: 'hh', title: 'Margarita hour', price_info: '$5 margaritas, $3 tacos', recurring_days: [1, 2, 3, 4, 5], start_time: '15:00:00', end_time: '18:00:00', category_tags: ['happy_hour'] }),
  deal({ id: 'tacos', title: 'Taco Tuesday', price_info: '$2 street tacos', recurring_days: [2] }),
  deal({ id: 'fuse', title: 'Live music: The Fuse', price_info: 'Free show', deal_type: 'limited_run', valid_from: '2026-12-26', valid_until: '2026-12-26', start_time: '18:00:00', category_tags: ['music'] }),
  deal({ id: 'megan', title: 'Megan Blue', price_info: 'Free show', deal_type: 'limited_run', valid_from: '2027-07-25', valid_until: '2027-07-25', start_time: '18:00:00', category_tags: ['music'] }),
  deal({ id: 'late', title: 'Late night bites', description: 'Half-price appetizers from the bar menu.', deal_type: 'always_on', start_time: '21:00:00', end_time: '23:00:00' }),
  deal({ id: 'old', title: 'Ended', deal_type: 'limited_run', valid_from: '2026-12-01', valid_until: '2026-12-10' }),
];

async function openMenu({ b = biz(), deals = LISTINGS(), now = NOW, id = ID, handlers = {} } = {}) {
  const t = await openPage(`menu.html?b=${id}`, { now, handlers: { businesses: () => (b ? [b] : []), deals: () => deals, ...handlers } });
  await t.page.waitForFunction(() => !/Loading/.test(document.getElementById('app').textContent));
  return t;
}
// Each section's heading and its items' "when · title" lines, in order.
const sections = page => page.$$eval('#app h2', hs => hs.map(h => {
  const items = [];
  for (let el = h.nextElementSibling; el && el.tagName !== 'H2'; el = el.nextElementSibling) if (el.matches('a.item')) items.push(`${el.querySelector('.when').textContent} | ${el.querySelector('.t').firstChild.textContent}`);
  return [h.firstChild.textContent.trim(), items];
}));

test('a guest sees what’s on now (happy hour first), later today, this week and coming up', async () => {
  const t = await openMenu();
  const { page } = t;
  assert.equal(await page.textContent('h1'), 'Billy Blanco’s');
  assert.equal(await page.title(), 'Billy Blanco’s: today’s specials · PowHour');
  assert.equal(await page.textContent('.sub'), 'Bar · Mexican · Park City');
  assert.equal(await page.textContent('.status'), 'Open now · 11:00 AM – 10:00 PM');
  assert.deepEqual(await sections(page), [
    ['On now', ['On now · til 6pm | Margarita hour', 'On now · til 6pm | Half-price apps']],
    ['Later today', ['Today · 7pm–9pm | Trivia Night', 'Today · 9pm–11pm | Late night bites']],
    ['This week', ['Tue | Taco Tuesday', 'Sat, Dec 26 · 6pm | Live music: The Fuse']],
    ['Coming up', ['Sun, Jul 25 · 6pm | Megan Blue']],
    ['Visit', []],
  ]);
  assert.equal(await page.textContent('a.item[href="deal.html?d=hh"] .hh'), 'Happy hour');
  assert.equal(await page.textContent('a.item[href="deal.html?d=hh"] .offer'), '$5 margaritas, $3 tacos');
  assert.match(await page.textContent('a.item[href="deal.html?d=late"] .d'), /^Half-price appetizers/);
  assert.equal(await page.locator('a.item[href="deal.html?d=old"]').count(), 0);
  // The place's own menu (its website here, and it says so), directions, a call, and a plan there.
  assert.equal(await page.textContent('#fullmenu'), '🍽️ Full menu on their website ↗');
  assert.equal(await page.getAttribute('#fullmenu', 'href'), 'https://billyblancos.com/');
  assert.equal(await page.getAttribute('#directions', 'href'), `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('Billy Blanco’s 8208 Gorgoza Pines Rd, Park City, UT')}`);
  assert.equal(await page.getAttribute('#call', 'href'), 'tel:4355750846');
  assert.equal(await page.getAttribute('#plan', 'href'), `start.html?lat=40.65897&lng=-111.50801&near=${encodeURIComponent('Billy Blanco’s').replace(/%20/g, '+')}`);
  assert.match(await page.textContent('details.hours summary'), /^Today: 11:00 AM – 10:00 PM$/);
  // Not claimed: a quiet way for the owner to claim it, and table cards.
  assert.equal(await page.getAttribute('#claim', 'href'), `claim.html?b=${ID}`);
  assert.match(await page.textContent('#claim'), /Is this your place\?.*Claim it free to post your specials/s);
  // We made this page, not the place: it says so.
  assert.match(await page.textContent('footer'), /Billy Blanco’s hasn’t claimed it, and PowHour isn’t affiliated with them\./);
  const cards = new URL(await page.getAttribute('#cards', 'href'), 'https://site.test/');
  assert.equal(cards.pathname, '/qr.html');
  assert.deepEqual(Object.fromEntries(cards.searchParams), { u: `https://site.test/menu.html?b=${ID}`, t: 'Billy Blanco’s', k: 'menu' });
  assert.equal(await page.locator('meta[name="robots"]').count(), 0);
  await t.close();
});

test('it reads only what anyone may read: the business and its live listings', async () => {
  const t = await openMenu();
  const [b] = t.state.calls.filter(c => c.fn === 'businesses').map(c => new URL(c.url));
  const [d] = t.state.calls.filter(c => c.fn === 'deals').map(c => new URL(c.url));
  assert.equal(b.searchParams.get('id'), `eq.${ID}`);
  for (const col of b.searchParams.get('select').split(',')) assert.ok(BIZ_COLS.includes(col), col);
  assert.equal(d.searchParams.get('business_id'), `eq.${ID}`);
  assert.equal(d.searchParams.get('is_active'), 'eq.true');
  assert.equal(d.searchParams.get('or'), '(valid_until.is.null,valid_until.gte.2026-12-22)', 'from yesterday, so a night past midnight is still there');
  for (const col of d.searchParams.get('select').split(',')) assert.ok(DEAL_COLS.includes(col), col);
  assert.equal(t.state.calls.length, 2);
  await t.close();
});

test('its own menu link comes first; a claimed place has no claim link', async () => {
  const t = await openMenu({ b: biz({ menu_url: 'billyblancos.com/menu', claimed: true }) });
  assert.equal(await t.page.textContent('#fullmenu'), '🍽️ Full menu ↗');
  assert.equal(await t.page.getAttribute('#fullmenu', 'href'), 'https://billyblancos.com/menu');
  assert.equal(await t.page.locator('#claim').count(), 0);
  assert.match(await t.page.textContent('footer'), /^\s*Specials come from Billy Blanco’s/);
  await t.close();
  // A link that isn't a web address is no link.
  const j = await openMenu({ b: biz({ menu_url: 'javascript:alert(1)', website: null }) });
  assert.equal(await j.page.locator('#fullmenu').count(), 0);
  await j.close();
});

test('nothing listed: it says so politely, keeps the menu link, and invents nothing', async () => {
  const t = await openMenu({ deals: [] });
  const { page } = t;
  assert.match(await page.textContent('#none'), /No specials posted yet.*PowHour has no happy hours or specials listed for Billy Blanco’s yet\. Ask your server/s);
  assert.equal(await page.locator('a.item').count(), 0);
  assert.equal(await page.getAttribute('#fullmenu', 'href'), 'https://billyblancos.com/');
  assert.equal(await page.getAttribute('meta[name="robots"]', 'content'), 'noindex');
  assert.equal(await page.getAttribute('#claim', 'href'), `claim.html?b=${ID}`);
  await t.close();
  const n = await openMenu({ deals: [], b: biz({ website: null, menu_url: null }) });
  assert.match(await n.page.textContent('#none'), /We don’t have a link to their menu yet either\./);
  await n.close();
  // Only next week's specials: today says so, then the week.
  const w = await openMenu({ deals: [deal({ id: 'tacos', title: 'Taco Tuesday', recurring_days: [2] })] });
  assert.match(await w.page.textContent('#nottoday'), /Nothing special listed for today/);
  assert.deepEqual((await sections(w.page)).map(s => s[0]), ['This week', 'Visit']);
  await w.close();
});

test('after midnight, last night’s late special is still on; all-day specials wait for opening', async () => {
  const deals = [
    deal({ id: 'late', title: 'Late night happy hour', recurring_days: [3], start_time: '21:00:00', end_time: '01:00:00' }),
    deal({ id: 'allday', title: '$3 drafts', deal_type: 'always_on' }),
  ];
  const b = biz({ hours: WEEK.map(day => ({ day, hours: '5:00 PM – 2:00 AM' })) });
  // Thursday 12:30am: Wednesday's 9pm–1am special, and the bar (open til 2am) is open.
  const t = await openMenu({ deals, b, now: '2026-12-24T00:30:00-07:00' });
  assert.deepEqual((await sections(t.page))[0], ['On now', ['On now · til 1am | Late night happy hour', 'On now | $3 drafts']]);
  assert.match(await t.page.textContent('.status'), /^Open now/);
  await t.close();
  // Thursday 10am: closed; the all-day special isn't "on now".
  const c = await openMenu({ deals, b, now: '2026-12-24T10:00:00-07:00' });
  assert.equal(await c.page.textContent('.status'), 'Closed now · today 5:00 PM – 2:00 AM');
  assert.deepEqual(await sections(c.page), [['This week', ['Wed · 9pm–1am | Late night happy hour', 'Every day | $3 drafts']], ['Visit', []]]);
  await c.close();
});

test('names and listings are shown as text, never as markup', async () => {
  const t = await openMenu({ b: biz({ name: '<img src=x onerror=alert(1)>Bar' }), deals: [deal({ title: '<b>Wings</b>', price_info: '<i>50¢</i>', deal_type: 'always_on' })] });
  assert.equal(await t.page.textContent('h1'), '<img src=x onerror=alert(1)>Bar');
  assert.equal(await t.page.locator('#app img, #app a.item b, #app a.item i').count(), 0);
  assert.equal(await t.page.textContent('a.item .offer'), '<i>50¢</i>');
  await t.close();
});

test('a bad link, an unknown place, and a dropped connection each say what happened', async () => {
  const bad = await openPage('menu.html?b=nope', { handlers: {} });
  await bad.page.waitForSelector('h1');
  assert.equal(await bad.page.textContent('h1'), 'That link looks incomplete.');
  assert.equal(bad.state.calls.length, 0);
  await bad.close();
  const gone = await openMenu({ b: null });
  assert.equal(await gone.page.textContent('h1'), 'We couldn’t find this place.');
  assert.equal(await gone.page.getAttribute('meta[name="robots"]', 'content'), 'noindex');
  await gone.close();
  let fail = true;
  const off = await openMenu({ handlers: { businesses: () => (fail ? { __status: 503, __body: {} } : [biz()]) } });
  assert.equal(await off.page.textContent('h1'), 'Couldn’t load this menu.');
  fail = false;
  await off.page.click('#retry');
  await off.page.waitForSelector('h1:has-text("Billy")');
  await off.close();
  // The place loads but its specials don't: say so rather than "none posted".
  const half = await openMenu({ handlers: { deals: () => ({ __status: 500, __body: {} }) } });
  assert.match(await half.page.textContent('#failed'), /Couldn’t load today’s specials/);
  assert.equal(await half.page.locator('#none').count(), 0);
  await half.close();
});

test('with no place: how free QR menus work, and a search to find yours', async () => {
  const t = await openPage('menu.html', { handlers: { businesses: () => [{ id: ID, name: 'Billy Blanco’s', city: 'Park City', address: '8208 Gorgoza Pines Rd' }] } });
  const { page } = t;
  await page.waitForSelector('#q');
  assert.equal(await page.textContent('h1'), 'A free QR menu for your tables');
  assert.equal(await page.title(), 'Free QR menus and table cards · PowHour');
  await page.fill('#q', 'billy');
  await page.waitForSelector('.results a');
  assert.equal(await page.getAttribute('.results a', 'href'), `menu.html?b=${ID}`);
  const [call] = t.state.calls.filter(c => c.fn === 'businesses').map(c => new URL(c.url));
  assert.equal(call.searchParams.get('name'), 'ilike.*billy*');
  await t.close();
});
