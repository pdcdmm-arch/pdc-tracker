/* نظام متابعة المخالفات والإسنادات والجدول اليومي – الواجهة */
(() => {
'use strict';

const S = { token: null, user: null, lists: {}, companies: { consultant: [], contractor: [] },
            Violations: [], Assignments: [], Schedule: [], Users: [], tab: 'dash', sort: {} };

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
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2600); }

/* ---------- تعريف الحقول ---------- */
const L = k => () => S.lists[k] || [];
const CONS = () => S.companies.consultant, CONT = () => S.companies.contractor;
const isOwner = () => S.user?.role === 'owner', isCons = () => S.user?.role === 'consultant';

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
      { k:'penalty', t:'number', l:'قيمة الغرامة (ريال)' },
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
function showLogin() { $('#login').classList.remove('hidden'); $('#app').classList.add('hidden'); }
function showApp() {
  $('#login').classList.add('hidden'); $('#app').classList.remove('hidden');
  const roleName = { owner:'المالك', consultant:'استشاري', contractor:'مقاول' }[S.user.role];
  $('#whoName').textContent = `${S.user.name} – ${roleName} (${S.user.company})`;
  renderTabs(); render();
}
async function reload() {
  const d = await api('bootstrap');
  Object.assign(S, { user: d.user, lists: d.lists, companies: d.companies,
    Violations: d.Violations, Assignments: d.Assignments, Schedule: d.Schedule, Users: d.Users || [] });
}
function logout(silent) {
  if (!silent && S.token) api('logout').catch(() => {});
  S.token = null; store.set('pdc_token', null); showLogin();
}
$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault(); const f = new FormData(e.target); $('#loginErr').textContent = '';
  try {
    const d = await api('login', { username: f.get('username'), pin: f.get('pin') });
    S.token = d.token; store.set('pdc_token', d.token); await reload(); showApp();
  } catch (err) { $('#loginErr').textContent = err.message; }
});
$('#btnLogout').onclick = () => logout();
$('#btnPin').onclick = () => openForm('تغيير الرمز السري', [
  { k:'oldPin', t:'password', l:'الرمز الحالي', req:1 }, { k:'newPin', t:'password', l:'الرمز الجديد (6 خانات فأكثر)', req:1 }
], {}, async v => { await api('changePin', v); toast('تم تغيير الرمز'); });

/* ---------- التبويبات ---------- */
function renderTabs() {
  const tabs = [['dash','لوحة المتابعة'],['Violations','المخالفات'],['Assignments','الإسنادات'],['Schedule','الجدول اليومي']];
  if (isOwner()) tabs.push(['settings','الإعدادات']);
  $('#tabs').innerHTML = tabs.map(([k,l]) => `<button data-t="${k}" class="${S.tab===k?'on':''}">${l}</button>`).join('');
  $('#tabs').onclick = e => { const t = e.target.dataset.t; if (t) { S.tab = t; renderTabs(); render(); } };
}
function render() {
  if (S.tab === 'dash') return renderDash();
  if (S.tab === 'settings') return renderSettings();
  renderTable(S.tab);
}

