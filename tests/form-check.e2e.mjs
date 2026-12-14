// בדיקה מקצה לקצה של ניתוח הטכניקה על סרטונים אמיתיים, בכרום המותקן.
// לא רצה בלי שלושה משתני סביבה, ולכן לא נוגעת בשום דבר כברירת מחדל:
//   FC_VIDEOS  תיקיית סרטונים (mov / mp4 / webm). הם לא נכנסים לריפו לעולם.
//   FC_OUT     תיקייה לפלט: summary.json וחמש תמונות עם שלד לכל סרטון.
//   FC_PW      נתיב ל-playwright-core מותקן (אין תלות כזו בריפו).
// אופציונלי: FC_EXERCISES — קובץ JSON { "<שם קובץ>": "<שם תרגיל>" } כדי לקבל
// משפחה וציון; FC_CHROME — נתיב לכרום; FC_FORCE_SLOW=1 — מכריח את ההתחלה
// מחדש בקצב האיטי (בודק שחותמות הזמן נשארות עולות).
// הבדיקה לא קובעת דבר על סרטון מסוים: רק שהמעבר מסתיים ושהפלט שלם.
// הרצה: node --test tests/form-check.e2e.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { FC_VIDEOS, FC_OUT, FC_PW, FC_EXERCISES, FC_CHROME, FC_FORCE_SLOW } = process.env;
const ready = !!(FC_VIDEOS && FC_OUT && FC_PW);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript',
  '.mov': 'video/quicktime', '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm' };

const PAGE = `<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="utf-8">
<script src="/film-guide.js"></script><script src="/form-check.js"></script><script src="/form-check-ui.js"></script>
</head><body><script>
window.runOne = async function (src, exercise, forceSlow) {
  const cfg = forceSlow ? Object.assign({}, FormCheck.CONFIG.sample, { slowStepMs: -1 }) : undefined;
  const t0 = performance.now();
  const tr = await FormCheckUI.track(src, { cfg });
  const ms = Math.round(performance.now() - t0);
  const r = FormCheck.analyze({ frames: tr.frames, fps: tr.fps, aspect: tr.aspect, exercise });
  const eng = await FormCheckUI.loadEngine();
  const reps = r.reps || [];
  const span = tr.frames.length / tr.fps;
  const times = reps.length
    ? [reps[0].t0, reps[0].tm, reps[Math.floor(reps.length / 2)].tm, reps[reps.length - 1].tm, reps[reps.length - 1].t1]
    : [0.1, 0.3, 0.5, 0.7, 0.9].map(k => k * span);
  const v = FormCheckUI.primeVideo(src);
  await new Promise((res, rej) => { if (v.readyState >= 2) return res(); v.onloadeddata = res; v.onerror = () => rej(new Error('video')); });
  v.pause();
  const fz = FormCheckUI.frameSize(v.videoWidth, v.videoHeight, 480);
  const c = document.createElement('canvas'); c.width = fz.w; c.height = fz.h;
  const g = c.getContext('2d');
  const shots = [];
  for (const t of times) {
    await new Promise(res => { v.onseeked = res; v.currentTime = t; });
    g.drawImage(v, 0, 0, fz.w, fz.h);
    const i = Math.max(0, Math.min(tr.frames.length - 1, Math.round(t * tr.fps)));
    FormCheckUI.drawSkeleton(g, tr.frames[i] && tr.frames[i].pts, fz.w, fz.h, { conn: eng.conn, side: r.side });
    g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(0, 0, fz.w, 22);
    g.fillStyle = '#fff'; g.font = '14px sans-serif'; g.textAlign = 'left'; g.direction = 'ltr';
    g.fillText('t=' + t.toFixed(1) + 's', 6, 16);
    shots.push(c.toDataURL('image/jpeg', 0.85));
  }
  v.removeAttribute('src'); v.load();
  return {
    exercise, duration: tr.duration, fps: tr.fps, aspect: +tr.aspect.toFixed(4), clipped: tr.clipped, slow: tr.slow,
    delegate: tr.delegate, firstMs: tr.firstMs, stepMs: tr.stepMs, detectMs: tr.detectMs, ms, samples: tr.frames.length,
    detected: tr.frames.filter(f => f.pts).length,
    family: r.family, side: r.side, primary: r.primary, quality: r.quality, notice: r.notice,
    reps: reps.map(x => ({ n: x.n, t0: x.t0, tm: x.tm, t1: x.t1, rom: x.rom, ecc: x.ecc, con: x.con, partial: x.partial })),
    summary: r.summary, score: r.score,
    findings: (r.findings || []).map(f => ({ id: f.id, points: f.points, info: f.info, text: f.text })),
    shots,
  };
};
</script></body></html>`;

