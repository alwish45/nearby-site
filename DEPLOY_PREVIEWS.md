# Link previews that show the plan

Today every shared plan looks the same in a text thread ("You're invited: vote
on the plan"). With this turned on, a plan link previews as, for example:

> **Friday crew 🗳️**
> Sat, Dec 26 · 7pm · Red Iguana or Pago, then Kilby Court · 4 going. Tap to
> vote and say if you're in, no app needed.

Events, groups, deals and newsletters get the same treatment, and a hotel's
guest page (`powhour.com/v/KEY`, HOTELS.md) previews as "NAME guests: tonight
in Salt Lake 🌙". A restaurant's QR menu (`powhour.com/m/ID`, menu.html)
previews as "NAME: today’s specials 🍻". Short links
(`powhour.com/p/CODE`) also start answering with HTTP 200 instead of the 404
that GitHub Pages gives them, which can stop iMessage and Android from showing
a preview at all.

GitHub Pages can only serve files, so this runs on **Cloudflare Pages** (free).
The code is ready: `functions/_middleware.js` (tested in
`tests/previews.test.mjs`). It reads the same public data the pages already
show, with the same publishable key. Nothing to set up in Supabase.

**Use this instead of steps 1 and 2 of SHORT_LINKS.md** (the app repo). Don't
point powhour.com at GitHub Pages too.

## 1. Make the Cloudflare Pages site (about 10 minutes)

1. Sign up at dash.cloudflare.com (free plan).
2. Go to Workers & Pages → Create → Pages → Connect to Git, and pick the
   **nearby-site** repo.
3. Settings: production branch `main`, framework preset **None**, build
   command **empty**, build output directory `/`.
4. Deploy. You get an address like `nearby-site.pages.dev`.
5. Check it: open `https://nearby-site.pages.dev/p/` followed by a real plan
   code from the app. The plan should load, and the browser tab should show the
   plan's name.

## 2. Move powhour.com to Cloudflare (about 15 minutes, then a wait)

Cloudflare can only serve `powhour.com` itself (not just `www`) if it runs the
domain's DNS.

1. In Cloudflare: Add a domain → `powhour.com` → Free plan. It copies your
   current DNS records.
2. **Check the email records came across** before going on: the MX records,
   the SPF TXT record, `google._domainkey` and `_dmarc`. Add any that are
   missing, copied exactly from Squarespace (Domains → powhour.com → DNS).
3. Cloudflare shows two nameservers. In Squarespace, go to Domains →
   powhour.com → Nameservers → use custom nameservers, and enter those two.
4. Wait for Cloudflare's email saying the domain is active (minutes to a few
   hours). Email keeps working throughout if step 2 was right.
5. In Workers & Pages → nearby-site → Custom domains, add `powhour.com`, then
   `www.powhour.com`.

The GitHub Pages site stays as it is, so every link already sent
(`alwish45.github.io/nearby-site/...`) keeps working. Don't add a custom
domain in GitHub's Pages settings.

## 3. Check a preview

1. `https://powhour.com/p/CODE` (a real code) opens the plan.
2. Text that link to yourself. The preview should show the plan's name and
   places. iMessage caches previews per link, so test with a plan you haven't
   texted before.

## 4. Switch the app to short links

In deal-finder-v2:

1. `lib/links.js`: `export const SHORT = 'https://powhour.com';` and update the
   links test (SHORT_LINKS.md step 3).
2. `supabase/functions/vote-texts/index.ts`: `VOTE_LINK` becomes
   `https://powhour.com/p/${code}`, then redeploy that function.
3. Send an app update.

## Good to know

- Previews are cached for a minute, so a vote or RSVP shows up in new previews
  within about a minute. A preview already in someone's thread doesn't change.
- If Supabase is slow (over 1.5 seconds) or down, the page is served with its
  usual generic preview. The page itself always loads.
- An event's private address never appears in a preview, and no guest names
  do: only counts.
- The pictures come from `img/share-*.png` (one per kind of link). To change
  them, edit `scripts/share-images.mjs` and run `node scripts/share-images.mjs`.
  A deal with its own photo uses that photo.
- `_routes.json` sends only shared links through the function; pictures, scripts
  and other pages are served directly. The free plan allows 100,000 function
  requests a day.
- `_redirects` gives `/plan`, `/new`, `/groups` and `/newsletters` on Cloudflare.
- Once `/v/KEY` works on powhour.com, set `USE_SHORT = true` in `card.html` so
  new hotel QR cards use the short link (HOTELS.md), and in `qr.html` so new
  QR codes use powhour.com/g/CODE, /m/ID and the rest.
- Later: opening powhour.com links straight in the app (universal links) needs
  an `apple-app-site-association` file here and a new app build
  (SHORT_LINKS.md, "Later").
