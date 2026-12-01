# Install Basata

Basata needs only **Node.js 22.13 or newer**. There is no `npm install` step and no build step.

## 1) Get the code

```
git clone https://github.com/digimindx/basata-cms.git
cd basata-cms
```

No git? Download the zip from GitHub, or use the single-file installer `basata-installer.mjs` (`node basata-installer.mjs my-site`).

## 2) Start the server

```
node server/index.js
```

On Windows you can double-click `start.bat`. On Linux or macOS run `./start.sh`.

The first time, the terminal prints:

```
Not installed yet. Open  http://localhost:3000/install  in your browser.
Install token (the wizard asks for it once): 3f9a1c07be
```

## 3) The install wizard

Open `http://localhost:3000/install`. Five steps:

1. **Welcome.** The wizard checks your server (Node version, built-in SQLite, writable `data` folder). Paste the **install token** from the terminal. The token stops a stranger who finds your server before you from installing a site on it.
2. **Database.** Choose SQLite (default, one file, nothing to install) or PostgreSQL. Press **Test connection**. See [DATABASES.md](DATABASES.md).
3. **Site.** Title, tagline, public address (for example `https://example.com`), language, and whether to add sample content.
4. **Admin.** Your name, email and password (12 characters or more, not a common password).
5. **Install.** Review, then press Install. The wizard creates the tables, the site and the admin account, logs you in, and you can open the admin panel.

![Wizard, welcome step](../screenshots/wizard-1-welcome-en.png)
![Wizard, database step](../screenshots/wizard-2-database.png)
![Wizard, PostgreSQL fields](../screenshots/wizard-2b-postgres.png)

After the wizard finishes, `/install` redirects to the home page. It cannot be used again. To install again, stop the server and delete the `data` folder (this deletes the site configuration and uploads).

## 4) Install without the wizard (manual)

Use this for servers that you set up with scripts.

1. Create the tables with the plain SQL files:
   - SQLite: `sql/sqlite.sql`
   - PostgreSQL: `sql/postgres.sql`
2. Tell Basata which database to use with environment variables (see below). Basata creates the tables itself if they are missing, so step 1 is optional. The SQL files are the same ones Basata runs.
3. Start the server and open `/install`. The database step is skipped, because the environment already chose it. You still create the site and the admin account in the wizard.

SQLite by hand:

```
sqlite3 data/basata.sqlite < sql/sqlite.sql
BASATA_DB=sqlite BASATA_DB_FILE=basata.sqlite node server/index.js
```

PostgreSQL by hand:

```
createdb basata
psql -d basata -f sql/postgres.sql
BASATA_DB=postgres BASATA_DB_URL='postgres://basata:PASSWORD@localhost:5432/basata' node server/index.js
```

## 5) Settings you can pass as environment variables

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | Port to listen on |
| `HOST` | `127.0.0.1` | Address to listen on. `127.0.0.1` = this machine only. Keep it when Nginx is in front |
| `TRUST_PROXY` | `0` | Number of reverse proxies in front of Basata. Use `1` behind Nginx. See [DEPLOYMENT.md](DEPLOYMENT.md) |
| `BASATA_SITE_URL` | empty | Public address, for example `https://example.com`. Used for sitemap, RSS and canonical links when the Settings screen has none |
| `SECURE_COOKIES` | auto | `1` forces the Secure flag on the login cookie. By default it is set whenever the visitor is on HTTPS |
| `BASATA_DB` | empty | `sqlite` or `postgres`. Chooses the database without the wizard |
| `BASATA_DB_FILE` | `basata.sqlite` | SQLite file name (inside `data/`) |
| `BASATA_DB_URL` | empty | PostgreSQL url. `DATABASE_URL` also works |
| `BASATA_INSTALL_TOKEN` | random | Fix the install token instead of printing a random one |

## 6) What is in the `data` folder

| Path | What |
|---|---|
| `config.json` | Which database is used. Private (mode 600). Holds the PostgreSQL password if you chose PostgreSQL |
| `basata.sqlite` | The SQLite database (when you chose SQLite) |
| `uploads/` | Images, video, audio, PDF |
| `secret.key` | Key that signs login cookies. Never share it |
| `backups/` | Only for sites that still use the old `db.json` |

Back up the whole `data` folder, and for PostgreSQL also run `pg_dump`.

## 7) Upgrading from Basata 1.x

Your old site (`data/db.json`) keeps working without the wizard. To move it to a real database:

```
node scripts/migrate-db.js --from json --to sqlite --switch
```

Add `--to postgres --to-url postgres://...` for PostgreSQL. The target must be empty. Restart Basata afterwards. The old `db.json` stays untouched as a backup.

## 8) Check that it works

```
npm test
```

This runs the unit, API, database, wizard and security tests. To include PostgreSQL, set `BASATA_TEST_PG_URL` to an empty test database first.
