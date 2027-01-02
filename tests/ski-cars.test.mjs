// Ski car rules and counting (ski-cars.js), in plain Node: no browser needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const window = {};
vm.runInNewContext(readFileSync(new URL('../ski-cars.js', import.meta.url), 'utf8'), { window, Date, Number, String, Math, Array });
const S = window.SkiCars;
const SAT = '2027-01-09', TUE = '2027-01-12', MLK = '2027-01-18';
const at = (key, day, time = '07:00') => S.parking(S.byKey(key), day, time);
const drive = (seats, over) => ({ name: 'Alex', role: 'drive', seats, ...over }), rider = (name, over) => ({ name, role: 'need', seats: null, ...over });

test('a full car saves money only on the days and hours the resort charges', () => {
  assert.equal(at('parkcity', TUE).save, 29); // every day
  assert.equal(at('parkcity', SAT, '12:00').need, 0); // free after noon
  assert.equal(at('solitude', SAT).save, 35);
  assert.equal(at('solitude', TUE).need, 0);
  assert.equal(at('solitude', MLK).save, 35); // a Monday holiday
  assert.equal(at('powmow', '2027-01-08').need, 0); // Friday
  assert.equal(at('powmow', SAT).need, 3);
  assert.equal(at('alta', SAT).need, 0); // no carpool deal
  assert.match(at('parkcity', '2027-04-10').line, /Check the resort/); // past the season
});

test('every resort has a rule, an https source and a title the plan page can read back', () => {
  for (const r of S.RESORTS) {
    assert.match(r.url, /^https:\/\//, r.name);
    assert.ok(S.parking(r, SAT, '07:00').line, r.name);
    const title = S.titleFor(r);
    assert.ok(title.length <= 60, r.name);
    assert.equal(S.ofPlan({ parts: [{ name: 'Ski car' }], options: [{ own: true, title }] }), r);
  }
});

test('an ordinary plan, or one with more stops, is not a ski car', () => {
  const o = { own: true, title: 'Ski car to Solitude' };
  assert.equal(S.ofPlan(null), null);
  assert.equal(S.ofPlan({ parts: [{ name: 'Dinner' }], options: [o] }), null);
  assert.equal(S.ofPlan({ parts: [{ name: 'Ski car' }, { name: 'Dinner' }], options: [o, o] }), null);
  assert.equal(S.ofPlan({ parts: [{ name: 'Ski car' }], options: [{ own: true, title: 'Ski car to Mars' }] }), null);
});

test('counts seats, the line for a seat, and how many more the deal needs', () => {
  const p = at('solitude', SAT), say = rides => S.standing(S.car(rides), p);
  assert.equal(say([]).text, 'No driver yet');
  assert.equal(say([rider('Sam')]).text, '1 person needs a driver');
  assert.equal(say([drive(3)]).text, '3 seats left · 3 more for the carpool deal');
  assert.deepEqual({ ...say([drive(3), rider('A'), rider('B'), rider('C')]) }, { ok: true, text: '4 people in: that’s enough for the carpool deal' });
  assert.equal(say([drive(4), rider('A'), rider('B'), rider('C')]).text, '4 people in: that’s enough for the carpool deal, with 1 seat left');
  const c = S.car([drive(1), rider('A'), rider('B', { mine: true })]);
  assert.equal(c.waiting.length, 1); assert.equal(c.waiting[0], c.mine); assert.equal(c.people, 2);
  assert.equal(say([drive(1), rider('A')]).text, '2 more for the carpool deal'); // full, still short
  assert.equal(say([drive(3), drive(3), rider('A')]).text, '5 seats left · 5 more for the carpool deal'); // two cars of four
  assert.equal(S.standing(S.car([drive(2), rider('A'), rider('B')]), at('solitude', TUE)).text, 'The car is full');
});
