// The group page (group.html): a group's page (?c=CODE), joining without the
// app, organizer tools, claiming, and the directory with "Start a group".
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { getBrowser, closeBrowser, SUPA_HOST, VOTER } from './helpers.mjs';

after(closeBrowser);
const GROUP_URL = pathToFileURL(resolve(dirname(fileURLToPath(import.meta.url)), '../group.html')).href;
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

// A get_group answer (scripts/add_groups.sql); anything can be overridden.
function makeGroup(over = {}) {
  return {
    code: 'grp2345678', name: 'Sugar House Run Club', kind: 'run', area: 'Sugar House', schedule: 'Tuesdays 6pm, Liberty Park', emoji: null,
    members: 42, unclaimed: false, next_event: null, about: 'All paces welcome.\nTacos after.', lat: 40.72, lng: -111.86, listing: 'listed',
    source: 'organizer', created_at: '2026-11-01T18:00:00Z', links: { website: 'https://shrc.example.com', instagram: '@shrc' }, me: null,
    organizers: ['Alex'], roster: null,
    posts: [{ id: 7, body: 'Headlamps on: it gets dark at 5 now.', by: 'Alex', at: '2026-12-16T01:30:00Z', mine: false }],
    events: [{ code: 'ev12345', title: 'Holiday lights run', date: '2026-12-22', start: '18:00', end: null, place: 'Liberty Park', emoji: '🎄', going: 12, mine: false }],
    past_events: 3, can_claim: false, claim_pending: false, organizer: false,
    ...over,
  };
}
const dirRow = over => ({ code: 'grp2345678', name: 'Sugar House Run Club', kind: 'run', area: 'Sugar House', schedule: 'Tuesdays 6pm', emoji: null,
  members: 42, unclaimed: false, next_event: { code: 'ev12345', title: 'Holiday lights run', date: '2026-12-22', start: '18:00' }, distance_m: 5200, ...over });

// Opens group.html with a fake API. rpc: { fn: (body, state) => result }.
async function openGroup(query, rpc = {}, opts = {}) {
  const b = await getBrowser();
  const context = await b.newContext({ timezoneId: 'America/Denver', viewport: { width: 390, height: 900 }, hasTouch: !!opts.touch });
  const page = await context.newPage();
  const state = { calls: [], errors: [], group: opts.group || makeGroup(), groups: opts.groups || [dirRow()] };
  page.on('pageerror', e => state.errors.push(String(e)));
  await context.addInitScript(k => { try { localStorage.setItem('nearby.voter', k); } catch {} }, VOTER);
  await page.clock.setFixedTime(new Date('2026-12-19T12:00:00-07:00'));
  const handlers = {
    get_group: (bd, s) => s.group, groups_near: (bd, s) => s.groups, my_groups: () => [],
    ...rpc,
  };
  await context.route('**/*', async route => {
    const req = route.request(), u = new URL(req.url());
    if (u.protocol === 'file:') return route.continue();
    if (u.hostname !== SUPA_HOST) return route.abort();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const fn = u.pathname.split('/').pop(); let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch {}
    state.calls.push({ fn, body });
    const h = handlers[fn];
    const reply = (status, data) => route.fulfill({ status, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(data ?? null) });
    if (!h) return reply(404, { message: 'nope' });
    const res = await h(body, state);
    if (res && res.__status) return reply(res.__status, res.__body);
    return reply(200, res);
  });
  await page.goto(`${GROUP_URL}${query}`);
  await page.waitForSelector('#app h1');
  const calls = fn => state.calls.filter(c => c.fn === fn).map(c => c.body);
  const waitCall = async (fn, n = 1) => { const t0 = Date.now(); while (calls(fn).length < n) { if (Date.now() - t0 > 4000) throw new Error(`no ${fn} call`); await page.waitForTimeout(25); } return calls(fn)[n - 1]; };
  return { page, state, calls, waitCall, context, close: async () => { if (state.errors.length) throw new Error(state.errors.join('; ')); await context.close(); } };
}

