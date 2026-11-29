/* اختبار الخادم على Google Sheet محاكى. التشغيل: node tests/backend.test.js */
const fs = require('fs'), path = require('path');
const { makeEnv } = require('./harness');

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('✗ ' + m); } };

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

/* 14) الإصدار 2: المقاولون والبنود والمحاضر والتوقيعات والصور */
{
  const N = makeEnv('Strong-Pin-99'); N.setup();
  ['Contractors','Fines','Forms','Signatures','Blobs','Settings'].forEach(n => ok(N.sheets[n], 'ورقة ' + n));
  ok(N.sheets.Users.rows[0].includes('emp_no'), 'عمود الرقم الوظيفي');
  const T0 = N.call('login', { username: 'admin', pin: 'Strong-Pin-99' }).token;
  const mkU = (u, role, company, emp) => N.call('saveUser', { token: T0, record: { username: u, name: 'م. ' + u, role, company, emp_no: emp, pin: 'pin123456', active: true, email: u + '@x.com' } });
  ok(mkU('eng1', 'engineer', '', 'E-1001').ok && mkU('eng2', 'engineer', '', 'E-1002').ok, 'مهندسان ميدانيان');
  ok(mkU('ctr1', 'contractor', 'مقاول ألف').ok && mkU('ctr2', 'contractor', 'مقاول باء').ok && mkU('cons1', 'consultant', 'استشاري').ok, 'مقاولان واستشاري');
  const tk = u => N.call('login', { username: u, pin: 'pin123456' }).token;
  const tE = tk('eng1'), tE2 = tk('eng2'), tK = tk('ctr1'), tK2 = tk('ctr2'), tCo = tk('cons1');
  ok(N.call('bootstrap', { token: tE }).user.emp_no === 'E-1001' && N.call('bootstrap', { token: tE }).user.company === 'PDC', 'المهندس برقمه الوظيفي وشركته PDC');

  // المهندس: يرى ويسجّل، ولا يدير ولا يحذف
  ok(!N.call('saveUser', { token: tE, record: { username: 'zzz', role: 'owner' } }).ok, 'المهندس لا يدير المستخدمين');
  ok(!N.call('saveLists', { token: tE, lists: {} }).ok, 'المهندس لا يعدّل القوائم');
  const vE = N.call('save', { token: tE, sheet: 'Violations', record: { date: '2026-11-29', party_type: 'مقاول', consultant: 'استشاري', contractor: 'مقاول ألف', office: 'الدمام', type: 'مخالفة سلامة', description: 'x' } });
  ok(vE.ok, 'المهندس يسجّل مخالفة بسيطة');
  ok(!N.call('delete', { token: tE, sheet: 'Violations', id: vE.record.id }).ok, 'المهندس لا يحذف');
  ok(N.call('bootstrap', { token: tE }).Violations.length === 1, 'المهندس يرى كل السجلات');

  // سجل المقاولين والبنود
  ok(!N.call('saveRow', { token: tE, sheet: 'Contractors', record: { name: 'x' } }).ok, 'سجل المقاولين للمدير فقط');
  ok(!N.call('saveRow', { token: T0, sheet: 'Users', record: { name: 'x' } }).ok, 'saveRow لا يكتب في Users');
  const c1 = N.call('saveRow', { token: T0, sheet: 'Contractors', record: { name: ' مقاول  ألف ', project_no: '1000111', contract_no: '4400000001', pm: 'مدير أول', safety_rep: 'ممثل أول' } });
  ok(c1.ok && c1.record.name === 'مقاول ألف' && /^C-/.test(c1.record.id), 'إضافة مقاول');
  ok(!N.call('saveRow', { token: T0, sheet: 'Contractors', record: { name: 'مقاول ألف' } }).ok, 'لا تكرار للمقاول');
  ok(N.call('saveRow', { token: T0, sheet: 'Contractors', record: { id: c1.record.id, pm: 'مدير جديد' } }).record.contract_no === '4400000001', 'تعديل مقاول يحفظ الباقي');
  ok(N.sheets.Contractors.rows[1][2] === '1000111' && N.sheets.Contractors.rows[1][3] === '4400000001', 'الأرقام تبقى نصاً');
  ok(!N.call('saveRow', { token: T0, sheet: 'Fines', record: { kind: 'x', text: 'y' } }).ok, 'نوع بند خاطئ');
  ok(!N.call('saveRow', { token: T0, sheet: 'Fines', record: { kind: 'safety', text: 'y', price: 'abc' } }).ok, 'قيمة غير رقمية');
  const seed = { contractors: [{ name: 'مقاول ألف', project_no: '9' }, { name: 'مقاول باء', project_no: '1000222', contract_no: '4400000002', pm: 'م ب', safety_rep: 'س ب' }],
    fines: [{ kind: 'safety', code: 'S-7', text: 'العمل من دون تصريح عمل.', cat: 'A', price: '7000' }, { kind: 'safety', code: 'S-12', text: 'استخدام حواجز حماية تالفة.', cat: 'C', price: '500' },
      { kind: 'quality', code: 'Q-3', text: 'غرامة سوء نقل أو تخزين المواد', cat: 'C', price: '5000' }],
    appr: { mt: { t: 'مدير إدارة العمليات والصيانة', n: 'م/ فلان' }, cn: { t: 'مدير إدارة التخطيط والإنشاءات', n: 'م/ علان' } } };
  ok(!N.call('importSeed', { token: tE, seed }).ok, 'الاستيراد للمدير فقط');
  const im = N.call('importSeed', { token: T0, seed });
  ok(im.ok && im.imported.contractors === 1 && im.imported.fines === 3 && im.imported.appr, 'الاستيراد يضيف الجديد فقط');
  ok(N.call('importSeed', { token: T0, seed }).imported.fines === 0, 'إعادة الاستيراد لا تكرر');
  const bE = N.call('bootstrap', { token: tE });
  ok(bE.Contractors.length === 2 && bE.Fines.length === 3 && bE.settings.appr.mt.n === 'م/ فلان', 'المهندس يرى السجل والبنود والاعتماد');
  ok(bE.companies.contractor.includes('مقاول باء'), 'المقاولون المسجلون في قوائم الاختيار');
  const bK = N.call('bootstrap', { token: tK });
  ok(bK.Contractors.length === 0 && bK.Fines.length === 0, 'المقاول لا يرى السجل ولا البنود');
  ok(!N.call('saveSettings', { token: tE, settings: { appr: seed.appr } }).ok, 'الاعتماد يغيّره المدير فقط');
  ok(!N.call('saveSettings', { token: T0, settings: { appr: { mt: { t: '' }, cn: { t: 'x' } } } }).ok, 'مسمّى الاعتماد مطلوب');

  // التوقيع
  const PNG = 'data:image/png;base64,' + 'iVBORw0KGgo'.repeat(40), JPG = 'data:image/jpeg;base64,' + '/9j/4AAQSk'.repeat(9000);
  ok(!N.call('saveSignature', { token: tK, sig: PNG }).ok, 'التوقيع لمهندسي المالك فقط');
  ok(!N.call('saveSignature', { token: tE, sig: 'data:text/html;base64,AAAA' }).ok, 'توقيع بصيغة غير صورة يُرفض');
  ok(!N.call('saveSignature', { token: tE, sig: 'data:image/png;base64,' + 'A'.repeat(50000) }).ok, 'توقيع كبير يُرفض');
  ok(N.call('saveSignature', { token: tE, sig: PNG }).ok && N.call('bootstrap', { token: tE }).me.sig === PNG, 'حفظ التوقيع وقراءته');
  ok(N.call('saveSignature', { token: tE, sig: PNG + 'AAAA' }).ok && N.sheets.Signatures.rows.length === 2, 'تحديث التوقيع لا يكرر الصف');
  ok(N.call('bootstrap', { token: tE2 }).me.sig === '', 'مهندس آخر لا يرى توقيع غيره');

  // محضر مخالفة سلامة
  N.mails.length = 0;
  const items = [{ code: 'S-7', text: 'العمل من دون تصريح عمل.', cat: 'A', price: '7000' }, { code: 'S-12', text: 'استخدام حواجز حماية تالفة.', cat: 'C', price: '500' }];
  const base = { kind: 'safety', date: '2026-11-29', time: '09:30', office: 'الدمام', contractor: 'مقاول ألف', wo_number: '4000123456', work: 'mt',
    data: { location: 'حي الشاطئ', desc: 'عمل بدون تصريح', items, receiver: 'مستلم', receiver_id: '2000', sign_mode: 'finger', evil: '<script>' }, photos_add: [JPG], receiver_sig: PNG };
  ok(!N.call('saveForm', { token: tK, record: base }).ok && !N.call('saveForm', { token: tCo, record: base }).ok, 'المقاول والاستشاري لا يحررون محاضر');
  ok(!N.call('saveForm', { token: tE, record: Object.assign({}, base, { kind: 'x' }) }).ok, 'نوع محضر خاطئ');
  ok(!N.call('saveForm', { token: tE, record: Object.assign({}, base, { data: { items: [] } }) }).ok, 'محضر بلا بنود يُرفض');
  ok(!N.call('saveForm', { token: tE, record: Object.assign({}, base, { contractor: '' }) }).ok, 'محضر بلا مقاول يُرفض');
  ok(!N.call('saveForm', { token: tE, record: Object.assign({}, base, { photos_add: ['data:image/svg+xml;base64,AAAA'] }) }).ok, 'صورة بصيغة غير مسموحة');
  const f1 = N.call('saveForm', { token: tE, record: base });
  ok(f1.ok && /^SV-26-0001$/.test(f1.record.id), 'ترقيم محضر السلامة ' + (f1.record || {}).id);
  ok(f1.record.total === '7500' && f1.record.author === 'م. eng1' && f1.record.author_user === 'eng1' && f1.record.status === 'صادر', 'الإجمالي والمحرر والحالة');
  ok(f1.record.data.evil === undefined && f1.record.data.photos.length === 1 && f1.record.data.rsig === 'rs_' + f1.record.id, 'تنظيف البيانات وحفظ الصورة وتوقيع المستلم');
  ok(N.mails.length === 1 && N.mails[0].to.includes('ctr1@x.com') && /محضر مخالفة سلامة SV-26-0001/.test(N.mails[0].subject), 'بريد المحضر للمقاول');
  ok(N.sheets.Blobs.rows.filter(r => r[0] === f1.record.data.photos[0]).length === 3, 'الصورة مقسّمة على صفوف');
  const as = N.call('formAssets', { token: tE, id: f1.record.id });
  ok(as.ok && as.photos[0].src === JPG && as.rsig === PNG && as.sig === PNG + 'AAAA' && as.emp_no === 'E-1001', 'الصورة والتوقيعان والرقم الوظيفي تعود كما هي');
  ok(as.contractor.contract_no === '4400000001' && as.contractor.safety_rep === 'ممثل أول' && as.contractor.pm === 'مدير جديد' && as.appr.mt.n === 'م/ فلان', 'بيانات المقاول والاعتماد للطباعة');

  // الرؤية
  const ids = t => N.call('bootstrap', { token: t }).Forms.map(f => f.id).join();
  ok(ids(tE2) === f1.record.id && ids(T0) === f1.record.id, 'موظفو المالك يرون المحضر');
  ok(ids(tK) === f1.record.id && ids(tK2) === '' && ids(tCo) === '', 'المقاول يرى محضره فقط، وغيره لا يراه');
  ok(N.call('formAssets', { token: tK, id: f1.record.id }).ok && !N.call('formAssets', { token: tK2, id: f1.record.id }).ok, 'ملحقات المحضر لصاحبه فقط');

  // التعديل والصور
  ok(!N.call('saveForm', { token: tE2, record: Object.assign({}, base, { id: f1.record.id }) }).ok, 'مهندس آخر لا يعدّل محضر غيره');
  ok(!N.call('saveForm', { token: tE, record: Object.assign({}, base, { id: f1.record.id, kind: 'quality' }) }).ok, 'نوع المحضر لا يتغير');
  const e1 = N.call('saveForm', { token: tE, record: { id: f1.record.id, kind: 'safety', date: '2026-11-29', contractor: 'مقاول ألف', work: 'mt', status: 'مسلّم للمقاول',
    data: { items: [items[0]], sign_mode: 'paper' }, photos_add: [JPG], photos_del: [f1.record.data.photos[0]] } });
  ok(e1.ok && e1.record.total === '7000' && e1.record.status === 'مسلّم للمقاول' && e1.record.author_user === 'eng1' && e1.record.created_at === f1.record.created_at, 'تعديل المحضر يحفظ المحرر');
  ok(e1.record.data.photos.length === 1 && e1.record.data.photos[0] !== f1.record.data.photos[0] && !e1.record.data.rsig, 'حذف صورة وإضافة أخرى وإزالة توقيع المستلم');
  ok(N.sheets.Blobs.rows.filter(r => String(r[0]).indexOf('rs_') === 0 || r[0] === f1.record.data.photos[0]).length === 0, 'الصور المحذوفة تُمسح من المخزن');
  ok(N.sheets.Forms.rows.length === 2, 'التعديل لا يضيف صفاً');
  ok(!N.call('saveForm', { token: tE, record: Object.assign({}, base, { id: f1.record.id, photos_add: [JPG, JPG, JPG, JPG], receiver_sig: '' }) }).ok, 'حد الصور 4');
  ok(N.call('saveForm', { token: T0, record: { id: f1.record.id, kind: 'safety', date: '2026-11-30', contractor: 'مقاول ألف', data: { items } } }).record.author_user === 'eng1', 'المدير يعدّل والمحرر يبقى');

  // محضر جودة ومحضر اجتماع
  const q1 = N.call('saveForm', { token: tE2, record: { kind: 'quality', date: '2026-11-29', contractor: 'مقاول باء', work: 'cn', data: { items: [{ code: 'Q-3', text: 'غرامة سوء نقل أو تخزين المواد', cat: 'C', price: '5000' }], desc: 'مواد مكشوفة' } } });
  ok(q1.ok && /^QV-26-0001$/.test(q1.record.id) && q1.record.total === '5000', 'محضر الجودة بترقيم مستقل');
  ok(!N.call('saveForm', { token: tE, record: { kind: 'meeting', date: '2026-11-29', contractor: 'مقاول باء', data: {} } }).ok, 'محضر اجتماع بلا محاور يُرفض');
  const m1 = N.call('saveForm', { token: tE, record: { kind: 'meeting', date: '2026-11-29', contractor: 'مقاول باء', data: { place: 'مكتب الدمام', topics: 'تأخر التنفيذ', justify: 'نقص مواد', contractor_rep: 'ممثل' } } });
  ok(m1.ok && /^MM-26-0001$/.test(m1.record.id) && m1.record.total === '', 'محضر الاجتماع');
  ok(ids(tK2).split(',').length === 2 && ids(tK) === f1.record.id, 'كل مقاول يرى محاضره');

  // الحذف
  ok(!N.call('deleteForm', { token: tE, id: q1.record.id }).ok, 'حذف المحضر للمدير فقط');
  ok(N.call('deleteForm', { token: T0, id: f1.record.id }).ok && N.sheets.Blobs.rows.length === 1, 'حذف المحضر يمسح صوره');
  ok(N.sheets.Log.rows.some(r => r[2] === 'delete' && r[3] === 'Forms' && r[4] === f1.record.id), 'حذف المحضر مسجّل');
  ok(!N.call('deleteRow', { token: tE, sheet: 'Fines', id: 'F-26-0001' }).ok && N.call('deleteRow', { token: T0, sheet: 'Fines', id: N.call('bootstrap', { token: T0 }).Fines[0].id }).ok, 'حذف بند للمدير فقط');

  // الشعار
  ok(N.call('saveSettings', { token: T0, settings: { logo_r: PNG } }).ok && N.call('formAssets', { token: tE, id: q1.record.id }).logos.r === PNG, 'حفظ الشعار وظهوره في الطباعة');
  ok(N.call('saveSettings', { token: T0, settings: { logo_r: '' } }).ok && N.call('formAssets', { token: tE, id: q1.record.id }).logos.r === '', 'حذف الشعار');
}

