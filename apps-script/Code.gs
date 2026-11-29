/**
 * نظام متابعة المخالفات والإسنادات والجدول اليومي – للمالك (PDC)
 * الخادم الخلفي: Google Apps Script + Google Sheet
 *
 * التركيب:
 * 1) من حساب المالك الجديد أنشئ Google Sheet فارغاً ← Extensions ← Apps Script
 * 2) الصق هذا الملف كاملاً في Code.gs
 * 3) عدّل ADMIN_USER و ADMIN_PIN أدناه، ثم شغّل الدالة setup() مرة واحدة
 * 4) Deploy ← New deployment ← Web app ← Execute as: Me ← Who has access: Anyone
 * 5) انسخ رابط /exec وضعه في ملف config.js في الواجهة (GitHub Pages)
 */

const ADMIN_USER = 'admin';
const ADMIN_PIN  = 'CHANGE-ME-2026';   // غيّره قبل تشغيل setup()
const SESSION_HOURS = 6;

/* ===================== النشر التلقائي للخادم =====================
 * الخادم يحدّث نفسه من النسخة المختبرة التي ينشرها GitHub بعد نجاح الاختبارات فقط.
 * لا مفاتيح سرية: يستخدم صلاحية حساب المالك نفسه.
 */
const UPDATE_BASE = 'https://pdcdmm-arch.github.io/pdc-tracker/server/';
const WEBAPP_DEPLOYMENT_ID = 'AKfycbwU7SQmd0M9WPVl1NL-KKrpNVNLlGmWU_PkS37l2JELx-TDYLbdlZEMwNCSOn3a4oQC';
const UPDATE_EVERY_MINUTES = 10;

/* تحديثات البيانات القائمة: كل بند يُنفَّذ مرة واحدة فقط بعد أول نشر يتضمنه، ولا يتكرر.
 * أضف بنداً جديداً في آخر القائمة برقم أكبر، ولا تعدّل بنداً نُفّذ سابقاً.
 * مثال: { id: 1, desc: 'وصف التصحيح', run: () => { ... } }
 */
const MIGRATIONS = [];

/* ===================== تعريف الجداول ===================== */
const SHEETS = {
  Violations: ['id','date','party_type','party_name','consultant','contractor','office','wo_number',
               'type','description','severity','penalty','due_date','status','response',
               'response_by','response_at','closed_at','created_by','created_at','updated_at'],
  Assignments:['id','wo_number','wo_type','office','contractor','consultant','assign_date',
               'due_date','status','notes','created_by','created_at','updated_at'],
  Schedule:   ['id','date','wo_number','wo_type','office','contractor','consultant','supervisor',
               'activity','outage_from','outage_to','status','reason','created_by','created_at','updated_at'],
  Users:      ['username','pin_hash','name','role','company','email','active'],
  Lists:      ['list','value'],
  Log:        ['at','user','action','sheet','id','details']
};

const DEFAULT_LISTS = {
  office: ['الدمام','القطيف','الخبر'],
  violation_type: [
    'عدم البدء في التنفيذ',
    'عدم جاهزية المقاول للعمل المجدول',
    'مخالفة سلامة',
    'ملاحظات جودة التنفيذ',
    'عدم توثيق المراحل',
    'تأخير في التنفيذ عن المدة المحددة',
    'تأخر إرسال النماذج / الأزبلت',
    'عدم الالتزام بالجدول اليومي',
    'العمل بدون تصريح',
    'عدم تواجد المهندس / المشرف بالموقع',
    'عدم إعادة الشيء لأصله (السفلتة/الردم)',
    'صرف أو تركيب معدات موقوفة'
  ],
  severity: ['منخفضة','متوسطة','عالية','حرجة'],
  violation_status: ['مفتوحة','تحت المعالجة','معترض عليها','مغلقة'],
  assignment_status: ['مسند','تم استلام الموقع','قيد التنفيذ','متوقف','منجز','ملغي'],
  schedule_status: ['مجدول','منفذ','لم ينفذ','مؤجل','ملغي'],
  wo_type: ['402','404','801','804','341','360'],
  consultant: ['أرابتك جردانة'],
  contractor: []
};

