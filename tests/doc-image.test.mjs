// בדיקות ל-doc-image.js: החלק הטהור (עטיפת שורות, כיוון, צבע, פריסה לעמודות, PDF, כפתורים).
// טעינה ב-vm עם window מדומה בלבד — הקובץ לא נוגע ב-document בזמן הטעינה.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const code = readFileSync(new URL('../doc-image.js', import.meta.url), 'utf8');
const ctx = vm.createContext({ window: {}, console });
vm.runInContext(code, ctx, { filename: 'doc-image.js' });
const DI = ctx.window.DocImage;
const J = x => JSON.parse(JSON.stringify(x));
const m10 = s => s.length * 10;   // כל תו 10px

test('נטען בלי document', () => {
  for (const k of ['wrapLines', 'dirOf', 'readableOn', 'flowColumns', 'buildPdf', 'pickActions']) assert.equal(typeof DI[k], 'function');
});

test('wrapLines: עטיפה לפי רווחים, מילה ארוכה נשברת, ריק → [""]', () => {
  assert.deepEqual(J(DI.wrapLines('aaa bbb ccc', 70, m10)), ['aaa bbb', 'ccc']);
  assert.deepEqual(J(DI.wrapLines('aaa bbb ccc', 200, m10)), ['aaa bbb ccc']);
  assert.deepEqual(J(DI.wrapLines('x'.repeat(25), 100, m10)), ['x'.repeat(10), 'x'.repeat(10), 'x'.repeat(5)]);
  assert.deepEqual(J(DI.wrapLines('ab ' + 'y'.repeat(12) + ' cd', 100, m10)), ['ab', 'y'.repeat(10), 'yy cd']);
  assert.deepEqual(J(DI.wrapLines('', 100, m10)), ['']);
  assert.deepEqual(J(DI.wrapLines(null, 100, m10)), ['']);
  assert.deepEqual(J(DI.wrapLines('  a   b  ', 100, m10)), ['a b']);
  assert.deepEqual(J(DI.wrapLines('שורה\nשנייה', 1000, m10)), ['שורה', 'שנייה']);
  // אף שורה לא רחבה מהמותר
  const long = 'Progesterone (לנשים ולמשתמשים בסטרואידים, לפי צורך) ' + 'z'.repeat(140);
  for (const l of DI.wrapLines(long, 300, m10)) assert.ok(m10(l) <= 300);
});

test('dirOf', () => {
  assert.equal(DI.dirOf('ALT (GPT)'), 'ltr');
  assert.equal(DI.dirOf('Estradiol (E2)'), 'ltr');
  assert.equal(DI.dirOf('CBC – ספירת דם מלאה'), 'rtl');
  assert.equal(DI.dirOf('(לנשים בלבד)'), 'rtl');
  assert.equal(DI.dirOf('050-1234567'), 'ltr');
  assert.equal(DI.dirOf(''), 'ltr');
});

test('readableOn: צבע כהה מובהר, צבע בהיר נשאר', () => {
  assert.equal(DI.readableOn('#000080'), '#8c8cc6');
  assert.equal(DI.readableOn('#000000'), '#8c8c8c');
  assert.equal(DI.readableOn('#FF6B00'), '#FF6B00');
  assert.equal(DI.readableOn('#ffffff'), '#ffffff');
  assert.equal(DI.readableOn('#00AA55'), '#00AA55');
  assert.equal(DI.readableOn('nope'), 'nope');
});

/* בלוקים בצורת רשימת ברירת המחדל, בגבהים של הציור האמיתי: 7 כותרות
   (68), 30 פריטים קצרים (48), 5 עם הערה בשורה אחת (78) ואחד בשתיים (108) */
