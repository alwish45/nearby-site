// Builds weekend.html, "This weekend in Salt Lake": the coming Friday to
// Sunday's events from PowHour, as a plain page search engines can read
// (.github/workflows/weekend.yml runs it Wednesdays and Fridays).
//   node scripts/weekend.mjs [YYYY-MM-DD]   (any date: that week's weekend)
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const API = 'https://vieoqoczhqbcxpflyjcp.supabase.co/rest/v1/';
const KEY = 'sb_publishable_nxsW5dUJNZJJf-gjGzfHLg_hxUXa9RU';
const SITE = 'https://powhour.com/';
const APP = 'https://apps.apple.com/us/app/id6812937568';
// Greater Salt Lake: the Wasatch Front and the nearby mountains.
const AREA = new Set(['salt lake city', 'south salt lake', 'west valley city', 'murray', 'millcreek', 'holladay', 'cottonwood heights', 'midvale', 'sandy', 'draper', 'west jordan', 'south jordan', 'taylorsville', 'herriman', 'riverton', 'bluffdale', 'kearns', 'magna', 'west haven', 'bountiful', 'north salt lake', 'woods cross', 'centerville', 'farmington', 'kaysville', 'layton', 'syracuse', 'clearfield', 'ogden', 'park city', 'alta', 'snowbird', 'brighton', 'solitude', 'heber city', 'midway', 'lehi', 'american fork', 'pleasant grove', 'orem', 'provo', 'sundance', 'eagle mountain', 'saratoga springs', 'powder mountain', 'spanish fork', 'tooele']);

const pad = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
// The Friday of the weekend to show: this week's, or today's on Fri/Sat/Sun.
export function weekendOf(today) {
  const dow = new Date(today + 'T12:00:00').getDay();
  const back = dow === 6 ? 1 : dow === 0 ? 2 : -(5 - dow);
  const fri = addDays(today, -back);
  return { fri, sun: addDays(fri, 2), days: [fri, addDays(fri, 1), addDays(fri, 2)] };
}
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const t12 = t => { if (!t) return ''; const [h, m] = String(t).split(':').map(Number); return `${((h + 11) % 12) + 1}${m ? ':' + pad(m) : ''}${h < 12 ? 'am' : 'pm'}`; };
export const isFree = e => /\bfree\b/i.test(e.price_info || '') && !/\$\s?\d/.test(e.price_info || '');
const dayName = s => new Date(s + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
const short = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).replace(/\s\S*$/, '') + '…' : t; };

