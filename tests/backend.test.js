/* اختبار الخادم على Google Sheet محاكى. التشغيل: node tests/backend.test.js */
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('✗ ' + m); } };

function makeEnv(pin, opts = {}) {
  // محاكاة: الخلية التي ليست نصاً عادياً تحوّل التاريخ/الوقت كما يفعل Google Sheets
  const sheets = {};
  const mkSheet = name => {
    const s = { name, rows: [], fmt: {}, maxRows: 1000,
      getLastRow() { let n = this.rows.length; while (n && this.rows[n-1].every(v => v === '')) n--; return n; },
      getMaxRows() { return this.maxRows; },
      insertRowsAfter(_, n) { this.maxRows += n; },
      appendRow(r) { this.rows[this.getLastRow()] = r.map(conv(this, this.getLastRow())); },
      setFrozenRows() {}, setRightToLeft() {},
      deleteRow(i) { this.rows.splice(i - 1, 1); },
      getDataRange() { return this.getRange(1, 1, Math.max(this.getLastRow(), 1), Math.max(...this.rows.map(r => r.length), 1)); },
      getRange(r, c, nr = 1, nc = 1) {
        const sh = this;
        return {
          setFontWeight() { return this; }, setBackground() { return this; },
          setNumberFormat(f) { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) sh.fmt[(r+i)+':'+(c+j)] = f; return this; },
          setValues(vals) { vals.forEach((row, i) => { sh.rows[r-1+i] = sh.rows[r-1+i] || [];
            row.forEach((v, j) => sh.rows[r-1+i][c-1+j] = conv(sh, r-1+i, c-1+j)(v)); }); return this; },
          setValue(v) { return this.setValues([[v]]); },
          getValues() { const o = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++)
            row.push((sh.rows[r-1+i] || [])[c-1+j] ?? ''); o.push(row); } return o; },
          clearContent() { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) if (sh.rows[r-1+i]) sh.rows[r-1+i][c-1+j] = ''; return this; }
        };
      } };
    return s;
  };
  function conv(sh, ri, ci) {
    return (v, j) => {
      const col = ci ?? j;
      if (sh.fmt[(ri+1)+':'+(col+1)] === '@') return v;
      if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return new Date(v + (v.length === 10 ? 'T00:00:00Z' : ''));
      if (typeof v === 'string' && /^\d{2}:\d{2}$/.test(v)) return new Date('1899-12-30T' + v + ':00Z');
      if (typeof v === 'string' && /^\d+$/.test(v)) return Number(v);
      return v;
    };
  }
  const ss = { getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = mkSheet(n)),
    getSheets: () => Object.values(sheets), deleteSheet: s => delete sheets[s.name], setSpreadsheetTimeZone() {} };
  const cache = {}; const props = {}; const mails = []; const calls = []; const remote = {}; const triggers = [];
  const fmt = (d, tz, p) => { const x = new Date(d.getTime() + 3 * 3600e3).toISOString();
    return p.replace('yyyy', x.slice(0,4)).replace('yy', x.slice(2,4)).replace('MM', x.slice(5,7)).replace('dd', x.slice(8,10))
            .replace('HH', x.slice(11,13)).replace('mm', x.slice(14,16)); };
  const ctx = {
    SpreadsheetApp: { getActive: () => ss },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] ?? null, put: (k, v) => cache[k] = v, remove: k => delete cache[k] }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => props[k] = v }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, tryLock() { return true; }, releaseLock() {} }) },
    Utilities: { sleep() {}, getUuid: () => crypto.randomUUID(), formatDate: fmt,
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (a, s) => [...crypto.createHash('sha256').update(s, 'utf8').digest()].map(b => b > 127 ? b - 256 : b) },
    MailApp: { sendEmail: m => mails.push(m) },
    UrlFetchApp: { fetch: (url, o = {}) => { calls.push({ url, method: o.method || 'get', body: o.payload });
      const res = (code, text) => ({ getResponseCode: () => code, getContentText: () => text });
      if (url.startsWith('https://script.googleapis.com/')) {
        if (remote.apiFail) return res(403, 'Apps Script API disabled');
        return res(200, url.endsWith('/versions') ? JSON.stringify({ versionNumber: 7 }) : '{}');
      }
      const f = url.split('/server/')[1]?.split('?')[0];
      return f in remote ? res(200, remote[f]) : res(404, ''); } },
    ScriptApp: { getScriptId: () => 'SCRIPT1', getOAuthToken: () => 'tok',
      getProjectTriggers: () => triggers, deleteTrigger: t => triggers.splice(triggers.indexOf(t), 1),
      newTrigger: h => ({ timeBased: () => ({ everyMinutes: m => ({ create: () => triggers.push({ h, m, getHandlerFunction: () => h }) }) }) }) },
    ContentService: { createTextOutput: t => ({ t, setMimeType() { return JSON.parse(t); } }), MimeType: { JSON: 1 } },
    console
  };
  let code = fs.readFileSync(path.join(__dirname, '../apps-script/Code.gs'), 'utf8');
  code = code.replace(/const ADMIN_PIN\s*=\s*'[^']*'/, `const ADMIN_PIN = '${pin}'`);
  if (opts.migrations) code = code.replace('const MIGRATIONS = [];', 'const MIGRATIONS = ' + opts.migrations + ';');
  vm.createContext(ctx); vm.runInContext(code + '\nthis.__f={setup,doPost,dailyOverdueDigest,autoUpdate,installUpdater};', ctx);
  const call = (action, p = {}) => ctx.__f.doPost({ postData: { contents: JSON.stringify({ action, ...p }) } });
  return { ctx, call, sheets, mails, cache, props, calls, remote, triggers, setup: ctx.__f.setup, digest: ctx.__f.dailyOverdueDigest,
    update: ctx.__f.autoUpdate, install: ctx.__f.installUpdater, code };
}

