// Preview only: answers the pages from made-up data instead of PowHour's
// database. Kept in window.name, so it lasts from one page to the next here.
(() => {
  if (/vote\.html/.test(location.href) && !/^\?p=/.test(location.search)) history.replaceState(null, '', '?p=sample123');
  const clone = x => JSON.parse(JSON.stringify(x));
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Denver' })), sat = new Date(now); sat.setDate(now.getDate() + (now.getDay() === 6 ? 7 : 6 - now.getDay()));
  const plan = (creator, day, title, place, time) => ({ creator, day, title, parts: [{ name: 'Ski car', time }], options: [{ title, business: place, own: true, lat: null, lng: null, deal_id: null, part: 0 }], rides: [], downs: {} });
  let db; try { db = JSON.parse(window.name); } catch { /* first page */ }
  if (!db || !db.ski) {
    const p = plan('alex', iso(sat), 'Ski car to Park City Mountain', 'Jeremy Ranch park and ride', '07:00');
    p.rides = [{ k: 'alex', name: 'Alex', role: 'drive', seats: 3 }, { k: 'kim', name: 'Kim', role: 'need', seats: null }];
    p.downs = { alex: { name: 'Alex', status: 'in' }, kim: { name: 'Kim', status: 'in' } };
    db = { ski: 1, me: 'you-preview', plans: { sample123: p } };
  }
  const save = () => { window.name = JSON.stringify(db); }; save();
  try { localStorage.setItem('nearby.voter', db.me); localStorage.removeItem('nearby.name'); } catch { /* fine */ }
  const P = c => db.plans[c];
  const poll = (c, k) => { const p = P(c), d = Object.values(p.downs), g = s => d.filter(x => x.status === s).map(x => x.name || 'Someone'), m = p.downs[k] || {};
    return { code: c, title: p.title, closed: false, final: null, closes_at: new Date(Date.parse(p.day + 'T12:00:00Z') + 864e5).toISOString(), plan_day: p.day, parts: p.parts, options: p.options, counts: [0], voters: [], voter_count: 0, my_votes: [],
      times: [], time_counts: [], my_times: [], part_times: [], rsvp: { in: g('in'), maybe: g('maybe'), out: g('out') }, my_rsvp: m.status || null, i_am_down: m.status === 'in', down: g('in'), my_name: m.name || null, comments: [], can_add: true,
      is_creator: k === p.creator, is_organizer: k === p.creator, host: (p.downs[p.creator] || {}).name || 'Someone', tickets: [], organizers: [], rain_checks: [] }; };
  const rides = b => P(b.p_code).rides.slice().sort((x, y) => (x.role < y.role ? -1 : x.role > y.role ? 1 : 0)).map(r => ({ name: P(b.p_code).downs[b.p_voter_key] ? r.name || 'Someone' : 'Someone', role: r.role, seats: r.seats, mine: r.k === b.p_voter_key }));
  const api = {
    create_poll_parts: b => { const o = b.p_parts[0], c = 'mine' + Math.random().toString(36).slice(2, 8); db.plans[c] = plan(b.p_creator_key, b.p_day, b.p_title, o.own[0].place, o.time); return c; },
    get_poll: b => poll(b.p_code, b.p_voter_key),
    set_down: b => { const d = P(b.p_code).downs, s = b.p_status || (b.p_down ? 'in' : null); if (s) d[b.p_voter_key] = { name: b.p_name, status: s }; else delete d[b.p_voter_key]; return poll(b.p_code, b.p_voter_key); },
    set_poll_ride: b => { const r = P(b.p_code).rides, i = r.findIndex(x => x.k === b.p_voter_key), v = { k: b.p_voter_key, name: b.p_name, role: b.p_role, seats: b.p_role === 'drive' ? b.p_seats : null }; if (!b.p_role) { if (i >= 0) r.splice(i, 1); } else if (i >= 0) r[i] = v; else r.push(v); return rides(b); },
    get_poll_rides: rides,
  };
  window.fetch = async (u, o = {}) => {
    const fn = String(u).split('?')[0].split('/').pop(), h = api[fn]; let b = {}; try { b = JSON.parse(o.body || '{}'); } catch { /* none */ }
    if (!h || (b.p_code && !P(b.p_code))) return { ok: false, status: 404, json: async () => ({ message: 'could not find the function' }) };
    const res = clone(h(b)); save(); return { ok: true, status: 200, json: async () => res };
  };
  // Other PowHour pages aren't part of this preview.
  document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('a[href]'); if (a && !/^(ski-car|vote)\.html/.test(a.getAttribute('href')) && !/^https:/.test(a.getAttribute('href'))) e.preventDefault(); }, true);
})();
