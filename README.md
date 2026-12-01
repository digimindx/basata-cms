# Basata CMS

A small, fast content management system written in plain Node.js with **zero npm dependencies** and no build step. Blog, pages, media library, themes, plugins, Arabic and English admin (RTL and LTR).

بساطة: نظام إدارة محتوى خفيف مكتوب بـ Node.js من غير أي مكتبات خارجية ومن غير build.

![Admin dashboard](docs/screenshots/02-dashboard-en.png)

## Features

- Posts, pages, categories, tags, comments with moderation, revisions, scheduled publishing, password-protected posts
- Block editor, media library (images, video, audio)
- Parent and child pages (`/parent/child`), posts attached to a page, automatic dropdown menus
- Themes (with child themes) and plugins (shortcodes, hooks, routes)
- Roles: administrator, editor, author, contributor
- WordPress-style web install wizard (Arabic and English)
- Databases: SQLite (default, built into Node), PostgreSQL (own client, no packages), JSON file (legacy)
- SEO: sitemap, RSS, canonical and Open Graph tags, robots.txt
- Security: scrypt passwords with a 12+ character policy and common-password check, optional two-step login (TOTP), idle session timeout, CSRF protection, login and comment rate limits and caps, CSP and other headers, proxy-aware

## Quick start

You need Node.js 22.13 or newer. Nothing else.

```
git clone https://github.com/digimindx/basata-cms.git
cd basata-cms
node server/index.js
```

Open the address printed in the terminal (`http://localhost:3000/install`), paste the install token, and follow the five steps.

![Install wizard](docs/screenshots/wizard-5-review.png)

See [CHANGELOG.md](CHANGELOG.md) for what is new in 2.1.

## Documentation

English: [Install](docs/en/INSTALL.md), [User guide](docs/en/USER-GUIDE.md), [Databases](docs/en/DATABASES.md), [Deploy with Nginx and TLS](docs/en/DEPLOYMENT.md), [Plugins](docs/en/PLUGINS.md), [Themes](docs/en/THEMES.md), [Theme API](docs/en/THEME-API.md), [Theme builder](docs/en/BUILDER.md), [Security](docs/en/SECURITY.md), [Technical reference](docs/TECHNICAL.md)

العربية: [التثبيت](docs/ar/INSTALL.md), [دليل المستخدم](docs/ar/USER-GUIDE.md), [قواعد البيانات](docs/ar/DATABASES.md), [النشر](docs/ar/DEPLOYMENT.md), [الإضافات](docs/ar/PLUGINS.md), [القوالب](docs/ar/THEMES.md), [Theme API](docs/ar/THEME-API.md), [بناء القوالب](docs/ar/BUILDER.md), [الأمان](docs/ar/SECURITY.md)

## Tests

```
npm test
```

To also run the PostgreSQL tests, point `BASATA_TEST_PG_URL` at an **empty** database:

```
BASATA_TEST_PG_URL='postgres://user:pass@localhost:5432/testdb' npm test
```

Browser end-to-end test (needs Chrome or Chromium): `npm run e2e`.

## Limits

All content is held in memory (fine for small and medium sites), and only one Basata process may use a database at a time.

## License

MIT, see [LICENSE](LICENSE). (The license choice is a placeholder until the owner confirms it.)
