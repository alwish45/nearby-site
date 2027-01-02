// The moment after a guest does the thing (says they're in, joins a group,
// starts a plan): a burst of confetti, a small "you're in" sheet with the next
// useful step (add to calendar, send it to a friend) and, once in a while on a
// phone that can install it, the app. Used by vote.html, event.html,
// group.html, deal.html, newsletter.html, start.html and flyer.html.
//
// Load it in <body>, before the page's own script. It reads app-links.js's
// window.powhourStore only when a sheet opens, so app-links.js can come later.
(function () {
  const PH = (window.PH = window.PH || {});
  const ua = navigator.userAgent;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Finding a business the way the app does (screens/business/ownerLogic.js):
  // the first word in its name, the rest in its name, city or street, with
  // either kind of apostrophe. → the filter part of a businesses query, or ''.
  PH.bizFilter = q => {
    const words = String(q || '').replace(/[%_,()"\\*]/g, ' ').replace(/['’‘]/g, '_').trim().split(/\s+/).filter(w => w && w !== '_').slice(0, 6);
    const like = w => `ilike.*${encodeURIComponent(w)}*`;
    return words.map((w, i) => (i ? `or=(name.${like(w)},city.${like(w)},address.${like(w)})` : `name=${like(w)}`)).join('&');
  };
  // Your own stop's place (lib/ownPlace.js in the app): a place name everyone
  // sees and, if it has one, an address. get_poll sends a private address only to
  // organizers, whoever added it and people who said they're in; anyone else gets
  // address_hidden.
  const DIR = '(?:n|s|e|w|north|south|east|west)\\.?';
  const ROAD = '(?:street|st|avenue|ave|road|rd|drive|dr|lane|ln|court|ct|circle|cir|boulevard|blvd|way|place|pl|terrace|ter|trail|trl|parkway|pkwy|highway|hwy|loop|cove|cv|row|run|alley|plaza|square|sq)';
  const STREET = new RegExp(`^\\s*#?\\d+[a-z]?\\s+(?:${DIR}\\s+\\S|(?:[^\\s,]+\\s+){1,4}${ROAD}\\b)`, 'i');
  PH.isStreet = t => STREET.test(String(t || ''));
  PH.ownWhere = o => {
    const place = String(o?.business || o?.business_name || '').trim(), address = String(o?.address || '').trim(), shut = o?.address_private !== false;
    const at = address ? `${shut ? '🔒 ' : place ? '' : '📍 '}${address}` : o?.address_hidden ? '🔒 Address shows once you say you’re in' : '';
    return [place && `📍 ${place}`, at].filter(Boolean).join(' · ');
  };
  const THEIRS = /^\s*(my|our)\s+(\S+\s+)?(place|house|home|apartment|apt|condo|yard|backyard|garage|pool|hot tub|cabin|basement|office|building|street)\b/i;
  PH.ownMapQuery = o => String(o?.address || '').trim() || (o?.address_hidden || THEIRS.test(o?.business || '') ? '' : String(o?.business || '').trim());
  // As add_poll_option / add_poll_stop take it; nothing at all without an address.
  PH.addressArgs = o => (String(o?.address || '').trim() ? { p_address: String(o.address).trim().slice(0, 160), p_address_private: o.address_private !== false } : {});
  // The address box and, under it, who will see it (both pages that take one).
  PH.addressBox = (id, value, shut) => `<input type="text" id="${id}" maxlength="160" autocomplete="off" placeholder="123 Example Lane, Draper (optional)" aria-label="Street address, optional" value="${esc(value)}">
      <label class="ph-addr"><input type="checkbox" id="${id}-open"${shut ? '' : ' checked'}><span>${shut ? '🔒 Only you and people who say they’re in see the address. Tick to show it to everyone with the link.' : '🌐 Everyone with the link sees the address. Untick to keep it private.'}</span></label>`;
  PH.apple = () => /iPhone|iPad|iPod|Macintosh/i.test(ua);
  PH.phone = () => /iPhone|iPad|iPod|Android/i.test(ua);
  const store = () => (window.powhourStore ? window.powhourStore() : { installable: false, href: null });

  const css = document.createElement('style');
  css.textContent = `
    .ph-toast { position:fixed; left:50%; bottom:24px; transform:translateX(-50%); background:#0e1a2b; color:#fff; font-weight:800; padding:10px 18px; border-radius:999px; z-index:90; font-size:15px; max-width:calc(100% - 32px); text-align:center; }
    .ph-over { position:fixed; inset:0; background:rgba(14,26,43,.45); display:flex; align-items:flex-end; justify-content:center; z-index:80; animation:ph-fade .15s ease-out; }
    .ph-sheet { background:#f5f8fc; color:#0e1a2b; width:100%; max-width:560px; max-height:90vh; overflow:auto; border-radius:20px 20px 0 0; padding:6px 18px calc(22px + env(safe-area-inset-bottom)); text-align:center; animation:ph-up .22s ease-out; overscroll-behavior:contain; }
    .ph-grab { padding:6px 0 4px; cursor:grab; touch-action:none; } .ph-grab div { width:42px; height:5px; border-radius:3px; background:#c3cedb; margin:0 auto; }
    .ph-x { position:absolute; right:10px; top:8px; width:40px; height:40px; border:0; border-radius:20px; background:transparent; color:#5a687b; font:inherit; font-size:18px; cursor:pointer; }
    .ph-sheet .ph-big { font-size:52px; line-height:1; margin:6px 0 4px; }
    .ph-sheet h2 { font-size:24px; margin:4px 0; letter-spacing:-.3px; }
    .ph-sheet p { color:#5a687b; margin:4px 0 14px; }
    .ph-btn { display:block; width:100%; box-sizing:border-box; font:inherit; font-weight:800; font-size:16px; border:0; border-radius:14px; padding:14px; margin:8px 0 0; text-align:center; text-decoration:none; cursor:pointer; background:#fff; color:#0e1a2b; border:1.5px solid #d6dfe9; }
    .ph-btn.main { background:#a8321f; color:#fff; border-color:#a8321f; }
    .ph-app { margin-top:16px; padding-top:14px; border-top:1px solid #e2e9f1; }
    .ph-app p { font-size:14px; margin:0 0 4px; }
    .ph-app .ph-btn { background:#0e1a2b; color:#fff; border-color:#0e1a2b; }
    .ph-addr { display:flex; gap:10px; align-items:flex-start; text-align:left; font-size:14px; color:#5a687b; margin:6px 0 10px; font-weight:400; }
    .ph-addr input { width:20px !important; height:20px; flex:none; margin:1px 0 0 !important; }
    .ph-small { display:inline-block; margin-top:12px; font-size:14px; color:#5a687b; }
    .ph-open { display:block; text-align:center; margin:14px 0 0; font-size:14px; color:#5a687b; }
    .ph-open a { color:#0e1a2b; font-weight:700; }
    @keyframes ph-up { from { transform:translateY(40px); opacity:.6 } to { transform:none; opacity:1 } }
    @keyframes ph-fade { from { opacity:0 } to { opacity:1 } }
    @media (prefers-reduced-motion: reduce) { .ph-over, .ph-sheet { animation:none; } }`;
  document.head.appendChild(css);

  PH.toast = function (msg) {
    document.querySelector('.ph-toast')?.remove();
    const t = document.createElement('div'); t.className = 'ph-toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 2600);
  };

  // Confetti in PowHour colors. Counted in frames, not by the clock, so a
  // frozen clock (tests) still ends it. Nothing for reduced motion.
  PH.confetti = function () {
    try { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch {}
    const c = document.createElement('canvas');
    c.className = 'ph-confetti'; c.setAttribute('aria-hidden', 'true');
    c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:95';
    document.body.appendChild(c);
    const w = (c.width = innerWidth), h = (c.height = innerHeight), ctx = c.getContext('2d');
    if (!ctx) { c.remove(); return; }
    const colors = ['#c93f2a', '#0e1a2b', '#f5b400', '#2d6cdf', '#1e7a46', '#f8dcd5'];
    const bits = Array.from({ length: 120 }, () => ({ x: w / 2 + (Math.random() - 0.5) * w * 0.3, y: h * 0.35, vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 14 - 4,
      r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.4, s: 5 + Math.random() * 6, col: colors[Math.floor(Math.random() * colors.length)] }));
    let frame = 0;
    (function tick() {
      frame++;
      ctx.clearRect(0, 0, w, h);
      for (const b of bits) {
        b.vy += 0.35; b.vx *= 0.99; b.x += b.vx; b.y += b.vy; b.r += b.vr;
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.r); ctx.globalAlpha = Math.max(0, 1 - frame / 110);
        ctx.fillStyle = b.col; ctx.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2); ctx.restore();
      }
      if (frame < 110) requestAnimationFrame(tick); else c.remove();
    })();
  };

  // Redraw a page that refreshes itself, keeping the keyboard's (and a screen
  // reader's) place: the same button or box is focused again afterwards.
  PH.keepFocus = function (root, draw) {
    const a = document.activeElement;
    let sel = null, at = 0, from = null, to = null;
    if (a && a !== root && root.contains(a)) {
      const attrs = a.id ? [['id', a.id]] : [...a.attributes].filter(x => /^data-|^onclick$|^href$/.test(x.name)).map(x => [x.name, x.value]);
      if (attrs.length) {
        sel = a.tagName + attrs.map(([k, v]) => `[${k}="${CSS.escape(v)}"]`).join('');
        at = [...root.querySelectorAll(sel)].indexOf(a);
        try { from = a.selectionStart; to = a.selectionEnd; } catch {}
      }
    }
    draw();
    const el = sel && root.querySelectorAll(sel)[at];
    if (!el || el === document.activeElement) return;
    el.focus({ preventScroll: true });
    try { if (from != null) el.setSelectionRange(from, to); } catch {}
  };

  // The clock a place is on: Eastern for the Florida areas (east of the
  // Apalachicola), else Utah's. Takes lat and lng, or a business's `location`
  // as the API sends it (hex EWKB for a point, or GeoJSON).
  PH.zoneAt = function (lat, lng) {
    lat = lat == null ? NaN : Number(lat); lng = lng == null ? NaN : Number(lng);
    return lat > 24 && lat < 31.1 && lng > -85.1 && lng < -79.5 ? 'America/New_York' : 'America/Denver';
  };
  PH.zoneOf = function (loc) {
    if (loc && Array.isArray(loc.coordinates)) return PH.zoneAt(loc.coordinates[1], loc.coordinates[0]);
    const h = String(loc || '');
    if (!/^01[0-9a-f]{40,}$/i.test(h)) return PH.zoneAt();
    const v = new DataView(new ArrayBuffer(8)), at = i => { for (let k = 0; k < 8; k++) v.setUint8(k, parseInt(h.substr(i + k * 2, 2), 16)); return v.getFloat64(0, true); };
    return PH.zoneAt(at(h.length - 16), at(h.length - 32));
  };

  // Which days a deal is on ('YYYY-MM-DD'), and its next day and a good time to
  // go, in its own area's time (d._zone; Utah's without one): deal.html's "Plan Saturday at…" and start.html's ?d= links.
  const addDay = (ds, n) => { const [y, m, d] = ds.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
  const mins = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
  PH.runsOn = function (d, ds) {
    const from = String(d.valid_from || '').slice(0, 10), oneOff = d.deal_type === 'limited_run' || d.deal_type === 'flash';
    const until = String(d.valid_until || (oneOff ? from : '')).slice(0, 10), days = (d.recurring_days || []).map(Number);
    if ((from && ds < from) || (until && ds > until)) return false;
    return !days.length || (oneOff && from === until) || days.includes(new Date(ds + 'T12:00:00').getDay());
  };
  PH.nextRun = function (d, now = new Date(new Date().toLocaleString('en-US', { timeZone: d._zone || 'America/Denver' }))) {
    const p = n => String(n).padStart(2, '0'), today = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`, nowM = now.getHours() * 60 + now.getMinutes();
    const s = d.start_time ? mins(d.start_time) : null, e = d.end_time ? mins(d.end_time) : null;
    // Over for today: past its end, or an hour after a start with no end. An end at or before the start is past midnight.
    const over = e != null && (s == null || e > s) ? nowM >= e : e == null && s != null && nowM > s + 60;
    // 7pm when that's inside its hours, else its start (plans start 5am to 2am that night).
    const end = e == null ? null : s != null && e <= s ? e + 1440 : e;
    const time = s == null || (s >= 120 && s < 300) || (end != null && s <= 1140 && end >= 1200) ? null : d.start_time.slice(0, 5);
    for (let i = 0; i <= 60; i++) { const ds = addDay(today, i); if (PH.runsOn(d, ds) && !(i === 0 && over)) return { day: ds, time }; }
    return null;
  };

  // Share a link: the phone's share sheet, else copy it.
  PH.share = async function ({ title, text, url }) {
    try { if (navigator.share) { await navigator.share({ title, text, url }); return 'shared'; } } catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
    try { await navigator.clipboard.writeText(text ? `${text} ${url}` : url); PH.toast('Link copied'); return 'copied'; }
    catch { prompt('Copy this link', url); return 'prompted'; }
  };

  // "Have the app? Open it there": small, and only where it can work. A phone
  // without the app gets an error from nearby:// links, so this is never the
  // main button. Android shows it only while PLAY_LIVE is on (app-links.js).
  PH.openAppLink = function (deepLink, id = 'openapp') {
    if (!PH.phone()) return '';
    const s = store();
    if (s.android && !s.installable) return '';
    return `<p class="ph-open">Have the PowHour app? <a id="${esc(id)}" href="${esc(deepLink)}">Open in the PowHour app</a></p>`;
  };

  // One quiet line under something you just did: "Get a heads-up when it's set. Get PowHour, free".
  PH.appLine = function (why) {
    const s = store();
    if (!s.installable || !s.href) return '';
    return `<p class="ph-open">${esc(why)} <a href="${esc(s.href)}">Get PowHour, free</a></p>`;
  };

  // The app, at most once every 10 days per phone, and only where it can be installed.
  const PITCH_KEY = 'powhour.appPitchAt';
  function pitchHtml(why) {
    const s = store();
    if (!s.installable || !s.href) return '';
    let last = 0; try { last = Number(localStorage.getItem(PITCH_KEY)) || 0; } catch {}
    if (Date.now() - last < 10 * 864e5 && last <= Date.now()) return '';
    try { localStorage.setItem(PITCH_KEY, String(Date.now())); } catch {}
    return `<div class="ph-app"><p>${esc(why || 'Get a heads-up when plans change, and find what’s on tonight.')}</p>
      <a class="ph-btn" href="${esc(s.href)}" id="ph-get">📱 Get PowHour, free</a></div>`;
  }

  // The "you're in" sheet. actions: [{ label, href, onClick, main }].
  // app: why the app helps here ('' for no pitch).
  let open = null;
  PH.celebrate = function ({ emoji = '🎉', title, body = '', actions = [], app = '', confetti = true } = {}) {
    PH.close();
    if (confetti) PH.confetti();
    const over = document.createElement('div');
    over.className = 'ph-over';
    over.innerHTML = `<div class="ph-sheet" role="dialog" aria-modal="true" aria-labelledby="ph-t" style="position:relative">
      <div class="ph-grab" aria-hidden="true"><div></div></div>
      <button class="ph-x" type="button" data-ph-close aria-label="Close">✕</button>
      <div class="ph-big" aria-hidden="true">${esc(emoji)}</div>
      <h2 id="ph-t">${esc(title)}</h2>
      ${body ? `<p>${esc(body)}</p>` : ''}
      ${actions.map((a, i) => a.href
        ? `<a class="ph-btn${a.main ? ' main' : ''}" data-ph-i="${i}" href="${esc(a.href)}"${a.newTab ? ' target="_blank" rel="noopener"' : ''}>${esc(a.label)}</a>`
        : `<button class="ph-btn${a.main ? ' main' : ''}" type="button" data-ph-i="${i}">${esc(a.label)}</button>`).join('')}
      ${app === false ? '' : pitchHtml(app)}
      <button class="ph-small" type="button" data-ph-close style="background:none;border:0;font:inherit;cursor:pointer;text-decoration:underline">Done</button></div>`;
    document.body.appendChild(over);
    const sheet = over.querySelector('.ph-sheet');
    const s = { over, sheet, dragged: false };
    open = s;
    over.addEventListener('click', e => {
      const b = e.target.closest('[data-ph-i]');
      if (b) { const a = actions[Number(b.dataset.phI)]; if (a && a.onClick) { e.preventDefault(); a.onClick(); } if (a && a.close !== false && !a.href) PH.close(); return; }
      if (e.target.closest('[data-ph-close]') || (e.target === over && !s.dragged)) PH.close();
      s.dragged = false;
    });
    over.addEventListener('keydown', e => { if (e.key === 'Escape') PH.close(); });
    swipeDown(s);
    setTimeout(() => (sheet.querySelector('.ph-btn') || sheet.querySelector('[data-ph-close]')).focus({ preventScroll: true }), 50);
    return s;
  };
  PH.close = function () { if (open) { open.over.remove(); open = null; } };

  // Every pop-up closes with a swipe down (from the grab bar, or anywhere while scrolled to the top).
  function swipeDown(s) {
    const sheet = s.sheet;
    let y0 = null, dy = 0, f0 = 0;
    const start = (y, target) => {
      if (sheet.scrollTop > 0 && !target.closest('.ph-grab')) return false;
      y0 = y; dy = 0; f0 = performance.now(); sheet.style.transition = 'none'; return true;
    };
    const move = (y, ev) => {
      if (y0 == null) return;
      dy = Math.max(0, y - y0);
      if (dy > 0) { sheet.style.transform = `translateY(${dy}px)`; if (dy > 6) s.dragged = true; if (ev.cancelable) ev.preventDefault(); }
    };
    const end = () => {
      if (y0 == null) return;
      const fast = dy > 40 && dy / Math.max(1, performance.now() - f0) > 0.6;
      y0 = null; sheet.style.transition = 'transform .18s ease-out';
      if (dy > 90 || fast) { sheet.style.transform = 'translateY(110%)'; setTimeout(PH.close, 170); } else sheet.style.transform = '';
    };
    sheet.addEventListener('touchstart', e => { if (e.touches.length === 1) start(e.touches[0].clientY, e.target); }, { passive: true });
    sheet.addEventListener('touchmove', e => move(e.touches[0].clientY, e), { passive: false });
    sheet.addEventListener('touchend', end);
    sheet.addEventListener('touchcancel', end);
  }
})();
