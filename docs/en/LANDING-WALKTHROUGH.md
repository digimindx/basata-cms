# Walkthrough: build the landing theme step by step

Goal: a theme with a hero section, three columns, a divider, a full-width image, four circular images and a products grid. The finished version is in `themes/landing/`. Follow along and compare.

You need: Basata running, an admin account, a text editor.

## Step 1: create the folders

```
mkdir -p themes/mylanding/templates/partials themes/mylanding/assets/css themes/mylanding/assets/js
```

## Step 2: theme.json

Declare two templates, the fields and two menus. This is what puts the boxes in the editor.

```
{
  "name": "My landing",
  "menus": { "primary": "Main menu", "footer": "Footer menu" },
  "templates": [
    { "id": "landing", "label": "Landing page", "for": "page" },
    { "id": "products", "label": "Products grid", "for": "page" }
  ],
  "fields": [
    { "key": "hero_title", "label": "Hero title", "type": "text", "for": "page", "templates": ["landing"] },
    { "key": "hero_text", "label": "Hero text", "type": "textarea", "for": "page", "templates": ["landing"] },
    { "key": "hero_image", "label": "Hero image", "type": "image", "for": "page", "templates": ["landing"] },
    { "key": "col1_title", "label": "Column 1 title", "type": "text", "for": "page", "templates": ["landing"] },
    { "key": "col1_text", "label": "Column 1 text", "type": "textarea", "for": "page", "templates": ["landing"] },
    { "key": "price", "label": "Price", "type": "text", "for": "post" },
    { "key": "buy_url", "label": "Buy link", "type": "url", "for": "post" }
  ]
}
```

Repeat the `col2_*`, `col3_*`, `wide_image` and `circle1_image` / `circle1_title` to `circle4_*` fields the same way (the full list is in `themes/landing/theme.json`).

## Step 3: header and footer partials

`templates/partials/header.html` opens the HTML, loads the CSS and draws the menu. `templates/partials/footer.html` closes it. Copy them from `themes/landing/templates/partials/`.

The important lines:

```
<title>{{ page_title }}</title>
{{ head }}
<link rel="stylesheet" href="{% asset "css/main.css" %}">
...
{% for item in menu.primary %}<a href="{{ item.url }}">{{ item.label }}</a>{% endfor %}
```

## Step 4: the landing page template

Create `templates/page-template-landing.html`. The name matters: `page-template-` plus the template id from `theme.json`.

```
{% include "partials/header.html" %}
<section class="hero"{% if page.field.hero_image %} style="background-image:url('{{ page.field.hero_image }}')"{% endif %}>
  <div class="wrap">
    <h1>{% if page.field.hero_title %}{{ page.field.hero_title }}{% else %}{{ page.title }}{% endif %}</h1>
    <p>{{ page.field.hero_text }}</p>
  </div>
</section>
<section class="wrap cols">
  <div><h2>{{ page.field.col1_title }}</h2><p>{{ page.field.col1_text }}</p></div>
  <div><h2>{{ page.field.col2_title }}</h2><p>{{ page.field.col2_text }}</p></div>
  <div><h2>{{ page.field.col3_title }}</h2><p>{{ page.field.col3_text }}</p></div>
</section>
<hr class="divider">
{% if page.field.wide_image %}<img class="wide" src="{{ page.field.wide_image }}" alt="">{% endif %}
<section class="wrap circles">
  <figure><img src="{{ page.field.circle1_image }}" alt=""><figcaption>{{ page.field.circle1_title }}</figcaption></figure>
  ...three more...
</section>
{% include "partials/footer.html" %}
```

## Step 5: the products grid

`templates/page-template-products.html` queries posts and prints each with its price field:

```
{% query posts limit=12 as items %}
<div class="grid">
{% for p in items %}
  <article class="card">
    {% if p.has_image %}<img src="{{ p.image }}" alt="{{ p.image_alt }}">{% endif %}
    <h2><a href="{{ p.url }}">{{ p.title }}</a></h2>
    {% if p.field.price %}<p class="price">{{ p.field.price }}</p>{% endif %}
    {% if p.field.buy_url %}<a class="btn" href="{{ p.field.buy_url }}">Buy</a>{% endif %}
  </article>
{% else %}<p>No products yet.</p>{% endfor %}
</div>
```

To show only a category use `{% query posts category=products limit=12 as items %}`.

## Step 6: the other templates

Add `front-page.html` (latest posts), `single.html`, `page.html`, `archive.html`, `search.html` and `404.html`. Each includes the header and footer partials. If you skip one, `index.html` is used, so you need at least `index.html`.

## Step 7: the CSS

Put your styles in `assets/css/main.css`. The sample uses CSS grid: `grid-template-columns: repeat(3, 1fr)` for the columns, `border-radius: 50%` for the circles, and a media query at 720px that turns columns into a single column on phones. Use logical properties (`margin-inline-start`) so Arabic right-to-left works.

## Step 8: use it

1. Restart Basata, open Admin, Appearance, activate "My landing".
2. Admin, Pages, add a page. In the sidebar choose Template: "Landing page".
3. Fill the custom fields. Choose images from the media library for the image fields.
4. Save and view the page.
5. Add another page with Template "Products grid". Add posts and fill Price and Buy link.
6. Admin, Menu: pick the location (Main menu or Footer menu) and add links.

## Step 9: check it

- Phone width: open the page and shrink the browser. Columns stack, the menu collapses.
- Arabic: set the site language to Arabic. Everything flips to right-to-left.
- Escape check: type `<b>test</b>` in a field. It prints as text, not as bold.
