/* نظام متابعة المخالفات والإسنادات والجدول اليومي – الواجهة */
(() => {
'use strict';

const S = { token: null, user: null, lists: {}, companies: { consultant: [], contractor: [] },
            Violations: [], Assignments: [], Schedule: [], Users: [], Forms: [], Contractors: [], Fines: [],
            settings: { appr: {} }, me: { emp_no: '', sig: '' }, tab: 'dash', sort: {}, filters: {}, quick: {} };

const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const today = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10); // توقيت الرياض
const store = { get(k){ try { return sessionStorage.getItem(k); } catch { return null; } },
                set(k,v){ try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k,v); } catch {} } };

/* ---------- الاتصال بالخادم ---------- */
async function api(action, payload = {}) {
  const res = await fetch(window.API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },   // يتجنب طلب CORS المسبق
    body: JSON.stringify({ action, token: S.token, ...payload })
  });
  const data = await res.json();
  if (data.auth === false) { logout(true); throw new Error(data.error); }
  if (!data.ok) throw new Error(data.error || 'خطأ');
  return data;
}
const num = v => { const n = Number(v); return v !== '' && v != null && isFinite(n) && n ? n.toLocaleString('en-US') : ''; };
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2600); }

/* ---------- تعريف الحقول ---------- */
const L = k => () => S.lists[k] || [];
const CONS = () => S.companies.consultant, CONT = () => S.companies.contractor;
const isOwner = () => S.user?.role === 'owner', isCons = () => S.user?.role === 'consultant';
const isPdc = () => ['owner', 'engineer'].includes(S.user?.role);   // موظفو المالك: المدير والمهندسون الميدانيون
const ROLE = { owner: 'مدير النظام', engineer: 'مهندس ميداني', consultant: 'استشاري', contractor: 'مقاول' };

const DEF = {
  Violations: {
    title: 'المخالفات', single: 'مخالفة',
    fields: [
      { k:'date', t:'date', l:'تاريخ المخالفة', req:1, def: today },
      { k:'party_type', t:'select', l:'المخالفة على', opts:()=>['مقاول','استشاري'], req:1, ownerOnly:1, def:()=>'مقاول' },
      { k:'consultant', t:'select', l:'الاستشاري', opts:CONS, req:1, ownerOnly:1 },
      { k:'contractor', t:'select', l:'المقاول', opts:CONT },
      { k:'office', t:'select', l:'المكتب', opts:L('office'), req:1 },
      { k:'wo_number', l:'رقم أمر العمل', ph:'263067041-404' },
      { k:'type', t:'select', l:'نوع المخالفة', opts:L('violation_type'), req:1 },
      { k:'severity', t:'select', l:'الخطورة', opts:L('severity'), def:()=>'متوسطة' },
      { k:'penalty', t:'number', l:'قيمة الغرامة (ريال)', im:'decimal' },
      { k:'due_date', t:'date', l:'مهلة المعالجة' },
      { k:'status', t:'select', l:'الحالة', opts:L('violation_status'), def:()=>'مفتوحة' },
      { k:'description', t:'textarea', l:'وصف المخالفة', full:1, req:1 }
    ],
    cols: [['id','الرقم'],['date','التاريخ'],['party_name','الجهة المخالفة'],['party_type','النوع'],['consultant','الاستشاري'],
           ['office','المكتب'],['wo_number','أمر العمل'],['type','المخالفة'],['severity','الخطورة'],['due_date','المهلة'],
           ['status','الحالة'],['response','الرد','wrap']],
    filters: ['party_type','consultant','contractor','office','type','status']
  },
  Assignments: {
    title: 'الإسنادات', single: 'إسناد',
    fields: [
      { k:'wo_number', l:'رقم أمر العمل', req:1 },
      { k:'wo_type', t:'select', l:'نوع الأمر', opts:L('wo_type') },
      { k:'office', t:'select', l:'المكتب', opts:L('office'), req:1 },
      { k:'consultant', t:'select', l:'الاستشاري', opts:CONS, req:1, ownerOnly:1 },
      { k:'contractor', t:'select', l:'المقاول', opts:CONT, req:1 },
      { k:'assign_date', t:'date', l:'تاريخ الإسناد', def: today, req:1 },
      { k:'due_date', t:'date', l:'تاريخ الإنجاز المطلوب' },
      { k:'status', t:'select', l:'الحالة', opts:L('assignment_status'), def:()=>'مسند' },
      { k:'notes', t:'textarea', l:'ملاحظات', full:1 }
    ],
    cols: [['id','الرقم'],['wo_number','أمر العمل'],['wo_type','النوع'],['office','المكتب'],['consultant','الاستشاري'],
           ['contractor','المقاول'],['assign_date','تاريخ الإسناد'],['due_date','الإنجاز المطلوب'],['status','الحالة'],['notes','ملاحظات','wrap']],
    filters: ['consultant','contractor','office','status']
  },
  Schedule: {
    title: 'الجدول اليومي', single: 'عمل مجدول',
    fields: [
      { k:'date', t:'date', l:'التاريخ', def: today, req:1 },
      { k:'wo_number', l:'رقم أمر العمل', req:1 },
      { k:'wo_type', t:'select', l:'نوع الأمر', opts:L('wo_type') },
      { k:'office', t:'select', l:'المكتب', opts:L('office'), req:1 },
      { k:'consultant', t:'select', l:'الاستشاري', opts:CONS, req:1, ownerOnly:1 },
      { k:'contractor', t:'select', l:'المقاول', opts:CONT, req:1 },
      { k:'supervisor', l:'المهندس المشرف' },
      { k:'activity', l:'نوع العمل' },
      { k:'outage_from', t:'time', l:'الفصل من' },
      { k:'outage_to', t:'time', l:'الفصل إلى' },
      { k:'status', t:'select', l:'الحالة', opts:L('schedule_status'), def:()=>'مجدول' },
      { k:'reason', t:'textarea', l:'سبب عدم التنفيذ / ملاحظات', full:1 }
    ],
    cols: [['date','التاريخ'],['wo_number','أمر العمل'],['office','المكتب'],['consultant','الاستشاري'],['contractor','المقاول'],
           ['supervisor','المشرف'],['activity','العمل'],['outage_from','من'],['outage_to','إلى'],['status','الحالة'],['reason','السبب','wrap']],
    filters: ['date','consultant','contractor','office','status']
  }
};

/* ---------- الدخول ---------- */
async function boot() {
  S.token = store.get('pdc_token');
  if (!S.token) return showLogin();
  try { await reload(); showApp(); } catch { showLogin(); }
}
function showLogin() { closeDrawer(); $('#login').classList.remove('hidden'); $('#app').classList.add('hidden'); }
function showApp() {
  $('#login').classList.add('hidden'); $('#app').classList.remove('hidden');
  $('#whoName').textContent = S.user.name;
  $('#whoRole').textContent = `${ROLE[S.user.role] || ''} – ${S.user.company}` + (S.user.emp_no ? ` – الرقم الوظيفي ${S.user.emp_no}` : '');
  $('#btnSig').classList.toggle('hidden', !isPdc());
  $('#btnMenu').innerHTML = ic('menu');
  if (!navItems().some(([k]) => k === S.tab)) S.tab = 'dash';
  renderTabs(); render();
}
async function reload() {
  const d = await api('bootstrap');
  Object.assign(S, { user: d.user, lists: d.lists, companies: d.companies,
    Violations: d.Violations, Assignments: d.Assignments, Schedule: d.Schedule, Users: d.Users || [],
    Forms: d.Forms || [], Contractors: d.Contractors || [], Fines: d.Fines || [],
    settings: d.settings || { appr: {} }, me: d.me || { emp_no: '', sig: '' } });
}
function logout(silent) {
  if (!silent && S.token) api('logout').catch(() => {});
  S.token = null; store.set('pdc_token', null);
  ['#dlg', '#dlg2'].forEach(q => { if ($(q).open) $(q).close(); });
  showLogin();
}
$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault(); const f = new FormData(e.target); $('#loginErr').textContent = '';
  const b = e.target.querySelector('button'); b.disabled = true;
  try {
    const d = await api('login', { username: f.get('username'), pin: f.get('pin') });
    S.token = d.token; store.set('pdc_token', d.token); await reload(); e.target.reset(); showApp();
  } catch (err) { $('#loginErr').textContent = err.message; }
  b.disabled = false;
});
$('#btnLogout').onclick = () => { closeDrawer(); logout(); };
$('#btnPin').onclick = () => { closeDrawer(); openForm('تغيير الرمز السري', [
  { k:'oldPin', t:'password', l:'الرمز الحالي', req:1 }, { k:'newPin', t:'password', l:'الرمز الجديد (6 خانات فأكثر)', req:1 }
], {}, async v => { await api('changePin', v); toast('تم تغيير الرمز'); }); };
$('#btnSig').onclick = () => { closeDrawer(); mySignature(); };

