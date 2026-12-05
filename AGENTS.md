# play · Working Rules

## Purpose
`play.vmadethis.com`: small games and toys made by v. (Before 2026-12-05 this repo was called vmadethis and owned the apex domain; the apex is now the separate entry-page repo `vmadethis`, which 301-redirects the old paths here.) A plain static site on Cloudflare Workers static assets (the new Cloudflare Pages).

## Conventions
- **Language:** everything committed to git — docs, code comments, commit messages — is in English (the repo is open source). Page copy is English too (see the parent ../AGENTS.md). English titles must match home/public/projects.json.
- Site files live only in `public/`. One folder per thing, each with its own `index.html`, no build step, runs as-is; shared styles only in `shared.css`.
- Adding something: create the folder → put a `<a class="back" href="/">` back button top-left → add a line to `ITEMS` in the root `index.html` (type: game / toy / other).
- Every page's `<head>` needs: apple-touch-icon, manifest, theme-color, apple-mobile-web-app-title (= the home-screen name), og:* share tags (copy from an existing page); and before `</body>` the analytics script `<script src="https://vmadethis.com/t.js" defer></script>`.
- Mobile: wrap keyboard hints in `<span class="kbd-only">` (hidden on touch devices); check at iPhone size that nothing overflows horizontally.
- Style: off-white `#f6f1e7`, ink `#1d1b18`, orange-red `#ff5a36`, thick black outlines with hard shadows.
- Everything must be playable with mouse, keyboard and touch.

## Layout
```
play/
├── wrangler.jsonc     Cloudflare config (only public/ is uploaded as static assets)
├── src/worker.js      Backend: guestbook API only
├── schema.sql         Schema of D1 database `play` (guestbook `messages` only)
└── public/            The site itself: every file here is public
    ├── index.html     Home: cards for everything
    ├── shared.css     Shared styles (incl. mobile rules)
    ├── icon.svg / favicon.svg / icon-maskable.svg   Logo sources (orange background + off-white outlined v + small star)
    ├── *.png          Icons rendered from the logo: apple-touch-icon(180), icon-192/512, icon-maskable-512, favicon-32; og.png is the share preview
    ├── manifest.webmanifest   Web app manifest for add-to-home-screen
    ├── golf/          Gravity Golf: one level per day (seeded by Beijing date, level 1 = 2026-12-04); generation verifies a hole-in-one exists
    ├── hehe/          Merge: sliding merge game (classic / Fibonacci / vehicles / evolution / 3×3 / 6×6)
    ├── mosquito/      Mosquito Night: find mosquitoes in the dark by stereo sound (Web Audio + StereoPanner); 150-second nights, progress in localStorage
    ├── guestbook/     Guestbook (sticky-note wall, stored in D1)
    ├── van/           Little Van (runner game)
    ├── beats/         Ding Grid: 16-step sequencer (live Web Audio synthesis, pentatonic); the pattern is encoded after # in the URL for sharing
    ├── gravity/       Gravity Slingshot (adapted from becoming's gravity_vis / nbody_vis)
    ├── life/          Game of Life (adapted from becoming's conway)
    └── patterns/      Pattern Maker (Gray-Scott reaction-diffusion, from becoming's reaction_diffusion)
```

## Guestbook
- The only public endpoints are `GET /api/messages` and `POST /api/messages`; reading and deleting messages is done in the admin panel on the apex domain (vmadethis.com/admin).
- Anti-spam: one message per IP per 30 s, 20 per day; only a salted IP hash is stored; a hidden `website` field traps bots.
- Always render messages with textContent — never switch to innerHTML.

## Gravity Golf rules
- Level generation and step() may only use + − × ÷ and Math.sqrt (no sin/cos/hypot); otherwise different devices could generate different "daily levels".
- Changing step()'s physics constants changes every past level and every shared score — think before you do it.

## Admin & analytics (not in this repo)
- Analytics and the admin panel are site-wide and live in the apex project `../home` (vmadethis.com/admin); shared rules in `../AGENTS.md`.
- This repo only: loads `https://vmadethis.com/t.js` on every page, and records meaningful game events with `window.vtrack('name')`.
- The home page and guestbook show an English privacy note (IPs recorded, deleted after 30 days); update the copy if retention changes.
- `window.vtrack('name')` event names are shown in the (Chinese) admin panel — keep them in Chinese, don't translate them.

## Commands
- Local preview (with the guestbook API and a local database):
  run `npx wrangler d1 execute play --local --file schema.sql` once, then `npx wrangler dev --local --port 8799 --ip 127.0.0.1`
  (port 8787 is often taken on this machine)
- Deploy: push to `main` on GitHub; Cloudflare Workers Builds deploys automatically (since 2026-12-05). `npx wrangler deploy` still works as an emergency fallback.