test('a group page shows the details, meetups that link to the RSVP page, posts and safe links', async () => {
  const t = await openGroup('?c=grp2345678');
  await t.page.waitForSelector('#step-meetups');
  const text = await t.page.locator('#app').innerText();
  assert.match(text, /Sugar House Run Club/);
  assert.match(text, /Tuesdays 6pm, Liberty Park/);
  assert.match(text, /42 members · Run by Alex/);
  assert.match(text, /Tue, Dec 22 · 6pm · Liberty Park/);
  assert.match(text, /12 going/);
  assert.match(text, /Headlamps on/);
  assert.match(text, /3 past meetups/);
  assert.equal(await t.page.getAttribute('#step-meetups a.ev', 'href'), 'event.html?e=ev12345');
  const links = await t.page.$$eval('.linkrow a', as => as.map(a => [a.getAttribute('href'), a.getAttribute('rel')]));
  assert.deepEqual(links, [['https://shrc.example.com', 'nofollow noopener'], ['https://www.instagram.com/shrc/', 'nofollow noopener']]);
  assert.equal(await t.page.$('meta[name="robots"]'), null);
  assert.equal(await t.page.title(), 'Sugar House Run Club · PowHour');
  assert.deepEqual(t.calls('get_group')[0], { p_code: 'grp2345678', p_key: VOTER });
  await t.close();
});

test('a private group gets noindex, and everything from the database is escaped', async () => {
  const t = await openGroup('?c=grp2345678', {}, { group: makeGroup({ listing: 'private', name: '<img src=x onerror=alert(1)>', about: '<script>alert(1)</script>',
    links: { website: 'javascript:alert(1)' }, organizers: ['<b>x</b>'], posts: [{ id: 1, body: '<i>hi</i>', by: '<u>z</u>', at: '2026-12-16T01:30:00Z' }] }) });
  await t.page.waitForSelector('#step-join');
  assert.equal(await t.page.getAttribute('meta[name="robots"]', 'content'), 'noindex');
  const html = await t.page.locator('#app').innerHTML();
  assert.ok(!/<img src=x/.test(html) && !/<script>alert/.test(html) && !/<i>hi/.test(html) && !/<b>x/.test(html));
  assert.equal(await t.page.$('.linkrow'), null); // not listed: no links, and never a javascript: one
  await t.close();
});

test('joining sends the name and key without the app; then You’re in, and Leave asks first', async () => {
  const t = await openGroup('?c=grp2345678', {
    join_group: (b, s) => (s.group = { ...s.group, members: 43, me: { id: 5, name: b.p_name, role: 'member', push: false }, roster: [] }),
    leave_group: (b, s) => (s.group = { ...s.group, members: 42, me: null, roster: null }),
  });
  await t.page.fill('#jname', 'Lee');
  await t.page.click('#step-join .btn');
  const call = await t.waitCall('join_group');
  assert.deepEqual(call, { p_code: 'grp2345678', p_key: VOTER, p_name: 'Lee', p_push: null });
  await t.page.waitForSelector('text=You’re in');
  assert.ok(await t.page.isVisible('#nudge-slot #appnudge a[href*="apps.apple.com"]'));
  await t.page.click('text=Leave group');
  await t.page.waitForSelector('.overlay');
  assert.equal(t.calls('leave_group').length, 0);
  await t.page.click('#confirm-ok');
  await t.waitCall('leave_group');
  await t.page.waitForSelector('#jname');
  await t.close();
});

test('a member can get updates by email when the group has a newsletter; without one, nothing promises updates', async () => {
  const member = makeGroup({ me: { id: 5, name: 'Lee', role: 'member', push: false }, roster: [] });
  let t = await openGroup('?c=grp2345678', { group_newsletters: () => [{ code: 'shrcnews01', name: 'SHRC News' }] }, { group: member });
  await t.page.waitForSelector('#nl-email');
  assert.equal(await t.page.getAttribute('#nl-email', 'href'), 'newsletter.html?n=shrcnews01');
  assert.match(await t.page.locator('#nl-email').innerText(), /Get updates by email/);
  await t.close();
  t = await openGroup('?c=grp2345678', { group_newsletters: () => [] }, { group: member });
  await t.waitCall('group_newsletters');
  await t.page.waitForTimeout(100);
  assert.equal(await t.page.locator('#nl-email').count(), 0);
  await t.close();
  // Not a member yet: says what joining gets, without promising to reach them.
  t = await openGroup('?c=grp2345678');
  const what = await t.page.locator('.what').innerText();
  assert.doesNotMatch(what, /hear about/);
  assert.match(what, /see its meetups and RSVP/);
  await t.close();
});

