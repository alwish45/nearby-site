// Makes the link-preview pictures (img/share-*.png, 1200x630): one per kind
// of link, so a plan, an event, a group, a deal, a newsletter and a hotel
// guest page each look different in a text thread. Run from the repo root
// after changing them:
//
//   node scripts/share-images.mjs          (all of them)
//   node scripts/share-images.mjs visit    (just img/share-visit.png)
//
// Needs Playwright with Chromium (as the tests do). No emoji: phones' preview
// crawlers don't care, but the build machine may have no emoji font. Names,
// dates and places are grey bars: every link of a kind shares its picture, so
// the picture mustn't look like a particular plan or place.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const check = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7" stroke="#fff" stroke-width="3.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const pin = '<svg width="30" height="30" viewBox="0 0 24 24"><path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" fill="#c93f2a"/></svg>';
const clock = '<svg width="30" height="30" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5" fill="none" stroke="#0e1a2b" stroke-width="2.4"/><path d="M12 6.5V12l3.5 2.2" stroke="#0e1a2b" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>';

const bar = (w, h = 22, c = '#dfe6ee') => `<span class="ph" style="width:${w}px;height:${h}px;background:${c}"></span>`;
const row = (w, pct, on) => `<div class="opt${on ? ' on' : ''}"><div class="bar" style="width:${pct}%"></div><span class="tick">${on ? check : ''}</span>${bar(w)}<span class="n">${Math.round(pct / 25)}</span></div>`;
const cal = '<svg width="56" height="56" viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="3" fill="#fdf1ee" stroke="#c93f2a" stroke-width="2"/><path d="M3 10h18M8 3v4M16 3v4" stroke="#c93f2a" stroke-width="2" stroke-linecap="round"/></svg>';

const gift = '<svg width="150" height="150" viewBox="0 0 24 24"><rect x="3" y="10" width="18" height="11" rx="1.6" fill="#fdf1ee" stroke="#c93f2a" stroke-width="1.4"/><rect x="2" y="7" width="20" height="4" rx="1.2" fill="#fff" stroke="#c93f2a" stroke-width="1.4"/><path d="M12 7v14M12 7C9 7 7 6 7 4.400S9 2 10 3.200 12 7 12 7zm0 0c3 0 5-1 5-2.600S15 2 14 3.200 12 7 12 7z" fill="none" stroke="#c93f2a" stroke-width="1.4" stroke-linejoin="round"/></svg>';

const KINDS = {
  plan: {
    head: 'Vote on<br>the plan', sub: 'Tap the places and times that work, then say you’re in.',
    card: `<div class="label">WHERE TO?</div>${row(170, 75, true)}${row(120, 50, false)}${row(150, 25, false)}
      <div class="btns"><span class="b main">I’m in</span><span class="b">Maybe</span></div>`,
  },
  event: {
    head: 'You’re<br>invited', sub: 'See the details and tap Going, Maybe or Can’t go.',
    card: `<div class="ev"><div class="date">${cal}</div><div>${bar(200, 30, '#c7d2de')}<div style="margin-top:12px">${bar(150)}</div></div></div>
      <div class="faces"><i style="background:#c93f2a"></i><i style="background:#2d6cdf"></i><i style="background:#1e7a46"></i><span class="m">going</span></div>
      <div class="btns"><span class="b main">Going</span><span class="b">Maybe</span><span class="b">Can’t go</span></div>`,
  },
  group: {
    head: 'Join<br>the group', sub: 'See when they meet and join in one tap.',
    card: `${bar(260, 32, '#c7d2de')}<div class="line">${clock}${bar(180)}</div>
      <div class="faces"><i style="background:#c93f2a"></i><i style="background:#2d6cdf"></i><i style="background:#1e7a46"></i><i style="background:#f5b400"></i><span class="m">members</span></div>
      <div class="btns"><span class="b main" style="flex:1">Join free</span></div>`,
  },
  deal: {
    head: 'Look<br>what’s on', sub: 'When it’s on, where it is, and plan a night there.',
    card: `${bar(240, 32, '#c7d2de')}
      <div class="line">${clock}${bar(190)}</div><div class="line">${pin}${bar(220)}</div>
      <div class="btns"><span class="b main" style="flex:1">Plan a night here</span></div>`,
  },
  visit: {
    head: 'Tonight in<br>Salt Lake', sub: 'Events, happy hours you can walk to, ski tips and local know-how.',
    card: `<div class="label">TONIGHT NEAR YOU</div>
      <div class="line">${clock}${bar(210)}</div><div class="line">${clock}${bar(170)}</div>
      <div class="line">${pin}${bar(130)}<span class="m" style="margin:0 0 0 auto">5 min walk</span></div>
      <div class="btns"><span class="b main" style="flex:1">Plan with your group</span></div>`,
  },
  gifts: {
    head: 'Local<br>gift ideas', sub: 'Flowers, spa days, chocolate, classes and dinner out from Utah places.',
    card: `<div style="text-align:center;padding:8px 0 4px">${gift}</div><div class="line">${bar(230)}</div><div class="line">${bar(180)}</div>
      <div class="btns"><span class="b main" style="flex:1">See the list</span></div>`,
  },
  newsletter: {
    head: 'A local<br>newsletter', sub: 'Read the latest issue right here, free.',
    card: `<div class="label">LATEST ISSUE</div>${bar(300, 32, '#c7d2de')}
      <div class="ln" style="width:92%"></div><div class="ln" style="width:84%"></div><div class="ln" style="width:88%"></div><div class="ln" style="width:60%"></div>`,
  },
};

