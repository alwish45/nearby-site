// Builds today.json for the app's Today page (lib/today.js in the app's repo,
// where this file's tests are: change scripts/site/today.mjs there too).
//
//   node scripts/today.mjs [today.json]
//
// Two sources, both checked Jan 1, 2027:
// - Utah's Public Notice Website (utah.gov/pmn), where councils must post their
//   meetings. Public record: we keep the name, the time and the notice's link.
// - Utah News Dispatch's feed (CC BY-NC-ND 4.0): we keep a story's headline, date
//   and link, and name them. Never the summary, text or photo that come with it.
// Ask in writing before adding another newsroom: TownLift's terms say no to
// this, and KSL's, KUER's and KPCW's were not confirmed.
// A source that fails keeps its last answer and that answer's own date, and the
// app stops showing it after two days.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const PMN = 'https://www.utah.gov';
export const BODIES = { slc: 1360, slco: 709, parkcity: 653, summit: 1330 };
export const FEED = 'https://utahnewsdispatch.com/feed/localFeed/';

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '’', nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…' };
const code = n => { try { return String.fromCodePoint(n); } catch { return ''; } };
export const text = html => String(html || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ')
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => code(parseInt(h, 16))).replace(/&#(\d+);/g, (_, n) => code(Number(n)))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m).replace(/\s+/g, ' ').trim();

// Posted there, but nothing to go to: the year's calendar, a passed ordinance's summary, a mistake.
const NOT_A_MEETING = /annual (council )?(meeting|notice)|meeting (schedule|calendar)|schedule of meetings|synopsis|published in error|\bminutes\b/i;
const CANCELLED = /cancel/i;
// A notice's title in plain words: { title, hearing }.
export function plainTitle(raw) {
  let t = text(raw);
  const hearing = /public hearing|\bhearing\b|^SCC PH\b/i.test(t);
  t = t.replace(/^SCC PH\s+(SBPC\s+)?/i, '')
    .replace(/^(county council |city council )?public hearing notice\s*([-–:]|of|on|regarding)?\s*/i, '')
    .replace(/^(amended )?notice of (a )?(continued )?public hearing\s*(on|for|regarding|to consider)?\s*[-–:]?\s*/i, '')
    .replace(/^notice of (a )?/i, '').replace(/\s+[-–](?=\S)/g, ', ').trim();
  if (!t) return { title: 'Public hearing', hearing };
  if (/work session/i.test(t) && /agenda|council/i.test(t)) return { title: 'Work session', hearing };
  if (/formal meeting/i.test(t)) return { title: 'Formal meeting', hearing };
  if (/^((salt lake |park |summit )?(city |county )?council )?(regular )?(meeting|agenda)( amended)?( agenda)?$/i.test(t)) return { title: 'Regular meeting', hearing };
  return { title: t[0].toUpperCase() + t.slice(1), hearing };
}

// One council's page → [{ council, title, hearing, at, url }], soonest first.
// `today` is a Utah date: what's over isn't kept.
export function parseNotices(html, council, today) {
  const rows = [];
  for (const [tr] of String(html).matchAll(/<tr\b[\s\S]*?<\/tr>/gi)) {
    const a = /<a\b[^>]*href=["']([^"']*\/pmn\/sitemap\/notice\/(\d+)\.html)["'][^>]*>([\s\S]*?)<\/a>/i.exec(tr);
    const d = /(\d{4})\/(\d\d)\/(\d\d)\s+(\d\d?):(\d\d)\s*([AP])M/i.exec(text(tr.slice(a ? a.index + a[0].length : 0)));
    if (!a || !d) continue;
    const h = (Number(d[4]) % 12) + (/p/i.test(d[6]) ? 12 : 0);
    rows.push({ raw: text(a[3]), at: `${d[1]}-${d[2]}-${d[3]}T${String(h).padStart(2, '0')}:${d[5]}`, url: `${PMN}/pmn/sitemap/notice/${a[2]}.html` });
  }
  // A page we can't read must not pass for a council with no meetings.
  if (!rows.length) throw new Error(`no notices found for ${council}`);
  const off = new Set(rows.filter(r => CANCELLED.test(r.raw)).map(r => r.at));
  return rows.filter(r => r.at.slice(0, 10) >= today && !r.at.endsWith('T00:00') && !off.has(r.at) && !NOT_A_MEETING.test(r.raw))
    .map(r => ({ council, ...plainTitle(r.raw), at: r.at, url: r.url })).sort((x, y) => x.at.localeCompare(y.at));
}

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
// The new file, from the last one (old) where a source doesn't answer.
export async function build(old = {}, get = page, now = new Date()) {
  const at = now.toISOString(), today = now.toLocaleDateString('en-CA', { timeZone: 'America/Denver' });
  const out = { meetings: old.meetings || [], meetingsAt: old.meetingsAt || null, news: old.news || [], newsAt: old.newsAt || null };
  const failed = [];
  try {
    const all = [];
    for (const [k, id] of Object.entries(BODIES)) all.push(...parseNotices(await get(`${PMN}/pmn/sitemap/publicbody/${id}.html`), k, today));
    out.meetings = all.sort((a, b) => a.at.localeCompare(b.at)); out.meetingsAt = at;
  } catch (e) { failed.push(`meetings: ${e.message}`); }
  try { out.news = parseNews(await get(FEED)); out.newsAt = at; } catch (e) { failed.push(`news: ${e.message}`); }
  return { file: out, failed };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const path = process.argv[2] || 'today.json';
  let old = {};
  try { old = JSON.parse(readFileSync(path, 'utf8')); } catch { /* the first run */ }
  const { file, failed } = await build(old);
  writeFileSync(path, `${JSON.stringify(file, null, 1)}\n`);
  console.log(`${file.meetings.length} meetings, ${file.news.length} headlines`);
  for (const f of failed) console.error(`FAILED ${f}`);
  if (failed.length === 2) process.exitCode = 1;
}
