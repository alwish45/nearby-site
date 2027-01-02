// Builds today.json for the app's Today page (lib/today.js in the app's repo,
// where this file's tests are: change scripts/site/today.mjs there too).
//
//   node scripts/today.mjs [today.json]
//
// One source, checked Jan 1, 2027: Utah News Dispatch's feed (CC BY-NC-ND 4.0).
// We keep a story's headline, date and link, and name them. Never the summary,
// text or photo that come with it. Ask in writing before adding another
// newsroom: TownLift's terms say no to this, and KSL's, KUER's and KPCW's were
// not confirmed.
// When the feed fails, the last headlines stay with their own date, and the app
// stops showing them after two days.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const FEED = 'https://utahnewsdispatch.com/feed/localFeed/';

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '’', nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…' };
const code = n => { try { return String.fromCodePoint(n); } catch { return ''; } };
export const text = html => String(html || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ')
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => code(parseInt(h, 16))).replace(/&#(\d+);/g, (_, n) => code(Number(n)))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m).replace(/\s+/g, ' ').trim();

// The feed → [{ title, url, date }], newest first. News only: no opinion pieces.
export function parseNews(xml, max = 8) {
  const out = [];
  for (const [item] of String(xml).matchAll(/<item\b[\s\S]*?<\/item>/gi)) {
    const head = item.replace(/<(description|content:encoded)\b[\s\S]*?<\/\1>/gi, ''); // never read, never kept
    const tag = t => text(new RegExp(`<${t}\\b[^>]*>([\\s\\S]*?)</${t}>`, 'i').exec(head)?.[1]);
    const cats = [...head.matchAll(/<category\b[^>]*>([\s\S]*?)<\/category>/gi)].map(m => text(m[1]));
    const title = tag('title'), url = tag('link'), t = Date.parse(tag('pubDate'));
    if (!title || !/^https:\/\/utahnewsdispatch\.com\//.test(url) || !Number.isFinite(t)) continue;
    if (cats.some(c => /commentary|opinion|column/i.test(c))) continue;
    out.push({ title, url, date: new Date(t).toISOString() });
  }
  if (!out.length) throw new Error('no stories found in the feed');
  return out.sort((a, b) => b.date.localeCompare(a.date)).slice(0, max);
}

const page = async url => {
  const res = await fetch(url, { headers: { 'User-Agent': 'PowHour (https://powhour.com)' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`${res.status} from ${new URL(url).host}`);
  return res.text();
};
// The new file, or the last one (old) when the feed doesn't answer.
export async function build(old = {}, get = page, now = new Date()) {
  try { return { file: { news: parseNews(await get(FEED)), newsAt: now.toISOString() }, failed: null }; }
  catch (e) { return { file: { news: old.news || [], newsAt: old.newsAt || null }, failed: e.message }; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const path = process.argv[2] || 'today.json';
  let old = {};
  try { old = JSON.parse(readFileSync(path, 'utf8')); } catch { /* the first run */ }
  const { file, failed } = await build(old);
  writeFileSync(path, `${JSON.stringify(file, null, 1)}\n`);
  console.log(`${file.news.length} headlines`);
  if (failed) { console.error(`FAILED ${failed}`); process.exitCode = 1; }
}
