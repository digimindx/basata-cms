# Tailwind themes (built CSS)

Basata serves static files, so you use Tailwind the normal way: build a CSS file, drop it in `assets/css/`, and write Tailwind classes in your templates. No Tailwind code runs on the server. Basata never needs Node packages for this.

Status: this guide describes the standard Tailwind build. It was not run against a Tailwind build inside the Basata test suite, which only verifies that any built CSS file is served with the right type and cache headers.

## 1) Create the theme

```
mkdir -p themes/tw/templates/partials themes/tw/assets/css themes/tw/src
echo '{ "name": "Tailwind theme" }' > themes/tw/theme.json
```

## 2) Build the CSS (on your computer, not on the server)

Use Tailwind's standalone CLI (a single binary from tailwindcss.com, no npm needed) or npm on your own machine. Input file `themes/tw/src/input.css`:

```
@import "tailwindcss";
@source "../templates";
```

Build:

```
./tailwindcss -i themes/tw/src/input.css -o themes/tw/assets/css/app.css --minify
```

`@source "../templates"` tells Tailwind to scan your template files for class names. The older v3 CLI uses a `tailwind.config.js` with `content: ["./templates/**/*.html"]`. Check the Tailwind docs for the version you downloaded.

Rebuild whenever you add new classes. During development add `--watch`.

## 3) Use it in templates

```
<link rel="stylesheet" href="{% asset "css/app.css" %}">
...
<article class="mx-auto max-w-2xl p-6">
  <h1 class="text-3xl font-bold">{{ post.title }}</h1>
  <div class="prose">{{ post.html }}</div>
</article>
```

Template tags and Tailwind classes do not clash. Because class names are plain text in the file, Tailwind finds them. Do not build class names with tags (`class="text-{{ theme.size }}"`): Tailwind cannot see the final name. Write full class names.

## 4) Right-to-left

Tailwind has logical utilities: `ms-4`, `me-4`, `ps-4`, `text-start`. Use them instead of `ml-4` and `text-left`. Basata sets `dir="rtl"` on `<html>` for Arabic sites. You can also use the `rtl:` variant: `rtl:space-x-reverse`.

## 5) Menus

```
<nav class="flex gap-4">
  {% for item in menu.primary %}<a class="hover:underline{% if item.current %} font-bold{% endif %}" href="{{ item.url }}">{{ item.label }}</a>{% endfor %}
</nav>
```

Or `{{ menu_html.primary }}` and style `.menu` in your input.css with `@apply`.

## 6) Production

Commit only the built `assets/css/app.css`. The `src/` folder and the CLI are not needed on the server. Keep the file minified.