/* ===================== الإعداد الأولي ===================== */
function setup() {
  if (ADMIN_PIN === 'CHANGE-ME-2026' || String(ADMIN_PIN).length < 6)
    throw new Error('غيّر ADMIN_PIN في أول الملف إلى رمز قوي (6 خانات فأكثر) ثم شغّل setup مجدداً');
  const ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone('Asia/Riyadh');
  Object.keys(SHEETS).forEach(name => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.appendRow(SHEETS[name]);
      sh.setFrozenRows(1);
      sh.getRange(1, 1, 1, SHEETS[name].length).setFontWeight('bold').setBackground('#e8eef7');
      sh.setRightToLeft(true);
    }
    // نص عادي لكل الأعمدة: يمنع Google Sheets من تحويل التواريخ والأوقات والأرقام تلقائياً
    sh.getRange(1, 1, sh.getMaxRows(), SHEETS[name].length).setNumberFormat('@');
  });
  const lists = ss.getSheetByName('Lists');
  if (lists.getLastRow() === 1) {
    const rows = [];
    Object.keys(DEFAULT_LISTS).forEach(k => DEFAULT_LISTS[k].forEach(v => rows.push([k, v])));
    writeRows_(lists, 2, rows);
  }
  const users = ss.getSheetByName('Users');
  if (users.getLastRow() === 1) {
    appendText_(users, [ADMIN_USER, hash_(ADMIN_PIN), 'مدير النظام', 'owner', 'PDC', '', 'true']);
  }
  const def = ss.getSheetByName('Sheet1') || ss.getSheetByName('ورقة1');
  if (def && ss.getSheets().length > 1 && def.getLastRow() === 0) ss.deleteSheet(def);
  return 'تم الإعداد';
}

/* ===================== نقطة الدخول ===================== */
function doGet() {
  return json_({ ok: true, service: 'PDC tracker', time: new Date().toISOString() });
}

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents || '{}');
    const action = req.action;
    if (action === 'login') return json_(login_(req.username, req.pin));

    const user = session_(req.token);
    if (!user) return json_({ ok: false, error: 'انتهت الجلسة، سجّل الدخول مجدداً', auth: false });

    switch (action) {
      case 'bootstrap':   return json_(bootstrap_(user));
      case 'save':        return json_(save_(user, req.sheet, req.record));
      case 'delete':      return json_(delete_(user, req.sheet, req.id));
      case 'respond':     return json_(respond_(user, req.id, req.response, req.status));
      case 'saveUser':    return json_(saveUser_(user, req.record));
      case 'saveLists':   return json_(saveLists_(user, req.lists));
      case 'changePin':   return json_(changePin_(user, req.oldPin, req.newPin));
      case 'logout':      CacheService.getScriptCache().remove('s_' + req.token); return json_({ ok: true });
      default:            return json_({ ok: false, error: 'إجراء غير معروف' });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

/* ===================== الدخول والجلسات ===================== */
function login_(username, pin) {
  const uname = String(username || '').trim().toLowerCase();
  const cache = CacheService.getScriptCache(), failKey = 'f_' + uname;
  const fails = Number(cache.get(failKey) || 0);
  if (fails >= 5) return { ok: false, error: 'محاولات كثيرة خاطئة، حاول بعد 15 دقيقة' };
  const u = findUser_(uname);
  if (!u || !truthy_(u.active) || String(u.pin_hash) !== hash_(pin)) {
    cache.put(failKey, String(fails + 1), 900);
    Utilities.sleep(800);
    log_(uname, 'login_failed', '', '', '');
    return { ok: false, error: 'اسم المستخدم أو الرمز غير صحيح' };
  }
  cache.remove(failKey);
  const token = Utilities.getUuid();
  const user = userInfo_(u);
  cache.put('s_' + token, JSON.stringify({ username: u.username }), SESSION_HOURS * 3600);
  log_(u.username, 'login', '', '', '');
  return { ok: true, token, user };
}

function session_(token) {
  if (!token) return null;
  const c = CacheService.getScriptCache().get('s_' + token);
  if (!c) return null;
  // يُقرأ المستخدم من الورقة في كل طلب: الإيقاف أو تغيير الدور/الشركة يسري فوراً
  const u = findUser_(JSON.parse(c).username);
  return u && truthy_(u.active) ? userInfo_(u) : null;
}

function findUser_(username) {
  const n = String(username || '').trim().toLowerCase();
  return readAll_('Users').find(r => String(r.username).trim().toLowerCase() === n) || null;
}
function userInfo_(u) {
  return { username: String(u.username), name: String(u.name), role: String(u.role).trim(), company: String(u.company).trim() };
}

function changePin_(user, oldPin, newPin) {
  if (!newPin || String(newPin).length < 6) return { ok: false, error: 'الرمز الجديد 6 خانات على الأقل' };
  const sh = sheet_('Users');
  const data = sh.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]) === user.username) {
      if (String(data[i][1]) !== hash_(oldPin)) return { ok: false, error: 'الرمز الحالي غير صحيح' };
      sh.getRange(i + 1, 2).setNumberFormat('@').setValue(hash_(newPin));
      log_(user.username, 'change_pin', 'Users', user.username, '');
      return { ok: true };
    }
  }
  return { ok: false, error: 'المستخدم غير موجود' };
}

