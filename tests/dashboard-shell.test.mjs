// בדיקות סטטיות על dashboard.html כטקסט: דברים שהעיצוב החדש של האפליקציה
// לא אמור לשנות, ודברים שהוא חייב להוסיף.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../dashboard.html', import.meta.url), 'utf8');
const count = s => html.split(s).length - 1;
const matches = re => (html.match(new RegExp(re.source, 'g')) || []).length;

test('מה שלא משתנה: קישור ביט, רענון רק בלחיצה, רישום ה-service worker', () => {
  assert.equal(count("if (bitLink && bitLink.startsWith('http')) {"), 1);
  assert.equal(count('location.reload'), 3);
  assert.equal(count('serviceWorker.register('), 1);
});

test('app-nav.js נטען פעם אחת', () => {
  assert.equal(count('<script src="app-nav.js"></script>'), 1);
});

test('עטיפת המגדר: clientIsFemale ו-byG מוגדרות פעם אחת', () => {
  assert.equal(matches(/function clientIsFemale\(\)/), 1);
  assert.equal(matches(/function byG\(m, f\)/), 1);
});

test('הסרגל הצף: div עם role ולא nav, חמש לשוניות בסדר הנכון', () => {
  /* nav מקבל באפליקציית iOS ריפוד עליון של שורת הסטטוס, ובדף הוא הסרגל העליון הדביק */
  assert.equal(matches(/<div class="fjbar tabbar" id="tabbar" role="navigation" aria-label="ניווט ראשי" style="display:none;">/), 1);
  assert.deepEqual([...html.matchAll(/data-nav="(\w+)"/g)].map(m => m[1]), ['home', 'workouts', 'nutrition', 'progress', 'profile']);
  assert.equal(count('id="tab-btn-nutrition"'), 1);
  assert.equal(count('tab-btn-blood'), 0);
  assert.equal(count('data-tab='), 0);
});

test('השוליים הבטוחים בתחתית: env עם ברירת מחדל בלבד, ש-sync-web.js לא מחליף', () => {
  assert.equal(count('env(safe-area-inset-bottom, 0px)'), 1);
  assert.equal(count('env(safe-area-inset-bottom)'), 0);
});

test('מסך הפרופיל מחזיק את "החשבון שלי", וכפתור הבית העליון ירד', () => {
  assert.equal(count('id="profile-screen"'), 1);
  assert.equal(count('id="acct-email"'), 1);
  assert.equal(count('onclick="goHome()"'), 0);
});

test('אין כתום קשיח חדש (#FF6B00, #FF8C00, 255,140,0)', () => {
  /* ב-e166b65 יש 58, ועוד 1: ברירת המחדל של --orange ב-:root (תיקון ההגדרה שהפנתה לעצמה). רכיבים חדשים משתמשים רק ב-var(--orange) וב-rgba(var(--orange-rgb),α) */
  assert.ok((html.match(/#FF6B00|#FF8C00|255,140,0/gi) || []).length <= 59);
});

test('חלונות שנפתחים כשהסרגל מוצג יושבים מחוץ ל-#main, כדי שיכסו אותו', () => {
  /* #main הוא שכבה משלו (z-index:1): חלון בתוכו מצויר מתחת לסרגל (120) גם עם z-index:9999 */
  const mainEnd = html.indexOf('</div><!-- /detail-view -->\n</div>');
  assert.ok(mainEnd > 0);
  for (const id of ['del-acct-modal', 'paid-modal', 'guide-modal', 'meal-opt-host']) {
    assert.equal(count(`id="${id}"`), 1, id);
    assert.ok(html.indexOf(`id="${id}"`) > mainEnd, `${id} is inside #main`);
  }
});
