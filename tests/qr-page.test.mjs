// Free QR codes for PowHour pages (qr.html): only PowHour links, the code
// drawn in the browser (vendor/qrcode.js), a poster, 4×6 card, folded table
// tent and sticker sheet, PNG and SVG downloads, and the quiet "QR code" links
// on the event, group, deal and newsletter pages that open it.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { closeBrowser } from './helpers.mjs';
import { openPage } from './site.mjs';

after(closeBrowser);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = f => readFileSync(resolve(ROOT, f), 'utf8');
const qrcode = createRequire(import.meta.url)(resolve(ROOT, 'vendor/qrcode.js'));
const SITE = 'https://alwish45.github.io/nearby-site/';
const ID = '0b9d8f5e-1111-4a2b-9c3d-123456789abc';
const q = (u, more = {}) => `qr.html?${new URLSearchParams({ u, ...more })}`;
// The modules a link should give, made with the same library here.
const want = text => { const c = qrcode(0, 'M'); c.addData(text); c.make(); const n = c.getModuleCount(); return { modules: n, dark: Array.from({ length: n * n }, (_, i) => c.isDark(Math.floor(i / n), i % n)) }; };
// The modules the page drew, read back from its SVG (one "Mx,yh1v1h-1z" per dark module).
const drawn = (page, sel = '.qr svg') => page.$eval(sel, svg => {
  const n = Number(svg.getAttribute('viewBox').split(' ')[2]);
  const dark = new Array(n * n).fill(false);
  for (const m of svg.querySelector('path').getAttribute('d').matchAll(/M(\d+),(\d+)/g)) dark[Number(m[2]) * n + Number(m[1])] = true;
  return { modules: n, dark };
});

test('a group’s poster: its title, “Scan to join”, and a code that opens the group page', async () => {
  const t = await openPage(q('https://powhour.com/g/WASATCH12', { t: 'Wasatch Run Club', k: 'group' }));
  const { page } = t;
  await page.waitForSelector('.qr svg');
  const url = `${SITE}group.html?c=wasatch12`;
  assert.equal(await page.textContent('.panel .head'), 'Wasatch Run Club');
  assert.equal(await page.textContent('.panel .line'), 'Scan to join, no app needed.');
  assert.equal(await page.getAttribute('.qr', 'data-url'), url);
  assert.equal(await page.textContent('.panel .url'), 'alwish45.github.io/nearby-site/group.html?c=wasatch12');
  assert.deepEqual(await drawn(page), want(url));
  assert.equal(await page.getAttribute('#forlink', 'href'), url);
  assert.equal(await page.getAttribute('[data-format="poster"]', 'aria-pressed'), 'true');
  assert.equal(await page.title(), 'QR code: Wasatch Run Club · PowHour');
  assert.equal(await page.getAttribute('meta[name="robots"]', 'content'), 'noindex');
  // No QR service: only the site's own files.
  assert.deepEqual([...new Set(t.state.files)].sort(), ['qr.html', 'vendor/qrcode.js']);
  assert.equal(t.state.calls.length, 0);
  await t.close();
});

