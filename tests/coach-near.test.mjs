// מאמן באזור שלי: דירוג לפי עיר ואזור, הודעה מוכנה, ומי לא מוצג.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const ctx = vm.createContext({ window: {}, URL, encodeURIComponent }); vm.runInContext(read('coach-near.js'), ctx); const N = ctx.window.CoachNear;
const c = (name, cities, online, phone = '050-1234567') => ({ name, cities, online, phone });

test('ערים: בלי כפילויות, וכל עיר שייכת לאזור', () => { assert.equal(new Set(N.ALL).size, N.ALL.length); assert.ok(N.ALL.length > 80); for (const x of N.ALL) assert.ok(N.regionOf(x)); assert.equal(N.regionOf('לונדון'), ''); });
test('קודם העיר, אחריה האזור, אחריהם אונליין. מי שרחוק ולא אונליין לא מוצג', () => {
  const r = N.rank([c('רחוק', ['אילת'], false), c('אונליין', [], true), c('אזור', ['קריית אתא'], false), c('עיר', ['חיפה'], true), c('בלי טלפון', ['חיפה'], true, '')], 'חיפה');
  assert.deepEqual([...r.map(x => x.name + ':' + x.near)], ['עיר:city', 'אזור:area', 'אונליין:online']);
  assert.equal(N.rank([c('א', ['אילת'], false)], 'חיפה').length, 0); assert.equal(N.rank(null, 'חיפה').length, 0);
});
test('טלפון והודעה', () => {
  assert.equal(N.waNumber('050-1234567'), '972501234567'); assert.equal(N.waNumber('+972 50 123 4567'), '972501234567'); assert.equal(N.waNumber('12345'), '');
  assert.equal(N.text({ name: 'הלל שלי' }, { city: 'חיפה', name: 'דן' }), 'היי הלל, מצאתי אותך באפליקציית Fit Journey. אני מחיפה ואשמח לשמוע על ליווי.\n\nדן');
  assert.ok(N.text({ name: 'FJ Gym' }, { city: 'חיפה' }).startsWith('היי, '));
});
test('לוגו: רק https, ובלי תווים ששוברים את ה-CSS', () => { assert.equal(N.logo('javascript:alert(1)'), ''); assert.equal(N.logo('http://a.b/c.png'), ''); assert.doesNotMatch(N.logo("https://a.b/c').png?x=\"(1)"), /['"()\\]/); });
test('המסד: אף אחד לא מופיע כברירת מחדל, אין גישה בלי התחברות, והמייל לא יוצא', () => {
  const s = read('supabase/migrations/2027-01-01_coach_listing.sql');
  assert.match(s, /active\s+boolean NOT NULL DEFAULT false/); assert.match(s, /REVOKE ALL ON public\.coach_listing FROM anon, authenticated;/); assert.match(s, /REVOKE ALL ON FUNCTION public\.coach_directory\(\) FROM public, anon;/);
  assert.doesNotMatch(s.slice(s.indexOf('RETURNS TABLE'), s.indexOf('LANGUAGE sql')), /email/);
  assert.match(read('sw.js'), /'\.\/coach-near\.js',/); assert.doesNotMatch(read('coach-near.js'), /05\d-?\d{7}/);
});