/* ===================== الصلاحيات =====================
 * owner      : يرى ويعدّل كل شيء، ويدير المستخدمين والقوائم
 * consultant : يرى سجلات شركته فقط، يسجّل مخالفات على مقاوليه، ويدير الإسنادات والجدول لشركته،
 *              ويرد فقط على المخالفات المسجلة عليه
 * contractor : يرى سجلاته فقط، ويرد على المخالفات المسجلة عليه
 */
function canSee_(user, sheet, r) {
  if (user.role === 'owner') return true;
  const c = user.company;
  if (user.role === 'consultant') return r.consultant === c || r.party_name === c;
  if (user.role === 'contractor') {
    // المقاول لا يرى المخالفات المسجلة على الاستشاري حتى لو ذُكر اسمه فيها
    if (sheet === 'Violations') return r.party_type === 'مقاول' && r.party_name === c;
    return r.contractor === c;
  }
  return false;
}

function canEdit_(user, sheet, r) {
  if (user.role === 'owner') return true;
  if (user.role !== 'consultant') return false;
  if (r.consultant !== user.company) return false;
  if (sheet === 'Violations') return r.party_type === 'مقاول';   // لا يعدّل مخالفة مسجلة عليه
  return sheet === 'Assignments' || sheet === 'Schedule';
}

/* ===================== قراءة البيانات ===================== */
function bootstrap_(user) {
  const out = { ok: true, user, lists: lists_() };
  ['Violations', 'Assignments', 'Schedule'].forEach(s => {
    out[s] = readAll_(s).filter(r => canSee_(user, s, r));
  });
  if (user.role === 'owner') {
    out.Users = readAll_('Users').map(u => ({ username: u.username, name: u.name, role: u.role,
      company: u.company, email: u.email, active: truthy_(u.active) }));
  }
  out.companies = companies_();
  return out;
}

function lists_() {
  const out = {};
  readAll_('Lists').forEach(r => { (out[r.list] = out[r.list] || []).push(String(r.value)); });
  return out;
}

function companies_() {
  const lists = lists_();
  const out = { consultant: (lists.consultant || []).slice(), contractor: (lists.contractor || []).slice() };
  readAll_('Users').forEach(u => {
    if ((u.role === 'consultant' || u.role === 'contractor') && u.company && out[u.role].indexOf(u.company) < 0)
      out[u.role].push(u.company);
  });
  return out;
}

