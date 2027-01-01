// בדיקות סטטיות: התוספים מחוברים לשני המסכים, נשמרים במטמון, נצבעים בצבע המאמן,
// וההרשאות במסד לא נפתחו יותר מהנדרש.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const dash = read('dashboard.html'), coach = read('coach.html'), ui = read('supplements-ui.js'), sql = read('supabase/migrations/2026-12-31_supplements.sql');
const count = (s, x) => s.split(x).length - 1;

test('הקבצים נטענים פעם אחת, אחרי מה שהם צריכים, ונשמרים במטמון', () => {
  for (const [n, s] of [['dashboard', dash], ['coach', coach]]) {
    const at = f => { const t = `<script src="${f}"></script>`; assert.equal(count(s, t), 1, n + ' ' + f); return s.indexOf(t); };
    assert.ok(at('app-nav.js') < at('supplements-ui.js'), n); assert.ok(at('supplements.js') < at('supplements-ui.js'), n);
  }
  const sw = read('sw.js');
  for (const f of ['supplements.js', 'supplements-ui.js']) assert.ok(sw.includes(`'./${f}',`), f);
});

test('הצבעים רק מצבע המאמן: אין צבע כתום או זהב קבוע מחוץ לברירת המחדל', () => {
  const css = ui.slice(ui.indexOf('const CSS'), ui.indexOf('function css()')).replace(/var\(--orange-rgb,255,107,0\)/g, '').replace('var(--orange-light,#ffd36b)', '');
  assert.doesNotMatch(css, /255,\s*107|ff6b00|ffd36b|ffd700/i);
});

test('החלפת צבע מציירת מחדש, אצל המתאמן ואצל המאמן', () => {
  assert.match(dash, /applyPwaBranding\(b\);\n    renderHomeSupp\(\);/);
  assert.match(coach, /_suppBrands = \{\};/);
});

test('בלי הטבלאות הכול מוסתר', () => {
  assert.match(dash, /<div id="hl-supp" style="display:none;"><\/div>/);
  assert.match(dash, /id="prof-row-supp" onclick="openSupplements\(\)" hidden/);
  assert.match(coach, /id="supp-card" style="display:none;"/);
});

test('המסד: אין גישה בלי התחברות, אין מחיקה ואין כתיבה ישירה לסימונים', () => {
  assert.match(sql, /REVOKE ALL ON public\.supplements, public\.supplement_days, public\.supplement_prefs FROM anon, authenticated;/);
  assert.equal(count(sql, 'ENABLE ROW LEVEL SECURITY'), 3);
  assert.doesNotMatch(sql, /GRANT[^;]*DELETE[^;]*TO authenticated/);
  assert.doesNotMatch(sql, /GRANT[^;]*(INSERT|UPDATE)[^;]*supplement_days[^;]*TO authenticated/);
  assert.doesNotMatch(sql, /GRANT[^;]*(INSERT|UPDATE) \([^)]*(reminded_on|days_since)/);
  for (const f of ['supplement_reminders_list()', 'supplement_reminders_claim()']) assert.ok(sql.includes(`FUNCTION public.${f}`) && new RegExp(`REVOKE ALL ON FUNCTION public\\.${f.replace(/[()]/g, '\\$&')}\\s+FROM public, anon, authenticated`).test(sql), f);
});

test('הקיר: לחיצות ישנות מתנקות, ומי שבהקפאה לא נספר כשכחן', () => {
  assert.match(coach, /body\.innerHTML = '';\n    body\.onclick = null;/);
  assert.match(coach, /list\.filter\(c => !\(c\.frozen_until && c\.frozen_until >= today\)\)\.map\(c => Supp\.wallRow/);
});

test('זריקות: נפרדות מהתוספים, בלי התראה עם שם של חומר ובלי כתיבה ישירה', () => {
  const cy = read('supabase/migrations/2026-12-31b_cycle_days.sql'), push = read('supabase/functions/supplement-remind/index.ts');
  assert.match(cy, /REVOKE ALL ON public\.cycle_days FROM anon, authenticated;/);
  assert.doesNotMatch(cy, /GRANT[^;]*(INSERT|UPDATE|DELETE)[^;]*TO authenticated/);
  assert.match(cy, /status NOT IN \('natural', 'off_cycle'\)/);
  assert.doesNotMatch(push + sql, /cycle_days|FROM cycles|from\('cycles'\)/);
  assert.match(dash, /clientData\.age < 18/);
  assert.doesNotMatch(coach.slice(coach.indexOf('async function wallSupplements'), coach.indexOf('function wallTabs')), /cycle/);
});

test('אין מפתח או מספר טלפון בקבצים (הריפו ציבורי)', () => {
  for (const s of [ui, sql, read('supplements.js'), read('supabase/functions/supplement-remind/index.ts')]) {
    assert.doesNotMatch(s, /eyJ[A-Za-z0-9_-]{20,}|sb_secret|os_v2_/);
    assert.doesNotMatch(s, /05\d-?\d{3}-?\d{4}|9725\d{8}/);
  }
});

test('הזמנה: הווצאפ נפתח לפני כל המתנה, ההודעה בצ\'אט נשלחת תמיד, ולעצמאי אין כפתור', () => {
  const fn = dash.slice(dash.indexOf('async function sendSuppOrder'), dash.indexOf('/* הסימון מופיע מיד, וחוזר לאחור'));
  assert.ok(fn.indexOf('window.open(') > 0 && fn.indexOf('window.open(') < fn.indexOf('await '));
  assert.match(fn, /if \(_coachWa && !again\) window\.open/);
  assert.match(fn, /from\('messages'\)\.insert\(\{ coach_email: clientData\.coach_email, client_email: currentEmail, sender_email: currentEmail/);
  assert.match(dash, /const suppCanOrder = \(\) => !isFreelancer\(\)/);
  assert.match(ui, /const p = o\.onSend\(it, tried\);[^\n]*\n\s*busy = true/);
});
