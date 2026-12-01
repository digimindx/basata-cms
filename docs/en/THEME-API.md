# The Basata theme API

Theme authors learn one small surface. It exists in two forms with the same names:

1. Template tags and values, in logic-less templates (`{{ site.title }}`, `{{ menu_html.primary }}`, `{% query posts ... %}`).
2. The `basata` object, passed to the hooks of an advanced `theme.js` (`basata.site.title`, `basata.renderMenu("primary")`, `basata.posts({...})`).

Templates are the default and are enough for most themes. The `basata` object is for [Advanced mode](THEMES.md) themes that need code.

## Reference

| Need | In a template | In `theme.js` |
|---|---|---|
| Site title, tagline, language, direction, year | `{{ site.title }}` `{{ site.tagline }}` `{{ site.lang }}` `{{ site.dir }}` `{{ site.year }}` | `basata.site.title` ... |
| Title of the browser tab | `{{ page_title }}` | `basata.pageTitle` |
| Current page or post | `{{ post.title }}` or `{{ page.title }}` | `basata.page` (null on lists) |
| Theme settings (colors, fonts) | `{{ theme.accent }}` | `basata.settings.accent` |
| Current path | `{{ request.path }}` | `basata.path` |
| Menu items | `{% for i in menu.primary %}` | `basata.menu("primary")` |
| Menu as HTML in your classes | `{{ menu_html.primary }}` (classes `menu`, `current`) | `basata.renderMenu("primary", { ulClass, liClass, aClass, currentClass, subClass })` |
| Several posts | `{% query posts limit=6 category=news as items %}` | `basata.posts({ limit: 6, category: "news" })` |
| Several pages | `{% query pages parent=shop as items %}` | `basata.pages({ parent: "shop" })` |
| One post by id or slug | use `query` with filters | `basata.getPost("about")` |
| A custom field | `{{ page.field.hero_title }}` | `basata.field(post, "hero_title")` |
| Image of a post | `{{ post.image }}` | `post.image` |
| Asset URL | `{% asset "css/main.css" %}` | `basata.asset("css/main.css")` |
| Link to a post | `{{ post.url }}` | `basata.url("about")` |
| Escape text | automatic | `basata.escape(text)` |
| Raw HTML you built | not possible (on purpose) | `basata.html(markup)` |

The hero or landing image is a normal custom field of type `image` that you declare in `theme.json` (see [the walkthrough](LANDING-WALKTHROUGH.md)). The theme chooses the names. Basata does not guess what a "hero" is.

## Rules of the object

- Read-only. It cannot write content, change settings or reach other users' data.
- Public data only. Drafts, trash and password-protected content are not returned by `getPost`, `posts` or `pages`.
- Limits: at most 100 items per call.
- The object is frozen. Menu items and posts are copies.
- `basata.html()` returns markup that is printed raw. Pass only markup you built from escaped parts (`basata.escape`).

## Example in theme.js

```
export default {
  data(ctx, data, basata) {
    const news = basata.posts({ limit: 3, category: 'news' });
    return {
      news_count: news.length,
      news,
      nav: basata.renderMenu('primary', { ulClass: 'navbar-nav', liClass: 'nav-item', aClass: 'nav-link', currentClass: 'active' }),
    };
  },
};
```

In the template: `{{ nav }}` and `{% for n in news %}{{ n.title }}{% endfor %}`.

Here `renderMenu` returns safe HTML, so `{{ nav }}` prints it as markup. That is the only way an advanced theme prints raw HTML: through the API.

## Honest tradeoffs

1. One surface is easy to learn and easy to document, but it can only offer what Basata decided to expose. Missing data needs a CMS update or an Advanced mode theme with its own logic.
2. The same names in both forms keep tutorials simple. Some calls (`getPost`) only exist in the object form, because logic-less templates have no function calls.
3. The object is a convenience, not a security boundary. In Advanced mode the theme code runs with the server's rights and could bypass the object. Only enable it for code you trust.
4. Raw HTML is possible only through `basata.html()`. We kept it out of templates so a content editor can never inject markup through a field.
