// בדיקות ל-muscle-map.js: תרגיל → שריר, ספירת סטים, עוצמת ההארה, "הכי חסר",
// רצף השבועות ושורת הקיר. טעינה ב-vm עם window מדומה, בלי document.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, statSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = f => readFileSync(new URL(f, root), 'utf8');
function load() {
  const ctx = vm.createContext({ window: {} });
  vm.runInContext(read('muscle-map.js'), ctx, { filename: 'muscle-map.js' });
  return ctx.window.MuscleMap;
}
const J = x => JSON.parse(JSON.stringify(x));
const DB = JSON.parse(read('strength_exercises.json'));
const M = load(); M.setLibrary(DB);
const S = (n, type = 'working', done = true) => Array.from({ length: n }, () => (done ? { set_type: type, weight: '50', reps: '10', completed: true } : { set_type: type, reps_min: 8, reps_max: 12 }));
const ex = (name, n, done) => ({ name, sets: S(n, 'working', done) });
const d = n => J(M.resolve(n)).d;

test('כל תרגיל במאגר מזוהה', () => {
  for (const e of DB) {
    const a = M.resolve(e.name);
    assert.ok(a, e.name);
    for (const k of [...a.d, ...a.i]) assert.ok(M.KEYS.includes(k), e.name + ' → ' + k);
  }
  assert.deepEqual(d('היפ טראסט עם מוט'), ['glutes']);
});

