# User Guide: Basata

Basata is a small system for running your website: write posts and pages, upload photos and videos, change how the site looks. No programming needed.

## 1) First start

1. Install Node.js 22.13 or newer from nodejs.org.
2. Open a terminal in the project folder and run:

```
node server/index.js
```

(On Windows you can double-click `start.bat`.)

3. The terminal prints an address, usually `http://localhost:3000/install`, and an **install token**. Open the address in your browser.
4. Follow the five steps of the install wizard: welcome (paste the token), database, site, admin account, install. The full walk-through is in [INSTALL.md](INSTALL.md).

![Install wizard](../screenshots/wizard-5-review.png)

After the wizard you are logged in. The public site is at `http://localhost:3000` and the admin panel at `/admin/`. If you close the terminal the site stops; start it again with the same command. Your content is kept.

## 2) The admin panel

Sidebar: Dashboard, Posts, Pages, Media, Categories & tags, Comments, Menu, Appearance, Plugins, Users, Settings, Tools. The language button switches the panel between Arabic and English. On a phone, tap ☰ to open the sidebar.

## 3) Writing a post

1. Posts, then Add new.
2. Type the title.
3. The body is made of **blocks**. Use the buttons at the bottom to add: paragraph, heading, image, gallery, video, audio, quote, list, button, divider, code. Each block has arrows to move it and a trash button.
4. Inside a paragraph you can type `**bold**`, `*italic*` and `[link text](https://example.com)`.
5. In the side panel: status, slug (the short URL), excerpt, categories, tags, featured image.
6. Save keeps a draft. Published makes it live.

**Statuses:** Draft (only you), Pending review (from a contributor), Published, Scheduled (goes live at the date you set), Trash (can be restored).

**Revisions:** every save keeps the old version. Use the Revisions box to go back.

**Password protection:** type a password in "Password for this content". Visitors must enter it. (Leaving the box empty when editing keeps the old password.)

**Preview:** for a draft, the Preview link opens it for you only.

## 4) Pages

Like posts, for fixed content (About, Contact). A page has a direct address such as `/about`. Create it, then add it to the menu.

**Child pages.** In the page editor, choose **Parent page**. The child page opens at `/parent/child` (two levels only). In the top menu, a menu item that points to a page with child pages becomes a **dropdown** automatically. The menu shows only published children.

**Posts on a page.** In the post editor, choose **Show on page**. The post then appears as a card list under that page's content (for example a "Products" page lists all product posts). A post can also stay in categories.

![Dropdown menu](../screenshots/10-dropdown-menu.png)

## Two-step login

Settings, then **Two-step login**. Enter your password, add the shown key to an authenticator app (Google Authenticator, Aegis, and similar) as a manual key, and type the code. Save the 8 recovery codes (each works once). From then on, login asks for a code. If you lose both the app and the codes, stop Basata and run `node scripts/reset-password.js you@example.com`, which also turns two-step login off.

## 5) Media

- Media, then Upload files.
- Allowed: images (JPG, PNG, GIF, WebP), video (MP4, WebM), audio (MP3, OGG, WAV) and PDF. SVG and HTML are refused for security.
- Click a file to rename it or write its **description (alt text)**. It helps screen readers and search engines.
- Default size limit is 50 MB; change it in Settings.
- For YouTube, paste the link in a Video block.

## 6) Categories and tags

A category is a big group ("News", "Offers"). A tag is lighter ("tomatoes"). Create them in Categories & tags, then tick them in the post editor. Visitors can open `/category/name` or `/tag/name`.

## 7) Menu

Add items (label and link) or pick a page from the drop-down. Reorder with the arrows, then Save. Internal links start with `/`, external ones with `https://`.

## 8) Comments

Visitors comment under a post. You see it in Comments, waiting. Click Approve to show it, or Spam or Delete. In Settings you can turn comments off, or approve automatically. To close comments on one post, untick "Allow comments" in its editor.

## 9) Appearance

Pick a theme: **Classic** (light) or **Midnight** (dark). Under "Customize theme" change the accent color, background, text color and font, then Save.

## 10) Plugins

- **Reading time:** shows an estimated reading time above each post.
- **Contact form:** type `[contact_form]` in a paragraph of any page. Messages are saved: Plugins, then "Open plugin page" on Contact form.

## 11) Users and roles

| Role | Can do |
|---|---|
| Administrator | everything |
| Editor | edit and delete everyone's posts and pages, comments, media, categories |
| Author | write and publish own posts, upload media |
| Contributor | write drafts only; they go to review; no uploads |
| Subscriber | log in only |

Add users, change roles or reset passwords in Users. Changing a password signs that person out everywhere. Tell them the password yourself: the system sends no email.

## 12) Settings

Site title, tagline, language (Arabic makes the site right-to-left), front page (latest posts or one page), posts per page, full site address (needed for sitemap and RSS when online), footer text. You can also change your own password here.

## 13) Backup and moving

- Everything is in the `data` folder (settings, uploads, the secret key) and in your database (SQLite file inside `data`, or PostgreSQL). **Back up both.** See [DATABASES.md](DATABASES.md).
- Tools lets you download a JSON export of posts, pages and categories (no images) and import it into another site.
- The login signing key is `data/secret.key`. Do not share it.

## 14) Putting the site online

On your own computer the site is only visible to you. To publish it you need a server. Follow [DEPLOYMENT.md](DEPLOYMENT.md): Nginx in front, HTTPS, rate limits and the safe settings.

## 15) Common problems

- **Forgot the password:** another administrator resets it in Users. If you are the only administrator, stop Basata and run this in the project folder:

```
node scripts/reset-password.js you@example.com
```

It prints a new random password. Start Basata again and log in. Then change the password in Settings.
- **Upload failed:** check the file type and the size limit (Settings, and `client_max_body_size` in Nginx).
- **Site does not start:** the port may be busy. Start with `PORT=3001 node server/index.js`.
- **Too many attempts:** wait 15 minutes. Behind a proxy make sure `TRUST_PROXY` is set (see DEPLOYMENT.md).