/* ===================== الحفظ ===================== */
function save_(user, sheet, rec) {
  if (['Violations', 'Assignments', 'Schedule'].indexOf(sheet) < 0) return { ok: false, error: 'جدول غير مسموح' };
  rec = clean_(sheet, rec || {});

  // فرض شركة الاستشاري على سجلاته
  if (user.role === 'consultant') {
    rec.consultant = user.company;
    if (sheet === 'Violations') { rec.party_type = 'مقاول'; rec.party_name = rec.contractor; }
  }
  if (sheet === 'Violations') {
    if (rec.party_type === 'مقاول') rec.party_name = rec.contractor;
    if (rec.party_type === 'استشاري') rec.party_name = rec.consultant;
    if (!rec.status) rec.status = 'مفتوحة';
    if (rec.status === 'مغلقة' && !rec.closed_at) rec.closed_at = now_();
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_(sheet);
    const headers = SHEETS[sheet];
    const ts = now_();
    if (rec.id) {
      const rowIdx = findRow_(sh, rec.id);
      if (rowIdx < 0) return { ok: false, error: 'السجل غير موجود' };
      const old = rowToObj_(headers, sh.getRange(rowIdx, 1, 1, headers.length).getValues()[0]);
      if (!canEdit_(user, sheet, old) || !canEdit_(user, sheet, Object.assign({}, old, rec)))
        return { ok: false, error: 'لا تملك صلاحية تعديل هذا السجل' };
      const merged = Object.assign({}, old, rec, { updated_at: ts, created_by: old.created_by, created_at: old.created_at });
      if (sheet === 'Violations' && merged.status === 'مغلقة' && !old.closed_at) merged.closed_at = ts;
      if (sheet === 'Violations' && merged.status !== 'مغلقة') merged.closed_at = '';
      writeRows_(sh, rowIdx, [headers.map(h => merged[h] == null ? '' : merged[h])]);
      log_(user.username, 'update', sheet, rec.id, rec.status || '');
      return { ok: true, record: merged };
    } else {
      if (!canEdit_(user, sheet, rec)) return { ok: false, error: 'لا تملك صلاحية الإضافة' };
      rec.id = newId_(sheet);
      rec.created_by = user.username; rec.created_at = ts; rec.updated_at = ts;
      appendText_(sh, headers.map(h => rec[h] == null ? '' : rec[h]));
      log_(user.username, 'create', sheet, rec.id, rec.wo_number || '');
      if (sheet === 'Violations') notify_(rec);
      return { ok: true, record: rec };
    }
  } finally { lock.releaseLock(); }
}

function respond_(user, id, response, status) {
  if (!String(response || '').trim()) return { ok: false, error: 'اكتب الرد' };
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return respondLocked_(user, id, response, status); } finally { lock.releaseLock(); }
}
function respondLocked_(user, id, response, status) {
  const sh = sheet_('Violations'), headers = SHEETS.Violations;
  const rowIdx = findRow_(sh, id);
  if (rowIdx < 0) return { ok: false, error: 'المخالفة غير موجودة' };
  const r = rowToObj_(headers, sh.getRange(rowIdx, 1, 1, headers.length).getValues()[0]);
  const isParty = r.party_name === user.company;
  if (!(user.role === 'owner' || isParty)) return { ok: false, error: 'الرد متاح للجهة المخالفة فقط' };
  if (r.status === 'مغلقة' && user.role !== 'owner') return { ok: false, error: 'المخالفة مغلقة' };
  r.response = String(response || '').trim().slice(0, 2000);
  r.response_by = user.name + ' (' + user.company + ')';
  r.response_at = now_();
  // الجهة المخالفة تختار: تحت المعالجة أو معترض عليها. الإغلاق للمالك/الاستشاري فقط
  if (status === 'تحت المعالجة' || status === 'معترض عليها') r.status = status;
  r.updated_at = now_();
  writeRows_(sh, rowIdx, [headers.map(h => r[h] == null ? '' : r[h])]);
  log_(user.username, 'respond', 'Violations', id, r.status);
  return { ok: true, record: r };
}

function delete_(user, sheet, id) {
  if (user.role !== 'owner') return { ok: false, error: 'الحذف للمالك فقط' };
  if (['Violations', 'Assignments', 'Schedule'].indexOf(sheet) < 0) return { ok: false, error: 'جدول غير مسموح' };
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_(sheet);
    const rowIdx = findRow_(sh, id);
    if (rowIdx < 0) return { ok: false, error: 'غير موجود' };
    const row = sh.getRange(rowIdx, 1, 1, SHEETS[sheet].length).getValues()[0];
    sh.deleteRow(rowIdx);
    // نسخة السجل المحذوف تبقى في Log
    log_(user.username, 'delete', sheet, id, JSON.stringify(row).slice(0, 1500));
    return { ok: true };
  } finally { lock.releaseLock(); }
}

