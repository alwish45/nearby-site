// gifts.html: the app's Gifts guide on the web, made by scripts/gifts.mjs.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { closeBrowser } from './helpers.mjs';
import { openPage } from './site.mjs';

after(closeBrowser);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = f => readFileSync(resolve(ROOT, f), 'utf8');
const shown = page => page.locator('#list li:visible').count();

test('the list, its tabs and the seller links work', async () => {
  const t = await openPage('gifts.html'), { page } = t;
  const all = await shown(page);
  assert.ok(all >= 25, `${all} gifts`);
  for (const a of await page.locator('#list a').all()) assert.match(await a.getAttribute('href'), /^https:\/\/\S+$/);
  for (const how of ['online', 'mail', 'local', 'pickup']) {
    await page.click(`#tabs [data-how="${how}"]`);
    const n = await shown(page);
    assert.ok(n > 0 && n < all, how);
    assert.equal(n, await page.locator(`#list li[data-how~="${how}"]`).count(), how);
    assert.equal(await page.locator('#list section:visible:not(:has(li:visible))').count(), 0, `${how}: no empty shelf`);
  }
  await page.click('#tabs [data-how="any"]');
  assert.equal(await shown(page), all);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await t.close();
});

test('share copies the page’s link where the phone has no share sheet', async () => {
  const t = await openPage('gifts.html'), { page } = t;
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: u => { window.copied = u; return Promise.resolve(); } }, configurable: true });
  });
  await page.click('#share');
  await page.getByText('Link copied').waitFor();
  assert.equal(await page.evaluate(() => window.copied), 'https://powhour.com/gifts.html');
  await t.close();
});

test('it’s linked, in the sitemap, has its picture, and /gifts opens it', async () => {
  assert.match(read('index.html'), /href="gifts\.html"/);
  assert.match(read('sitemap.xml'), /powhour\.com\/gifts\.html/);
  assert.ok(existsSync(resolve(ROOT, 'img/share-gifts.png')));
  assert.match(read('404.html'), /return 'gifts\.html'/);
});
