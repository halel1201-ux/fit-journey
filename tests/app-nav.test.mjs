// בדיקות ל-app-nav.js: מצב הניווט (לשונית, מסך משנה, חזרה), מה כל מסך
// מציג, צבע הטקסט על צבע המותג, האימון הבא, החידוש והברכה. טעינה ב-vm
// עם window מדומה, בלי document.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const code = readFileSync(new URL('../app-nav.js', import.meta.url), 'utf8');
function load() {
  const ctx = vm.createContext({ window: {}, console });
  vm.runInContext(code, ctx, { filename: 'app-nav.js' });
  return ctx;
}
const A = load().window.AppNav;
// הקוד רץ ב-realm אחר (vm), לכן משווים אובייקטים דרך JSON
const J = x => JSON.parse(JSON.stringify(x));
const s = (nav, sub = null, back = null) => ({ nav, sub, back });

test('נטען בלי document, קפוא, וקבועים נכונים', () => {
  const c = load();
  const N = c.window.AppNav;
  assert.equal(typeof N.step, 'function');
  assert.ok(Object.isFrozen(N));
  for (const k of ['TABS', 'NAV_OF', 'SEGS', 'MOVED_OUT']) assert.ok(Object.isFrozen(N[k]), k);
  assert.deepEqual(J(N.TABS), ['home', 'workouts', 'nutrition', 'progress', 'profile']);
  assert.deepEqual(J(N.SEGS), ['measurements', 'records', 'history', 'photos']);
  assert.deepEqual(J(N.NAV_OF), { workouts: 'workouts', nutrition: 'nutrition', measurements: 'progress', records: 'progress', history: 'progress' });
  assert.equal(N.NAV_OF.records, 'progress');
  assert.equal(N.MOVED_OUT.length, 9);
  assert.deepEqual(J(N.MOVED_OUT), ['habits-card', 'community-card', 'referral-card', 'progress-photos-section', 'cycle-section', 'cycle-history-section', 'blood-section', 'checkin-section', 'renewal-section']);
});

test('step: מאיפה חוזרים', () => {
  assert.deepEqual(J(A.step(s('home'), 'profile', 'blood')), { nav: 'profile', sub: 'blood', back: 'home' });
  assert.equal(A.step(s('profile'), 'profile', 'cycle').back, 'profile');
  // ממסך משנה למסך משנה: החזרה נשארת למקום שממנו נכנסו
  assert.equal(A.step(s('profile', 'blood', 'home'), 'profile', 'cycle').back, 'home');
  // מקטע של "התקדמות" אינו מסך משנה: חוזרים ללשונית
  assert.equal(A.step(s('progress', 'records'), 'profile', 'blood').back, 'progress');
  assert.equal(A.step(s('home'), 'progress', 'records').back, null);
  assert.deepEqual(J(A.step(s('profile', 'blood', 'home'), 'workouts')), { nav: 'workouts', sub: null, back: null });
});

test('תת-מסך ריק נחשב כאין', () => {
  assert.deepEqual(J(A.step(s('home'), 'profile', '')), { nav: 'profile', sub: null, back: null });
  assert.equal(A.step(s('profile', ''), 'profile', 'blood').back, 'profile');
  const v = A.view({ nav: 'profile', sub: '' });
  assert.equal(v.screen, 'profile'); assert.equal(v.back, false);
  assert.equal(A.view({ nav: 'workouts', sub: '' }).wkRoot, true);
});

test('view: איזה מסך, איזו כותרת, מתג וחזרה', () => {
  const v = st => J(A.view(st));
  assert.deepEqual(v(s('home')), { screen: 'home', head: 'none', seg: false, segOn: 'measurements', back: false, wkRoot: false });
  const w = v(s('workouts'));
  assert.equal(w.screen, 'detail'); assert.equal(w.head, 'root'); assert.equal(w.wkRoot, true);
  const n = v(s('nutrition'));
  assert.equal(n.head, 'root'); assert.equal(n.wkRoot, false);
  const p = v(s('progress'));
  assert.equal(p.seg, true); assert.equal(p.segOn, 'measurements'); assert.equal(p.head, 'none'); assert.equal(p.back, false);
  const ph = v(s('progress', 'photos'));
  assert.equal(ph.segOn, 'photos'); assert.equal(ph.back, false);
  assert.equal(v(s('profile')).screen, 'profile');
  const co = v(s('profile', 'coaching', 'profile'));
  assert.equal(co.screen, 'detail'); assert.equal(co.head, 'coaching'); assert.equal(co.back, true);
  const pay = v(s('profile', 'pay', 'home'));
  assert.equal(pay.head, 'pay'); assert.equal(pay.back, true);
  const plan = v(s('workouts', 'plan', 'home'));
  assert.equal(plan.head, 'none'); assert.equal(plan.back, true); assert.equal(plan.wkRoot, false);
});

