// בדיקות ל-blood-panel.js: טעינה ב-vm עם window מדומה, בלי document ובלי מסד.
// הקוד רץ ב-realm אחר (vm), לכן משווים דרך JSON ולא deepStrictEqual על אובייקטים שלו.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const code = readFileSync(new URL('../blood-panel.js', import.meta.url), 'utf8');

function load(extra = {}) {
  const ctx = vm.createContext({ window: {}, console, ...extra });
  vm.runInContext(code, ctx, { filename: 'blood-panel.js' });
  return ctx;
}
const BP = load().window.BloodPanel;
const J = x => JSON.parse(JSON.stringify(x));

test('ברירת המחדל: 7 חלקים, 36 בדיקות, לפי הסדר', () => {
  assert.equal(BP.TITLE, 'רשימת בדיקות דם למתאמנים');
  assert.equal(BP.DEFAULT.title, BP.TITLE);
  assert.deepEqual(J(BP.DEFAULT.sections.map(s => s.items.length)), [6, 4, 5, 4, 3, 9, 5]);
  assert.equal(BP.countItems(BP.DEFAULT), 36);
  assert.equal(BP.DEFAULT.sections[0].items[0], 'CBC – ספירת דם מלאה');
  assert.ok(Object.isFrozen(BP.DEFAULT) && Object.isFrozen(BP.DEFAULT.sections[0].items));
});

test('הנוסח של הלל לא השתנה', () => {
  const s = BP.canonical(BP.DEFAULT);
  assert.equal(s.length, 756);
  assert.equal(createHash('sha256').update(s, 'utf8').digest('hex'),
    'e149f09f27f1769faaa9ba8fb667e1c7edca830ed6e1bd284626f83a4a38fdc7');
});

test('normalize לא נוגע בברירת המחדל', () => {
  const before = BP.canonical(BP.DEFAULT);
  const n = BP.normalize(BP.DEFAULT);
  assert.equal(BP.canonical(n), before);
  assert.equal(BP.canonical(BP.DEFAULT), before);
  assert.equal(BP.isDefault(n), true);
  assert.equal(BP.isDefault(BP.clone(BP.DEFAULT)), true);
  const c = BP.clone(BP.DEFAULT);
  c.sections[0].items.push('Zinc');
  assert.equal(BP.isDefault(c), false);
  assert.equal(BP.countItems(BP.DEFAULT), 36);   // העותק לא נגע במקור
});

test('normalize מנקה ומגביל', () => {
  const p = BP.normalize({
    title: '  הרשימה\nשלי  ',
    sections: [
      { title: ' כללי ', items: ['  Ferritin  ', 'Vitamin\n D', '', '   ', 'x'.repeat(200), 42] },
      { title: 'ריק', items: ['', '  '] },
      { title: 'תקין', items: ['TSH'] },
      null, 'garbage', { title: 'בלי פריטים' },
    ],
  });
  assert.equal(p.title, 'הרשימה שלי');
  assert.equal(p.sections.length, 2);
  assert.equal(p.sections[0].title, 'כללי');
  assert.deepEqual(J(p.sections[0].items.slice(0, 2)), ['Ferritin', 'Vitamin D']);
  assert.equal(p.sections[0].items[2].length, 100);
  assert.equal(p.sections[0].items[3], '42');
  assert.equal(p.sections[1].title, 'תקין');
  // כותרת ריקה → כותרת ברירת המחדל
  assert.equal(BP.normalize({ title: '', sections: [{ title: 'a', items: ['b'] }] }).title, BP.TITLE);
  // זבל או הכל ריק → null
  assert.equal(BP.normalize(null), null);
  assert.equal(BP.normalize('x'), null);
  assert.equal(BP.normalize({ title: 'x' }), null);
  assert.equal(BP.normalize({ sections: 'x' }), null);
  assert.equal(BP.normalize({ title: 'x', sections: [{ title: 'a', items: ['', ' \n '] }] }), null);
});

