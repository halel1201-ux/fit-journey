// בדיקות ל-form-check.js: ניתוח טכניקה מנקודות הגוף. בלי סרטונים אמיתיים:
// הכל מדמות מקלות שנבנית כאן (synth), בצילום מהצד, בזמן ובזוויות שאנחנו קובעים.
// film-guide.js נטען לפני, כמו בדף המאמן.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const fgCode = readFileSync(new URL('../film-guide.js', import.meta.url), 'utf8');
const fcCode = readFileSync(new URL('../form-check.js', import.meta.url), 'utf8');
function load(extra = {}) {
  const ctx = vm.createContext({ window: {}, console, ...extra });
  vm.runInContext(fgCode, ctx, { filename: 'film-guide.js' });
  vm.runInContext(fcCode, ctx, { filename: 'form-check.js' });
  return ctx;
}
const FC = load().window.FormCheck;
const J = x => JSON.parse(JSON.stringify(x));

/* ── הדמות ──
   קינמטיקה קדימה במרחב ריבועי (יחידה = גובה הפריים), ואז המרה לקואורדינטות
   מנורמלות לפי היחס רוחב/גובה. הקרסול קבוע ב-(0.5, 0.9) של הפריים, הפנים ל-+x.
   שוק 0.20, ירך 0.20, גו 0.25, זרוע 0.14, אמה 0.13. בהונות 0.08 לפני הקרסול,
   עקב 0.03 מאחוריו.
   joint: 'knee' — הברך מניעה גם את הירך (כמו סקוואט); 'hip' — הברך קרוב ל-165
   והגו מתקפל; 'elbow' — רק היד זזה.
   כל חזרה: ירידה (ecc), עצירה קצרה בתחתית (hold), עלייה (con), עצירה למעלה (pause). */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = r => (r() + r() + r() + r() - 2) * Math.sqrt(3);
const RAD = Math.PI / 180;
const rot = (v, deg) => { const c = Math.cos(deg * RAD), s = Math.sin(deg * RAD); return [v[0] * c - v[1] * s, v[0] * s + v[1] * c]; };
const add = (p, v, k) => [p[0] + v[0] * k, p[1] + v[1] * k];
function lerpKeys(keys, t) {
  if (!keys.length) return 0;
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const [t0, v0] = keys[i - 1], [t1, v1] = keys[i];
      return t1 === t0 ? v1 : v0 + (v1 - v0) * (t - t0) / (t1 - t0);
    }
  }
  return keys[keys.length - 1][1];
}

function synth(o) {
  o = { fps: 10, aspect: 0.75, idleBefore: 3, idleAfter: 3, rest: 'max', joint: 'knee', side: 'l', noise: 0, dropout: 0,
    foreshorten: null, nullFrac: 0, seed: 7, reps: [], leanK: 0.2, ...o };
  const R = rng(o.seed);
  const top = o.top != null ? o.top : (o.joint === 'knee' ? 172 : o.joint === 'hip' ? 175 : 170);
  const kneeTop = o.kneeTop != null ? o.kneeTop : 170;
  const eRest = o.elbow ? o.elbow.rest : 170;
  const ch = { a: [], k: [], e: [], lo: [] };
  const key = (t, v) => { for (const n in v) ch[n].push([t, v[n]]); };
  const eAt = p => (o.elbow ? o.elbow.rest + (o.elbow.mid - o.elbow.rest) * p : eRest);
  if (o.swing) {
    const s = o.swing;
    ch.e.push([0, eRest], [s.at, eRest], [s.at + s.dur / 2, 10], [s.at + s.dur, eRest]);
  }
  let t = o.idleBefore;
  key(0, { a: top, k: kneeTop, lo: 0 });
  key(t, { a: top, k: kneeTop, lo: 0 });
  if (!o.swing) ch.e.push([0, eRest], [t, eRest]);
  const setStart = t;
  o.reps.forEach(r => {
    const ecc = r.ecc ?? 1.5, con = r.con ?? 1.0, pause = r.pause ?? 0.5, hold = r.hold ?? 0.2;
    const kb = r.knee != null ? r.knee : kneeTop;
    key(t += ecc, { a: r.mid, k: kb, lo: 0 }); ch.e.push([t, eAt(1)]);
    key(t += hold, { a: r.mid, k: kb, lo: 0 }); ch.e.push([t, eAt(1)]);
    if (r.hipsFirst) {
      /* תחילת העלייה: הברך נפתחת 20° והגו מתקפל 12° נטו; אחר כך הברך
         ממשיכה להיפתח והחזה עוד נשאר למטה, ורק בסוף מתיישר */
      const dir = Math.sign(top - r.mid);
      key(t += 0.3, { a: r.mid + 20 * dir, k: kb, lo: 12 + o.leanK * 20 });
      key(t += 0.2, { a: r.mid + 40 * dir, k: kb, lo: 12 + o.leanK * 40 });
      ch.e.push([t, eAt(1)]);
      key(t += con - 0.5, { a: top, k: kneeTop, lo: 0 }); ch.e.push([t, eAt(0)]);
    } else {
      key(t += con, { a: top, k: kneeTop, lo: 0 }); ch.e.push([t, eAt(0)]);
    }
    key(t += pause, { a: top, k: kneeTop, lo: 0 }); ch.e.push([t, eAt(0)]);
  });
  const setEnd = t;
  const total = t + o.idleAfter;
  const n = Math.floor(total * o.fps) + 1;
  const frames = [];
  let walk = top;
  for (let i = 0; i < n; i++) {
    const tt = i / o.fps;
    if (o.nullFrac && R() < o.nullFrac) { frames.push({ t: tt, pts: null }); continue; }
    let th = lerpKeys(ch.a, tt);
    if (o.walk) { walk = Math.max(60, Math.min(175, walk + o.walk * gauss(R))); th = walk; }
    if (o.noise) th += o.noise * gauss(R);
    let thK, thH = null, lean, elbowA = lerpKeys(ch.e, tt);
    const lo = lerpKeys(ch.lo, tt);
    if (o.joint === 'knee') thK = th;
    else if (o.joint === 'hip') { thH = th; thK = lerpKeys(ch.k, tt); }
    else { thK = 175; elbowA = th; }
    const f = 180 - thK, s = 0.24 * f, tilt = 0.76 * f;
    if (o.joint === 'knee') lean = o.leanK * f + lo;
    else if (o.joint === 'hip') lean = 180 - thH - tilt;
    else lean = 2;
    const A = [0.5 * o.aspect, 0.1];
    const K = add(A, [Math.sin(s * RAD), Math.cos(s * RAD)], 0.20);
    const thigh = o.foreshorten === 'thigh' ? 0.20 * (0.35 + 0.65 * R()) : 0.20;
    const H = add(K, [-Math.sin(tilt * RAD), Math.cos(tilt * RAD)], thigh);
    const up = [Math.sin(lean * RAD), Math.cos(lean * RAD)];
    const S = add(H, up, 0.25);
    const upper = o.joint === 'hip' ? [0, -1] : rot([-up[0], -up[1]], o.joint === 'knee' ? 25 : 0);
    const E = add(S, upper, 0.14);
    const W = add(E, rot(upper, 180 - elbowA), 0.13);
    const toe = [A[0] + 0.08, A[1] - 0.02], heel = [A[0] - 0.03, A[1] - 0.015];
    const head = add(S, up, 0.1);
    const inSet = tt >= setStart && tt <= setEnd;
    const drop = o.dropout && inSet && R() < o.dropout;
    const vis = near => (drop ? 0.2 : near ? 0.95 : 0.4);
    const L = o.side === 'l';
    const P = (p, near, dx = 0) => [+((p[0] + dx) / o.aspect).toFixed(4), +(1 - p[1]).toFixed(4), vis(near)];
    const pts = new Array(33);
    for (let k = 0; k <= 10; k++) pts[k] = P(head, true, 0.005 * k);
    const both = (li, p) => { pts[li] = P(p, L, 0); pts[li + 1] = P(p, !L, -0.01); };
    both(11, S); both(13, E); both(15, W); both(17, W); both(19, W); both(21, W);
    both(23, H); both(25, K); both(27, A); both(29, heel); both(31, toe);
    frames.push({ t: tt, pts });
  }
  return { frames, fps: o.fps, aspect: o.aspect, setStart, setEnd };
}
const reps = (n, r) => Array.from({ length: n }, (_, i) => (typeof r === 'function' ? r(i) : { ...r }));
const run = (s, exercise, extra = {}, over) => FC.analyze({ frames: s.frames, fps: s.fps, aspect: s.aspect, exercise, ...extra }, over);
const CLEAN = () => synth({ reps: reps(8, { mid: 70, ecc: 1.5, con: 1.0, pause: 0.5 }) });

