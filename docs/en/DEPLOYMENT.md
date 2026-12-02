# Put Basata on a server (Nginx, TLS, safe settings)

Plan: Basata listens on `127.0.0.1:3000` (this machine only). Nginx listens on ports 80 and 443, handles HTTPS and rate limits, and passes requests to Basata. Visitors never reach Basata directly.

```
Visitor --HTTPS--> Nginx (80/443) --HTTP--> Basata (127.0.0.1:3000) --> SQLite or PostgreSQL
```

The example files are in `deploy/`: `nginx.conf`, `basata-proxy.conf`, `apache.conf`, `basata.service`.

## 1) Server basics (Ubuntu or Debian)

```
sudo apt update
sudo apt install nginx certbot python3-certbot-nginx
```

Install Node.js 22.13 or newer (from nodejs.org or NodeSource). Then:

```
sudo useradd --system --create-home --home-dir /opt/basata basata
sudo -u basata git clone https://github.com/digimindx/basata-cms.git /opt/basata/app
```

Use `/opt/basata/app` as the project folder. Adjust the paths in `deploy/basata.service` to match.

## 2) Run Basata as a service

```
sudo cp /opt/basata/app/deploy/basata.service /etc/systemd/system/basata.service
sudo nano /etc/systemd/system/basata.service
sudo systemctl daemon-reload
sudo systemctl enable --now basata
```

In the unit file, set `BASATA_SITE_URL` to your real address. `TRUST_PROXY=1` is already there. `Restart=always` brings the site back if it ever stops. Look at the log, it shows the install token for the first run:

```
journalctl -u basata -f
```

## 2b) Never put the app folder under a web server root

Do not point Nginx, Apache, or any static host at the Basata folder. It contains `data/` (the database, uploads and `secret.key`), `server/`, `.env` files and backups. A static server pointed at that folder hands them out.

- Serve the site through the Node process, with a reverse proxy in front. The proxy talks to `http://127.0.0.1:3000` and never reads files from disk.
- Only `/uploads/` and `/theme/` are meant to be public, and Basata serves both itself with the right headers. There is no need for an alias to the folder.
- Keep the folder outside `/var/www` and readable only by the user that runs the service.
- Never copy `data/` into a public directory, and do not commit it to git.

If you use shared hosting where a static server must serve files, put nothing but a placeholder page in the document root and run Basata on a small VPS instead.

## 3) Nginx

```
sudo cp /opt/basata/app/deploy/basata-proxy.conf /etc/nginx/basata-proxy.conf
sudo cp /opt/basata/app/deploy/nginx.conf /etc/nginx/sites-available/basata
sudo nano /etc/nginx/sites-available/basata
```

Replace `example.com` everywhere. Get the certificate first, because the config points to it:

```
sudo certbot certonly --nginx -d example.com -d www.example.com
sudo ln -s /etc/nginx/sites-available/basata /etc/nginx/sites-enabled/basata
sudo nginx -t
sudo systemctl reload nginx
```

Certbot renews the certificate by itself (check with `sudo certbot renew --dry-run`).

Open `https://example.com/install`, finish the wizard, and enter your real public address in step 3.

## 4) Why `TRUST_PROXY=1` matters

Behind Nginx, every request reaches Basata from `127.0.0.1`. Without help, Basata would think all visitors are one person: the login limit would lock the real admin out when anyone guesses passwords, and the comment limit would be shared by everybody.

With `TRUST_PROXY=1`, Basata reads the visitor address from the `X-Forwarded-For` header written by your one proxy, and learns about HTTPS from `X-Forwarded-Proto`. Rules:

- Set the number to **how many proxies stand in front of Basata** (Nginx alone = 1, Cloudflare then Nginx = 2).
- Never set it when visitors can reach Basata directly. They could then write that header themselves and fake any IP.
- Keep `HOST=127.0.0.1` so that only Nginx can reach the port.

## 5) What the proxy settings change in Basata

| Setting | Effect |
|---|---|
| `TRUST_PROXY=1` | Correct visitor IP for rate limits and comments. HTTPS is detected |
| HTTPS detected | The login cookie gets the `Secure` flag and the `Strict-Transport-Security` header is sent |
| `BASATA_SITE_URL` or the Settings screen | Fixed public address for sitemap, RSS and canonical links. Basata ignores the `Host` header for these, so nobody can poison caches with a fake host name |

## 6) Rate limiting

Basata limits attempts itself (10 failed logins per IP and email, 40 per IP, per 15 minutes; comments and contact form 5 per 10 minutes per IP). Nginx adds a second wall in front. `deploy/nginx.conf` defines:

- `/api/auth/login`: 10 requests per minute per IP, burst 5.
- `/api/`: 10 per second, burst 30.
- everything else: 30 per second, burst 60.

Tune these numbers for your traffic. Nginx answers `429` when a visitor goes over.

## 7) Firewall

```
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
```

Do not open port 3000. If PostgreSQL runs on the same machine, keep it on `localhost` and closed to the internet.

## 8) Hardening checklist

- [ ] HTTPS works and HTTP redirects to it
- [ ] `HOST=127.0.0.1`, port 3000 closed in the firewall
- [ ] `TRUST_PROXY` equals the real number of proxies
- [ ] `BASATA_SITE_URL` or Settings, Site address is your real `https://` address
- [ ] Long unique admin password
- [ ] The admin panel is limited by IP if possible (see the commented `location /admin/` in `deploy/nginx.conf`)
- [ ] `data/` is on permanent storage, backed up, readable only by the `basata` user (`chmod 700 data`)
- [ ] Nginx `client_max_body_size` is at least the upload limit in Basata Settings
- [ ] Automatic security updates for the OS

## 9) Apache instead of Nginx

Use `deploy/apache.conf`. Enable the modules first:

```
sudo a2enmod proxy proxy_http ssl headers remoteip rewrite
```

Apache has no built-in rate limit like Nginx. Use `mod_evasive`, `mod_security` or `fail2ban` on its access log. The `TRUST_PROXY=1` rule is the same.

## 10) Updating Basata

```
cd /opt/basata/app
sudo -u basata git pull
sudo systemctl restart basata
```

Your data lives in `data/` (or PostgreSQL) and is not touched by `git pull`. Back up first.

## 11) Test from outside

```
curl -sI https://example.com/ | grep -i -E "strict-transport|x-frame|content-security"
curl -s https://example.com/robots.txt
```

The sitemap line in `robots.txt` must show `https://example.com/sitemap.xml`.
