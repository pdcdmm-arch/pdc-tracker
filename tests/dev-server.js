/* خادم تجربة محلي: يعرض الواجهة ويشغّل Code.gs على جدول وهمي في الذاكرة. لا يمس البيانات الحقيقية.
 * التشغيل: node tests/dev-server.js  ثم افتح http://localhost:8765  (المستخدم admin والرمز dev-pin-123456) */
const http = require('http'), fs = require('fs'), path = require('path');
const { makeEnv } = require('./harness');
const env = makeEnv('dev-pin-123456'); env.setup();
const docs = path.join(__dirname, '..', 'docs');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/api') {
    let body = ''; req.on('data', c => body += c);
    req.on('end', () => { let out; try { out = env.ctx.__f.doPost({ postData: { contents: body } }); } catch (e) { out = { ok: false, error: String(e.message || e) }; }
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(out)); });
    return;
  }
  const u = req.url.split('?')[0];
  if (u === '/config.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end("window.API_URL = '/api';"); }
  if (u === '/sw.js') { res.writeHead(404); return res.end(); }   // بلا تخزين أثناء التجربة
  const f = path.join(docs, path.normalize(u === '/' ? '/index.html' : u));
  if (!f.startsWith(docs) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': (types[path.extname(f)] || 'application/octet-stream') + ';charset=utf-8' }); fs.createReadStream(f).pipe(res);
}).listen(process.env.PORT || 8765, () => console.log('http://localhost:' + (process.env.PORT || 8765)));
