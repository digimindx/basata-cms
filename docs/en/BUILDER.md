# The theme builder

The builder makes a theme without writing code. You pick ready components, arrange them, change their text and colors, and Basata writes a real theme folder for you. The result is a normal theme: you can activate it, edit its files by hand later, or copy it.

Open it in Admin, Theme builder (`#/builder`). You need an administrator account.

## 1) The screen

Three columns:

- Left: the component library, grouped by category. Click a group name to open it, then click a component to add it to the end of the current page.
- Middle: the page. Each block is a section. Click a section to select it; click any element inside to select the element.
- Right: the page outline (a tree of sections, columns and elements) and the settings of whatever is selected. Below them, the theme colors.

Above the page there are tabs: Home, Page, Post, Lists, Search, 404. Each tab is one template of the theme, and they are built separately.

## 2) Build a page, step by step

1. Open Theme builder.
2. Open the group "Navbars" and click "Navbar dark". A bar with the site title and the main menu appears.
3. Open "Hero sections" and click "Hero centered". A big title, a line of text and a button appear.
4. Open "Cards and products" and click "Products grid (3)". A grid of the latest three posts appears.
5. Click the hero heading on the page. The right panel shows its settings. Change the text.
5b. For an image element, press "Choose from the media library". Upload a file there or pick one you already have. The picture appears on the page straight away.
6. Click the section itself (the empty area around the columns) to change its background: Light, Dark, Accent, Soft grey or none, and its inner spacing.
7. Use the arrows on a section to move it up or down, the copy icon to duplicate it, the bin to delete it.
8. Repeat on the other tabs: click "Post", then add "Post content" from the CMS blocks group. That is the post page. Do the same for "Page".
9. Type a folder name in English (for example `my-shop`) and your password, then press Save theme.
10. Press Preview to see the real site with this theme, before publishing it. Only signed-in admins and editors can open that link.
11. When you are happy, open Appearance and activate the theme. That makes it public.

## 3) The component library

| Group | What is inside |
|---|---|
| Navbars | Bar with the site title and menu, light or dark, and one with a search box |
| Hero sections | Centered hero, light hero, and a hero with an image beside the text |
| Content and columns | Two or three columns, a dark three-column band, text beside an image, a full-width image, a divider |
| Cards and products | Grids of 2, 3 or 4 posts with image, title and excerpt |
| Media | Image with a caption, centered image |
| Forms and contact | Contact block with an email button, search block |
| CMS blocks | Post content (title, date, image, body, categories, comments), page content, the menu, a post list with paging |
| Footers | Simple footer, footer with a menu |

Every component is a section with one to three columns. You can add as many as you like to a page, in any order.

## 4) Elements and their settings

| Element | Settings |
|---|---|
| Heading | Text, level (H1 to H3), alignment, size |
| Text | Text, alignment, size |
| Button | Label, link, alignment, size |
| Image | Choose from the media library (or paste an address), alt text, caption |
| List | One item per line |
| Badge | Text |
| Divider, spacer | Size only |
| Site title, Menu, Search box | None |
| Post grid | Number of columns, how many posts |
| Post title, Post details, Post image, Post content, Post categories, Comments | None. They print the post being shown |

Links must be a full address (`https://`), an email (`mailto:`), a phone (`tel:`), a site path (`/about`) or an anchor (`#top`). Anything else is dropped, so a `javascript:` link can never be saved.

## 5) Colors, font and folder name

The "Theme colors" panel sets the accent color, the dark color and the font of the whole theme. They become CSS variables, and you can change them later in Appearance, Customize.

The folder name is the theme id. Lowercase English letters, numbers and dashes. It becomes `themes/<name>/` on the server.

## 6) Saving, versions, deleting

- Saving needs your password again. It is the same account password you signed in with.
- The first save creates `themes/<name>/`. Later saves replace it, and the previous files are copied to `data/builder/<name>/versions/<date>/` first.
- The builder never touches a theme it did not create. Classic, Landing and Bootstrap Starter are safe.
- Delete removes the built theme and its saved model. It cannot delete any other theme.

## 7) Preview and publishing

Preview opens `/theme-preview/<name>/` for admins and editors only, and it shows the theme without changing the live site. Visitors who open that address get a normal 404. Nothing is public until you activate the theme in Appearance.

## 8) What it cannot do (yet)

- It does not write PHP or JavaScript. A built theme can never run code on your server.
- Images come from the media library or from a web address. Uploading from inside the builder opens the media library, which has its own upload button.
- Custom fields are not in the UI yet.
- The design is one fixed system driven by three colors and a font. Per-section colors beyond the five backgrounds need the theme files.
- No free dragging on a canvas. You arrange ready sections, which keeps the result clean, fast and accessible.

## 9) If you want to go further

A built theme is a normal template theme. Open `themes/<name>/templates/` and edit the files, or read [Write a theme](THEMES.md). Once you edit by hand, keep editing by hand: saving from the builder again would overwrite your changes (the previous version is kept in `data/builder/`).
