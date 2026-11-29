/* محاكاة Google Sheet و Apps Script لتشغيل Code.gs محلياً. تستخدمها الاختبارات وخادم التجربة المحلي. */
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');

function makeEnv(pin, opts = {}) {
  // محاكاة: الخلية التي ليست نصاً عادياً تحوّل التاريخ/الوقت كما يفعل Google Sheets
  const sheets = {};
  const mkSheet = name => {
    const s = { name, rows: [], fmt: {}, maxRows: 1000,
      getLastRow() { let n = this.rows.length; while (n && this.rows[n-1].every(v => v === '')) n--; return n; },
      getMaxRows() { return this.maxRows; },
      getLastColumn() { return Math.max(0, ...this.rows.map(r => r.length)); },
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


module.exports = { makeEnv };
