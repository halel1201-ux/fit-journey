// בדיקות ל-film-guide.js: מיפוי שם התרגיל למשפחה, זווית הצילום, כיוון הטלפון
// וטקסט ההנחיות לפי מין. טעינה ב-vm עם window מדומה, בלי document.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const code = readFileSync(new URL('../film-guide.js', import.meta.url), 'utf8');
function load(extra = {}) {
  const ctx = vm.createContext({ window: {}, console, ...extra });
  vm.runInContext(code, ctx, { filename: 'film-guide.js' });
  return ctx;
}
const FG = load().window.FilmGuide;
const fam = n => { const f = FG.familyOf(n); return f ? f.id : null; };
const flat = t => t.groups.flatMap(g => g.items);
// הקוד רץ ב-realm אחר (vm), לכן משווים מערכים דרך JSON
const J = x => JSON.parse(JSON.stringify(x));

test('נטען בלי document', () => {
  const c = load();
  assert.equal(typeof c.window.FilmGuide.familyOf, 'function');
  assert.ok(Object.isFrozen(c.window.FilmGuide.FAMILIES));
  assert.equal(c.window.FilmGuide.FAMILIES.length, 15);
});

test('כל שמות התרגילים האמיתיים ממופים', () => {
  const expected = {
    'הרחקת כתפיים עם משקולות': 'lateral_raise',
    'דדליפט רומני': 'hinge',
    'הרחקת ירך במכשיר': 'hip_abd',
    'חתירה עם כבל בישיבה': 'pull',
    'מתח באחיזה רחבה - פרונציה/סופינציה': 'pull',
    'פשיטת מרפקים עם חבל מאחורי הראש בפולי': 'triceps',
    'כפיפת ברכיים במכונה בשכיבה': 'leg_curl',
    'כפיפת ברכיים במכונה בישיבה': 'leg_curl',
    'כפיפת מרפקים עם משקולות על ספסל בשיפוע חיובי': 'curl',
    'ספליט סקוואט בולגרי': 'split_squat',
    'היפ טראסט עם מוט': 'hip_thrust',
    'משיכת פולי עליון באחיזה צרה - סופינציה': 'pull',
    'סקוואט בסמית משין': 'squat',
    'לחיצת רגליים במכונה': 'leg_press',
    "לחיצת כתפיים בסמית' מאשין": 'press',
    'דדליפט עם משקולת יד': 'hinge',
    'חתירה עם כבל בישיבה באחיזה רחבה': 'pull',
    'פרפר הפוך עם משקולות על ספסל': 'fly',
    'הרמות עקבים בעמידה עם מוט': 'calf',
    'מקבילים עם משקל': 'press',
    'לחיצת חזה בשיפוע חיובי עם משקולות': 'press',
    'פרפר במכונה ייעודית': 'fly',
    'הרחקות כתפיים במכונה': 'lateral_raise',
    'פשיטת מרפקים עם חבל בפולי עליון': 'triceps',
    'לחיצת חזה בשיפוע חיובי עם מוט': 'press',
    'פרפר הפוך עם כבלים': 'fly',
    'פשיטת מרפקים בפולי עליון': 'triceps',
    'משיכת חבל לפנים': 'pull',
    'לחיצת חזה בשיפוע חיובי בסמית משין': 'press',
    'מקבילים': 'press',
    'כפיפות מרפקים Hammer עם משקולות': 'curl',
    'גוד מורנינג': 'hinge',
  };
  assert.equal(Object.keys(expected).length, 32);
  for (const [name, id] of Object.entries(expected)) assert.equal(fam(name), id, name);
  assert.equal(fam('תרגיל 3'), null);
  assert.equal(fam(''), null);
  assert.equal(fam(null), null);
});

test('הסדר קובע', () => {
  assert.equal(fam('פשיטת מרפקים בפולי עליון'), 'triceps');
  assert.equal(fam('לחיצת כתפיים בסמית'), 'press');
  assert.equal(fam('ספליט סקוואט'), 'split_squat');
});