/* ---------- التنقل: شريط سفلي للجوال، تبويبات للشاشة الواسعة، وقائمة جانبية للجميع ---------- */
const IC = {
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  dash: '<path d="M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z"/>',
  Forms: '<path d="M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6"/>',
  Violations: '<path d="M12 4 3 20h18zM12 10v4M12 17v.5"/>',
  Assignments: '<path d="M9 4h6v3H9zM9 5H6v16h12V5h-3M9 14l2 2 4-4"/>',
  Schedule: '<path d="M5 6h14v14H5zM5 10h14M9 3v4M15 3v4"/>',
  Contractors: '<path d="M4 20V8l6-4v16M10 20V10h10v10zM14 14h2M14 17h2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>'
};
const ic = k => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${IC[k] || ''}</svg>`;
function navItems() {
  const t = [['dash', 'لوحة المتابعة', 'الرئيسية']];
  if (!isCons()) t.push(['Forms', 'المحاضر', 'المحاضر']);
  t.push(['Violations', 'المخالفات', 'المخالفات'], ['Assignments', 'الإسنادات', 'الإسنادات'], ['Schedule', 'الجدول اليومي', 'الجدول']);
  if (isPdc()) t.push(['Contractors', 'المقاولون', 'المقاولون']);
  if (isOwner()) t.push(['settings', 'الإعدادات', 'الإعدادات']);
  return t;
}
function renderTabs() {
  const tabs = navItems(), on = k => S.tab === k ? 'on' : '';
  $('#tabs').innerHTML = tabs.map(([k, l]) => `<button data-t="${k}" class="${on(k)}">${l}</button>`).join('');
  $('#dnav').innerHTML = tabs.map(([k, l]) => `<button data-t="${k}" class="${on(k)}">${ic(k)}<span>${l}</span></button>`).join('');
  $('#bnav').innerHTML = tabs.filter(([k]) => !['Contractors', 'settings'].includes(k)).slice(0, 5)
    .map(([k, , s]) => `<button data-t="${k}" class="${on(k)}">${ic(k)}<span>${s}</span></button>`).join('');
}
function go(tab, quick) {
  S.tab = tab; S.quick[tab] = quick || null;
  closeDrawer(); renderTabs(); render(); window.scrollTo(0, 0);
}
['#tabs', '#dnav', '#bnav'].forEach(q => $(q).onclick = e => { const b = e.target.closest('[data-t]'); if (b) go(b.dataset.t); });
function openDrawer() { $('#drawer').classList.add('open'); $('#drawer').setAttribute('aria-hidden', 'false'); $('#scrim').classList.add('open'); }
function closeDrawer() {
  $('#drawer').classList.remove('open'); $('#drawer').setAttribute('aria-hidden', 'true'); $('#scrim').classList.remove('open');
  const f = $('#filters'); if (f) f.classList.remove('open');
}
$('#btnMenu').onclick = openDrawer;
$('#scrim').onclick = closeDrawer;
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDrawer(); });

function render() {
  if (S.tab === 'dash') return renderDash();
  if (S.tab === 'settings') return renderSettings();
  renderList(S.tab);
}

/* ---------- نافذة سفلية للتفاصيل والاختيارات والتأكيد ---------- */
function sheet(html) {
  const d = $('#dlg2'), b = $('#dlg2Body');
  b.innerHTML = html;
  b.querySelectorAll('[data-x]').forEach(x => x.onclick = () => d.close());
  d.onclick = e => { if (e.target === d) d.close(); };
  if (!d.open) d.showModal();
  return b;
}
const sheetHead = t => `<div class="dlg-head"><h3>${esc(t)}</h3><button type="button" class="icon-btn" data-x aria-label="إغلاق">✕</button></div>`;
function ask(msg, yes = 'نعم') {
  // مهلة قصيرة: إن أُغلقت نافذة التفاصيل للتو فحدث إغلاقها يسبق فتح نافذة التأكيد ولا يُحسب جواباً
  return new Promise(res => setTimeout(() => {
    const b = sheet(`${sheetHead('تأكيد')}<p>${esc(msg)}</p>
      <div class="actions"><button type="button" class="btn primary danger" id="askY">${esc(yes)}</button><button type="button" class="btn" data-x>إلغاء</button></div>`);
    let ans = false;
    $('#askY', b).onclick = () => { ans = true; $('#dlg2').close(); };
    $('#dlg2').addEventListener('close', () => res(ans), { once: true });
  }, 40));
}

/* ---------- لوحة المتابعة ---------- */
const isOverdue = v => v.status !== 'مغلقة' && v.due_date && String(v.due_date).slice(0,10) < today();
function renderDash() {
  const V = S.Violations, t = today(), d10 = x => String(x).slice(0, 10);
  const open = V.filter(v => v.status !== 'مغلقة');
  const overdue = V.filter(isOverdue);
  const todaySch = S.Schedule.filter(s => d10(s.date) === t);
  const isND = s => s.status === 'لم ينفذ' || s.status === 'مؤجل';
  const notDone = todaySch.filter(isND);
  const isAct = a => !['منجز','ملغي'].includes(a.status), isLate = a => isAct(a) && a.due_date && d10(a.due_date) < t;
  const activeA = S.Assignments.filter(isAct), lateA = S.Assignments.filter(isLate);
  const penalty = V.reduce((s, v) => s + (Number(v.penalty) || 0), 0);
  const liveF = S.Forms.filter(f => f.status !== 'ملغي'), month = t.slice(0, 7);
  const monthF = liveF.filter(f => d10(f.date).slice(0, 7) === month && f.kind !== 'meeting');
  const finesF = liveF.reduce((s, f) => s + (Number(f.total) || 0), 0);

  const rank = (arr, key) => {
    const m = {}; arr.forEach(v => { const k = v[key] || '—'; m[k] = (m[k] || 0) + 1; });
    const rows = Object.entries(m).sort((a,b) => b[1]-a[1]).slice(0, 10), max = rows[0]?.[1] || 1;
    return rows.length ? `<table class="rank">${rows.map(([k,n]) =>
      `<tr><td>${esc(k)}</td><td>${n}</td><td><div class="bar"><i style="width:${n/max*100}%"></i></div></td></tr>`).join('')}</table>`
      : '<p class="muted">لا توجد بيانات</p>';
  };
  // كل رقم يفتح قائمته مفلترة
  const K = [
    ['bad', open.length, 'مخالفات مفتوحة', 'Violations', 'المفتوحة', v => v.status !== 'مغلقة'],
    ['bad', overdue.length, 'مخالفات تجاوزت المهلة', 'Violations', 'تجاوزت المهلة', isOverdue],
    ['', penalty.toLocaleString('en-US'), 'إجمالي الغرامات المسجلة (ريال)', 'Violations', 'عليها غرامة', v => Number(v.penalty) > 0],
    ['', activeA.length, 'إسنادات قائمة', 'Assignments', 'القائمة', isAct],
    ['warn', lateA.length, 'إسنادات متأخرة', 'Assignments', 'المتأخرة', isLate],
    ['ok', todaySch.length, 'أعمال مجدولة اليوم', 'Schedule', 'اليوم', s => d10(s.date) === t],
    ['warn', notDone.length, 'لم تنفذ / مؤجلة اليوم', 'Schedule', 'لم تنفذ اليوم', s => d10(s.date) === t && isND(s)]
  ];
  if (!isCons()) K.splice(2, 0,
    ['bad', monthF.length, 'محاضر مخالفات هذا الشهر', 'Forms', 'مخالفات هذا الشهر', f => f.status !== 'ملغي' && f.kind !== 'meeting' && d10(f.date).slice(0, 7) === month],
    ['', finesF.toLocaleString('en-US'), 'إجمالي قيمة المحاضر (ريال)', 'Forms', 'محاضر المخالفات', f => f.status !== 'ملغي' && f.kind !== 'meeting']);

  $('#view').innerHTML = `
    <div class="kpis">${K.map(([c, n, l], i) =>
      `<button type="button" class="card kpi ${c}" data-k="${i}"><div class="n">${n}</div><div class="l">${l}</div></button>`).join('')}</div>
    <div class="grid2">
      ${!isCons() ? `<div class="card"><h2>محاضر المخالفات حسب المقاول</h2>${rank(liveF.filter(f => f.kind !== 'meeting'), 'contractor')}</div>` : ''}
      <div class="card"><h2>المخالفات المفتوحة حسب المقاول</h2>${rank(open.filter(v=>v.party_type==='مقاول'),'party_name')}</div>
      <div class="card"><h2>المخالفات حسب الاستشاري</h2>${rank(open,'consultant')}</div>
      <div class="card"><h2>المخالفات حسب النوع</h2>${rank(open,'type')}</div>
      <div class="card"><h2>المخالفات حسب المكتب</h2>${rank(open,'office')}</div>
      <div class="card"><h2>المخالفات المتأخرة</h2>${miniList(overdue, v => `${v.id} – ${v.party_name} – ${v.wo_number||''} – ${v.type} (مهلة ${v.due_date})`)}</div>
      <div class="card"><h2>جدول اليوم لم ينفذ</h2>${miniList(notDone, s => `${s.wo_number} – ${s.contractor} – ${s.status}: ${s.reason||''}`)}</div>
    </div>`;
  $('#view').querySelector('.kpis').onclick = e => {
    const b = e.target.closest('[data-k]'); if (!b) return;
    const k = K[b.dataset.k]; go(k[3], { label: k[4], fn: k[5] });
  };
}
const miniList = (arr, f) => arr.length ? `<ul>${arr.slice(0,15).map(x => `<li>${esc(f(x))}</li>`).join('')}</ul>` : '<p class="muted">لا يوجد</p>';

/* ---------- المحاضر والمقاولون: تعريف القوائم ---------- */
const KIND = { safety: 'محضر مخالفة سلامة', quality: 'محضر مخالفة جودة', meeting: 'محضر اجتماع' };
const WORK = { mt: 'صيانة وطوارئ', cn: 'إنشاءات' };
const itemsText = f => f.kind === 'meeting' ? (f.data.topics || '') : (f.data.items || []).map(i => i.text).filter(Boolean).join(' / ');
DEF.Forms = {
  title: 'المحاضر', single: 'محضر', src: () => S.Forms.map(f => ({ ...f, kind_t: KIND[f.kind] || f.kind, summary: itemsText(f) })),
  cols: [['id','الرقم'],['kind_t','النوع'],['date','التاريخ'],['contractor','المقاول'],['office','المكتب'],['wo_number','أمر العمل'],
         ['summary','البنود / المحاور','wrap'],['total','القيمة'],['status','الحالة'],['author','المحرر']],
  filters: ['kind_t','contractor','office','status','author'], labels: { kind_t: 'النوع', contractor: 'المقاول', office: 'المكتب', status: 'الحالة', author: 'المحرر' },
  canAdd: isPdc, add: () => pickKind(), open: x => formSheet(S.Forms.find(f => f.id === x.id)),
  card: x => ({ t: x.contractor, l: [x.kind_t + (x.total ? ` · ${num(x.total)} ريال` : ''), [x.date, x.office, x.wo_number].filter(Boolean).join(' · '), x.summary.slice(0, 90)] })
};
const CT_FIELDS = [
  { k:'name', l:'اسم المقاول', req:1, full:1 }, { k:'project_no', l:'رقم المشروع', im:'numeric' }, { k:'contract_no', l:'رقم العقد', im:'numeric' },
  { k:'pm', l:'مدير المشروع' }, { k:'safety_rep', l:'ممثل السلامة' }
];
DEF.Contractors = {
  title: 'المقاولون', single: 'مقاول', src: () => S.Contractors, fields: CT_FIELDS,
  cols: [['name','المقاول'],['project_no','رقم المشروع'],['contract_no','رقم العقد'],['pm','مدير المشروع'],['safety_rep','ممثل السلامة']],
  filters: [], canAdd: isOwner, add: () => editContractor(null), open: x => contractorSheet(x), sortDir: 1, noCsv: 0,
  card: x => ({ t: x.name, l: [`المشروع ${x.project_no || '—'} · العقد ${x.contract_no || '—'}`, x.pm ? 'مدير المشروع: ' + x.pm : '', x.safety_rep ? 'ممثل السلامة: ' + x.safety_rep : ''] })
};
const CARD = {
  Violations: x => ({ t: x.party_name || x.contractor || x.consultant, l: [[x.type, x.office].filter(Boolean).join(' · '),
    [x.date, x.wo_number].filter(Boolean).join(' · '), String(x.description || '').slice(0, 90)], due: x.due_date && x.status !== 'مغلقة' ? 'المهلة ' + x.due_date : '', over: isOverdue(x) }),
  Assignments: x => ({ t: x.wo_number, l: [[x.contractor, x.office].filter(Boolean).join(' · '), [x.wo_type, 'أُسند ' + x.assign_date].filter(Boolean).join(' · ')],
    due: x.due_date ? 'الإنجاز ' + x.due_date : '', over: !['منجز','ملغي'].includes(x.status) && x.due_date && String(x.due_date).slice(0,10) < today() }),
  Schedule: x => ({ t: x.wo_number, l: [[x.date, x.contractor].filter(Boolean).join(' · '), [x.activity, x.office].filter(Boolean).join(' · '),
    x.outage_from ? `الفصل ${x.outage_from} – ${x.outage_to || ''}` : '', x.reason || ''] })
};

/* ---------- القوائم: بطاقات على الجوال وجدول على الشاشة الواسعة ---------- */
const statusCls = s => ({ 'مفتوحة':'s-open','لم ينفذ':'s-open','متوقف':'s-open','صادر':'s-open','تحت المعالجة':'s-prog','مؤجل':'s-prog',
  'قيد التنفيذ':'s-prog','مسلّم للمقاول':'s-prog','معترض عليها':'s-obj','مغلقة':'s-done','منفذ':'s-done','منجز':'s-done','مغلق':'s-done' }[s] || '');

function renderList(name) {
  const d = DEF[name], three = !d.src, data = () => three ? S[name] : d.src();
  const F = S.filters[name] = S.filters[name] || {};
  const canAdd = three ? (isPdc() || isCons()) : d.canAdd();
  const all = data();
  const fOpts = k => [...new Set(all.map(r => r[k]).filter(Boolean))].sort();
  const label = k => d.labels?.[k] || d.fields?.find(f => f.k === k)?.l || (k === 'party_type' ? 'المخالفة على' : k);
  const hasF = d.filters.length > 0 || name === 'Violations';
  $('#view').innerHTML = `
    <div class="toolbar">
      <h2>${d.title}</h2>
      <input id="q" type="search" placeholder="بحث..." value="${esc(F.q||'')}" enterkeyhint="search">
      ${hasF ? `<button class="btn" id="fbtn" type="button">الفلاتر <span class="fcount" id="fcount"></span></button>` : ''}
      ${d.noCsv === undefined || three ? `<button class="btn" id="csv" type="button">تصدير Excel</button>` : ''}
      <button class="btn ghost" id="ref" type="button">تحديث</button>
      ${canAdd ? `<button class="btn primary fab" id="add" type="button"><span class="fab-plus">+</span> ${d.single}</button>` : ''}
    </div>
    <div id="chip"></div>
    ${hasF ? `<div class="filters" id="filters">
      <div class="filters-head"><b>الفلاتر</b><button class="btn sm ghost" id="fclear" type="button">مسح الفلاتر</button></div>
      ${d.filters.map(k => k === 'date'
        ? `<input type="date" data-f="date" value="${esc(F.date||'')}" title="التاريخ" aria-label="التاريخ">`
        : `<select data-f="${k}" aria-label="${esc(label(k))}"><option value="">${esc(label(k))}: الكل</option>${fOpts(k).map(o =>
            `<option ${F[k]===o?'selected':''}>${esc(o)}</option>`).join('')}</select>`).join('')}
      ${name==='Violations' ? `<label class="inline"><input type="checkbox" id="od" ${F.od?'checked':''}> المتأخرة فقط</label>` : ''}
      <button class="btn primary filters-done" id="fdone" type="button">عرض النتائج</button>
    </div>` : ''}
    <div class="cards" id="cards"></div>
    <div class="tbl-wrap"><table class="tbl"><thead><tr>${d.cols.map(([k,l]) => `<th data-s="${k}">${l}</th>`).join('')}</tr></thead>
    <tbody id="tb"></tbody></table></div>
    <p class="muted" id="cnt"></p>`;

  const rows = () => {
    const q = (F.q || '').trim(), Q = S.quick[name];
    const r = data().filter(x =>
      d.filters.every(k => !F[k] || String(x[k]).slice(0, k==='date'?10:999) === F[k]) &&
      (!F.od || isOverdue(x)) && (!Q || Q.fn(x)) &&
      (!q || Object.values(x).map(v => typeof v === 'object' ? JSON.stringify(v) : v).join(' ').includes(q)));
    const s = S.sort[name] || { k: d.cols[0][0], dir: d.sortDir || -1 };
    r.sort((a,b) => String(a[s.k]).localeCompare(String(b[s.k]), 'ar', { numeric:true }) * s.dir);
    return r;
  };
  const cell = (x, k) => {
    let v = esc(k === 'total' ? num(x[k]) : x[k]);
    if (k === 'status') v = `<span class="pill ${statusCls(x[k])}">${v}</span>`;
    if (k === 'due_date' && name === 'Violations' && isOverdue(x)) v = `<span class="overdue">${v}</span>`;
    return v;
  };
  let shown = [];
  const draw = () => {
    const r = shown = rows(), card = d.card || CARD[name];
    $('#cards').innerHTML = r.map((x, i) => { const c = card(x);
      return `<button type="button" class="rc" data-i="${i}">
        <div class="rc-top"><span class="rc-id">${esc(three || name === 'Forms' ? x.id : '')}</span>${x.status ? `<span class="pill ${statusCls(x.status)}">${esc(x.status)}</span>` : ''}</div>
        <div class="rc-t">${esc(c.t)}</div>${c.l.filter(Boolean).map(l => `<div class="rc-l">${esc(l)}</div>`).join('')}
        ${c.due ? `<div class="rc-l ${c.over ? 'over' : ''}">${esc(c.due)}${c.over ? ' – متأخرة' : ''}</div>` : ''}</button>`; }).join('')
      || '<div class="empty">لا توجد سجلات</div>';
    $('#tb').innerHTML = r.map((x, i) => `<tr data-i="${i}" style="cursor:pointer">${d.cols.map(([k,,w]) => `<td class="${w||''}">${cell(x, k)}</td>`).join('')}</tr>`).join('')
      || `<tr><td colspan="${d.cols.length}" class="muted">لا توجد سجلات</td></tr>`;
    $('#cnt').textContent = `${r.length} سجل`;
    const n = d.filters.filter(k => F[k]).length + (F.od ? 1 : 0);
    if ($('#fcount')) $('#fcount').textContent = n || '';
    const Q = S.quick[name];
    $('#chip').innerHTML = Q ? `<span class="chip">${esc(Q.label)} <button type="button" id="chipx" aria-label="إزالة">✕</button></span>` : '';
    if (Q) $('#chipx').onclick = () => { S.quick[name] = null; draw(); };
  };
  draw();

  const openRow = e => { const el = e.target.closest('[data-i]'); if (!el) return; const x = shown[el.dataset.i];
    three ? recSheet(name, S[name].find(r => r.id === x.id)) : d.open(x); };
  $('#cards').onclick = openRow; $('#tb').onclick = openRow;
  $('#q').oninput = e => { F.q = e.target.value; draw(); };
  $('#view').querySelectorAll('[data-f]').forEach(el => el.onchange = e => { F[el.dataset.f] = e.target.value; draw(); });
  if ($('#od')) $('#od').onchange = e => { F.od = e.target.checked; draw(); };
  if (hasF) {
    $('#fbtn').onclick = () => { $('#filters').classList.add('open'); $('#scrim').classList.add('open'); };
    $('#fdone').onclick = closeDrawer;
    $('#fclear').onclick = () => { const q = F.q; Object.keys(F).forEach(k => delete F[k]); F.q = q; S.quick[name] = null; closeDrawer(); renderList(name); };
  }
  $('#view').querySelector('thead').onclick = e => {
    const k = e.target.dataset.s; if (!k) return;
    const s = S.sort[name]; S.sort[name] = { k, dir: s?.k === k ? -s.dir : 1 }; draw();
  };
  if ($('#add')) $('#add').onclick = () => three ? editRecord(name, null) : d.add();
  if ($('#csv')) $('#csv').onclick = () => exportCsv(name, rows());
  $('#ref').onclick = async () => { try { await reload(); render(); toast('تم التحديث'); } catch (err) { toast(err.message); } };
}

function canEditRec(name, r) {
  if (isPdc()) return true;
  if (!isCons() || r.consultant !== S.user.company) return false;
  return name !== 'Violations' || r.party_type === 'مقاول';
}
/* تفاصيل السجل وأزراره */
function recSheet(name, r) {
  if (!r) return;
  const d = DEF[name], seen = {}, kv = [];
  [...d.cols, ...d.fields.map(f => [f.k, f.l])].forEach(([k, l]) => { if (seen[k] || r[k] === '' || r[k] == null) return; seen[k] = 1; kv.push([l, r[k]]); });
  const canResp = name === 'Violations' && (r.party_name === S.user.company || isPdc()) && r.status !== 'مغلقة';
  const b = sheet(`${sheetHead(d.single + ' ' + r.id)}
    <dl class="kv">${kv.map(([l, v]) => `<dt>${esc(l)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    <div class="sheet-acts">
      ${canEditRec(name, r) ? '<button type="button" class="btn primary" data-a="edit">تعديل</button>' : ''}
      ${canResp ? '<button type="button" class="btn" data-a="resp">الرد على المخالفة</button>' : ''}
      ${isOwner() ? '<button type="button" class="btn danger" data-a="del">حذف</button>' : ''}
    </div>`);
  b.onclick = e => { const a = e.target.dataset?.a; if (!a) return; $('#dlg2').close();
    if (a === 'edit') editRecord(name, r);
    if (a === 'resp') respond(r);
    if (a === 'del') delRecord(name, r);
  };
}

