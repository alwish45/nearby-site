// Ski cars: parking rules for each resort and who's in the car. Used by
// ski-car.html (start one) and vote.html (the plan friends open).
//
// A ski car is an ordinary plan: one stop named "Ski car" whose own place is
// titled "Ski car to <resort>", with the "Getting there" list (poll_rides)
// saying who drives and who has a seat. Nothing extra is stored.
//
// Rules were read on Jan 1, 2027 for winter 2026-27. `url` is where each came
// from: the resort's own page, or Ski Utah's for Brighton (its own page
// couldn't be read) and TownLift's for Canyons Village and Deer Valley.
// Recheck them each season, and take a resort out rather than guess.
(() => {
  const CHECKED = 'January 1';
  const between = (ds, a, b) => ds >= a && ds <= b;
  const NEW_YEAR = ds => between(ds, '2026-12-25', '2027-01-03');
  const MONDAYS = ['2027-01-18', '2027-02-15']; // MLK Day and Presidents' Day
  const dow = ds => new Date(ds + 'T12:00:00Z').getUTCDay();
  const friToSun = ds => [0, 5, 6].includes(dow(ds)), weekend = ds => [0, 6].includes(dow(ds));
  const holiday = ds => NEW_YEAR(ds) || MONDAYS.includes(ds);

  // need: people in the car for the deal. on(day): days the rule runs. before:
  // it ends at this hour (24: all day). until: the last day to show it; where a
  // resort gives no end date, early April, and later days say to check its page. save: what the
  // deal is worth in dollars. off: what's true on other days.
  const RESORTS = [
    { key: 'parkcity', name: 'Park City Mountain', need: 4, save: 29, on: () => true, before: 12, until: '2027-04-03',
      deal: 'Four in the car park free in the First Time lot at Mountain Village. Reserve it ahead. Otherwise it’s $29.',
      url: 'https://www.parkcitymountain.com/explore-the-resort/about-the-resort/getting-here.aspx' },
    { key: 'canyons', name: 'Canyons Village', need: 4, on: () => true, before: 24, until: '2027-04-03',
      deal: 'Four in the car park free in Lots 2, 3 and 4 while the new garage is closed.',
      url: 'https://townlift.com/2026/12/where-to-park-for-resort-skiing-while-the-new-canyons-village-garage-awaits-opening-day/' },
    { key: 'solitude', name: 'Solitude', need: 4, save: 35, on: ds => friToSun(ds) || holiday(ds), before: 11, until: '2027-03-28',
      deal: 'Four in the car park free, but still reserve a spot. Otherwise it’s $35.', url: 'https://www.parksolitude.com/parkingbasics' },
    { key: 'brighton', name: 'Brighton', need: 4, save: 15, before: 12, until: '2027-04-18',
      on: ds => friToSun(ds) || between(ds, '2026-12-18', '2027-01-03') || between(ds, '2027-01-16', '2027-01-19') || between(ds, '2027-02-13', '2027-02-16'),
      deal: 'With day tickets, four in the car pay $10 instead of $25. Passholders park free. Everyone reserves ahead.', url: 'https://www.skiutah.com/resources/ski-resort-parking/' },
    { key: 'sundance', name: 'Sundance', need: 4, save: 10, on: ds => friToSun(ds) || holiday(ds), before: 14, until: '2027-04-04',
      deal: 'Four in the car park free in Lots C, D and E. Ask the attendant for a code. Otherwise it’s $10.', url: 'https://www.sundanceresort.com/parking/' },
    { key: 'powmow', name: 'Powder Mountain', need: 3, save: 12, on: ds => weekend(ds) || holiday(ds), before: 13, until: '2027-04-04',
      deal: 'Three in the car park free. Check in with the attendant. Otherwise it’s $12.', url: 'https://powdermountain.com/parking' },
    { key: 'snowbird', name: 'Snowbird', need: 3, on: () => true, before: 24, until: '2027-04-04',
      deal: 'Three in the car can use the free carpool spots. They’re first come, first served.', url: 'https://www.snowbird.com/parking' },
    { key: 'deervalley', name: 'Deer Valley', need: 3, on: ds => weekend(ds) || holiday(ds), before: 24, until: '2027-04-04', off: 'Parking at Snow Park is free, with no reservation.',
      deal: 'Parking at Snow Park is free. On busy days, cars with three or more go to Lot 2.', url: 'https://townlift.com/2026/12/where-to-park-for-resort-skiing-while-the-new-canyons-village-garage-awaits-opening-day/' },
    { key: 'snowbasin', name: 'Snowbasin', need: 3, on: ds => weekend(ds) || holiday(ds), before: 11, until: '2027-04-04',
      deal: 'Parking is free. Three in the car can use Earl’s Lots until 11am.', url: 'https://www.snowbasin.com/about/getting-here' },
    { key: 'alta', name: 'Alta', need: 0, on: ds => friToSun(ds) || holiday(ds), before: 13, until: '2027-04-04',
      deal: 'There’s no carpool deal. A car needs a reservation, $25 without a pass, so split it.', url: 'https://www.alta.com/getting-here/parking-info' },
  ];
  const PREFIX = 'Ski car to ';
  const STOP = 'Ski car';
  const byKey = k => RESORTS.find(r => r.key === k) || null;
  const titleFor = r => PREFIX + r.name;
  // The resort of a shared plan, or null when it isn't a ski car.
  function ofPlan(poll) {
    const parts = (poll && poll.parts) || [], opts = (poll && poll.options) || [];
    if (parts.length !== 1 || parts[0].name !== STOP || opts.length !== 1 || !opts[0].own) return null;
    return RESORTS.find(r => titleFor(r) === opts[0].title) || null;
  }
  const clock = h => `${((h + 11) % 12) + 1}${h < 12 ? 'am' : 'pm'}`;
  // What parking is like that day: { need, save, line }. need is 0 when a full
  // car changes nothing (a free day, after the cut-off, or no deal at all).
  function parking(r, day, time) {
    if (!r || !day || day > r.until) return { need: 0, save: 0, line: 'Check the resort’s page for parking that day.' };
    const late = time && Number(String(time).slice(0, 2)) >= r.before;
    if (!r.on(day)) return { need: 0, save: 0, line: r.off || 'Parking is free for everyone that day.' };
    if (late) return { need: 0, save: 0, line: `Parking is free for everyone after ${r.before === 12 ? 'noon' : clock(r.before)}.` };
    return { need: r.need, save: r.save || 0, line: r.deal };
  }
  // Who's in the car, from the plan's ride list (get_poll_rides, oldest first).
  function car(rides) {
    const list = Array.isArray(rides) ? rides : [];
    const drivers = list.filter(x => x.role === 'drive'), riders = list.filter(x => x.role === 'need');
    const seats = drivers.reduce((n, x) => n + (Number(x.seats) || 0), 0);
    return { drivers, seats, seated: riders.slice(0, seats), waiting: riders.slice(seats), left: Math.max(seats - riders.length, 0),
      mine: list.find(x => x.mine) || null, people: drivers.length + Math.min(riders.length, seats) };
  }
  const n = (x, one, many) => `${x} ${x === 1 ? one : many}`;
  // One line on how full it is: { ok, text }.
  function standing(c, p) {
    if (!c.drivers.length) return { ok: false, text: c.waiting.length ? `${n(c.waiting.length, 'person needs', 'people need')} a driver` : 'No driver yet' };
    const want = p.need * c.drivers.length, short = Math.max(want - c.people, 0);
    const spare = c.left ? n(c.left, 'seat left', 'seats left') : c.drivers.length > 1 ? 'All the cars are full' : 'The car is full';
    if (!want) return { ok: !c.left, text: spare };
    if (!short) return { ok: true, text: `${n(c.people, 'person', 'people')} in: that’s enough for the carpool deal${c.left ? `, with ${spare}` : ''}` };
    return { ok: false, text: `${c.left ? `${spare} · ` : ''}${short} more for the carpool deal` };
  }
  window.SkiCars = { RESORTS, STOP, CHECKED, byKey, titleFor, ofPlan, parking, car, standing };
})();