function defaultShaped() {
  const counts = [6, 4, 5, 4, 3, 9, 5];
  const withNote = new Set(['5-7', '5-8', '6-1', '6-2', '6-3']);
  const b = [];
  counts.forEach((n, s) => {
    b.push({ h: 68, keepNext: true });
    for (let i = 0; i < n; i++) b.push({ h: s + '-' + i === '6-4' ? 108 : withNote.has(s + '-' + i) ? 78 : 48 });
  });
  return b;
}
function keepNextNeverLast(blocks, pages) {
  const cols = [].concat(...pages);
  cols.forEach((col, ci) => {
    const lastIdx = col[col.length - 1];
    if (ci < cols.length - 1 || lastIdx < blocks.length - 1) assert.ok(!blocks[lastIdx].keepNext, 'כותרת בתחתית עמודה ' + ci);
  });
}
function allInOrder(blocks, pages) {
  assert.deepEqual([].concat(...[].concat(...pages)), blocks.map((_, i) => i));
}

test('flowColumns: רשימת ברירת המחדל — עמוד אחד, שתי עמודות מלאות', () => {
  const b = defaultShaped();
  assert.equal(b.length, 43);
  const pages = DI.flowColumns(b, { colH: 1290, cols: 2 });
  assert.equal(pages.length, 1);
  assert.equal(pages[0].length, 2);
  assert.ok(pages[0].every(c => c.length > 0));
  allInOrder(b, pages);
  keepNextNeverLast(b, pages);
  // מאוזן: ההפרש בין העמודות קטן מבלוק אחד ועוד כותרת
  const h = c => c.reduce((s, i) => s + b[i].h, 0);
  assert.ok(Math.abs(h(pages[0][0]) - h(pages[0][1])) < 200);
});

test('flowColumns: 200 בלוקים → כמה עמודים, הכל בסדר, כותרת אף פעם לא אחרונה', () => {
  const b = Array.from({ length: 200 }, (_, i) => (i % 8 === 0 ? { h: 76, keepNext: true } : { h: 50 + (i % 3) * 30 }));
  const pages = DI.flowColumns(b, { colH: 1200, cols: 2 });
  assert.ok(pages.length > 1);
  assert.ok(pages.every(p => p.length <= 2));
  allInOrder(b, pages);
  keepNextNeverLast(b, pages);
  const used = c => c.reduce((s, i) => s + b[i].h, 0);
  pages.forEach(p => p.forEach(c => assert.ok(used(c) <= 1200)));
});

test('flowColumns: בלוק גבוה מעמודה — לבד בעמודה, והלולאה נגמרת', () => {
  const b = [{ h: 50 }, { h: 5000 }, { h: 50 }, { h: 3000, keepNext: true }, { h: 40 }];
  const pages = DI.flowColumns(b, { colH: 1000, cols: 2 });
  allInOrder(b, pages);
  const cols = [].concat(...pages);
  assert.ok(cols.some(c => c.length === 1 && c[0] === 1));
  // עמודה אחת: אין איזון, רק חלוקה
  const one = DI.flowColumns([{ h: 600 }, { h: 600 }, { h: 600 }], { colH: 1000, cols: 1 });
  assert.equal(one.length, 3);
  assert.deepEqual(J(DI.flowColumns([], { colH: 1000, cols: 2 })), []);
});