test('only PowHour pages: each kind of link becomes its full page, with nothing extra on it', async () => {
  const t = await openPage('qr.html');
  const path = u => t.page.evaluate(x => pagePath(x), u);
  const ok = async (u, url, kind) => assert.deepEqual(await path(u), { url, kind }, u);
  await ok('https://powhour.com/p/K7M2X9QA4RTD', `${SITE}vote.html?p=k7m2x9qa4rtd`, 'plan');
  await ok('powhour.com/e/ev12345', `${SITE}event.html?e=ev12345`, 'event');
  await ok('https://www.powhour.com/n/news234567/', `${SITE}newsletter.html?n=news234567`, 'newsletter');
  await ok(`https://alwish45.github.io/nearby-site/deal.html?d=${ID}&utm_source=x`, `${SITE}deal.html?d=${ID}`, 'deal');
  await ok(`https://powhour.com/m/${ID.toUpperCase()}`, `${SITE}menu.html?b=${ID}`, 'menu');
  await ok(`https://site.test/menu.html?b=${ID}`, `${SITE}menu.html?b=${ID}`, 'menu'); // this site, wherever it's served
  await ok('https://powhour.com/v/demo', `${SITE}visit.html?h=demo`, 'visit');
  await ok('https://powhour.com/visit?stay=parkcity', `${SITE}visit.html?stay=parkcity`, 'visit');
  await ok('https://alwish45.github.io/nearby-site/start.html?lat=40.76&lng=-111.89&near=Downtown', `${SITE}start.html?lat=40.76&lng=-111.89&near=Downtown`, 'page');
  await ok('https://powhour.com/', SITE, 'page');
  // An organizer link: never its key, so a scan can't make someone an organizer.
  await ok('https://alwish45.github.io/nearby-site/group.html?c=grp2345678&org=secrettoken12', `${SITE}group.html?c=grp2345678`, 'group');
  await ok('https://powhour.com/guide?org=abc&x=1', `${SITE}guide.html?x=1`, 'page');
  for (const u of ['https://evil.example.com/p/abc12345', 'https://powhour.com.evil.example/p/abc12345', 'https://alwish45.github.io/other-site/vote.html?p=abc12345',
    'http://powhour.com/p/abc12345', 'https://user:pw@powhour.com/p/abc12345', 'javascript:alert(1)', 'data:text/html,hi', 'evil.example.com',
    'https://powhour.com:8443/p/abc12345', 'https://powhour.com/x/abc12345', 'https://powhour.com/a b', 'vote.html?p=abc12345']) {
    assert.deepEqual(await path(u), { error: 'other' }, u);
  }
  for (const u of ['https://powhour.com/g/ab', 'https://alwish45.github.io/nearby-site/vote.html', 'https://powhour.com/d/notauuid', 'https://powhour.com/menu?b=123']) {
    assert.deepEqual(await path(u), { error: 'incomplete' }, u);
  }
  await t.close();
});

test('another site’s link gets a friendly no and no code; a pasted PowHour link works', async () => {
  const t = await openPage(q('https://evil.example.com/login', { t: 'Free money' }));
  const { page } = t;
  await page.waitForSelector('#ask:not([hidden])');
  assert.match(await page.textContent('#problem'), /^This makes codes for PowHour pages\./);
  assert.equal(await page.locator('.qr').count(), 0);
  assert.equal(await page.isHidden('#stage'), true);
  await page.fill('#link', 'https://powhour.com/g/ab');
  await page.click('#ask button[type=submit]');
  assert.match(await page.textContent('#problem'), /looks incomplete/);
  await page.fill('#link', 'powhour.com/e/ev12345');
  await page.click('#ask button[type=submit]');
  await page.waitForSelector('.qr svg');
  assert.equal(await page.textContent('.panel .head'), 'You’re invited');
  assert.equal(await page.textContent('.panel .line'), 'Scan to RSVP, no app needed.');
  assert.equal(new URL(page.url()).searchParams.get('u'), `${SITE}event.html?e=ev12345`);
  await t.close();
  const e = await openPage('qr.html');
  await e.page.click('#ask button[type=submit]');
  assert.equal(await e.page.textContent('#problem'), 'Paste a link to a PowHour page first.');
  await e.close();
});

