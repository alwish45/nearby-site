// The weekend guide generator (scripts/weekend.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { weekendOf, isFree, pick, render, stillRunning, t12, placeAddress } from '../scripts/weekend.mjs';

test('weekendOf picks the coming Friday, or the current weekend from Friday on', () => {
  assert.equal(weekendOf('2026-12-16').fri, '2026-12-18'); // Wednesday
  assert.equal(weekendOf('2026-12-14').fri, '2026-12-18'); // Monday
  assert.equal(weekendOf('2026-12-18').fri, '2026-12-18'); // Friday
  assert.equal(weekendOf('2026-12-19').fri, '2026-12-18'); // Saturday
  assert.equal(weekendOf('2026-12-20').fri, '2026-12-18'); // Sunday
  assert.deepEqual(weekendOf('2027-01-27').days, ['2027-01-29', '2027-01-30', '2027-01-31']);
});

test('free means the price says free and names no dollar amount', () => {
  assert.equal(isFree({ price_info: 'Free' }), true);
  assert.equal(isFree({ price_info: 'Free admission' }), true);
  assert.equal(isFree({ price_info: 'Free for kids, $10 adults' }), false);
  assert.equal(isFree({ price_info: null }), false);
  assert.equal(t12('19:30:00'), '7:30pm');
});

test('pick keeps the Salt Lake area and drops repeats', () => {
  const e = (title, city, d = '2026-12-18', t = '19:00:00') => ({ id: title + city, title, valid_from: d, start_time: t, businesses: { city } });
  const out = pick([e('Show', 'Salt Lake City'), e('Show', 'Salt Lake City'), e('Market', 'Orlando'), e('Lights', 'Park City'), e('No city', '')]);
  assert.deepEqual(out.map(x => x.title), ['Show', 'Lights', 'No city']);
});

test('render escapes text, groups by day and links each event', () => {
  const wk = weekendOf('2026-12-16');
  const html = render([{ id: 'abc', title: '<b>Jazz</b> & wine', valid_from: '2026-12-19', start_time: '20:00:00', price_info: 'Free', businesses: { name: 'The Bar', city: 'Salt Lake City' } }], wk, new Date('2026-12-16T15:00:00Z'));
  assert.match(html, /&lt;b&gt;Jazz&lt;\/b&gt; &amp; wine/);
  assert.doesNotMatch(html, /<b>Jazz/);
  assert.match(html, /Saturday, Dec 19/);
  assert.doesNotMatch(html, /Friday, Dec 18/);
  assert.match(html, /href="deal.html\?d=abc"/);
  assert.match(html, /Dec 18–20 · 1 events, 1 free/);
  assert.match(html, /"@type":"Event"/);
  assert.match(html, /href="claim.html"/);
});

test('runs that opened earlier get their own section, soonest to end first', () => {
  const wk = weekendOf('2026-12-26');
  const e = (id, title, until, more = {}) => ({ id, title, valid_from: '2026-11-20', valid_until: until, start_time: '17:00:00', businesses: { name: 'Hall', city: 'Draper' }, ...more });
  const day = { id: 'd', title: 'Annie', valid_from: '2026-12-26', businesses: { name: 'Hall', city: 'Draper' } };
  const runs = stillRunning([
    e('1', 'Lanterns', '2027-01-09'), e('2', 'Nutcracker', '2026-12-26', { price_info: 'Free' }),
    e('3', 'Lanterns', '2027-01-09', { valid_from: '2026-02-01' }),                    // the same run listed twice
    e('4', 'Lanterns', '2027-01-10', { businesses: { name: 'Park', city: 'Lehi' } }),  // another place
    e('5', 'Annie', '2026-12-30'),                                                    // already under Saturday
    e('6', 'Swim', '2027-04-30', { recurring_days: [1, 3] }),                          // weekdays only
    e('7', 'Far away', '2027-01-01', { businesses: { name: 'X', city: 'Orlando' } }),
  ], [day]);
  assert.deepEqual(runs.map(x => x.id), ['2', '1', '4']);
  const html = render([day], wk, new Date('2026-12-26T15:00:00Z'), runs);
  assert.match(html, /Still running <span>3</);
  assert.match(html, /Last day Saturday/);
  assert.match(html, /Through Jan 9/);
  assert.match(html, /1 events, plus <a href="#running">3 still running<\/a>/);
  assert.doesNotMatch(render([day], wk), /Still running|#running/);
});

test('an address has its town and state once', () => {
  assert.equal(placeAddress({ address: '520 26th St, Ogden, UT 84401', city: 'Ogden' }), '520 26th St, Ogden, UT 84401');
  assert.equal(placeAddress({ address: '2371 Kiesel Ave', city: 'Ogden' }), '2371 Kiesel Ave, Ogden, UT');
  assert.equal(placeAddress(null), 'UT');
});
