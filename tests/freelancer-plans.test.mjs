// המסלול העצמאי: המסלולים שנמכרים, התקנון של כל אחד, והתאמה בין הדף למסד.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const F = createRequire(import.meta.url)('../freelancer-terms.js');
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('נמכרים שלושה מסלולים: 150, 250, 500', () => {
  assert.deepEqual(F.FL_PLANS.map(p => [p.key, p.price]), [['m3', 150], ['m6', 250], ['life', 500]]);
  assert.equal(F.flPlan('m1').key, 'm3', 'מסלול החודש כבר לא קיים');
});

test('ימים וטוקנים בדף זהים למסד', () => {
  const sql = read('supabase/migrations/2027-01-01b_lifetime_plan.sql');
  const rows = [...sql.matchAll(/\('(\w+)',\s*(\d+),\s*(\d+), '/g)].map(m => [m[1], +m[2], +m[3]]);
  assert.deepEqual(F.FL_PLANS.map(p => [p.key, p.days, p.tokens]), rows);
});

test('התקנון: רק סעיף 1 שונה, ובמנוי לכל החיים הוא בלי תאריך סיום ובלי חידוש', () => {
  const [a, b, life] = ['m3', 'm6', 'life'].map(k => F.flTerms(k));
  assert.deepEqual(a.slice(1), life.slice(1));
  assert.deepEqual(a.slice(1), b.slice(1));
  assert.match(a[0][1], /שלושה חודשים \(90 ימים\).*750 טוקנים.*150 ש"ח/);
  assert.match(life[0][1], /כל עוד השירות פועל.*3000 טוקנים.*פעם אחת.*500 ש"ח/);
  assert.doesNotMatch(life[0][1], /36500|בתום התקופה/);
  assert.notEqual(F.flTermsVersion('life'), F.flTermsVersion('m6'));
});

test('ימים שנותרו: מילים במנוי לכל החיים, מספר בכל השאר', () => {
  assert.equal(F.flDaysText(36500), 'לכל החיים');
  assert.equal(F.flDaysText(180), '180 ימים');
  assert.equal(F.flIsLife(0), false);
  assert.match(F.flBlurb('life'), /3000 טוקנים · 12 תוכניות/);
});

test('המחיר הישן לא נשאר בדף ההצטרפות', () => {
  assert.doesNotMatch(read('join.html'), /60 ₪/);
});