test('נטען בלי document', () => {
  const c = load();
  for (const k of ['angle', 'lean', 'pickSide', 'series', 'smooth', 'extrema', 'segmentReps', 'candidates', 'analyze', 'parseSetMessage', 'summaryLines'])
    assert.equal(typeof c.window.FormCheck[k], 'function', k);
  assert.ok(Object.isFrozen(c.window.FormCheck.CONFIG) && Object.isFrozen(c.window.FormCheck.CONFIG.reps));
});

test('angle: זווית ישרה, ואותה תנוחה בשלושה יחסי פריים', () => {
  assert.equal(Math.round(FC.angle([0.5, 0.2], [0.5, 0.5], [0.8, 0.5], 1)), 90);
  assert.equal(FC.angle([0.5, 0.5], [0.5, 0.5], [0.8, 0.5], 1), null);
  const base = synth({ aspect: 1, reps: reps(2, { mid: 70 }) });
  for (const aspect of [0.75, 1.333]) {
    const s = synth({ aspect, reps: reps(2, { mid: 70 }) });
    for (const joint of ['knee', 'hip', 'elbow', 'shoulder']) {
      const a = FC.series(base.frames, joint, 'l', 1, FC.CONFIG);
      const b = FC.series(s.frames, joint, 'l', aspect, FC.CONFIG);
      a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= 1, `${joint} ${aspect} @${i}: ${v} / ${b[i]}`));
    }
  }
  // הטיית הגו: 0 = זקוף, 90 = אופקי
  assert.equal(Math.round(FC.lean([0.5, 0.2], [0.5, 0.5], 1)), 0);
  assert.equal(Math.round(FC.lean([0.8, 0.5], [0.5, 0.5], 1)), 90);
});

test('pickSide: שמאל 0.95 / ימין 0.4 → שמאל, ולהפך', () => {
  const l = FC.pickSide(synth({ reps: reps(2, { mid: 70 }) }).frames, FC.CONFIG);
  assert.equal(l.side, 'l');
  assert.ok(l.visL > 0.9 && l.visR < 0.5);
  assert.equal(FC.pickSide(synth({ side: 'r', reps: reps(2, { mid: 70 }) }).frames, FC.CONFIG).side, 'r');
});

test('smooth: ממלא חור קצר, משאיר חור של 2 שניות, מוריד קפיצה בודדת', () => {
  const a = Array.from({ length: 60 }, (_, i) => 100 + i);
  a[10] = a[11] = a[12] = null;                 // 3 דגימות
  for (let i = 30; i < 50; i++) a[i] = null;    // 2 שניות ב-10 לשנייה
  a[20] = 500;                                   // קפיצה
  const s = FC.smooth(a, 10, FC.CONFIG);
  for (const i of [10, 11, 12]) assert.ok(Math.abs(s[i] - (100 + i)) < 0.01, 'filled ' + i);
  for (let i = 30; i < 50; i++) assert.equal(s[i], null);
  assert.ok(Math.abs(s[20] - 120) < 1, 'spike ' + s[20]);
  assert.equal(s.length, 60);
});

test('extrema: סינוס של 5 מחזורים; אות שטוח → []', () => {
  // מתחיל בשיא: האלגוריתם סופר גם את נקודת ההתחלה והסוף כקיצון, ולכן סינוס שמתחיל
  // באמצע העלייה נותן 12 (מינימום בהתחלה ומקסימום בסוף)
  const sin = Array.from({ length: 500 }, (_, i) => 100 + 50 * Math.sin(2 * Math.PI * 5 * i / 500 + Math.PI / 2));
  const ex = FC.extrema(sin, 30);
  assert.ok(ex.length === 10 || ex.length === 11, 'count ' + ex.length);
  for (let i = 1; i < ex.length; i++) assert.notEqual(ex[i].type, ex[i - 1].type);
  assert.deepEqual(J(FC.extrema(new Array(50).fill(120), 30)), []);
});