function serve(videos) {
  return new Promise(res => {
    const srv = http.createServer((q, s) => {
      const u = decodeURIComponent(q.url.split('?')[0]);
      if (u === '/__e2e.html') { s.writeHead(200, { 'content-type': TYPES['.html'] }); return s.end(PAGE); }
      const f = u.startsWith('/__v/') ? path.join(videos, path.basename(u)) : path.resolve(ROOT, '.' + u);
      if ((!u.startsWith('/__v/') && !f.startsWith(ROOT)) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) {
        s.writeHead(404); return s.end();
      }
      const size = fs.statSync(f).size;
      const head = { 'content-type': TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream',
        'accept-ranges': 'bytes', 'access-control-allow-origin': '*', 'cache-control': 'no-store' };
      const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
      if (m) {
        const a = +m[1], b = m[2] ? Math.min(+m[2], size - 1) : size - 1;
        s.writeHead(206, { ...head, 'content-range': `bytes ${a}-${b}/${size}`, 'content-length': b - a + 1 });
        fs.createReadStream(f, { start: a, end: b }).pipe(s);
      } else {
        s.writeHead(200, { ...head, 'content-length': size });
        fs.createReadStream(f).pipe(s);
      }
    });
    srv.listen(0, '127.0.0.1', () => res(srv));
  });
}

test('ניתוח טכניקה מקצה לקצה על סרטונים מקומיים', { skip: ready ? false : 'צריך FC_VIDEOS, FC_OUT ו-FC_PW' }, async t => {
  const { chromium } = createRequire(import.meta.url)(FC_PW);
  const names = FC_EXERCISES ? JSON.parse(fs.readFileSync(FC_EXERCISES, 'utf8')) : {};
  const files = fs.readdirSync(FC_VIDEOS).filter(f => /\.(mov|mp4|m4v|webm)$/i.test(f)).sort();
  fs.mkdirSync(FC_OUT, { recursive: true });
  const srv = await serve(FC_VIDEOS);
  const launch = { headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] };
  if (FC_CHROME) launch.executablePath = FC_CHROME; else launch.channel = 'chrome';
  const br = await chromium.launch(launch);
  const summary = [];
  try {
    const pg = await br.newPage();
    pg.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 300)));
    await pg.goto(`http://127.0.0.1:${srv.address().port}/__e2e.html`);
    // כל הסרטונים באותו דף ובאותו מנוע: חותמות הזמן חייבות להמשיך לעלות ביניהם
    for (const f of files) {
      await t.test(f, async () => {
        const r = await pg.evaluate(([src, ex, slow]) => window.runOne(src, ex, slow),
          ['/__v/' + encodeURIComponent(f), names[f] || '', FC_FORCE_SLOW === '1']);
        const base = path.basename(f, path.extname(f));
        r.shots.forEach((d, k) => fs.writeFileSync(path.join(FC_OUT, `${base}-${k + 1}.jpg`), Buffer.from(d.split(',')[1], 'base64')));
        delete r.shots;
        summary.push({ file: f, ...r });
        // חותמת זמן שלא עולה גורמת ל-detectForVideo לזרוק, ו-track זורק 'engine'
        assert.ok(r.samples > 0);
        assert.ok(r.detected <= r.samples);
      });
    }
  } finally {
    fs.writeFileSync(path.join(FC_OUT, 'summary.json'), JSON.stringify(summary, null, 2));
    await br.close();
    srv.close();
  }
});
