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
      /* תחילת העלייה: הברך נפתחת 20° בלבד והגו מתקפל 12° נטו (לפני הירידה של הגו עם הברך) */
      const dir = Math.sign(top - r.mid);
      key(t += 0.3, { a: r.mid + 20 * dir, k: kb, lo: 12 + o.leanK * 20 });
      ch.e.push([t, eAt(1)]);
      key(t += con - 0.3, { a: top, k: kneeTop, lo: 0 }); ch.e.push([t, eAt(0)]);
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