test('normalize: מגבלות על מספר החלקים והפריטים', () => {
  const many = { title: 't', sections: Array.from({ length: 20 }, (_, i) => ({
    title: 'חלק ' + i, items: Array.from({ length: 50 }, (_, k) => 'בדיקה ' + i + '-' + k) })) };
  const p = BP.normalize(many);
  assert.ok(p.sections.length <= 15);
  assert.ok(p.sections.every(s => s.items.length <= 40));
  assert.equal(BP.countItems(p), 80);
  assert.deepEqual(J(BP.LIMITS), { title: 80, section: 60, item: 100, sections: 15, perSection: 40, total: 80 });
  // 40 לחלק, גם כשיש מקום בסך הכל
  assert.equal(BP.normalize({ title: 't', sections: [{ title: 'a', items: Array.from({ length: 60 }, (_, k) => 'x' + k) }] }).sections[0].items.length, 40);
  // אמוג'י לא נחתך באמצע: 100 תווים שלמים
  const emo = BP.normalize({ title: 't', sections: [{ title: 'a', items: ['💪'.repeat(150)] }] }).sections[0].items[0];
  assert.equal(Array.from(emo).length, 100);
  assert.ok(emo.endsWith('💪'));
  assert.equal(BP.normalize({ title: 'x'.repeat(100), sections: [{ title: 'y'.repeat(100), items: ['z'] }] }).title.length, 80);
  assert.equal(BP.normalize({ title: 'x', sections: [{ title: 'y'.repeat(100), items: ['z'] }] }).sections[0].title.length, 60);
});

test('splitNote', () => {
  assert.deepEqual(J(BP.splitNote('Progesterone (לנשים ולמשתמשים בסטרואידים, לפי צורך)')),
    { name: 'Progesterone', note: '(לנשים ולמשתמשים בסטרואידים, לפי צורך)' });
  assert.deepEqual(J(BP.splitNote('ALT (GPT)')), { name: 'ALT (GPT)', note: '' });
  assert.deepEqual(J(BP.splitNote('Estradiol (E2)')), { name: 'Estradiol (E2)', note: '' });
  assert.deepEqual(J(BP.splitNote('CBC – ספירת דם מלאה')), { name: 'CBC – ספירת דם מלאה', note: '' });
  // בלי אובדן: שם + רווח + הערה מחזירים בדיוק את הפריט
  for (const s of BP.DEFAULT.sections) for (const it of s.items) {
    const { name, note } = BP.splitNote(it);
    assert.equal(note ? name + ' ' + note : name, it);
  }
  const notes = BP.DEFAULT.sections.flatMap(s => s.items).filter(i => BP.splitNote(i).note).length;
  assert.equal(notes, 6);
});

test('itemsToText ו-textToItems הולכים וחוזרים', () => {
  for (const s of BP.DEFAULT.sections) {
    assert.deepEqual(J(BP.textToItems(BP.itemsToText(s.items))), J(s.items));
  }
  assert.deepEqual(J(BP.textToItems('  a \r\n\n b\n')), ['a', 'b']);
  assert.equal(BP.itemsToText([]), '');
  assert.deepEqual(J(BP.textToItems('')), []);
  assert.deepEqual(J(BP.textToItems(null)), []);
});

