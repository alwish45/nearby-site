// Opens a page of the site the way a phone would get it: every file served
// from this repo on a fake host (so fetch('hotels.json') works as on the real
// site), and every Supabase call answered by `handlers`; anything else is
// blocked. Used by the visit, card and hotels page tests.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve, dirname, extname } from 'node:path';
import { getBrowser, SUPA_HOST } from './helpers.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const SITE = 'https://site.test';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.xml': 'application/xml' };

// hotels: replaces hotels.json (an Error makes it fail to load). now: a fixed clock.
// handlers: { name: (body, url) => answer }, name being the last part of the path (an RPC or a table).
export async function openPage(path, { handlers = {}, ua, hotels, now, viewport = { width: 390, height: 844 } } = {}) {
  const b = await getBrowser();
  const context = await b.newContext({ timezoneId: 'America/Denver', viewport, ...(ua ? { userAgent: ua } : {}) });
  const page = await context.newPage();
  const state = { calls: [], errors: [], files: [] };
  page.on('pageerror', e => state.errors.push(String(e)));
  if (now) await page.clock.setFixedTime(new Date(now));
  await context.route('**/*', async route => {
    const req = route.request(), u = new URL(req.url());
    if (u.origin === SITE) {
      const file = decodeURIComponent(u.pathname.slice(1)) || 'index.html';
      state.files.push(file);
      if (file === 'hotels.json' && hotels !== undefined) return hotels instanceof Error ? route.abort() : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(hotels) });
      try { return route.fulfill({ status: 200, contentType: TYPES[extname(file)] || 'application/octet-stream', body: readFileSync(resolve(ROOT, file)) }); }
      catch { return route.fulfill({ status: 404, body: 'not found' }); }
    }
    if (u.hostname !== SUPA_HOST) return route.abort();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const fn = u.pathname.split('/').pop(); let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch {}
    state.calls.push({ fn, body, url: req.url() });
    const h = handlers[fn];
    const reply = (status, data) => route.fulfill({ status, headers: { ...CORS, 'content-type': 'application/json' }, body: JSON.stringify(data ?? null) });
    if (!h) return reply(404, { message: 'nope' });
    const res = await h(body, u);
    if (res && res.__status) return reply(res.__status, res.__body);
    return reply(200, res);
  });
  await page.goto(SITE + '/' + path);
  return { page, state, context, calls: fn => state.calls.filter(c => c.fn === fn),
    close: async () => { const errs = state.errors; await context.close(); if (errs.length) throw new Error(errs.join('; ')); } };
}