test('luminance', () => {
  assert.equal(A.luminance('#000'), 0);
  assert.equal(A.luminance('#fff'), 1);
  assert.ok(Math.abs(A.luminance('#FF6B00') - 0.318) < 0.005);
  assert.ok(Math.abs(A.luminance('#52B4D9') - 0.394) < 0.005);
  assert.equal(A.luminance('zzz'), null);
});

test('onBrand: טקסט כהה רק על צבע בהיר', () => {
  assert.equal(A.onBrand('#FF6B00'), '#fff');
  assert.equal(A.onBrand('#52B4D9'), '#06222d');
  assert.equal(A.onBrand('#0b1f4d'), '#fff');
  assert.equal(A.onBrand('fff'), '#06222d');
  assert.equal(A.onBrand(''), '#fff');
  assert.equal(A.onBrand('zzz'), '#fff');
});

test('needsInk: גוון בהיר לטקסט בצבע המותג רק מתחת ל-0.18', () => {
  assert.ok(A.luminance('#D32F2F') > 0.1 && A.luminance('#D32F2F') < 0.18);   // אדום עמוק בטווח שהסף הישן פספס
  assert.equal(A.needsInk('#D32F2F'), true);
  assert.equal(A.needsInk('#B00020'), true);
  assert.equal(A.needsInk('#0b1f4d'), true);
  assert.equal(A.needsInk('#FF6B00'), false);
  assert.equal(A.needsInk('#52B4D9'), false);
  assert.equal(A.needsInk(''), false);
  assert.equal(A.needsInk('zzz'), false);
});

// תוכנית: A (שני תרגילים, סטים כמערך), B (סטים כמספר), C (המפתח day במקום name)
const plan = [
  { name: 'A', exercises: [{ name: 'x', sets: [{}, {}, {}] }, { name: 'y', sets: [{}, {}] }] },
  { name: 'B', exercises: [{ name: 'z', sets: 4 }] },
  { day: 'C', exercises: [{ name: 'w', sets: 3 }] },
];
const T = '2026-12-15';
const shift = n => new Date(Date.UTC(2026, 11, 15 + n)).toISOString().slice(0, 10);
const log = (day_name, n) => ({ day_name, log_date: shift(n) });

test('nextWorkout: היום הבא בתוכנית', () => {
  assert.equal(A.nextWorkout([], [], T, null).state, 'none');
  assert.deepEqual(J(A.nextWorkout(plan, [], T, null)), { state: 'next', di: 0, name: 'A', exCount: 2, setCount: 5, daysSince: null });
  const b = A.nextWorkout(plan, [log('A', -4)], T, null);
  assert.equal(b.di, 1); assert.equal(b.name, 'B'); assert.equal(b.setCount, 4); assert.equal(b.daysSince, 4);
  assert.equal(A.nextWorkout(plan, [log('C', -1)], T, null).di, 0);           // אחרי האחרון חוזרים לראשון
  assert.equal(A.nextWorkout(plan, [log('X', -2)], T, null).di, 0);           // שם לא מוכר
  assert.equal(A.nextWorkout(plan, [log('A', -9), log('B', -2)], T, null).di, 2); // לא ממוין: האחרון לפי תאריך
});