test('toSpec', () => {
  const spec = BP.toSpec(BP.DEFAULT, {}, { dateText: '14.12.2026' });
  assert.equal(spec.page, 'a4');
  assert.equal(spec.columns, 2);
  assert.equal(spec.blocks.length, 43);
  assert.equal(spec.blocks.filter(b => b.t === 'section').length, 7);
  assert.equal(spec.blocks.filter(b => b.t === 'item').length, 36);
  // לפי הסדר: כותרת חלק ואחריה הפריטים שלה
  const flat = BP.DEFAULT.sections.flatMap(s => [['section', s.title], ...s.items.map(i => ['item', BP.splitNote(i).name])]);
  assert.deepEqual(J(spec.blocks.map(b => [b.t, b.text])), J(flat));
  assert.ok(spec.blocks.filter(b => b.t === 'section').every(b => b.keepNext));
  const prog = spec.blocks.find(b => b.text === 'Progesterone');
  assert.equal(prog.note, '(לנשים ולמשתמשים בסטרואידים, לפי צורך)');
  // בלי צבע / צבע פגום → כתום; בלי לוגו → האייקון; בלי שם מאמן → בלי " · " בסוף
  assert.equal(spec.theme.accent, '#FF6B00');
  assert.equal(BP.toSpec(BP.DEFAULT, { brand_color: 'red' }).theme.accent, '#FF6B00');
  assert.equal(BP.toSpec(BP.DEFAULT, { brand_color: '#12345' }).theme.accent, '#FF6B00');
  assert.equal(spec.header.logoUrl, 'icon-512.png');
  assert.equal(spec.header.kicker, 'Fit Journey');
  assert.equal(spec.header.title, BP.TITLE);
  assert.equal(spec.footer.note, BP.DISCLAIMER);
  assert.equal(spec.footer.left, 'הופק מ-Fit Journey · 14.12.2026');
  assert.equal(spec.footer.pageNumbers, true);
  const b = BP.toSpec(BP.DEFAULT, { name: 'דני', app_name: 'DK Fit', logo_url: 'https://x/l.png', brand_color: '#00AA55' });
  assert.equal(b.header.kicker, 'DK Fit · דני');
  assert.equal(b.header.logoUrl, 'https://x/l.png');
  assert.equal(b.theme.accent, '#00AA55');
  assert.equal(BP.toSpec(BP.DEFAULT, { name: 'דני' }).header.kicker, 'Fit Journey · דני');
  // רשימה קצרה → עמודה אחת
  const small = BP.toSpec({ title: 'x', sections: [{ title: 'a', items: ['1', '2', '3'] }] }, {});
  assert.equal(small.columns, 1);
});

test('toSpec עם DocImage: צבע כהה מובהר, צבע בהיר נשאר', () => {
  const ctx = load();
  ctx.window.DocImage = { readableOn: c => (c === '#000080' ? '#8c8cc6' : c) };
  const BP2 = ctx.window.BloodPanel;
  assert.equal(BP2.toSpec(BP2.DEFAULT, { brand_color: '#000080' }).theme.accent, '#8c8cc6');
  assert.equal(BP2.toSpec(BP2.DEFAULT, {}).theme.accent, '#FF6B00');
});

function fakeSb(result, log = []) {
  const chain = {
    select(c) { log.push(['select', c]); return chain; },
    eq(k, v) { log.push(['eq', k, v]); return chain; },
    async maybeSingle() { if (result instanceof Error) throw result; return result; },
    async upsert(row, o) { log.push(['upsert', row, o]); return result; },
    delete() { log.push(['delete']); return { eq: async (k, v) => { log.push(['eq', k, v]); return result; } }; },
  };
  return { from(t) { log.push(['from', t]); return chain; } };
}

test('fetch נופל לברירת המחדל; תקלה בטעינה מסומנת ב-error', async () => {
  const cases = [
    [{ data: null, error: { message: 'boom' } }, true],                                        // שגיאה מהמסד
    [new Error('network'), true],                                                               // נזרקה חריגה
    [{ data: null, error: null }, false],                                                       // אין שורה ≠ תקלה
    [{ data: { panel: { title: 'x', sections: 'bad' } }, error: null }, false],                 // שורה פגומה
    [{ data: { panel: { title: 'x', sections: [{ title: 'a', items: [''] }] } }, error: null }, false],
  ];
  for (const [r, isErr] of cases) {
    const out = await BP.fetch(fakeSb(r), 'coach@test.local');
    assert.equal(out.custom, false);
    assert.equal(BP.isDefault(out.panel), true);
    assert.equal(!!out.error, isErr, JSON.stringify(r) || String(r));
    out.panel.sections[0].items.push('x');           // עותק, לא המקור הקפוא
  }
  const none = await BP.fetch(fakeSb({ data: { panel: { title: 'x', sections: [{ title: 'a', items: ['b'] }] } } }), null);
  assert.equal(none.custom, false);
  assert.equal(none.error, null);                    // מתאמן בלי מאמן: לא תקלה
  const log = [];
  const ok = await BP.fetch(fakeSb({ data: { panel: { title: 'שלי', sections: [{ title: 'a', items: [' b '] }] } }, error: null }, log), 'coach@test.local');
  assert.equal(ok.custom, true);
  assert.equal(ok.error, null);
  assert.equal(ok.panel.title, 'שלי');
  assert.deepEqual(J(ok.panel.sections[0].items), ['b']);
  assert.deepEqual(J(log), [['from', 'coach_blood_panels'], ['select', 'panel'], ['eq', 'coach_email', 'coach@test.local']]);
});

