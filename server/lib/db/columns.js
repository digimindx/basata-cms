// Which collection lives in which SQL table, and which document fields are copied into real columns.

/** Collection name -> {table, cols}. cols maps a column name to a function that reads the value from a document. */
export const TABLES = {
  users: { table: 'basata_users', cols: { email: (d) => d.email, role: (d) => d.role } },
  posts: { table: 'basata_posts', cols: { type: (d) => d.type, status: (d) => d.status, slug: (d) => d.slug, author_id: (d) => d.authorId, published_at: (d) => d.publishedAt } },
  terms: { table: 'basata_terms', cols: { kind: (d) => d.kind, slug: (d) => d.slug } },
  comments: { table: 'basata_comments', cols: { post_id: (d) => d.postId, status: (d) => d.status } },
  media: { table: 'basata_media', cols: {} },
  activity: { table: 'basata_activity', cols: {} },
  pluginData: { table: 'basata_plugin_data', cols: { plugin: (d) => d.plugin } },
};

/**
 * The SQL text for one document upsert, and its parameter list.
 * @param {string} col Collection name.
 * @param {object} doc The document.
 * @param {(i:number)=>string} ph Placeholder maker: (i) => "?" for SQLite or "$i" for PostgreSQL.
 * @returns {{sql:string, params:Array}} Statement and parameters.
 */
export function upsertFor(col, doc, ph) {
  const { table, cols } = TABLES[col];
  const names = ['id', ...Object.keys(cols), 'data', 'created_at', 'updated_at'];
  const params = [doc.id, ...Object.values(cols).map((f) => { const v = f(doc); return v == null ? null : String(v); }), JSON.stringify(doc), doc.createdAt || null, doc.updatedAt || null];
  const sets = names.slice(1).map((n) => `${n} = excluded.${n}`).join(', ');
  const sql = `INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map((_, i) => ph(i + 1)).join(', ')}) ON CONFLICT (id) DO UPDATE SET ${sets}`;
  return { sql, params };
}
