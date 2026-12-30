// The PowHour shared plan page (vote.html): what friends see and what it sends.
// Run from the repo root: node --test tests/
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { openPlan, closeBrowser, makePoll, opt, dinnerDrinks, aroundRow, nearRow, fail, CODE, VOTER, NOW, FRI, SAT, TODAY } from './helpers.mjs';

after(closeBrowser);

// Opens a plan, runs the checks, and always closes it (failing on page errors).
async function withPlan(poll, opts, fn) {
  if (typeof opts === 'function') { fn = opts; opts = {}; }
  const t = await openPlan(poll, opts);
  try { await fn(t); } finally { await t.close(); }
}
const texts = (t, sel) => t.page.locator(sel).allInnerTexts();
const count = (t, sel) => t.page.locator(sel).count();
// "✏️ Suggest a change": the page shows just the plan until it's tapped.
async function suggest(t) {
  if (await t.page.locator('#changeplan[aria-expanded="false"]').count()) await t.page.click('#changeplan');
}
// The floating button, then wait for the nearby list to load.
async function openAdd(t) {
  await suggest(t);
  await suggest(t);
  await t.page.click('#fab');
  await t.page.waitForSelector('#step-addstop');
  await t.page.waitForFunction(() => !/Loading what’s on nearby/.test(document.getElementById('step-addstop')?.textContent || ''));
}
const ago = ms => new Date(Date.parse(NOW) - ms).toISOString();

// A plan for Friday with Friday and Saturday to pick from, and stops on Friday only.
function friWithSat(over = {}) {
  return dinnerDrinks({ times: [{ day: FRI, time: '17:30', planned: true }, { day: SAT, time: '17:30' }], time_counts: [0, 0], ...over });
}
// A plan for each day: dinner on Friday or dinner on Saturday.
function eachDay(over = {}) {
  return makePoll({
    title: 'Dinner this weekend', plan_day: FRI,
    parts: [{ name: 'Dinner', time: '18:00', date: FRI }, { name: 'Drinks', time: '20:00', date: FRI }, { name: 'Dinner', time: '18:00', date: SAT }],
    options: [opt({ business: 'Zest', part: 0, deal_id: 'f1', lat: 40.76, lng: -111.89 }), opt({ business: 'Bar X', part: 1, deal_id: 'f2', lat: 40.761, lng: -111.891 }),
      opt({ business: 'Far Away Grill', part: 2, deal_id: 's1', lat: 40.5, lng: -111.6 })],
    times: [{ day: FRI, time: '18:00', planned: true }, { day: SAT, time: '18:00' }], time_counts: [1, 1], time_people: 2,
    ...over,
  });
}

describe('page loads', () => {
  test('a single invite: nothing to vote on, just say if you are in', async () => {
    await withPlan(makePoll({ title: null }), async t => {
      assert.equal(await t.text('h1'), 'Who’s in?');
      assert.match(await t.text('.sub'), /Tap “I’m in” if you’re coming/);
      assert.equal(await t.page.locator('.opt[data-i="0"]').isDisabled(), true);
      assert.equal(await count(t, '.opt[data-i="0"] .n'), 0);
      assert.equal(await count(t, '[data-rsvp]'), 3);
    });
  });

  test('a plain vote: places to tap, a summary, no plan card', async () => {
    const poll = makePoll({ title: 'Where to?', options: [opt({ business: 'A' }), opt({ business: 'B' }), opt({ business: 'C' })] });
    await withPlan(poll, { name: 'Sam' }, async t => {
      assert.match(await t.text('.sub'), /Tap every one you’d be happy with/);
      assert.equal(await t.text('.summary b'), 'No votes yet. Tap every place you’d be happy with.');
      assert.equal(await count(t, '#step-vote'), 1);
      assert.equal(await count(t, '.night-row'), 0);
      assert.equal(await count(t, '.opt[data-i]:not([disabled])'), 3);
    });
  });

  test('a plan with stops: the night card lists each stop', async () => {
    await withPlan(dinnerDrinks(), async t => {
      assert.equal(await t.raw('.box h2'), '🌃 Your night · Fri, Nov 27');
      assert.equal(await count(t, '.night-row'), 2);
      assert.deepEqual(await texts(t, '.part-head .pname'), ['5:30pm', '8pm']);
      assert.equal(await count(t, '#step-day'), 1, 'Which day? is offered for a one-day plan');
    });
  });

  test('a plan for today says Tonight; one with a morning stop says Your day', async () => {
    await withPlan(dinnerDrinks({ plan_day: TODAY }), async t => assert.equal(await t.raw('.box h2'), '🌃 Your night · Tonight'));
    const day = dinnerDrinks({ parts: [{ name: 'Brunch', time: '10:00' }, { name: 'Drinks', time: '20:00' }] });
    await withPlan(day, async t => assert.equal(await t.raw('.box h2'), '☀️ Your day · Fri, Nov 27'));
  });

  test('a multi-day plan: stops grouped under each day, no Which day?', async () => {
    const poll = makePoll({ title: 'Weekend', parts: [{ name: 'Dinner', time: '18:00', date: FRI }, { name: 'Brunch', time: '10:00', date: SAT }],
      options: [opt({ business: 'Zest', part: 0 }), opt({ business: 'Eggs', part: 1 })] });
    await withPlan(poll, async t => {
      assert.equal(await t.raw('.box h2'), '🗓️ The plan · Fri, Nov 27 – Sat, Nov 28');
      assert.deepEqual((await texts(t, 'h3.dayhead')).map(s => s.split('\n')[0]), ['📅 Friday, Nov 27', '📅 Saturday, Nov 28']);
      assert.deepEqual(await texts(t, '.night-row .ntime'), ['Fri\n6pm', 'Sat\n10am']);
      assert.equal(await count(t, '#step-day'), 0);
    });
  });

  test('a plan for each day: the card names both days and Which day? stays', async () => {
    await withPlan(eachDay(), async t => {
      assert.equal(await t.raw('.box h2'), '🗓️ The plan for each day · Fri or Sat');
      assert.equal(await count(t, '#step-day'), 1);
      assert.deepEqual(await texts(t, '#step-day .opt[data-time] .t'), ['📅 Friday, Nov 27', '📅 Saturday, Nov 28']);
    });
  });

  test('a locked plan: set, the picks marked, nothing to vote on', async () => {
    await withPlan(dinnerDrinks({ final: { parts: [1, 2], day: FRI } }), async t => {
      assert.equal(await t.text('.final h2'), '✅ It’s final · Fri, Nov 27');
      assert.match(await t.text('.sub'), /The plan is final/);
      assert.equal(await t.text('#step-in h2'), 'It’s final. Are you in?');
      assert.equal(await count(t, '.opt[data-i]:not([disabled])'), 0);
      assert.match(await t.page.locator('.opt[data-i="1"]').getAttribute('class'), /final-pick/);
      assert.match(await t.page.locator('.opt[data-i="0"]').getAttribute('class'), /dim/);
      assert.equal(await count(t, '#fab'), 0);
      assert.equal(await count(t, '#lockin'), 0);
      assert.equal(await count(t, '.calbtn'), 3);
      // Outlook.com for personal accounts and Outlook on the web for work (Microsoft 365) ones, same entry.
      const cal = await t.page.locator('.calbtn').evaluateAll(as => as.map(a => [a.textContent, a.href]));
      assert.deepEqual(cal.map(c => c[0]), ['📅 Google', '📅 Outlook.com', '📅 Outlook (work)']);
      assert.match(cal[1][1], /^https:\/\/outlook\.live\.com\/calendar\/0\/action\/compose\?/);
      assert.equal(cal[2][1], cal[1][1].replace('https://outlook.live.com/', 'https://outlook.office.com/'));
    });
  });

  test('a set plan: other ways to the first stop and a ride home from the last at night', async () => {
    await withPlan(dinnerDrinks({ final: { parts: [1, 2], day: FRI } }), async t => {
      const links = await t.page.locator('.final a.chip').evaluateAll(as => as.map(a => [a.textContent, a.href]));
      assert.deepEqual(links.map(l => l[0]), ['🚆 Transit', '🚶 Walk', '🚲 Bike', '🚘 Uber', '🚘 Lyft', '🚘 Uber', '🚘 Lyft']);
      assert.match(links[0][1], /travelmode=transit/);
      assert.match(links[3][1], /^https:\/\/m\.uber\.com\/ul\/\?action=setPickup&pickup=my_location&dropoff%5Blatitude%5D=/);
      assert.match(links[5][1], /pickup%5Blatitude%5D=/);
      assert.match(await t.text('.final'), /Ride home/);
    });
  });

  test('a vote closed today: says so, no adding (notes stay open for a day)', async () => {
    const poll = makePoll({ closed: true, closes_at: '2026-11-26T06:00:00Z', options: [opt(), opt()] });
    await withPlan(poll, async t => {
      assert.match(await t.text('.sub'), /Voting has closed\./);
      assert.equal(await count(t, '.opt[data-i]:not([disabled])'), 0);
      assert.equal(await count(t, '#fab'), 0);
      assert.equal(await count(t, '#stopopen'), 0);
    });
  });

  test('ended days ago without being locked in: one "ended" card with how the votes stood', async () => {
    const poll = makePoll({ closed: true, closes_at: '2026-11-20T06:00:00Z', options: [opt({ title: 'Tacos' }), opt({ title: 'Pho' })], counts: [1, 3] });
    await withPlan(poll, async t => {
      assert.match(await t.text('.summary'), /This plan has ended[\s\S]*Pho \(3\), Tacos \(1\)/);
      assert.equal(await count(t, '.opt'), 0);
      assert.equal(await count(t, '.rsvp'), 0);
      assert.equal(await count(t, '#fab'), 0);
      assert.equal(await count(t, '#note'), 0);
    });
  });

  test('a plan that does not exist', async () => {
    await withPlan(null, async t => assert.equal(await t.text('h1'), 'Plan not found'));
  });

  test('only the fake API is called: nothing reaches another host', async () => {
    await withPlan(dinnerDrinks(), async t => {
      await t.page.waitForTimeout(200);
      const hosts = new Set(t.state.blocked.map(u => new URL(u).hostname));
      assert.ok([...hosts].every(h => h === 'api.weather.gov'), [...hosts].join());
      assert.deepEqual(t.state.calls.map(c => c.fn), ['get_poll', 'deals', 'get_poll_rides']); // carpools in every plan
      assert.deepEqual(t.calls('get_poll')[0], { p_code: CODE, p_voter_key: VOTER });
    });
  });
});