test('save ו-reset: השורה של המאמן, מנוקה', async () => {
  const log = [];
  const r = await BP.save(fakeSb({ error: null }, log), 'coach@test.local', { title: ' t ', sections: [{ title: 'a', items: ['b', ''] }] });
  assert.equal(r.error, null);
  const up = log.find(x => x[0] === 'upsert');
  assert.equal(up[1].coach_email, 'coach@test.local');
  assert.deepEqual(J(up[1].panel), { v: 1, title: 't', sections: [{ title: 'a', items: ['b'] }] });
  assert.ok(up[1].updated_at);
  assert.equal(up[2].onConflict, 'coach_email');
  const empty = await BP.save(fakeSb({ error: null }), 'coach@test.local', { title: 't', sections: [] });
  assert.ok(empty.error);
  // גדול מדי בבתים → לא נשלח למסד
  const log3 = [];
  const big = { title: 't', sections: Array.from({ length: 2 }, () => ({ title: 'a', items: Array.from({ length: 40 }, () => '💪'.repeat(100)) })) };
  assert.ok(BP.byteSize(BP.normalize(big)) > BP.MAX_BYTES);
  const tb = await BP.save(fakeSb({ error: null }, log3), 'coach@test.local', big);
  assert.equal(tb.error.code, 'too_big');
  assert.equal(tb.error.message, 'הרשימה ארוכה מדי לשמירה — קצר כמה שורות');
  assert.equal(log3.length, 0);
  const log2 = [];
  const d = await BP.reset(fakeSb({ error: null }, log2), 'coach@test.local');
  assert.equal(d.error, null);
  assert.deepEqual(J(log2), [['from', 'coach_blood_panels'], ['delete'], ['eq', 'coach_email', 'coach@test.local']]);
});

test('byteSize: בתים של UTF-8, עם TextEncoder ובלעדיו', () => {
  const p = { title: 'אב', sections: [{ title: 'a', items: ['💪', 'é'] }] };
  const s = JSON.stringify(p);
  const expected = Buffer.byteLength(s, 'utf8');
  assert.equal(BP.byteSize(p), expected);                                    // בלי TextEncoder ב-vm
  assert.equal(load({ TextEncoder }).window.BloodPanel.byteSize(p), expected); // כמו בדפדפן
  assert.equal(BP.byteSize(BP.DEFAULT), Buffer.byteLength(JSON.stringify(BP.DEFAULT), 'utf8'));
  // הרשימה הגדולה ביותר שמותרת בעברית נכנסת למסד
  const he = { title: 'ת'.repeat(80), sections: Array.from({ length: 2 }, (_, i) => ({ title: 'ח'.repeat(60),
    items: Array.from({ length: 40 }, () => 'ב'.repeat(100)) })) };
  assert.ok(BP.byteSize(BP.normalize(he)) <= BP.MAX_BYTES);
});

test('listHtml: כל הבדיקות, הכל עובר escape, כיוון לפי עברית', () => {
  const html = BP.listHtml(BP.DEFAULT);
  for (const s of BP.DEFAULT.sections) {
    assert.ok(html.includes(s.title));
    for (const it of s.items) assert.ok(html.includes(BP.splitNote(it).name), it);
  }
  assert.ok(html.includes('<b dir="ltr" style="display:block;font-size:0.88rem;color:#fff;text-align:right;">ALT (GPT)</b>'));
  assert.ok(html.includes('dir="rtl" style="display:block;font-size:0.88rem;color:#fff;text-align:right;">CBC – ספירת דם מלאה</b>'));
  assert.ok(html.includes('>(לנשים בלבד, בבירור עודף אנדרוגנים)</span>'));
  assert.equal((html.match(/<li /g) || []).length, 36);
  const bad = BP.listHtml({ title: 't', sections: [{ title: '<img src=x onerror=alert(1)>', items: ['<script>alert(1)</script>', 'a "q" & b (הערה <b>)'] }] });
  assert.ok(!/<script|<img/i.test(bad));
  assert.ok(bad.includes('&lt;script&gt;'));
  assert.ok(bad.includes('&quot;q&quot; &amp; b'));
  // רשימה פגומה → ברירת המחדל
  assert.equal((BP.listHtml(null).match(/<li /g) || []).length, 36);
});

