// בדיקות ל-supplements.js: ניקוי הטופס, ימים, רצף, אחוז התמדה, שורת הקיר
// וצביעת התמונות בצבע המאמן. טעינה ב-vm עם window מדומה, בלי document.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, existsSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = f => readFileSync(new URL(f, root), 'utf8').replace(/\r\n/g, '\n');
const ctx = vm.createContext({ window: {} });
vm.runInContext(read('supplements.js'), ctx, { filename: 'supplements.js' });
const S = ctx.window.Supp, J = x => JSON.parse(JSON.stringify(x));

const T = '2026-12-30';                                         // יום רביעי
const ALL = [0, 1, 2, 3, 4, 5, 6];
const sup = (id, x) => ({ id, kind: 'creatine', name: 'קריאטין', dose: '5 גרם', timing: '', remind_at: null, days: ALL, note: '', created_at: '2026-10-01T09:00:00Z', ...x });
const back = (n, from = 0) => Array.from({ length: n }, (_, i) => S.addDays(T, -from - i));
const rows = (id, dates) => dates.map(date => ({ date, taken: [id] }));

test('תאריכים: הוספת ימים ויום בשבוע, גם במעבר חודש ובשעון קיץ', () => {
  assert.equal(S.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(S.addDays('2027-03-27', -1), '2027-03-26');
  assert.equal(S.dow(T), 3);
  assert.equal(S.dow('2027-01-02'), 6);
});

test('לכל סוג תוסף יש שם ותמונה, ולצנצנת ולשייקר יש גם גרסה עם FJ', () => {
  for (const k of S.KINDS) { assert.ok(k.label); assert.ok(existsSync(new URL(`img/supp/${k.img}.webp`, root)), k.img); }
  for (const k of S.KINDS.filter(k => k.fj)) assert.ok(existsSync(new URL(`img/supp/${k.img}-fj.webp`, root)), k.img);
  assert.equal(S.kind('לא קיים').id, 'other');
  assert.equal(S.picFile('whey', true), 'whey-fj');
  assert.equal(S.picFile('whey', false), 'whey');
  assert.equal(S.picFile('omega', true), 'omega');
});

test('ניקוי הטופס: רווחים, אורך, שעה לא תקינה, וימים', () => {
  const ok = J(S.clean({ kind: 'zinc', name: '  אבץ ', dose: ' טבליה אחת ', timing: 'עם ארוחת הערב', remind_at: '20:00', days: [6, 0, 0, 9], note: 'x'.repeat(900) }));
  assert.deepEqual(ok.row, { kind: 'zinc', name: 'אבץ', dose: 'טבליה אחת', timing: 'עם ארוחת הערב', remind_at: '20:00', days: [0, 6], note: 'x'.repeat(300) });
  assert.equal(S.clean({ kind: 'zinc', name: '   ' }).error, 'name');
  assert.equal(S.clean({ kind: 'zinc', name: 'אבץ', days: [] }).error, 'days');
  assert.equal(S.clean({ kind: 'bad', name: 'x' }).row.kind, 'other');
  assert.equal(S.clean({ kind: 'zinc', name: 'אבץ', remind_at: '25:00' }).row.remind_at, null);
  assert.equal(S.clean({ kind: 'zinc', name: 'אבץ', remind_at: '08:30:00' }).row.remind_at, '08:30');
  assert.deepEqual(J(S.clean({ kind: 'zinc', name: 'אבץ' }).row.days), ALL);
});

test('רצף: היום שעוד לא סומן לא שובר, אתמול שלא סומן כן', () => {
  const s = sup('a');
  assert.equal(S.streak(s, S.takenMap(rows('a', back(5))), T), 5);
  assert.equal(S.streak(s, S.takenMap(rows('a', back(4, 1))), T), 4);
  assert.equal(S.streak(s, S.takenMap(rows('a', back(4, 2))), T), 0);
  assert.equal(S.streak(s, S.takenMap([]), T), 0);
  assert.equal(S.streak(s, S.takenMap(rows('b', back(5))), T), 0);
});

test('רצף: יום שהתוסף לא מתוכנן בו לא שובר ולא נספר', () => {
  const s = sup('a', { days: [0, 2, 4] });                       // ראשון, שלישי, חמישי
  const map = S.takenMap(rows('a', ['2026-12-29', '2026-12-27', '2026-12-24', '2026-12-22']));
  assert.equal(S.streak(s, map, T), 4);
  assert.equal(S.dueOn(s, T), false);
});

test('היום: רק מה שמתוכנן, לפי שעה, ומי בלי שעה בסוף', () => {
  const list = [sup('n', { created_at: '2026-10-01T08:00:00Z' }), sup('late', { remind_at: '22:00:00' }), sup('early', { remind_at: '08:00:00' }), sup('off', { days: [5] })];
  const d = S.day(list, S.takenMap([{ date: T, taken: ['late', 'ghost'] }]), T);
  assert.deepEqual(J(d.items.map(x => x.s.id)), ['early', 'late', 'n']);
  assert.equal(d.done, 1); assert.equal(d.total, 3);
  assert.deepEqual(J(d.items.map(x => x.on)), [false, true, false]);
});

test('שבעת הימים האחרונים: מסתיימים היום, עם סימון ועם "לא מתוכנן"', () => {
  const w = J(S.week(sup('a', { days: [0, 1, 2, 3, 4, 5] }), S.takenMap(rows('a', [T, '2026-12-28'])), T));
  assert.equal(w.length, 7);
  assert.deepEqual(w.map(x => x.letter), ['ה', 'ו', 'ש', 'א', 'ב', 'ג', 'ד']);
  assert.deepEqual(w.map(x => x.on), [false, false, false, false, true, false, true]);
  assert.equal(w[2].due, false);
  assert.deepEqual([w[5].edit, w[6].edit, w[4].edit], [true, true, false]);   // אתמול והיום ניתנים לסימון
});

test('הימים במילים', () => {
  assert.equal(S.daysText({ days: ALL }), '');
  assert.equal(S.daysText({ days: [0, 1, 2, 3, 4, 5] }), 'כל יום חוץ משבת');
  assert.equal(S.daysText({ days: [1, 2, 3, 4, 5, 6] }), 'כל יום חוץ מיום ראשון');
  assert.equal(S.daysText({ days: [2] }), 'ביום שלישי');
  assert.equal(S.daysText({ days: [6] }), 'בשבת');
  assert.equal(S.daysText({ days: [4, 0, 2] }), "ימים א', ג', ה'");
});

test('פריסת האריחים: תמיד שורות מלאות', () => {
  for (let n = 1; n <= 12; n++) {
    const sp = J(S.spans(n)); let row = 0;
    assert.equal(sp.length, n);
    for (const x of sp) { row += x; assert.ok(row <= 6, `n=${n}`); if (row === 6) row = 0; }
    assert.equal(row, 0, `n=${n}`);
  }
  assert.deepEqual(J(S.spans(5)), [3, 3, 2, 2, 2]);
});

test('התמדה: מיום ההוספה, והיום ויום ההוספה נספרים רק אם סומנו', () => {
  const s = sup('a', { created_at: '2026-12-27T10:00:00Z' });
  assert.deepEqual(J(S.kept(s, S.takenMap(rows('a', ['2026-12-28', '2026-12-29'])), T)), { done: 2, due: 2 });
  assert.deepEqual(J(S.kept(s, S.takenMap(rows('a', ['2026-12-28', T])), T)), { done: 2, due: 3 });
  assert.deepEqual(J(S.kept(s, S.takenMap(rows('a', ['2026-12-27'])), T)), { done: 1, due: 3 });
  assert.deepEqual(J(S.kept(sup('a'), S.takenMap(rows('a', back(20))), T)), { done: 14, due: 14 });
  assert.deepEqual(J(S.kept(sup('a', { created_at: T + 'T07:00:00Z' }), S.takenMap([]), T)), { done: 0, due: 0 });
});

test('סימון לפני יום ההוספה לא מנפח את האחוז', () => {
  const s = sup('a', { created_at: '2026-12-29T10:00:00Z' });
  const k = S.kept(s, S.takenMap(rows('a', back(5))), T);
  assert.ok(k.done <= k.due);
});

test('קיר: מי ששכח ראשון, מי שסיים אחרון, והטקסט לפי המין', () => {
  const c = (name, gender) => ({ email: name, name, gender });
  const list = [sup('a'), sup('b')], old = back(6, 5);
  const both = ds => ds.map(date => ({ date, taken: ['a', 'b'] }));
  const forgot = S.wallRow(c('רון', 'male'), list, both(old), T);
  assert.equal(forgot.status, 'forgot');
  assert.equal(S.wallText(forgot), 'לא סימן כבר 4 ימים');
  assert.equal(S.wallText(S.wallRow(c('דנה', 'female'), list, both(back(6, 2)), T)), 'לא סימנה אתמול');
  const part = S.wallRow(c('גל', 'male'), list, [...both(back(6, 1)), { date: T, taken: ['a'] }], T);
  assert.equal(part.status, 'part'); assert.equal(S.wallText(part), 'עוד אחד להיום');
  const wait = S.wallRow(c('נוי', 'male'), list, both(back(6, 1)), T);
  assert.equal(wait.status, 'part'); assert.equal(S.wallText(wait), 'עוד 2 להיום');
  const done = S.wallRow(c('טל', 'male'), list, both(back(6)), T);
  assert.equal(done.status, 'done'); assert.equal(S.wallText(done), 'הכול נלקח היום');
  assert.equal(done.pct, Math.round(6 / 14 * 100));
  const rest = S.wallRow(c('בר', 'male'), [sup('a', { days: [5] })], rows('a', ['2026-12-25']), '2026-12-28');
  assert.equal(rest.status, 'rest'); assert.equal(S.wallText(rest), 'אין תוספים להיום');
  assert.deepEqual(J(S.sortWall([done, rest, part, forgot]).map(r => r.status)), ['forgot', 'part', 'done', 'rest']);
  assert.equal(S.wallRow(c('ים', 'male'), [], [], T), null);
});

test('תוסף שנוסף אתמול בערב: היום אף אחד עוד לא שכח', () => {
  const s = sup('a', { created_at: '2026-12-29T19:30:00Z' }), r = S.wallRow({ email: 'x', name: 'x' }, [s], [], T);
  assert.equal(r.status, 'part'); assert.equal(r.pct, null); assert.equal(r.missed, 0);
  assert.equal(S.wallRow({ email: 'x', name: 'x' }, [s], [], S.addDays(T, 1)).status, 'forgot');
});

test('שינוי ימי השבוע: הרצף והאחוז לא נהרסים, ומי שלקח לא הופך לשכחן', () => {
  const sundays = ['2026-12-27', '2026-12-20', '2026-12-13', '2026-12-06'];
  const s = sup('a', { days_since: T });                          // היה רק ימי ראשון, והיום שונה לכל יום
  const map = S.takenMap(rows('a', sundays));
  assert.equal(S.streak(s, map, T), 4);
  assert.deepEqual(J(S.kept(s, map, T)), { done: 0, due: 0 });
  assert.equal(S.wallRow({ email: 'x', name: 'x' }, [s], rows('a', sundays), T).status, 'part');
  assert.equal(S.streak(sup('a', { days_since: T }), S.takenMap(rows('a', back(5, 10))), T), 0);   // הפסקה של יותר משבוע
});

test('מי שלא סימן יותר ממה שהדף טוען: "כבר חודש", ולא מספר מומצא', () => {
  const r = S.wallRow({ email: 'x', name: 'x' }, [sup('a')], [], T);
  assert.equal(r.missed, 30); assert.equal(S.wallText(r), 'לא סימן כבר חודש');
});

test('קיר: תוסף שנוסף היום לא הופך אף אחד לשכחן, ואין לו עדיין אחוז', () => {
  const r = S.wallRow({ email: 'x', name: 'x' }, [sup('a', { created_at: T + 'T06:00:00Z' })], [], T);
  assert.equal(r.status, 'part'); assert.equal(r.pct, null);
});

const CY = { status: 'blast', start_date: '2026-12-01', compounds: [
  { name: ' חומר א ', unit: 'מ״ג', days: ['', '', '', '100', '', '', '100'] },        // רביעי, שבת
  { name: 'חומר ב', unit: 'מ״ל', days: ['0.3', '', '', '0.2', '', '', ''] },
  { name: 'טבליות', unit: 'כדורים', days: ['1', '1', '1', '1', '1', '1', '1'] },
  { name: 'ישן', dose: '250', inj_per_week: 2 },
  { name: '', unit: 'מ״ג', days: ['5', '', '', '', '', '', ''] },
] };

test('זריקות: רק חומר עם ימים, בלי כדורים, ורק ביום שלו', () => {
  const l = S.shots(CY, T);
  assert.deepEqual(J(l.map(s => [s.id, s.dose])), [['shot:חומר א', '100 מ״ג'], ['shot:חומר ב', '0.2 מ״ל']]);
  assert.deepEqual(J(S.shots(CY, '2026-12-31').map(s => s.dose)), ['', '']);
  assert.equal(S.day(l, S.takenMap([]), '2026-12-31').total, 0);
  assert.equal(S.day(l, S.takenMap([]), T).total, 2);
  assert.equal(S.doseText(l[0]), '100 מ״ג');
  assert.equal(S.doseText(l[1]), "א' 0.3, ד' 0.2 מ״ל");
  for (const x of [null, {}, { ...CY, status: 'natural' }, { ...CY, status: 'off_cycle' }, { ...CY, start_date: '2027-01-05' }, { ...CY, compounds: null }]) assert.deepEqual(J(S.shots(x, T)), []);
});

test('זריקות: ראשונות בכרטיס, הסימון נכנס לאותה מפה, ולא נשמרות כתוסף', () => {
  const l = S.shots(CY, T), map = S.addShots(S.takenMap(rows('a', [T])), [{ date: T, taken: ['חומר א'] }]);
  const d = S.day([sup('a', { remind_at: '08:00' }), ...l], map, T);
  assert.deepEqual(J(d.items.map(x => x.s.id)), ['shot:חומר א', 'shot:חומר ב', 'a']);
  assert.equal(d.done, 2);
  assert.equal(S.clean({ kind: 'shot', name: 'x' }).row.kind, 'other');
  assert.equal(S.picFile('shot', true), 'shot');
  assert.ok(existsSync(new URL('img/supp/shot.webp', root)));
});

test('צביעה: חלק של המותג מקבל את הצבע, הברק נשאר בהיר, ומה שלא במסכה לא משתנה', () => {
  const px = (v, r, g) => Uint8ClampedArray.from([v, v, v, 255, r, g, 0, 255]);
  const run = (v, r, g, brand = [6, 182, 212], trim = [118, 211, 230]) => { const d = px(v, r, g); S.tint(d, 2, 1, brand, trim); return [...d.slice(0, 4)]; };
  assert.deepEqual(run(120, 0, 0), [120, 120, 120, 255]);
  const mid = run(150, 255, 0); assert.ok(mid[2] > mid[0] + 90, 'cyan: ' + mid);
  const hi = run(255, 255, 0); assert.ok(hi[0] > 170, 'highlight stays light: ' + hi);
  const dark = run(20, 255, 0); assert.ok(dark[2] < 60, 'shadow stays dark: ' + dark);
  const trim = run(150, 0, 255); assert.ok(trim[2] > trim[0], 'trim: ' + trim);
  const white = run(150, 255, 0, [255, 255, 255], [255, 255, 255]); assert.ok(white[0] === white[1] && white[1] === white[2]);
});

test('צבעים מה-CSS: "6,182,212" ו-#hex, ובלי צבע מאמן הכתום והזהב', () => {
  assert.deepEqual(J(S.colors('6,182,212', '#76d3e6')), { brand: [6, 182, 212], trim: [118, 211, 230] });
  assert.deepEqual(J(S.colors('', '')), { brand: [255, 107, 0], trim: [255, 198, 92] });
  assert.deepEqual(J(S.colors('abc', 'red')), { brand: [255, 107, 0], trim: [255, 198, 92] });
});

test('הזמנה: רק תוספי תזונה. זריקות, הורמונים, תרופות ופפטידים לא נכנסים', () => {
  for (const name of ['קריאטין', 'אבקת חלבון', 'אומגה 3', 'מגנזיום גליצינט', 'אבץ', 'ויטמין D', 'אשווגנדה KSM-66', 'גלוטמין', 'קפאין', 'כורכום', 'clean whey', 'Omega']) assert.ok(S.canOrder({ name }), name);
  for (const name of ['פפטיד רטא', 'פפטיד GHK-Cu', 'GHK-Cu', 'BPC-157', 'הורמון גדילה', 'טסט אנטט', 'טסטוסטרון', 'npp', 'HGH', 'Reta', 'אוזמפיק', 'סארמס', 'קלנבוטרול', 'insulin']) assert.ok(!S.canOrder({ name }), name);
  assert.ok(!S.canOrder({ name: 'קריאטין', shot: 'x' }));
});

test('הזמנה: אותו תוכן בווצאפ ובצ\'אט, ושורה אחת למאמן', () => {
  const it = [{ name: 'קריאטין', qty: 1 }, { name: 'אומגה 3', qty: 2 }];
  assert.equal(S.orderText(it, { coach: 'הלל שלי', name: 'נועם ברק' }), 'היי הלל, אשמח להזמין תוספים:\n• קריאטין\n• אומגה 3 (2 יחידות)\n\nנועם ברק');
  assert.ok(S.orderText(it, { coach: 'FJ — הלל שלי', name: '' }).startsWith('היי, אשמח'));
  assert.ok(S.orderText(it).startsWith('היי, אשמח'));
  assert.equal(S.orderChat(it), S.ORDER_TAG + ':\n• קריאטין\n• אומגה 3 (2 יחידות)');
  assert.equal(S.orderItems(S.orderChat(it)), 'קריאטין, אומגה 3 (2 יחידות)');
  assert.equal(S.orderItems('מה קורה'), '');
});
