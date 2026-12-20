// The hotel partner list (hotels.json, HOTELS.md), the For hotels page, and
// the links and routes that lead to the guest page.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { closeBrowser } from './helpers.mjs';
import { openPage } from './site.mjs';

after(closeBrowser);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = f => readFileSync(resolve(ROOT, f), 'utf8');
const AREAS = ['downtown', 'parkcity', 'cottonwood', 'ogden', 'provo'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

test('hotels.json: every entry has the documented format; the only one now is the labeled sample', () => {
  const j = JSON.parse(read('hotels.json'));
  assert.match(j.updated, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(Array.isArray(j.hotels));
  const keys = new Set();
  for (const h of j.hotels) {
    assert.match(h.key, /^[a-z0-9][a-z0-9-]{0,39}$/, h.key);
    assert.ok(!keys.has(h.key), `duplicate key ${h.key}`); keys.add(h.key);
    assert.equal(typeof h.name, 'string'); assert.ok(h.name.trim().length > 1 && h.name.length <= 60, h.key);
    assert.ok(AREAS.includes(h.area), `${h.key}: area`);
    assert.ok(h.lat > 36.9 && h.lat < 42.1 && h.lng > -114.1 && h.lng < -108.9, `${h.key}: lat/lng in Utah`);
    assert.ok(h.phone === null || /^[0-9+()\-. ]{7,20}$/.test(h.phone), `${h.key}: phone`);
    assert.ok(typeof h.welcome === 'string' && h.welcome.length <= 240, `${h.key}: welcome`);
    assert.ok(Array.isArray(h.picks) && h.picks.length <= 8, `${h.key}: picks`);
    for (const p of h.picks) {
      assert.ok(p.title && p.title.length <= 80, `${h.key}: pick title`);
      assert.ok(p.note === null || (typeof p.note === 'string' && p.note.length <= 240), `${h.key}: pick note`);
      assert.ok(p.deal === null || UUID.test(p.deal) || (typeof p.deal === 'string' && p.deal.length <= 80), `${h.key}: pick deal`);
      assert.ok(p.url === null || /^https:\/\/\S+$/.test(p.url), `${h.key}: pick url`);
    }
  }
  // Real hotels are added only when they ask to be (HOTELS.md).
  assert.deepEqual(j.hotels.map(h => [h.key, h.name, h.demo]), [['demo', 'Sample Hotel', true]]);
});

test('the For hotels page: what guests and the front desk get, free, how to set up, and live samples', async () => {
  const t = await openPage('hotels.html');
  const { page } = t;
  assert.equal(await page.textContent('h1'), 'A free local companion for your guests');
  assert.equal(await page.getAttribute('#demo-page', 'href'), 'visit.html?h=demo');
  assert.equal(await page.getAttribute('#demo-card', 'href'), 'card.html?h=demo');
  assert.match(await page.getAttribute('#email', 'href'), /^mailto:support@powhour\.com\?subject=/);
  assert.deepEqual(await page.locator('h2').allTextContents(), ['What your guests get', 'What your front desk gets', 'Free, with no catch', 'Get set up']);
  assert.match(await page.textContent('body'), /no sponsored spots/);
  assert.equal(await page.locator('a[href="start.html"]').count(), 1);
  // The sample links open working pages.
  await page.click('#demo-page');
  await page.waitForURL(/visit\.html\?h=demo$/);
  await page.getByRole('heading', { name: /Welcome, guests of Sample Hotel/ }).waitFor();
  await t.close();
});

test('the new pages are linked, in the sitemap, and their short links go through the preview function', () => {
  assert.match(read('index.html'), /href="hotels\.html"/);
  assert.match(read('index.html'), /href="visit\.html"/);
  assert.match(read('for-business.html'), /href="hotels\.html"/);
  const sitemap = read('sitemap.xml');
  for (const p of ['visit.html', 'hotels.html']) assert.match(sitemap, new RegExp(`<loc>https://alwish45\\.github\\.io/nearby-site/${p.replace('.', '\\.')}</loc>`));
  const routes = JSON.parse(read('_routes.json')).include;
  for (const r of ['/v/*', '/visit', '/visit.html']) assert.ok(routes.includes(r), r);
});