/* ===================== المستخدمون والقوائم (للمالك) ===================== */
function saveUser_(user, rec) {
  if (user.role !== 'owner') return { ok: false, error: 'للمالك فقط' };
  if (!rec || !String(rec.username || '').trim()) return { ok: false, error: 'اسم المستخدم مطلوب' };
  rec.username = String(rec.username).trim();
  rec.company = String(rec.company || '').trim();
  rec.name = String(rec.name || '').trim();
  if (!/^[A-Za-z0-9._-]{3,30}$/.test(rec.username)) return { ok: false, error: 'اسم المستخدم بالإنجليزية والأرقام فقط (3 خانات فأكثر)' };
  if (rec.role !== 'owner' && !rec.company) return { ok: false, error: 'اسم الشركة مطلوب' };
  if (['owner', 'consultant', 'contractor'].indexOf(rec.role) < 0) return { ok: false, error: 'دور غير صحيح' };
  const sh = sheet_('Users');
  const data = sh.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]).toLowerCase() === String(rec.username).toLowerCase()) {
      if (rec.pin && String(rec.pin).length < 6) return { ok: false, error: 'الرمز 6 خانات على الأقل' };
      if (String(data[i][0]) === user.username && (rec.role !== 'owner' || rec.active === false))
        return { ok: false, error: 'لا يمكنك إيقاف حسابك أو تغيير دورك' };
      const pinHash = rec.pin ? hash_(rec.pin) : data[i][1];
      writeRows_(sh, i + 1, [[data[i][0], pinHash, rec.name, rec.role, rec.company, rec.email || '', String(rec.active !== false)]]);
      log_(user.username, 'update_user', 'Users', rec.username, rec.role + ' / ' + rec.company);
      return { ok: true };
    }
  }
  if (!rec.pin || String(rec.pin).length < 6) return { ok: false, error: 'الرمز 6 خانات على الأقل للمستخدم الجديد' };
  appendText_(sh, [rec.username, hash_(rec.pin), rec.name, rec.role, rec.company, rec.email || '', 'true']);
  log_(user.username, 'create_user', 'Users', rec.username, rec.role + ' / ' + rec.company);
  return { ok: true };
}

function saveLists_(user, lists) {
  if (user.role !== 'owner') return { ok: false, error: 'للمالك فقط' };
  const sh = sheet_('Lists');
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 2).clearContent();
  const rows = [];
  Object.keys(lists).forEach(k => (lists[k] || []).forEach(v => { if (String(v).trim()) rows.push([k, String(v).trim()]); }));
  if (rows.length) writeRows_(sh, 2, rows);
  log_(user.username, 'save_lists', 'Lists', '', rows.length + ' قيمة');
  return { ok: true, lists: lists_() };
}

/* ===================== تنبيه بالبريد عند تسجيل مخالفة ===================== */
function notify_(v) {
  try {
    const emails = readAll_('Users')
      .filter(u => truthy_(u.active) && u.email && (String(u.company).trim() === v.party_name || u.role === 'owner'))
      .map(u => u.email);
    if (!emails.length) return;
    const body =
      'تم تسجيل مخالفة جديدة\n\n' +
      'رقم المخالفة: ' + v.id + '\nالجهة: ' + v.party_type + ' – ' + v.party_name +
      '\nالمكتب: ' + v.office + '\nأمر العمل: ' + v.wo_number + '\nالنوع: ' + v.type +
      '\nالخطورة: ' + v.severity + '\nالمهلة: ' + v.due_date + '\n\nالوصف:\n' + v.description +
      '\n\nيرجى الدخول للنظام والرد على المخالفة.';
    MailApp.sendEmail({ to: emails.join(','), subject: 'مخالفة ' + v.id + ' – ' + v.type + ' – ' + v.wo_number, body });
  } catch (e) { log_('system', 'mail_error', 'Violations', v.id, String(e)); }
}