test('nextWorkout: רישום אחרון בשם שאינו בתוכנית (המאמן שינה שמות): לפי האחרון שכן תואם', () => {
  const b = A.nextWorkout(plan, [log('B', -5), log('X', -2)], T, null);
  assert.equal(b.di, 2); assert.equal(b.name, 'C');
  assert.equal(b.daysSince, 2);                                                // הימים מאז האימון האחרון, גם בשם הישן
  assert.equal(A.nextWorkout(plan, [log('X', -1), log('A', -3), log('B', -6)], T, null).di, 1);
  assert.equal(A.nextWorkout(plan, [log('A', -9), log('X', -1), log('B', -4)], T, null).di, 2);
  // אף רישום לא תואם: מהיום הראשון
  assert.equal(A.nextWorkout(plan, [log('X', -1), log('Y', -3)], T, null).di, 0);
  // תיקו בין רישומים תואמים: הראשון ברשימה, כמו קודם
  assert.equal(A.nextWorkout(plan, [log('X', -1), log('B', -2), log('A', -2)], T, null).di, 2);
});

test('nextWorkout: הושלם היום, אימון פעיל, אין תוכנית', () => {
  assert.equal(A.nextWorkout(plan, [log('A', 0)], T, null).state, 'done');
  const a = A.nextWorkout(plan, [log('A', 0)], T, { dayName: 'B', exercises: [{}] });
  assert.equal(a.state, 'active'); assert.equal(a.name, 'B');
  // ב-'done' וב-'active' השדות מתארים את היום הבא בתוכנית; ב-'active' רק השם מהאימון השמור
  assert.deepEqual(J(A.nextWorkout(plan, [log('A', 0)], T, null)), { state: 'done', di: 1, name: 'B', exCount: 1, setCount: 4, daysSince: 0 });
  assert.deepEqual(J(A.nextWorkout(plan, [log('A', 0)], T, { dayName: 'C', exercises: [{}] })), { state: 'active', di: 1, name: 'C', exCount: 1, setCount: 4, daysSince: 0 });
  assert.deepEqual(J(A.nextWorkout([], [], T, null)), { state: 'none', di: null, name: '', exCount: 0, setCount: 0, daysSince: null });
});

test('nextWorkout: תיקו בתאריך ורישום מהעתיד', () => {
  // אותו תאריך: הרישום הראשון ברשימה (החדש ביותר, כמו workoutLogs) קובע
  assert.equal(A.nextWorkout(plan, [log('A', -1), log('B', -1)], T, null).di, 1);
  assert.equal(A.nextWorkout(plan, [log('B', -1), log('A', -1)], T, null).di, 2);
  // רישום בתאריך אחרי היום (שעון מכשיר שגוי): 0 ימים, לא מספר שלילי
  const f = A.nextWorkout(plan, [log('A', 2)], T, null);
  assert.equal(f.daysSince, 0); assert.equal(f.state, 'next'); assert.equal(f.di, 1);
});

test('renewMode', () => {
  assert.equal(A.renewMode({ days: 80 }), 'line');
  assert.equal(A.renewMode({ days: 15 }), 'line');
  assert.equal(A.renewMode({ days: 14 }), 'card');
  assert.equal(A.renewMode({ days: 0 }), 'card');
  assert.equal(A.renewMode({ days: null }), 'hidden');
  assert.equal(A.renewMode({ days: NaN }), 'hidden');
  assert.equal(A.renewMode({ days: 80, frozen: true }), 'card');
  assert.equal(A.renewMode({ days: 80, coachFrozen: true }), 'card');
  assert.equal(A.renewMode({ days: 5, freelancer: true }), 'hidden');
});

test('greeting: אותו כלל כמו בכרטיס היום', () => {
  assert.equal(A.greeting(6), 'בוקר טוב');
  assert.equal(A.greeting(2), 'בוקר טוב');
  assert.equal(A.greeting(11), 'צהריים טובים');
  assert.equal(A.greeting(17), 'ערב טוב');
  assert.equal(A.greeting(22), 'לילה טוב');
  assert.equal(A.greeting(23), 'לילה טוב');
});

test('lastLabel', () => {
  assert.equal(A.lastLabel(null), '');
  assert.equal(A.lastLabel(0), 'אחרון: היום');
  assert.equal(A.lastLabel(1), 'אחרון: אתמול');
  assert.equal(A.lastLabel(2), 'אחרון: לפני יומיים');
  assert.equal(A.lastLabel(3), 'אחרון: לפני 3 ימים');
  assert.equal(A.lastLabel(4), 'אחרון: לפני 4 ימים');
  assert.equal(A.lastLabel(-1), 'אחרון: היום');
});