describe('voting and answering', () => {
  test('tapping a place calls toggle_vote, and tapping it again takes it back', async () => {
    const poll = makePoll({ options: [opt({ business: 'A' }), opt({ business: 'B' })] });
    await withPlan(poll, { name: 'Sam' }, async t => {
      await t.page.click('.opt[data-i="1"]');
      assert.deepEqual(await t.waitCall('toggle_vote'), { p_code: CODE, p_voter_key: VOTER, p_option: 1, p_name: 'Sam' });
      await t.page.waitForSelector('.opt[data-i="1"].mine');
      assert.equal(await t.text('.opt[data-i="1"] .n'), '1 ✓');
      assert.equal(await t.text('.summary b'), '🏆 B leads · 1 of 1');
      await t.page.click('.opt[data-i="1"]');
      assert.equal((await t.waitCall('toggle_vote', 2)).p_option, 1);
      await t.page.waitForSelector('.opt[data-i="1"]:not(.mine)');
    });
  });

  test('in a plan, a vote first checks the stops have not changed', async () => {
    await withPlan(dinnerDrinks(), { name: 'Sam' }, async t => {
      await t.page.click('.opt[data-i="1"]');
      await t.waitCall('toggle_vote');
      const fns = t.state.calls.map(c => c.fn);
      assert.equal(fns[fns.indexOf('toggle_vote') - 1], 'get_poll');
    });
  });

  test('if a stop was added meanwhile, the vote is not sent and the page says what changed', async () => {
    let n = 0;
    const changed = dinnerDrinks({ parts: [{ name: 'Dinner', time: '17:30' }, { name: 'Drinks', time: '20:00' }, { name: 'Late', time: '21:00' }],
      options: [...dinnerDrinks().options, opt({ part: 2 })] });
    await withPlan(dinnerDrinks(), { name: 'Sam', rpc: { get_poll: (b, s) => (++n === 1 ? s.poll : changed) } }, async t => {
      await t.page.click('.opt[data-i="1"]');
      assert.equal(await t.waitDialog(), 'The plan just changed. Someone added a 9pm stop. Have a look, then try again.');
      assert.equal(t.calls('toggle_vote').length, 0);
      assert.equal(await count(t, '.night-row'), 3);
    });
  });

  test('a vote the database refuses shows a plain message', async () => {
    const poll = makePoll({ options: [opt(), opt()] });
    await withPlan(poll, { name: 'Sam', rpc: { toggle_vote: () => fail('This vote is closed') } }, async t => {
      await t.page.click('.opt[data-i="0"]');
      await t.waitCall('toggle_vote');
      assert.equal(await t.waitDialog(), 'Voting has closed.');
    });
  });

  test('a full plan (300 people) says so for votes and answers', async () => {
    const full = () => fail('this vote is full');
    await withPlan(makePoll({ options: [opt(), opt()] }), { name: 'Sam', rpc: { toggle_vote: full } }, async t => {
      await t.page.click('.opt[data-i="0"]');
      assert.equal(await t.waitDialog(), 'This plan is full (300 people).');
    });
    await withPlan(dinnerDrinks(), { name: 'Sam', rpc: { set_down: full } }, async t => {
      await t.page.click('[data-rsvp="in"]');
      assert.equal(await t.waitDialog(), 'This plan is full (300 people).');
    });
  });

  test('RSVP buttons call set_down with the status, and tapping again clears it', async () => {
    await withPlan(dinnerDrinks(), { name: 'Sam' }, async t => {
      await t.page.click('[data-rsvp="in"]');
      assert.deepEqual(await t.waitCall('set_down'), { p_code: CODE, p_voter_key: VOTER, p_down: true, p_name: 'Sam', p_status: 'in' });
      await t.page.waitForSelector('[data-rsvp="in"].on');
      assert.match(await t.text('#step-in'), /1 in/);
      await t.page.click('[data-rsvp="in"]');
      assert.deepEqual(await t.waitCall('set_down', 2), { p_code: CODE, p_voter_key: VOTER, p_down: false, p_name: 'Sam', p_status: null });
      await t.page.click('[data-rsvp="maybe"]');
      const m = await t.waitCall('set_down', 3);
      assert.equal(m.p_status, 'maybe'); assert.equal(m.p_down, false);
    });
  });

  test('saying you’re in gets confetti and a cheer; the plan stays simple (no pop-up)', async () => {
    await withPlan(dinnerDrinks(), { name: 'Sam' }, async t => {
      await t.page.click('[data-rsvp="in"]');
      await t.page.waitForSelector('.ph-toast');
      assert.equal(await t.text('.ph-toast'), 'You’re in! 🙌 The group can see it.');
      assert.equal(await count(t, '.ph-sheet'), 0);
    });
  });
});

describe('names', () => {
  test('first tap with no name asks for one, then votes with it', async () => {
    await withPlan(makePoll({ options: [opt(), opt()] }), async t => {
      await t.page.click('.opt[data-i="0"]');
      await t.page.waitForSelector('#askname-t');
      assert.equal(await t.text('#askname-t'), '👋 First, what’s your name?');
      await t.page.fill('#askname-in', 'Ana');
      await t.page.click('#askname-ok');
      assert.equal((await t.waitCall('toggle_vote')).p_name, 'Ana');
      assert.equal(await t.page.evaluate(() => localStorage.getItem('nearby.name')), 'Ana');
      await t.page.waitForSelector('.voting-as');
      assert.equal(await t.text('.voting-as'), 'Voting as Ana · Change');
    });
  });

  test('the name box asks for a full name (two Sams can tell themselves apart)', async () => {
    await withPlan(makePoll({ options: [opt(), opt()] }), async t => {
      await t.page.click('.opt[data-i="0"]');
      await t.page.waitForSelector('#askname-in');
      assert.equal(await t.page.getAttribute('#askname-in', 'placeholder'), 'Your name (e.g. Sam R.)');
      assert.equal(await t.page.getAttribute('#askname-in', 'autocomplete'), 'name');
    });
  });

  test('“who’s planning” leaves out people who said they can’t make it', async () => {
    const poll = makePoll({ options: [opt(), opt()], counts: [2, 0], voters: [{ name: 'Ann', option: 0 }, { name: 'Bo', option: 0 }],
      rsvp: { in: ['Cy'], maybe: [], out: ['Bo', 'Dee'] } });
    await withPlan(poll, { name: 'Sam' }, async t => {
      assert.equal(await t.text('.people .m'), 'Ann and Cy are planning');
    });
  });

  test('"Not now" votes as Someone and does not ask again', async () => {
    await withPlan(makePoll({ options: [opt(), opt()] }), async t => {
      await t.page.click('.opt[data-i="0"]');
      await t.page.click('#askname-skip');
      assert.equal((await t.waitCall('toggle_vote')).p_name, null);
      await t.page.click('.opt[data-i="1"]');
      assert.equal((await t.waitCall('toggle_vote', 2)).p_option, 1);
      assert.equal(await count(t, '#askname-t'), 0);
    });
  });

  test('tapping outside the name sheet cancels the vote', async () => {
    await withPlan(makePoll({ options: [opt(), opt()] }), async t => {
      await t.page.click('.opt[data-i="0"]');
      await t.page.waitForSelector('.askname');
      await t.page.mouse.click(200, 40);
      await t.page.waitForTimeout(150);
      assert.equal(await count(t, '.askname'), 0);
      assert.equal(t.calls('toggle_vote').length, 0);
    });
  });

  test('joined without a name: the "Someone" card, one name box, and Save calls set_poll_name', async () => {
    const poll = makePoll({ options: [opt(), opt()], my_votes: [0], counts: [1, 0], voters: [{ name: 'Someone', option: 0 }], voter_count: 1 });
    await withPlan(poll, async t => {
      assert.match(await t.text('.namecard'), /Others see you as “Someone”/);
      assert.equal(await count(t, '#name'), 1, 'only one name box on the page');
      await t.page.fill('.namecard #name', 'Lee');
      await t.page.click('#savename');
      assert.deepEqual(await t.waitCall('set_poll_name'), { p_code: CODE, p_voter_key: VOTER, p_name: 'Lee' });
      await t.page.waitForSelector('.voting-as');
      assert.equal(await count(t, '.namecard'), 0);
    });
  });

  test('a name saved on this phone is put on answers given without one', async () => {
    const poll = makePoll({ options: [opt(), opt()], my_votes: [1], counts: [0, 1], voter_count: 1 });
    await withPlan(poll, { name: 'Sam' }, async t => {
      assert.deepEqual(await t.waitCall('set_poll_name'), { p_code: CODE, p_voter_key: VOTER, p_name: 'Sam' });
      await t.page.waitForTimeout(200);
      assert.equal(t.calls('set_poll_name').length, 1);
    });
  });

  test('a note with a name typed in the notes box posts with that name', async () => {
    await withPlan(makePoll({ options: [opt(), opt()] }), async t => {
      await t.page.fill('#name', 'Kim');
      await t.page.fill('#note', 'I can only do after 7');
      await t.page.click('#postnote');
      assert.deepEqual(await t.waitCall('add_poll_comment'), { p_code: CODE, p_voter_key: VOTER, p_name: 'Kim', p_body: 'I can only do after 7' });
    });
  });
});

describe('where it stands', () => {
  function fourStops() {
    const o = (part, business) => opt({ part, business });
    return makePoll({
      parts: [{ name: 'Brunch', time: '10:00' }, { name: 'Lunch', time: '12:00' }, { name: 'Dinner', time: '18:00' }, { name: 'Drinks', time: '21:00' }],
      options: [o(0, 'Eggs'), o(1, 'L1'), o(1, 'L2'), o(2, 'D1'), o(2, 'D2'), o(3, 'B1'), o(3, 'B2')], counts: [0, 2, 1, 1, 1, 0, 0], voter_count: 3,
    });
  }
  test('each stop: only option, leading, tied, needs votes', async () => {
    await withPlan(fourStops(), async t => {
      assert.deepEqual(await texts(t, '.night-row .stand'), ['✅ The only option here', '🏆 Leading · 2 votes · 2 options', '⚖️ Tied at 1 vote · one more settles it', '❓ Needs votes · 2 options']);
      assert.deepEqual(await texts(t, '.night-row .grow > .t'), ['Eggs', 'L1', 'Tied: D1 or D2', 'Still voting']);
      assert.equal(await t.text('.standfoot'), 'Still open: 2 stops. Vote or suggest to settle them.');
      assert.match(await t.page.locator('.standfoot').getAttribute('class'), /open/);
    });
  });

  test('a time friends suggested is ahead of the planned one', async () => {
    const poll = dinnerDrinks({ counts: [1, 0, 0], part_times: [
      { part: 1, time: '21:00', n: 2, names: ['Ann', 'Bo'], mine: false, added_by: 'Ann' },
      { part: 0, time: '18:00', n: 1, names: ['Cy'], mine: false, added_by: 'Cy' }] });
    await withPlan(poll, async t => {
      assert.deepEqual(await texts(t, '.night-row .stand'), ['🏆 Leading · 1 vote · 2 options', '⚖️ The time may change']);
      assert.deepEqual(await texts(t, '.night-row .stand + .who'), ['🕒 Also suggested: 6pm', '🕒 9pm is ahead of 8pm']);
      assert.equal(await t.text('.standfoot'), 'Still open: 1 stop. Vote or suggest to settle it.');
      assert.match(await t.text('#step-part-1 + .ptimes'), /⭐ 9pm works for the most so far/);
    });
  });

  test('every stop picked: ready to lock in (organizer and friend wording)', async () => {
    const poll = dinnerDrinks({ counts: [2, 1, 0] });
    await withPlan(poll, async t => {
      assert.equal(await t.text('.standfoot'), 'Every stop has a pick. The organizers make it final.');
      assert.match(await t.page.locator('.standfoot').getAttribute('class'), /ok/);
    });
    await withPlan({ ...poll, is_organizer: true }, async t => assert.equal(await t.text('.standfoot'), 'Every stop has a pick. Make it final below when the group has decided.'));
  });

  test('a plan for each day: a tied day is still open; a leading day counts', async () => {
    await withPlan(eachDay(), async t => {
      assert.equal(await t.text('.standfoot'), '📅 The day is tied\nStill open: the day. Tick the days that work for you.');
    });
    await withPlan(eachDay({ time_counts: [2, 1] }), async t => {
      assert.equal(await t.text('.standfoot'), '📅 Fri, Nov 27 works for the most people · its plan is the one that counts\nEvery stop has a pick. The organizers make it final.');
    });
  });
});

describe('what’s happened', () => {
  const activity = [
    { line: 'Ann voted for Zest', at: ago(3 * 3600e3) }, { line: 'Bo is in', at: ago(2 * 3600e3) },
    { line: 'Cy added Nonna', at: ago(30 * 60e3) }, { line: 'Dee suggested 9pm', at: ago(5 * 60e3) },
  ];
  // What's happened sits at the top of the page now, so there's no separate "N new" bar.
  test('lines since you last looked are marked New', async () => {
    await withPlan(dinnerDrinks({ activity }), { storage: { [`nearby.seen.${CODE}`]: String(Date.parse(NOW) - 3600e3) } }, async t => {
      assert.match(await t.page.locator('#activity h2').textContent(), /What’s happened · 2 new/);
      assert.deepEqual(await texts(t, '.actrow span:first-child'), ['Dee suggested 9pm', 'Cy added Nonna', 'Bo is in', 'Ann voted for Zest']);
      assert.equal(await count(t, '.actrow.new'), 2);
      assert.equal(await t.text('.actrow.new .who'), '5 min ago');
    });
  });

  test('first visit: nothing is New; leaving the page remembers when', async () => {
    await withPlan(dinnerDrinks({ activity }), async t => {
      assert.equal(await count(t, '.actrow.new'), 0);
      await t.page.evaluate(() => dispatchEvent(new Event('pagehide')));
      assert.equal(await t.page.evaluate(k => localStorage.getItem(k), `nearby.seen.${CODE}`), String(Date.parse(NOW)));
    });
  });

  test('more than five lines fold behind "Show all"', async () => {
    const many = Array.from({ length: 7 }, (_, i) => ({ line: `Thing ${i}`, at: ago((10 - i) * 60e3) }));
    await withPlan(dinnerDrinks({ activity: many }), async t => {
      assert.equal(await count(t, '.actrow'), 5);
      await t.page.click('#actmore');
      assert.equal(await count(t, '.actrow'), 7);
      assert.equal(await t.text('#actmore'), 'Show less');
    });
  });
});