/* تنبيه يومي بالمخالفات المتأخرة – أضف له مشغّلاً (Trigger) يومياً من قائمة Triggers */
function dailyOverdueDigest() {
  const today = Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyyy-MM-dd');
  const overdue = readAll_('Violations').filter(v => v.status !== 'مغلقة' && v.due_date && fmtDate_(v.due_date) < today);
  if (!overdue.length) return;
  const owners = readAll_('Users').filter(u => u.role === 'owner' && u.email && truthy_(u.active)).map(u => u.email);
  if (!owners.length) return;
  const lines = overdue.map(v => '- ' + v.id + ' | ' + v.party_name + ' | ' + v.wo_number + ' | ' + v.type + ' | المهلة ' + fmtDate_(v.due_date));
  MailApp.sendEmail({ to: owners.join(','), subject: 'مخالفات متأخرة: ' + overdue.length, body: lines.join('\n') });
}

/* ===================== التحديث الذاتي =====================
 * installUpdater: يُشغَّل مرة واحدة يدوياً من المحرر. ينشئ مشغّلاً كل 10 دقائق ويحدّث فوراً.
 * autoUpdate: يقارن رقم النسخة المنشورة بعد الاختبارات بالنسخة الحالية، ويحدّث إن اختلفت.
 */
function installUpdater() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'autoUpdate').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('autoUpdate').timeBased().everyMinutes(UPDATE_EVERY_MINUTES).create();
  return autoUpdate();
}

function autoUpdate() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return 'تحديث آخر جارٍ';
  try {
    runMigrations_();
    const props = PropertiesService.getScriptProperties();
    const get = f => {
      const r = UrlFetchApp.fetch(UPDATE_BASE + f + '?t=' + Date.now(), { muteHttpExceptions: true });
      if (r.getResponseCode() !== 200) throw new Error('تعذّر جلب ' + f + ' (' + r.getResponseCode() + ')');
      return r.getContentText();
    };
    const ver = JSON.parse(get('version.json'));
    if (!ver.sha) throw new Error('ملف النسخة غير صالح');
    if (props.getProperty('deployed_sha') === ver.sha) return 'الخادم محدّث: ' + ver.sha.slice(0, 7);
    const code = get('Code.gs'), manifest = get('appsscript.json');
    // فحص أخير قبل الاستبدال: لا يُنشر ملف ناقص أو تالف
    if (code.indexOf('function doPost') < 0 || code.indexOf('function autoUpdate') < 0) throw new Error('ملف الخادم ناقص، أُلغي التحديث');
    JSON.parse(manifest);
    const api = 'https://script.googleapis.com/v1/projects/' + ScriptApp.getScriptId();
    const call = (method, path, body) => {
      const r = UrlFetchApp.fetch(api + path, { method, contentType: 'application/json', muteHttpExceptions: true,
        headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, payload: body ? JSON.stringify(body) : undefined });
      if (r.getResponseCode() >= 300) throw new Error(method + ' ' + path + ': ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 300));
      return JSON.parse(r.getContentText() || '{}');
    };
    const label = 'نسخة ' + (ver.run || '') + ' – ' + ver.sha.slice(0, 7) + ' – ' + String(ver.message || '').slice(0, 60);
    call('put', '/content', { files: [
      { name: 'Code', type: 'SERVER_JS', source: code },
      { name: 'appsscript', type: 'JSON', source: manifest }
    ] });
    const v = call('post', '/versions', { description: label });
    call('put', '/deployments/' + WEBAPP_DEPLOYMENT_ID, { deploymentConfig: {
      versionNumber: v.versionNumber, manifestFileName: 'appsscript', description: label } });
    props.setProperty('deployed_sha', ver.sha);
    log_('system', 'auto_update', 'Code', ver.sha.slice(0, 7), label);
    notifyOwners_('تم تحديث الخادم – ' + label,
      'نُشر إصدار جديد للخادم بعد نجاح الاختبارات.\n\n' + label + '\nرقم الإصدار في Google: ' + v.versionNumber +
      '\n\nالتغيير: ' + (ver.message || '') + '\nالسجل الكامل: https://github.com/pdcdmm-arch/pdc-tracker/commits/main');
    return 'تم التحديث إلى ' + label;
  } catch (e) {
    log_('system', 'auto_update_error', 'Code', '', String(e && e.message || e).slice(0, 500));
    throw e;
  } finally { lock.releaseLock(); }
}

