// בדיקות ל-avatar.js: ניקוי הבחירות, מבנה גוף לפי מדדים, הבקשה ל-AI ופענוח
// התשובה. וגם: שלכל בחירה יש תמונה ועקומת צבע, ושהשער במסד מאפשר לשמור.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = f => readFileSync(new URL(f, root), 'utf8');
const ctx = vm.createContext({ window: {} });
for (const f of ['avatar.js', 'avatar-data.js']) vm.runInContext(read(f), ctx, { filename: f });
const A = ctx.window.Avatar, D = JSON.parse(JSON.stringify(ctx.window.AVATAR_DATA));
const J = x => JSON.parse(JSON.stringify(x));

test('clean: ערך לא מוכר חוזר לברירת המחדל, ומה שתקין נשאר', () => {
  assert.deepEqual(J(A.clean(null, 'm')), J(A.base('m')));
  assert.deepEqual(J(A.clean([], 'f')), J(A.base('f')));
  assert.deepEqual(J(A.clean('x', 'f')), J(A.base('f')));
  const a = A.clean({ sex: 'm', skin: 'dark', hair: 'curly', haircol: 'black', beard: 'full', eyes: 'green', glasses: true, face: 'round', build: 'heavy', auto: true, junk: '<b>' }, 'm');
  assert.deepEqual(J(a), { sex: 'm', skin: 'dark', hair: 'curly', haircol: 'black', beard: 'full', eyes: 'green', glasses: true, face: 'round', build: 'heavy', auto: true });
  assert.equal(A.clean({ skin: '"><img>', build: '../x' }, 'm').skin, 'olive');   // הערכים נכנסים לשמות קבצים ול-HTML
  assert.equal(A.clean({ glasses: 'yes', auto: 1 }, 'm').glasses, false);
});

test('clean: זקן ותספורת של המין השני לא נשארים', () => {
  const f = A.clean({ sex: 'f', beard: 'full', hair: 'buzz' }, 'f');
  assert.equal(f.beard, 'none'); assert.equal(f.hair, 'pony');
  assert.equal(A.clean({ sex: 'm', hair: 'bob' }, 'm').hair, 'short');
});

test('of: האווטאר שנשמר, ובלעדיו הדמות הרגילה לפי המין', () => {
  assert.equal(A.of({ gender: 'female' }).sex, 'f'); assert.equal(A.of({ gender: 'נקבה' }).sex, 'f'); assert.equal(A.of({}).sex, 'm'); assert.equal(A.of(null).sex, 'm');
  assert.equal(A.of({ gender: 'male', avatar: { sex: 'f', hair: 'bob' } }).hair, 'bob');
  assert.equal(A.own({ avatar: {} }), true); assert.equal(A.own({ avatar: null }), false); assert.equal(A.own({}), false); assert.equal(A.own(null), false);
});

test('buildFor: מבנה הגוף לפי משקל, גובה ואחוז שומן', () => {
  const b = (weight, height, fat, sex = 'm') => A.buildFor({ weight, height, fat, sex });
  assert.equal(b(60, 180), 'slim'); assert.equal(b(76, 180), 'fit'); assert.equal(b(90, 180), 'strong');
  assert.equal(b(100, 180), 'soft'); assert.equal(b(115, 180), 'heavy');
  assert.equal(b(90, 180, 12), 'strong'); assert.equal(b(90, 180, 27), 'soft');           // אותו משקל, הרכב גוף אחר
  assert.equal(b(76, 180, 12), 'fit'); assert.equal(b(120, 180, 35), 'heavy'); assert.equal(b(76, 180, 20), 'fit');
  assert.equal(b(48, 165, null, 'f'), 'slim'); assert.equal(b(60, 165, null, 'f'), 'fit'); assert.equal(b(64, 165, 22, 'f'), 'strong');
  assert.equal(b(75, 165, 35, 'f'), 'soft'); assert.equal(b(95, 165, null, 'f'), 'heavy');
  for (const [w, h] of [[0, 180], [80, 0], [null, 180], ['', ''], [80, 1.8], [800, 180]]) assert.equal(b(w, h), null);   // חסר או לא הגיוני
  assert.equal(A.buildFor(null), null);
});