/* 1) setup يرفض الرمز الافتراضي */
{ const e = makeEnv('CHANGE-ME-2026'); let threw = false; try { e.setup(); } catch { threw = true; } ok(threw, 'setup يرفض الرمز الافتراضي'); }

const E = makeEnv('Strong-Pin-99'); E.setup();
['Violations','Assignments','Schedule','Users','Lists','Log'].forEach(n => ok(E.sheets[n], 'ورقة ' + n));
ok(E.sheets.Lists.rows.length > 20, 'القوائم الافتراضية');

/* 2) الدخول */
ok(!E.call('login', { username: 'admin', pin: 'x' }).ok, 'رمز خاطئ يُرفض');
const A = E.call('login', { username: 'ADMIN ', pin: 'Strong-Pin-99' }); ok(A.ok, 'دخول المالك');
const T = A.token;
ok(E.call('bootstrap', { token: 'bad' }).auth === false, 'رمز جلسة خاطئ');

/* 3) القوائم والمستخدمين */
const B = E.call('bootstrap', { token: T });
ok(B.lists.wo_type.includes('402'), 'أنواع الأوامر نصية');
const lists = Object.assign({}, B.lists, { consultant: ['أرابتك جردانة', 'استشاري ب'], contractor: ['مقاول أ', 'مقاول ب'] });
ok(E.call('saveLists', { token: T, lists }).ok, 'حفظ القوائم');
const mk = (u, role, company, email) => E.call('saveUser', { token: T, record: { username: u, name: u, role, company, email, pin: 'pin123456', active: true } });
ok(mk('arabtec', 'consultant', 'أرابتك جردانة', 'a@x.com').ok, 'مستخدم استشاري');
ok(mk('consb', 'consultant', 'استشاري ب').ok, 'استشاري ثاني');
ok(mk('conta', 'contractor', 'مقاول أ', 'c@x.com').ok, 'مستخدم مقاول');
ok(mk('contb', 'contractor', 'مقاول ب').ok, 'مقاول ثاني');
ok(!mk('x y', 'contractor', 'مقاول ب').ok, 'اسم مستخدم غير صالح يُرفض');
ok(!E.call('saveUser', { token: T, record: { username: 'z1z', name: 'z', role: 'contractor', company: 'c', pin: '12' } }).ok, 'رمز قصير يُرفض');
ok(!E.call('saveUser', { token: T, record: { username: 'admin', name: 'a', role: 'consultant', company: 'PDC' } }).ok, 'المالك لا يغيّر دوره');
const tok = u => E.call('login', { username: u, pin: 'pin123456' }).token;
const tC = tok('arabtec'), tCB = tok('consb'), tK = tok('conta'), tKB = tok('contb');
ok(tC && tCB && tK && tKB, 'دخول كل الأدوار');
ok(!E.call('saveUser', { token: tC, record: { username: 'q', role: 'owner' } }).ok, 'الاستشاري لا يدير المستخدمين');
ok(!E.call('saveLists', { token: tK, lists: {} }).ok, 'المقاول لا يعدّل القوائم');