/* تنفيذ تحديثات البيانات مرة واحدة فقط لكل بند */
function runMigrations_() {
  const props = PropertiesService.getScriptProperties();
  const done = Number(props.getProperty('migration_done') || 0);
  MIGRATIONS.filter(m => m.id > done).sort((a, b) => a.id - b.id).forEach(m => {
    m.run();
    props.setProperty('migration_done', String(m.id));
    log_('system', 'migration', '', String(m.id), m.desc || '');
  });
}

function notifyOwners_(subject, body) {
  try {
    const to = readAll_('Users').filter(u => u.role === 'owner' && u.email && truthy_(u.active)).map(u => u.email);
    if (to.length) MailApp.sendEmail({ to: to.join(','), subject, body });
  } catch (e) { log_('system', 'mail_error', '', '', String(e)); }
}

/* ===================== أدوات مساعدة ===================== */
function sheet_(n) { return SpreadsheetApp.getActive().getSheetByName(n); }

/* كتابة صفوف كنص عادي (بدون تحويل تلقائي للتواريخ والأرقام) */
function writeRows_(sh, startRow, rows) {
  if (!rows.length) return;
  const need = startRow + rows.length - 1 - sh.getMaxRows();
  if (need > 0) sh.insertRowsAfter(sh.getMaxRows(), need);
  sh.getRange(startRow, 1, rows.length, rows[0].length).setNumberFormat('@')
    .setValues(rows.map(r => r.map(v => v == null ? '' : String(v))));
}
function appendText_(sh, row) { writeRows_(sh, sh.getLastRow() + 1, [row]); }

function readAll_(name) {
  const sh = sheet_(name);
  if (!sh || sh.getLastRow() < 2) return [];
  const values = sh.getDataRange().getValues();
  const headers = values.shift();
  return values.filter(r => r.join('') !== '').map(r => rowToObj_(headers, r));
}

function rowToObj_(headers, row) {
  const o = {};
  headers.forEach((h, i) => { o[h] = row[i] instanceof Date ? fmtDate_(row[i], /_at$/.test(h)) : row[i]; });
  return o;
}

function findRow_(sh, id) {
  if (sh.getLastRow() < 2) return -1;
  const ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 2;
  return -1;
}

function clean_(sheet, rec) {
  const out = {};
  SHEETS[sheet].forEach(h => {
    if (rec[h] !== undefined && ['created_by', 'created_at', 'updated_at', 'response', 'response_by', 'response_at', 'closed_at'].indexOf(h) < 0)
      out[h] = typeof rec[h] === 'string' ? rec[h].trim().slice(0, 3000) : rec[h];
  });
  return out;
}

function newId_(sheet) {
  const prefix = { Violations: 'V', Assignments: 'A', Schedule: 'S' }[sheet];
  const props = PropertiesService.getScriptProperties();
  const n = Number(props.getProperty('seq_' + sheet) || 0) + 1;
  props.setProperty('seq_' + sheet, String(n));
  return prefix + '-' + Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yy') + '-' + ('0000' + n).slice(-4);
}

function hash_(s) {
  const raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'pdc-salt::' + String(s || ''));
  return raw.map(b => ('0' + ((b + 256) % 256).toString(16)).slice(-2)).join('');
}

function now_() { return Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyyy-MM-dd HH:mm'); }
function fmtDate_(d, withTime) {
  if (!(d instanceof Date)) return String(d).slice(0, withTime ? 16 : 10);
  return Utilities.formatDate(d, 'Asia/Riyadh', withTime ? 'yyyy-MM-dd HH:mm' : 'yyyy-MM-dd');
}
function truthy_(v) { return v === true || String(v).toLowerCase() === 'true' || v === 1; }

function log_(user, action, sheet, id, details) {
  try { appendText_(sheet_('Log'), [now_(), user, action, sheet, id, details]); } catch (e) {}
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