test('normName: ניקוד, גרש ומקפים', () => {
  assert.equal(FG.normName("  לחיצת כתפיים בסמית' מאשין "), 'לחיצת כתפיים בסמית מאשין');
  assert.equal(FG.normName('מתח באחיזה רחבה - פרונציה/סופינציה'), 'מתח באחיזה רחבה פרונציה סופינציה');
  assert.equal(FG.normName('לאנג׳ (Lunge)'), 'לאנג lunge');
  assert.equal(FG.normName('סְקוואט'), 'סקוואט');
  assert.equal(FG.normName(null), '');
});

test('isRdl ו-isSmith', () => {
  assert.equal(FG.isRdl('דדליפט רומני'), true);
  assert.equal(FG.isRdl('גוד מורנינג'), true);
  assert.equal(FG.isRdl('דדליפט עם משקולת יד'), false);
  assert.equal(FG.isSmith('סקוואט בסמית משין'), true);
  assert.equal(FG.isSmith("לחיצת כתפיים בסמית' מאשין"), true);
  assert.equal(FG.isSmith('דדליפט רומני'), false);
});

test('orientFor', () => {
  for (const n of ['היפ טראסט עם מוט', 'לחיצת רגליים במכונה', 'כפיפת ברכיים במכונה בשכיבה', 'פרפר הפוך עם משקולות על ספסל'])
    assert.equal(FG.orientFor(n), 'landscape', n);
  for (const n of ['סקוואט בסמית משין', 'דדליפט רומני']) assert.equal(FG.orientFor(n), 'portrait', n);
  assert.equal(FG.orientFor('תרגיל 3'), 'any');
  assert.deepEqual({ ...FG.adviceFor('סקוואט בסמית משין') }, { family: 'squat', view: 'side', orient: 'portrait' });
  assert.deepEqual({ ...FG.adviceFor('הרחקת כתפיים עם משקולות') }, { family: 'lateral_raise', view: 'front', orient: 'portrait' });
  assert.deepEqual({ ...FG.adviceFor('תרגיל 3') }, { family: null, view: 'any', orient: 'any' });
});

test('isFemale ו-pick', () => {
  for (const g of ['female', 'F', ' נקבה ', 'אישה']) assert.equal(FG.isFemale(g), true, g);
  for (const g of ['male', '', null, undefined]) assert.equal(FG.isFemale(g), false, String(g));
  assert.equal(FG.pick(['צלם', 'צלמי'], false), 'צלם');
  assert.equal(FG.pick(['צלם', 'צלמי'], true), 'צלמי');
  assert.equal(FG.pick('בלי זום', true), 'בלי זום');
});

test('tips: גבר, סקוואט', () => {
  const t = FG.tips('סקוואט בסמית משין', { female: false, ios: false });
  assert.equal(t.title, 'איך לצלם סט לבדיקה');
  assert.equal(t.lead, 'חצי דקה של הכנה, והמאמן רואה בדיוק מה קורה בסט.');
  assert.equal(t.headline, 'לתרגיל הזה: צילום מהצד, טלפון עומד.');
  assert.equal(t.groups.length, 3);
  assert.deepEqual(J(t.groups.map(g => g.title)), ['איפה שמים את הטלפון', 'שיראו אותך טוב', 'הצילום עצמו']);
  const items = flat(t);
  assert.equal(items.length, 14);
  assert.equal(items[0], 'הנח את הטלפון על משהו יציב: חצובה, בקבוק, משקולת או ספסל. לא מחזיקים ביד.');
  assert.equal(items[1], 'צלם מהצד, בזווית של 90° לגוף. לא באלכסון ולא מאחור.');
  assert.equal(items[4], 'טלפון עומד, כי התרגיל בעמידה או בישיבה.');
  assert.equal(items[13], 'במצלמה: 1080p ב-30 פריימים לשנייה. לא 4K ולא הילוך איטי, אחרת הקובץ עובר 50MB ולא נשלח.');
});