test('סקוואט נקי', () => {
  const r = run(CLEAN(), 'סקוואט');
  assert.equal(r.quality.tracked, true);
  assert.equal(r.quality.anglesOk, true);
  assert.equal(r.primary.joint, 'knee');
  assert.equal(r.primary.rest, 'max');
  assert.equal(r.primary.source, 'family');
  assert.equal(r.reps.length, 8);
  assert.equal(r.summary.count, 8);
  assert.ok(Math.abs(r.summary.romMedian - 102) <= 4, 'rom ' + r.summary.romMedian);
  assert.ok(Math.abs(r.summary.eccMedian - 1.5) <= 0.2, 'ecc ' + r.summary.eccMedian);
  assert.ok(Math.abs(r.summary.conMedian - 1.0) <= 0.2, 'con ' + r.summary.conMedian);
  assert.equal(r.side, 'l');
  assert.deepEqual(J(r.summary.partial), []);
  assert.equal(r.summary.fade, false);
  assert.equal(r.angleSeries.length, CLEAN().frames.length);
  assert.deepEqual(J(r.reps.map(x => x.n)), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('המתנה ארוכה לפני הסט לא מנפחת את החזרה הראשונה', () => {
  const r = run(synth({ idleBefore: 8, reps: reps(8, { mid: 70 }) }), 'סקוואט');
  assert.equal(r.reps.length, 8);
  assert.ok(r.reps[0].ecc <= 1.8, 'ecc ' + r.reps[0].ecc);
  assert.ok(r.reps[0].t0 >= 7.9, 't0 ' + r.reps[0].t0);
});

test('תנועת הכנה לפני הסט לא נבחרת', () => {
  const s = synth({ idleBefore: 6, swing: { at: 1, dur: 2 }, reps: reps(8, { mid: 70 }) });
  const elbow = FC.series(s.frames, 'elbow', 'l', s.aspect, FC.CONFIG);
  assert.ok(Math.max(...elbow) - Math.min(...elbow) > 150, 'swing');
  const r = run(s, '');
  assert.equal(r.family, null);
  assert.equal(r.primary.joint, 'knee');
  assert.equal(r.primary.source, 'auto');
  assert.equal(r.reps.length, 8);
});

test('משפחה קובעת את המפרק', () => {
  // הברך והמרפק זזים יחד; לברך טווח גדול יותר
  const s = synth({ elbow: { rest: 170, mid: 90 }, reps: reps(8, { mid: 70 }) });
  const auto = run(s, '');
  assert.equal(auto.primary.joint, 'knee');
  assert.equal(auto.primary.source, 'auto');
  const fam = run(s, 'משיכת פולי עליון');
  assert.equal(fam.family, 'pull');
  assert.equal(fam.primary.joint, 'elbow');
  assert.equal(fam.primary.source, 'family');
  assert.equal(fam.reps.length, 8);
  // הבחירה הידנית של המאמן גוברת על השם; 'auto' = בלי משפחה
  assert.equal(run(s, 'משיכת פולי עליון', { familyId: 'auto' }).primary.joint, 'knee');
  assert.equal(run(s, '', { familyId: 'pull' }).primary.joint, 'elbow');
});

test('חזרות חלקיות', () => {
  const r = run(synth({ reps: reps(8, i => ({ mid: i === 4 || i === 6 ? 110 : 70 })) }), 'סקוואט');
  assert.equal(r.quality.tracked, true);
  assert.deepEqual(J(r.summary.partial), [5, 7]);
  assert.deepEqual(J(r.reps.filter(x => x.partial).map(x => x.n)), [5, 7]);
  assert.ok(r.quality.cvRom < 0.25);
});

test('דעיכה', () => {
  const r = run(synth({ reps: reps(9, i => ({ mid: 72 + 22 * i / 8 })) }), 'סקוואט');
  assert.equal(r.quality.tracked, true);
  assert.equal(r.summary.fade, true);
  assert.ok(r.summary.fadePct < 85 && r.summary.fadePct > 70, 'fadePct ' + r.summary.fadePct);
  assert.deepEqual(J(r.summary.partial), []);
});

test('כיסוי חלקי', () => {
  const r = run(synth({ dropout: 0.3, reps: reps(8, { mid: 70 }) }), 'סקוואט');
  assert.equal(r.quality.tracked, false);
  assert.equal(r.quality.reason, 'unstable');
  assert.ok(r.quality.cover < 0.85);
  assert.equal(r.score, null);
  assert.deepEqual(J(r.reps), []);
});

test('רעש אקראי', () => {
  /* שלד שהמנוע איבד: הזוויות קופצות מדגימה לדגימה (הליכה אקראית עם צעד
     של 25°). השער דוחה כמעט תמיד; צירוף מקרים נדיר של "חזרות" אחידות
     יכול לעבור, ולכן הבדיקה היא על 20 זרעים */
  let tracked = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const r = run(synth({ walk: 25, seed, idleBefore: 0, idleAfter: 0, reps: reps(10, { mid: 70 }) }), '');
    if (r.quality.tracked) tracked++;
    else assert.ok(['unstable', 'no_reps'].includes(r.quality.reason));
    if (seed === 1) assert.equal(r.quality.tracked, false);
  }
  assert.ok(tracked <= 1, 'tracked ' + tracked + ' / 20');
});

test('אין תנועה; אין גוף', () => {
  const idle = run(synth({ idleBefore: 10, idleAfter: 10 }), 'סקוואט');
  assert.equal(idle.quality.tracked, false);
  assert.equal(idle.quality.reason, 'no_reps');
  const none = run(synth({ nullFrac: 0.7, reps: reps(8, { mid: 70 }) }), 'סקוואט');
  assert.equal(none.quality.tracked, false);
  assert.equal(none.quality.reason, 'no_body');
  assert.ok(none.quality.detRate < 0.6);
  assert.equal(run({ frames: [], fps: 10, aspect: 0.75 }, '').quality.reason, 'no_body');
});

test('צילום באלכסון: חזרות כן, זוויות וציון לא', () => {
  const r = run(synth({ foreshorten: 'thigh', reps: reps(8, { mid: 70 }) }), 'סקוואט בסמית משין');
  assert.equal(r.quality.tracked, true);
  assert.equal(r.quality.repsOk, true);
  assert.equal(r.quality.anglesOk, false);
  assert.ok(r.quality.bone < 0.6);
  assert.equal(r.score, null);
  assert.equal(r.reps.length, 8);
  assert.equal(r.summary.romMedian, null);
  assert.ok(r.reps.every(x => x.rom === null && x.romPct > 0));
  const lines = FC.summaryLines(r);
  assert.ok(lines.length >= 3);
  assert.ok(lines.every(l => !l.includes('°')), lines.join(' | '));
  assert.ok(lines.includes('טווח תנועה: יחסי בלבד'));
  assert.equal(r.notice.id, 'oblique');
});

test('קצב ניטרלי בלי משפחה', () => {
  const r = run(CLEAN(), '');
  assert.equal(r.quality.tracked, true);
  assert.ok(r.reps.every(x => x.ecc === null && x.con === null && x.out > 0 && x.back > 0));
  assert.equal(r.summary.eccMedian, null);
  assert.ok(Math.abs(r.summary.outMedian - 1.5) <= 0.2 && Math.abs(r.summary.backMedian - 1.0) <= 0.2);
});

test('parseSetMessage', () => {
  assert.deepEqual(J(FC.parseSetMessage('🎥 תיעוד סט לבדיקה — דדליפט רומני (רגליים (דגש ישבן))')),
    { exercise: 'דדליפט רומני', day: 'רגליים (דגש ישבן)' });
  assert.deepEqual(J(FC.parseSetMessage('🎥 תיעוד סט לבדיקה — סקוואט בסמית משין (יום ב — רגליים (כבד))')),
    { exercise: 'סקוואט בסמית משין', day: 'יום ב — רגליים (כבד)' });
  assert.deepEqual(J(FC.parseSetMessage('🎥 תיעוד סט לבדיקה — תרגיל 3 (אימון)')), { exercise: '', day: 'אימון' });
  assert.deepEqual(J(FC.parseSetMessage('🎥 תיעוד סט לבדיקה - לחיצת חזה בשיפוע חיובי עם מוט (חזה)')),
    { exercise: 'לחיצת חזה בשיפוע חיובי עם מוט', day: 'חזה' });
  assert.equal(FC.parseSetMessage('היי, מה שלומך?'), null);
  assert.equal(FC.parseSetMessage(null), null);
});

/* ══ T4: בדיקות הדפוס, הציון, הטקסט והדוח ══ */
// זווית הברך בתחתית שנותנת עומק d = (y אגן − y ברך) / ירך בדמות: d = −cos(0.76·(180 − ברך))
const kneeForDepth = d => 180 - Math.acos(-d) / RAD / 0.76;
const SMITH = 'סקוואט בסמית משין';
const byId = (r, id) => r.findings.find(f => f.id === id);

test('סקוואט: עומק מלא, קצת מעל מקביל, גבוה', () => {
  const deep = run(synth({ reps: reps(8, { mid: kneeForDepth(0.1) }) }), SMITH);
  assert.ok(Math.abs(deep.metrics.depth - 0.1) < 0.06, 'depth ' + deep.metrics.depth);
  assert.ok(!byId(deep, 'depth_above') && !byId(deep, 'depth_shallow'));
  assert.equal(deep.score, 100);
  assert.deepEqual(J(deep.deductions), []);
  const above = run(synth({ reps: reps(8, { mid: kneeForDepth(-0.15) }) }), SMITH);
  assert.equal(byId(above, 'depth_above').points, 8);
  assert.equal(byId(above, 'depth_above').text, 'עומק: קצת מעל מקביל ברוב החזרות');
  assert.equal(above.score, 92);
  const high = run(synth({ reps: reps(8, { mid: kneeForDepth(-0.4) }) }), SMITH);
  assert.equal(byId(high, 'depth_shallow').points, 20);
  assert.equal(byId(high, 'depth_shallow').text, 'עומק: האגן נשאר גבוה מעל הברך ברוב החזרות');
  assert.equal(high.score, 80);
  assert.equal(high.pattern, 'squat');
});

test('סקוואט: האגן עולה לפני החזה', () => {
  const r = run(synth({ reps: reps(8, i => ({ mid: kneeForDepth(0.1), hipsFirst: i % 2 === 1 })) }), SMITH);
  const f = byId(r, 'hips_first');
  assert.ok(f, J(r.findings).map(x => x.id).join(','));
  assert.equal(f.text, 'האגן עולה לפני החזה ב-4 מתוך 8 חזרות');
  assert.equal(f.points, 10);
  assert.equal(r.score, 90);
  // בלי החזרות האלה — אין ממצא
  assert.ok(!byId(run(synth({ reps: reps(8, { mid: kneeForDepth(0.1) }) }), SMITH), 'hips_first'));
});

test('דדליפט: נעילה, ברכיים ברומני, ואותן תנועות בדדליפט רגיל', () => {
  const lock = run(synth({ joint: 'hip', top: 150, reps: reps(8, { mid: 80 }) }), 'דדליפט רומני');
  assert.equal(lock.primary.joint, 'hip');
  assert.equal(byId(lock, 'hinge_lock').points, 8);
  assert.equal(byId(lock, 'hinge_lock').text, 'פשיטת הירך למעלה לא מלאה (150°)');
  assert.equal(lock.score, 92);
  const info = byId(lock, 'hinge_info');
  assert.ok(info && info.info === true && info.points === 0);
  assert.match(info.text, /^בתחתית: זווית ירך \d+°, נטיית גו \d+°$/);
  const rdl = synth({ joint: 'hip', reps: reps(8, { mid: 80, knee: 120 }) });
  const a = run(rdl, 'דדליפט רומני');
  assert.equal(byId(a, 'rdl_knee').points, 10);
  assert.equal(byId(a, 'rdl_knee').text, 'הברכיים מתכופפות הרבה (120°), והתנועה מתקרבת לסקוואט');
  assert.ok(!byId(a, 'hinge_lock'));
  assert.equal(a.score, 90);
  const b = run(rdl, 'דדליפט עם משקולת יד');
  assert.ok(!byId(b, 'rdl_knee'));
  assert.ok(!byId(b, 'hips_first'));
  assert.equal(b.score, 100);
});

test('היפ טראסט ולחיצת רגליים', () => {
  const thr = run(synth({ joint: 'hip', top: 90, kneeTop: 90, reps: reps(8, { mid: 150, knee: 90, ecc: 1.0, con: 1.5 }) }), 'היפ טראסט עם מוט');
  assert.equal(thr.primary.rest, 'min');
  assert.equal(byId(thr, 'thrust_lock').points, 15);
  assert.ok(!byId(thr, 'thrust_shin'));
  assert.equal(thr.score, 85);
  const shin = run(synth({ joint: 'hip', top: 90, kneeTop: 140, reps: reps(8, { mid: 175, knee: 140, ecc: 1.0, con: 1.5 }) }), 'היפ טראסט עם מוט');
  assert.equal(byId(shin, 'thrust_shin').points, 5);
  assert.match(byId(shin, 'thrust_shin').text, /^זווית הברך למעלה 14\d°: כפות הרגליים רחוקות או קרובות מדי$/);
  const lp = mid => run(synth({ reps: reps(8, { mid }) }), 'לחיצת רגליים במכונה');
  const s115 = lp(115);
  assert.equal(byId(s115, 'press_shallow').points, 20);
  assert.equal(byId(s115, 'press_shallow').text, 'טווח קצר: הברך מגיעה רק ל-115° בתחתית');
  assert.equal(s115.score, 80);
  const s100 = lp(100);
  assert.equal(byId(s100, 'press_above').points, 8);
  assert.equal(byId(s100, 'press_above').text, 'טווח: הברך מגיעה ל-100° בתחתית');
  assert.equal(s100.score, 92);
  const s90 = lp(90);
  assert.ok(!byId(s90, 'press_above') && !byId(s90, 'press_shallow'));
  assert.equal(s90.score, 100);
});

test('ירידה מהירה; בלי כיוון ידוע — אף פעם', () => {
  const s = synth({ reps: reps(8, { mid: kneeForDepth(0.1), ecc: 0.6 }) });
  const r = run(s, SMITH);
  assert.equal(byId(r, 'fast_ecc').points, 8);
  assert.match(byId(r, 'fast_ecc').text, /^ירידה מהירה: 0\.[5-7] שניות בממוצע$/);
  assert.equal(r.score, 92);
  assert.ok(!byId(run(s, ''), 'fast_ecc'));
});

test('ציון: תקרה לחלקיות, לא מתחת ל-0, משפחה בלי דפוס, rescore', () => {
  const partial5 = run(synth({ reps: reps(11, i => ({ mid: i % 2 === 1 ? 90 : kneeForDepth(0.1) })) }), SMITH);
  assert.deepEqual(J(partial5.summary.partial), [2, 4, 6, 8, 10]);
  assert.equal(byId(partial5, 'partial').points, 16);
  assert.equal(byId(partial5, 'partial').text, 'חזרות חלקיות: 2, 4, 6, 8, 10 (פחות מ-75% מהטווח של החזרה הטובה)');
  assert.equal(partial5.score, 84);
  const bad = run(synth({ reps: reps(8, { mid: kneeForDepth(-0.4), ecc: 0.6 }) }), SMITH, {}, { points: { depthShallow: 90, fastEcc: 30 } });
  assert.equal(bad.score, 0);
  const curl = run(synth({ joint: 'elbow', reps: reps(8, { mid: 40 }) }), 'כפיפת מרפקים עם משקולות');
  assert.equal(curl.quality.tracked, true);
  assert.equal(curl.pattern, null);
  assert.equal(curl.score, null);
  assert.deepEqual(J(curl.deductions), []);
  assert.equal(curl.notice.id, 'no_score');
  assert.equal(curl.notice.text, 'לתרגיל הזה אין ציון. מוצגות מדידות בלבד.');
  const above = run(synth({ reps: reps(8, { mid: kneeForDepth(-0.15) }) }), SMITH);
  const rs = FC.rescore(above, ['depth_above']);
  assert.equal(rs.score, 100);
  assert.deepEqual(J(rs.deductions), []);
  assert.equal(FC.rescore(above, []).score, 92);
  assert.equal(FC.rescore(curl, []).score, null);
});

test('ממצא של 0 נקודות: לידיעה, בלי השפעה על הציון', () => {
  const r = run(synth({ top: 150, reps: reps(8, { mid: kneeForDepth(0.1) }) }), SMITH);
  const f = byId(r, 'squat_lock');
  assert.ok(f);
  assert.equal(f.points, 0);
  assert.equal(f.info, true);
  assert.equal(f.text, 'הרגליים לא מתיישרות עד הסוף למעלה (150°)');
  assert.equal(r.score, 100);
  assert.ok(!r.deductions.some(d => d.id === 'squat_lock'));
  // שורות "לידיעה" אחרי כל ההורדות
  const firstInfo = r.findings.findIndex(x => x.info);
  assert.ok(r.findings.slice(firstInfo).every(x => x.info));
});

test('טקסט: חלקיות, דעיכה, סיומת נקודות, שורות סיכום, חזרה אחר חזרה, כיתוב לצ׳אט', () => {
  const one = run(synth({ reps: reps(8, i => ({ mid: i === 4 ? 110 : 70 })) }), 'סקוואט');
  assert.equal(byId(one, 'partial').text, 'חזרה חלקית: 5 (פחות מ-75% מהטווח של החזרה הטובה)');
  assert.equal(byId(one, 'partial').points, 4);
  const two = run(synth({ reps: reps(8, i => ({ mid: i === 4 || i === 6 ? 110 : 70 })) }), 'סקוואט');
  assert.equal(byId(two, 'partial').text, 'חזרות חלקיות: 5, 7 (פחות מ-75% מהטווח של החזרה הטובה)');
  // האחוז בטקסט הולך אחרי partialFrac
  const p80 = run(synth({ reps: reps(8, i => ({ mid: i === 4 ? 110 : 70 })) }), 'סקוואט', {}, { consistency: { partialFrac: 0.8 } });
  assert.equal(byId(p80, 'partial').text, 'חזרה חלקית: 5 (פחות מ-80% מהטווח של החזרה הטובה)');
  const fade = run(synth({ reps: reps(9, i => ({ mid: 72 + 22 * i / 8 })) }), 'סקוואט');
  assert.equal(byId(fade, 'fade').text, 'הטווח מתקצר לקראת הסוף: השליש האחרון ב-' + fade.summary.fadePct + '% מהטווח של השליש הראשון');
  assert.equal(byId(fade, 'fade').points, 6);
  assert.equal(FC.pointsText(8), '‎-8 נק׳');
  assert.equal(FC.pointsText(8).charCodeAt(0), 0x200E);
  const clean = run(CLEAN(), 'סקוואט');
  assert.deepEqual(J(FC.summaryLines(clean)), ['8 חזרות', 'טווח תנועה: 102° (ברך)', 'קצב: ירידה 1.5 ש׳ · עלייה 1.0 ש׳', 'צד מצולם: שמאל']);
  assert.deepEqual(J(FC.summaryLines(run(CLEAN(), ''))), ['8 חזרות', 'טווח תנועה: 102° (ברך)', 'קצב: הלוך 1.5 ש׳ · חזור 1.0 ש׳', 'צד מצולם: שמאל']);
  assert.deepEqual(J(FC.repLines(clean)[0]), { n: 1, title: 'חזרה 1', note: 'טווח 102° · ירידה 1.5 ש׳ · עלייה 1.0 ש׳', partial: false });
  assert.equal(FC.repLines(run(CLEAN(), ''))[0].note, 'טווח 102° · הלוך 1.5 ש׳ · חזור 1.0 ש׳');
  assert.match(FC.repLines(two)[4].note, /^טווח 62° · ירידה 1\.5 ש׳ · עלייה 1\.[01] ש׳ · חלקית$/);
  const obl = run(synth({ foreshorten: 'thigh', reps: reps(8, i => ({ mid: i === 4 ? 110 : 70 })) }), 'סקוואט');
  assert.match(FC.repLines(obl)[0].note, /^טווח 1\d\d% · ירידה \d\.\d ש׳ · עלייה \d\.\d ש׳$/);
  assert.match(FC.repLines(obl)[4].note, /^טווח \d\d% · .* · חלקית$/);
  assert.equal(FC.chatCaption(clean, { female: true }), '🔬 ניתוח טכניקה: סקוואט');
  assert.equal(FC.chatCaption(run(CLEAN(), ''), {}), '🔬 ניתוח טכניקה');
});

test('reportSpec', () => {
  const above = run(synth({ reps: reps(8, { mid: kneeForDepth(-0.15) }) }), SMITH);
  const spec = FC.reportSpec(above, {}, { dateText: '14.12.2026' });
  assert.equal(spec.page, 'auto');
  assert.equal(spec.columns, 1);
  assert.equal(spec.width, 1240);
  assert.equal(spec.theme.bg, '#0a0a0a');
  assert.equal(spec.theme.accent, '#FF6B00');
  assert.equal(spec.theme.badge, '#FF6B00');
  assert.equal(spec.header.title, 'ניתוח טכניקה');
  assert.equal(spec.header.kicker, 'Fit Journey');
  assert.equal(spec.header.subtitle, SMITH + ' · 14.12.2026');
  assert.equal(spec.header.logoUrl, 'icon-512.png');
  assert.deepEqual(J(spec.header.badge), { text: '92 / 100', sub: 'הערכה אוטומטית' });
  assert.deepEqual(J(spec.blocks.map(b => b.t)), ['kv', 'section', 'item', 'section', ...Array(8).fill('item')]);
  const pr = J(spec.blocks[0].pairs);
  assert.deepEqual(pr[0], ['חזרות', '8']);
  assert.match(pr[1][1], /^\d+°$/);
  assert.equal(pr[1][2], 'ברך');
  assert.equal(pr[2][0], 'קצב');
  assert.match(pr[2][1], /^1\.5 \/ 1\.[01] ש׳$/);
  assert.equal(pr[2][2], 'ירידה / עלייה');
  assert.equal(spec.blocks[1].text, 'מה ראינו');
  assert.deepEqual(J(spec.blocks[2]), { t: 'item', text: 'עומק: קצת מעל מקביל ברוב החזרות', note: '‎-8 נק׳' });
  assert.equal(spec.blocks[3].text, 'חזרה אחר חזרה');
  assert.equal(spec.blocks[4].text, 'חזרה 1');
  assert.equal(spec.footer.note, FC.DISCLAIMER);
  assert.equal(spec.footer.left, 'הופק מ-Fit Journey · 14.12.2026');
  assert.equal(spec.footer.pageNumbers, false);
  // הממצא שהוסר לא מופיע, והתג מראה את הציון המחושב מחדש
  const rm = FC.reportSpec(above, { name: 'הלל', app_name: 'HF', brand_color: '#00AA55', logo_url: 'https://x/l.png' },
    { dateText: '14.12.2026', removedIds: ['depth_above'], note: 'יותר עמוק בסט הבא', images: [{ canvas: { width: 360, height: 480 }, caption: 'תחתית התנועה' }] });
  assert.deepEqual(J(rm.header.badge), { text: '100 / 100', sub: 'הערכה אוטומטית' });
  assert.ok(!rm.blocks.some(b => b.text === 'עומק: קצת מעל מקביל ברוב החזרות'));
  assert.equal(rm.header.kicker, 'HF · הלל');
  assert.equal(rm.header.logoUrl, 'https://x/l.png');
  assert.equal(rm.theme.accent, '#00AA55');
  assert.deepEqual(J(rm.blocks.map(b => b.t).slice(0, 4)), ['kv', 'image', 'section', 'item']);
  assert.equal(rm.blocks[3].text, 'לא נמצאו חריגות בסט הזה.');
  const last = rm.blocks[rm.blocks.length - 1];
  assert.deepEqual(J(last), { t: 'para', label: 'הערת המאמן', text: 'יותר עמוק בסט הבא', box: true });
  assert.equal(rm.blocks[1].images.length, 1);
  // צבע לא תקין → כתום; בלי תרגיל → רק התאריך
  assert.equal(FC.reportSpec(above, { brand_color: 'red' }, {}).theme.accent, '#FF6B00');
  const noEx = FC.reportSpec(run(CLEAN(), ''), {}, { dateText: '1.1.2027' });
  assert.equal(noEx.header.subtitle, '1.1.2027');
  assert.ok(!noEx.header.badge);
  assert.ok(!/ · $/.test(noEx.header.kicker) && !/ · $/.test(noEx.header.subtitle));
  // בלי ציון: הערת "אין ציון" בתיבה, והממצאים בלי נקודות
  assert.ok(noEx.blocks.some(b => b.t === 'para' && b.box && b.text === 'לתרגיל הזה אין ציון. מוצגות מדידות בלבד.'));
  const obl = FC.reportSpec(run(synth({ foreshorten: 'thigh', reps: reps(8, { mid: 70 }) }), 'סקוואט'), {}, {});
  assert.ok(obl.blocks.some(b => b.t === 'para' && b.box && b.text === FC.NOTICE.oblique));
  assert.equal(obl.blocks[0].pairs[1][1], 'יחסי');
  assert.ok(!JSON.stringify(obl.blocks).includes('°'));
  // ניתוח שנכשל — אין דוח
  assert.equal(FC.reportSpec(run(synth({ nullFrac: 0.7, reps: reps(8, { mid: 70 }) }), 'סקוואט'), {}, {}), null);
});

/* ══ תיקונים אחרי הסקירה ══ */
test('ספירה: 12 חזרות בקצב רציף, וגם עם עצירה של חצי שנייה למעלה → 12', () => {
  /* בסט של 9 חזרות ומעלה המנוחה ההפוכה (מתחתית לתחתית) נותנת N−1, והציון
     לבד בחר בה. באותו מפרק, כשהשניים עוברים את השער ושונים באחת — הגבוה */
  for (const [label, rep] of [['רציף', { mid: 75, ecc: 1.4, con: 1.1, pause: 0, hold: 0 }],
    ['עצירה 0.5', { mid: 75, ecc: 1.4, con: 1.1, pause: 0.5 }]]) {
    for (let seed = 1; seed <= 6; seed++) {
      const r = run(synth({ seed, noise: 1.5, reps: reps(12, rep) }), SMITH);
      assert.equal(r.quality.tracked, true, label + ' seed ' + seed);
      assert.equal(r.primary.rest, 'max', label + ' seed ' + seed);
      assert.equal(r.reps.length, 12, label + ' seed ' + seed + ': ' + r.reps.length);
    }
  }
  // אותו כלל בכיוון ההפוך: מנוחה כשהמפרק סגור (היפ טראסט) — 12, במנוחה התחתונה
  const thr = run(synth({ seed: 3, noise: 1.5, joint: 'hip', top: 90, kneeTop: 90,
    reps: reps(12, { mid: 170, knee: 90, ecc: 1.0, con: 1.2, pause: 0, hold: 0 }) }), 'היפ טראסט עם מוט');
  assert.equal(thr.primary.rest, 'min');
  assert.equal(thr.reps.length, 12);
  // הציון מכריע כשאין הפרש של אחת: 6 חזרות נקיות נשארות 6
  assert.equal(run(synth({ seed: 2, noise: 1.5, reps: reps(6, { mid: 75, ecc: 1.4, con: 1.1, pause: 0, hold: 0 }) }), SMITH).reps.length, 6);
});

test('דדליפט כשהברך מוסתרת: בלי ציון ובלי בדיקות דפוס על מפרק אחר', () => {
  const PATTERN_IDS = ['hinge_lock', 'rdl_knee', 'hips_first', 'bar_path', 'hinge_info'];
  const DL = { joint: 'hip', reps: reps(8, { mid: 95, ecc: 1.6, con: 1.2, pause: 0.5 }) };
  // הברך מוסתרת בכל הסט (דיסקיות מול המצלמה): הירך לא נמדדת, והחזרות נספרות על הכתף
  const s = synth(DL);
  s.frames.forEach(f => { if (f.pts && f.t >= s.setStart && f.t <= s.setEnd) { f.pts[25][2] = 0.2; f.pts[26][2] = 0.2; } });
  const r = run(s, 'דדליפט עם משקולת יד');
  assert.equal(r.quality.tracked, true);
  assert.equal(r.primary.source, 'auto');
  assert.notEqual(r.primary.joint, 'hip');
  assert.equal(r.score, null);
  assert.deepEqual(J(r.deductions), []);
  assert.ok(!r.findings.some(f => PATTERN_IDS.includes(f.id)), J(r.findings).map(f => f.id).join(','));
  assert.deepEqual(J(r.metrics), {});
  assert.equal(r.notice.id, 'no_joint');
  assert.equal(r.notice.text, 'לא הצלחנו לעקוב אחרי הירך לאורך הסט, ולכן אין ציון. מוצגות מדידות בלבד.');
  // הדוח: בלי תג ציון, עם ההודעה בתיבה
  const spec = FC.reportSpec(r, {}, {});
  assert.ok(!spec.header.badge);
  assert.ok(spec.blocks.some(b => b.t === 'para' && b.box && b.text === r.notice.text));
  // אותו סט בלי הסתרה: הירך, ציון
  const clean = run(synth(DL), 'דדליפט עם משקולת יד');
  assert.equal(clean.primary.source, 'family');
  assert.equal(clean.score, 100);
  /* התרחיש מהסקירה: הברך מוסתרת ב-30% מפריימי הסט. כל תוצאה שנעקבה היא
     או על הירך עם ציון, או על מפרק אחר בלי ציון ובלי ממצאי דפוס */
  let auto = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const o = synth({ ...DL, seed });
    const R = rng(seed + 100);
    o.frames.forEach(f => { if (f.pts && f.t >= o.setStart && f.t <= o.setEnd && R() < 0.3) { f.pts[25][2] = 0.2; f.pts[26][2] = 0.2; } });
    const x = run(o, 'דדליפט עם משקולת יד');
    if (!x.quality.tracked) continue;
    if (x.primary.source === 'family') { assert.equal(x.primary.joint, 'hip'); assert.notEqual(x.score, null); continue; }
    auto++;
    assert.equal(x.score, null, 'seed ' + seed);
    assert.ok(!x.findings.some(f => PATTERN_IDS.includes(f.id)), 'seed ' + seed);
    assert.equal(x.notice.id, 'no_joint');
  }
  assert.ok(auto >= 1, 'the occluded sweep must hit the non-family path at least once');
});

test('קצב דגימה נמוך: חזרה חלקית היא לידיעה, בלי הורדת נקודות', () => {
  const mk = fps => synth({ fps, reps: reps(8, i => ({ mid: i === 4 ? 115 : kneeForDepth(0.1) })) });
  const normal = run(mk(10), SMITH);
  assert.deepEqual(J(normal.summary.partial), [5]);
  assert.equal(byId(normal, 'partial').points, 4);
  assert.equal(normal.score, 96);
  const slow = run(mk(6), SMITH);
  assert.equal(slow.fps, 6);
  assert.deepEqual(J(slow.summary.partial), [5]);
  const p = byId(slow, 'partial');
  assert.equal(p.points, 0);
  assert.equal(p.info, true);
  assert.equal(p.text, 'חזרה חלקית: 5 (פחות מ-75% מהטווח של החזרה הטובה)');
  assert.equal(slow.score, 100);
  assert.ok(!slow.deductions.some(d => d.id === 'partial'));
  // בדוח: "לידיעה" ולא נקודות
  assert.ok(FC.reportSpec(slow, {}, {}).blocks.some(b => b.t === 'item' && b.text === p.text && b.note === 'לידיעה'));
});

test('מפרק אחר במקום המפרק של התרגיל: בלי "חלקית" ובלי "דעיכה", רק מדידות', () => {
  // דדליפט שהטווח שלו מתקצר מחזרה לחזרה. על הירך: חלקיות ודעיכה
  const DL = { joint: 'hip', reps: reps(9, i => ({ mid: 90 + 40 * i / 8, ecc: 1.6, con: 1.2, pause: 0.5 })) };
  const own = run(synth(DL), 'דדליפט עם משקולת יד');
  assert.equal(own.primary.source, 'family');
  assert.ok(byId(own, 'partial') && byId(own, 'fade'));
  // הברך מוסתרת: החזרות נספרות על מפרק אחר, ושם אין "למעלה" ו"למטה" של התרגיל
  const s = synth(DL);
  s.frames.forEach(f => { if (f.pts && f.t >= s.setStart && f.t <= s.setEnd) { f.pts[25][2] = 0.2; f.pts[26][2] = 0.2; } });
  const r = run(s, 'דדליפט עם משקולת יד');
  assert.equal(r.primary.source, 'auto');
  assert.notEqual(r.primary.joint, 'hip');
  assert.equal(r.notice.id, 'no_joint');
  assert.equal(r.score, null);
  assert.deepEqual(J(r.findings), []);
  assert.ok(r.reps.every(x => x.partial === false));
  assert.deepEqual(J(r.summary.partial), []);
  assert.equal(r.summary.fade, false);
  // המדידות נשארות
  assert.equal(r.summary.count, 9);
  assert.ok(r.reps.every(x => x.romPct > 0));
  assert.ok(FC.repLines(r).every(l => !l.note.includes('חלקית')));
  /* בדוח: אין "חלקית", אין "דעיכה", ואין "לא נמצאו חריגות" על סט שלא נבדק.
     ההודעה בתיבה נשארת */
  const spec = FC.reportSpec(r, {}, {});
  const text = JSON.stringify(spec.blocks);
  assert.ok(!text.includes('חלקית') && !text.includes('מתקצר') && !text.includes('לא נמצאו חריגות'), text);
  assert.ok(!spec.blocks.some(b => b.t === 'section' && b.text === 'מה ראינו'));
  assert.ok(spec.blocks.some(b => b.t === 'para' && b.box && b.text === r.notice.text));
  // תרגיל לא מזוהה: אין מפרק "נכון", אז חלקית ודעיכה נמדדות כרגיל
  const free = run(synth(DL), 'תרגיל שלא מכירים');
  assert.equal(free.family, null);
  assert.ok(byId(free, 'partial') && byId(free, 'fade'));
  // וסט רגיל בלי ממצאים עדיין אומר "לא נמצאו חריגות"
  const clean = run(synth({ reps: reps(8, { mid: kneeForDepth(0.1) }) }), SMITH);
  assert.deepEqual(J(clean.findings), []);
  assert.ok(FC.reportSpec(clean, {}, {}).blocks.some(b => b.t === 'item' && b.text === 'לא נמצאו חריגות בסט הזה.'));
});

test('קצב דגימה נמוך: הסבר למאמן ליד "חלקית", ולא בדוח של המתאמן', () => {
  const NOTE = 'במכשיר הזה הסרטון נדגם בקצב נמוך יותר, ולכן מספר החזרות המלאות הוא הערכה.';
  const mk = fps => synth({ fps, reps: reps(8, i => ({ mid: i === 4 ? 115 : kneeForDepth(0.1) })) });
  const normal = run(mk(10), SMITH);
  assert.equal(byId(normal, 'partial').coachNote, undefined);
  const slow = run(mk(6), SMITH);
  const p = byId(slow, 'partial');
  assert.equal(p.coachNote, NOTE);
  assert.equal(p.text, 'חזרה חלקית: 5 (פחות מ-75% מהטווח של החזרה הטובה)');
  const spec = FC.reportSpec(slow, {}, {});
  assert.ok(spec.blocks.some(b => b.t === 'item' && b.text === p.text && b.note === 'לידיעה'));
  assert.ok(!JSON.stringify(spec).includes(NOTE));
  assert.ok(!JSON.stringify(FC.rescore(slow, [])).includes(NOTE));
});

test('CONFIG: הספים שהיו מפוזרים בקוד יושבים בו, באותם ערכים', () => {
  const C = FC.CONFIG;
  assert.deepEqual([C.track.splitAnkleDy, C.hinge.barMissMax, C.quality.minBoneFrames, C.consistency.fadeMinReps], [0.03, 0.2, 6, 6]);
  // זמני המסך (form-check-ui.js)
  assert.deepEqual(J(C.ui), { netProbeMs: 5000, brandWaitMs: 5000 });
  // והם באמת בשימוש: מינימום חזרות לדעיכה גבוה מהסט → אין דעיכה
  const fade = synth({ reps: reps(9, i => ({ mid: 72 + 22 * i / 8 })) });
  assert.equal(run(fade, 'סקוואט').summary.fade, true);
  assert.equal(run(fade, 'סקוואט', {}, { consistency: { fadeMinReps: 10 } }).summary.fade, false);
  // יותר פריימים מהסט למדידת עצם → אין מדידה → בלי זוויות
  assert.equal(run(CLEAN(), 'סקוואט', {}, { quality: { minBoneFrames: 100000 } }).quality.anglesOk, false);
});

test('CONFIG: שינוי דרך analyze משנה את התוצאה ולא את ברירת המחדל', () => {
  const s = synth({ reps: reps(8, { mid: kneeForDepth(0.1) }) });
  assert.equal(run(s, SMITH).score, 100);
  const r = run(s, SMITH, {}, { squat: { depthFull: 0.2 } });
  assert.ok(byId(r, 'depth_above'));
  assert.equal(r.score, 92);
  assert.equal(FC.CONFIG.squat.depthFull, -0.05);
  assert.equal(run(s, SMITH).score, 100);
});