describe('add something to the plan', () => {
  const jazz = () => aroundRow({ id: 'jz', title: 'Jazz night', business_name: 'Blue Note', deal_type: 'limited_run', valid_from: FRI, valid_until: FRI, start_time: '19:00:00', category_tags: ['music'], category: 'bar' });

  test('the floating button opens the add box and loads what is on that day', async () => {
    const poll = dinnerDrinks();
    await withPlan(poll, { name: 'Sam', nearby: { events: [jazz()] } }, async t => {
      await openAdd(t);
      await t.page.waitForSelector('#step-addstop');
      assert.equal(await count(t, '#fab'), 0, 'the button hides while the box is open');
      await t.waitCall('deals_around', 3);
      assert.deepEqual(t.calls('deals_around').map(b => b.in_kind).sort(), ['events', 'ongoing', 'weekly']);
      const at = poll.options[2];
      assert.equal(t.calls('deals_around')[0].in_lat, at.lat);
      await t.page.waitForSelector('.pick');
      assert.deepEqual(await texts(t, '.pick .grow > .t'), ['Jazz night']);
      assert.match(await t.text('.feed .who'), /What’s on Fri, Nov 27/);
      await t.page.click('#stopclose');
      assert.equal(await count(t, '#step-addstop'), 0);
      assert.equal(await count(t, '#fab'), 1);
    });
  });

  test('your own event at a time of its own calls add_poll_stop', async () => {
    await withPlan(dinnerDrinks(), { name: 'Sam' }, async t => {
      await openAdd(t);
      await t.page.fill('#owntitle', 'Bowling');
      await t.page.click('#ownadd');
      await t.page.waitForSelector('#when-t');
      assert.equal(await t.text('#when-t'), 'When for Bowling?');
      assert.equal(await t.text('#when-ok'), 'Suggest it at 8pm');
      await t.page.click('#when-up');
      assert.equal(await t.text('#when-ok'), 'Suggest it at 8:30pm');
      await t.page.click('#when-ok');
      const b = await t.waitCall('add_poll_stop');
      assert.deepEqual(b, { p_code: CODE, p_voter_key: VOTER, p_where: 'time', p_name: 'Sam', p_title: 'Bowling', p_place: null, p_lat: null, p_lng: null,
        p_stop_name: 'Bowling', p_stop_time: '20:30', p_main_name: null, p_main_time: null });
      assert.equal(t.calls('add_poll_time').length, 0);
      await t.page.waitForSelector('.toast');
      assert.equal(await t.text('.toast'), 'Added at 8:30pm · others can vote on it');
      assert.equal(await count(t, '.night-row'), 3);
    });
  });

  test('"＋ Another day": a new day is added to Which day? first, then the stop on that day', async () => {
    await withPlan(dinnerDrinks(), { name: 'Sam' }, async t => {
      await openAdd(t);
      await t.page.fill('#owntitle', 'Bowling');
      await t.page.click('#ownadd');
      await t.page.click('#when-moredays');
      assert.equal(await count(t, '[data-wday]'), 14);
      await t.page.click(`[data-wday="${SAT}"]`);
      await t.page.click('#when-ok');
      const stop = await t.waitCall('add_poll_stop');
      assert.deepEqual(t.calls('add_poll_time')[0], { p_code: CODE, p_voter_key: VOTER, p_day: SAT, p_time: '17:30', p_name: 'Sam', p_planned_day: FRI, p_planned_time: '17:30' });
      const fns = t.state.calls.map(c => c.fn);
      assert.ok(fns.indexOf('add_poll_time') < fns.indexOf('add_poll_stop'));
      assert.equal(stop.p_stop_date, SAT);
      assert.equal(stop.p_stop_time, '20:00');
      assert.equal(stop.p_where, 'time');
    });
  });

  test('your own event at the same time as a stop joins that stop', async () => {
    await withPlan(dinnerDrinks(), { name: 'Sam' }, async t => {
      await openAdd(t);
      await t.page.click('[data-ownidea="Picnic"]');
      await t.page.click('#ownadd');
      await t.page.click('[data-wpart="0"]');
      assert.equal(await t.text('#when-ok'), 'Add as an option at 5:30pm');
      await t.page.click('#when-ok');
      assert.deepEqual(await t.waitCall('add_poll_option'), { p_code: CODE, p_voter_key: VOTER, p_name: 'Sam', p_part: 0, p_title: 'Picnic', p_place: null, p_lat: null, p_lng: null });
      assert.equal(t.calls('add_poll_stop').length, 0);
    });
  });

  test('a listed event is suggested at its own start time', async () => {
    await withPlan(dinnerDrinks(), { name: 'Sam', nearby: { events: [jazz()] } }, async t => {
      await openAdd(t);
      await t.page.click('.pick .plus[data-id="jz"]');
      await t.page.waitForSelector('#when-t');
      assert.equal(await t.text('#when-t'), 'When for Blue Note?');
      assert.equal(await t.text('#when-ok'), 'Suggest it at 7pm');
      await t.page.click('#when-ok');
      const b = await t.waitCall('add_poll_stop');
      assert.equal(b.p_deal_id, 'jz'); assert.equal(b.p_stop_time, '19:00'); assert.equal(b.p_stop_name, 'Show'); assert.equal(b.p_where, 'time');
    });
  });

  test('cancelling the When sheet adds nothing', async () => {
    await withPlan(dinnerDrinks(), { name: 'Sam' }, async t => {
      await openAdd(t);
      await t.page.fill('#owntitle', 'Bowling');
      await t.page.click('#ownadd');
      await t.page.click('#when-no');
      await t.page.waitForTimeout(150);
      assert.equal(t.writes().length, 0);
      assert.equal(await t.page.inputValue('#owntitle'), 'Bowling', 'the typed title is kept');
    });
  });
});

describe('suggest another place for a stop', () => {
  const rows = () => ({
    weekly: [aroundRow({ title: 'Burger deal', business_name: 'Burger Barn', deal_type: 'recurring', recurring_days: [], start_time: '17:00:00', end_time: '21:00:00', category_tags: ['food'] })],
    events: [aroundRow({ title: 'Pancake breakfast', business_name: 'Flapjacks', deal_type: 'limited_run', valid_from: FRI, valid_until: FRI, start_time: '09:00:00', end_time: '11:00:00', category_tags: ['food', 'brunch'] })],
    ongoing: [aroundRow({ title: 'Art exhibit', business_name: 'City Museum', deal_type: 'always_on', category_tags: ['art'], category: 'museum' })],
  });
  test('a 5:30pm dinner stop starts on Evening + Food, and "Show everything" clears them', async () => {
    await withPlan(dinnerDrinks(), { name: 'Sam', nearby: rows() }, async t => {
      await suggest(t);
      await t.page.click('[data-suggest="0"]');
      await t.page.waitForSelector('.pick');
      assert.equal(await count(t, '[data-slot="evening"].on'), 1);
      assert.equal(await count(t, '[data-cat="food"].on'), 1);
      assert.equal(await t.text('.autoline span'), 'Picked for 5:30pm: Evening · Food');
      assert.deepEqual(await texts(t, '.pick .grow > .t'), ['Burger deal']);
      await t.page.click('#feedclear');
      assert.equal(await count(t, '.autoline'), 0);
      assert.equal(await count(t, '[data-slot=""].on'), 1);
      assert.equal(await count(t, '[data-cat=""].on'), 1);
      assert.deepEqual((await texts(t, '.pick .grow > .t')).sort(), ['Art exhibit', 'Burger deal', 'Pancake breakfast']);
    });
  });

  test('adding a place from a stop’s list joins that stop', async () => {
    await withPlan(dinnerDrinks(), { name: 'Sam', nearby: rows() }, async t => {
      await suggest(t);
      await t.page.click('[data-suggest="0"]');
      await t.page.waitForSelector('.pick');
      const id = await t.page.locator('.pick .plus').first().getAttribute('data-id');
      await t.page.click('.pick .plus');
      await t.page.waitForSelector('#when-t');
      assert.equal(await t.text('#when-ok'), 'Add as an option at 5:30pm');
      await t.page.click('#when-ok');
      assert.deepEqual(await t.waitCall('add_poll_option'), { p_code: CODE, p_voter_key: VOTER, p_deal_id: id, p_name: 'Sam', p_part: 0 });
      await t.page.waitForSelector('.toast');
      assert.equal(await t.text('.toast'), 'Added to 5:30pm · others can vote on it');
    });
  });

  test('a Saturday stop shows only what is on Saturday (and Friday’s shows Friday’s)', async () => {
    const poll = makePoll({ parts: [{ name: 'Hang', time: '19:00', date: FRI }, { name: 'Hang', time: '19:00', date: SAT }],
      options: [opt({ part: 0, business: 'A' }), opt({ part: 1, business: 'B' })] });
    const nearby = {
      events: [aroundRow({ title: 'Fri show', deal_type: 'limited_run', valid_from: FRI, valid_until: FRI }), aroundRow({ title: 'Sat show', deal_type: 'limited_run', valid_from: SAT, valid_until: SAT })],
      weekly: [aroundRow({ title: 'Friday trivia', deal_type: 'recurring', recurring_days: [5] }), aroundRow({ title: 'Saturday karaoke', deal_type: 'recurring', recurring_days: [6] })],
    };
    await withPlan(poll, { name: 'Sam', nearby }, async t => {
      await suggest(t);
      await t.page.click('[data-suggest="1"]');
      await t.page.click('#feedclear'); // the stop's own filters (Evening · Food) aside
      await t.page.waitForSelector('.pick');
      assert.match(await t.text('.feed .who'), /What’s on Sat, Nov 28/);
      assert.deepEqual((await texts(t, '.pick .grow > .t')).sort(), ['Sat show', 'Saturday karaoke']);
      await suggest(t);
      await t.page.click('[data-suggest="0"]');
      await t.page.waitForSelector('.feed');
      await t.page.waitForFunction(() => /Fri, Nov 27/.test(document.querySelector('.feed .who')?.textContent || ''));
      await t.page.click('#feedclear');
      assert.deepEqual((await texts(t, '.pick .grow > .t')).sort(), ['Fri show', 'Friday trivia']);
    });
  });

  test('the Lunch time leaves out things that are not food, and drink deals', async () => {
    const poll = makePoll({ plan_day: TODAY, parts: [{ name: 'Hang', time: '12:30' }], options: [opt({ part: 0 })] });
    const near = [
      nearRow({ title: 'Lunch special', business_name: 'Deli', start_time: '11:00:00', end_time: '14:00:00', category_tags: ['food'] }),
      nearRow({ title: '$5 drafts', business_name: 'Pub', start_time: '11:00:00', end_time: '14:00:00', category_tags: ['food', 'drinks'] }),
      nearRow({ title: 'Pottery class', business_name: 'Clay Co', start_time: '13:00:00', end_time: '15:00:00', category_tags: ['family'] }),
      nearRow({ title: 'Whiskey flight', business_name: 'Still', start_time: '12:00:00', end_time: '16:00:00', category_tags: ['food'] }),
    ];
    await withPlan(poll, { name: 'Sam', near, now: '2026-11-26T09:00:00-07:00' }, async t => {
      await openAdd(t);
      await t.waitCall('deals_near_v3');
      await t.page.waitForSelector('.pick');
      assert.equal(await count(t, '.pick'), 4);
      await t.page.click('[data-slot="lunch"]');
      assert.deepEqual(await texts(t, '.pick .grow > .t'), ['Lunch special']);
    });
  });
});

