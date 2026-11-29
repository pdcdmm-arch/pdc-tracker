/* فحوص الواجهة: صحة الكود، وتطابق حقول النماذج مع أعمدة الخادم. التشغيل: node tests/frontend.test.js */
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('✗ ' + m); } };
const rd = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

const app = rd('docs/app.js'), html = rd('docs/index.html'), cfg = rd('docs/config.js'), gs = rd('apps-script/Code.gs');
try { new vm.Script(app); ok(true); } catch (e) { ok(false, 'app.js: ' + e.message); }
try { new vm.Script(cfg); ok(true); } catch (e) { ok(false, 'config.js: ' + e.message); }
ok(/https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec/.test(cfg), 'رابط الخادم في config.js');
ok(!/PASTE-DEPLOYMENT-ID/.test(cfg), 'config.js ليس فيه الرابط المؤقت');
ok(/CHANGE-ME-2026/.test(gs), 'الرمز السري الحقيقي غير موجود في المستودع');

const ctx = {}; vm.createContext(ctx);
vm.runInContext(gs.match(/const SHEETS = \{[\s\S]*?\n\};/)[0].replace('const SHEETS', 'this.SHEETS'), ctx);
const blocks = { Violations: app.split('Violations: {')[1].split('Assignments: {')[0],
                 Assignments: app.split('Assignments: {')[1].split('Schedule: {')[0],
                 Schedule: app.split('Schedule: {')[1].split('/* ---------- الدخول')[0] };
for (const [name, src] of Object.entries(blocks)) {
  const keys = [...src.matchAll(/\{ k:'(\w+)'/g), ...src.matchAll(/\['(\w+)','/g)].map(m => m[1]);
  ok(keys.length > 5, name + ': حقول');
  keys.forEach(k => ok(ctx.SHEETS[name].includes(k), `${name}.${k} موجود في أعمدة الخادم`));
}
['login', 'loginForm', 'app', 'tabs', 'view', 'dlg', 'dlgForm', 'toast', 'whoName', 'btnPin', 'btnLogout', 'loginErr']
  .forEach(id => ok(html.includes(`id="${id}"`), 'عنصر #' + id));
ok(html.indexOf('config.js') < html.indexOf('app.js'), 'config.js يُحمَّل قبل app.js');
ok(/dir="rtl"/.test(html) && /lang="ar"/.test(html), 'الصفحة عربية من اليمين');
['bootstrap', 'save', 'delete', 'respond', 'saveUser', 'saveLists', 'changePin', 'logout', 'login']
  .forEach(a => ok(app.includes(`'${a}'`) && gs.includes(`'${a}'`), 'الإجراء ' + a + ' في الطرفين'));
ok(/esc\(/.test(app) && !/innerHTML\s*=\s*[^`'"]*\+\s*(?:r|x|v)\./.test(app), 'تهريب القيم قبل العرض');

const dep = (gs.match(/WEBAPP_DEPLOYMENT_ID = '([\w-]+)'/) || [])[1];
ok(dep && cfg.includes('/macros/s/' + dep + '/exec'), 'رابط الواجهة هو نفسه الرابط الذي يحدّثه الخادم');
ok(/UPDATE_BASE = 'https:\/\/pdcdmm-arch\.github\.io\/pdc-tracker\/server\/'/.test(gs), 'الخادم يقرأ من النسخة المنشورة بعد الاختبار');
const wf = rd('.github/workflows/deploy.yml');
ok(/needs: test/.test(wf), 'النشر مشروط بنجاح الاختبارات');
ok(/_site\/server\/version\.json/.test(wf) && /appsscript\.json _site\/server/.test(wf), 'النشر يتضمن نسخة الخادم');
const priv = rd('docs/privacy.html');
ok(/dir="rtl"/.test(priv) && /سياسة الخصوصية/.test(priv), 'صفحة سياسة الخصوصية موجودة');
ok(/id: retry/.test(wf) && /steps\.deployment\.outcome == 'failure'/.test(wf), 'إعادة محاولة النشر عند الخطأ المؤقت');
/* قابلية التثبيت على الجوال */
let man = {}; try { man = JSON.parse(rd('docs/manifest.webmanifest')); ok(true); } catch (e) { ok(false, 'manifest: ' + e.message); }
ok(man.display === 'standalone' && man.start_url && man.name && man.short_name, 'بيانات التثبيت مكتملة');
ok(man.lang === 'ar' && man.dir === 'rtl', 'التطبيق المثبت عربي');
const pngSize = f => { const b = fs.readFileSync(path.join(__dirname, '..', 'docs', f)); return b.readUInt32BE(16) + 'x' + b.readUInt32BE(20); };
(man.icons || []).forEach(i => ok(fs.existsSync(path.join(__dirname, '..', 'docs', i.src)) && pngSize(i.src) === i.sizes, 'أيقونة ' + i.src + ' ' + i.sizes));
ok((man.icons || []).some(i => i.sizes === '192x192') && (man.icons || []).some(i => i.sizes === '512x512'), 'أيقونات 192 و512');
ok(/rel="manifest"/.test(html) && /serviceWorker\.register\('sw\.js'\)/.test(html), 'الصفحة تربط بيانات التثبيت وعامل الخدمة');
const sw = rd('docs/sw.js');
try { new vm.Script(sw); ok(true); } catch (e) { ok(false, 'sw.js: ' + e.message); }
ok(/addEventListener\('fetch'/.test(sw) && /origin !== self\.location\.origin\) return/.test(sw), 'عامل الخدمة لا يخزّن طلبات الخادم');
try { JSON.parse(rd('apps-script/appsscript.json')); ok(true); } catch (e) { ok(false, 'appsscript.json: ' + e.message); }

console.log(`\nالواجهة: ${pass} نجح، ${fail} فشل`);
process.exit(fail ? 1 : 0);
