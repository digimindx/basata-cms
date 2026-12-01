// WordPress-style hooks: actions run code at a moment, filters change a value.

/** Registry of actions and filters. Plugins receive one instance through their api. */
export class Hooks {
  /** Create an empty registry. */
  constructor() {
    this.actions = new Map();
    this.filters = new Map();
  }

  /**
   * Register a function to run when an action fires.
   * @param {string} name Action name, for example "post.saved".
   * @param {Function} fn Called with the action arguments.
   * @param {number} [priority] Lower runs first (default 10).
   */
  addAction(name, fn, priority = 10) {
    this._add(this.actions, name, fn, priority);
  }

  /**
   * Register a function that can change a value.
   * @param {string} name Filter name, for example "post.html".
   * @param {Function} fn Receives (value, ...args) and returns the new value.
   * @param {number} [priority] Lower runs first (default 10).
   */
  addFilter(name, fn, priority = 10) {
    this._add(this.filters, name, fn, priority);
  }

  /**
   * Fire an action. A failing handler is logged and skipped so one plugin cannot break the site.
   * @param {string} name Action name.
   * @param {...*} args Arguments passed to every handler.
   * @returns {Promise<void>} Resolves when all handlers finished.
   */
  async doAction(name, ...args) {
    for (const h of this.actions.get(name) || []) {
      try {
        await h.fn(...args);
      } catch (e) {
        console.error(`[hook ${name}]`, e.message);
      }
    }
  }

  /**
   * Run a value through all filters of that name (synchronous handlers only).
   * @param {string} name Filter name.
   * @param {*} value The starting value.
   * @param {...*} args Extra arguments for the handlers.
   * @returns {*} The filtered value.
   */
  applyFilters(name, value, ...args) {
    let v = value;
    for (const h of this.filters.get(name) || []) {
      try {
        v = h.fn(v, ...args);
      } catch (e) {
        console.error(`[filter ${name}]`, e.message);
      }
    }
    return v;
  }

  /**
   * Insert a handler keeping the list sorted by priority.
   * @param {Map} map Either the actions or the filters map.
   * @param {string} name Hook name.
   * @param {Function} fn Handler.
   * @param {number} priority Sort priority.
   */
  _add(map, name, fn, priority) {
    const list = map.get(name) || [];
    list.push({ fn, priority });
    list.sort((a, b) => a.priority - b.priority);
    map.set(name, list);
  }
}