describe('a plan for each day', () => {
  test('day rows offer "＋ Plan Sat", "＋ Add to Fri" and "↪ Bring over from Fri"', async () => {
    await withPlan(friWithSat(), async t => {
      assert.equal(await count(t, '#step-day .dayplan'), 0, 'only after "Suggest a change"');
      await suggest(t);
      const rows = await texts(t, '#step-day .dayplan');
      assert.match(rows[0], /2 stops: 5:30pm, 8pm/);
      assert.match(rows[0], /＋ Add to Fri/);
      assert.doesNotMatch(rows[0], /Bring over/);
      assert.match(rows[1], /＋ Plan Sat/);
      assert.equal(await count(t, `[data-planday="${SAT}"]`), 1);
      assert.equal(await count(t, `[data-bringfrom="${FRI}|${SAT}"]`), 1);
      assert.equal(await t.text(`[data-bringfrom="${FRI}|${SAT}"]`), '↪ Bring over from Fri');
    });
  });

  test('"＋ Plan Sat" adds your own stop on Saturday', async () => {
    await withPlan(friWithSat(), { name: 'Sam' }, async t => {
      await suggest(t);
      await t.page.click(`[data-planday="${SAT}"]`);
      await t.page.waitForSelector('#step-addstop');
      assert.match(await t.page.locator('#step-addstop h2').textContent(), /Add something to Saturday, Nov 28/);
      await t.page.fill('#owntitle', 'Bowling');
      await t.page.click('#ownadd');
      assert.equal(await count(t, `[data-wday="${SAT}"].on`), 1);
      assert.equal(await t.text('#when-ok'), 'Suggest it at 5:30pm');
      await t.page.click('#when-ok');
      const b = await t.waitCall('add_poll_stop');
      assert.equal(b.p_stop_date, SAT); assert.equal(b.p_stop_time, '17:30'); assert.equal(b.p_title, 'Bowling');
      assert.equal(t.calls('add_poll_time').length, 0, 'Saturday is already a day to pick');
      await t.page.waitForSelector('h3.dayhead');
      assert.equal(await t.raw('.box h2'), '🗓️ The plan for each day · Fri or Sat');
    });
  });

  test('bring over: the sheet lists Friday’s stops and copies them to Saturday', async () => {
    await withPlan(friWithSat(), { name: 'Sam' }, async t => {
      await suggest(t);
      await t.page.click(`[data-bringfrom="${FRI}|${SAT}"]`);
      await t.page.waitForSelector('#bring-t');
      assert.equal(await t.text('#bring-t'), 'Bring over to Saturday, Nov 28');
      assert.deepEqual(await texts(t, '[data-bpi] .t'), ['✓ 5:30pm · Dinner', '✓ 8pm · Drinks']);
      assert.deepEqual(await texts(t, '[data-bpi] .m'), ['Zest, Nonna', 'Bar X']);
      assert.equal(await t.text('#bring-ok'), 'Bring 2 stops over');
      await t.page.click('#bring-ok');
      await t.waitCall('add_poll_stop', 2);
      const writes = t.writes().map(c => [c.fn, c.body]);
      assert.deepEqual(writes.map(([f]) => f), ['add_poll_stop', 'add_poll_option', 'add_poll_stop']);
      assert.deepEqual(writes[0][1], { p_code: CODE, p_voter_key: VOTER, p_where: 'time', p_name: 'Sam', p_stop_date: SAT, p_stop_time: '17:30', p_stop_name: 'Dinner', p_deal_id: 'z1' });
      assert.deepEqual(writes[1][1], { p_code: CODE, p_voter_key: VOTER, p_name: 'Sam', p_part: 2, p_deal_id: 'z2' });
      assert.equal(writes[2][1].p_stop_date, SAT); assert.equal(writes[2][1].p_stop_time, '20:00'); assert.equal(writes[2][1].p_deal_id, 'z3');
      await t.page.waitForSelector('.toast');
      assert.equal(await t.text('.toast'), 'Brought 2 stops over to Sat');
    });
  });

  test('bring over only what you leave ticked', async () => {
    await withPlan(friWithSat(), { name: 'Sam' }, async t => {
      await suggest(t);
      await t.page.click(`[data-bringfrom="${FRI}|${SAT}"]`);
      await t.page.click('[data-bpi="0"]');
      assert.equal(await t.text('#bring-ok'), 'Bring 1 stop over');
      await t.page.click('#bring-ok');
      await t.waitCall('add_poll_stop');
      await t.page.waitForSelector('.toast');
      assert.deepEqual(t.writes().map(c => c.fn), ['add_poll_stop']);
      assert.equal(t.calls('add_poll_stop')[0].p_stop_name, 'Drinks');
    });
  });

  test('the card groups stops by day, with no distance or route across days', async () => {
    await withPlan(eachDay(), async t => {
      assert.deepEqual(await texts(t, '.night-row .ntime'), ['Fri\n6pm', 'Fri\n8pm', 'Sat\n6pm']);
      assert.equal(await count(t, '.night-row + .hop, .hop'), 1, 'only Friday’s two stops have a hop');
      assert.equal(await count(t, 'text=The whole route in Maps'), 0);
      assert.equal(await count(t, 'h3.dayhead'), 2);
      assert.equal(await count(t, '.hopbetween'), 1);
    });
  });
});

describe('tickets', () => {
  const show = (over = {}) => makePoll({ parts: [{ name: 'Show', time: '19:00' }],
    options: [opt({ title: 'Big Band Live', business: 'Red Butte', deal_type: 'limited_run', start_time: '19:00:00', deal_id: 'e1', part: 0, category: 'venue' })],
    tickets: [{ deal_id: 'e1', names: ['Ana'], mine: false }], ...over });
  test('a ticketed event shows who has tickets, a Get tickets link, and "I have my ticket"', async () => {
    await withPlan(show(), { name: 'Sam', deals: [{ id: 'e1', title: 'Big Band Live', deal_type: 'limited_run', start_time: '19:00:00', source_url: 'https://tix.example.com/bb', businesses: {} }] }, async t => {
      assert.equal(await t.text('.night-row .grow > .t'), 'Big Band Live at Red Butte');
      assert.equal(await t.text('.tix .who'), '🎟️ Ana has a ticket');
      await t.page.waitForSelector('.tix a');
      assert.equal(await t.page.locator('.tix a').getAttribute('href'), 'https://tix.example.com/bb');
      assert.equal(await t.text('.tix a'), 'Get tickets ›');
      await t.page.click('[data-ticket="e1"]');
      assert.deepEqual(await t.waitCall('toggle_poll_ticket'), { p_code: CODE, p_voter_key: VOTER, p_deal_id: 'e1', p_name: 'Sam' });
      await t.page.waitForSelector('[data-ticket="e1"].on');
      assert.equal(await t.text('[data-ticket="e1"]'), '✓ I have my ticket');
      assert.equal(await t.text('.tix .who'), '🎟️ Ana, Sam have tickets');
    });
  });

  test('priced in tickets counts too; a non-https link is not shown; a plain place has no ticket box', async () => {
    const poll = show({ options: [opt({ title: 'Comedy', business: 'Wiseguys', deal_type: 'recurring', price_info: 'Tickets from $20', deal_id: 'e2', part: 0 })], tickets: [] });
    await withPlan(poll, { deals: [{ id: 'e2', source_url: 'http://insecure.example.com', businesses: {} }] }, async t => {
      await t.waitCall('deals');
      await t.page.waitForTimeout(150);
      assert.equal(await t.text('.tix .who'), '🎟️ Nobody’s said they have a ticket yet');
      assert.equal(await count(t, '.tix a'), 0);
    });
    await withPlan(dinnerDrinks(), async t => assert.equal(await count(t, '.tix'), 0));
  });
});

describe('show nights: rides and a festival lineup', () => {
  const fest = (over = {}) => makePoll({ parts: [{ name: 'Show', time: '19:00' }],
    options: [opt({ title: 'Block Party', business: 'Kilby Court', deal_type: 'limited_run', start_time: '12:00:00', valid_from: '2027-05-15', deal_id: 'f1', part: 0 })],
    tickets: [], ...over });
  const lineup = { festival: true, lineup: [{ name: 'Opener', start: '18:00', stage: 'Main' }, { name: 'Headliner', start: '21:00', stage: 'Main' }, { name: 'Sunday Act', date: '2027-05-16', start: '20:00' }] };
  const rpc = rides => ({
    get_poll_rides: () => rides,
    set_poll_ride: (b) => { const rest = rides.filter(r => !r.mine); rides = b.p_role ? [...rest, { name: b.p_name, role: b.p_role, seats: b.p_role === 'drive' ? b.p_seats : null, mine: true }] : rest; return rides; },
    deal_show: () => lineup,
    get_poll_sets: () => [{ deal_id: 'f1', set_key: '|Main|21:00|headliner', name: 'Ana', mine: false }],
    toggle_poll_set: (b) => [{ deal_id: 'f1', set_key: '|Main|21:00|headliner', name: 'Ana', mine: false }, { deal_id: 'f1', set_key: b.p_set_key, name: b.p_name, mine: true }],
  });
  test('who can drive and who needs a ride; seats', async () => {
    await withPlan(fest(), { name: 'Sam', rpc: rpc([{ name: 'Ana', role: 'need', seats: null, mine: false }]) }, async t => {
      await t.page.waitForSelector('#step-rides');
      assert.equal(await t.text('#step-rides .m'), 'Ana needs a ride · 1 more seat needed');
      await t.page.click('[data-ride="drive"]');
      assert.deepEqual(await t.waitCall('set_poll_ride'), { p_code: CODE, p_voter_key: VOTER, p_name: 'Sam', p_role: 'drive', p_seats: 3 });
      await t.page.waitForSelector('[data-seats="2"]');
      assert.equal(await t.text('#step-rides .m'), 'You can drive (3 seats) · Ana needs a ride');
      await t.page.click('[data-seats="1"]');
      await t.waitCall('set_poll_ride', 2);
      assert.equal(t.calls('set_poll_ride')[1].p_seats, 1);
    });
  });
  test('a festival’s lineup: days, who’s seeing what, pick a set', async () => {
    await withPlan(fest(), { name: 'Sam', rpc: rpc([]) }, async t => {
      await t.page.waitForSelector('[data-fest="f1"]');
      await t.page.click('[data-fest="f1"]');
      await t.page.waitForSelector('[data-setkey]');
      assert.equal(await count(t, '[data-festday]'), 2);
      assert.equal(await count(t, '[data-setkey]'), 2, 'the first day’s sets');
      assert.match(await t.text('[data-setkey="|Main|21:00|headliner"]'), /Headliner[\s\S]*👥 Ana/);
      await t.page.click('[data-setkey="|Main|18:00|opener"]');
      assert.deepEqual(await t.waitCall('toggle_poll_set'), { p_code: CODE, p_voter_key: VOTER, p_deal_id: 'f1', p_set_key: '|Main|18:00|opener', p_name: 'Sam' });
      await t.page.waitForSelector('[data-setkey="|Main|18:00|opener"].on');
      await t.page.click('[data-festday="1"]');
      await t.page.waitForSelector('[data-setkey="2027-05-16||20:00|sunday act"]');
    });
  });
  test('no rides box when the database doesn’t have rides yet, or no show is in the plan', async () => {
    await withPlan(fest(), async t => { await t.waitCall('get_poll_rides'); await t.page.waitForTimeout(150); assert.equal(await count(t, '#step-rides'), 0); });
    await withPlan(dinnerDrinks(), async t => assert.equal(await count(t, '#step-rides'), 0));
  });
});

describe('just the plan until you suggest a change', () => {
  const SUGGEST = ['[data-suggest]', '#fab', '#stopopen', '[data-pmore]', '#daymore', '#addtime', '#zoom', '[data-planday]'];
  const shown = async t => { const out = []; for (const sel of SUGGEST) if (await count(t, sel)) out.push(sel); return out; };
  test('friends see the plan, the votes and "✏️ Suggest a change", none of the ways to change it', async () => {
    await withPlan(dinnerDrinks({ counts: [2, 1, 0] }), async t => {
      assert.deepEqual(await shown(t), []);
      assert.equal(await count(t, '.opt[data-i]'), 3, 'the places are still there to vote on');
      assert.match(await t.text('#changeplan'), /Suggest a change\s+A new time, day or place/);
      await t.page.click('#changeplan');
      assert.ok((await shown(t)).includes('[data-suggest]'));
      assert.ok((await shown(t)).includes('#fab'));
      assert.match(await t.text('#changeplan'), /Done suggesting/);
      await t.page.click('[data-suggest="0"]');
      await t.page.click('#changeplan');
      assert.deepEqual(await shown(t), [], 'Done closes everything');
    });
  });
  test('no button once it’s locked in or closed', async () => {
    await withPlan(dinnerDrinks({ final: { parts: [0, 2], day: FRI } }), async t => assert.equal(await count(t, '#changeplan'), 0));
    await withPlan(dinnerDrinks({ closed: true }), async t => assert.equal(await count(t, '#changeplan'), 0));
  });
});

