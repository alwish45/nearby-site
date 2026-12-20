// Send a flyer (flyer.html): pick a photo, it's shrunk to a JPEG, start_flyer
// names it, it's uploaded to that name in the flyers bucket, finish_flyer
// queues it for HQ. Every request is answered here.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { getBrowser, closeBrowser, SUPA_HOST, VOTER } from './helpers.mjs';

after(closeBrowser);
const URL_ = pathToFileURL(resolve(dirname(fileURLToPath(import.meta.url)), '../flyer.html')).href;
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const PATH = 'f/0b9d8f5e-1111-4a2b-9c3d-123456789abc.jpg';
// A 3000×1500 PNG, made in the page (a phone-sized photo).
// A JPEG's width and height, from its start-of-frame marker.
function jpegSize(buf) {
  for (let i = 2; i + 9 < buf.length;) {
    if (buf[i] !== 0xff) return null;
    const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xc3) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
    i += 2 + len;
  }
  return null;
}
const BIG = async page => page.evaluate(async () => {
  const c = document.createElement('canvas'); c.width = 3000; c.height = 1500;
  const x = c.getContext('2d'); x.fillStyle = '#c93f2a'; x.fillRect(0, 0, 3000, 1500);
  const b = await new Promise(r => c.toBlob(r, 'image/png'));
  return Array.from(new Uint8Array(await b.arrayBuffer()));
});

async function open(query = '', over = {}) {
  const b = await getBrowser();
  const context = await b.newContext({ viewport: { width: 390, height: 900 } });
  const page = await context.newPage();
  const state = { calls: [], uploads: [], errors: [] };
  page.on('pageerror', e => state.errors.push(String(e)));
  await context.addInitScript(k => { try { localStorage.setItem('nearby.voter', k); } catch {} }, VOTER);
  const handlers = {
    start_flyer: () => ({ code: 'fly123abcd', path: PATH }),
    finish_flyer: () => true,
    get_group: () => ({ code: 'k7m2x9', name: 'Wasatch Sluggers' }),
    ...over,
  };
  await context.route('**/*', async route => {
    const req = route.request(), u = new URL(req.url());
    if (u.protocol === 'file:' || u.protocol === 'blob:' || u.protocol === 'data:') return route.continue();
    if (u.hostname !== SUPA_HOST) return route.abort();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const reply = (status, data) => route.fulfill({ status, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(data ?? null) });
    if (u.pathname.startsWith('/storage/v1/object/flyers/')) {
      state.uploads.push({ path: u.pathname.replace('/storage/v1/object/flyers/', ''), headers: req.headers(), size: (req.postDataBuffer() || Buffer.alloc(0)).length,
        jpeg: (req.postDataBuffer() || Buffer.alloc(0)).subarray(0, 2).toString('hex') === 'ffd8', dims: jpegSize(req.postDataBuffer() || Buffer.alloc(0)) });
      return over.__upload ? reply(over.__upload, { message: 'nope' }) : reply(200, { Key: `flyers/${PATH}` });
    }
    const fn = u.pathname.split('/').pop(); let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch {}
    state.calls.push({ fn, body });
    const h = handlers[fn];
    if (!h) return reply(404, { message: 'nope' });
    const res = await h(body);
    if (res && res.__status) return reply(res.__status, res.__body);
    return reply(200, res);
  });
  await page.goto(URL_ + query);
  await page.waitForSelector('#file', { state: 'attached' });
  return { page, state, context };
}

test('a flyer goes up shrunk, to the name it was given, then into the queue', async () => {
  const { page, state, context } = await open('?g=K7M2X9');
  await page.getByText('For Wasatch Sluggers', { exact: false }).waitFor();
  assert.equal(await page.locator('#send').isDisabled(), true);
  await page.locator('#file').setInputFiles({ name: 'flyer.png', mimeType: 'image/png', buffer: Buffer.from(await BIG(page)) });
  await page.locator('img.preview').waitFor();
  await page.fill('#note', 'Every Tuesday through March');
  await page.fill('#contact', 'coach@example.com');
  await page.click('#send');
  await page.getByText('Thanks! We’ve got it.').waitFor();
  const start = state.calls.find(c => c.fn === 'start_flyer');
  assert.deepEqual(start.body, { p_key: VOTER, p_details: { ext: 'jpg', note: 'Every Tuesday through March', contact: 'coach@example.com', group: 'k7m2x9' } });
  assert.equal(state.uploads.length, 1);
  const up = state.uploads[0];
  assert.equal(up.path, PATH);
  assert.equal(up.headers['content-type'], 'image/jpeg');
  assert.equal(up.headers['x-upsert'], 'false');
  assert.ok(up.headers.apikey.startsWith('sb_publishable_'));
  assert.ok(up.jpeg, 'sent as a JPEG');
  assert.deepEqual(up.dims, [2000, 1000], '3000×1500 shrinks to 2000×1000');
  assert.deepEqual(state.calls.find(c => c.fn === 'finish_flyer').body, { p_code: 'fly123abcd', p_key: VOTER });
  // Send another starts over.
  await page.click('#again');
  assert.equal(await page.locator('#send').isDisabled(), true);
  assert.deepEqual(state.errors, []);
  await context.close();
});

test('the database’s own words when it turns one down; a failed upload says so and keeps the note', async () => {
  const { page, state, context } = await open('', { start_flyer: () => ({ __status: 400, __body: { code: 'P0001', message: 'that\'s plenty of flyers for today: send more tomorrow' } }) });
  await page.locator('#file').setInputFiles({ name: 'flyer.png', mimeType: 'image/png', buffer: Buffer.from(await BIG(page)) });
  await page.locator('img.preview').waitFor();
  await page.click('#send');
  await page.getByText('That\'s plenty of flyers for today: send more tomorrow.').waitFor();
  assert.equal(state.uploads.length, 0);
  await context.close();

  const b = await open('', { __upload: 403 });
  await b.page.locator('#file').setInputFiles({ name: 'flyer.png', mimeType: 'image/png', buffer: Buffer.from(await BIG(b.page)) });
  await b.page.locator('img.preview').waitFor();
  await b.page.fill('#note', 'Saturdays');
  await b.page.click('#send');
  await b.page.getByText('Couldn’t send it. Check your connection and try again.').waitFor();
  assert.equal(await b.page.inputValue('#note'), 'Saturdays');
  assert.equal(b.state.calls.some(c => c.fn === 'finish_flyer'), false);
  assert.deepEqual(b.state.errors, []);
  await b.context.close();
});

test('not a photo: a clear message, nothing sent', async () => {
  const { page, state, context } = await open();
  await page.locator('#file').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await page.getByText('That doesn’t look like a photo. Try a JPEG or PNG.').waitFor();
  assert.equal(state.calls.length, 0);
  await context.close();
});