test('openDoc: טוסט, ציור, תצוגה עם הכפתורים של המסך', async () => {
  const ctx = load();
  const calls = [];
  ctx.window.DocImage = {
    readableOn: c => c,
    render: async spec => { calls.push(['render', spec.header.kicker, spec.blocks.length, spec.footer.left]); return { pages: [{ w: 1, h: 1 }], pdf: 'PDF' }; },
    openPreview: o => calls.push(['preview', o.title, o.baseName, o.pages.length, o.pdf, typeof o.upload, typeof o.onSendChat]),
  };
  const toasts = [];
  const up = async () => 'u', chat = async () => true;
  const ok = await ctx.window.BloodPanel.openDoc({ panel: { title: 'שלי', sections: [{ title: 'a', items: ['b'] }] },
    brand: { name: 'דני' }, toast: m => toasts.push(m), upload: up, onSendChat: chat, dateText: '1.1.2027' });
  assert.equal(ok, true);
  assert.deepEqual(toasts, ['מכין מסמך…']);
  assert.deepEqual(J(calls), [['render', 'Fit Journey · דני', 2, 'הופק מ-Fit Journey · 1.1.2027'], ['preview', 'שלי', 'blood-tests', 1, 'PDF', 'function', 'function']]);
  // רשימה ריקה → ברירת המחדל; בלי צ'אט (מתאמן) → בלי כפתור צ'אט
  calls.length = 0;
  await ctx.window.BloodPanel.openDoc({ panel: null, toast: () => {} });
  assert.equal(calls[0][2], 43);
  assert.equal(calls[1][6], 'undefined');
  // ציור שנכשל → הודעה, בלי חלון
  ctx.window.DocImage.render = async () => { throw new Error('x'); };
  toasts.length = 0; calls.length = 0;
  assert.equal(await ctx.window.BloodPanel.openDoc({ toast: m => toasts.push(m) }), false);
  assert.deepEqual(toasts, ['מכין מסמך…', 'לא הצלחתי להכין את המסמך, נסה שוב']);
  assert.equal(calls.length, 0);
  // לחיצה שנייה בזמן הציור → "כבר בהכנה", בלי חלון שני; הנעילה משתחררת
  let release;
  ctx.window.DocImage.render = () => new Promise(r => { release = () => r({ pages: [{ w: 1, h: 1 }], pdf: 'PDF' }); });
  toasts.length = 0; calls.length = 0;
  const first = ctx.window.BloodPanel.openDoc({ toast: m => toasts.push(m) });
  assert.equal(await ctx.window.BloodPanel.openDoc({ toast: m => toasts.push(m) }), false);
  release();
  assert.equal(await first, true);
  assert.deepEqual(toasts, ['מכין מסמך…', 'המסמך כבר בהכנה…']);
  assert.equal(calls.filter(c => c[0] === 'preview').length, 1);
  // טוסט שזורק לא משאיר את הנעילה תפוסה
  ctx.window.DocImage.render = async () => ({ pages: [{ w: 1, h: 1 }], pdf: 'PDF' });
  assert.equal(await ctx.window.BloodPanel.openDoc({ toast: () => { throw new Error('t'); } }).catch(() => 'threw'), 'threw');
  assert.equal(await ctx.window.BloodPanel.openDoc({ toast: () => {} }), true);
  // בלי DocImage בכלל
  const bare = load();
  const t2 = [];
  assert.equal(await bare.window.BloodPanel.openDoc({ toast: m => t2.push(m) }), false);
  assert.equal(t2.length, 1);
});