test('המאמן והמתאמן מקבלים את אותו מאגר מלא, ולא את exerciseLibrary שיש בו רק שריר אחד', () => {
  assert.match(read('coach.html'), /MuscleMap\.setLibrary\(raw\.concat\(/);
  assert.doesNotMatch(read('coach.html'), /setLibrary\(exerciseLibrary/);
  assert.match(read('dashboard.html'), /MuscleMap\.setLibrary\(exerciseDB\)/);
});

test('שמות שהמאמן כותב בעצמו', () => {
  assert.deepEqual(d('חתירה בטיבר'), ['lats']);
  assert.deepEqual(d('פרפר אחורי בכבלים (כתף אחורית)'), ['deltR']);
  assert.deepEqual(d('כפיפת ברכיים במכונה שכיבה'), ['hams']);
  assert.deepEqual(d('פשיטת מרפקים בכבל מעל הראש'), ['triceps']);
  assert.deepEqual(d('פטישים בחבל'), ['biceps']);
  assert.deepEqual(d('מכונת מקרבים'), ['adduct']);
  assert.deepEqual(d('מכונת מקרבים (פתיחה)'), ['abduct']);
  assert.deepEqual(d('RDL במוט'), ['hams']);
  assert.deepEqual(d('היפ טראסט כבד'), ['glutes']);
  assert.deepEqual(d('לחיצת כתפיים בסמית׳'), ['deltF']);
  assert.deepEqual(d('לחיצת חזה בשיפוע חיובי במכונת האמר'), ['chestU']);   // "האמר" הוא מכונה, לא פטיש
  assert.deepEqual(d('פלאנק'), ['abs']);                                    // לא "לאנ"
  assert.equal(M.resolve('מ'), null); assert.equal(M.resolve(''), null); assert.equal(M.resolve(null), null);
});

test('שם מדויק במאגר קודם לכלל, והכלל מוסיף את העוזרים', () => {
  assert.deepEqual(d('הרחקות כתפיים במכונה'), ['deltR']);      // Rear Delt Reverse Fly (Machine)
  assert.deepEqual(d('הרחקת כתפיים במכונה'), ['deltS']);
  const r = J(M.resolve('לחיצת חזה בשכיבה עם מוט'));
  assert.deepEqual(r.d, ['chest']); assert.deepEqual(r.i, ['triceps', 'deltF']);
});

test('תרגיל שרק הסרטון שלו מזהה אותו נזכר מהתוכנית גם ליומן', () => {
  const N = load(); N.setLibrary(DB);
  const demo = DB.find(e => e.name === 'לחיצת כתפיים בישיבה עם מוט').id, name = 'התרגיל של הלל';
  assert.equal(N.resolve(name), null);
  N.planTally([{ exercises: [{ name, demo_ex_id: demo, sets: S(3, 'working', false) }] }]);
  assert.deepEqual(J(N.resolve(name)).d, ['deltF']);
});

test('ספירת סטים: בלי חימום, דרופ הוא המשך, וביומן רק מה שנעשה', () => {
  assert.equal(M.countSets([...S(2, 'warm_up'), ...S(3)]), 3);
  assert.equal(M.countSets([...S(1, 'warmup'), ...S(2)]), 2);
  assert.equal(M.countSets([...S(3), ...S(2, 'drop')]), 3);
  assert.equal(M.countSets([...S(1, 'drop'), ...S(1)]), 2);                 // דרופ ראשון הוא סט
  assert.equal(M.countSets(S(4, 'working', false), true), 0);
  assert.equal(M.countSets([{ weight: '', reps: '8' }, { weight: '', reps: '' }, { completed: true }], true), 2);
  /* סימון ואז ביטול: המספרים נשארים בשורה, והסט לא נספר באימון החי */
  assert.equal(M.countSets([{ weight: '40', reps: '10', completed: false }, { completed: true }], 'ticked'), 1);
  assert.equal(M.countSets('4x8'), 4); assert.equal(M.countSets(3), 3); assert.equal(M.countSets(undefined), 0);
});

const PLAN = [
  { name: 'א', exercises: [ex('לחיצת חזה בשכיבה עם מוט', 4, false), ex('פשיטת מרפקים בפולי עליון', 3, false)] },
  { name: 'ב', exercises: [ex('חתירה במכונה', 4, false), ex('כפיפת מרפקים עם מוט', 3, false)] },
  { name: 'ג', exercises: [ex('לחיצת רגליים במכונה', 5, false), ex('דדליפט רומני', 4, false)] },
  { name: 'ד', exercises: [ex('לחיצת כתפיים (ארנולד)', 4, false), ex('כפיפות בטן', 3, false)] },
];
const doDay = (i, date) => ({ log_date: date, day_name: PLAN[i].name, exercises: PLAN[i].exercises.map(e => ex(e.name, e.sets.length)) });

test('שבוע מלא = כל השרירים שבתוכנית בזהב, ורק הם', () => {
  const plan = M.planTally({ active: PLAN }), all = M.weekTally([0, 1, 2, 3].map(i => doDay(i, '2026-12-2' + (7 + i % 3))), '2026-12-27');
  const lv = M.levels(all, plan);
  assert.deepEqual(Object.keys(lv).sort(), Object.keys(plan.eff).sort());
  Object.values(lv).forEach(v => assert.equal(v, 1));
  assert.equal(lv.calves, undefined);
  assert.equal(all.total, plan.total);
  assert.deepEqual(J(M.gap(all, plan)), { state: 'done' });
});

test('קבוצה עם שני ראשים נספרת פעם אחת, ועוזר מדליק בלי להיכנס למספרים', () => {
  const t = M.tally([ex('לחיצת כתפיים (ארנולד)', 4)], true);
  assert.equal(t.groups.delts, 4); assert.equal(t.groups.triceps, undefined);
  assert.equal(t.eff.deltF, 4); assert.equal(t.eff.triceps, 2);
  assert.equal(t.helped.triceps[0].sets, 4);
});

test('באימון בודד שריר עוזר נעצר ולא מתמלא לפני העיקרי', () => {
  const plan = M.tally([ex('לחיצת חזה בשכיבה עם מוט', 4, false)], false), done = M.tally([ex('לחיצת חזה בשכיבה עם מוט', 4)], true);
  const lv = M.levels(done, plan, 0.4);
  assert.equal(lv.chest, 1); assert.equal(lv.triceps, 0.4);
  assert.equal(M.levels(done, plan).triceps, 1);
});

test('הכי חסר: הפער הגדול ביותר, יחיד ורבים, ובלי תוכנית', () => {
  const plan = M.planTally(PLAN);
  const g = M.gap(M.weekTally([doDay(0, '2026-12-27')], '2026-12-27'), plan);
  assert.deepEqual(J(g), { state: 'gap', id: 'quads', label: 'ארבע ראשי', left: 5 });
  assert.equal(M.gapText(g), 'הכי חסר השבוע: ארבע ראשי, עוד 5 סטים');
  assert.equal(M.gapText({ state: 'gap', label: 'בטן', left: 1 }), 'הכי חסר השבוע: בטן, עוד סט אחד');
  assert.equal(M.gap(M.weekTally([], '2026-12-27'), plan).state, 'empty');
  assert.equal(M.gap(M.weekTally([], '2026-12-27'), M.planTally(null)), null);
  assert.equal(M.gapText(null), '');
});

test('שבוע: ראשון עד שבת, גם במעבר שנה ובמעבר שעון', () => {
  assert.equal(M.weekStart('2026-12-27'), '2026-12-27');   // ראשון
  assert.equal(M.weekStart('2027-01-02'), '2026-12-27');   // שבת
  assert.equal(M.weekStart('2027-01-03'), '2027-01-03');
  assert.equal(M.addDays('2027-03-26', 1), '2027-03-27'); assert.equal(M.addDays('2027-03-01', -1), '2027-02-28');
  const logs = [{ log_date: '2026-12-26', exercises: [ex('כפיפות בטן', 3)] }, { log_date: '2027-01-02', exercises: [ex('כפיפות בטן', 2)] }];
  assert.equal(M.weekTally(logs, '2026-12-27').total, 2);
  assert.equal(M.weekTally(logs, '2026-12-20').total, 3);
});

test('רצף שבועות: אימון אחד שהתפספס לא שובר, והשבוע הנוכחי לא מאפס', () => {
  const days = (...l) => l.map(log_date => ({ log_date }));
  const st = (dates, today, plan = PLAN) => J(M.weekStreak(plan, dates, today));
  const three = ['2026-12-20', '2026-12-22', '2026-12-24'], before = ['2026-12-13', '2026-12-14', '2026-12-16', '2026-12-17'];
  assert.deepEqual(st(days(...three, ...before), '2026-12-27'), { weeks: 2, now: 0, need: 3, planned: 4 });
  assert.equal(st(days('2026-12-27', '2026-12-28', '2026-12-29', ...three, ...before), '2026-12-30').weeks, 3);
  assert.equal(st(days('2026-12-20', '2026-12-22', ...before), '2026-12-27').weeks, 0);          // שניים מתוך 4: נשבר
  assert.equal(st(days('2026-12-20', '2026-12-20', '2026-12-22', ...before), '2026-12-27').weeks, 0);   // אותו יום פעמיים = יום אחד
  assert.equal(st([], '2026-12-27').weeks, 0);
  assert.equal(M.weekNeed(PLAN.slice(0, 2)), 2); assert.equal(M.weekNeed([]), 1); assert.equal(M.weekNeed(null), 1);
});

test('קיר: מי נעלם, מי סיים, מי באמצע, והסדר', () => {
  const T = '2026-12-30', W = '2026-12-27', c = (name, x) => ({ email: name + '@x', name, gender: 'male', ...x });
  const row = (cl, logs, extra = []) => M.wallRow(cl, PLAN, logs, [...logs, ...extra.map(log_date => ({ log_date }))], W, T);
  const gone = row(c('א'), [], ['2026-12-18']), week = row(c('ב'), [], ['2026-12-23']), idle = row(c('ג'), [], ['2026-12-25']);
  const on = row(c('ד', { gender: 'female' }), [doDay(0, '2026-12-28')]), full = row(c('ה'), [0, 1, 2, 3].map(i => doDay(i, '2026-12-' + (27 + i))));
  const frozen = row(c('ו', { frozen_until: '2027-01-05' }), [], ['2026-12-01']), silent = row(c('ז'), []);
  assert.deepEqual([gone, week, idle, on, full, frozen, silent].map(r => r.status), ['gone', 'gone', 'idle', 'on', 'done', 'frozen', 'silent']);
  assert.equal(M.wallText(gone), '12 ימים בלי אימון'); assert.equal(M.wallText(week), 'שבוע בלי אימון');
  assert.equal(M.wallText(on), 'חסר: ארבע ראשי, 5 סטים'); assert.equal(on.female, true); assert.equal(on.days, 1); assert.equal(on.planned, 4);
  assert.deepEqual(J(M.sortWall([silent, full, frozen, on, week, idle, gone]).map(r => r.name)), ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז']);
  /* בשבוע שעבר לא מסמנים "נעלם": הימים נספרים עד היום */
  assert.equal(M.wallRow(c('א'), PLAN, [], [{ log_date: '2026-12-10' }], '2026-12-20', T).status, 'idle');
});

test('מין: כל הכתיבים, וברירת המחדל זכר', () => {
  ['female', 'F', 'נקבה', 'אישה'].forEach(g => assert.equal(M.isFemale(g), true, g));
  ['male', '', null, undefined, 'זכר'].forEach(g => assert.equal(M.isFemale(g), false));
});

test('שני הדפים טוענים את הקבצים לפי הסדר, והם במטמון', () => {
  for (const f of ['dashboard.html', 'coach.html']) {
    const h = read(f), a = h.indexOf('<script src="muscle-map.js">'), b = h.indexOf('<script src="muscle-map-ui.js">');
    assert.ok(a > 0 && b > a, f);
  }
  const sw = read('sw.js');
  assert.ok(sw.includes("'./muscle-map.js'") && sw.includes("'./muscle-map-ui.js'"));
});

test('התמונות: 12 קבצים, ושלוש השכבות של כל דמות באותו גודל', () => {
  const size = f => { const b = readFileSync(new URL('img/muscle/' + f, root)), k = b.toString('latin1', 12, 16); return k === 'VP8 ' ? [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff] : k === 'VP8L' ? [(b.readUInt32LE(21) & 0x3fff) + 1, ((b.readUInt32LE(21) >> 14) & 0x3fff) + 1] : null; };
  let total = 0;
  for (const s of ['m', 'f']) for (const z of ['sm', 'lg']) {
    const all = ['glass', 'gold', 'map'].map(k => { const f = `${s}-${z}-${k}.webp`; total += statSync(new URL('img/muscle/' + f, root)).size; return size(f); });
    assert.deepEqual(all[1], all[0]); assert.deepEqual(all[2], all[0]);
  }
  assert.ok(total < 2.5e6, 'משקל: ' + total);
});