test('poster, 4×6 card, folded tent and 12 stickers, each printing on one page at its real size', async () => {
  const t = await openPage(q(`https://powhour.com/m/${ID}`, { t: 'Quarters Arcade Bar', k: 'menu' }));
  const { page } = t;
  await page.waitForSelector('.qr svg');
  // A menu starts as a table tent: two faces, the top one upside down.
  assert.equal(await page.getAttribute('[data-format="tent"]', 'aria-pressed'), 'true');
  assert.equal(await page.locator('.qr').count(), 2);
  assert.equal(await page.$eval('.panel.top', el => getComputedStyle(el).transform), 'matrix(-1, 0, 0, -1, 0, 0)');
  assert.equal(await page.textContent('.panel.bottom .line'), 'Scan for today’s specials and the menu, no app needed.');
  // On a phone the sheet is scaled to fit, not squeezed.
  assert.deepEqual(await page.$eval('#sheet', el => [el.offsetWidth, Number(el.style.zoom) < 0.5]), [816, true]);
  const sizes = { poster: [816, 1056, 1, 'letter portrait'], card: [384, 576, 1, '4in 6in'], tent: [816, 1056, 2, 'letter portrait'], stickers: [816, 1056, 12, 'letter portrait'] };
  for (const [f, [w, h, codes, size]] of Object.entries(sizes)) {
    await page.click(`[data-format="${f}"]`);
    assert.equal(await page.locator('.qr svg').count(), codes, f);
    assert.equal(await page.textContent('#page-size'), `@page { size: ${size}; margin: 0; }`, f);
    await page.emulateMedia({ media: 'print' });
    assert.deepEqual(await page.$eval('#sheet', el => [el.getBoundingClientRect().width, el.getBoundingClientRect().height]), [w, h], f);
    const pdf = await page.pdf({ preferCSSPageSize: true });
    assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length, 1, f);
    await page.emulateMedia({ media: 'screen' });
  }
  // Every sticker is the same working code.
  assert.deepEqual(await drawn(page, '.sticker:last-child .qr svg'), want(`${SITE}menu.html?b=${ID}`));
  await t.close();
});

test('the words can be changed, and stay escaped', async () => {
  const t = await openPage(q('https://powhour.com/p/abc12345'));
  const { page } = t;
  await page.waitForSelector('.qr svg');
  assert.equal(await page.textContent('.panel .head'), 'Vote on the plan');
  assert.equal(await page.textContent('.panel .line'), 'Scan to vote and RSVP, no app needed.');
  await page.click('details.words summary');
  await page.fill('#head', 'Friday <b>crew</b>');
  await page.fill('#line', 'Scan & vote by Thursday');
  assert.equal(await page.textContent('.panel .head'), 'Friday <b>crew</b>');
  assert.equal(await page.locator('.panel .head b').count(), 0);
  assert.equal(await page.textContent('.panel .line'), 'Scan & vote by Thursday');
  assert.equal(await page.textContent('#fortitle'), 'Friday <b>crew</b>');
  await t.close();
});

