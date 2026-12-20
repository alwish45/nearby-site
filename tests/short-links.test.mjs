// Short links (404.html): /p/CODE, /e/CODE, /g/CODE, /d/ID, /m/ID, /v/HOTEL, /start and /visit go on
// to the real pages, on powhour.com and on GitHub Pages under /nearby-site.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { getBrowser, closeBrowser } from './helpers.mjs';

after(closeBrowser);
const HTML = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../404.html'), 'utf8');
const ID = '0b9d8f5e-1111-4a2b-9c3d-123456789abc';

// Serves 404.html for every address on a fake host and records where it sends you.
async function landing(url) {
  const b = await getBrowser();
  const context = await b.newContext();
  const page = await context.newPage();
  const seen = [];
  await context.route('**/*', route => {
    const u = route.request().url();
    seen.push(u);
    if (seen.length === 1) return route.fulfill({ status: 404, contentType: 'text/html', body: HTML });
    return route.fulfill({ status: 200, contentType: 'text/html', body: '<h1>page</h1>' });
  });
  await page.goto(url);
  await page.waitForLoadState('load');
  // The address bar, so a #section (never sent in a request) shows too.
  const where = seen.length > 1 ? page.url() : null;
  const text = where ? null : await page.textContent('h1');
  const start = where ? null : await page.getAttribute('#start', 'href');
  await context.close();
  return { where, text, start };
}

test('short links on powhour.com go to the full pages, keeping the #section', async () => {
  assert.equal((await landing('https://powhour.com/p/K7M2X9QA4RTD')).where, 'https://powhour.com/vote.html?p=k7m2x9qa4rtd');
  assert.equal((await landing('https://powhour.com/p/k7m2x9qa4rtd#hangout')).where, 'https://powhour.com/vote.html?p=k7m2x9qa4rtd#hangout');
  assert.equal((await landing('https://powhour.com/e/ev12345')).where, 'https://powhour.com/event.html?e=ev12345');
  assert.equal((await landing('https://powhour.com/g/grp2345678/')).where, 'https://powhour.com/group.html?c=grp2345678');
  assert.equal((await landing('https://powhour.com/n/news234567')).where, 'https://powhour.com/newsletter.html?n=news234567');
  assert.equal((await landing('https://alwish45.github.io/nearby-site/newsletters')).where, 'https://alwish45.github.io/nearby-site/newsletter.html');
  assert.equal((await landing('https://powhour.com/guide')).where, 'https://powhour.com/guide.html');
  assert.equal((await landing(`https://powhour.com/d/${ID}`)).where, `https://powhour.com/deal.html?d=${ID}`);
  assert.equal((await landing(`https://powhour.com/m/${ID.toUpperCase()}`)).where, `https://powhour.com/menu.html?b=${ID}`);
  assert.equal((await landing(`https://alwish45.github.io/nearby-site/m/${ID}/`)).where, `https://alwish45.github.io/nearby-site/menu.html?b=${ID}`);
  assert.equal((await landing(`https://powhour.com/start?d=${ID}`)).where, `https://powhour.com/start.html?d=${ID}`);
  assert.equal((await landing('https://powhour.com/v/Demo')).where, 'https://powhour.com/visit.html?h=demo');
  assert.equal((await landing('https://powhour.com/v/grand-hotel/')).where, 'https://powhour.com/visit.html?h=grand-hotel');
  assert.equal((await landing('https://powhour.com/visit?stay=parkcity')).where, 'https://powhour.com/visit.html?stay=parkcity');
  assert.equal((await landing('https://powhour.com/hotels')).where, 'https://powhour.com/hotels.html');
});

test('the same short links work on GitHub Pages under /nearby-site', async () => {
  assert.equal((await landing('https://alwish45.github.io/nearby-site/p/abc1234')).where, 'https://alwish45.github.io/nearby-site/vote.html?p=abc1234');
  assert.equal((await landing('https://alwish45.github.io/nearby-site/groups')).where, 'https://alwish45.github.io/nearby-site/group.html');
  assert.equal((await landing('https://alwish45.github.io/nearby-site/v/demo')).where, 'https://alwish45.github.io/nearby-site/visit.html?h=demo');
});

test('anything else shows a friendly not-found page with the right links', async () => {
  const a = await landing('https://powhour.com/p/bad!code');
  assert.equal(a.where, null);
  assert.equal(a.text, 'That page isn’t here');
  assert.equal(a.start, '/start.html');
  const b = await landing('https://alwish45.github.io/nearby-site/whatever');
  assert.equal(b.start, '/nearby-site/start.html');
  // Not a way to send people to other sites.
  assert.equal((await landing('https://powhour.com//evil.example.com/p/abc1234')).where, null);
  assert.equal((await landing('https://powhour.com/v/-x')).where, null);
  assert.equal((await landing('https://powhour.com/m/not-a-uuid')).where, null);
});