test('organizers post, delete posts, edit the group and change roles', async () => {
  const roster = [{ id: 1, name: 'Alex', role: 'organizer', mine: true }, { id: 2, name: 'Pat', role: 'member', mine: false }];
  const t = await openGroup('?c=grp2345678', {
    post_group: (b, s) => (s.group = { ...s.group, posts: [{ id: 9, body: b.p_body, by: 'Alex', at: '2026-12-19T19:00:00Z', mine: true }, ...s.group.posts] }),
    delete_group_post: (b, s) => (s.group = { ...s.group, posts: s.group.posts.filter(p => p.id !== b.p_post_id) }),
    update_group: (b, s) => (s.group = { ...s.group, ...b.p_details, listing: b.p_details.list === false ? 'private' : s.group.listing }),
    set_group_role: (b, s) => (s.group = { ...s.group, roster: s.group.roster.map(m => (m.id === b.p_member_id ? { ...m, role: b.p_role } : m)) }),
  }, { group: makeGroup({ organizer: true, me: { id: 1, name: 'Alex', role: 'organizer', push: false }, roster }) });
  await t.page.fill('#post', 'Run is on, rain or shine');
  await t.page.click('#step-posts .btn');
  assert.equal((await t.waitCall('post_group')).p_body, 'Run is on, rain or shine');
  await t.page.waitForSelector('text=Run is on, rain or shine');

  await t.page.click('button[aria-label="Delete this post"] >> nth=1');
  await t.page.click('#confirm-ok');
  assert.equal((await t.waitCall('delete_group_post')).p_post_id, 7);

  await t.page.click('text=Make co-organizer');
  assert.deepEqual(await t.waitCall('set_group_role'), { p_code: 'grp2345678', p_key: VOTER, p_member_id: 2, p_role: 'organizer' });
  await t.page.waitForSelector('text=Make member');

  await t.page.click('text=✏️ Edit group');
  await t.page.fill('#e-schedule', 'Wednesdays 6pm');
  await t.page.click('#e-save');
  const up = await t.waitCall('update_group');
  assert.equal(up.p_details.schedule, 'Wednesdays 6pm');
  assert.ok(!('list' in up.p_details)); // unchanged listing isn't sent
  await t.page.waitForSelector('.overlay', { state: 'detached' });
  assert.match(await t.page.locator('.cover').innerText(), /Wednesdays 6pm/);
  await t.close();
});

test('an unclaimed group can be claimed; then it shows the pending state', async () => {
  const t = await openGroup('?c=grp2345678', {
    request_group_claim: (b, s) => (s.group = { ...s.group, can_claim: false, claim_pending: true }),
  }, { group: makeGroup({ unclaimed: true, can_claim: true, organizers: [] }) });
  await t.page.click('#step-claim .btn');
  await t.page.fill('#c-name', 'Jordan');
  await t.page.fill('#c-contact', 'jordan@example.com');
  await t.page.fill('#c-note', 'I lead the Tuesday runs');
  await t.page.click('#c-send');
  assert.deepEqual(await t.waitCall('request_group_claim'), { p_code: 'grp2345678', p_key: VOTER, p_name: 'Jordan', p_contact: 'jordan@example.com', p_note: 'I lead the Tuesday runs' });
  await t.page.waitForSelector('text=Claim sent');
  await t.close();
});

test('pop-ups close with a swipe down (mouse drag and touch)', async () => {
  const t = await openGroup('?c=grp2345678', {}, { touch: true });
  await t.page.click('text=Report');
  await t.page.waitForSelector('.overlay .sheet');
  const box = await t.page.locator('.sheet .grab').boundingBox();
  await t.page.mouse.move(box.x + box.width / 2, box.y + 5);
  await t.page.mouse.down();
  await t.page.mouse.move(box.x + box.width / 2, box.y + 200, { steps: 8 });
  await t.page.mouse.up();
  await t.page.waitForSelector('.overlay', { state: 'detached' });

  await t.page.click('text=Report');
  await t.page.waitForSelector('.overlay .sheet');
  const b2 = await t.page.locator('.sheet h2').boundingBox();
  const cdp = await t.context.newCDPSession(t.page);
  const pt = y => [{ x: Math.round(b2.x + 20), y: Math.round(y) }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(b2.y + 5) });
  for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(b2.y + 5 + i * 25) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await t.page.waitForSelector('.overlay', { state: 'detached' });
  assert.equal(t.calls('report_group').length, 0);
  await t.close();
});