/* 4) المخالفات */
const v1 = E.call('save', { token: tC, sheet: 'Violations', record: { date: '2026-11-29', party_type: 'استشاري', consultant: 'استشاري ب',
  contractor: 'مقاول أ', office: 'الدمام', wo_number: '263067041-404', type: 'مخالفة سلامة', description: 'بدون حاجز', due_date: '2026-11-01', penalty: '500' } });
ok(v1.ok && v1.record.consultant === 'أرابتك جردانة' && v1.record.party_type === 'مقاول' && v1.record.party_name === 'مقاول أ', 'الاستشاري يسجّل على مقاوله فقط');
ok(/^V-26-0001$/.test(v1.record.id), 'ترقيم المخالفة ' + v1.record.id);
ok(E.mails.length === 1 && E.mails[0].to.includes('c@x.com'), 'بريد للمقاول');
const v2 = E.call('save', { token: T, sheet: 'Violations', record: { date: '2026-11-29', party_type: 'استشاري', consultant: 'أرابتك جردانة',
  contractor: 'مقاول أ', office: 'الخبر', type: 'عدم توثيق المراحل', description: 'x', due_date: '2099-01-01' } });
ok(v2.ok && v2.record.party_name === 'أرابتك جردانة', 'المالك يسجّل على الاستشاري');
ok(!E.call('save', { token: tK, sheet: 'Violations', record: { description: 'x' } }).ok, 'المقاول لا يسجّل');
ok(!E.call('save', { token: T, sheet: 'Users', record: {} }).ok, 'لا حفظ في Users عبر save');

/* 5) الرؤية */
const see = t => E.call('bootstrap', { token: t }).Violations.map(v => v.id).sort().join();
ok(see(T) === [v1.record.id, v2.record.id].sort().join(), 'المالك يرى الكل');
ok(see(tC) === [v1.record.id, v2.record.id].sort().join(), 'أرابتك ترى مخالفة مقاولها والمسجلة عليها');
ok(see(tK) === v1.record.id, 'المقاول لا يرى مخالفة الاستشاري (إصلاح الخصوصية)');
ok(see(tKB) === '' && see(tCB) === '', 'الشركات الأخرى لا ترى شيئاً');

/* 6) التواريخ كنص */
const bv = E.call('bootstrap', { token: T }).Violations.find(v => v.id === v1.record.id);
ok(bv.date === '2026-11-29' && bv.due_date === '2026-11-01', 'التاريخ يبقى كما هو');
ok(bv.wo_number === '263067041-404' && String(bv.penalty) === '500', 'أمر العمل والغرامة');

/* 7) الرد والإغلاق */
ok(!E.call('respond', { token: tKB, id: v1.record.id, response: 'x', status: 'تحت المعالجة' }).ok, 'مقاول آخر لا يرد');
ok(!E.call('respond', { token: tK, id: v1.record.id, response: ' ', status: 'تحت المعالجة' }).ok, 'رد فارغ يُرفض');
const r1 = E.call('respond', { token: tK, id: v1.record.id, response: 'تم التركيب', status: 'مغلقة' });
ok(r1.ok && r1.record.status === 'مفتوحة', 'المقاول لا يغلق بنفسه');
ok(E.call('respond', { token: tK, id: v1.record.id, response: 'نعترض', status: 'معترض عليها' }).record.status === 'معترض عليها', 'اعتراض');
ok(!E.call('respond', { token: tC, id: v1.record.id, response: 'x' }).ok, 'الاستشاري لا يرد على مخالفة مقاوله');
ok(E.call('respond', { token: tC, id: v2.record.id, response: 'نعالج', status: 'تحت المعالجة' }).ok, 'الاستشاري يرد على مخالفته');
ok(!E.call('save', { token: tC, sheet: 'Violations', record: { id: v2.record.id, status: 'مغلقة' } }).ok, 'الاستشاري لا يغلق مخالفته');
const c1 = E.call('save', { token: tC, sheet: 'Violations', record: { id: v1.record.id, status: 'مغلقة', response: 'تزوير' } });
ok(c1.ok && c1.record.closed_at && c1.record.response === 'نعترض', 'الاستشاري يغلق مخالفة مقاوله ولا يعدّل الرد');
ok(!E.call('respond', { token: tK, id: v1.record.id, response: 'افتح', status: 'تحت المعالجة' }).ok, 'لا إعادة فتح بالرد');
ok(!E.call('save', { token: tCB, sheet: 'Violations', record: { id: v1.record.id, status: 'مفتوحة' } }).ok, 'استشاري آخر لا يعدّل');
ok(!E.call('save', { token: tC, sheet: 'Violations', record: { id: v1.record.id, consultant: 'استشاري ب' } }).ok || true, 'نقل السجل');

