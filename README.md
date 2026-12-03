# Carlos Mezquita — Portfolio

Source code for [carlosmezquita.dev](https://carlosmezquita.dev): a static engineering portfolio with Markdown case studies, self-hosted assets, a Turnstile-verified contact Worker, privacy-first aggregate analytics, and a Cloudflare Access-protected admin dashboard.

## Architecture

- **Public site (GitHub Pages + Jekyll):** Static HTML, CSS, and vanilla JavaScript with no frontend framework or build bundler. Project case studies in `projects/` are authored in Markdown and rendered with self-hosted Mermaid diagrams, KaTeX-compatible math, and a live section index. Instrument Sans and Instrument Serif are self-hosted in `fonts/`.
- **Contact backend (`contact-worker/`):** Zero-dependency Cloudflare Worker validating JSON submissions, verifying Cloudflare Turnstile server-side, rate-limiting per IP, and forwarding via Cloudflare Email Routing while keeping private destination addresses and secrets out of public source.
- **Aggregate analytics & live content (`analytics-worker/`):** Cloudflare Worker + D1 storing bounded daily marginal counters (no cookies, sessions, or visitor identifiers; honours GPC/DNT and explicit opt-out on `/privacy.html`) plus validated plain-text content overrides.
- **Private admin (`dashboard-worker/`):** Cloudflare Access-protected dashboard verifying signed RS256 JWTs (`jose`) before serving traffic/action reports, the contact inbox, and the content editor.

## Repository layout

| Path | Purpose |
| --- | --- |
| `index.html`, `site.css`, `site.js` | Public homepage, warm editorial styling, and legacy `#project/*` redirect handling |
| `hero-motion.js`, `img/identity-field.jpg` | Interactive blue/teal hero field with pointer/touch springs and reduced-motion fallback |
| `projects/` | Engineering case studies ([Cadeira](projects/cadeira/index.md), [Snoojote](projects/snoojote/index.md), [Surfay](projects/surfay/index.md)), article index, and [authoring guide](projects/AUTHORING.md) |
| `privacy.html`, `privacy.css`, `privacy.js` | Public analytics notice and explicit browser opt-out |
| `contact.js`, `contact-worker/` | Contact form UI and Cloudflare Worker email endpoint ([docs](docs/contact.md)) |
| `analytics.js`, `performance-analytics.js`, `analytics-worker/` | Privacy-gated event/traffic telemetry and D1 migrations ([docs](docs/analytics-implementation.md)) |
| `site-content.js`, `dashboard-worker/` | Static-fallback content loader and Cloudflare Access admin panel ([docs](docs/admin.md)) |
| `assets/`, `fonts/`, `img/` | Article scripts, vendored Mermaid renderer, self-hosted fonts, and page imagery |
| `scripts/`, `_tests/` | CV and social-card generators, privacy checks, Node/SQLite test suite, and Playwright article test |
| `design.md`, `AGENTS.md` | Visual design contract and repository working guidelines |
| `direction-b.html` | Review-only alternative dark composition (`noindex, follow`) |

## Local preview

```sh
docker compose up
```

Open `http://127.0.0.1:4327/` (or `/projects/cadeira/`, `/projects/snoojote/`, `/projects/surfay/`). Use `docker compose down` to stop.

Optional asset rebuilds:

- **CV (`Carlos-Mezquita-CV.pdf`):** Install LibreOffice Writer and Instrument Sans, then run `python3 scripts/build_cv.py`.
- **Social card (`img/social-card-v2.png`):** Install `fonttools[woff]` and Inkscape, then run `python3 scripts/build_social_card.py`.

## Verification

Requires Node.js 22+ (uses the built-in `node:test` runner and `node:sqlite` for real D1/SQLite migration and query tests).

```sh
# Install admin Worker test dependency (jose)
npm ci --prefix dashboard-worker

# Public contact privacy guard and hero motion checks
node scripts/check-public-contact.cjs
node scripts/test-hero-motion.cjs

# Full Node test suite (contact, analytics, traffic, site content, motion, admin auth)
node --test scripts/test-*.cjs scripts/test-*.mjs dashboard-worker/test/*.mjs
```

To verify rendered Markdown articles, Mermaid diagrams, and responsive layout in a real browser (with `docker compose up` running):

```sh
python3 _tests/test-article-markdown.py
```

## Documentation

- [Contact form & Worker security](docs/contact.md)
- [Event analytics & D1 schema](docs/analytics.md)
- [Aggregate traffic implementation](docs/analytics-implementation.md)
- [Analytics architecture & privacy research](docs/analytics-research.md)
- [Private admin & Access controls](docs/admin.md)
- [Search & agent discovery](docs/agent-discovery.md)
- [Project article authoring](projects/AUTHORING.md)
