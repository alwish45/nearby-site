// Link previews that show what was shared, for when powhour.com is served by
// Cloudflare Pages (DEPLOY_PREVIEWS.md). GitHub Pages ignores this folder.
//
// A text with powhour.com/p/k7m2x9qa4rtd then previews as
//   "Friday crew 🗳️"
//   "Fri, Dec 26 · Red Iguana, then Kilby Court · 4 going. Tap to vote and say if you’re in, no app needed."
// instead of the same generic card for every plan.
//
// For a shared link (/p/CODE, /e/CODE, /g/CODE, /d/ID, /n/CODE, and the long
// vote.html?p=CODE style links too) it reads the public summary from Supabase
// with the site's publishable key (the same calls the pages make), writes it
// into the page's title and og tags, and serves the page with HTTP 200. Short
// links also get their address swapped to the full page before the page's
// script runs, so the pages work unchanged. Anything else, or any failure or
// slow answer, serves the site as it is.
//
// A restaurant's or bar's QR menu (/m/ID, or menu.html?b=ID) previews as
//   "Quarters: today’s specials 🍻"
//   "Happy Hour · Trivia Night · Salt Lake City. Specials, hours and directions, no app needed."
// from the business and its live listings (the same reads menu.html makes).
//
// A hotel's guest page (/v/KEY, or visit.html?h=KEY) previews as
//   "Sample Hotel guests: tonight in Salt Lake 🌙"
// from the site's own hotels.json (no Supabase call).
//
// Everything here only reads, and only what the page itself shows anyone with
// the link: no guest names, and an event's private address never (get_event
// leaves it out without a guest key).

const SUPABASE = 'https://vieoqoczhqbcxpflyjcp.supabase.co';
const KEY = 'sb_publishable_nxsW5dUJNZJJf-gjGzfHLg_hxUXa9RU';
const CODE = /^[a-z0-9]{5,16}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HOTEL = /^[a-z0-9][a-z0-9-]{0,39}$/; // a hotels.json key

// kind: [short letter, page, query param]
const KINDS = {
  plan: ['p', 'vote', 'p'],
  event: ['e', 'event', 'e'],
  group: ['g', 'group', 'c'],
  deal: ['d', 'deal', 'd'],
  newsletter: ['n', 'newsletter', 'n'],
  hotel: ['v', 'visit', 'h'],
  menu: ['m', 'menu', 'b'],
};
const VALID = { deal: UUID, hotel: HOTEL, menu: UUID };

// Which shared thing a request is for, or null.
//   { kind, code, page: 'vote', short: true }
export function routeOf(url) {
  const u = new URL(url);
  const path = u.pathname.replace(/\/+$/, '');
  for (const [kind, [letter, page, param]] of Object.entries(KINDS)) {
    const valid = v => (VALID[kind] || CODE).test(v);
    const m = new RegExp(`^/${letter}/([^/]+)$`, 'i').exec(path);
    if (m && valid(m[1].toLowerCase())) return { kind, code: m[1].toLowerCase(), page, short: true };
    if (path === `/${page}.html` || path === `/${page}`) {
      const v = (u.searchParams.get(param) || '').toLowerCase();
      if (valid(v)) return { kind, code: v, page, short: false };
    }
  }
  return null;
}