describe('organizers', () => {
  test('friends (not organizers) see no organizer controls', async () => {
    await withPlan(dinnerDrinks({ counts: [2, 1, 0] }), async t => {
      for (const sel of ['#lockin', '#edittoggle', '#invitemore', '#unlockbtn', '[data-rmstop]']) assert.equal(await count(t, sel), 0, sel);
    });
    await withPlan(dinnerDrinks({ final: { parts: [0, 2], day: FRI } }), async t => assert.equal(await count(t, '#unlockbtn'), 0));
  });

  test('the creator is an organizer unless the database says otherwise', async () => {
    await withPlan(dinnerDrinks({ is_organizer: undefined, is_creator: true }), async t => {
      assert.equal(await count(t, '#lockin'), 1);
      assert.equal(await count(t, '#invitemore'), 1);
    });
    await withPlan(dinnerDrinks({ is_organizer: false, is_creator: true }), async t => assert.equal(await count(t, '#lockin'), 0));
  });

  test('friends can invite friends: the same link, saying who it’s from', async () => {
    const shared = async t => {
      await t.page.evaluate(() => { window.__shared = []; navigator.share = async d => { window.__shared.push(d.text); }; });
      await t.page.click('#invitefriend');
      await t.page.waitForFunction(() => window.__shared.length === 1);
      return t.page.evaluate(() => window.__shared[0]);
    };
    await withPlan(dinnerDrinks({ counts: [2, 1, 0] }), { name: 'Sam' }, async t => {
      assert.equal(await count(t, '#invitemore'), 0);
      assert.match(await t.text('#invitebox'), /Invite someone/);
      const text = await shared(t);
      assert.match(text, /^Sam invited you$/m);
      assert.match(text, /Vote, suggest a place or another time\. No app needed 👇\n.*vote\.html\?p=test123$/); // the link last, on its own line
    });
    // Locked in: "Send the plan to a friend", with just the picks.
    await withPlan(dinnerDrinks({ final: { parts: [0, 2], day: FRI } }), async t => {
      assert.match(await t.text('#invitefriend'), /Send the plan to someone/);
      const text = await shared(t);
      assert.doesNotMatch(text, /\(vote\)|invited you/);
      assert.match(text, /^✅ It’s final: Friday night[\s\S]*Directions and who’s in \(no app needed\):/);
    });
    // Organizers (co-organizers too) have the button at the top instead.
    await withPlan(dinnerDrinks({ is_organizer: true, is_creator: false }), async t => {
      assert.equal(await count(t, '#invitemore'), 1);
      assert.equal(await count(t, '#invitebox'), 0);
    });
    await withPlan(dinnerDrinks({ closed: true }), async t => assert.equal(await count(t, '#invitebox'), 0));
  });

  test('locking in says plainly who gets told, then opens the share sheet to send the plan', async () => {
    await withPlan(dinnerDrinks({ counts: [2, 1, 0], is_organizer: true }), async t => {
      assert.match(await t.text('.lockbox'), /People with the app get a notification\. Send the plan to the group so everyone knows\./);
      assert.doesNotMatch(await t.text('.lockbox'), /tells everyone/);
      await t.page.evaluate(() => { window.__shared = []; navigator.share = async d => { window.__shared.push(d.text); }; });
      await t.page.click('#lockin');
      await t.waitCall('lock_poll');
      await t.page.waitForFunction(() => window.__shared.length === 1);
      const [text] = await t.page.evaluate(() => window.__shared);
      assert.match(text, /^✅ It’s final: Friday night/); // the text says it's final, not a fresh invite
      assert.match(text, /Directions and who’s in \(no app needed\):\n.*\?p=test123$/);
      assert.equal(await t.text('.toast'), 'It’s final · send it to the group so everyone knows');
    });
  });

  test('"⭐ Also organizing" names the co-organizers, even before anyone answers', async () => {
    await withPlan(dinnerDrinks({ organizers: ['Bo', 'Cy'], voters: [{ name: 'Ann', option: 0 }], counts: [1, 0, 0] }), async t => {
      assert.equal(await t.text('.people + .who'), '⭐ Also organizing: Bo, Cy');
    });
    await withPlan(dinnerDrinks({ organizers: ['Bo'] }), async t => {
      assert.equal(await t.text('text=Also organizing'), '⭐ Also organizing: Bo');
    });
  });

  test('lock it in with clear leaders sends the winning place at each stop and the day', async () => {
    await withPlan(dinnerDrinks({ counts: [2, 1, 0], is_organizer: true }), async t => {
      await t.page.click('#lockin');
      const b = await t.waitCall('lock_poll');
      assert.deepEqual(b, { p_code: CODE, p_creator_key: VOTER, p_final: { parts: [0, 2], day: FRI } });
      assert.equal(t.state.dialogs.at(-1).message, 'Make it final for Friday, Nov 27? Voting stops and people with the app get a notification. Then send the plan to the group so everyone knows.');
      await t.page.waitForSelector('.final');
      assert.equal(await count(t, '#unlockbtn'), 1);
      assert.equal(await count(t, '#lockin'), 0);
    });
  });

  test('lock it in on a tie asks which place', async () => {
    await withPlan(dinnerDrinks({ counts: [1, 1, 0], is_organizer: true }), async t => {
      await t.page.click('#lockin');
      await t.page.waitForSelector('#pick-t');
      assert.equal(await t.text('#pick-t'), '5:30pm · Dinner');
      assert.match(await t.text('.askname .m'), /It’s a tie/);
      assert.equal(await t.page.locator('#pick-ok').isDisabled(), true);
      await t.page.click('.askname [data-k="1"]');
      await t.page.click('#pick-ok');
      assert.deepEqual((await t.waitCall('lock_poll')).p_final, { parts: [1, 2], day: FRI });
    });
  });

  test('cancelling the pick locks nothing', async () => {
    await withPlan(dinnerDrinks({ counts: [1, 1, 0], is_organizer: true }), async t => {
      await t.page.click('#lockin');
      await t.page.click('#pick-no');
      await t.page.waitForTimeout(150);
      assert.equal(t.calls('lock_poll').length, 0);
      assert.equal(t.state.dialogs.length, 0);
    });
  });

  test('lock it in with a tied day asks which day', async () => {
    await withPlan(friWithSat({ counts: [2, 0, 0], time_counts: [2, 2], is_organizer: true }), async t => {
      await t.page.click('#lockin');
      await t.page.waitForSelector('#pick-t');
      assert.equal(await t.text('#pick-t'), 'Which day?');
      assert.deepEqual(await texts(t, '.askname [data-k] .t'), ['Friday, Nov 27', 'Saturday, Nov 28']);
      await t.page.click('.askname [data-k="1"]');
      await t.page.click('#pick-ok');
      assert.deepEqual((await t.waitCall('lock_poll')).p_final, { parts: [0, 2], day: SAT });
    });
  });

  test('lock it in uses the times the group picked when the organizer agrees', async () => {
    const poll = dinnerDrinks({ counts: [2, 1, 0], is_organizer: true, part_times: [{ part: 1, time: '21:00', n: 3, names: ['A', 'B', 'C'], mine: false }] });
    await withPlan(poll, async t => {
      await t.page.click('#lockin');
      const b = await t.waitCall('lock_poll');
      assert.match(t.state.dialogs[0].message, /8pm → 9pm/);
      assert.deepEqual(b.p_final, { parts: [0, 2], times: [null, '21:00'], day: FRI });
    });
  });

  test('a plain vote locks in the leading place', async () => {
    const poll = makePoll({ options: [opt(), opt(), opt()], counts: [0, 2, 1], is_organizer: true });
    await withPlan(poll, async t => {
      await t.page.click('#lockin');
      assert.deepEqual((await t.waitCall('lock_poll')).p_final, { option: 1, day: FRI });
    });
  });

  test('a plan for each day: keeping the leading day takes the other day’s stops out first', async () => {
    const poll = eachDay({ time_counts: [1, 2], is_organizer: true });
    await withPlan(poll, async t => {
      await t.page.click('#lockin');
      await t.page.waitForSelector('#pick-t');
      assert.equal(await t.text('#pick-t'), 'Which day’s plan?');
      await t.page.click('#pick-ok'); // Saturday is picked already
      const b = await t.waitCall('lock_poll');
      assert.deepEqual(t.calls('remove_poll_stop'), [{ p_code: CODE, p_creator_key: VOTER, p_part: 1 }, { p_code: CODE, p_creator_key: VOTER, p_part: 0 }]);
      assert.deepEqual(b.p_final, { parts: [0], day: SAT });
    });
  });

  test('a plan for each day: keeping the original day (stops with no date) locks that day, not the leading one', async () => {
    const poll = makePoll({ plan_day: FRI, is_organizer: true,
      parts: [{ name: 'Dinner', time: '18:00' }, { name: 'Dinner', time: '18:00', date: SAT }],
      options: [opt({ business: 'Zest', part: 0 }), opt({ business: 'Grill', part: 1 })],
      times: [{ day: FRI, time: '18:00', planned: true }, { day: SAT, time: '18:00' }], time_counts: [1, 2], time_people: 3 });
    await withPlan(poll, async t => {
      assert.equal(await t.raw('.box h2'), '🗓️ The plan for each day · Fri or Sat');
      await t.page.click('#lockin');
      await t.page.waitForSelector('#pick-t');
      await t.page.click('.askname [data-k="0"]'); // Friday
      await t.page.click('#pick-ok');
      const b = await t.waitCall('lock_poll');
      assert.deepEqual(t.calls('remove_poll_stop').map(x => x.p_part), [1]);
      assert.deepEqual(b.p_final, { parts: [0], day: FRI });
    });
  });

  test('unlock sends lock_poll with no final plan', async () => {
    await withPlan(dinnerDrinks({ final: { parts: [0, 2], day: FRI }, is_organizer: true }), async t => {
      await t.page.click('#unlockbtn');
      assert.deepEqual(await t.waitCall('lock_poll'), { p_code: CODE, p_creator_key: VOTER, p_final: null });
      await t.page.waitForSelector('#lockin');
    });
  });

  test('an organizer can take a stop out (after a confirm)', async () => {
    await withPlan(dinnerDrinks({ is_organizer: true }), async t => {
      await t.page.click('#edittoggle');
      await t.page.click('[data-rmstop="1"]');
      assert.deepEqual(await t.waitCall('remove_poll_stop'), { p_code: CODE, p_creator_key: VOTER, p_part: 1 });
      await t.page.waitForFunction(() => document.querySelectorAll('.night-row').length === 1);
    });
  });
});

describe('times and days', () => {
  test('ticking a stop’s time calls toggle_part_time', async () => {
    await withPlan(dinnerDrinks(), { name: 'Sam' }, async t => {
      await t.page.click('[data-ptime="1|20:00"]');
      assert.deepEqual(await t.waitCall('toggle_part_time'), { p_code: CODE, p_voter_key: VOTER, p_part: 1, p_time: '20:00', p_name: 'Sam' });
      await t.page.waitForSelector('[data-ptime="1|20:00"].on');
      await suggest(t);
      await t.page.click('[data-pmore="0"]');
      await t.page.click('[data-ptime="0|18:30"]');
      assert.deepEqual(await t.waitCall('toggle_part_time', 2), { p_code: CODE, p_voter_key: VOTER, p_part: 0, p_time: '18:30', p_name: 'Sam' });
    });
  });

  test('Which day?: tick a day, or suggest another one', async () => {
    await withPlan(friWithSat(), { name: 'Sam' }, async t => {
      await t.page.click('#step-day [data-time="1"]');
      assert.deepEqual(await t.waitCall('toggle_time'), { p_code: CODE, p_voter_key: VOTER, p_index: 1, p_name: 'Sam' });
    });
    await withPlan(dinnerDrinks(), { name: 'Sam' }, async t => {
      await suggest(t);
      await t.page.click('#daymore');
      await t.page.click(`[data-dayadd="${SAT}"]`);
      assert.deepEqual(await t.waitCall('add_poll_time'), { p_code: CODE, p_voter_key: VOTER, p_day: SAT, p_time: '17:30', p_name: 'Sam', p_planned_day: FRI, p_planned_time: '17:30' });
      await t.page.waitForFunction(() => document.querySelectorAll('#step-day [data-time]').length === 2);
    });
  });

  test('an organizer moves a place to another stop or to a new time', async () => {
    await withPlan(dinnerDrinks({ is_organizer: true }), async t => {
      await t.page.click('#edittoggle');
      await t.page.click('[data-move="1"]');
      await t.page.click('[data-moveto="1|1"]');
      assert.deepEqual(await t.waitCall('move_poll_option'), { p_code: CODE, p_creator_key: VOTER, p_option: 1, p_to_part: 1 });
      await t.page.click('[data-move="1"]');
      await t.page.click('[data-movenew="1|18:30"]');
      assert.deepEqual(await t.waitCall('move_poll_option', 2), { p_code: CODE, p_creator_key: VOTER, p_option: 1, p_time: '18:30', p_stop_name: null }); // no day: the vote picks it
    });
  });
});