test('tips: אישה — כל זוג בצורת הנקבה', () => {
  const m = flat(FG.tips('סקוואט בסמית משין', { female: false }));
  const f = flat(FG.tips('סקוואט בסמית משין', { female: true }));
  assert.equal(f.length, 14);
  for (const n of [1, 2, 4, 6, 8, 10, 12, 13]) assert.notEqual(f[n - 1], m[n - 1], 'פריט ' + n);
  for (const n of [3, 5, 7, 9, 11, 14]) assert.equal(f[n - 1], m[n - 1], 'פריט ' + n);
  assert.ok(f.every(s => typeof s === 'string' && !s.includes('|')));
  assert.equal(f[1], 'צלמי מהצד, בזווית של 90° לגוף. לא באלכסון ולא מאחור.');
  assert.equal(f[7], 'רק את בפריים. מישהו עובר מאחור? חכי שיעבור.');
});

test('tips: אייפון בלי שורת ה-1080p; תרגיל לא מוכר → הנוסח הכללי', () => {
  const i = flat(FG.tips('סקוואט בסמית משין', { ios: true }));
  assert.equal(i.length, 13);
  assert.ok(i.every(s => !s.includes('1080p')));
  const u = FG.tips('תרגיל 3', {});
  assert.equal(u.headline, 'ברוב התרגילים מצלמים מהצד. תרגילים שהתנועה בהם לצדדים (הרחקות, פרפר) מצלמים מלפנים.');
  const ui = flat(u);
  assert.equal(ui[1], 'צלם מהצד, בזווית של 90° לגוף. בהרחקות ובפרפר: מלפנים, כשהטלפון בדיוק מולך.');
  assert.equal(ui[4], 'תרגיל בעמידה: טלפון עומד. תרגיל בשכיבה או על ספסל: טלפון שוכב.');
  // מלפנים, טלפון שוכב
  assert.equal(FG.tips('היפ טראסט עם מוט').headline, 'לתרגיל הזה: צילום מהצד, טלפון שוכב.');
  assert.equal(FG.tips('הרחקת כתפיים עם משקולות').headline, 'לתרגיל הזה: צילום מלפנים, טלפון עומד.');
  assert.equal(flat(FG.tips('הרחקת כתפיים עם משקולות'))[1], 'צלם מלפנים, כשהטלפון בדיוק מולך.');
  assert.equal(FG.tips('פרפר הפוך עם משקולות על ספסל').headline, 'לתרגיל הזה: צילום מלפנים, טלפון שוכב.');
});

test('coachShort', () => {
  const s = FG.coachShort();
  assert.equal(s.length, 5);
  assert.equal(s[0], 'מהצד ב-90° לגוף. הרחקות ופרפר: מלפנים.');
  assert.equal(s[4], 'סט אחד בסרטון, בלי זום ובלי להזיז את הטלפון.');
});

test('retakeMessage', () => {
  const m = FG.retakeMessage('דדליפט רומני', { female: false });
  assert.equal(m, [
    'היי, ניסיתי לנתח את הסרטון של דדליפט רומני והמערכת לא הצליחה לעקוב אחרי הגוף. בסט הבא צלם ככה:',
    '• מהצד, בזווית של 90° לגוף',
    '• הטלפון יציב (חצובה, בקבוק או ספסל), בערך בגובה האגן',
    '• כל הגוף והמשקל בפריים לאורך כל הסט',
    '• אור מלפנים או מהצד, בגד צמוד, ורק אתה בפריים',
    '• סט אחד בסרטון, בלי זום',
    'ההסבר המלא מחכה לך באפליקציה: בזמן אימון, ליד כפתור הצילום, "איך לצלם?"',
  ].join('\n'));
  const f = FG.retakeMessage('דדליפט רומני', { female: true });
  assert.ok(f.includes('בסט הבא צלמי ככה:'));
  assert.ok(f.includes('ורק את בפריים'));
  assert.ok(!f.includes('צלם ככה') && !f.includes('ורק אתה'));
  const front = FG.retakeMessage('הרחקת כתפיים עם משקולות', {});
  assert.equal(front.split('\n')[1], '• מלפנים, כשהטלפון בדיוק מולך');
  for (const ex of ['', null, 'תרגיל 4']) {
    const u = FG.retakeMessage(ex, {});
    assert.ok(u.startsWith('היי, ניסיתי לנתח את הסרטון והמערכת'), String(ex));
    assert.ok(!u.includes('הסרטון של'));
  }
});
