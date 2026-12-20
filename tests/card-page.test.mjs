// The printable guest QR card (card.html): the hotel's name, the pitch, and a
// QR drawn in the browser (vendor/qrcode.js) that opens the hotel's guest page.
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
const qrcode = createRequire(import.meta.url)(resolve(ROOT, 'vendor/qrcode.js'));
const PITCH = 'Scan for tonight’s events, happy hours nearby, ski tips and local know-how. Free, no app needed.';
// The QR the page should draw for a link, made with the same library here.
const svgFor = text => { const q = qrcode(0, 'M'); q.addData(text); q.make(); return { modules: q.getModuleCount(), dark: Array.from({ length: q.getModuleCount() ** 2 }, (_, i) => q.isDark(Math.floor(i / q.getModuleCount()), i % q.getModuleCount())) }; };
// The modules the page drew, read back from its SVG path (one 4×4 square per dark module).
const drawn = page => page.$eval('.qr svg', svg => {
  const vb = svg.getAttribute('viewBox').split(' ').map(Number), n = vb[2] / 4;
  const dark = new Array(n * n).fill(false);
  for (const m of svg.querySelector('path').getAttribute('d').matchAll(/M(\d+),(\d+)/g)) dark[(Number(m[2]) / 4) * n + Number(m[1]) / 4] = true;
  return { modules: n, dark };
});

test('a hotel’s card: its name, the pitch, and a QR that opens its guest page', async () => {
  const t = await openPage('card.html?h=demo');
  const { page } = t;
  await page.waitForSelector('.qr svg');
  const url = 'https://alwish45.github.io/nearby-site/visit.html?h=demo';
  assert.equal(await page.textContent('.panel .hname'), 'Sample Hotel');
  assert.equal(await page.textContent('.panel .sample'), 'SAMPLE');
  assert.equal(await page.textContent('.panel .pitch'), PITCH);
  assert.equal(await page.getAttribute('.qr', 'data-url'), url);
  assert.equal(await page.textContent('.panel .url'), 'alwish45.github.io/nearby-site/visit.html?h=demo');
  assert.deepEqual(await drawn(page), svgFor(url));
  assert.equal(await page.getAttribute('#target', 'href'), url);
  assert.equal(await page.title(), 'Sample Hotel guest QR card · PowHour');
  // No QR service: the only requests are the site's own files.
  assert.deepEqual([...new Set(t.state.files)].sort(), ['card.html', 'hotels.json', 'vendor/qrcode.js']);
  assert.equal(t.state.calls.length, 0);
  await t.close();
});

test('4×6 card or folded table tent, each with its own print size', async () => {
  const t = await openPage('card.html?h=demo');
  const { page } = t;
  await page.waitForSelector('.qr svg');
  assert.equal(await page.textContent('#page-size'), '@page { size: 4in 6in; margin: 0; }');
  assert.equal(await page.locator('.qr').count(), 1);
  await page.click('[data-format="tent"]');
  assert.equal(await page.textContent('#page-size'), '@page { size: letter portrait; margin: 0; }');
  assert.equal(await page.getAttribute('[data-format="tent"]', 'aria-pressed'), 'true');
  // Two faces, the top one upside down so both read when it stands.
  assert.equal(await page.locator('.qr').count(), 2);
  assert.equal(await page.$eval('.panel.top', el => getComputedStyle(el).transform), 'matrix(-1, 0, 0, -1, 0, 0)');
  // Printed at real size: a letter page, one page.
  await page.emulateMedia({ media: 'print' });
  assert.deepEqual(await page.$eval('#sheet', el => [el.getBoundingClientRect().width, el.getBoundingClientRect().height]), [816, 1056]);
  const pdf = await page.pdf({ preferCSSPageSize: true });
  assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length, 1);
  await t.close();
  const c = await openPage('card.html?h=demo&format=tent');
  await c.page.waitForSelector('.qr svg');
  assert.equal(await c.page.locator('.qr').count(), 2);
  await c.close();
});

test('an area card, and an unknown hotel falls back to one with a note', async () => {
  const t = await openPage('card.html?stay=parkcity');
  await t.page.waitForSelector('.qr svg');
  assert.equal(await t.page.textContent('.panel .for'), 'Staying in');
  assert.equal(await t.page.textContent('.panel .hname'), 'Park City');
  assert.equal(await t.page.getAttribute('.qr', 'data-url'), 'https://alwish45.github.io/nearby-site/visit.html?stay=parkcity');
  assert.equal(await t.page.isHidden('#notice'), true);
  await t.close();
  const u = await openPage('card.html?h=nope');
  await u.page.waitForSelector('.qr svg');
  assert.match(await u.page.textContent('#notice'), /couldn’t find that hotel/);
  assert.equal(await u.page.getAttribute('.qr', 'data-url'), 'https://alwish45.github.io/nearby-site/visit.html?stay=downtown');
  await u.close();
});

test('cards point at the github.io pages until powhour.com short links are switched on', () => {
  const html = readFileSync(resolve(ROOT, 'card.html'), 'utf8');
  assert.match(html, /^const USE_SHORT = false;$/m);
  assert.match(html, /`\$\{SHORT\}\/v\/\$\{encodeURIComponent\(hotelKey\)\}`/);
  // The vendored library keeps its license.
  assert.match(readFileSync(resolve(ROOT, 'vendor/qrcode.js'), 'utf8'), /MIT License[\s\S]*Copyright \(c\) 2009 Kazuhiko Arase[\s\S]*Permission is hereby granted/);
});