const page = k => `<!doctype html><html><head><meta charset="utf-8"><style>
  * { box-sizing:border-box; margin:0; }
  body { width:1200px; height:630px; background:#f5f8fc; font-family:Inter, sans-serif; color:#0e1a2b; position:relative; overflow:hidden; }
  .foot { position:absolute; left:0; right:0; bottom:0; height:22px; background:#c93f2a; }
  .left { position:absolute; left:80px; top:70px; width:560px; }
  .logo { font-size:40px; font-weight:900; letter-spacing:-1px; } .logo span { color:#c93f2a; }
  h1 { font-size:104px; line-height:.98; font-weight:900; letter-spacing:-4px; margin:34px 0 22px; }
  .sub { font-size:32px; line-height:1.3; color:#4a586b; font-weight:600; }
  .pill { display:inline-block; margin-top:28px; background:#0e1a2b; color:#fff; font-weight:800; font-size:26px; border-radius:999px; padding:12px 26px; }
  .card { position:absolute; right:70px; top:96px; width:440px; background:#fff; border-radius:34px; padding:34px; box-shadow:0 24px 60px rgba(14,26,43,.14); border:2px solid #e2e9f1; transform:rotate(2deg); }
  .label { font-size:20px; font-weight:800; letter-spacing:2px; color:#a8321f; margin-bottom:14px; }
  .opt { position:relative; display:flex; align-items:center; gap:14px; border:2px solid #e2e9f1; border-radius:18px; padding:16px 18px; margin:12px 0; overflow:hidden; font-size:26px; }
  .opt.on { border-color:#a8321f; }
  .opt .bar { position:absolute; left:0; top:0; bottom:0; background:#fcece8; z-index:0; }
  .opt > * { position:relative; z-index:1; }
  .opt .tick { width:34px; height:34px; border-radius:17px; background:#e2e9f1; display:flex; align-items:center; justify-content:center; flex:none; }
  .opt.on .tick { background:#a8321f; }
  .opt .n { margin-left:auto; font-weight:800; color:#4a586b; }
  .btns { display:flex; gap:12px; margin-top:22px; }
  .b { flex:1; text-align:center; border:2px solid #d6dfe9; border-radius:16px; padding:15px 6px; font-weight:800; font-size:22px; white-space:nowrap; }
  .b.main { background:#0e1a2b; color:#fff; border-color:#0e1a2b; }
  .ev { display:flex; gap:20px; align-items:center; }
  .date { width:96px; height:96px; display:flex; align-items:center; justify-content:center; background:#fff7f5; border-radius:20px; flex:none; }
  .date b { display:block; color:#c93f2a; font-size:22px; letter-spacing:2px; } .date span { font-size:50px; font-weight:900; }
  .evt { font-size:36px; font-weight:900; letter-spacing:-1px; line-height:1.1; }
  .m { font-size:24px; color:#4a586b; font-weight:600; margin-top:6px; }
  .faces { display:flex; align-items:center; margin:22px 0 4px; }
  .faces i { width:58px; height:58px; border-radius:29px; color:#fff; font-style:normal; font-weight:900; font-size:26px; display:flex; align-items:center; justify-content:center; border:4px solid #fff; margin-right:-12px; }
  .faces .m { margin:0 0 0 24px; font-weight:800; }
  .line { display:flex; align-items:center; gap:12px; font-size:26px; font-weight:700; margin-top:16px; }
  .ph { display:inline-block; border-radius:11px; }
  .ln { height:16px; background:#e8eef5; border-radius:8px; margin-top:16px; }
</style></head><body>
  <div class="left"><div class="logo">Pow<span>Hour</span></div><h1>${KINDS[k].head}</h1><div class="sub">${KINDS[k].sub}</div><div class="pill">No app needed</div></div>
  <div class="card">${KINDS[k].card}</div>
  <div class="foot"></div>
</body></html>`;

const browser = await chromium.launch();
const p = await browser.newPage({ viewport: { width: 1200, height: 630 } });
// node scripts/share-images.mjs visit  makes just that one (the others stay byte-for-byte as they are).
const only = process.argv.slice(2);
for (const k of Object.keys(KINDS).filter(k => !only.length || only.includes(k))) {
  await p.setContent(page(k));
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: resolve(root, `img/share-${k}.png`) });
  console.log(`img/share-${k}.png`);
}
await browser.close();
