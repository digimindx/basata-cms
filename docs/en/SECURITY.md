# Security

## Built in

- Passwords: scrypt with a random salt, compared in constant time.
- Login cookie: signed (HMAC), `HttpOnly`, `SameSite=Strict`, and `Secure` whenever the visitor is on HTTPS.
- Logging out cancels the login token on every device.
- Changing a password signs that user out everywhere.
- CSRF: every change under `/api` needs the header `X-Requested-With: basata`, together with `SameSite=Strict`.
- All text is escaped before it becomes HTML. Post bodies are blocks, not raw HTML, so visitors and authors cannot inject scripts.
- Uploads: file type and the real bytes are checked, SVG and HTML are refused, and `/uploads` is served with a sandbox Content Security Policy.
- Path traversal is blocked for every static file route.
- Strict Content Security Policy, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `Strict-Transport-Security` (on HTTPS), and `Cache-Control: no-store` for the private API.
- Rate limits: failed logins per IP and email, a second limit per IP, comments, contact form, password-protected posts.
- The install wizard needs a token printed in the server terminal, is rate limited, and shuts itself off when finished.
- The server survives broken input: a malformed cookie or request cannot crash it, and unexpected errors are logged and answered with a generic 500.
- Database queries use bound parameters, never string joining.
- Absolute links (sitemap, RSS, canonical) never come from the `Host` header.

## Changed in 2.0 (from the 1.0 security report)

| Finding | Fix |
|---|---|
| 1. One request with a broken cookie crashed the server | Cookie parsing no longer throws, request setup is inside the error handler, and `index.js` logs unexpected errors instead of exiting |
| 2. Rate limiter used the proxy's IP | `TRUST_PROXY` reads the real IP from `X-Forwarded-For`; added a per-IP login limit; the limiter forgets old keys |
| 3. Host header trusted | Absolute links use the site address setting or `BASATA_SITE_URL` only |
| 4. No Secure cookie or HSTS | Both are set automatically when the request is HTTPS (directly or through a trusted proxy) |
| 6. Logout did not cancel the token | Logout raises the session version |
| 7. Password-protected posts leaked description, image, feed and sitemap entries | Hidden for locked posts |
| 8. Missing headers, API caching | Added `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and `no-store` on `/api` |
| 9. Whole JSON file rewritten on every save | SQLite or PostgreSQL, one document at a time, in a transaction |

Added in v2.1:

- Password policy: 12 characters or more, a built-in list of common passwords and common patterns is refused, and the password may not contain the account email name or name.
- Two-step login (TOTP, RFC 6238) with an authenticator app, 8 one-time recovery codes, replay protection, and the secret stored encrypted. Optional for each user.
- Idle timeout: a session with no activity for 2 hours ends (setting `sessionIdleMinutes`, 5 to 1440). The hard limit stays 7 days.
- Comment caps: at most 500 pending comments site-wide, 2000 comments per post, and 30 comments per IP per day, on top of the rate limit.
- Import no longer fails with a server error on a bad item, and does not trust ids from the file.
- Regression tests for broken cookies (many shapes), malformed paths and path traversal.

Not changed (still open, listed honestly): finding 5 (exposed admin) is an operations matter, see the IP allow-list in [DEPLOYMENT.md](DEPLOYMENT.md). Two-step login is optional, not forced for administrators. No QR code is shown (the key is entered by hand, because a QR generator would need a package). No account lockout across IPs, no email notifications, and no audit export. Paths are still decoded twice in the router (no known hole, tested with traversal strings). Plugins run with full server rights.

## What you must do

1. Serve the site over HTTPS.
2. Set `TRUST_PROXY` correctly, and only when a proxy really is in front.
3. Use a long admin password. Give other people the lowest role that works.
4. Back up `data/` and the database. Keep `data/secret.key` private.
5. Read a plugin's code before you install it. Plugins run with full server rights.

## Report a problem

Please report security problems privately to the project maintainer (add your contact here before publishing) and not in a public issue.