function fakeJpeg(n, seed) {
  const b = new Uint8Array(n);
  for (let i = 0; i < n; i++) b[i] = (i * 31 + seed) & 255;
  b[0] = 0xFF; b[1] = 0xD8; b[n - 2] = 0xFF; b[n - 1] = 0xD9;
  return b;
}
function checkPdf(pages) {
  const bytes = DI.buildPdf(pages);
  const s = Buffer.from(bytes).toString('latin1');
  assert.ok(s.startsWith('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n'));
  assert.ok(s.endsWith('%%EOF\n'));
  assert.equal((s.match(/\/Type \/Page\b(?!s)/g) || []).length, pages.length);
  assert.ok(s.includes('/Count ' + pages.length));
  // xref: כל היסט מצביע בדיוק על "N 0 obj"
  const xi = s.lastIndexOf('\nxref\n') + 1;
  const sx = s.match(/startxref\n(\d+)\n%%EOF\n$/);
  assert.equal(Number(sx[1]), xi);
  const head = s.slice(xi).split('\n');
  assert.equal(head[1], '0 ' + (3 + 3 * pages.length));
  assert.equal(head[2], '0000000000 65535 f ');
  for (let k = 1; k < 3 + 3 * pages.length; k++) {
    const line = head[2 + k];
    assert.match(line, /^\d{10} 00000 n $/);
    assert.equal(line.length + 1, 20);   // 20 בתים לשורה כולל \n
    const off = Number(line.slice(0, 10));
    assert.ok(s.startsWith(k + ' 0 obj\n', off), 'obj ' + k);
  }
  // התמונה: האורך הוא אורך ה-JPEG, והבתים נכנסו כמו שהם
  pages.forEach((p, i) => {
    const I = 5 + 3 * i;
    const at = s.indexOf(I + ' 0 obj\n');
    const dict = s.slice(at, s.indexOf('stream\n', at));
    assert.ok(dict.includes('/Length ' + p.jpeg.length + ' '));
    assert.ok(dict.includes('/Width ' + p.w + ' /Height ' + p.h));
    const start = s.indexOf('stream\n', at) + 7;
    assert.ok(Buffer.from(bytes.slice(start, start + p.jpeg.length)).equals(Buffer.from(p.jpeg)));
    assert.equal(s.slice(start + p.jpeg.length, start + p.jpeg.length + 10), '\nendstream');
    const PH = (595.28 * p.h / p.w).toFixed(2);
    assert.ok(s.includes('/MediaBox [0 0 595.28 ' + PH + ']'));
    assert.ok(s.includes('q 595.28 0 0 ' + PH + ' 0 0 cm /Im0 Do Q'));
  });
  return s;
}

test('buildPdf: עמוד אחד', () => {
  const s = checkPdf([{ jpeg: fakeJpeg(1000, 1), w: 1240, h: 1754 }]);
  assert.ok(s.includes('/MediaBox [0 0 595.28 842.03]'));
});

test('buildPdf: שלושה עמודים, גבהים שונים', () => {
  checkPdf([
    { jpeg: fakeJpeg(1500, 2), w: 1240, h: 1754 },
    { jpeg: fakeJpeg(800, 3), w: 1240, h: 1754 },
    { jpeg: fakeJpeg(2000, 4), w: 1240, h: 2100 },
  ]);
});

test('pickActions', () => {
  // אייפון באפליקציה: שיתוף בלבד
  assert.deepEqual(J(DI.pickActions({ shareImg: true, sharePdf: true, native: true, hasUpload: true, pages: 1 })), ['share-img', 'share-pdf']);
  // מחשב בלי שיתוף: שמירה
  assert.deepEqual(J(DI.pickActions({ shareImg: false, sharePdf: false, native: false, hasUpload: true, pages: 1 })), ['save-img', 'save-pdf']);
  // דפדפן בטלפון עם שיתוף: שיתוף וגם שמירה
  assert.deepEqual(J(DI.pickActions({ shareImg: true, sharePdf: true, native: false, pages: 1 })), ['share-img', 'share-pdf', 'save-img', 'save-pdf']);
  // אפליקציית אנדרואיד: פתיחה בדפדפן
  assert.deepEqual(J(DI.pickActions({ shareImg: false, sharePdf: false, native: true, hasUpload: true, pages: 1 })), ['open-pdf', 'open-img']);
  assert.deepEqual(J(DI.pickActions({ shareImg: false, sharePdf: false, native: true, hasUpload: true, pages: 2 })), ['open-pdf']);
  // בלי העלאה אין מה לפתוח
  assert.deepEqual(J(DI.pickActions({ native: true, pages: 1 })), []);
  // צ'אט נוסף בסוף
  assert.deepEqual(J(DI.pickActions({ shareImg: true, sharePdf: true, native: true, hasUpload: true, hasChat: true, pages: 1 })), ['share-img', 'share-pdf', 'chat']);
  assert.deepEqual(J(DI.pickActions({ native: true, hasUpload: true, hasChat: true, pages: 3 })), ['open-pdf', 'chat']);
});

