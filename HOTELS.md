# Hotel partners (hotels.json)

Each hotel that asks to be set up gets a guest page and a printable QR card:

- Guest page: `visit.html?h=KEY` (on powhour.com later: `powhour.com/v/KEY`)
- QR card to print: `card.html?h=KEY` (4×6 card, or `&format=tent` for a folded table tent)

Both read `hotels.json` at the site root. The app can read the same file.

**Only add a hotel that has asked to be listed.** Showing a hotel as a partner
without its agreement would mislead guests. The one entry there now, `demo`
("Sample Hotel"), is a clearly labeled sample for the For hotels page.

## Format

```json
{
  "updated": "2026-12-20",
  "hotels": [
    {
      "key": "demo",
      "name": "Sample Hotel",
      "demo": true,
      "area": "downtown",
      "lat": 40.7608,
      "lng": -111.891,
      "address": "Downtown Salt Lake City",
      "phone": null,
      "welcome": "A short welcome line",
      "picks": [
        { "title": "Place name", "note": "Why the front desk likes it", "deal": null, "url": null }
      ]
    }
  ]
}
```

| Field | What it is |
| --- | --- |
| `key` | The hotel's code in links: lowercase letters, digits and hyphens, up to 40 characters, starting with a letter or digit (`little-america-slc`). Never change it once cards are printed. |
| `name` | As guests know it. Shown as "Welcome, guests of NAME". |
| `demo` | `true` only for the sample. Shows a "Sample" badge. Leave it out for real hotels. |
| `area` | `downtown`, `parkcity`, `cottonwood`, `ogden` or `provo` (the areas on the visitor page). Picks the ski advice and resorts. |
| `lat`, `lng` | The hotel's front door. Everything is measured from here, so check it on a map. Must be in Utah. |
| `address` | One line, shown under the welcome. |
| `phone` | Front desk number, or `null`. Shown as "Call the front desk". |
| `welcome` | One or two sentences from the hotel (up to about 240 characters). |
| `picks` | Up to 8 front desk picks, shown first, in order. |

Each pick:

| Field | What it is |
| --- | --- |
| `title` | The place or thing. |
| `note` | Why the staff send guests there (up to about 240 characters), or `null`. |
| `deal` | Either a PowHour listing id (a UUID: the pick opens that listing's page) or a short offer line shown as a tag ("10% off with your room key"), or `null`. |
| `url` | The place's own website (`https://` only), or `null`. |

Picks are the hotel's own choices. Nothing is paid or sponsored, so no
business can buy a spot in them.

## Add a hotel

1. Get from the hotel (by email to support@powhour.com): name, address, an OK
   to list them, a welcome line, and their picks.
2. Add an entry to `hotels` in `hotels.json` and set `updated` to today.
   Look up `lat`/`lng` on a map (right-click the entrance in Google Maps).
3. Run the tests: `node --test tests/` (`tests/hotels.test.mjs` checks every
   entry's format).
4. Open `visit.html?h=KEY` and check the distances and picks, then open
   `card.html?h=KEY`, print one, and scan it with a phone.
5. Send the hotel its link and its card link.

To remove a hotel, delete its entry; its link then shows the area page with a
note, so printed cards still lead somewhere useful.

## Short links

Cards point at `https://alwish45.github.io/nearby-site/visit.html?h=KEY` for
now. Once powhour.com runs on Cloudflare Pages (DEPLOY_PREVIEWS.md), set
`USE_SHORT = true` in `card.html` so new cards use `https://powhour.com/v/KEY`
(shorter, so an easier QR). Old cards keep working. On Cloudflare, `/v/KEY`
links preview as "NAME guests: tonight in Salt Lake 🌙"
(`functions/_middleware.js`).
