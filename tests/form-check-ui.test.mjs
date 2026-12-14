// בדיקות לחלקים הטהורים של form-check-ui.js: תכנון הדגימה, גודל הקנבס,
// פורמט ההקלטה, שלד בין דגימות, ומסלולי הכישלון של טעינת המנוע
// (עם importer מדומה, בלי רשת). טעינה ב-vm עם window מדומה, בלי document.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const code = readFileSync(new URL('../form-check-ui.js', import.meta.url), 'utf8');
const fcCode = readFileSync(new URL('../form-check.js', import.meta.url), 'utf8');
function load(extra = {}, withCore = false) {
  const ctx = vm.createContext({ window: {}, console, ...extra });
  if (withCore) vm.runInContext(fcCode, ctx, { filename: 'form-check.js' });
  vm.runInContext(code, ctx, { filename: 'form-check-ui.js' });
  return ctx;
}
const UI = load().window.FormCheckUI;
// הקוד רץ ב-realm אחר (vm), לכן משווים אובייקטים דרך JSON
const J = x => JSON.parse(JSON.stringify(x));

test('נטען בלי document, והגרסה נעוצה', () => {
  const c = load();
  assert.equal(typeof c.window.FormCheckUI.track, 'function');
  assert.equal(c.window.FormCheckUI.MP_VERSION, '0.10.35');
  assert.ok(c.window.FormCheckUI.MP_BASE.endsWith('@0.10.35'));
  assert.ok(c.window.FormCheckUI.MP_MODEL.includes('/float16/1/'));
  assert.ok(!c.window.FormCheckUI.MP_MODEL.includes('latest'));
});

test('planSampling: 65.3 שניות → 653 דגימות; 200 שניות → נחתך ל-1800', () => {
  assert.deepEqual(J(UI.planSampling(65.3)), { fps: 10, count: 653, seconds: 65.3, clipped: false });
  assert.deepEqual(J(UI.planSampling(200)), { fps: 10, count: 1800, seconds: 180, clipped: true });
  assert.equal(UI.planSampling(180).clipped, false);
  assert.equal(UI.planSampling(30, { fps: 6, maxSeconds: 180 }).count, 180);
  assert.equal(UI.planSampling(NaN).count, 0);
});

test('planSampling קורא את ההגדרות מ-FormCheck.CONFIG כשהוא טעון', () => {
  const c = load({}, true);
  assert.equal(c.window.FormCheck.CONFIG.sample.fps, 10);
  assert.equal(c.window.FormCheckUI.planSampling(10).count, 100);
  assert.equal(c.window.FormCheckUI.planSampling(10, c.window.FormCheck.CONFIG).count, 100);
});

test('frameSize: מקטין עד 480 בצלע הארוכה, לא מגדיל', () => {
  assert.deepEqual(J(UI.frameSize(360, 480, 480)), { w: 360, h: 480, aspect: 0.75 });
  assert.deepEqual(J(UI.frameSize(1080, 1920, 480)), { w: 270, h: 480, aspect: 270 / 480 });
  assert.deepEqual(J(UI.frameSize(1920, 1080, 480)), { w: 480, h: 270, aspect: 480 / 270 });
  assert.deepEqual(J(UI.frameSize(200, 100, 480)), { w: 200, h: 100, aspect: 2 });
});

test('pickRecMime: mp4 קודם, webm לבד → null, דפדפן שזורק → null', () => {
  assert.equal(UI.pickRecMime(() => true), 'video/mp4;codecs=avc1.42E01E');
  assert.equal(UI.pickRecMime(m => m === 'video/mp4'), 'video/mp4');
  assert.equal(UI.pickRecMime(m => m.startsWith('video/webm')), null);
  assert.equal(UI.pickRecMime(() => { throw new Error('x'); }), null);
});

test('lerpPts: אמצע בין שתי דגימות, הנראות הנמוכה, null כשאחת חסרה', () => {
  const a = [[0, 0, 0.9], [0.2, 0.4, 0.8]];
  const b = [[1, 0.5, 0.6], [0.4, 0.4, 0.9]];
  assert.deepEqual(J(UI.lerpPts(a, b, 0.5)), [[0.5, 0.25, 0.6], [0.30000000000000004, 0.4, 0.8]]);
  assert.deepEqual(J(UI.lerpPts(a, b, 0)).map(p => p.slice(0, 2)), [[0, 0], [0.2, 0.4]]);
  assert.equal(UI.lerpPts(null, b, 0.5), null);
  assert.equal(UI.lerpPts(a, null, 0.5), null);
});

// מנוע מדומה: מה שה-importer מחזיר במקום vision_bundle.mjs
function fakeVision({ gpu = true, cpu = true } = {}) {
  const calls = [];
  return {
    calls,
    FilesetResolver: { forVisionTasks: async base => { calls.push(['fileset', base]); return { base }; } },
    PoseLandmarker: {
      POSE_CONNECTIONS: [{ start: 0, end: 1 }, { start: 11, end: 12 }, { start: 23, end: 25 }],
      createFromOptions: async (fs, opts) => {
        const d = opts.baseOptions.delegate;
        calls.push(['create', d, opts.runningMode, opts.numPoses, opts.baseOptions.modelAssetPath]);
        if ((d === 'GPU' && !gpu) || (d === 'CPU' && !cpu)) throw new Error('no ' + d);
        return { delegate: d };
      },
    },
  };
}