/* ---------- النماذج: بملء الشاشة على الجوال ---------- */
function fieldHtml(f, v) {
  const req = f.req ? 'required' : '';
  if (f.t === 'select') return `<select name="${f.k}" ${req}><option value=""></option>${f.opts().map(o => { const [val, lab] = Array.isArray(o) ? o : [o, o];
    return `<option value="${esc(val)}" ${String(v)===String(val)?'selected':''}>${esc(lab)}</option>`; }).join('')}</select>`;
  if (f.t === 'textarea') return `<textarea name="${f.k}" ${req}>${esc(v)}</textarea>`;
  const im = f.im || (f.t === 'number' ? 'decimal' : '');
  return `<input name="${f.k}" type="${f.t||'text'}" value="${esc(String(v).slice(0, f.t==='date'?10:999))}" placeholder="${esc(f.ph||'')}" ${im ? `inputmode="${im}"` : ''} ${f.t === 'password' ? 'autocomplete="off"' : ''} ${req}>`;
}
const fieldsHtml = (fields, values) => fields.map(f =>
  `<label class="${f.full?'full':''}">${esc(f.l)}${f.req?' *':''}${fieldHtml(f, values[f.k] ?? (f.def ? f.def() : ''))}</label>`).join('');
const dlgHead = t => `<div class="dlg-head"><button type="button" class="icon-btn" id="dlgX" aria-label="إغلاق">✕</button><h3>${esc(t)}</h3></div>`;
const dlgFoot = (l = 'حفظ') => `<p class="err" id="fErr"></p>
  <div class="actions"><button class="btn primary" value="save">${l}</button><button class="btn" value="cancel" formnovalidate>إلغاء</button></div>`;