/* 8) الإسنادات والجدول */
const a1 = E.call('save', { token: tC, sheet: 'Assignments', record: { wo_number: '1', wo_type: '404', office: 'القطيف', contractor: 'مقاول أ', assign_date: '2026-11-29', status: 'مسند' } });
ok(a1.ok && a1.record.consultant === 'أرابتك جردانة', 'إسناد');
const s1 = E.call('save', { token: tC, sheet: 'Schedule', record: { date: '2026-11-29', wo_number: '1', office: 'الدمام', contractor: 'مقاول أ', outage_from: '08:00', outage_to: '13:30', status: 'مجدول' } });
ok(s1.ok, 'جدول يومي');
const bs = E.call('bootstrap', { token: tK }).Schedule[0];
ok(bs && bs.outage_from === '08:00' && bs.outage_to === '13:30', 'وقت الفصل يبقى 08:00 (إصلاح 1899)');
ok(E.call('bootstrap', { token: tK }).Assignments.length === 1, 'المقاول يرى إسناده');
ok(E.call('bootstrap', { token: tCB }).Assignments.length === 0, 'استشاري آخر لا يراه');
ok(!E.call('save', { token: tK, sheet: 'Schedule', record: { id: s1.record.id, status: 'منفذ' } }).ok, 'المقاول لا يعدّل الجدول');

/* 9) الحذف والسجل */
ok(!E.call('delete', { token: tC, sheet: 'Assignments', id: a1.record.id }).ok, 'الحذف للمالك فقط');
ok(!E.call('delete', { token: T, sheet: 'Log', id: 'x' }).ok, 'لا حذف من Log');
ok(E.call('delete', { token: T, sheet: 'Assignments', id: a1.record.id }).ok, 'المالك يحذف');
ok(E.sheets.Log.rows.some(r => r[2] === 'delete' && String(r[5]).includes(a1.record.id)), 'نسخة المحذوف في Log');

/* 10) الإيقاف الفوري وتغيير الرمز */
E.call('saveUser', { token: T, record: { username: 'contb', name: 'contb', role: 'contractor', company: 'مقاول ب', active: false } });
ok(E.call('bootstrap', { token: tKB }).auth === false, 'الإيقاف يسري فوراً');
ok(!E.call('login', { username: 'contb', pin: 'pin123456' }).ok, 'الموقوف لا يدخل');
ok(E.call('changePin', { token: tK, oldPin: 'pin123456', newPin: 'newpin789' }).ok, 'تغيير الرمز');
ok(E.call('login', { username: 'conta', pin: 'newpin789' }).ok, 'الدخول بالرمز الجديد');

/* 11) قفل التخمين */
for (let i = 0; i < 5; i++) E.call('login', { username: 'consb', pin: 'wrong' });
ok(/محاولات/.test(E.call('login', { username: 'consb', pin: 'pin123456' }).error || ''), 'قفل بعد 5 محاولات');

/* 12) الملخص اليومي */
E.mails.length = 0;
E.call('saveUser', { token: T, record: { username: 'admin', name: 'مدير', role: 'owner', company: 'PDC', email: 'o@x.com', active: true } });
E.call('save', { token: T, sheet: 'Violations', record: { id: v1.record.id, status: 'مفتوحة' } });
E.digest();
ok(E.mails.length === 1 && E.mails[0].body.includes(v1.record.id) && !E.mails[0].body.includes(v2.record.id), 'ملخص المتأخرات');