test('createEngine: GPU כשאפשר, נתיבים נעוצים, קווי גוף בלבד', async () => {
  const fv = fakeVision();
  const urls = [];
  const e = await UI.createEngine(async u => { urls.push(u); return fv; });
  assert.equal(e.delegate, 'GPU');
  assert.deepEqual(urls, ['https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/vision_bundle.mjs']);
  assert.equal(fv.calls[0][1], 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm');
  assert.deepEqual(fv.calls[1].slice(1, 4), ['GPU', 'VIDEO', 1]);
  assert.equal(fv.calls[1][4], UI.MP_MODEL);
  assert.deepEqual(J(e.conn), [[11, 12], [23, 25]]);
});

test('createEngine: GPU נכשל → ניסיון אחד ב-CPU', async () => {
  const fv = fakeVision({ gpu: false });
  const e = await UI.createEngine(async () => fv);
  assert.equal(e.delegate, 'CPU');
  assert.deepEqual(fv.calls.filter(c => c[0] === 'create').map(c => c[1]), ['GPU', 'CPU']);
});

test('createEngine: קודי כישלון — engine, network, unsupported', async () => {
  await assert.rejects(UI.createEngine(async () => fakeVision({ gpu: false, cpu: false })), e => e.code === 'engine');
  await assert.rejects(UI.createEngine(async () => { throw new TypeError('Failed to fetch'); }), e => e.code === 'network');
  // בלי רשת, הכישלון מגיע רק ביצירה (שם יורדים ה-WASM והמודל) → עדיין הודעת רשת
  const off = load({ navigator: { onLine: false } }).window.FormCheckUI;
  await assert.rejects(off.createEngine(async () => fakeVision({ gpu: false, cpu: false })), e => e.code === 'network');
  // מכשיר בלי WebAssembly בכלל
  const c = load();
  vm.runInContext('delete globalThis.WebAssembly', c);
  await assert.rejects(c.window.FormCheckUI.createEngine(async () => fakeVision()), e => e.code === 'unsupported');
});

test('ptsAt: שלד בין שתי דגימות, null מחוץ לטווח שנותח', () => {
  const tr = { fps: 10, frames: [
    { t: 0, pts: [[0, 0, 1]] }, { t: 0.1, pts: [[1, 1, 0.8]] }, { t: 0.2, pts: null },
  ] };
  assert.deepEqual(J(UI.ptsAt(tr, 0.05)), [[0.5, 0.5, 0.8]]);
  assert.deepEqual(J(UI.ptsAt(tr, 0)), [[0, 0, 0.8]]);
  // הדגימה הבאה בלי גוף → הדגימה הקרובה כמו שהיא
  assert.deepEqual(J(UI.ptsAt(tr, 0.15)), [[1, 1, 0.8]]);
  assert.equal(UI.ptsAt(tr, 0.35), null);
  assert.equal(UI.ptsAt(tr, -1), null);
  assert.equal(UI.ptsAt(null, 0), null);
});

test('drawAngle: מעלות ליד המפרק רק כשהזוויות אמינות', () => {
  const c = load({}, true);
  const FCUI = c.window.FormCheckUI;
  const calls = [];
  const ctx = new Proxy({}, {
    get: (t, k) => (k in t ? t[k] : (k === 'measureText' ? () => ({ width: 30 }) : (...a) => { calls.push([k, ...a]); })),
    set: (t, k, v) => { t[k] = v; return true; },
  });
  // ירך–ברך–קרסול בזווית ישרה בצד שמאל
  const pts = Array.from({ length: 33 }, () => [0.5, 0.5, 0.1]);
  pts[23] = [0.5, 0.3, 0.9]; pts[25] = [0.5, 0.5, 0.9]; pts[27] = [0.7, 0.5, 0.9];
  const r = { side: 'l', primary: { joint: 'knee' }, quality: { anglesOk: true } };
  FCUI.drawAngle(ctx, pts, 400, 400, r, 1);
  assert.deepEqual(calls.filter(x => x[0] === 'fillText').map(x => x[1]), ['90°']);
  calls.length = 0;
  FCUI.drawAngle(ctx, pts, 400, 400, { ...r, quality: { anglesOk: false } }, 1);
  assert.equal(calls.filter(x => x[0] === 'fillText').length, 0);
});

test('recMime: כפתור הסרטון רק עם MediaRecorder של mp4 ו-captureStream', () => {
  const MR = ok => Object.assign(function MediaRecorder() {}, { isTypeSupported: ok });
  const Canvas = cap => { function HTMLCanvasElement() {} if (cap) HTMLCanvasElement.prototype.captureStream = () => {}; return HTMLCanvasElement; };
  assert.equal(load().window.FormCheckUI.recMime(), null);
  assert.equal(load({ MediaRecorder: MR(() => true) }).window.FormCheckUI.recMime(), null);
  assert.equal(load({ MediaRecorder: MR(() => true), HTMLCanvasElement: Canvas(false) }).window.FormCheckUI.recMime(), null);
  assert.equal(load({ MediaRecorder: MR(t => t.startsWith('video/webm')), HTMLCanvasElement: Canvas(true) }).window.FormCheckUI.recMime(), null);
  assert.equal(load({ MediaRecorder: MR(() => true), HTMLCanvasElement: Canvas(true) }).window.FormCheckUI.recMime(), 'video/mp4;codecs=avc1.42E01E');
});

test('vidCaption: עם שם התרגיל ובלעדיו', () => {
  assert.equal(UI.vidCaption('סקוואט בסמית משין'), '🎞 הסט שלך עם סימון התנועה: סקוואט בסמית משין');
  assert.equal(UI.vidCaption(''), '🎞 הסט שלך עם סימון התנועה');
  assert.equal(UI.vidCaption(null), '🎞 הסט שלך עם סימון התנועה');
});