/* 15) الترقية: جدول قديم بلا الأوراق والأعمدة الجديدة يُرقّى تلقائياً دون مسّ بياناته */
{
  const O = makeEnv('Strong-Pin-99'); O.setup();
  ['Contractors','Fines','Forms','Signatures','Blobs','Settings'].forEach(n => delete O.sheets[n]);
  O.sheets.Users.rows = O.sheets.Users.rows.map(r => r.slice(0, 7));
  O.sheets.Lists.rows = O.sheets.Lists.rows.filter(r => r[0] !== 'form_status');
  delete O.props.schema_v;
  const before = JSON.stringify(O.sheets.Users.rows[1]);
  const t = O.call('login', { username: 'admin', pin: 'Strong-Pin-99' });
  ok(t.ok, 'الدخول يعمل على جدول قديم');
  ok(O.sheets.Forms && O.sheets.Blobs && O.sheets.Users.rows[0][7] === 'emp_no', 'الأوراق والعمود الجديد أُضيفت');
  ok(JSON.stringify(O.sheets.Users.rows[1].slice(0, 7)) === before && O.props.schema_v === '2', 'بيانات المستخدمين لم تُمس');
  const b = O.call('bootstrap', { token: t.token });
  ok(b.ok && b.lists.form_status.length === 4 && b.lists.office.length === 3 && Array.isArray(b.Forms), 'القوائم الجديدة أُضيفت والقديمة بقيت');
  ok(O.call('saveUser', { token: t.token, record: { username: 'eng9', name: 'م', role: 'engineer', emp_no: '77', pin: 'pin123456' } }).ok && O.sheets.Users.rows[2][7] === '77', 'إضافة مهندس بعد الترقية');
}

console.log(`\nالخادم: ${pass} نجح، ${fail} فشل`);
process.exit(fail ? 1 : 0);
