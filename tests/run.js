'use strict';
/* Lance les tests : node tests/run.js [mot]
   Chaque test s'exécute dans une page neuve, à la souris et en tactile simulé. */
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium, devices } = require('playwright');
const { App } = require('./app-driver');
const tests = require('./tests');

const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const PARALLEL = 8;

const server = http.createServer((req, res) => {
  const name = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = path.join(ROOT, name === '/' ? 'index.html' : name);
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

(async () => {
  const word = (process.argv[2] || '').toLowerCase();
  const jobs = [];
  for (const [name, { only, run }] of Object.entries(tests)) {
    if (!name.toLowerCase().includes(word)) continue;
    for (const mode of ['mouse', 'touch']) if (!only || only === mode) jobs.push({ name: `${name} (${mode})`, mode, run });
  }
  if (!jobs.length) { console.error('No test matches'); process.exit(1); }
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const total = jobs.length;
  let failed = 0;
  const worker = async () => {
    for (let job; (job = jobs.shift());) {
      const context = await browser.newContext({
        ...(job.mode === 'touch' ? devices['iPhone 13'] : { viewport: { width: 900, height: 900 } }),
        locale: 'fr-FR', serviceWorkers: 'block',
      });
      try {
        const app = new App(await context.newPage(), job.mode, url);
        await job.run(app);
        if (app.errors.length) throw new Error('Page error: ' + app.errors.join(', '));
        console.log('ok    ' + job.name);
      } catch (e) {
        failed++;
        console.log('FAIL  ' + job.name + '\n' + String(e.stack || e).replace(/^/gm, '      '));
      }
      await context.close();
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  await browser.close();
  server.close();
  console.log(`\n${total - failed} / ${total} passed`);
  process.exitCode = failed ? 1 : 0;
})();