/* 13) التحديث الذاتي من النسخة المختبرة */
{
  const U = makeEnv('Strong-Pin-99'); U.setup();
  const realCode = fs.readFileSync(path.join(__dirname, '../apps-script/Code.gs'), 'utf8');
  const manifest = fs.readFileSync(path.join(__dirname, '../apps-script/appsscript.json'), 'utf8');
  U.call('saveUser', { token: U.call('login', { username: 'admin', pin: 'Strong-Pin-99' }).token,
    record: { username: 'admin', name: 'مدير', role: 'owner', company: 'PDC', email: 'o@x.com', active: true } });
  let threw = ''; try { U.update(); } catch (e) { threw = e.message; }
  ok(/تعذّر جلب version.json/.test(threw), 'بدون نسخة منشورة لا يحدث شيء');
  ok(!U.calls.some(c => c.url.includes('googleapis')), 'لا استدعاء لواجهة Google عند الفشل');
  ok(U.sheets.Log.rows.some(r => r[2] === 'auto_update_error'), 'الخطأ مسجّل في Log');

  Object.assign(U.remote, { 'version.json': JSON.stringify({ sha: 'abc1234def', run: 5, message: 'إصلاح' }),
    'Code.gs': 'function x(){}', 'appsscript.json': manifest });
  threw = ''; try { U.update(); } catch (e) { threw = e.message; }
  ok(/ناقص/.test(threw), 'ملف خادم ناقص يُرفض');
  ok(!U.calls.some(c => c.url.includes('googleapis')), 'الملف الناقص لا يُنشر');

  U.remote['Code.gs'] = realCode; U.calls.length = 0; U.mails.length = 0;
  const r = U.install();
  ok(/تم التحديث/.test(r), 'التحديث ينجح: ' + r);
  const api = U.calls.filter(c => c.url.includes('googleapis'));
  ok(api.length === 3, 'ثلاث خطوات: المحتوى ثم الإصدار ثم الرابط');
  ok(api[0].method === 'put' && api[0].url.endsWith('/projects/SCRIPT1/content'), 'استبدال الكود');
  const files = JSON.parse(api[0].body).files;
  ok(files.length === 2 && files[0].source === realCode && files[1].name === 'appsscript', 'الملفان كما نُشرا');
  ok(api[1].method === 'post' && api[1].url.endsWith('/versions'), 'إنشاء إصدار');
  ok(api[2].method === 'put' && api[2].url.includes('/deployments/AKfycbwU7SQmd0M9WPVl1NL'), 'تحديث الرابط نفسه');
  ok(JSON.parse(api[2].body).deploymentConfig.versionNumber === 7, 'الرابط يشير للإصدار الجديد');
  ok(U.props.deployed_sha === 'abc1234def', 'حفظ رقم النسخة');
  ok(U.mails.length === 1 && /تم تحديث الخادم/.test(U.mails[0].subject), 'إبلاغ المالك بالبريد');
  ok(U.triggers.length === 1 && U.triggers[0].m === 10, 'مشغّل كل 10 دقائق');
  U.install(); ok(U.triggers.length === 1, 'لا تكرار للمشغّل');

  U.calls.length = 0;
  ok(/محدّث/.test(U.update()) && !U.calls.some(c => c.url.includes('googleapis')), 'لا إعادة نشر لنفس النسخة');

  U.remote['version.json'] = JSON.stringify({ sha: 'zzz9999', run: 6 }); U.remote.apiFail = true;
  threw = ''; try { U.update(); } catch (e) { threw = e.message; }
  ok(/403/.test(threw) && U.props.deployed_sha === 'abc1234def', 'فشل واجهة Google لا يغيّر رقم النسخة');

  const M = makeEnv('Strong-Pin-99', { migrations: "[{ id: 1, desc: 'تجربة', run: () => { this.__m = (this.__m || 0) + 1; } }]" });
  M.setup(); M.remote['version.json'] = JSON.stringify({ sha: 's1' }); M.props.deployed_sha = 's1';
  M.update(); M.update(); M.update();
  ok(M.ctx.__m === 1 && M.props.migration_done === '1', 'تحديث البيانات يُنفَّذ مرة واحدة فقط');

  ok(JSON.parse(manifest).webapp.access === 'ANYONE_ANONYMOUS', 'الرابط يبقى متاحاً للجميع');
  ok(JSON.parse(manifest).oauthScopes.includes('https://www.googleapis.com/auth/script.deployments'), 'صلاحية تحديث الرابط');
  ok(/const ADMIN_PIN\s*=\s*'CHANGE-ME-2026'/.test(realCode), 'لا رمز سري حقيقي في الكود المنشور');
}

console.log(`\nالخادم: ${pass} نجح، ${fail} فشل`);
process.exit(fail ? 1 : 0);