describe('more ways to add', () => {
  test('an idea chip fills in the title', async () => {
    await withPlan(dinnerDrinks(), { name: 'Sam' }, async t => {
      await openAdd(t);
      await t.page.fill('#ownplace', 'Liberty Park');
      await t.page.click('[data-ownidea="Picnic"]');
      assert.equal(await t.page.inputValue('#owntitle'), 'Picnic');
      assert.equal(await t.page.inputValue('#ownplace'), 'Liberty Park');
      assert.equal(await count(t, '[data-ownidea="Picnic"].on'), 1);
    });
  });

  test('typing your own stop while the nearby list loads keeps the typing going', async () => {
    const slow = async () => { await new Promise(r => setTimeout(r, 2000)); return [nearRow({ title: 'Lunch special' })]; };
    await withPlan(makePoll({ plan_day: TODAY, parts: [{ name: 'Dinner', time: '19:00' }], options: [opt({ part: 0 })] }), { name: 'Sam', rpc: { deals_near_v3: slow } }, async t => {
      await suggest(t);
      await t.page.click('#fab');
      await t.page.click('#owntitle');
      await t.page.keyboard.type('Bow');
      await t.page.waitForSelector('.pick');
      await t.page.keyboard.type('ling');
      assert.equal(await t.page.inputValue('#owntitle'), 'Bowling');
    });
  });

  test('a park chip adds a walk with its place and map spot', async () => {
    await withPlan(dinnerDrinks(), { name: 'Sam' }, async t => {
      await openAdd(t);
      await t.page.click('[data-park="0"]');
      await t.page.click('#when-ok');
      const b = await t.waitCall('add_poll_stop');
      assert.equal(b.p_title, 'Walk in Liberty Park'); assert.equal(b.p_place, 'Liberty Park, Salt Lake City');
      assert.equal(b.p_lat, 40.7457); assert.equal(b.p_stop_name, 'A walk');
    });
  });

  test('a plain vote: your own idea can join the other options', async () => {
    await withPlan(makePoll({ options: [opt(), opt()] }), { name: 'Sam' }, async t => {
      await openAdd(t);
      await t.page.fill('#owntitle', 'Games at Sam’s');
      await t.page.click('#ownadd');
      await t.page.click('[data-wpart="vote"]');
      assert.equal(await t.text('#when-ok'), 'Add it to the vote');
      await t.page.click('#when-ok');
      assert.deepEqual(await t.waitCall('add_poll_option'), { p_code: CODE, p_voter_key: VOTER, p_name: 'Sam', p_title: 'Games at Sam’s', p_place: null, p_lat: null, p_lng: null });
    });
  });

  test('"＋ Add to Fri" in a plan for each day offers only Friday’s stops to join', async () => {
    await withPlan(eachDay(), { name: 'Sam' }, async t => {
      await suggest(t);
      await t.page.click(`[data-planday="${FRI}"]`);
      await t.page.fill('#owntitle', 'Bowling');
      await t.page.click('#ownadd');
      assert.deepEqual(await texts(t, '[data-wpart]'), ['Fri 6pm · Dinner', 'Fri 8pm · Drinks']);
      assert.equal(await t.text('#when-ok'), 'Suggest it at 8pm');
      await t.page.click('#when-ok');
      const b = await t.waitCall('add_poll_stop');
      assert.equal(b.p_stop_date, FRI); assert.equal(b.p_stop_time, '20:00');
    });
  });

  test('the When sheet does not offer a time that has passed today', async () => {
    const poll = makePoll({ plan_day: TODAY, parts: [{ name: 'Lunch', time: '13:00' }], options: [opt({ part: 0 })] });
    await withPlan(poll, { name: 'Sam', now: '2026-11-26T14:10:00-07:00' }, async t => {
      await openAdd(t);
      await t.page.fill('#owntitle', 'Coffee');
      await t.page.click('#ownadd');
      assert.equal(await t.text('#when-ok'), 'Suggest it at 2:30pm');
      await t.page.click('#when-dn');
      assert.equal(await t.text('#when-ok'), 'Suggest it at 2:30pm');
      await t.page.click('#when-up');
      assert.equal(await t.text('#when-ok'), 'Suggest it at 3pm');
      await t.page.click(`[data-wday="${TODAY}"]`);
      assert.equal(await t.text('#when-ok'), 'Suggest it at 3pm');
    });
  });
});

describe('comments', () => {
  test('a stop’s thread: the place chip prefixes "About <place>: " and keeps what you typed', async () => {
    await withPlan(dinnerDrinks(), { name: 'Sam' }, async t => {
      await t.page.click('[data-thread="0"]');
      await t.page.fill('#note-0', 'Can we sit outside?');
      assert.deepEqual(await texts(t, '[data-about^="0|"]'), ['🕒 5:30pm', 'Zest', 'Nonna']);
      await t.page.click('[data-about="0|1"]');
      assert.equal(await t.page.getAttribute('#note-0', 'placeholder'), 'Say something about Nonna');
      assert.equal(await t.page.inputValue('#note-0'), 'Can we sit outside?');
      await t.page.click('[data-postpart="0"]');
      assert.deepEqual(await t.waitCall('add_poll_comment'), { p_code: CODE, p_voter_key: VOTER, p_name: 'Sam', p_body: 'About Nonna: Can we sit outside?', p_part: 0 });
      await t.page.waitForSelector('.thread .cnote');
      assert.match(await t.text('.thread'), /About Nonna: Can we sit outside\?/);
    });
  });

  test('a comment about the time itself has no prefix', async () => {
    await withPlan(dinnerDrinks(), { name: 'Sam' }, async t => {
      await t.page.click('[data-thread="1"]');
      await t.page.fill('#note-1', 'Can we do 8:30?');
      await t.page.click('[data-postpart="1"]');
      const b = await t.waitCall('add_poll_comment');
      assert.equal(b.p_body, 'Can we do 8:30?'); assert.equal(b.p_part, 1);
    });
  });

  test('the 200-note cap says so; the per-minute limit still says to wait', async () => {
    for (const [msg, want] of [['this vote has too many comments', 'This plan has reached its 200-note limit.'],
      ['too many comments; try again in a few minutes', 'That’s a lot of comments. Try again in a few minutes.']]) {
      await withPlan(dinnerDrinks(), { name: 'Sam', rpc: { add_poll_comment: () => fail(msg) } }, async t => {
        await t.page.click('[data-thread="1"]');
        await t.page.fill('#note-1', 'hi');
        await t.page.click('[data-postpart="1"]');
        assert.equal(await t.waitDialog(), want);
      });
    }
  });

  test('deleting your own note asks first', async () => {
    const poll = dinnerDrinks({ comments: [{ id: 7, name: 'Sam', body: 'hi', part: null, at: ago(60e3), mine: true }] });
    await withPlan(poll, { name: 'Sam' }, async t => {
      await t.page.click('[data-del="7"]');
      assert.deepEqual(await t.waitCall('delete_poll_comment'), { p_code: CODE, p_voter_key: VOTER, p_id: 7 });
      assert.equal(t.state.dialogs[0].message, 'Delete your note?');
    });
  });
});

describe('times that have passed today', () => {
  const lateLunch = () => makePoll({ plan_day: TODAY, is_organizer: true, parts: [{ name: 'Lunch', time: '13:00' }, { name: 'Coffee', time: '15:00' }],
    options: [opt({ part: 0, business: 'Deli' }), opt({ part: 1, business: 'Cafe' })] });
  const at210 = '2026-11-26T14:10:00-07:00';
  test('a stop whose time has gone says so', async () => {
    await withPlan(lateLunch(), { now: at210 }, async t => {
      assert.match(await t.text('.night-row'), /⏰ 1pm has already passed today/);
      assert.doesNotMatch((await texts(t, '.night-row'))[1], /already passed/);
    });
  });

  test('other-time chips skip times already gone', async () => {
    await withPlan(lateLunch(), { now: at210 }, async t => {
      await suggest(t);
      await t.page.click('[data-pmore="1"]');
      const chips = await t.page.locator('[data-ptime^="1|"]').evaluateAll(bs => bs.map(b => b.dataset.ptime.split('|')[1]));
      assert.ok(chips.includes('14:30'));
      assert.ok(chips.filter(x => x !== '15:00').every(x => x > '14:10'), chips.join());
    });
  });

  test('move-to-a-new-time chips skip times already gone', async () => {
    await withPlan(lateLunch(), { now: at210 }, async t => {
      await t.page.click('#edittoggle');
      await t.page.click('[data-move="1"]');
      const chips = await t.page.locator('[data-movenew^="1|"]').evaluateAll(bs => bs.map(b => b.dataset.movenew.split('|')[1]));
      assert.equal(chips[0], '14:30');
      assert.ok(chips.every(x => x > '14:10'));
    });
  });

  test('on another day nothing is left out', async () => {
    await withPlan({ ...lateLunch(), plan_day: FRI }, { now: at210 }, async t => {
      await suggest(t);
      await t.page.click('[data-pmore="1"]');
      const chips = await t.page.locator('[data-ptime^="1|"]').evaluateAll(bs => bs.map(b => b.dataset.ptime.split('|')[1]));
      assert.ok(chips.includes('12:00'));
    });
  });

  test('"today" is Salt Lake City’s date even in another time zone', async () => {
    // 8pm Thursday in Utah is already Friday noon in Tokyo.
    await withPlan(dinnerDrinks(), { timezoneId: 'Asia/Tokyo', now: '2026-11-26T20:00:00-07:00' }, async t => {
      assert.equal(await t.raw('.box h2'), '🌃 Your night · Fri, Nov 27');
    });
    await withPlan(dinnerDrinks({ plan_day: TODAY }), { timezoneId: 'Asia/Tokyo', now: '2026-11-26T15:00:00-07:00' }, async t => {
      assert.equal(await t.raw('.box h2'), '🌃 Your night · Tonight');
    });
  });
});