test('הבקשה ל-AI: תמונה אחת, ותשובה שמוגבלת לרשימות', () => {
  const m = J(A.request('AAAA', 'm')), f = J(A.request('AAAA', 'f')), P = r => r.output_config.format.schema.properties;
  assert.equal(m.messages.length, 1); assert.deepEqual(m.messages[0].content[0].source, { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' });
  assert.deepEqual(P(m).beard.enum, ['none', 'stubble', 'short', 'full']); assert.equal(P(f).beard, undefined);
  assert.deepEqual(P(f).hair.enum, J(A.HAIR.f).map(x => x[0]));
  for (const r of [m, f]) { const s = r.output_config.format.schema; assert.equal(s.additionalProperties, false); assert.deepEqual(s.required, Object.keys(s.properties)); }
});

test('parse: הסלפי קובע רק את המראה, ותשובה פגומה לא משנה כלום', () => {
  const now = A.clean({ sex: 'm', build: 'soft', auto: true }, 'm'), res = o => ({ content: [{ type: 'text', text: JSON.stringify(o) }] });
  const good = { face_found: true, skin: 'tan', hair: 'buzz', haircol: 'black', eyes: 'brown', glasses: true, face: 'square', beard: 'short', build: 'slim', sex: 'f' };
  const r = A.parse(res(good), now);
  assert.equal(r.ok, true);
  assert.deepEqual(J(r.avatar), { sex: 'm', skin: 'tan', hair: 'buzz', haircol: 'black', beard: 'short', eyes: 'brown', glasses: true, face: 'square', build: 'soft', auto: true });
  assert.equal(A.parse(res({ ...good, face_found: false }), now).ok, false);
  for (const bad of [null, {}, { content: [] }, { content: [{ type: 'text', text: 'מצטער' }] }, { error: 'x' }, { content: [{ type: 'text', text: '{"face_found":true' }] }]) assert.equal(A.parse(bad, now).ok, false);
});

test('key: שני אווטארים שונים אף פעם לא חולקים תמונה', () => {
  const a = A.base('m'), k = A.key(a);
  for (const [f, v] of [['skin', 'dark'], ['hair', 'bald'], ['haircol', 'red'], ['beard', 'full'], ['eyes', 'blue'], ['glasses', true], ['face', 'round'], ['build', 'slim']]) assert.notEqual(A.key({ ...a, [f]: v }), k, f);
  assert.equal(A.key({ ...a, auto: true }), k);   // אותה דמות
});

test('לכל בחירה יש תמונה, מיקום ועקומת צבע', () => {
  const ids = l => J(l).map(x => x[0]);
  assert.deepEqual(Object.keys(D.skin).sort(), ids(A.SKIN).sort()); assert.deepEqual(Object.keys(D.hair).sort(), ids(A.HAIRCOL).sort());
  for (const t of Object.values(D.skin)) { assert.ok(['light', 'dark'].includes(t.ref)); if (t.lut) assert.deepEqual(t.lut.map(c => c.length), [33, 33, 33]); }
  for (const sex of ['m', 'f']) for (const b of ids(A.BUILD)) {
    const B = D.bodies[`${sex}-${b}`]; assert.ok(B, `${sex}-${b}`);
    for (const [v, layers] of [['sm', ['light', 'dark', 'gold', 'map', 'parts']], ['lg', ['light', 'dark', 'gold', 'map', 'parts']], ['p', ['light', 'dark', 'skin', 'parts']]]) {
      for (const l of layers) assert.ok(existsSync(new URL(`img/avatar/${sex}-${b}-${v}-${l}.webp`, root)), `${sex}-${b}-${v}-${l}`);
      const need = ['brows', 'glasses', ...ids(A.HAIR[sex]).filter(h => h !== 'bald').map(h => 'hair_' + h), ...(sex === 'm' ? ['beard_stubble', 'beard_short', 'beard_full'] : []), ...(v === 'p' ? ['eyes_green', 'eyes_blue'] : [])];
      for (const n of need) assert.ok(B[v].parts[n] && B[v].parts[n].length, `${sex}-${b} ${v} ${n}`);
      assert.equal(B[v].heads.length, v === 'p' ? 1 : 2);
      for (const list of Object.values(B[v].parts)) for (const [, , w, h, x, y] of list) assert.ok(x >= 0 && y >= 0 && x + w <= B[v].w && y + h <= B[v].h);
    }
  }
});

test('כל השכבות של אותה דמות באותו גודל, והמשקל הכולל סביר', () => {
  const size = f => { const b = readFileSync(new URL('img/avatar/' + f, root)), k = b.toString('latin1', 12, 16), n = o => b.readUIntLE(o, 3) + 1; return k === 'VP8 ' ? [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff] : k === 'VP8L' ? [(b.readUInt32LE(21) & 0x3fff) + 1, ((b.readUInt32LE(21) >> 14) & 0x3fff) + 1] : k === 'VP8X' ? [n(24), n(27)] : null; };
  for (const [id, B] of Object.entries(D.bodies)) for (const [v, layers] of [['sm', ['light', 'dark', 'gold', 'map']], ['lg', ['light', 'dark', 'gold', 'map']], ['p', ['light', 'dark', 'skin']]])
    for (const l of layers) assert.deepEqual(size(`${id}-${v}-${l}.webp`), [B[v].w, B[v].h], `${id}-${v}-${l}`);
  const all = readdirSync(new URL('img/avatar/', root)); assert.equal(all.length, Object.keys(D.bodies).length * 14);
  assert.ok(all.reduce((a, f) => a + statSync(new URL('img/avatar/' + f, root)).size, 0) < 14e6);
});

test('השמירה: המתאמן מורשה לשנות את avatar, ושאר הרשימה לא השתנתה', () => {
  const list = s => s.slice(s.indexOf('ARRAY['), s.indexOf('];', s.indexOf('ARRAY['))).match(/'[a-z_]+'/g);
  const was = list(read('supabase/migrations/2026-10-04_client_self_guard.sql')), now = list(read('supabase/migrations/2026-12-28_avatar.sql'));
  assert.deepEqual(now, [...was, "'avatar'"]);
  assert.ok(JSON.stringify(A.clean({ sex: 'm', build: 'strong', beard: 'stubble', hair: 'curly', glasses: true, auto: true }, 'm')).length < 300);   // המגבלה במסד: 400
});

test('הקבצים נטענים בשני הדפים לפני מפת השרירים, ונשמרים במטמון', () => {
  for (const p of ['dashboard.html', 'coach.html']) { const h = read(p), at = f => h.indexOf(`src="${f}"`); for (const f of ['avatar.js', 'avatar-data.js', 'avatar-art.js']) assert.ok(at(f) > 0 && at(f) < at('muscle-map.js'), p + ' ' + f); }
  for (const f of ['avatar.js', 'avatar-data.js', 'avatar-art.js', 'avatar-ui.js']) assert.ok(read('sw.js').includes(`'./${f}'`), f);
});