/* ---------- لوحة المتابعة ---------- */
const isOverdue = v => v.status !== 'مغلقة' && v.due_date && String(v.due_date).slice(0,10) < today();
function renderDash() {
  const V = S.Violations, t = today();
  const open = V.filter(v => v.status !== 'مغلقة');
  const overdue = V.filter(isOverdue);
  const todaySch = S.Schedule.filter(s => String(s.date).slice(0,10) === t);
  const notDone = todaySch.filter(s => s.status === 'لم ينفذ' || s.status === 'مؤجل');
  const activeA = S.Assignments.filter(a => !['منجز','ملغي'].includes(a.status));
  const lateA = activeA.filter(a => a.due_date && String(a.due_date).slice(0,10) < t);
  const penalty = V.reduce((s, v) => s + (Number(v.penalty) || 0), 0);

  const rank = (arr, key) => {
    const m = {}; arr.forEach(v => { const k = v[key] || '—'; m[k] = (m[k] || 0) + 1; });
    const rows = Object.entries(m).sort((a,b) => b[1]-a[1]).slice(0, 10), max = rows[0]?.[1] || 1;
    return rows.length ? `<table class="rank">${rows.map(([k,n]) =>
      `<tr><td>${esc(k)}</td><td>${n}</td><td><div class="bar"><i style="width:${n/max*100}%"></i></div></td></tr>`).join('')}</table>`
      : '<p class="muted">لا توجد بيانات</p>';
  };

  $('#view').innerHTML = `
    <div class="kpis">
      <div class="card kpi bad"><div class="n">${open.length}</div><div class="l">مخالفات مفتوحة</div></div>
      <div class="card kpi bad"><div class="n">${overdue.length}</div><div class="l">مخالفات تجاوزت المهلة</div></div>
      <div class="card kpi"><div class="n">${penalty.toLocaleString('ar-SA')}</div><div class="l">إجمالي الغرامات (ريال)</div></div>
      <div class="card kpi"><div class="n">${activeA.length}</div><div class="l">إسنادات قائمة</div></div>
      <div class="card kpi warn"><div class="n">${lateA.length}</div><div class="l">إسنادات متأخرة</div></div>
      <div class="card kpi ok"><div class="n">${todaySch.length}</div><div class="l">أعمال مجدولة اليوم</div></div>
      <div class="card kpi warn"><div class="n">${notDone.length}</div><div class="l">لم تنفذ / مؤجلة اليوم</div></div>
    </div>
    <div class="grid2">
      <div class="card"><h2>المخالفات المفتوحة حسب المقاول</h2>${rank(open.filter(v=>v.party_type==='مقاول'),'party_name')}</div>
      <div class="card"><h2>المخالفات حسب الاستشاري</h2>${rank(open,'consultant')}</div>
      <div class="card"><h2>المخالفات حسب النوع</h2>${rank(open,'type')}</div>
      <div class="card"><h2>المخالفات حسب المكتب</h2>${rank(open,'office')}</div>
      <div class="card"><h2>المخالفات المتأخرة</h2>${miniList(overdue, v => `${v.id} – ${v.party_name} – ${v.wo_number||''} – ${v.type} (مهلة ${v.due_date})`)}</div>
      <div class="card"><h2>جدول اليوم لم ينفذ</h2>${miniList(notDone, s => `${s.wo_number} – ${s.contractor} – ${s.status}: ${s.reason||''}`)}</div>
    </div>`;
}
const miniList = (arr, f) => arr.length ? `<ul>${arr.slice(0,15).map(x => `<li>${esc(f(x))}</li>`).join('')}</ul>` : '<p class="muted">لا يوجد</p>';

/* ---------- الجداول ---------- */
const statusCls = s => ({ 'مفتوحة':'s-open','لم ينفذ':'s-open','متوقف':'s-open','تحت المعالجة':'s-prog','مؤجل':'s-prog',
  'قيد التنفيذ':'s-prog','معترض عليها':'s-obj','مغلقة':'s-done','منفذ':'s-done','منجز':'s-done' }[s] || '');