test('profileDot', () => {
  assert.equal(A.profileDot({ checkinDue: false, bloodOpen: false, debt: 0 }), false);
  assert.equal(A.profileDot({}), false);
  assert.equal(A.profileDot({ debt: 0 }), false);
  assert.equal(A.profileDot({ debt: 120 }), true);
  assert.equal(A.profileDot({ bloodOpen: true }), true);
  assert.equal(A.profileDot({ checkinDue: true }), true);
});

test('brandVars: צבע ברירת המחדל, ריק או לא hex → null', () => {
  assert.equal(A.brandVars('#FF6B00'), null);
  assert.equal(A.brandVars('#ff6b00'), null);
  assert.equal(A.brandVars(''), null);
  assert.equal(A.brandVars(null), null);
  assert.equal(A.brandVars('red'), null);
  assert.equal(A.brandVars('#12345'), null);
});

test('brandVars: כחול — רכיבי RGB, גוון בהיר, טקסט על המותג, בלי --fj-ink', () => {
  assert.deepEqual(J(A.brandVars('#1E90FF')), {
    '--orange': '#1E90FF', '--orange2': '#1E90FF', '--orange-rgb': '30,144,255',
    '--on-brand': A.onBrand('#1E90FF'), '--orange-light': '#83c2ff', '--fj-ink': null,
  });
});

test('brandVars: אדום עמוק מקבל --fj-ink בגוון הבהיר, ו-3 ספרות נפרסות', () => {
  const v = A.brandVars('#8B0000');
  assert.equal(v['--orange-light'], '#bf7373');
  assert.equal(v['--fj-ink'], '#bf7373');
  assert.equal(A.brandVars('#0af')['--orange-rgb'], '0,170,255');
  assert.equal(A.brandVars('#0af')['--orange'], '#0af');
});

test('weekWorkoutLine: האימון הראשון, השני והשלישי של השבוע', () => {
  // 2026-12-30 הוא יום רביעי, והשבוע התחיל ביום ראשון 27/12
  const L = (date, day) => ({ log_date: date, day_name: day });
  const line = (logs, day = 'C', today = '2026-12-30') => A.weekWorkoutLine(logs, today, day);
  assert.equal(line([]), 'האימון הראשון שלך השבוע');
  assert.equal(line([L('2026-12-26', 'A'), L('2026-12-24', 'B')]), 'האימון הראשון שלך השבוע');   // שבת ולפניה: שבוע שעבר
  assert.equal(line([L('2026-12-27', 'A')]), 'האימון השני שלך השבוע');
  assert.equal(line([L('2026-12-29', 'B'), L('2026-12-27', 'A')]), 'האימון השלישי שלך השבוע');
  assert.equal(line([L('2026-12-30', 'A')]), 'האימון השני שלך השבוע');                            // שני אימונים שונים באותו יום
  assert.equal(line([L('2026-12-30', 'C'), L('2026-12-30T08:00:00', 'C')]), 'האימון הראשון שלך השבוע');   // אותו אימון שנשמר שוב
  assert.equal(line([L('2026-12-31', 'A'), L('2027-01-02', 'B')]), 'האימון הראשון שלך השבוע');   // תאריך עתידי לא נספר
  assert.equal(line([L('2026-12-30', 'A')], 'B', '2027-01-01'), 'האימון השני שלך השבוע');         // שבוע שחוצה שנה
  assert.equal(line(Array.from({ length: 10 }, (_, i) => L('2026-12-28', 'D' + i))), 'אימון מספר 11 שלך השבוע');
  assert.equal(line(null), ''); assert.equal(line([], 'C', ''), '');                               // אין נתונים → בלי שורה
});

test('סיום אימון: מספר האימון בשבוע, ולא "ביום הזה"', () => {
  const html = readFileSync(new URL('../dashboard.html', import.meta.url), 'utf8');
  assert.ok(!/האימון הראשון (שלך )?ביום הזה/.test(html));
  assert.ok(html.includes("select('exercises, day_name, total_volume, log_date')"));
  assert.ok(html.includes('AppNav.weekWorkoutLine(histLogs, todayStr(), workoutSession.dayName)'));
});