const inArea = e => { const city = (e.businesses?.city || '').trim().toLowerCase(); return !city || AREA.has(city); };
export function pick(rows) {
  const seen = new Set();
  return rows.filter(e => {
    if (!inArea(e)) return false;
    const k = `${(e.title || '').toLowerCase()}|${e.valid_from}|${e.start_time || ''}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// Runs that started before the weekend and are still going (light shows,
// exhibits, plays): soonest to end first, one per place, without anything the
// day lists already have or that is only on weekdays.
export function stillRunning(rows, events = []) {
  const key = e => `${(e.title || '').trim().toLowerCase()}|${(e.businesses?.name || '').trim().toLowerCase()}`;
  const seen = new Set(events.map(key));
  return rows
    .filter(e => inArea(e) && ( !e.recurring_days?.length || e.recurring_days.some(d => [5, 6, 0].includes(Number(d)))))
    .sort((a, b) => a.valid_until.localeCompare(b.valid_until) || a.title.localeCompare(b.title))
    .filter(e => !seen.has(key(e)) && seen.add(key(e)));
}

function runCard(e, wk) {
  const where = [e.businesses?.name, e.businesses?.city].filter(Boolean).join(' · ');
  const d = new Date(e.valid_until + 'T12:00:00');
  const ends = e.valid_until <= wk.sun ? `Last day ${d.toLocaleDateString('en-US', { weekday: 'long' })}`
    : `Through ${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
  const price = isFree(e) ? '' : short(e.price_info, 40);
  return `<li><a class="ev" href="deal.html?d=${esc(e.id)}"><div><h3>${esc(e.title)}</h3>${where ? `<p class="where">${esc(where)}</p>` : ''}<p class="meta">${isFree(e) ? '<b class="free">Free</b> ' : ''}${esc([ends, price].filter(Boolean).join(' · '))}</p></div></a></li>`;
}

function card(e) {
  const where = [e.businesses?.name, e.businesses?.city].filter(Boolean).join(' · ');
  const when = e.start_time ? t12(e.start_time) + (e.end_time ? '–' + t12(e.end_time) : '') : '';
  const meta = [when, isFree(e) ? 'Free' : short(e.price_info, 40)].filter(Boolean).join(' · ');
  return `<li><a class="ev" href="deal.html?d=${esc(e.id)}">
      ${e.image_url ? `<img src="${esc(e.image_url)}" alt="" loading="lazy" onerror="this.remove()">` : ''}
      <div><h3>${esc(e.title)}</h3>${where ? `<p class="where">${esc(where)}</p>` : ''}${meta ? `<p class="meta">${isFree(e) ? '<b class="free">Free</b> ' : ''}${esc(isFree(e) ? when : meta)}</p>` : ''}${e.description ? `<p class="desc">${esc(short(e.description, 160))}</p>` : ''}</div></a></li>`;
}

// "520 26th St, Ogden, UT": the town and state once, whether or not the address has them.
export function placeAddress(b) {
  const a = String(b?.address || '').trim(), c = String(b?.city || '').trim();
  const town = c && !a.toLowerCase().includes(c.toLowerCase()) ? c : '';
  return [a, town, /\b(UT|Utah)\b/.test(a) ? '' : 'UT'].filter(Boolean).join(', ');
}

function jsonLd(events) {
  return events.slice(0, 50).map(e => ({
    '@context': 'https://schema.org', '@type': 'Event', name: e.title,
    startDate: e.start_time ? `${e.valid_from}T${String(e.start_time).slice(0, 5)}` : e.valid_from,
    ...(e.description ? { description: short(e.description, 300) } : {}),
    ...(e.image_url ? { image: [e.image_url] } : {}),
    url: `${SITE}deal.html?d=${e.id}`,
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode', eventStatus: 'https://schema.org/EventScheduled',
    location: { '@type': 'Place', name: e.businesses?.name || 'Salt Lake area', address: placeAddress(e.businesses) },
    ...(isFree(e) ? { isAccessibleForFree: true } : {}),
  }));
}

export function render(events, wk, builtAt = new Date(), running = []) {
  const md = s => new Date(s + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  // "Dec 18–20", or "Jan 30–Feb 1" across a month end.
  const range = `${md(wk.fri)}–${wk.sun.slice(5, 7) === wk.fri.slice(5, 7) ? Number(wk.sun.slice(8)) : md(wk.sun)}`;
  const free = events.filter(isFree).length;
  const sections = wk.days.map(d => {
    const list = events.filter(e => e.valid_from === d);
    return list.length ? `<section><h2>${esc(dayName(d))} <span>${list.length}</span></h2><ul>${list.map(card).join('')}</ul></section>` : '';
  }).join('\n');
  const runs = running.length ? `<section id="running"><h2>Still running <span>${running.length}</span></h2><p class="note">Shows, lights and exhibits that opened earlier. Some aren’t on every day, so check before you go.</p><ul>${running.map(e => runCard(e, wk)).join('')}</ul></section>` : '';
  const title = `Things to do in Salt Lake this weekend (${range})`;
  const desc = `${events.length} events around Salt Lake this weekend, ${range}${free ? `, ${free} of them free` : ''}: concerts, markets, shows, family events and more, from PowHour.`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE}weekend.html">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE}weekend.html">
<meta property="og:image" content="${SITE}img/share.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" href="img/favicon.png">
<link rel="apple-touch-icon" href="img/apple-touch-icon.png">
<script type="application/ld+json">${JSON.stringify(jsonLd(events)).replace(/</g, '\\u003c')}</script>
<style>
  :root { --bg:#f5f8fc; --ink:#0e1a2b; --muted:#5a687b; --fill:#a8321f; --line:#e2e9f1; }
  * { box-sizing:border-box; }
  body { margin:0; background:var(--bg); color:var(--ink); font:18px/1.55 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; overflow-wrap:anywhere; }
  main { max-width:680px; margin:0 auto; padding:20px 18px 64px; }
  .logo { font-weight:800; font-size:24px; letter-spacing:-0.5px; text-decoration:none; color:var(--ink); }
  .logo span { color:var(--fill); }
  h1 { font-size:32px; line-height:1.15; margin:22px 0 8px; letter-spacing:-0.5px; }
  .lead { font-size:19px; color:#26364b; margin:0 0 18px; }
  h2 { font-size:24px; margin:30px 0 10px; position:sticky; top:0; background:var(--bg); padding:8px 0; z-index:1; }
  h2 span { color:var(--muted); font-size:17px; font-weight:600; }
  ul { list-style:none; padding:0; margin:0; }
  .ev { display:flex; gap:14px; background:#fff; border:1.5px solid var(--line); border-radius:16px; padding:12px; margin-bottom:10px; text-decoration:none; color:var(--ink); }
  .ev img { width:96px; height:96px; object-fit:cover; border-radius:12px; flex-shrink:0; background:var(--line); }
  .ev h3 { font-size:19px; line-height:1.25; margin:0 0 4px; }
  .ev p { margin:0; }
  .where { font-weight:600; color:#26364b; font-size:16px; }
  .meta { color:var(--muted); font-size:16px; }
  .desc { color:var(--muted); font-size:16px; margin-top:4px !important; }
  .free { color:#1e7a46; }
  .note { color:var(--muted); font-size:16px; margin:0 0 12px; }
  .lead a { color:var(--fill); font-weight:600; }
  .cta { display:block; text-align:center; background:var(--fill); color:#fff; font-weight:800; text-decoration:none; padding:16px; border-radius:16px; margin:22px 0 8px; font-size:19px; }
  .biz { background:#fff; border:1.5px solid var(--line); border-radius:16px; padding:16px; margin-top:28px; }
  .biz a { color:var(--fill); font-weight:700; }
  footer { color:var(--muted); font-size:15px; margin-top:28px; }
  footer a { color:var(--muted); }
</style>
</head>
<body>
<main>
  <a class="logo" href="index.html">Pow<span>Hour</span></a>
  <h1>This weekend in Salt Lake</h1>
  <p class="lead">${esc(range)} · ${events.length} events${free ? `, ${free} free` : ''}${running.length ? `, plus <a href="#running">${running.length} still running</a>` : ''}. Tap one for times, the address and directions.</p>
  <a class="cta" href="${APP}">Get PowHour: happy hours, events and specials near you</a>
${sections || '<p class="lead">No events listed for this weekend yet. Check back Friday.</p>'}
${runs}
  <div class="biz"><b>Hosting something?</b> Businesses can claim their listing free and post events, specials and happy hours. <a href="claim.html">Claim your business</a></div>
  <footer>Updated ${esc(builtAt.toLocaleDateString('en-US', { timeZone: 'America/Denver', weekday: 'short', month: 'short', day: 'numeric' }))}. Times can change: check with the venue. PowHour is an independent guide and isn’t affiliated with the places listed. <a href="index.html">About PowHour</a> · <a href="privacy.html">Privacy</a></footer>
</main>
<script src="app-links.js"></script>
</body>
</html>
`;
}

async function main() {
  const today = process.argv[2] || new Date().toLocaleDateString('en-CA', { timeZone: 'America/Denver' });
  const wk = weekendOf(today);
  const get = async (fields, range, order) => {
    const q = new URLSearchParams({ select: `id,title,description,start_time,end_time,price_info,image_url,valid_from,${fields}businesses(name,city,address)`, deal_type: 'eq.limited_run', is_active: 'eq.true', needs_review: 'not.is.true', order, limit: '400' });
    const res = await fetch(`${API}deals?${q}&${range}`, { headers: { apikey: KEY } });
    if (!res.ok) throw new Error(`Events: HTTP ${res.status} ${await res.text()}`);
    return res.json();
  };
  const events = pick(await get('', `valid_from=gte.${wk.fri}&valid_from=lte.${wk.sun}`, 'valid_from,start_time.nullslast,title'));
  const running = stillRunning(await get('valid_until,recurring_days,', `valid_from=lt.${wk.fri}&valid_until=gte.${wk.fri}`, 'valid_until,title'), events);
  writeFileSync(new URL('../weekend.html', import.meta.url), render(events, wk, new Date(), running));
  console.log(`weekend.html: ${events.length} events and ${running.length} still running, ${wk.fri} to ${wk.sun}`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch(e => { console.error(e.message); process.exit(1); });
