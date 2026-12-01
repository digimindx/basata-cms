// Entry point: node server/index.js
// Environment variables: PORT (3000), HOST (127.0.0.1), TRUST_PROXY (number of reverse proxies, e.g. 1), SECURE_COOKIES=1 (force the Secure flag),
// BASATA_SITE_URL (public address), BASATA_DB / BASATA_DB_FILE / BASATA_DB_URL (choose the database without the wizard), BASATA_INSTALL_TOKEN.
import { CmsApp } from './app.js';

process.on('unhandledRejection', (e) => console.error('unhandled rejection:', e));
process.on('uncaughtException', (e) => console.error('uncaught exception:', e));

const app = await new CmsApp().init();
const port = await app.listen(Number(process.env.PORT) || 3000, process.env.HOST || '127.0.0.1');
console.log(`\nBasata CMS is running:  http://localhost:${port}`);
if (app.installed) {
  console.log(`Admin panel:            http://localhost:${port}/admin/`);
  console.log(`Database:               ${app.store.driver.describe().replace(/postgres:\/\/[^@]*@/, 'postgres://')}`);
} else {
  console.log(`\nNot installed yet. Open  http://localhost:${port}/install  in your browser.`);
  console.log(`Install token (the wizard asks for it once): ${app.installer.token}\n`);
}
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { await app.close(); process.exit(0); });