test('the directory lists groups near Salt Lake City, filters by kind and searches', async () => {
  const t = await openGroup('', {}, { groups: [dirRow(), dirRow({ code: 'abc2345678', name: '<b>Wasatch</b> Book Club', kind: 'books', unclaimed: true, next_event: null, distance_m: 900 })] });
  await t.page.waitForSelector('.gcard');
  const text = await t.page.locator('#app').innerText();
  assert.match(text, /Free for organizers. Members join from a link — no app, no account, no fees./);
  assert.match(text, /<b>Wasatch<\/b> Book Club/);
  assert.match(text, /Next: Tue, Dec 22 · 6pm · Holiday lights run/);
  assert.equal(await t.page.getAttribute('.gcard', 'href'), 'group.html?c=grp2345678');
  assert.deepEqual(t.calls('groups_near')[0], { in_lat: 40.7608, in_lng: -111.891, in_radius_m: 80000, in_kind: null, in_q: null });
  await t.page.click('.chip[data-kind="books"]');
  assert.equal((await t.waitCall('groups_near', 2)).in_kind, 'books');
  await t.page.fill('#q', 'wasatch');
  assert.equal((await t.waitCall('groups_near', 3)).in_q, 'wasatch');
  assert.equal(await t.page.$('meta[name="robots"]'), null);
  await t.close();
});

test('Start a group creates it and opens its page with the link to send', async () => {
  const created = makeGroup({ code: 'new2345678', name: 'Tuesday Trivia', kind: 'games', listing: 'private', links: null, members: 1, posts: [], events: [], past_events: 0,
    organizer: true, me: { id: 1, name: 'Sam', role: 'organizer', push: false }, roster: [{ id: 1, name: 'Sam', role: 'organizer', mine: true }], organizers: ['Sam'] });
  const t = await openGroup('', { create_group: () => 'new2345678', get_group: () => created });
  await t.page.click('text=＋ Start a group');
  await t.page.fill('#s-name', 'Tuesday Trivia');
  await t.page.selectOption('#s-kind', 'games');
  await t.page.fill('#s-area', 'Downtown');
  await t.page.fill('#s-schedule', 'Tuesdays 8pm');
  await t.page.fill('#s-me', 'Sam');
  await t.page.check('#s-list');
  await t.page.click('#s-go');
  const c = await t.waitCall('create_group');
  assert.deepEqual(c, { p_key: VOTER, p_push: null, p_details: { name: 'Tuesday Trivia', kind: 'games', area: 'Downtown', schedule: 'Tuesdays 8pm', about: '', organizer_name: 'Sam', list: true, lat: 40.7608, lng: -111.891 } });
  await t.page.waitForURL(/group\.html\?c=new2345678$/);
  await t.page.waitForSelector('#step-fresh');
  assert.match(await t.page.locator('#step-fresh').innerText(), /Send this link to your members — they can join without the app/);
  assert.equal(await t.page.getAttribute('meta[name="robots"]', 'content'), 'noindex');
  await t.close();
});

test('suggesting a group sends its details and website', async () => {
  const t = await openGroup('', { suggest_group: () => 'sug2345678' });
  await t.page.click('text=Know a group that’s not here?');
  await t.page.fill('#g-name', 'Salt Lake Chess Club');
  await t.page.selectOption('#g-kind', 'games');
  await t.page.fill('#g-site', 'https://slchess.example.org');
  await t.page.click('#g-send');
  const c = await t.waitCall('suggest_group');
  assert.equal(c.p_details.name, 'Salt Lake Chess Club');
  assert.equal(c.p_details.website, 'https://slchess.example.org');
  await t.page.waitForSelector('text=Thanks! We’ll take a look');
  await t.close();
});