test('downloads: the bare code as PNG and SVG, with a white border', async () => {
  const t = await openPage(q('https://powhour.com/g/wasatch12', { t: 'Wasatch Run Club' }));
  const { page } = t;
  await page.waitForSelector('.qr svg');
  const [png] = await Promise.all([page.waitForEvent('download'), page.click('#png')]);
  assert.equal(png.suggestedFilename(), 'powhour-qr-group.png');
  const pngBytes = readFileSync(await png.path());
  assert.deepEqual([...pngBytes.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const { modules } = want(`${SITE}group.html?c=wasatch12`);
  assert.equal(pngBytes.readUInt32BE(16), (modules + 8) * 16); // 16px a module, 4 modules of border each side
  const [svg] = await Promise.all([page.waitForEvent('download'), page.click('#svg')]);
  assert.equal(svg.suggestedFilename(), 'powhour-qr-group.svg');
  const text = readFileSync(await svg.path(), 'utf8');
  assert.match(text, new RegExp(`^<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${modules + 8} ${modules + 8}"`));
  assert.match(text, /<rect width="\d+" height="\d+" fill="#fff"\/><path d="M4,4h1v1h-1z/);
  await t.close();
});

test('codes point at the github.io pages until powhour.com short links are switched on', () => {
  const html = read('qr.html');
  assert.match(html, /^const USE_SHORT = false;$/m);
  assert.match(html, /USE_SHORT \? `\$\{SHORT\}\/\$\{known\[2\]\}\/\$\{code\}`/);
  assert.match(html, /^const SHORT = 'https:\/\/powhour\.com';$/m);
});

// ------------------------------------------------------------ the QR code links on other pages
const qrParams = href => Object.fromEntries(new URL(href, 'https://site.test/').searchParams);

test('a deal page has a quiet “QR code” link for that deal', async () => {
  const deal = { id: ID, title: 'Trivia Wednesday', price_info: 'Free', deal_type: 'recurring', recurring_days: [3], start_time: '20:00:00', end_time: '23:00:00', is_active: true,
    businesses: { name: 'Quarters', city: 'Salt Lake City', address: '5 E 400 S' } };
  const t = await openPage(`deal.html?d=${ID}`, { now: '2026-12-16T12:00:00-07:00', handlers: { deals: () => [deal] } });
  await t.page.waitForSelector('#qrcode');
  assert.deepEqual(qrParams(await t.page.getAttribute('#qrcode', 'href')), { u: `https://site.test/deal.html?d=${ID}`, t: 'Trivia Wednesday at Quarters', k: 'deal' });
  assert.equal(await t.page.textContent('#qrcode'), '🔳 Print a QR code for this');
  await t.close();
});

test('an event page links to a QR code for the invite (not once it’s cancelled)', async () => {
  const ev = { title: 'Sam turns 30', event: { kind: 'birthday', date: '2026-12-27', start: '19:00', place: { business: 'Quarters' } }, heads: { heads: 3 }, guests: [], comments: [] };
  const t = await openPage('event.html?e=ev12345', { now: '2026-12-16T12:00:00-07:00', handlers: { get_event: () => ev } });
  await t.page.waitForSelector('#qrcode');
  assert.deepEqual(qrParams(await t.page.getAttribute('#qrcode', 'href')), { u: 'https://site.test/event.html?e=ev12345', t: 'Sam turns 30', k: 'event' });
  await t.close();
  const c = await openPage('event.html?e=ev12345', { now: '2026-12-16T12:00:00-07:00', handlers: { get_event: () => ({ ...ev, cancelled: true }) } });
  await c.page.waitForSelector('.banner');
  assert.equal(await c.page.locator('#qrcode').count(), 0);
  await c.close();
});

test('a group: organizers get a QR code button for flyers; others a quiet link; never the organizer key', async () => {
  const group = { code: 'grp2345678', name: 'Sugar House Run Club', kind: 'run', members: 42, organizers: ['Alex'], posts: [], events: [], listing: 'listed', organizer: true, me: { name: 'Alex' } };
  const t = await openPage('group.html?c=grp2345678&org=secrettoken12', { handlers: { get_group: () => group, my_groups: () => [] } });
  await t.page.waitForSelector('#step-org');
  const href = await t.page.getAttribute('#qrcode', 'href');
  assert.deepEqual(qrParams(href), { u: 'https://site.test/group.html?c=grp2345678', t: 'Join Sugar House Run Club', k: 'group' });
  assert.doesNotMatch(href, /secret/);
  assert.match(await t.page.textContent('#step-org'), /Print a poster, flyer card or stickers/);
  await t.close();
  const m = await openPage('group.html?c=grp2345678', { handlers: { get_group: () => ({ ...group, organizer: false, me: null }), my_groups: () => [] } });
  await m.page.waitForSelector('#step-join');
  assert.equal(await m.page.locator('#step-org').count(), 0);
  const link = m.page.locator('a', { hasText: /^QR code$/ });
  assert.equal(await link.count(), 1);
  assert.equal(qrParams(await link.getAttribute('href')).u, 'https://site.test/group.html?c=grp2345678');
  await m.close();
});

test('a newsletter links to a QR code among its small links; the plan page gets none', async () => {
  const n = { code: 'crew123456', name: 'Monday Crew', emoji: '🍕', about: 'Plans for the month', issues: 0, issues_list: [] };
  const t = await openPage('newsletter.html?n=crew123456', { handlers: { get_newsletter: () => n } });
  await t.page.waitForSelector('#qrcode');
  assert.deepEqual(qrParams(await t.page.getAttribute('#qrcode', 'href')), { u: 'https://site.test/newsletter.html?n=crew123456', t: 'Monday Crew', k: 'newsletter' });
  await t.close();
  // The plan page stays simple.
  assert.doesNotMatch(read('vote.html'), /qr\.html/);
});

test('the QR code page stays out of search; the menu page is listed', () => {
  const map = read('sitemap.xml');
  assert.doesNotMatch(map, /qr\.html/);
  assert.match(map, /<loc>https:\/\/alwish45\.github\.io\/nearby-site\/menu\.html<\/loc>/);
  assert.match(read('for-business.html'), /<h2>Free QR menu and table cards<\/h2>[\s\S]*href="menu\.html"/);
});