function renderTable(name) {
  const d = DEF[name], F = S.filters?.[name] || {};
  const canAdd = isOwner() || isCons();
  const fOpts = k => {
    if (k === 'date') return null;
    return [...new Set(S[name].map(r => r[k]).filter(Boolean))].sort();
  };
  const label = k => (d.fields.find(f => f.k === k)?.l) || (k === 'party_type' ? 'المخالفة على' : k);
  $('#view').innerHTML = `
    <div class="toolbar">
      <h2 style="margin:0 0 0 12px">${d.title}</h2>
      ${canAdd ? `<button class="btn primary" id="add">+ ${d.single}</button>` : ''}
      <input id="q" placeholder="بحث..." value="${esc(F.q||'')}">
      ${d.filters.map(k => k === 'date'
        ? `<input type="date" data-f="date" value="${esc(F.date||'')}" title="التاريخ">`
        : `<select data-f="${k}"><option value="">${esc(label(k))}: الكل</option>${fOpts(k).map(o =>
            `<option ${F[k]===o?'selected':''}>${esc(o)}</option>`).join('')}</select>`).join('')}
      ${name==='Violations' ? `<label style="margin:0"><input type="checkbox" id="od" ${F.od?'checked':''} style="width:auto"> المتأخرة فقط</label>` : ''}
      <button class="btn" id="csv">تصدير Excel (CSV)</button>
      <button class="btn ghost" id="ref">تحديث</button>
    </div>
    <div class="tbl-wrap"><table><thead><tr>${d.cols.map(([k,l]) => `<th data-s="${k}">${l}</th>`).join('')}<th></th></tr></thead>
    <tbody id="tb"></tbody></table></div>
    <p class="muted" id="cnt"></p>`;

  const rows = () => {
    const f = S.filters[name], q = (f.q || '').trim();
    let r = S[name].filter(x =>
      d.filters.every(k => !f[k] || String(x[k]).slice(0, k==='date'?10:999) === f[k]) &&
      (!f.od || isOverdue(x)) &&
      (!q || Object.values(x).join(' ').includes(q)));
    const s = S.sort[name] || { k: d.cols[0][0], dir: -1 };
    r.sort((a,b) => String(a[s.k]).localeCompare(String(b[s.k]), 'ar', { numeric:true }) * s.dir);
    return r;
  };
  const draw = () => {
    const r = rows();
    $('#tb').innerHTML = r.map(x => `<tr>${d.cols.map(([k,,w]) => {
      let v = esc(x[k]);
      if (k === 'status') v = `<span class="pill ${statusCls(x[k])}">${v}</span>`;
      if (k === 'due_date' && name !== 'Schedule' && isOverdue(x)) v = `<span class="overdue">${v}</span>`;
      return `<td class="${w||''}">${v}</td>`; }).join('')}
      <td>${rowActions(name, x)}</td></tr>`).join('') || `<tr><td colspan="${d.cols.length+1}" class="muted">لا توجد سجلات</td></tr>`;
    $('#cnt').textContent = `${r.length} سجل`;
  };
  S.filters = S.filters || {}; S.filters[name] = F;
  draw();

  $('#q').oninput = e => { F.q = e.target.value; draw(); };
  $('#view').querySelectorAll('[data-f]').forEach(el => el.onchange = e => { F[el.dataset.f] = e.target.value; draw(); });
  if ($('#od')) $('#od').onchange = e => { F.od = e.target.checked; draw(); };
  $('#view').querySelector('thead').onclick = e => {
    const k = e.target.dataset.s; if (!k) return;
    const s = S.sort[name]; S.sort[name] = { k, dir: s?.k === k ? -s.dir : 1 }; draw();
  };
  $('#tb').onclick = e => {
    const b = e.target.closest('button[data-a]'); if (!b) return;
    const rec = S[name].find(x => String(x.id) === b.dataset.id);
    if (b.dataset.a === 'edit') editRecord(name, rec);
    if (b.dataset.a === 'resp') respond(rec);
    if (b.dataset.a === 'del') delRecord(name, rec);
  };
  if ($('#add')) $('#add').onclick = () => editRecord(name, null);
  $('#csv').onclick = () => exportCsv(name, rows());
  $('#ref').onclick = async () => { await reload(); render(); toast('تم التحديث'); };
}

function canEditRec(name, r) {
  if (isOwner()) return true;
  if (!isCons() || r.consultant !== S.user.company) return false;
  return name !== 'Violations' || r.party_type === 'مقاول';
}
function rowActions(name, r) {
  const id = esc(r.id); let h = '';
  if (canEditRec(name, r)) h += `<button class="btn sm" data-a="edit" data-id="${id}">تعديل</button> `;
  if (name === 'Violations' && (r.party_name === S.user.company || isOwner()) && r.status !== 'مغلقة')
    h += `<button class="btn sm" data-a="resp" data-id="${id}">رد</button> `;
  if (isOwner()) h += `<button class="btn sm danger" data-a="del" data-id="${id}">حذف</button>`;
  return h;
}

/* ---------- النماذج ---------- */
function openForm(title, fields, values, onSave) {
  const dlg = $('#dlg'), form = $('#dlgForm');
  const input = f => {
    const v = values[f.k] ?? (f.def ? f.def() : '');
    const req = f.req ? 'required' : '';
    if (f.t === 'select') return `<select name="${f.k}" ${req}><option value=""></option>${f.opts().map(o =>
      `<option ${String(v)===o?'selected':''}>${esc(o)}</option>`).join('')}</select>`;
    if (f.t === 'textarea') return `<textarea name="${f.k}" ${req}>${esc(v)}</textarea>`;
    return `<input name="${f.k}" type="${f.t||'text'}" value="${esc(String(v).slice(0, f.t==='date'?10:999))}" placeholder="${esc(f.ph||'')}" ${req}>`;
  };
  form.innerHTML = `<h3>${esc(title)}</h3><div class="fgrid">${fields.map(f =>
    `<label class="${f.full?'full':''}">${esc(f.l)}${f.req?' *':''}${input(f)}</label>`).join('')}</div>
    <p class="err" id="fErr"></p>
    <div class="actions"><button class="btn primary" value="save">حفظ</button><button class="btn" value="cancel" formnovalidate>إلغاء</button></div>`;
  form.onsubmit = async e => {
    if (e.submitter?.value !== 'save') return;
    e.preventDefault();
    const v = Object.fromEntries(new FormData(form));
    try { await onSave(v); dlg.close(); } catch (err) { $('#fErr').textContent = err.message; }
  };
  dlg.showModal();
}

