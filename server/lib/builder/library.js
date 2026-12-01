// The component library: ready-made sections the builder inserts into a page. Each item is a plain section
// object in the model shape, so inserting it is just a push into the page's section list.

/** A column of elements. */
const col = (...elements) => ({ elements });

/** A section from columns. */
const sec = (label, variant, pad, ...cols) => ({ label, variant, pad, cols });

/** A heading element. */
const h1 = (text) => ({ type: 'heading', props: { text, level: 1, size: 'lg', align: 'start' } });
/** A second-level heading. */
const h2 = (text, align = 'start') => ({ type: 'heading', props: { text, level: 2, size: 'md', align } });
/** A third-level heading, used inside cards and columns. */
const h3 = (text) => ({ type: 'heading', props: { text, level: 3, size: 'sm' } });
/** A paragraph. */
const p = (text, align = 'start') => ({ type: 'text', props: { text, align } });
/** A button. */
const btn = (label, href = '/', align = 'start') => ({ type: 'button', props: { label, href, align } });

/**
 * The library, grouped by category.
 * @returns {Array<{id:string,label:string,items:Array<{id:string,label:string,about:string,section:object}>}>} Groups.
 */
export function library() {
  return [
    {
      id: 'navbars', label: 'Navbars',
      items: [
        { id: 'nav-light', label: 'Navbar light', about: 'Brand and the main menu on a light bar.', section: sec('Navbar light', 'light', 'sm', col({ type: 'site_title', props: {} }, { type: 'menu', props: {} })) },
        { id: 'nav-dark', label: 'Navbar dark', about: 'Brand and the main menu on a dark bar.', section: sec('Navbar dark', 'dark', 'sm', col({ type: 'site_title', props: {} }, { type: 'menu', props: {} })) },
        { id: 'nav-search', label: 'Navbar with search', about: 'Menu and a search box.', section: sec('Navbar search', 'dark', 'sm', col({ type: 'menu', props: {} }), col({ type: 'search_form', props: {} })) },
      ],
    },
    {
      id: 'hero', label: 'Hero sections',
      items: [
        { id: 'hero-center', label: 'Hero centered', about: 'Big title, one line of text and a button, centered.', section: sec('Hero', 'accent', 'lg', col(h1('A headline that says what you do'), p('One sentence that explains it in plain words.', 'center'), btn('Get started', '/', 'center'))) },
        { id: 'hero-light', label: 'Hero light', about: 'Same, on a white background.', section: sec('Hero light', 'light', 'lg', col(h1('A headline that says what you do'), p('One sentence that explains it in plain words.'), btn('Get started', '/'))) },
        { id: 'hero-split', label: 'Hero with image', about: 'Text on one side, image on the other.', section: sec('Hero split', 'light', 'lg', col(h1('A headline'), p('Short text.'), btn('Learn more', '/')), col({ type: 'image', props: { src: '', alt: '' } })) },
      ],
    },
    {
      id: 'content', label: 'Content and columns',
      items: [
        { id: 'cols-2', label: 'Two columns', about: 'Two columns of text.', section: sec('Two columns', 'light', 'md', col(h3('First'), p('Text for the first column.')), col(h3('Second'), p('Text for the second column.'))) },
        { id: 'cols-3', label: 'Three columns', about: 'Three columns, good for features.', section: sec('Three columns', 'light', 'md', col(h3('Fast'), p('Why it is fast.')), col(h3('Simple'), p('Why it is simple.')), col(h3('Safe'), p('Why it is safe.'))) },
        { id: 'cols-3-dark', label: 'Three columns (dark)', about: 'Same on a dark background.', section: sec('Three columns dark', 'dark', 'md', col(h3('One'), p('Text.')), col(h3('Two'), p('Text.')), col(h3('Three'), p('Text.'))) },
        { id: 'text-image', label: 'Text and image', about: 'Text next to an image.', section: sec('Text and image', 'light', 'md', col(h2('About us'), p('A paragraph about the site.'), btn('Read more', '/')), col({ type: 'image', props: { src: '', alt: '' } })) },
        { id: 'wide-image', label: 'Full-width image', about: 'One image across the page.', section: sec('Image', 'light', 'none', col({ type: 'image', props: { src: '', alt: '' } })) },
        { id: 'divider', label: 'Divider and text', about: 'A line, then a paragraph.', section: sec('Divider', 'light', 'sm', col({ type: 'divider', props: {} }, p('A paragraph after a line.'))) },
      ],
    },
    {
      id: 'cards', label: 'Cards and products',
      items: [
        { id: 'products-3', label: 'Products grid (3)', about: 'Title and a grid of three posts with image and excerpt.', section: sec('Products', 'muted', 'md', col(h2('Latest products', 'center'), { type: 'post_loop', props: { query: 'latest', limit: 3, columns: 3 } })) },
        { id: 'products-4', label: 'Products grid (4)', about: 'Four smaller cards.', section: sec('Products 4', 'light', 'md', col(h2('Products'), { type: 'post_loop', props: { query: 'latest', limit: 4, columns: 4 } })) },
        { id: 'latest-2', label: 'Latest posts (2)', about: 'Two posts side by side.', section: sec('Latest posts', 'light', 'md', col(h2('Latest posts'), { type: 'post_loop', props: { query: 'latest', limit: 2, columns: 2 } })) },
      ],
    },
    {
      id: 'media', label: 'Media',
      items: [
        { id: 'image-caption', label: 'Image with caption', about: 'An image and a caption under it.', section: sec('Image', 'light', 'md', col({ type: 'image', props: { src: '', alt: '', text: 'Caption under the image.' } })) },
        { id: 'image-center', label: 'Centered image', about: 'A single centered image.', section: sec('Image centered', 'light', 'md', col({ type: 'image', props: { src: '', alt: '', align: 'center' } })) },
      ],
    },
    {
      id: 'forms', label: 'Forms and contact',
      items: [
        { id: 'contact', label: 'Contact block', about: 'Title, text and an email button.', section: sec('Contact', 'muted', 'md', col(h2('Contact us', 'center'), p('Write to us and we will answer within a day.', 'center'), btn('Send an email', 'mailto:hello@example.com', 'center'))) },
        { id: 'search-block', label: 'Search block', about: 'A search box on its own.', section: sec('Search', 'light', 'sm', col(h2('Search the site'), { type: 'search_form', props: {} })) },
      ],
    },
    {
      id: 'dynamic', label: 'CMS blocks',
      items: [
        { id: 'post-body', label: 'Post content', about: 'Title, date, image, body, terms and comments. Use on the post template.', section: sec('Post', 'light', 'md', col({ type: 'post_title', props: {} }, { type: 'post_meta', props: {} }, { type: 'post_image', props: {} }, { type: 'post_content', props: {} }, { type: 'post_terms', props: {} }, { type: 'comments', props: {} })) },
        { id: 'page-body', label: 'Page content', about: 'Title and body. Use on the page template.', section: sec('Page', 'light', 'md', col({ type: 'post_title', props: {} }, { type: 'post_content', props: {} })) },
        { id: 'menu-block', label: 'Menu', about: 'The main menu, wherever you put it.', section: sec('Menu', 'dark', 'sm', col({ type: 'menu', props: {} })) },
        { id: 'post-list', label: 'Post list with paging', about: 'All posts of the page, with paging. Use on archive or search.', section: sec('Posts', 'light', 'md', col(h1('Latest posts'), { type: 'post_loop', props: { columns: 3 } })) },
      ],
    },
    {
      id: 'footers', label: 'Footers',
      items: [
        { id: 'footer-simple', label: 'Footer simple', about: 'Copyright line on a dark bar.', section: sec('Footer', 'dark', 'sm', col(p('© Your site. All rights reserved.', 'center'))) },
        { id: 'footer-menu', label: 'Footer with menu', about: 'Menu links and a copyright line.', section: sec('Footer', 'dark', 'md', col({ type: 'menu', props: {} }, p('© Your site.', 'center'))) },
      ],
    },
  ];
}

/**
 * Look up one library item.
 * @param {string} id Item id, such as "hero-center".
 * @returns {object|null} The item.
 */
export function libraryItem(id) {
  for (const g of library()) for (const it of g.items) if (it.id === id) return it;
  return null;
}