// canvasBlob ו-resolveLogo צריכים טיימר, Blob, atob ו-Image — כאן מדומים, בלי דפדפן
function loadWith(extra) {
  const c = vm.createContext({ window: {}, console, setTimeout, clearTimeout, Blob, atob, ...extra });
  vm.runInContext(code, c, { filename: 'doc-image.js' });
  return c.window.DocImage;
}
const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const fakeCanvas = toBlob => ({ toBlob, toDataURL: () => 'data:image/png;base64,' + Buffer.from(PNG_SIG).toString('base64') });

test('canvasBlob: toBlob שלא עונה, null או שגיאה → toDataURL; SecurityError עולה הלאה', async () => {
  const D = loadWith({});
  const real = new Blob(['x'], { type: 'image/png' });
  assert.equal(await D.canvasBlob(fakeCanvas(cb => cb(real)), 'image/png', 50), real);
  const sig = async b => [...new Uint8Array(await b.arrayBuffer())];
  const t0 = Date.now();
  const hung = await D.canvasBlob(fakeCanvas(() => {}), 'image/png', 30);       // לא עונה לעולם
  assert.ok(Date.now() - t0 < 1000);
  assert.deepEqual(await sig(hung), PNG_SIG);
  assert.equal(hung.type, 'image/png');
  assert.deepEqual(await sig(await D.canvasBlob(fakeCanvas(cb => cb(null)), 'image/png', 5000)), PNG_SIG);
  assert.deepEqual(await sig(await D.canvasBlob(fakeCanvas(() => { throw new Error('x'); }), 'image/png', 5000)), PNG_SIG);
  const sec = Object.assign(new Error('tainted'), { name: 'SecurityError' });
  await assert.rejects(D.canvasBlob(fakeCanvas(() => { throw sec; }), 'image/png', 5000), e => e.name === 'SecurityError');
});

test('resolveLogo: נכשל → האייקון; logoFallback=false → בלי לוגו; קנבס הבדיקה משתחרר', async () => {
  const tried = [], probes = [];
  class FakeImage {
    set src(u) {
      tried.push(u);
      this.naturalWidth = u.startsWith('icon-512.png') || u.startsWith('good') ? 10 : 0;
      setTimeout(() => (this.naturalWidth ? this.onload() : this.onerror()), 0);
    }
  }
  const document = { createElement: () => {
    const cv = { width: 300, height: 150, getContext: () => ({ drawImage() {}, getImageData() {} }) };
    probes.push(cv); return cv;
  } };
  const D = loadWith({ Image: FakeImage, document });
  assert.equal(await D.resolveLogo(''), null);
  assert.equal(tried.length, 0);
  const fb = await D.resolveLogo('bad.png');
  assert.equal(fb.naturalWidth, 10);
  assert.deepEqual(tried, ['bad.png?cors=1', 'icon-512.png?cors=1']);
  tried.length = 0;
  assert.equal(await D.resolveLogo('bad.png', false), null);
  assert.deepEqual(tried, ['bad.png?cors=1']);
  tried.length = 0;
  assert.ok(await D.resolveLogo('good.png?v=2', false));
  assert.deepEqual(tried, ['good.png?v=2&cors=1']);
  assert.ok(probes.length >= 2 && probes.every(c => c.width === 0 && c.height === 0));
});

// בלוק תמונות (דוח ניתוח הטכניקה): מדידה עם הקשר מדידה מדומה — כל תו 10px
const fakeMc = () => ({ font: '', measureText: s => ({ width: String(s).length * 10 }) });
const canvasOf = (w, h) => ({ width: w, height: h });

