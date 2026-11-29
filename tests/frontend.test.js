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
['login', 'loginForm', 'app', 'tabs', 'view', 'dlg', 'dlgForm', 'toast', 'whoName', 'btnPin', 'btnLogout', 'loginErr',
 'btnMenu', 'drawer', 'dnav', 'bnav', 'scrim', 'btnSig', 'dlg2', 'dlg2Body', 'prtv', 'prt', 'prtPrint', 'prtClose', 'whoRole']
  .forEach(id => ok(html.includes(`id="${id}"`), 'عنصر #' + id));
ok(html.indexOf('config.js') < html.indexOf('app.js'), 'config.js يُحمَّل قبل app.js');
ok(/dir="rtl"/.test(html) && /lang="ar"/.test(html), 'الصفحة عربية من اليمين');
['bootstrap', 'save', 'delete', 'respond', 'saveUser', 'saveLists', 'changePin', 'logout', 'login',
 'saveRow', 'deleteRow', 'saveForm', 'deleteForm', 'formAssets', 'saveSignature', 'saveSettings', 'importSeed']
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

/* الإصدار 2: الجوال أولاً، المحاضر، وخصوصية المستودع */
const css = rd('docs/style.css');
ok(/@media \(min-width:900px\)/.test(css) && !/@media \(max-width/.test(css), 'التصميم للجوال أولاً');
ok(/\.bnav\{/.test(css) && /\.drawer\{/.test(css) && /\.fab\{/.test(css) && /@media print/.test(css) && /size:A4/.test(css), 'شريط سفلي وقائمة جانبية وزر عائم وطباعة A4');
ok(/viewport-fit=cover/.test(html), 'الصفحة تراعي حواف الجوال');
ok(/font-size:16px/.test(css), 'حقول الإدخال 16px فلا يكبّر الجوال الصفحة');
ok(/inputmode=/.test(app) && /capture|accept="image\/\*"/.test(app), 'لوحة أرقام وكاميرا');
ok(!/[^.\w]confirm\(|[^.\w]alert\(/.test(app), 'لا نوافذ متصفح منبثقة');
for (const [name] of Object.entries(blocks)) ok(new RegExp(name + ': x =>').test(app), 'بطاقة جوال لقسم ' + name);
{ const fx = {}; vm.createContext(fx);
  vm.runInContext(gs.match(/const FORM_TEXT = \{[\s\S]*?\};/)[0].replace('const FORM_TEXT', 'this.FORM_TEXT'), fx);
  const ed = app.split('function editForm')[1].split('function pickItems')[0];
  const keys = [...ed.matchAll(/txt\('(\w+)'/g)].map(m => m[1]);
  ok(keys.length >= 12, 'حقول المحضر');
  keys.forEach(k => ok(fx.FORM_TEXT[k], 'حقل المحضر ' + k + ' يقبله الخادم'));
  [...app.split('const CT_FIELDS')[1].split('];')[0].matchAll(/\{ k:'(\w+)'/g)].forEach(m => ok(ctx.SHEETS.Contractors.includes(m[1]), 'حقل المقاول ' + m[1]));
  [...app.split('const fineFields')[1].split('];')[0].matchAll(/\{ k:'(\w+)'/g)].forEach(m => ok(ctx.SHEETS.Fines.includes(m[1]), 'حقل البند ' + m[1]));
  [...app.split('DEF.Forms =')[1].split('filters:')[0].matchAll(/\['(\w+)','/g)].map(m => m[1]).filter(k => !['kind_t', 'summary'].includes(k))
    .forEach(k => ok(ctx.SHEETS.Forms.includes(k), 'عمود المحضر ' + k));
}
['safety', 'quality', 'meeting'].forEach(k => ok(new RegExp(k + ": '").test(app) && new RegExp(k + ": '").test(gs), 'نوع المحضر ' + k + ' في الطرفين'));
ok(/نموذج محضر مخالفة سلامة/.test(app) && /Violation Report Number/.test(app) && /محضر إجتماع/.test(app) && /نموذج رصد مخالفة/.test(app), 'قوالب المحاضر الأربعة');
/* المستودع عام: لا بيانات حقيقية فيه (المقاولون والبنود والأسماء تُستورد إلى جدول المالك) */
const mani = JSON.parse(rd('apps-script/appsscript.json'));
ok(mani.oauthScopes.length === 6 && !mani.oauthScopes.some(s => /drive/.test(s)), 'لا صلاحيات Google جديدة');
const pub = [app, gs, html, css, rd('README.md')].join('\n');
ok(!/18-2-1|19-2[أ-ي]|ثالثا-\d/.test(pub), 'لا بنود عقد في المستودع');
ok(!/\b44\d{8}\b|\b05\d{8}\b/.test(pub), 'لا أرقام عقود أو جوالات في المستودع');
ok(!fs.existsSync(path.join(__dirname, '..', 'pdc-seed.json')) && !fs.existsSync(path.join(__dirname, '..', 'docs', 'pdc-seed.json')), 'ملف البيانات ليس في المستودع');
ok(/pdc-shell-v2/.test(sw), 'عامل الخدمة بإصدار جديد');

console.log(`\nالواجهة: ${pass} نجح، ${fail} فشل`);
process.exit(fail ? 1 : 0);
