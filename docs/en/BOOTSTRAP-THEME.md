# Bootstrap themes, and design-tool exports

Basata does not depend on any CSS framework. Bootstrap is just static files. A working sample is `themes/bootstrap-starter/`.

## Option A: use the sample

1. Restart Basata, Admin, Appearance, activate "Bootstrap Starter".
2. Copy the folder to start your own: `cp -r themes/bootstrap-starter themes/mysite`, then edit its `theme.json` name.

It includes the Bootstrap 5.3.3 files in `assets/` (MIT, see `LICENSES-THIRD-PARTY.md`), a navbar with dropdowns built from `menu.primary`, cards for lists, and the RTL build chosen automatically when the site is Arabic:

```
{% if site.dir == "rtl" %}<link rel="stylesheet" href="{% asset "css/bootstrap.rtl.min.css" %}">{% else %}<link rel="stylesheet" href="{% asset "css/bootstrap.min.css" %}">{% endif %}
```

## Option B: start from your own Bootstrap or exported design

Works the same for Bootstrap Studio, Webflow export, Figma-to-HTML tools, a purchased HTML template, or hand-written pages. Steps:

### 1) Export to template

1. Export your design as static files (HTML, css/, js/, img/, fonts/).
2. Create the theme folder:

```
mkdir -p themes/mysite/templates/partials themes/mysite/assets
echo '{ "name": "My site" }' > themes/mysite/theme.json
```

3. Copy the exported `css/`, `js/`, `img/` and `fonts/` folders into `themes/mysite/assets/`.
4. Copy the exported home page to `themes/mysite/templates/index.html`.

### 2) Fix the links to files

Change every file link to an asset tag. Before:

```
<link rel="stylesheet" href="css/bootstrap.min.css">
<script src="js/bootstrap.bundle.min.js"></script>
<img src="img/logo.png">
```

After:

```
<link rel="stylesheet" href="{% asset "css/bootstrap.min.css" %}">
<script src="{% asset "js/bootstrap.bundle.min.js" %}"></script>
<img src="{% asset "img/logo.png" %}">
```

Fonts used inside CSS (`url(../fonts/x.woff2)`) keep working because the relative folders under `assets/` stay the same.

### 3) Replace the content spots with tags

| In the export | Replace with |
|---|---|
| Page title text in `<title>` | `{{ page_title }}` |
| Before `</head>` | `{{ head }}` |
| Site name in the navbar | `{{ site.title }}` |
| The menu list | `{% for item in menu.primary %}<li><a href="{{ item.url }}">{{ item.label }}</a></li>{% endfor %}` |
| Article heading | `{{ post.title }}` |
| Article body | `{{ post.html }}` |
| Date | `{{ post.date_text }}` |
| Featured image | `<img src="{{ post.image }}" alt="{{ post.image_alt }}">` |
| Repeated cards | wrap one card in `{% for p in posts %}...{% endfor %}` and use `{{ p.title }}`, `{{ p.url }}`, `{{ p.excerpt }}` |

### 4) Split into files

Move the top (up to the navbar) to `partials/header.html` and the bottom to `partials/footer.html`. In each page template start with `{% include "partials/header.html" %}` and end with the footer include. Create `single.html` (one post), `page.html`, `archive.html`. See [Theme guide](THEMES.md), section 5, for names.

### 5) Check

Activate the theme. Open the home page, a post, a page, a search and a missing URL. Test a phone width.

## Bootstrap JavaScript and the security policy

Bootstrap's dropdowns and collapse work with the strict policy because they use `data-bs-*` attributes and a script file from `assets/`. Only inline `<script>` blocks are blocked. Move them into a file or allow inline scripts for the theme (see [Theme guide](THEMES.md), section 9).

Do not link Bootstrap from a CDN: external scripts and styles are blocked by default, and bundling avoids a third party seeing your visitors.

## Update Bootstrap

Download the new `bootstrap.min.css` and `bootstrap.bundle.min.js` from getbootstrap.com and replace the files in `assets/`. The `?v=` number changes by itself.
