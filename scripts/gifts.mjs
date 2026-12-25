// Makes gifts.html ("Local gift ideas around Salt Lake") from the app's Gifts
// guide, so the page and the app show the same list. Run from the repo root
// after lib/gifts.js changes in deal-finder-v2:
//
//   node scripts/gifts.mjs [path to deal-finder-v2, default ../deal-finder-v2]
//
// Publish this page before the app update that has the same change: the app's
// "Share this whole list" sends people here. gifts.html is written by this
// script, so change the words here, not there.
import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const app = resolve(process.argv[2] || resolve(root, '../deal-finder-v2'));
const { GIFTS, HOW_TABS, SHELVES, giftPrice, howLine, checkedText } = await import(pathToFileURL(resolve(app, 'lib/gifts.js')).href);

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const title = 'Local gift ideas around Salt Lake';
const desc = 'Flowers, spa days, chocolate, classes, resort gift cards and dinner out from Utah places. Send online, mail it, have it delivered or pick it up.';

const row = g => {
  const line = [giftPrice(g), howLine(g)].filter(Boolean).join(' · ');
  return `      <li id="${esc(g.key)}" data-how="${esc(g.how.join(' '))}">
        <a href="${esc(g.url)}" target="_blank" rel="noopener"><span class="i" aria-hidden="true">${g.icon}</span><span><b>${esc(g.name)}</b><span class="sub">${esc(g.sub)}</span>${line ? `<span class="how">${esc(line)}</span>` : ''}</span></a>
      </li>`;
};
const shelf = ([key, name]) => `    <section data-shelf="${key}">
      <h2>${esc(name)}</h2>
      <ul>
${GIFTS.filter(g => g.shelf === key).map(row).join('\n')}
      </ul>
    </section>`;

const html = `<!doctype html>
<!-- Made by scripts/gifts.mjs from the app's Gifts guide. Change it there. -->
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · PowHour</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="https://powhour.com/gifts.html">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="https://powhour.com/gifts.html">
<meta property="og:image" content="https://powhour.com/img/share-gifts.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" href="img/favicon.png">
<link rel="apple-touch-icon" href="img/apple-touch-icon.png">
<style>
  :root { --bg:#f5f8fc; --ink:#0e1a2b; --muted:#5a687b; --fill:#a8321f; --line:#e2e9f1; }
  * { box-sizing:border-box; }
  body { margin:0; background:var(--bg); color:var(--ink); font:17px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; overflow-wrap:anywhere; }
  main { max-width:680px; margin:0 auto; padding:20px 18px 64px; }
  .logo { font-weight:800; font-size:24px; letter-spacing:-0.5px; text-decoration:none; color:var(--ink); }
  .logo span { color:var(--fill); }
  h1 { font-size:32px; line-height:1.15; margin:22px 0 8px; letter-spacing:-0.5px; }
  .lead { font-size:19px; color:#26364b; margin:0 0 16px; }
  h2 { font-size:22px; margin:28px 0 10px; }
  .tabs { display:flex; flex-wrap:wrap; gap:8px; }
  .tabs button, .btn { font:inherit; font-size:16px; font-weight:700; min-height:44px; padding:8px 14px; border-radius:999px; border:1.5px solid var(--line); background:#fff; color:var(--ink); cursor:pointer; }
  .tabs button[aria-pressed="true"] { background:var(--ink); border-color:var(--ink); color:#fff; }
  ul { list-style:none; margin:0; padding:0; }
  li { background:#fff; border:1.5px solid var(--line); border-radius:14px; margin:0 0 8px; }
  li a { display:flex; gap:12px; padding:13px 14px; color:inherit; text-decoration:none; }
  li:target { border-color:var(--fill); }
  .i { font-size:24px; line-height:1.2; flex:none; }
  li b, .sub, .how { display:block; }
  li b { color:var(--fill); font-size:18px; }
  .how { font-size:15px; font-weight:700; margin-top:2px; }
  .btn { display:block; width:100%; border-radius:14px; margin:24px 0 0; padding:13px; font-size:17px; text-align:center; text-decoration:none; }
  .btn.main { background:var(--fill); border-color:var(--fill); color:#fff; margin-top:10px; }
  .fine { font-size:15px; color:var(--muted); margin:20px 0 0; }
  a:focus-visible, button:focus-visible { outline:3px solid #2d6cdf; outline-offset:2px; }
  footer { color:var(--muted); font-size:15px; margin-top:32px; border-top:1px solid var(--line); padding-top:16px; }
  footer a { color:var(--muted); display:inline-block; padding:6px 12px 6px 0; }
  [hidden] { display:none !important; }
</style>
</head>
<body>
<main>
  <a class="logo" href="index.html">Pow<span>Hour</span></a>
  <h1>${esc(title)}</h1>
  <p class="lead">Flowers, a spa day, chocolate, a class or dinner out, all from Utah places. Tap one to buy it from them.</p>
  <div class="tabs" id="tabs" role="group" aria-label="How it gets there" hidden>
${HOW_TABS.map(([k, l]) => `    <button type="button" data-how="${k}" aria-pressed="${k === 'any'}">${esc(l)}</button>`).join('\n')}
  </div>
  <div id="list">
${SHELVES.map(shelf).join('\n')}
  </div>
  <button type="button" class="btn" id="share">📤 Share this list</button>
  <a class="btn main" href="https://apps.apple.com/us/app/id6812937568">Get PowHour on the App Store</a>
  <p class="fine">You buy from each place on its own page, not from PowHour, and no one pays to be on this list. Checked ${esc(checkedText())}. Prices, delivery days and gift card terms can change, so look before you pay.</p>
  <p class="fine">Sell something giftable? <a href="mailto:support@powhour.com?subject=Gift%20guide">Send us your gift page</a>. It’s free to be listed.</p>
  <footer>
    <a href="index.html">Home</a><a href="weekend.html">This weekend</a><a href="support.html">Support</a><a href="privacy.html">Privacy</a>
  </footer>
</main>
<script src="app-links.js"></script>
<script>
(function () {
  var tabs = document.getElementById('tabs'), btns = [].slice.call(tabs.querySelectorAll('button'));
  function show(how) {
    btns.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.how === how)); });
    document.querySelectorAll('#list section').forEach(function (s) {
      var any = false;
      s.querySelectorAll('li').forEach(function (li) {
        var on = how === 'any' || li.dataset.how.split(' ').indexOf(how) >= 0;
        li.hidden = !on; any = any || on;
      });
      s.hidden = !any;
    });
  }
  btns.forEach(function (b) { b.addEventListener('click', function () { show(b.dataset.how); }); });
  tabs.hidden = false;
  var share = document.getElementById('share'), label = share.textContent, url = 'https://powhour.com/gifts.html';
  share.addEventListener('click', function () {
    if (navigator.share) { navigator.share({ title: document.title, url: url }).catch(function () {}); return; }
    var said = function (t) { share.textContent = t; setTimeout(function () { share.textContent = label; }, 2500); };
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { said('Link copied'); }, function () { said('powhour.com/gifts.html'); });
    else said('powhour.com/gifts.html');
  });
})();
</script>
</body>
</html>
`;
writeFileSync(resolve(root, 'gifts.html'), html);
console.log(`gifts.html: ${GIFTS.length} gifts`);