// ------------------------------------------------------------ preview text
const clip = (s, n) => { const t = String(s ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t; };
const t12 = t => { if (!t) return ''; const [h, m] = String(t).split(':').map(Number); return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'}`; };
const dayText = d => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric' }) : '');
const list = names => { const n = [...new Set(names.filter(Boolean))]; return n.length > 2 ? `${n.slice(0, -1).join(', ')} or ${n[n.length - 1]}` : n.join(' or '); };
const placeOf = o => (o ? (o.own ? o.title : o.business || o.title) : '');
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function planPreview(p) {
  const title = clip(p.title || 'Plans', 60);
  const parts = Array.isArray(p.parts) ? p.parts : [];
  const opts = Array.isArray(p.options) ? p.options : [];
  const f = p.final;
  let where = '', when = dayText((f && f.day) || p.plan_day);
  if (f && Array.isArray(f.parts)) where = f.parts.map(i => placeOf(opts[i])).filter(Boolean).join(', then ');
  else if (f && f.option != null) where = placeOf(opts[f.option]);
  else if (parts.length > 1) where = parts.map((_, pi) => list(opts.filter(o => o.part === pi).map(placeOf))).filter(Boolean).join(', then ');
  else where = list(opts.map(placeOf));
  const firstTime = (f && f.time) || (parts[0] && parts[0].time);
  if (when && firstTime) when += ` · ${t12(firstTime)}`;
  const going = ((p.rsvp && p.rsvp.in) || p.down || []).length;
  const voted = Number(p.voter_count) || 0;
  const count = going ? `${going} going` : voted ? plural(voted, 'vote') : '';
  const vote = !f && opts.length > 1;
  const ended = p.closed && !f;
  const ask = ended ? 'This plan has ended.' : f ? 'It’s final. Tap to say if you’re in, no app needed.' : vote ? 'Tap to vote and say if you’re in, no app needed.' : 'Tap to say if you’re in, no app needed.';
  return {
    title: `${title} ${f ? '✅' : vote ? '🗳️' : '🙌'}`,
    description: clip(`${[when, where, count].filter(Boolean).join(' · ')}${when || where || count ? '. ' : ''}${ask}`, 190),
    image: 'img/share-plan.png',
  };
}
const EVENT_ICON = { party: '🎉', birthday: '🎂', game_night: '🎲', dinner: '🍽️', shower: '🍼', graduation: '🎓', holiday: '🎄', meetup: '👋', book_club: '📚', other: '✨' };
function eventPreview(ev) {
  const e = ev.event || {};
  const when = [dayText(e.date), t12(e.start)].filter(Boolean).join(' · ');
  const place = e.place ? clip(e.place.business || e.place.title || '', 50) : '';
  const heads = Number(ev.heads && ev.heads.heads) || 0;
  const book = e.kind === 'book_club' && e.book && e.book.title ? `Reading ${clip(e.book.title, 50)}` : '';
  const ask = ev.cancelled ? 'This event was cancelled.' : 'Tap Going, Maybe or Can’t go. No app needed.';
  return {
    title: `${ev.cancelled ? 'Cancelled: ' : 'You’re invited: '}${clip(ev.title || 'an event', 60)} ${EVENT_ICON[e.kind] || '🎉'}`,
    description: clip(`${[when, place, book, heads ? `${heads} going` : ''].filter(Boolean).join(' · ')}. ${ask}`, 190),
    image: 'img/share-event.png',
  };
}
function groupPreview(g) {
  const next = Array.isArray(g.events) && g.events[0];
  const members = Number(g.members) || 0;
  const bits = [clip(g.schedule, 70), g.area ? clip(g.area, 40) : '', members > 1 ? `${members} members` : '',
    next ? `Next: ${[dayText(next.date), t12(next.start)].filter(Boolean).join(' ')}` : ''].filter(Boolean);
  return {
    title: `Join ${clip(g.name || 'the group', 60)}${g.emoji ? ` ${g.emoji}` : ' 👋'}`,
    description: clip(`${bits.join(' · ')}${bits.length ? '. ' : ''}Join free from the link, no app or account needed.`, 190),
    image: 'img/share-group.png',
  };
}
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function dealPreview(d) {
  const b = d.businesses || {};
  const days = (d.recurring_days || []).slice().sort((a, x) => a - x);
  const day = d.valid_from && d.valid_from === d.valid_until ? dayText(d.valid_from)
    : days.length === 7 || (!days.length && d.deal_type === 'always_on') ? 'Every day' : days.length ? days.map(n => DAYS[n]).join(', ') : '';
  const time = d.start_time ? `${t12(d.start_time)}${d.end_time ? `–${t12(d.end_time)}` : ''}` : '';
  const when = [day, time].filter(Boolean).join(' · ');
  return {
    title: `${clip(d.title, 60)}${b.name ? ` at ${clip(b.name, 40)}` : ''} 👀`,
    description: clip(`${[when, clip(d.price_info, 40), b.city].filter(Boolean).join(' · ')}${when || d.price_info || b.city ? '. ' : ''}See the details or plan a night there with friends. Free, no app needed.`, 190),
    image: /^https:\/\//.test(d.image_url || '') ? d.image_url : 'img/share-deal.png',
  };
}
function newsletterPreview(n) {
  const latest = Array.isArray(n.issues_list) && n.issues_list[0];
  return {
    title: `${n.emoji ? `${n.emoji} ` : '📰 '}${clip(n.name || 'A newsletter', 60)}`,
    description: clip(`${latest ? `Latest: “${clip(latest.title, 60)}”. ` : ''}${n.about ? `${clip(n.about, 90)} ` : ''}Read it free, no app needed.`, 190),
    image: 'img/share-newsletter.png',
  };
}
// A hotel's guest page (visit.html?h=KEY), from its hotels.json entry.
const AREA = { downtown: 'Salt Lake', cottonwood: 'Salt Lake', parkcity: 'Park City', ogden: 'Ogden', provo: 'Provo' };
function hotelPreview(h) {
  return {
    title: `${clip(h.name || 'Hotel', 60)} guests: tonight in ${AREA[h.area] || 'Salt Lake'} 🌙`,
    description: 'What’s on tonight near the hotel, happy hours you can walk to, events this week, ski tips and local know-how. Free, no app needed.',
    image: 'img/share-visit.png',
  };
}
// A QR menu (menu.html?b=ID): the place's name and the specials it lists
// (only titles it posted; nothing made up), or what the page has without them.
function menuPreview(b) {
  const titles = [...new Set((Array.isArray(b.deals) ? b.deals : []).map(d => clip(d && d.title, 40)).filter(Boolean))].slice(0, 3);
  const city = clip(b.city, 30);
  return {
    title: `${clip(b.name || 'Today’s specials', 60)}: today’s specials 🍻`,
    description: clip(titles.length
      ? `${[...titles, city].filter(Boolean).join(' · ')}. Specials, hours and directions, no app needed.`
      : `Hours, directions and the menu${city ? ` in ${city}` : ''}. No app needed.`, 190),
    image: 'img/share-deal.png',
  };
}
export const PREVIEW = { plan: planPreview, event: eventPreview, group: groupPreview, deal: dealPreview, newsletter: newsletterPreview, hotel: hotelPreview, menu: menuPreview };

// ------------------------------------------------------------ the page
const attr = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Puts the preview into the page's <title> and og/twitter/description tags
// (replacing the page's generic ones, adding any it lacks).
export function injectMeta(html, { title, description, image, url }) {
  // A function, not the text itself: "$$" or "$&" in someone's title is special in a replacement string.
  const set = (re, tag) => { if (re.test(html)) html = html.replace(re, () => tag); else html = html.replace(/<\/head>/i, () => `${tag}\n</head>`); };
  set(/<title>[\s\S]*?<\/title>/i, `<title>${attr(title)}</title>`);
  for (const [prop, val] of [['og:title', title], ['og:description', description], ['og:image', image], ['og:url', url]]) {
    set(new RegExp(`<meta property="${prop}"[^>]*>`, 'i'), `<meta property="${prop}" content="${attr(val)}">`);
  }
  set(/<meta name="description"[^>]*>/i, `<meta name="description" content="${attr(description)}">`);
  set(/<meta name="twitter:card"[^>]*>/i, '<meta name="twitter:card" content="summary_large_image">');
  // A deal's own photo has no known size: drop the share card's width and height.
  if (!/\/img\/share-/.test(image)) html = html.replace(/<meta property="og:image:(width|height)"[^>]*>\n?/gi, '');
  return html;
}
// A short link (/p/CODE): the page's real address (/vote.html?p=CODE), swapped
// in first thing in <head>, before the page's scripts read it and before its
// relative links (img/…, start.html) are resolved.
export function swapAddress(html, fullPath) {
  return html.replace(/<head>/i, () => `<head>\n<script>history.replaceState(null, '', ${JSON.stringify(fullPath)} + location.hash);</script>`);
}

// The public summary, as the page itself would read it. null when there's none.
async function load(kind, code, env, url) {
  const opts = { headers: { apikey: KEY }, signal: AbortSignal.timeout(1500), cf: { cacheTtl: 60, cacheEverything: true } };
  const rpc = async (fn, params) => {
    const r = await fetch(`${SUPABASE}/rest/v1/rpc/${fn}?${new URLSearchParams(params)}`, opts);
    return r.ok ? r.json() : null;
  };
  switch (kind) {
    case 'hotel': {
      const r = await asset(env, new URL('/hotels.json', url));
      const list = r.ok ? (await r.json()).hotels : null;
      return (Array.isArray(list) ? list : []).find(h => h && String(h.key).toLowerCase() === code) || null;
    }
    case 'plan': return rpc('get_poll', { p_code: code });
    case 'event': return rpc('get_event', { p_code: code });
    case 'group': return rpc('get_group', { p_code: code });
    case 'newsletter': return rpc('get_newsletter', { p_code: code });
    case 'deal': {
      const r = await fetch(`${SUPABASE}/rest/v1/deals?id=eq.${code}&select=title,price_info,image_url,deal_type,recurring_days,valid_from,valid_until,start_time,end_time,businesses(name,city)`, opts);
      return r.ok ? ((await r.json())[0] || null) : null;
    }
    case 'menu': {
      // Live listings only: anon sees active, reviewed ones; ended ones are left out here.
      const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Denver' });
      const q = `id=eq.${code}&select=name,city,deals(title,valid_until)&deals.is_active=eq.true&deals.or=(valid_until.is.null,valid_until.gte.${today})&deals.limit=6`;
      const r = await fetch(`${SUPABASE}/rest/v1/businesses?${q}`, opts);
      return r.ok ? ((await r.json())[0] || null) : null;
    }
  }
  return null;
}

// A static page from the site, following Pages' own redirects (/vote.html → /vote).
async function asset(env, url) {
  let res = await env.ASSETS.fetch(url);
  for (let i = 0; i < 3 && res.status >= 300 && res.status < 400 && res.headers.get('location'); i++) {
    res = await env.ASSETS.fetch(new URL(res.headers.get('location'), url));
  }
  return res;
}

export async function onRequest({ request, env, next }) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return next();
  const route = routeOf(request.url);
  if (!route) return next();
  const url = new URL(request.url);
  const [, page, param] = KINDS[route.kind];
  const fullPath = `/${page}.html?${param}=${route.code}`;
  const pageRes = await asset(env, new URL(`/${page}`, url));
  if (!pageRes.ok) return next();
  let html = await pageRes.text();
  try {
    const data = await load(route.kind, route.code, env, url);
    if (data) {
      const p = PREVIEW[route.kind](data);
      const image = /^https:\/\//.test(p.image) ? p.image : `${url.origin}/${p.image}`;
      html = injectMeta(html, { ...p, image, url: `${url.origin}/${KINDS[route.kind][0]}/${route.code}` });
    }
  } catch {
    // Slow, down or odd data: the page's own generic preview.
  }
  if (route.short) html = swapAddress(html, fullPath);
  return new Response(request.method === 'HEAD' ? null : html, {
    status: 200,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=60' },
  });
}