function openForm(title, fields, values, onSave) {
  const dlg = $('#dlg'), form = $('#dlgForm');
  form.innerHTML = `${dlgHead(title)}<div class="fgrid">${fieldsHtml(fields, values)}</div>${dlgFoot()}`;
  $('#dlgX').onclick = () => dlg.close();
  form.onsubmit = async e => {
    if (e.submitter?.value !== 'save') return;
    e.preventDefault(); e.submitter.disabled = true;
    const v = Object.fromEntries(new FormData(form));
    try { await onSave(v); dlg.close(); } catch (err) { $('#fErr').textContent = err.message; e.submitter.disabled = false; }
  };
  dlg.showModal(); form.scrollTop = 0;
}

function editRecord(name, rec) {
  const d = DEF[name];
  let fields = d.fields.filter(f => !(f.ownerOnly && !isPdc()));
  if (name === 'Violations' && !isPdc()) fields = fields.map(f => f.k === 'contractor' ? { ...f, req:1 } : f);
  openForm((rec ? 'تعديل ' : 'إضافة ') + d.single, fields, rec || {}, async v => {
    if (name === 'Violations' && v.party_type === 'مقاول' && !v.contractor) throw new Error('اختر المقاول');
    const r = await api('save', { sheet: name, record: { ...(rec ? { id: rec.id } : {}), ...v } });
    const i = S[name].findIndex(x => x.id === r.record.id);
    i >= 0 ? (S[name][i] = r.record) : S[name].push(r.record);
    toast('تم الحفظ'); render();
  });
}

function respond(rec) {
  openForm('الرد على المخالفة ' + rec.id, [
    { k:'status', t:'select', l:'الإجراء', opts:() => ['تحت المعالجة','معترض عليها'], req:1 },
    { k:'response', t:'textarea', l:'الرد / الإجراء المتخذ', req:1, full:1 }
  ], { response: rec.response, status: rec.status }, async v => {
    const r = await api('respond', { id: rec.id, response: v.response, status: v.status });
    Object.assign(rec, r.record); toast('تم إرسال الرد'); render();
  });
}

async function delRecord(name, rec) {
  if (!await ask(`حذف السجل ${rec.id} نهائياً؟ لا يمكن التراجع.`, 'حذف')) return;
  try {
    await api('delete', { sheet: name, id: rec.id });
    S[name] = S[name].filter(x => x.id !== rec.id); toast('تم الحذف'); render();
  } catch (err) { toast(err.message); }
}

function exportCsv(name, rows) {
  const cols = DEF[name].cols;
  // يمنع Excel من تنفيذ قيم تبدأ بـ = + - @ كمعادلات
  const q = v => { let t = String(v ?? ''); if (/^[=+\-@]/.test(t)) t = "'" + t; return `"${t.replace(/"/g,'""')}"`; };
  const csv = '﻿' + [cols.map(c => q(c[1])).join(','), ...rows.map(r => cols.map(c => q(r[c[0]])).join(','))].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `${DEF[name].title}_${today()}.csv`; a.click();
}

/* ---------- المقاولون ---------- */
function contractorSheet(c) {
  const n = S.Forms.filter(f => f.contractor === c.name && f.kind !== 'meeting' && f.status !== 'ملغي');
  const b = sheet(`${sheetHead(c.name)}
    <dl class="kv">${CT_FIELDS.slice(1).map(f => `<dt>${esc(f.l)}</dt><dd>${esc(c[f.k] || '—')}</dd>`).join('')}
      <dt>محاضر المخالفات</dt><dd>${n.length}${n.length ? ` – ${num(n.reduce((s, f) => s + (Number(f.total) || 0), 0)) || 0} ريال` : ''}</dd></dl>
    <div class="sheet-acts">
      <button type="button" class="btn" data-a="forms">عرض محاضره</button>
      ${isOwner() ? '<button type="button" class="btn primary" data-a="edit">تعديل</button><button type="button" class="btn danger" data-a="del">حذف</button>' : ''}
    </div>`);
  b.onclick = async e => { const a = e.target.dataset?.a; if (!a) return; $('#dlg2').close();
    if (a === 'forms') go('Forms', { label: c.name, fn: f => f.contractor === c.name });
    if (a === 'edit') editContractor(c);
    if (a === 'del' && await ask(`حذف المقاول «${c.name}» من السجل؟ محاضره السابقة تبقى.`, 'حذف')) {
      try { await api('deleteRow', { sheet: 'Contractors', id: c.id }); await reload(); render(); toast('تم الحذف'); } catch (err) { toast(err.message); }
    }
  };
}
function editContractor(c) {
  openForm(c ? 'تعديل مقاول' : 'مقاول جديد', CT_FIELDS, c || {}, async v => {
    await api('saveRow', { sheet: 'Contractors', record: { ...(c ? { id: c.id } : {}), ...v } });
    await reload(); render(); toast('تم الحفظ');
  });
}

