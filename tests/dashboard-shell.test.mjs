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