function editRecord(name, rec) {
  const d = DEF[name];
  let fields = d.fields.filter(f => !(f.ownerOnly && !isOwner()));
  if (name === 'Violations' && !isOwner()) fields = fields.map(f => f.k === 'contractor' ? { ...f, req:1 } : f);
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
  if (!confirm(`حذف السجل ${rec.id} نهائياً؟`)) return;
  await api('delete', { sheet: name, id: rec.id });
  S[name] = S[name].filter(x => x.id !== rec.id); toast('تم الحذف'); render();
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

/* ---------- الإعدادات (المالك) ---------- */
function renderSettings() {
  const roleName = { owner:'مالك', consultant:'استشاري', contractor:'مقاول' };
  const listNames = { office:'المكاتب', violation_type:'أنواع المخالفات', severity:'درجات الخطورة',
    violation_status:'حالات المخالفة', assignment_status:'حالات الإسناد', schedule_status:'حالات الجدول',
    wo_type:'أنواع أوامر العمل', consultant:'الاستشاريون', contractor:'المقاولون' };
  $('#view').innerHTML = `
    <div class="grid2">
      <div class="card"><div class="toolbar"><h2 style="margin:0">المستخدمون</h2>
        <button class="btn primary sm" id="addU">+ مستخدم</button></div>
        <div class="tbl-wrap"><table><thead><tr><th>المستخدم</th><th>الاسم</th><th>الدور</th><th>الشركة</th><th>نشط</th><th></th></tr></thead>
        <tbody>${S.Users.map(u => `<tr><td>${esc(u.username)}</td><td>${esc(u.name)}</td><td>${roleName[u.role]||esc(u.role)}</td>
          <td>${esc(u.company)}</td><td>${u.active?'✓':'✗'}</td><td><button class="btn sm" data-u="${esc(u.username)}">تعديل</button></td></tr>`).join('')}</tbody></table></div>
        <p class="muted">كل شركة (استشاري أو مقاول) تحتاج مستخدماً واحداً على الأقل باسم الشركة نفسه كما يظهر في القوائم.</p>
      </div>
      <div class="card"><h2>القوائم</h2><p class="muted">قيمة في كل سطر.</p>
        <form id="listsForm">${Object.keys(listNames).map(k =>
          `<label>${listNames[k]}<textarea name="${k}" rows="4">${esc((S.lists[k]||[]).join('\n'))}</textarea></label>`).join('')}
          <button class="btn primary">حفظ القوائم</button></form>
      </div>
    </div>`;
  const userFields = editing => [
    { k:'username', l:'اسم المستخدم (بالإنجليزية)', req:1 },
    { k:'name', l:'الاسم', req:1 },
    { k:'role', t:'select', l:'الدور', opts:() => ['owner','consultant','contractor'], req:1 },
    { k:'company', l:'الشركة (مطابقة للقوائم)', req:1 },
    { k:'email', t:'email', l:'البريد (للتنبيهات)' },
    { k:'pin', t:'password', l: editing ? 'رمز جديد (اتركه فارغاً لعدم التغيير)' : 'الرمز السري (6 خانات فأكثر)', req: !editing },
    { k:'active', t:'select', l:'الحالة', opts:() => ['نشط','موقوف'] }
  ];
  const saveU = async v => {
    await api('saveUser', { record: { ...v, active: v.active !== 'موقوف' } });
    await reload(); renderSettings(); toast('تم حفظ المستخدم');
  };
  $('#addU').onclick = () => openForm('مستخدم جديد', userFields(false), { active:'نشط' }, saveU);
  $('#view').querySelectorAll('[data-u]').forEach(b => b.onclick = () => {
    const u = S.Users.find(x => x.username === b.dataset.u);
    openForm('تعديل مستخدم', userFields(true), { ...u, active: u.active ? 'نشط' : 'موقوف' }, saveU);
  });
  $('#listsForm').onsubmit = async e => {
    e.preventDefault();
    const lists = {}; new FormData(e.target).forEach((v,k) => lists[k] = String(v).split('\n').map(s => s.trim()).filter(Boolean));
    const r = await api('saveLists', { lists }); S.lists = r.lists; await reload(); toast('تم حفظ القوائم');
  };
}

boot();
})();