test('בלוק image: מדידה — רוחב תא, שורות כיתוב וגובה', () => {
  assert.equal(typeof DI.measureBlock, 'function');
  const colW = 1100;
  const two = DI.measureBlock(fakeMc(), { t: 'image', images: [{ canvas: canvasOf(360, 480), caption: 'תחתית התנועה' }, { canvas: canvasOf(360, 480), caption: 'נקודת ההתחלה' }] }, colW);
  assert.equal(two.cw, (colW - 24) / 2);
  assert.equal(two.imgH, 520);
  assert.equal(two.h, 520 + 1 * 28 + 30);
  // כיתוב ארוך מהתא נעטף, והגובה לפי התא עם הכי הרבה שורות
  const long = 'מילה '.repeat(30).trim();
  const wrapped = DI.measureBlock(fakeMc(), { t: 'image', h: 400, images: [{ canvas: canvasOf(10, 10), caption: long }, { canvas: canvasOf(10, 10), caption: 'קצר' }, { canvas: canvasOf(10, 10) }] }, colW);
  const cw3 = (colW - 2 * 24) / 3;
  assert.equal(wrapped.cw, cw3);
  const lines = DI.wrapLines(long, cw3, s => s.length * 10).length;
  assert.ok(lines > 1);
  assert.equal(wrapped.h, 400 + lines * 28 + 30);
  // יותר משלוש — שלוש הראשונות; בלי תמונות — גובה 0 (הבלוק לא מצויר)
  assert.equal(DI.measureBlock(fakeMc(), { t: 'image', images: Array(5).fill({ canvas: canvasOf(5, 5) }) }, colW).cells.length, 3);
  assert.equal(DI.measureBlock(fakeMc(), { t: 'image', images: [] }, colW).h, 0);
  // בלוק בגובה הזה נכנס לפריסה כמו כל בלוק
  const pages = DI.flowColumns([{ h: 100 }, { h: two.h }, { h: 200 }], { colH: 2000, cols: 1 });
  assert.deepEqual(J(pages), [[[0, 1, 2]]]);
});

test('בלוק image: ציור — מרכוז בתוך התא, קנבס חסר או ריק לא מצייר ולא זורק', () => {
  const calls = [];
  const ctx = new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : (...a) => { calls.push([k, ...a]); }),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  const th = { muted: '#999', fg: '#fff', accent: '#f60' };
  const L = DI.measureBlock(fakeMc(), { t: 'image', images: [
    { canvas: canvasOf(360, 480), caption: 'א' }, { canvas: null, caption: 'ב' }, { canvas: canvasOf(0, 0), caption: 'ג' }] }, 1100);
  assert.doesNotThrow(() => DI.drawBlock(ctx, L, 1170, 100, 1100, th));
  const draws = calls.filter(c => c[0] === 'drawImage');
  assert.equal(draws.length, 1);
  // התמונה הראשונה בתא הימני: 360×480 בתא צר (שלושה תאים) → רוחב התא, ממורכזת לגובה
  const cw = (1100 - 48) / 3;
  const [, , dx, dy, dw, dh] = draws[0];
  assert.ok(Math.abs(dw - cw) < 0.01);
  assert.ok(Math.abs(dh - 480 * cw / 360) < 0.01);
  assert.ok(Math.abs(dy - (100 + (520 - dh) / 2)) < 0.01);
  assert.ok(Math.abs(dx + dw / 2 - (1170 - cw / 2)) < 0.01);
  // רק הכיתוב של התמונה שצוירה
  assert.deepEqual(calls.filter(c => c[0] === 'fillText').map(c => c[1]), ['א']);
  // שתי תמונות: התא רחב, הגובה מגביל → 520, ממורכזת לרוחב
  calls.length = 0;
  const L2 = DI.measureBlock(fakeMc(), { t: 'image', images: [{ canvas: canvasOf(360, 480) }, { canvas: canvasOf(360, 480) }] }, 1100);
  DI.drawBlock(ctx, L2, 1170, 0, 1100, th);
  const d2 = calls.filter(c => c[0] === 'drawImage');
  assert.equal(d2.length, 2);
  assert.equal(Math.round(d2[0][5]), 520);
  assert.equal(Math.round(d2[0][4]), 390);
  assert.ok(d2[0][2] > d2[1][2], 'הראשונה מימין');
  assert.equal(calls.filter(c => c[0] === 'fillText').length, 0);
});