/* ---------- الصور والتوقيع ---------- */
const loadImg = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('تعذر قراءة الصورة')); i.src = src; });
const readFile = file => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('تعذر قراءة الملف')); r.readAsDataURL(file); });
/* تصغير الصورة قبل الرفع: أقصى بُعد 1280 ثم تخفيض الجودة حتى تدخل الحد */
async function shrink(file, maxDim = 1280, limit = 680000, png = false) {
  const img = await loadImg(await readFile(file));
  let dim = maxDim, q = 0.72, out = '';
  for (let n = 0; n < 8; n++) {
    const k = Math.min(1, dim / Math.max(img.width, img.height)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
    const x = c.getContext('2d'); if (!png) { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
    x.drawImage(img, 0, 0, c.width, c.height);
    out = png ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', q);
    if (out.length <= limit) return out;
    if (png) png = false; else if (q > 0.5) q -= 0.12; else dim = Math.round(dim * 0.75);
  }
  throw new Error('الصورة كبيرة جداً');
}
/* لوحة التوقيع بالإصبع: لوحة ثابتة المقاس ليبقى التوقيع صغير الحجم */
function sigPad(title, hint, onSave) {
  const b = sheet(`${sheetHead(title)}<p class="muted">${esc(hint)}</p>
    <canvas id="sgc" width="560" height="220"></canvas><p class="err" id="sgErr"></p>
    <div class="actions"><button type="button" class="btn primary" id="sgSave">حفظ التوقيع</button><button type="button" class="btn" id="sgClr">مسح</button><button type="button" class="btn" data-x>إلغاء</button></div>`);
  const c = $('#sgc', b), x = c.getContext('2d');
  x.lineWidth = 3; x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = '#1D2433';
  let on = false, dirty = false, lx = 0, ly = 0;
  const pt = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
  c.onpointerdown = e => { e.preventDefault(); on = true; [lx, ly] = pt(e); try { c.setPointerCapture(e.pointerId); } catch {} };
  c.onpointermove = e => { if (!on) return; e.preventDefault(); const [a, d] = pt(e); x.beginPath(); x.moveTo(lx, ly); x.lineTo(a, d); x.stroke(); lx = a; ly = d; dirty = true; };
  c.onpointerup = c.onpointercancel = () => { on = false; };
  $('#sgClr', b).onclick = () => { x.clearRect(0, 0, c.width, c.height); dirty = false; };
  $('#sgSave', b).onclick = async () => {
    if (!dirty) return $('#sgErr', b).textContent = 'ارسم التوقيع أولاً';
    $('#sgSave', b).disabled = true;
    try { await onSave(c.toDataURL('image/png')); $('#dlg2').close(); }
    catch (err) { $('#sgErr', b).textContent = err.message; $('#sgSave', b).disabled = false; }
  };
}
function mySignature() {
  const draw = () => sigPad('توقيعي', 'وقّع بإصبعك داخل المربع. يظهر هذا التوقيع في كل محضر تحرره.', async sig => {
    const r = await api('saveSignature', { sig }); S.me.sig = r.sig; toast('تم حفظ التوقيع');
  });
  if (!S.me.sig) return draw();
  const b = sheet(`${sheetHead('توقيعي')}
    <div class="sigbox"><img src="${esc(S.me.sig)}" alt="توقيعي"></div>
    <p class="muted">${esc(S.user.name)}${S.user.emp_no ? ' – الرقم الوظيفي ' + esc(S.user.emp_no) : ''}</p>
    <div class="actions"><button type="button" class="btn primary" id="sgNew">رسم توقيع جديد</button><button type="button" class="btn" data-x>إغلاق</button></div>`);
  $('#sgNew', b).onclick = draw;
}

/* ---------- المحاضر: التحرير ---------- */
function pickKind() {
  const b = sheet(`${sheetHead('محضر جديد')}<div class="kinds">${Object.keys(KIND).map(k =>
    `<button type="button" data-k="${k}">${ic(k === 'meeting' ? 'Assignments' : k === 'safety' ? 'Violations' : 'Forms')}${KIND[k]}</button>`).join('')}</div>
    ${S.me.sig ? '' : '<p class="muted" style="margin-top:12px">لم ترسم توقيعك بعد. افتح القائمة ثم «توقيعي» ليظهر في محاضرك.</p>'}`);
  b.querySelector('.kinds').onclick = e => { const k = e.target.closest('[data-k]')?.dataset.k; if (!k) return; $('#dlg2').close(); editForm(k, null); };
}
const nowHM = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(11, 16);
const contractorNames = () => [...new Set([...S.Contractors.filter(c => String(c.active) !== 'false').map(c => c.name), ...S.companies.contractor])].sort((a, b) => a.localeCompare(b, 'ar'));

function editForm(kind, rec) {
  const dlg = $('#dlg'), form = $('#dlgForm'), d = rec ? rec.data : {}, viol = kind !== 'meeting';
  const E = { items: (d.items || []).map(x => ({ ...x })), photos: [], del: [], rsig: '', oldRsig: !!d.rsig, workTouched: !!rec };
  const base = [
    { k:'date', t:'date', l:'التاريخ', req:1, def: today }, { k:'time', t:'time', l:'الوقت', def: nowHM },
    { k:'contractor', t:'select', l:'المقاول', opts: contractorNames, req:1 },
    { k:'office', t:'select', l:'المكتب', opts: L('office') },
    { k:'wo_number', l:'رقم أمر العمل / الإشعار', im:'numeric' }
  ];
  const txt = (k, l, o = {}) => ({ k, l, ...o });
  const more = kind === 'safety' ? [txt('dept', 'الإدارة', { def: () => 'الدمام' }), txt('location', 'موقع الزيارة'),
      txt('permit_issuer', 'اسم مصدر تصريح العمل'), txt('permit_receiver', 'اسم مستلم تصريح العمل')]
    : kind === 'quality' ? [txt('location', 'مكان المخالفة', { full: 1 })]
    : [txt('place', 'مكان الاجتماع'), { k:'consultant', t:'select', l:'الاستشاري', opts: CONS }];
  const tail = viol ? [txt('desc', 'وصف المخالفة', { t:'textarea', full:1 }), ...(kind === 'safety' ? [txt('action', 'الإجراء المطلوب', { full:1 })] : [])]
    : [txt('topics', 'المحاور', { t:'textarea', full:1, req:1 }), txt('justify', 'مبررات المقاول', { t:'textarea', full:1 })];
  const recv = viol ? [txt('receiver', 'اسم مستلم المحضر للمقاول'), txt('receiver_id', 'الرقم الوظيفي / الإقامة', { im:'numeric' })]
    : [txt('contractor_rep', 'اسم ممثل المقاول', { full:1 })];
  const vals = { ...d, ...(rec || {}) }, mode = d.sign_mode === 'finger' ? 'finger' : 'paper', work = rec ? rec.work : 'cn';

  form.innerHTML = `${dlgHead((rec ? 'تعديل ' : '') + KIND[kind] + (rec ? ' ' + rec.id : ''))}
    <div class="fgrid">
      ${fieldsHtml(base, vals)}
      <div class="full"><div class="radios">${Object.keys(WORK).map(k => `<label class="inline"><input type="radio" name="work" value="${k}" ${work === k ? 'checked' : ''}> ${WORK[k]}</label>`).join('')}</div></div>
      ${fieldsHtml(more, vals)}
      ${viol ? `<div class="fsec">بنود المخالفة</div><div class="full"><div class="items" id="its"></div>
        <button type="button" class="btn block" id="itAdd">+ إضافة بند من جدول المخالفات</button><div class="total" id="itTot"></div></div>` : ''}
      ${fieldsHtml(tail, vals)}
      <div class="fsec">الصور (حتى 4)</div><div class="full"><div class="thumbs" id="ths"></div>
        <label class="btn block" style="color:var(--ink)">+ التقاط أو اختيار صورة<input type="file" id="phIn" accept="image/*" multiple hidden></label></div>
      <div class="fsec">${viol ? 'استلام المقاول' : 'ممثل المقاول'}</div>
      ${fieldsHtml(recv, vals)}
      <div class="full"><div class="radios">
        <label class="inline"><input type="radio" name="sign_mode" value="finger" ${mode === 'finger' ? 'checked' : ''}> يوقّع بإصبعه على الجوال الآن</label>
        <label class="inline"><input type="radio" name="sign_mode" value="paper" ${mode === 'paper' ? 'checked' : ''}> يوقّع على الورقة بعد الطباعة</label></div>
        <div class="sigbox" id="rsBox"></div></div>
      ${viol ? fieldsHtml([txt('contractor_note', 'سبب امتناع المقاول عن التوقيع (إن وُجد)', { t:'textarea', full:1 })], vals) : ''}
      ${rec ? fieldsHtml([{ k:'status', t:'select', l:'حالة المحضر', opts: L('form_status') }], vals) : ''}
    </div>${dlgFoot(rec ? 'حفظ التعديل' : 'إصدار المحضر')}`;
  $('#dlgX').onclick = () => dlg.close();

  /* البنود */
  const drawItems = () => {
    if (!viol) return;
    $('#its').innerHTML = E.items.map((it, i) => `<div class="item">
      ${it.custom ? `<input data-i="${i}" data-p="text" value="${esc(it.text)}" placeholder="نص المخالفة" style="grid-column:1">`
        : `<div><div class="it-t">${esc(it.text)}</div><div class="it-c">${esc(it.code)}${it.cat ? ' · فئة ' + esc(it.cat) : ''}</div></div>`}
      <button type="button" class="btn sm danger" data-rm="${i}">حذف</button>
      ${it.custom ? `<input data-i="${i}" data-p="code" value="${esc(it.code)}" placeholder="رقم البند بالعقد">` : ''}
      <input data-i="${i}" data-p="price" value="${esc(it.price)}" inputmode="decimal" placeholder="قيمة المخالفة (ريال)" aria-label="قيمة المخالفة">
    </div>`).join('') || '<p class="muted">لم تُضف بنود بعد.</p>';
    drawTotal();
  };
  const drawTotal = () => { const t = E.items.reduce((s, it) => s + (Number(it.price) || 0), 0); $('#itTot').textContent = E.items.length ? `الإجمالي: ${t.toLocaleString('en-US')} ريال` : ''; };
  if (viol) {
    $('#its').oninput = e => { const el = e.target; if (el.dataset.i == null) return; E.items[el.dataset.i][el.dataset.p] = el.value.trim(); drawTotal(); };
    $('#its').onclick = e => { const i = e.target.dataset?.rm; if (i == null) return; E.items.splice(i, 1); drawItems(); };
    $('#itAdd').onclick = () => pickItems(kind, E.items, drawItems);
    drawItems();
  }
  /* نوع العمل: الأوامر التي تبدأ بـ4 صيانة وطوارئ، ما لم يغيّره المحرر بيده */
  form.querySelectorAll('[name=work]').forEach(r => r.onchange = () => { E.workTouched = true; });
  form.querySelector('[name=wo_number]').oninput = e => { if (E.workTouched) return;
    form.querySelector(`[name=work][value=${e.target.value.trim().charAt(0) === '4' ? 'mt' : 'cn'}]`).checked = true; };

  /* الصور */
  const drawPhotos = () => { $('#ths').innerHTML = E.photos.map((p, i) => `<div class="thumb"><img src="${esc(p.src)}" alt=""><button type="button" data-ph="${i}" aria-label="حذف الصورة">✕</button></div>`).join(''); };
  $('#ths').onclick = e => { const i = e.target.dataset?.ph; if (i == null) return; const [p] = E.photos.splice(i, 1); if (p.id) E.del.push(p.id); drawPhotos(); };
  $('#phIn').onchange = async e => {
    for (const file of [...e.target.files]) {
      if (E.photos.length >= 4) { toast('الحد 4 صور للمحضر'); break; }
      try { E.photos.push({ src: await shrink(file) }); drawPhotos(); } catch (err) { toast(err.message); }
    }
    e.target.value = '';
  };
  /* توقيع المستلم */
  const drawRs = () => {
    const finger = form.querySelector('[name=sign_mode]:checked').value === 'finger', box = $('#rsBox');
    box.classList.toggle('hidden', !finger);
    box.innerHTML = (E.rsig ? `<img src="${esc(E.rsig)}" alt="توقيع المستلم">` : E.oldRsig ? '<span class="muted">التوقيع محفوظ</span>' : '<span class="muted">لم يوقّع بعد</span>')
      + `<button type="button" class="btn" id="rsBtn">${E.rsig || E.oldRsig ? 'إعادة التوقيع' : 'توقيع المستلم'}</button>`;
    $('#rsBtn').onclick = () => sigPad('توقيع مستلم المحضر', 'سلّم الجوال لممثل المقاول ليوقّع بإصبعه داخل المربع.', async sig => { E.rsig = sig; drawRs(); });
  };
  form.querySelectorAll('[name=sign_mode]').forEach(r => r.onchange = drawRs);
  drawRs();
  if (rec && ((d.photos || []).length || d.rsig)) api('formAssets', { id: rec.id }).then(a => {
    E.photos = [...a.photos.filter(p => p.src && !E.del.includes(p.id)), ...E.photos]; drawPhotos();
  }).catch(() => {});

  form.onsubmit = async e => {
    if (e.submitter?.value !== 'save') return;
    e.preventDefault();
    const v = Object.fromEntries(new FormData(form)), err = m => { $('#fErr').textContent = m; };
    if (viol && !E.items.filter(it => it.text).length) return err('أضف بند مخالفة واحداً على الأقل');
    if (viol && E.items.some(it => it.price && !/^\d+(\.\d+)?$/.test(it.price))) return err('قيمة المخالفة رقم فقط');
    const data = {}; [...more, ...tail, ...recv, { k: 'contractor_note' }].forEach(f => { if (v[f.k] != null) data[f.k] = v[f.k]; });
    data.sign_mode = v.sign_mode;
    if (viol) data.items = E.items.filter(it => it.text).map(({ code, text, cat, price }) => ({ code, text, cat, price }));
    const record = { ...(rec ? { id: rec.id } : {}), kind, date: v.date, time: v.time, office: v.office, contractor: v.contractor, wo_number: v.wo_number,
      work: v.work, status: v.status || '', data, photos_add: E.photos.filter(p => !p.id).map(p => p.src), photos_del: E.del,
      receiver_sig: v.sign_mode === 'finger' ? E.rsig : '' };
    e.submitter.disabled = true; err('جارٍ الحفظ...');
    try {
      const r = await api('saveForm', { record });
      const i = S.Forms.findIndex(x => x.id === r.record.id);
      i >= 0 ? (S.Forms[i] = r.record) : S.Forms.push(r.record);
      dlg.close(); toast(rec ? 'تم حفظ التعديل' : 'صدر المحضر ' + r.record.id); render(); formSheet(r.record);
    } catch (ex) { err(ex.message); e.submitter.disabled = false; }
  };
  dlg.showModal(); form.scrollTop = 0;
}
/* اختيار البنود من جدول المخالفات */
function pickItems(kind, items, done) {
  const list = S.Fines.filter(f => f.kind === kind);
  const b = sheet(`${sheetHead('جدول المخالفات')}
    <input id="pq" type="search" placeholder="ابحث بالنص أو برقم البند" style="margin-bottom:10px">
    <div class="pick" id="pl"></div>
    <div class="actions"><button type="button" class="btn" id="pCustom">بند غير موجود في الجدول</button><button type="button" class="btn primary" data-x>تم</button></div>`);
  const draw = () => {
    const q = $('#pq', b).value.trim();
    const r = list.filter(f => !q || (f.text + ' ' + f.code).includes(q));
    $('#pl', b).innerHTML = r.map(f => { const on = items.some(it => it.code === f.code && it.text === f.text);
      return `<button type="button" data-id="${esc(f.id)}" ${on ? 'disabled' : ''}>${esc(f.text)}
        <div class="p-meta"><span>${esc(f.code)}</span>${f.cat ? `<span>فئة ${esc(f.cat)}</span>` : ''}${f.price ? `<span>${num(f.price)} ريال</span>` : ''}${on ? '<span>✓ مضاف</span>' : ''}</div></button>`; }).join('')
      || `<p class="muted">${list.length ? 'لا نتائج' : 'جدول المخالفات فارغ. يضيفه مدير النظام من الإعدادات.'}</p>`;
  };
  $('#pq', b).oninput = draw;
  $('#pl', b).onclick = e => { const el = e.target.closest('[data-id]'); if (!el || el.disabled) return;
    const f = list.find(x => x.id === el.dataset.id);
    if (items.length >= 12) return toast('الحد 12 بنداً');
    items.push({ code: f.code, text: f.text, cat: f.cat, price: f.price }); draw(); done(); };
  $('#pCustom', b).onclick = () => { items.push({ code: '', text: '', cat: '', price: '', custom: true }); $('#dlg2').close(); done(); };
  draw();
}

/* تفاصيل المحضر وأزراره */
function formSheet(f) {
  if (!f) return;
  const canEdit = isOwner() || (isPdc() && f.author_user === S.user.username);
  const kv = [['النوع', KIND[f.kind]], ['التاريخ', [f.date, f.time].filter(Boolean).join(' – ')], ['المقاول', f.contractor], ['المكتب', f.office],
    ['أمر العمل', f.wo_number], ['نوع العمل', WORK[f.work]], [f.kind === 'meeting' ? 'المحاور' : 'البنود', f.kind === 'meeting' ? f.data.topics : (f.data.items || []).map((it, i) => `${i + 1}. ${it.text}${it.price ? ` (${num(it.price)} ريال)` : ''}`).join('\n')],
    ['الإجمالي', f.total ? num(f.total) + ' ريال' : ''], ['الوصف', f.data.desc], ['الصور', (f.data.photos || []).length || ''], ['الحالة', f.status], ['المحرر', f.author]].filter(x => x[1]);
  const b = sheet(`${sheetHead(f.id)}
    <dl class="kv">${kv.map(([l, v]) => `<dt>${esc(l)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    <div class="sheet-acts">
      <button type="button" class="btn primary" data-a="print">عرض المحضر وطباعته</button>
      ${canEdit ? '<button type="button" class="btn" data-a="edit">تعديل</button>' : ''}
      ${isOwner() ? '<button type="button" class="btn danger" data-a="del">حذف</button>' : ''}
    </div>`);
  b.onclick = async e => { const a = e.target.dataset?.a; if (!a) return;
    if (a === 'print') { e.target.disabled = true; e.target.textContent = 'جارٍ التجهيز...';
      try { await printForm(f); $('#dlg2').close(); } catch (err) { toast(err.message); e.target.disabled = false; e.target.textContent = 'عرض المحضر وطباعته'; } return; }
    $('#dlg2').close();
    if (a === 'edit') editForm(f.kind, f);
    if (a === 'del' && await ask(`حذف المحضر ${f.id} وصوره نهائياً؟ لا يمكن التراجع.`, 'حذف')) {
      try { await api('deleteForm', { id: f.id }); S.Forms = S.Forms.filter(x => x.id !== f.id); render(); toast('تم الحذف'); } catch (err) { toast(err.message); }
    }
  };
}

/* ---------- المحاضر: القوالب والطباعة ---------- */
async function printForm(f) {
  const A = await api('formAssets', { id: f.id });
  $('#prt').innerHTML = formHtml(f, A);
  $('#prtv').classList.remove('hidden');
  $('#prtv').scrollTop = 0;
}
$('#prtClose').onclick = () => { $('#prtv').classList.add('hidden'); $('#prt').innerHTML = ''; };
$('#prtPrint').onclick = () => window.print();

function formHtml(f, A) {
  const d = f.data || {}, e = x => esc(x == null ? '' : x), CT = A.contractor || {}, Lg = A.logos || {};
  const ph = (A.photos || []).map(p => p.src).filter(Boolean), isMt = f.work === 'mt';
  const AP = (A.appr || {})[isMt ? 'mt' : 'cn'] || { t: 'مدير الإدارة', n: '' };
  const sig = A.sig ? `<img class="sig" src="${e(A.sig)}">` : '', rsig = A.rsig ? `<img class="sig" src="${e(A.rsig)}">` : '';
  const WOL = isMt ? 'رقم الإشعار' : 'رقم امر العمل', dpt = String(d.dept || '').trim() || 'الدمام';
  const logos = `<div class="logos">${Lg.r ? `<img src="${e(Lg.r)}">` : '<span></span>'}${Lg.l ? `<img src="${e(Lg.l)}">` : '<span></span>'}</div>`;
  const more = from => ph.length > from ? `<div class="more">${ph.slice(from).map(u => `<img src="${e(u)}">`).join('')}</div>` : '';

  if (f.kind === 'safety') {
    const items = (d.items || []).slice(); while (items.length < 4) items.push({});
    const C = '<colgroup><col style="width:17%"><col style="width:16%"><col style="width:17%"><col style="width:17%"><col style="width:16%"><col style="width:17%"></colgroup>';
    return `<div class="pf saf">${logos}<div class="page"><table>${C}
     <tr class="hbar"><td colspan="6">نموذج محضر مخالفة سلامة</td></tr>
     <tr><td>رقم محضر المخالفة</td><td colspan="5" class="v">${e(f.id)}</td></tr>
     <tr><td>الادارة</td><td class="v">${e(dpt)}</td><td>الدائرة</td><td class="v">${e(f.office)}</td><td>المكتب</td><td class="v">${e(f.office)}</td></tr>
     <tr><td>اسم المقاول</td><td colspan="2" class="v">${e(f.contractor)}</td><td>رقم العقد للمقاول</td><td colspan="2" class="v">${e(CT.contract_no)}</td></tr>
     <tr><td>موقع الزيارة</td><td class="v">${e(d.location)}</td><td>الوقت</td><td class="v">${e(f.time)}</td><td>التاريخ</td><td class="v">${e(f.date)}</td></tr>
     <tr><td>اسم مصدر تصريح العمل</td><td colspan="2" class="v">${e(d.permit_issuer)}</td><td>اسم مستلم تصريح العمل</td><td colspan="2" class="v">${e(d.permit_receiver)}</td></tr>
     <tr><td>اسم ممثل السلامة للمقاول</td><td colspan="2" class="v">${e(CT.safety_rep)}</td><td>${WOL}</td><td colspan="2" class="v">${e(f.wo_number)}</td></tr>
     <tr class="hbar"><td colspan="6">تفاصيل المخالفات</td></tr></table>
     <table><colgroup><col style="width:4%"><col style="width:17%"><col style="width:37%"><col style="width:14%"><col style="width:14%"><col style="width:14%"></colgroup>
     <tr><td class="c">م</td><td class="c">رقم بند المخالفة بالعقد</td><td class="c">رقم ونص المخالفة حسب تصنيف المخالفات</td><td class="c">التكرار</td><td class="c">قيمة المخالفة</td><td class="c">الاجمالي</td></tr>
     ${items.map((it, i) => `<tr style="height:30px"><td class="c">${i + 1}</td><td class="v">${e(it.code)}</td><td class="v">${e(it.text)}</td><td class="v"></td><td class="v">${num(it.price)}</td><td class="v">${num(it.price)}</td></tr>`).join('')}
     <tr><td colspan="5" class="b" style="text-align:left">إجمالي قيمة المخالفات (ريال)</td><td class="v b">${num(f.total)}</td></tr>
     <tr style="height:175px"><td colspan="3" style="vertical-align:top"><div>وصف المخالفات</div><div class="v" style="color:#1F4E9A;text-align:center;margin-top:30px;white-space:pre-wrap">${e(d.desc)}</div>${d.action ? `<div style="margin-top:14px">الإجراء المطلوب: <span style="color:#1F4E9A">${e(d.action)}</span></div>` : ''}</td><td colspan="3" style="vertical-align:top;padding:0">${ph[0] ? `<img class="pimg" src="${e(ph[0])}">` : ''}</td></tr></table>
     <table>${C}<tr class="hbar"><td colspan="6">المصادقة</td></tr>
     <tr style="height:44px"><td>اسم محرر المحضر</td><td class="v">${e(f.author)}</td><td>الرقم الوظيفي</td><td class="v">${e(A.emp_no)}</td><td>التوقيع</td><td class="c">${sig}</td></tr>
     <tr style="height:44px"><td>اسم مستلم المحضر للمقاول</td><td class="v">${e(d.receiver)}</td><td>الرقم الوظيفي/الاقامة</td><td class="v">${e(d.receiver_id)}</td><td>التوقيع</td><td class="c">${rsig}</td></tr>
     <tr><td>الوقت</td><td class="v" colspan="2">${e(f.time)}</td><td>التاريخ</td><td class="v" colspan="2">${e(f.date)}</td></tr>
     <tr class="hbar"><td colspan="6">اعتماد ${e(AP.t)}</td></tr>
     <tr style="height:52px"><td>اسم ${e(AP.t)}</td><td class="v">${e(AP.n)}</td><td>التوقيع</td><td></td><td>التاريخ</td><td></td></tr></table></div>
     <div style="break-inside:avoid"><div style="margin-top:14px">في حالة امتناع المقاول عن التوقيع يتم ذكر السبب</div><div class="line" style="padding-top:4px;color:#1F4E9A;white-space:pre-wrap">${e(d.contractor_note)}</div></div>${more(1)}</div>${isMt ? safHelper(f, d, CT, dpt, Lg.r) : ''}`;
  }

  if (f.kind === 'quality') {
    const K = (a, en, x) => `<td class="k"${x || ''}>${a}<div class="en">${en}</div></td>`, V = (x, a) => `<td class="v"${a || ''}>${x}</td>`;
    const its = (d.items || []).filter(it => it.text || it.code || it.price); if (!its.length) its.push({});
    const loc = [f.wo_number ? (isMt ? 'الإشعار ' : 'أمر العمل ') + f.wo_number : '', f.office, d.location].filter(Boolean).join(' — ');
    const page = (it, i) => { const pic = ph[i] || ph[0];
      return `<div class="pf f26"><div class="page">
       <table><tr><td class="tt" style="height:50px"><div style="display:flex;align-items:center;justify-content:center;position:relative"><span>نموذج محضر مخالفة</span>${Lg.r ? `<img src="${e(Lg.r)}" style="position:absolute;left:30px;max-height:56px">` : ''}</div></td></tr>
       <tr><td class="k b" style="font-size:12px">محضر مخالفة رقم ( ${e(f.id)} ) / Violation Report Number ( ${e(f.id)} )${its.length > 1 ? ` <span style="font-weight:400">— البند ${i + 1} من ${its.length}</span>` : ''}</td></tr></table>
       <table><colgroup><col style="width:23%"><col style="width:30%"><col style="width:21%"><col style="width:26%"></colgroup>
       <tr>${K('اسم المقاول', 'Contractor Name')}${V(e(f.contractor))}${K('تاريخ زيارة التفتيش', 'Inspection Date')}${V(e(f.date))}</tr>
       <tr>${K('رقم المشروع', 'Project / Vendor number')}${V(e(CT.project_no))}${K('وقت الزيارة', 'Inspection Time')}${V(e(f.time))}</tr>
       <tr>${K('رقم عقد المشروع', 'Project contract number')}${V(e(CT.contract_no))}${K('مكان المخالفة', 'Location of violation')}${V(e(loc))}</tr>
       <tr>${K('مدير المشروع', 'Site manager')}${V(e(CT.pm))}${K('ممثل السلامة لدى المقاول بالموقع', 'Contractor Safety Rep.')}${V(e(CT.safety_rep))}</tr>
       <tr><td colspan="4" class="k b" style="font-size:12px">تفاصيل المخالفة ( ☐ سلامة &nbsp; ☑ أخرى ) &nbsp; Details of the violation ( ☐ safety &nbsp; ☑ other )</td></tr></table>
       <table><colgroup><col style="width:33%"><col style="width:13%"><col style="width:54%"></colgroup>
       <tr style="height:44px">${K('رقم بند المخالفة بالعقد', 'Violation Paragraph No. in Contract')}${V(e(it.code || '-'))}<td rowspan="8" class="pic">${pic ? `<img src="${e(pic)}">` : ''}</td></tr>
       <tr>${K('(حسب جدول تصنيف المخالفات) رقم ونص المخالفة', 'Violation Reference and statement (as per violation Classification table)')}${K('قيمة المخالفة', 'Violation Cost')}</tr>
       <tr style="height:52px">${V(e(it.text))}${V(num(it.price))}</tr>
       <tr>${K('(حسب جدول تصنيف الجزاءات) رقم ونص المخالفة', 'Violation Reference and statement (as per Penalties Classification table)')}${K('التكرار', 'Repetition')}</tr>
       <tr style="height:44px">${V(e(it.text))}${V('1')}</tr>
       <tr style="height:44px">${K('(حسب جدول تصنيف الغرامات) فئة الغرامة', 'Fine category (as per fines classifications table)')}${V(e(it.cat))}</tr>
       <tr>${K('الجزاء (حسب التصنيفات والتكرار)', '')}${K('إجمالي قيمة الغرامة (حسب التصنيفات والتكرار)', '')}</tr>
       <tr style="height:44px">${V('1')}${V(num(it.price))}</tr></table>
       <table><tr style="height:64px"><td style="vertical-align:top"><div style="display:flex;justify-content:space-between"><b>وصف المخالفة:</b><b class="blu" style="direction:ltr">Violation description:</b></div><div style="white-space:pre-wrap;margin-top:6px;text-align:center">${e(d.desc)}</div></td></tr></table>
       <table><colgroup><col style="width:24%"><col style="width:26%"><col style="width:22%"><col style="width:28%"></colgroup>
       <tr><td colspan="2" class="k b" style="text-align:right;font-size:12px">المصادقة</td><td colspan="2" class="k b" style="text-align:left;direction:ltr;font-size:12px">Authentication</td></tr>
       <tr><td class="a">محرر المحضر / Violation Recorder</td>${V(e(f.author))}<td class="a">مستلم المحضر / Violation Receiver</td>${V(e(d.receiver))}</tr>
       <tr><td class="a">الرقم الوظيفي / Badge number</td>${V(e(A.emp_no))}<td class="a">رقم الإقامة / ID number</td>${V(e(d.receiver_id))}</tr>
       <tr><td class="a">التاريخ / Date</td>${V(e(f.date))}<td class="a">التاريخ / Date</td>${V(e(f.date))}</tr>
       <tr style="height:46px"><td class="a">التوقيع / Signature</td><td class="v">${sig}</td><td class="a">التوقيع / Signature</td><td class="v">${rsig}</td></tr>
       <tr style="height:40px"><td class="a">اعتماد ${e(AP.t)}</td><td class="v">${e(AP.n)}</td><td class="a">التوقيع / Signature</td><td></td></tr></table>
       <div style="margin-top:8px;font-weight:700;text-decoration:underline;font-size:11px">ملاحظة: في حالة امتناع ممثل المقاول (مدير موقع المشروع أو من ينوبه) عن إستلام المحضر أو توقيعه، يقوم المقاول بكتابة سبب الامتناع أدناه (سبب عدم التوقيع على المخالفة):</div>
       <div style="min-height:46px;border:1px solid #000;margin-top:4px;padding:6px;white-space:pre-wrap;font-size:11px">${e(d.contractor_note)}</div></div></div>`; };
    return its.map(page).join('') + (ph.length > its.length ? `<div class="pf">${more(its.length)}</div>` : '');
  }

  return `<div class="pf mee">${logos}<div class="ttl">محضر إجتماع<span class="no">${e(f.id)}</span></div>
   <table><colgroup><col style="width:12%"><col style="width:26%"><col style="width:11%"><col style="width:14%"><col style="width:16%"><col style="width:21%"></colgroup>
   <tr style="height:48px"><td class="k c">المكان:</td><td class="c" style="font-size:11.5px">${e(d.place)}</td><td class="k c">التاريخ:</td><td class="c">${e(f.date)}</td><td class="k c">${WOL}:</td><td class="c b" style="font-size:15px">${e(f.wo_number)}</td></tr></table>
   <div class="gap"></div>
   <table class="bx"><colgroup><col style="width:18%"><col></colgroup>
   <tr><td class="k" style="border:none">المشروع :</td><td style="border:none;font-size:11.5px">العقد الموحد للإشراف على خدمات شبكات الطاقة – الدمام${f.office ? ' – ' + e(f.office) : ''}</td></tr>
   <tr><td class="k" style="border:none">الإستشارى :</td><td style="border:none;font-size:14px">${e(d.consultant)}</td></tr>
   <tr><td class="k" style="border:none">المقـــاول :</td><td style="border:none;font-size:14px">${e(f.contractor)}</td></tr></table>
   <div class="gap"></div>
   <div class="sec">المحاور</div><div class="pbox c b" style="min-height:160px">${e(d.topics)}</div>
   <div class="sec">مبررات المقاول</div><div class="pbox" style="min-height:130px;font-size:14px">${e(d.justify)}</div>
   <div class="sec">الحضور</div>
   <table><colgroup><col style="width:17%"><col style="width:28%"><col style="width:13%"><col style="width:42%"></colgroup>
   <tr><td class="k">ممثل المقاول :</td><td class="c">${e(d.contractor_rep)}</td><td class="k">التوقيع:</td><td class="sg">${rsig}</td></tr>
   <tr><td class="k">ممثل المالك :</td><td class="c">${e(f.author)}${A.emp_no ? '<br>' + e(A.emp_no) : ''}</td><td class="k">التوقيع:</td><td class="sg">${sig}</td></tr></table>
   ${more(0)}</div>`;
}
/* صفحة «نموذج رصد مخالفة» المرافقة لمحضر السلامة في أعمال الصيانة والطوارئ: تُعلَّم فيها بنود المحضر */
function safHelper(f, d, CT, dpt, logo) {
  const e = x => esc(x == null ? '' : x), Lst = S.Fines.filter(x => x.kind === 'safety'); if (!Lst.length) return '';
  const tk = t => String(t || '').replace(/[ً-ْ\s.\-–()\/،,]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي'), on = {};
  (d.items || []).forEach(it => { const h = Lst.find(x => (it.code && x.code === it.code) || tk(x.text) === tk(it.text)); if (h) on[h.id] = 1; });
  const byNo = (a, b) => String(a.code).localeCompare(String(b.code), 'ar', { numeric: true });
  const box = x => `<td class="c" style="font-size:15px;font-weight:700">${on[x.id] ? '☑' : '☐'}</td>`;
  const B = Lst.filter(x => /ثانيا/.test(x.code)).sort(byNo), A = Lst.filter(x => !/ثانيا/.test(x.code)).sort(byNo);
  return `<div class="pf saf sfh"><div class="logos">${logo ? `<img src="${e(logo)}">` : '<span></span>'}<span></span></div>
   <div style="font-weight:700;font-size:13px;margin:6px 0 8px">نموذج رصد مخالفة لأعمال المقاولين حسب ما ورد في بنود العقد الموحد – ${e(f.id)}</div>
   <div class="page"><table><colgroup><col style="width:13%"><col style="width:20%"><col style="width:16%"><col style="width:18%"><col style="width:13%"><col style="width:20%"></colgroup>
   <tr><td class="g">الإدارة</td><td class="v">${e(dpt)}</td><td class="g">الدائرة / المكتب</td><td class="v">${e(f.office)}</td><td class="g">الموقع</td><td class="v">${e(d.location)}</td></tr>
   <tr><td class="g">التاريخ</td><td class="v">${e(f.date)}</td><td class="g">الوقت</td><td class="v">${e(f.time)}</td><td class="g">اسم المقاول</td><td class="v">${e(f.contractor)}</td></tr>
   <tr><td class="g">رقم المشروع</td><td class="v" colspan="5">${e(CT.project_no)}${f.wo_number ? ' — ' + e(f.wo_number) : ''}</td></tr></table></div>
   <div style="font-size:11px;margin:5px 0 3px">يتم وضع علامة ( ✓ ) على المخالفة التي تم ارتكابها مع تحديد وجود إصابة (نعم/لا). التكرار يحدد بعد الرجوع لسجل المخالفات.</div>
   <div class="page"><table><colgroup><col style="width:5%"><col style="width:19%"><col style="width:52%"><col style="width:8%"><col style="width:8%"><col style="width:8%"></colgroup>
   <tr><td class="g"></td><td class="g c b">رقم المخالفة</td><td class="g c b">وصف المخالفة</td><td class="g c b">تصنيف</td><td class="g c b">تكرار</td><td class="g c b">إصابة</td></tr>
   ${A.map(x => `<tr>${box(x)}<td class="c b" style="font-size:10.5px">${e(x.code)}</td><td style="font-size:10.5px">${e(x.text)}</td><td class="c">${e(x.cat)}</td><td></td><td></td></tr>`).join('')}
   ${B.map((x, i) => `<tr>${box(x)}<td class="c b" style="font-size:10.5px">${e(x.code)}</td><td style="font-size:10.5px;background:#DDEBF7">${e(x.text)}</td>${i ? '' : `<td class="c" colspan="3" rowspan="${B.length}" style="font-size:10.5px">${e(x.note || '')}</td>`}</tr>`).join('')}
   </table></div><div style="margin-top:8px;font-size:11.5px"><b>وصف المخالفة:</b> <span style="color:#1F4E9A;white-space:pre-wrap">${e(d.desc)}</span></div></div>`;
}

/* ---------- الإعدادات (مدير النظام) ---------- */
function renderSettings() {
  const listNames = { office:'المكاتب', violation_type:'أنواع المخالفات', severity:'درجات الخطورة',
    violation_status:'حالات المخالفة', assignment_status:'حالات الإسناد', schedule_status:'حالات الجدول', form_status:'حالات المحضر',
    wo_type:'أنواع أوامر العمل', consultant:'الاستشاريون', contractor:'المقاولون' };
  const openSec = S.setOpen || 'users', AP = S.settings.appr || {}, kindT = { safety: 'سلامة', quality: 'جودة' };
  const sec = (k, t, body) => `<details class="card" data-sec="${k}" ${openSec === k ? 'open' : ''}><summary>${t}</summary><div>${body}</div></details>`;
  $('#view').innerHTML = `<div class="toolbar"><h2>الإعدادات</h2></div><div class="settings">
    ${sec('users', `المستخدمون (${S.Users.length})`, `
      <button class="btn primary block" id="addU" type="button">+ مستخدم</button>
      <p class="muted">المهندس الميداني يُضاف باسمه ورقمه الوظيفي، ثم يرسم توقيعه من جواله: القائمة ← «توقيعي». وكل شركة (استشاري أو مقاول) تحتاج مستخدماً باسم الشركة نفسه كما في القوائم.</p>
      <div class="mini">${S.Users.map(u => `<div class="row"><div><b>${esc(u.name)}</b> <span class="muted">${esc(u.username)}</span><br>
        <span class="muted">${ROLE[u.role] || esc(u.role)} – ${esc(u.company)}${u.emp_no ? ' – ' + esc(u.emp_no) : ''}${u.active ? '' : ' – موقوف'}</span></div>
        <button class="btn sm" type="button" data-u="${esc(u.username)}">تعديل</button></div>`).join('')}</div>`)}
    ${sec('fines', `جدول المخالفات (${S.Fines.length})`, `
      <button class="btn primary block" id="addF" type="button">+ بند</button>
      <p class="muted">البنود التي يختار منها المهندس عند تحرير محضر السلامة أو الجودة.</p>
      <div class="mini">${S.Fines.map(f => `<div class="row"><div>${esc(f.text)}<br><span class="muted">${kindT[f.kind] || ''} · ${esc(f.code)}${f.cat ? ' · فئة ' + esc(f.cat) : ''}${f.price ? ' · ' + num(f.price) + ' ريال' : ''}</span></div>
        <button class="btn sm" type="button" data-f="${esc(f.id)}">تعديل</button></div>`).join('') || '<p class="muted">فارغ. استورد ملف البيانات أو أضف البنود يدوياً.</p>'}</div>`)}
    ${sec('appr', 'سطر الاعتماد في المحاضر', `<form id="apprForm">
      ${['mt', 'cn'].map(k => `<div class="fsec">${WORK[k]}</div>
        <label>المسمّى<input name="${k}_t" value="${esc(AP[k]?.t || '')}" required></label>
        <label>الاسم<input name="${k}_n" value="${esc(AP[k]?.n || '')}"></label>`).join('')}
      <button class="btn primary block">حفظ سطر الاعتماد</button></form>`)}
    ${sec('logos', 'شعارا المحاضر', `<p class="muted">يظهران أعلى المحضر المطبوع. الصورة تُصغَّر تلقائياً.</p>
      ${[['logo_r', 'الشعار الأيمن'], ['logo_l', 'الشعار الأيسر']].map(([k, l]) => `<div class="mini" style="margin-bottom:10px"><div class="row"><div><b>${l}</b><br><img class="logo-prev hidden" id="pv_${k}" alt=""></div>
        <div style="display:flex;gap:6px;flex:none"><label class="btn sm" style="color:var(--ink);margin:0">اختيار<input type="file" accept="image/*" data-logo="${k}" hidden></label>
        <button class="btn sm danger" type="button" data-logox="${k}">حذف</button></div></div></div>`).join('')}`)}
    ${sec('seed', 'استيراد البيانات الأولية', `<p class="muted">ملف واحد (pdc-seed.json) فيه المقاولون وجدول المخالفات وسطر الاعتماد. يُضاف الجديد فقط، وإعادة الاستيراد لا تكرر شيئاً.</p>
      <label class="btn primary block" style="color:var(--pri-ink)">اختيار ملف البيانات<input type="file" id="seedIn" accept=".json,application/json" hidden></label>`)}
    ${sec('lists', 'القوائم', `<p class="muted">قيمة في كل سطر.</p>
      <form id="listsForm">${Object.keys(listNames).map(k =>
        `<label>${listNames[k]}<textarea name="${k}" rows="4">${esc((S.lists[k]||[]).join('\n'))}</textarea></label>`).join('')}
        <button class="btn primary block">حفظ القوائم</button></form>`)}
  </div>`;
  $('#view').querySelectorAll('details[data-sec]').forEach(el => el.ontoggle = () => { if (el.open) S.setOpen = el.dataset.sec; });
  const again = async msg => { await reload(); renderSettings(); toast(msg); };

  /* المستخدمون */
  const userFields = editing => [
    { k:'username', l:'اسم المستخدم (بالإنجليزية)', req:1 },
    { k:'name', l:'الاسم كما يظهر في المحضر', req:1 },
    { k:'role', t:'select', l:'الدور', opts:() => Object.entries(ROLE), req:1 },
    { k:'company', l:'الشركة (مطابقة للقوائم، وللمهندس الميداني تُترك فارغة)' },
    { k:'emp_no', l:'الرقم الوظيفي (لموظفي المالك)', im:'numeric' },
    { k:'email', t:'email', l:'البريد (للتنبيهات)' },
    { k:'pin', t:'password', l: editing ? 'رمز جديد (اتركه فارغاً لعدم التغيير)' : 'الرمز السري (6 خانات فأكثر)', req: !editing },
    { k:'active', t:'select', l:'الحالة', opts:() => ['نشط','موقوف'] }
  ];
  const saveU = async v => { await api('saveUser', { record: { ...v, active: v.active !== 'موقوف' } }); await again('تم حفظ المستخدم'); };
  $('#addU').onclick = () => openForm('مستخدم جديد', userFields(false), { active:'نشط', role:'engineer' }, saveU);
  $('#view').querySelectorAll('[data-u]').forEach(b => b.onclick = () => {
    const u = S.Users.find(x => x.username === b.dataset.u);
    openForm('تعديل مستخدم', userFields(true), { ...u, active: u.active ? 'نشط' : 'موقوف' }, saveU);
  });

  /* جدول المخالفات */
  const fineFields = [
    { k:'kind', t:'select', l:'النوع', opts:() => Object.entries(kindT), req:1 }, { k:'code', l:'رقم البند بالعقد' },
    { k:'text', t:'textarea', l:'نص المخالفة', req:1, full:1 }, { k:'cat', l:'الفئة (A / B / C)' }, { k:'price', l:'القيمة (ريال)', im:'decimal' },
    { k:'note', l:'ملاحظة / جزاء إضافي', full:1 }
  ];
  const saveF = id => async v => { await api('saveRow', { sheet: 'Fines', record: { ...(id ? { id } : {}), ...v } }); await again('تم حفظ البند'); };
  $('#addF').onclick = () => openForm('بند جديد', fineFields, { kind: 'safety' }, saveF(''));
  $('#view').querySelectorAll('[data-f]').forEach(b => b.onclick = () => {
    const f = S.Fines.find(x => x.id === b.dataset.f);
    const s = sheet(`${sheetHead('بند من جدول المخالفات')}<p>${esc(f.text)}</p>
      <div class="sheet-acts"><button type="button" class="btn primary" id="fE">تعديل</button><button type="button" class="btn danger" id="fD">حذف</button></div>`);
    $('#fE', s).onclick = () => { $('#dlg2').close(); openForm('تعديل بند', fineFields, f, saveF(f.id)); };
    $('#fD', s).onclick = async () => { $('#dlg2').close();
      if (!await ask('حذف هذا البند من الجدول؟ المحاضر السابقة لا تتأثر.', 'حذف')) return;
      try { await api('deleteRow', { sheet: 'Fines', id: f.id }); await again('تم الحذف'); } catch (err) { toast(err.message); } };
  });

  /* سطر الاعتماد */
  $('#apprForm').onsubmit = async e => {
    e.preventDefault(); const v = Object.fromEntries(new FormData(e.target));
    try { const r = await api('saveSettings', { settings: { appr: { mt: { t: v.mt_t, n: v.mt_n }, cn: { t: v.cn_t, n: v.cn_n } } } });
      S.settings = r.settings; toast('تم حفظ سطر الاعتماد'); } catch (err) { toast(err.message); }
  };

  /* الشعاران */
  $('#view').querySelectorAll('[data-logo]').forEach(inp => inp.onchange = async () => {
    const file = inp.files[0]; if (!file) return;
    try { const src = await shrink(file, 420, 300000, true); await api('saveSettings', { settings: { [inp.dataset.logo]: src } });
      const pv = $('#pv_' + inp.dataset.logo); pv.src = src; pv.classList.remove('hidden'); toast('تم حفظ الشعار'); } catch (err) { toast(err.message); }
    inp.value = '';
  });
  $('#view').querySelectorAll('[data-logox]').forEach(b => b.onclick = async () => {
    if (!await ask('حذف هذا الشعار من المحاضر؟', 'حذف')) return;
    try { await api('saveSettings', { settings: { [b.dataset.logox]: '' } }); $('#pv_' + b.dataset.logox).classList.add('hidden'); toast('تم الحذف'); } catch (err) { toast(err.message); }
  });

  /* استيراد البيانات */
  $('#seedIn').onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const seed = JSON.parse(await file.text());
      const n = (seed.contractors || []).length, m = (seed.fines || []).length;
      if (!await ask(`في الملف ${n} مقاولاً و${m} بنداً. استيراد الجديد منها؟`, 'استيراد')) return;
      const r = await api('importSeed', { seed });
      await again(`أُضيف ${r.imported.contractors} مقاولاً و${r.imported.fines} بنداً${r.imported.appr ? ' وسطر الاعتماد' : ''}`);
    } catch (err) { toast(err instanceof SyntaxError ? 'الملف ليس ملف بيانات صالحاً' : err.message); }
    e.target.value = '';
  };

  /* القوائم */
  $('#listsForm').onsubmit = async e => {
    e.preventDefault();
    const lists = {}; new FormData(e.target).forEach((v,k) => lists[k] = String(v).split('\n').map(s => s.trim()).filter(Boolean));
    try { const r = await api('saveLists', { lists }); S.lists = r.lists; await reload(); toast('تم حفظ القوائم'); } catch (err) { toast(err.message); }
  };
}

boot();
})();
