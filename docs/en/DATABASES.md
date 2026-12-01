# Databases in Basata

Basata offers two real databases. Neither needs an npm package.

| | SQLite (default) | PostgreSQL |
|---|---|---|
| Needs a server | No. One file in `data/` | Yes, a PostgreSQL 12+ server |
| How Basata talks to it | The `node:sqlite` module that ships inside Node 22.13+ | A small client written for Basata (`server/lib/db/pgclient.js`) over `node:net` and `node:tls` |
| Good for | Almost every site: blog, newspaper, small shop | A server that already runs PostgreSQL, managed databases, central backups, other tools reading the same data |
| Backup | Copy the `.sqlite` file (stop Basata first, or use `sqlite3 file ".backup out.sqlite"`) | `pg_dump` |

## Why this design

Basata keeps the whole site in memory while it runs, so reading a page never waits for a database. Every change is also written to the database, one document at a time, inside a transaction. This gives:

- Fast pages, because there is no query per request.
- Safe saves. A crash cannot leave a half-written file, which was the weak point of the old `db.json`.
- Real tables you can open with any SQL tool, back up and monitor.

The honest limit: all content must fit in the server memory, and only one Basata process may use one database at a time. A newspaper with tens of thousands of articles needs tens or a few hundred MB, which is fine. A site with millions of rows needs a different design. Uploads are files on disk, not database rows.

## The schema

The tables are plain SQL, in `sql/sqlite.sql` and `sql/postgres.sql`. Basata runs these same files at start, with `CREATE TABLE IF NOT EXISTS`, so running them yourself is safe.

| Table | Holds | Real columns (for your own SQL) |
|---|---|---|
| `basata_users` | Accounts | `email` (unique), `role` |
| `basata_posts` | Posts and pages | `type`, `status`, `slug`, `author_id`, `published_at` |
| `basata_terms` | Categories and tags | `kind`, `slug` |
| `basata_comments` | Comments | `post_id`, `status` |
| `basata_media` | Upload records | none |
| `basata_activity` | Dashboard activity feed | none |
| `basata_plugin_data` | Data saved by plugins | `plugin` |
| `basata_settings` | Site settings | `key`, `value` |
| `basata_menus` | Menus | `name`, `items` |
| `basata_meta` | Schema version | `key`, `value` |

Each content row also has `id`, `data` (the whole document as JSON, `jsonb` on PostgreSQL), `created_at` and `updated_at`.

Example reports:

```
SELECT status, count(*) FROM basata_posts WHERE type = 'post' GROUP BY status;
```

PostgreSQL, search inside the JSON:

```
SELECT slug, data->>'title' FROM basata_posts WHERE data->>'title' ILIKE '%tomato%';
```

Read freely. **Do not write to these tables while Basata runs.** Basata holds its own copy in memory and would not see your change, and its next save could overwrite it. Use the admin panel or stop Basata first.

## PostgreSQL setup

On the database server:

```
sudo -u postgres createuser basata --pwprompt
sudo -u postgres createdb basata --owner basata
```

In the wizard choose PostgreSQL and fill host, port, database, user and password. Or set the url yourself:

```
postgres://basata:PASSWORD@db.example.com:5432/basata?sslmode=require
```

`sslmode` values: `disable`, `prefer` (default, tries TLS), `require` (TLS, certificate not checked), `verify-full` (TLS and certificate checked). Use `require` or `verify-full` whenever the database is on another machine.

Supported logins: SCRAM-SHA-256 (the PostgreSQL default since version 14), md5 and cleartext password. Not supported: client certificates, GSSAPI, Kerberos. Special characters in the password must be percent-encoded in a url (the wizard does this for you).

## Moving between storages

```
node scripts/migrate-db.js --from json --to sqlite
node scripts/migrate-db.js --from sqlite --to postgres --to-url 'postgres://basata:PASSWORD@localhost:5432/basata' --switch
```

The target must be empty. Without `--switch` the script only copies. Restart Basata after switching.

## Backups

- SQLite: stop Basata or use `sqlite3 data/basata.sqlite ".backup /backups/basata.sqlite"`. Also copy `data/uploads` and `data/secret.key`.
- PostgreSQL: `pg_dump -Fc basata > basata.dump`, plus `data/uploads` and `data/secret.key`.
- Basata also has Tools, Export in the admin panel (a JSON file of posts, pages and categories, no images).