describe('escaping', () => {
  test('names, titles and notes with markup or quotes show as text', async () => {
    const bad = '<img src=x onerror="window.__x=1">';
    const poll = dinnerDrinks({
      title: bad, organizers: ['<i>o</i>'],
      options: [opt({ title: `Tom's "Best" <b>Tacos</b>`, business: '<script>window.__x=2</script>', part: 0, added_by: bad }), opt({ part: 0, business: 'B' }), opt({ part: 1, business: `"><svg onload=window.__x=3>` })],
      voters: [{ name: '<script>window.__x=4</script>', option: 0 }], counts: [1, 0, 0], voter_count: 1,
      rsvp: { in: [bad], maybe: [], out: [] },
      comments: [{ id: 1, name: bad, body: `"><img src=x onerror=window.__x=5>`, part: null, at: ago(60e3), mine: false }, { id: 2, name: 'x', body: '<u>u</u>', part: 0, at: ago(60e3), mine: false }],
      activity: [{ line: '<svg onload=window.__x=6>', at: ago(60e3) }],
      part_times: [{ part: 0, time: '18:00', n: 1, names: [bad], mine: false, added_by: bad }],
      tickets: [], times: [{ day: FRI, time: '17:30', planned: true, added_by: bad }], time_voters: [{ name: bad, time: 0 }], time_counts: [1],
    });
    await withPlan(poll, async t => {
      await t.page.waitForTimeout(200);
      assert.equal(await t.page.evaluate(() => window.__x), undefined);
      assert.equal(await count(t, '#app img, #app svg, #app script, #app u, #app i'), 0);
      assert.equal(await t.text('h1'), bad);
      assert.match(await t.text('#app'), /Tom's "Best" <b>Tacos<\/b>/);
      assert.match(await t.text('#app'), /"><img src=x onerror=window.__x=5>/);
      assert.match(await t.text('.thread'), /<u>u<\/u>/);
      // The sheets build their own markup too.
      await openAdd(t);
      await t.page.fill('#owntitle', '<img src=x onerror=window.__x=7>');
      await t.page.click('#ownadd');
      await t.page.click('#askname-skip');
      assert.equal(await t.text('#when-t'), 'When for <img src=x onerror=window.__x=7>?');
      assert.equal(await count(t, '.askname img'), 0);
      assert.equal(await t.page.evaluate(() => window.__x), undefined);
    });
  });
});

describe('rain checks and running late', () => {
  const rainy = (over = {}) => dinnerDrinks({ rsvp: { in: ['Ann'], maybe: [], out: ['Bo', 'Sam'] }, rain_checks: ['Sam'], my_rain_check: false, late: [], rain_day: null, ...over });

  test('a friend’s rain check is shown apart from “can’t”, and the button calls set_rain_check', async () => {
    const rpc = { set_rain_check: (b, s) => { s.poll.my_rain_check = b.p_on; s.poll.rain_checks = b.p_on ? ['Sam', 'Kai'] : ['Sam']; s.poll.rsvp.out = b.p_on ? ['Bo', 'Sam', 'Kai'] : ['Bo', 'Sam']; s.poll.my_rsvp = b.p_on ? 'out' : null; return s.poll; } };
    await withPlan(rainy(), { name: 'Kai', rpc }, async t => {
      const box = await t.text('#step-in');
      assert.match(box, /1 in · 1 can’t · 1 rain check/);
      assert.match(box, /😕 Bo\n/); assert.match(box, /🌧️ Rain check: Sam/);
      await t.page.click('#raincheck');
      assert.deepEqual(await t.waitCall('set_rain_check'), { p_code: CODE, p_voter_key: VOTER, p_on: true, p_name: 'Kai' });
      await t.page.waitForSelector('#raincheck.on');
      assert.equal(await count(t, '[data-rsvp="out"].on'), 0, '“Can’t” isn’t marked too');
      assert.match(await t.text('#step-in'), /2 rain checks/);
      await t.page.click('#raincheck');
      assert.equal((await t.waitCall('set_rain_check', 2)).p_on, false);
    });
  });

  test('Can’t after a rain check is a plain no, not a blank', async () => {
    await withPlan(rainy({ my_rain_check: true, my_rsvp: 'out', rain_checks: ['Sam', 'Kai'], rsvp: { in: ['Ann'], maybe: [], out: ['Bo', 'Sam', 'Kai'] } }), { name: 'Kai' }, async t => {
      await t.page.click('[data-rsvp="out"]');
      assert.equal((await t.waitCall('set_down')).p_status, 'out');
    });
  });

  test('no rain check button against an older database', async () => {
    await withPlan(dinnerDrinks(), { name: 'Kai' }, async t => assert.equal(await count(t, '#raincheck'), 0));
  });

  test('running late: shown on the plan’s day, calls set_late, and On time clears it', async () => {
    const rpc = { set_late: (b, s) => { s.poll.late = b.p_minutes ? [{ name: 'Kai', minutes: b.p_minutes, at: NOW, mine: true }] : []; return s.poll; } };
    await withPlan(rainy({ final: { parts: [0, 2], day: TODAY }, plan_day: TODAY, late: [{ name: 'Ann', minutes: 10, at: NOW, mine: false }] }), { name: 'Kai', rpc }, async t => {
      assert.match(await t.text('.final'), /⏰ Ann’s running 10 min late · said 12:00pm/);
      await t.page.click('[data-late="15"]');
      assert.deepEqual(await t.waitCall('set_late'), { p_code: CODE, p_voter_key: VOTER, p_minutes: 15, p_name: 'Kai' });
      await t.page.waitForSelector('[data-late="0"]');
      assert.match(await t.text('.final'), /You’re running 15 min late/);
      await t.page.click('[data-late="0"]');
      assert.equal((await t.waitCall('set_late', 2)).p_minutes, null);
    });
  });

  test('running late isn’t offered before the plan’s day', async () => {
    await withPlan(rainy({ final: { parts: [0, 2], day: FRI } }), { name: 'Kai' }, async t => assert.equal(await count(t, '[data-late]'), 0));
  });

  test('an organizer’s rain check on the plan asks first, then calls rain_check_poll', async () => {
    const rpc = { rain_check_poll: (b, s) => { s.poll.final = null; s.poll.rain_day = FRI; return s.poll; } };
    await withPlan(rainy({ final: { parts: [0, 2], day: FRI }, is_creator: true, is_organizer: true, times: [] }), { name: 'Kai', rpc }, async t => {
      await t.page.click('#rainplan');
      assert.match(await t.waitDialog(), /Take a rain check\? .*Fri’s votes are cleared/);
      assert.deepEqual(await t.waitCall('rain_check_poll'), { p_code: CODE, p_creator_key: VOTER });
      await t.page.waitForFunction(() => /Rain check on Fri/.test(document.body.textContent));
      const day = await t.text('#step-day');
      assert.match(day, /Suggest a day that works/);
      assert.doesNotMatch(day, /The plan · tap if it works/, 'the rained-out day isn’t offered as the plan');
    });
  });

  test('cancelling the plan rain check changes nothing', async () => {
    await withPlan(rainy({ final: { parts: [0, 2], day: FRI }, is_creator: true, is_organizer: true }), { name: 'Kai', onDialog: d => d.dismiss() }, async t => {
      await t.page.click('#rainplan');
      await t.waitDialog();
      await t.page.waitForTimeout(150);
      assert.equal(t.calls('rain_check_poll').length, 0);
    });
  });

  test('friends don’t get the plan rain check; the rained-out day is marked in Which day?', async () => {
    await withPlan(rainy({ final: { parts: [0, 2], day: FRI } }), { name: 'Kai' }, async t => assert.equal(await count(t, '#rainplan'), 0));
    await withPlan(rainy({ rain_day: FRI, times: [{ day: FRI, time: '17:30', planned: true }, { day: SAT, time: '17:30' }], time_counts: [0, 1], time_people: 1 }), { name: 'Kai' }, async t => {
      assert.match(await t.text('#step-day'), /Friday[^]*🌧️ Rained out/);
    });
  });
});

describe('Potluck plans', () => {
  const potluck = (over = {}) => makePoll({ title: 'Friendsgiving', parts: [{ name: 'Potluck', time: '18:00' }],
    options: [opt({ title: 'Sam’s place', business: '12 E 400 S', own: true, deal_id: null, part: 0 }), opt({ title: 'Jo’s place', business: null, own: true, deal_id: null, part: 0 })],
    rsvp: { in: ['Sam', 'Jo', 'Ann'], maybe: [], out: [] }, part_times: [], ...over });
  const items = () => [{ id: 1, name: 'Sam', item: 'Funeral potatoes', mine: false }, { id: 2, name: 'Jo', item: '<img src=x onerror=alert(1)>', mine: false }, { id: 3, name: 'Me', item: 'Apple pie', mine: true }];

  test('shows who’s bringing what, escaped, with counts and the headcount', async () => {
    await withPlan(potluck(), { name: 'Me', rpc: { get_poll_bring: () => items() } }, async t => {
      await t.page.waitForSelector('#step-bring .bringrow');
      const txt = await t.page.locator('#step-bring').innerText();
      assert.match(txt, /Who’s bringing what/);
      assert.match(txt, /3 coming · 3 bringing something/);
      assert.match(txt, /Sam · Funeral potatoes/);
      assert.match(txt, /You · Apple pie/);
      assert.match(txt, /<img src=x/);                                  // shown as text, not markup
      assert.equal(await count(t, '#step-bring img'), 0);
      assert.match(await t.page.locator('[data-bringchip="Side"]').innerText(), /Side · 1/);
      assert.match(await t.page.locator('[data-bringchip="Dessert"]').innerText(), /Dessert · 1/);
      assert.equal(await count(t, '[data-bringdel]'), 1);                 // only your own item
      assert.equal(t.state.dialogs.length, 0);
    });
  });
  test('adding and removing send the right calls', async () => {
    let list = items();
    await withPlan(potluck(), { name: 'Me', rpc: {
      get_poll_bring: () => list,
      add_poll_bring: b => (list = [...list, { id: 9, name: 'Me', item: b.p_item, mine: true }]),
      remove_poll_bring: b => (list = list.filter(x => x.id !== b.p_id)),
    } }, async t => {
      await t.page.waitForSelector('#bringitem');
      await t.page.click('[data-bringchip="Drinks"]');
      await t.page.fill('#bringitem', 'Lemonade');
      await t.page.click('#bringadd');
      const add = await t.waitCall('add_poll_bring');
      assert.equal(add.p_item, 'Lemonade');
      assert.equal(add.p_name, 'Me');
      await t.page.waitForFunction(() => /Lemonade/.test(document.getElementById('step-bring').textContent));
      await t.page.click('[data-bringdel="3"]');
      const rm = await t.waitCall('remove_poll_bring');
      assert.equal(rm.p_id, 3);
    });
  });
  test('no list on plans without a potluck stop; offer-your-place box on a potluck', async () => {
    await withPlan(dinnerDrinks(), { name: 'Me' }, async t => {
      assert.equal(await count(t, '#step-bring'), 0);
      assert.equal(t.calls('get_poll_bring').length, 0);
    });
  });
});

describe('stops after midnight (up to 2am) are that night’s', () => {
  const late = () => makePoll({ title: 'Friday night', parts: [{ name: 'Drinks', time: '21:00' }, { name: 'Late night', time: '00:30' }],
    options: [opt({ business: 'Bar X', part: 0, deal_id: 'n1' }), opt({ business: 'Diner', part: 1, deal_id: 'n2' })] });
  test('shows 12:30am as part of the night, after 9pm', async () => {
    await withPlan(late(), { name: 'Me' }, async t => {
      const text = await t.page.textContent('body');
      assert.ok(text.includes('12:30am'), 'shows 12:30am');
      assert.ok(text.includes('Your night'), 'a night out, not a day plan');
      assert.ok(text.indexOf('9pm') < text.indexOf('12:30am'), '9pm before 12:30am');
    });
  });
  test('time rules: night order, the calendar day, and what has passed', async () => {
    await withPlan(late(), { now: '2026-11-28T01:10:00-07:00' }, async t => {
      const r = await t.page.evaluate(() => [nkey('00:30'), nextIso('2026-11-27'), ALL_TIMES.at(-1), ALL_TIMES.includes('00:30'), ALL_TIMES.includes('02:30'),
        gonePast('2026-11-27', '00:30'), gonePast('2026-11-27', '01:30'), gonePast('2026-11-28', '00:30')]);
      assert.deepEqual(r, ['24:30', '2026-11-28', '02:00', true, false, true, false, false]);
    });
  });
});

describe('the hangout', () => {
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');
  const hang = (over = {}) => dinnerDrinks({ hype: { total: 7, people: 2, mine: 0, top: [{ name: 'Ann', n: 5 }, { name: 'Bo', n: 2 }] }, photos: [], scores: [], ...over });
  const ph = (k, over = {}) => ({ id: `00000000-0000-4000-8000-00000000000${k}`, path: `${CODE}/00000000-0000-4000-8000-00000000000${k}.jpg`, name: 'Ann', caption: null, at: NOW, mine: false, ...over });

  test('the countdown counts to the first stop', async () => {
    await withPlan(hang(), { name: 'Kai' }, async t => {
      assert.match(await t.text('.hangbar'), /⏳ 1 day 5 hrs to go/);
    });
    // A 12:30am stop is late Friday night: the plan still starts at 9pm.
    await withPlan(hang({ parts: [{ name: 'Show', time: '21:00' }, { name: 'Late bite', time: '00:30' }] }), { name: 'Kai' }, async t => {
      assert.match(await t.text('.hangbar'), /⏳ 1 day 9 hrs to go/);
    });
    await withPlan(hang({ plan_day: TODAY, parts: [{ name: 'Dinner', time: '11:00' }, { name: 'Drinks', time: '20:00' }] }), { name: 'Kai' }, async t => {
      assert.match(await t.text('.hangbar'), /🎉 It’s on · started 11am/);
    });
  });

  test('adding a photo: shrinks it, uploads into the plan’s folder, then puts it on the wall with the caption', async () => {
    const rpc = { add_poll_photo: (b, s) => { s.poll.photos = [{ id: '00000000-0000-4000-8000-000000000009', path: b.p_path, name: b.p_name, caption: b.p_caption, at: NOW, mine: true }, ...s.poll.photos]; return s.poll; } };
    await withPlan(hang(), { name: 'Kai', rpc }, async t => {
      await t.page.setInputFiles('#photofile', { name: 'selfie.png', mimeType: 'image/png', buffer: PNG });
      await t.page.fill('#ph-cap', 'Pregame 🍻');
      await t.page.click('#ph-ok');
      const up = await t.waitCall('upload');
      assert.match(up.path, new RegExp(`^plan-photos/${CODE}/[0-9a-f-]{36}\\.jpg$`));
      assert.equal(up.type, 'image/jpeg');
      const add = await t.waitCall('add_poll_photo');
      assert.equal(add.p_path, up.path.replace('plan-photos/', ''));
      assert.equal(add.p_caption, 'Pregame 🍻'); assert.equal(add.p_name, 'Kai');
      await t.page.waitForSelector('.pthumb[data-photo="0"]');
      assert.equal(await count(t, '.askname'), 0, 'the sheet closes');
    });
  });

  test('a failed upload says so and adds nothing', async () => {
    await withPlan(hang(), { name: 'Kai', uploadFails: true }, async t => {
      await t.page.setInputFiles('#photofile', { name: 'a.png', mimeType: 'image/png', buffer: PNG });
      await t.page.click('#ph-ok');
      assert.match(await t.waitDialog(), /Couldn't post that/);
      assert.equal(t.calls('add_poll_photo').length, 0);
    });
  });

  test('a photo opens big; friends can report it, the person who posted it can take it down', async () => {
    const rpc = {
      report_poll_photo: (b, s) => { s.poll.photos = s.poll.photos.filter(x => x.id !== b.p_id); return s.poll; },
      remove_poll_photo: (b, s) => { s.poll.photos = s.poll.photos.filter(x => x.id !== b.p_id); return s.poll; },
    };
    await withPlan(hang({ photos: [ph(1, { caption: 'The view' }), ph(2, { name: 'Kai', mine: true })] }), { name: 'Kai', rpc }, async t => {
      await t.page.click('.pthumb[data-photo="0"]');
      assert.match(await t.text('.lightbox'), /The view[^]*📸 Ann/);
      assert.equal(await count(t, '[data-lb="rm"]'), 0);
      await t.page.click('[data-lb="next"]');
      assert.equal(await count(t, '[data-lb="report"]'), 0, 'no report on your own photo');
      await t.page.click('[data-lb="rm"]');
      assert.deepEqual(await t.waitCall('remove_poll_photo'), { p_code: CODE, p_voter_key: VOTER, p_id: ph(2).id });
      await t.page.waitForFunction(() => !document.querySelector('.lightbox'));
      await t.page.click('.pthumb[data-photo="0"]');
      await t.page.click('[data-lb="report"]');
      assert.deepEqual(await t.waitCall('report_poll_photo'), { p_code: CODE, p_voter_key: VOTER, p_id: ph(1).id });
      await t.page.waitForFunction(() => !document.querySelector('.pthumb'));
    });
  });

  test('an organizer can take down anyone’s photo', async () => {
    await withPlan(hang({ photos: [ph(1)], is_creator: true, is_organizer: true }), { name: 'Kai' }, async t => {
      await t.page.click('.pthumb[data-photo="0"]');
      assert.equal(await count(t, '[data-lb="rm"]'), 1);
    });
  });

  test('Night Out Dash: catches score, the bill costs, and the score is saved to the leaderboard', async () => {
    const rpc = { submit_poll_score: (b, s) => { s.poll.scores = [{ game: 'dash', name: 'Kai', best: b.p_score, plays: 1, mine: true }, { game: 'dash', name: 'Ann', best: 3, plays: 2, mine: false }]; return s.poll; } };
    await withPlan(hang({ scores: [{ game: 'dash', name: 'Ann', best: 3, plays: 2, mine: false }] }), { name: 'Kai', rpc }, async t => {
      assert.match(await t.text('#hangout'), /🥇 Ann\s*3/);
      await t.page.click('#playdash');
      await t.page.click('#g-go');
      await t.page.evaluate(() => { const d = document.querySelector('.game').__dash; d.hitKind('⭐'); d.hitKind('🍹'); d.hitKind('🧾'); d.hitKind('🎟️'); });
      assert.equal(await t.text('#g-score'), '5');
      await t.page.evaluate(() => document.querySelector('.game').__dash.end());
      assert.deepEqual(await t.waitCall('submit_poll_score'), { p_code: CODE, p_voter_key: VOTER, p_game: 'dash', p_score: 5, p_name: 'Kai' });
      await t.page.waitForFunction(() => /top of the plan/.test(document.getElementById('g-saved')?.textContent || ''));
      await t.page.click('#g-done');
      assert.equal(await count(t, '.game'), 0);
      assert.match(await t.text('#hangout'), /🥇 Kai \(you\)\s*5/);
      assert.match(await t.text('#playdash'), /your best 5/);
    });
  });

  test('the photo picker still works after the page refreshes while it’s open', async () => {
    const rpc = { add_poll_photo: (b, s) => { s.poll.photos = [{ id: '00000000-0000-4000-8000-000000000009', path: b.p_path, name: b.p_name, caption: null, at: NOW, mine: true }]; return s.poll; } };
    await withPlan(hang(), { name: 'Kai', rpc }, async t => {
      await t.page.click('#hangopen');
      const chooser = t.page.waitForEvent('filechooser');
      await t.page.click('#photoadd');
      const fc = await chooser;
      // The page redraws every 10 seconds; on a phone the picker is often open longer.
      await t.page.evaluate(() => render());
      await fc.setFiles({ name: 'selfie.png', mimeType: 'image/png', buffer: PNG });
      await t.page.click('#ph-ok');
      await t.waitCall('add_poll_photo');
      await t.page.waitForSelector('.pthumb[data-photo="0"]');
    });
  });

  test('the top of the page has the countdown, not the photos or the game', async () => {
    await withPlan(hang(), { name: 'Kai' }, async t => {
      assert.match(await t.text('.hangbar'), /⏳ 1 day 5 hrs to go/);
      assert.doesNotMatch(await t.text('.hangbar'), /game|Photos/i);
      assert.equal(await count(t, '.hangbar .hangchip'), 0);
    });
  });

  test('the app’s links: #hangout-game opens the game, #hangout goes to the photos', async () => {
    await withPlan(hang(), { name: 'Kai', hash: '#hangout-game' }, async t => {
      await t.page.waitForSelector('.game #g-go');
      await t.page.evaluate(() => render());
      assert.equal(await count(t, '.game'), 1, 'opens once, not on every redraw');
    });
    await withPlan(hang(), { name: 'Kai', hash: '#hangout' }, async t => {
      // At the top of the screen, or as far down as the page goes (a short page).
      await t.page.waitForFunction(() => document.getElementById('hangout').getBoundingClientRect().top < 50
        || (scrollY > 0 && scrollY + innerHeight >= document.documentElement.scrollHeight - 2));
      assert.equal(await count(t, '.game'), 0);
    });
  });

  test('folded into a small “Photos & game” button until it’s opened or has photos or scores', async () => {
    await withPlan(hang(), { name: 'Kai' }, async t => {
      assert.equal(await t.text('#hangopen'), '🎉 Photos & game ›');
      assert.equal(await count(t, '#playdash'), 0);
      assert.equal(await count(t, '#photoadd'), 0);
      await t.page.click('#hangopen');
      await t.page.waitForSelector('#playdash');
      assert.equal(await count(t, '#photoadd'), 1);
      await t.page.evaluate(() => render());
      assert.equal(await count(t, '#playdash'), 1, 'stays open across redraws');
    });
    await withPlan(hang({ photos: [ph(1)] }), { name: 'Kai' }, async t => {
      assert.equal(await count(t, '#hangopen'), 0);
      assert.equal(await count(t, '.pthumb'), 1);
    });
  });

  test('older databases: no hangout', async () => {
    await withPlan(dinnerDrinks(), { name: 'Kai' }, async t => {
      assert.equal(await count(t, '.hangbar'), 0);
      assert.equal(await count(t, '#hangout'), 0);
    });
  });
});

describe('plan updates by email', () => {
  test('no box before you answer, or on an older database', async () => {
    await withPlan(makePoll({ my_email: null }), async t => assert.equal(await count(t, '#mailbox'), 0));
    await withPlan(makePoll({ my_votes: [0] }), async t => assert.equal(await count(t, '#mailbox'), 0));
  });
  test('after answering: leave an email, then stop', async () => {
    await withPlan(makePoll({ my_votes: [0], my_email: null }), { rpc: { set_poll_email: b => b.p_email } }, async t => {
      assert.match(await t.text("#mailbox h2"), /Get updates by email/i);
      await t.page.fill('#mailin', 'not-an-email');
      await t.page.click('#mailsave');
      assert.equal(await t.waitDialog(), 'Enter your email address.');
      await t.page.fill('#mailin', 'sam@example.com');
      await t.page.click('#mailsave');
      const b = await t.waitCall('set_poll_email');
      assert.equal(b.p_email, 'sam@example.com');
      assert.equal(b.p_code, CODE);
      await t.page.waitForSelector('#mailstop');
      assert.match(await t.text('#mailbox'), /sam@example\.com/);
      await t.page.click('#mailstop');
      assert.equal((await t.waitCall('set_poll_email', 2)).p_email, null);
    });
  });
});

describe('run a plan from another device', () => {
  test('only organizers see the button; it makes a one-time link', async () => {
    await withPlan(makePoll({ is_organizer: false }), async t => assert.equal(await count(t, '#orglink'), 0));
    await withPlan(makePoll({ is_organizer: true }), { rpc: { create_poll_org_link: () => 'tok123ABC' } }, async t => {
      await t.page.evaluate(() => { Object.defineProperty(navigator, 'share', { value: undefined, configurable: true }); });
      await t.page.click('#orglink');
      assert.match(await t.waitDialog(), /one-time link/);
      const b = await t.waitCall('create_poll_org_link');
      assert.equal(b.p_code, CODE);
      const msg = await t.waitDialog(2);
      if (/Copied/.test(msg)) {
        const copied = await t.page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
        if (copied) assert.match(copied, /\?p=test123&org=tok123ABC$/);
      } else assert.match(msg, /other phone or computer/);
    });
  });
  test('opening the link makes this device an organizer and tidies the address', async () => {
    const poll = makePoll({ is_organizer: false });
    await withPlan(poll, { hash: '&org=tok123ABC', rpc: { accept_poll_org_link: (b, s) => ({ ...s.poll, is_organizer: true }) } }, async t => {
      const b = await t.waitCall('accept_poll_org_link');
      assert.equal(b.p_token, 'tok123ABC');
      assert.equal(b.p_code, CODE);
      await t.page.waitForSelector('#orglink');
      assert.doesNotMatch(await t.page.evaluate(() => location.search), /org=/);
    });
  });
  test('a used or expired link says so', async () => {
    await withPlan(makePoll({}), { hash: '&org=oldtoken', rpc: { accept_poll_org_link: () => ({ __status: 400, __body: { message: 'that organizer link has expired; ask for a new one' } }) } }, async t => {
      assert.match(await t.waitDialog(), /expired or was already used/);
    });
  });
});

describe('a street address on your own stop', () => {
  const party = over => makePoll({ parts: [{ name: 'Party', time: '19:00' }], options: [{ title: 'Hot tub party', business: 'Sam’s place', own: true, deal_id: null, lat: null, lng: null, part: 0, ...over }] });
  test('someone not in sees there is one, with no directions', async () => {
    await withPlan(party({ address_hidden: true }), {}, async t => {
      assert.match(await t.page.textContent('#app'), /📍 Sam’s place · 🔒 Address shows once you say you’re in/);
      assert.equal(await t.page.$$eval('a[href*="google.com/maps"]', a => a.length), 0);
    });
  });
  test('someone coming sees it, and directions go to it', async () => {
    await withPlan(party({ address: '123 Example Lane, Draper', address_private: true }), {}, async t => {
      assert.match(await t.page.textContent('#app'), /🔒 123 Example Lane, Draper/);
      assert.ok(await t.page.$('a[href*="query=123%20Example%20Lane"]'));
    });
  });
});
