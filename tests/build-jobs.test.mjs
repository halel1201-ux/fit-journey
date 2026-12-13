// בדיקות ל-build-jobs.js: טעינה ב-vm עם window מדומה, rpc מזויף, בלי תלויות.
// הקוד רץ ב-realm אחר (vm), לכן משווים שדות פשוטים ולא deepStrictEqual על אובייקטים שלו.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const code = readFileSync(new URL('../build-jobs.js', import.meta.url), 'utf8');

function load(extra = {}) {
  const ctx = vm.createContext({ window: {}, console, ...extra });
  vm.runInContext(code, ctx, { filename: 'build-jobs.js' });
  return ctx;
}

const NAMES = { 'a@test.local': 'דני', 'b@test.local': 'רוני', 'c@test.local': 'מיכל' };

function setup({ premium = false, handlers = {}, ctx, sleep } = {}) {
  ctx = ctx || load();
  const BJ = ctx.window.BuildJobs;
  const calls = [];
  const slept = []; // ההמתנות בין ניסיונות finish_build, בלי לחכות באמת
  let n = 0;
  const h = {
    start_build: () => ({ data: { ok: true, build_id: 'b' + (++n), balance: 900, limit: premium ? 5 : 2, active: 1 }, error: null }),
    finish_build: (a) => ({ data: { ok: true, status: a.p_outcome }, error: null }),
    resolve_build: (a) => ({ data: { ok: true, status: a.p_outcome }, error: null }),
    my_builds: () => ({ data: [], error: null }),
    ...handlers,
  };
  const rpc = async (name, args) => { calls.push({ name, args }); return h[name](args); };
  let changes = 0;
  const reg = BJ.create({
    rpc,
    isPremium: () => premium,
    nameOf: (e) => NAMES[e] || e,
    onChange: () => { changes++; },
    sleep: async (ms) => { slept.push(ms); if (sleep) await sleep(ms); },
  });
  return { BJ, reg, calls, changes: () => changes, ctx, slept };
}

const busy = (limit, active) => () => ({ data: { ok: false, reason: 'busy', limit, active }, error: null });

test('loads without document and exposes BuildJobs', () => {
  const ctx = load();
  assert.equal(typeof ctx.window.BuildJobs, 'object');
  assert.equal(typeof ctx.window.BuildJobs.create, 'function');
  assert.equal(typeof ctx.window.BuildJobs.mountBar, 'function');
  assert.equal(typeof ctx.window.BuildJobs.openDrawer, 'function');
});

test('start ok: one running job, one slot used, rpc args, default progress, onChange once', async () => {
  const { reg, calls, changes } = setup();
  const r = await reg.start('a@test.local', 'plan', 'תוכנית אימונים');
  assert.equal(r.ok, true);
  assert.equal(reg.running().length, 1);
  assert.equal(reg.slots().used, 1);
  assert.equal(changes(), 1);
  assert.equal(calls[0].name, 'start_build');
  assert.equal(calls[0].args.p_client, 'a@test.local');
  assert.equal(calls[0].args.p_kind, 'plan');
  assert.equal(calls[0].args.p_label, 'תוכנית אימונים');
  const job = r.job;
  assert.equal(job.id, 'b1');
  assert.equal(job.clientEmail, 'a@test.local');
  assert.equal(job.kind, 'plan');
  assert.equal(job.status, 'running');
  assert.equal(job.progress, 'בונה תוכנית לדני…');
  assert.equal(Object.prototype.toString.call(job.startedAt), '[object Date]');
});

test('start nutrition: default progress text', async () => {
  const { reg } = setup();
  const r = await reg.start('b@test.local', 'nutrition', 'תפריט');
  assert.equal(r.job.progress, 'בונה תפריט לרוני…');
});

test('busy, not premium: two lines, n = active from the server', async () => {
  const { reg, changes } = setup({ handlers: { start_build: busy(2, 2) } });
  const r = await reg.start('c@test.local', 'plan', 'תוכנית');
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'busy');
  assert.equal(r.message, 'אתה בונה עכשיו ל-2 מתאמנים. כשאחת תסתיים אפשר להתחיל עוד אחת.\nבפרימיום אפשר 5 במקביל.');
  assert.equal(reg.running().length, 0);
  assert.equal(changes(), 0);
});

test('busy: n is active, not limit (active 2, limit 3, not premium)', async () => {
  const { reg } = setup({ handlers: { start_build: busy(3, 2) } });
  const r = await reg.start('c@test.local', 'plan', 'תוכנית');
  assert.equal(r.message, 'אתה בונה עכשיו ל-2 מתאמנים. כשאחת תסתיים אפשר להתחיל עוד אחת.\nבפרימיום אפשר 5 במקביל.');
});

test('busy, premium: no second line', async () => {
  const { reg } = setup({ premium: true, handlers: { start_build: busy(5, 5) } });
  const r = await reg.start('c@test.local', 'plan', 'תוכנית');
  assert.equal(r.message, 'אתה בונה עכשיו ל-5 מתאמנים. כשאחת תסתיים אפשר להתחיל עוד אחת.');
});

test('duplicate: message uses nameOf', async () => {
  const { reg } = setup({ handlers: { start_build: () => ({ data: { ok: false, reason: 'duplicate', limit: 2, active: 1 }, error: null }) } });
  const r = await reg.start('a@test.local', 'plan', 'תוכנית');
  assert.equal(r.reason, 'duplicate');
  assert.equal(r.message, 'כבר נבנה כאן משהו לדני — חכה שיסתיים');
});

test('insufficient and forbidden messages', async () => {
  const ins = setup({ handlers: { start_build: () => ({ data: { ok: false, reason: 'insufficient', limit: 2, active: 0, balance: 40 }, error: null }) } });
  const r1 = await ins.reg.start('a@test.local', 'nutrition', 'תפריט');
  assert.equal(r1.reason, 'insufficient');
  assert.equal(r1.message, 'אין מספיק טוקנים לבניית תפריט');
  const fb = setup({ handlers: { start_build: () => ({ data: { ok: false, reason: 'forbidden', limit: 2, active: 0 }, error: null }) } });
  const r2 = await fb.reg.start('a@test.local', 'plan', 'תוכנית');
  assert.equal(r2.reason, 'forbidden');
  assert.equal(r2.message, 'אין לך גישה למתאמן הזה');
});

test('rpc error or throw: reason error with the retry message', async () => {
  const MSG = 'לא הצלחתי להתחיל את הבנייה — נסה שוב';
  const e1 = setup({ handlers: { start_build: () => ({ data: null, error: { message: 'boom' } }) } });
  const r1 = await e1.reg.start('a@test.local', 'plan', 'תוכנית');
  assert.equal(r1.ok, false);
  assert.equal(r1.reason, 'error');
  assert.equal(r1.message, MSG);
  const e2 = setup({ handlers: { start_build: () => { throw new Error('offline'); } } });
  const r2 = await e2.reg.start('a@test.local', 'plan', 'תוכנית');
  assert.equal(r2.reason, 'error');
  assert.equal(r2.message, MSG);
  assert.equal(e2.reg.running().length, 0);
});

test('plan + nutrition for the same trainee take one slot', async () => {
  const { reg } = setup({ premium: true });
  await reg.start('a@test.local', 'plan', 'תוכנית');
  await reg.start('a@test.local', 'nutrition', 'תפריט');
  assert.equal(reg.running().length, 2);
  assert.equal(reg.slots().used, 1);
  await reg.start('b@test.local', 'plan', 'תוכנית');
  assert.equal(reg.slots().used, 2);
});

test('isBusy and forClient', async () => {
  const { reg } = setup();
  await reg.start('a@test.local', 'plan', 'תוכנית');
  assert.equal(reg.isBusy('a@test.local', 'plan'), true);
  assert.equal(reg.isBusy('a@test.local', 'nutrition'), false);
  assert.equal(reg.isBusy('b@test.local', 'plan'), false);
  assert.equal(reg.forClient('a@test.local').length, 1);
  assert.equal(reg.forClient('b@test.local').length, 0);
});

test('slots().limit: fallback by premium, then the last limit from start_build', async () => {
  assert.equal(setup().reg.slots().limit, 2);
  assert.equal(setup({ premium: true }).reg.slots().limit, 5);
  const s = setup({ handlers: { start_build: () => ({ data: { ok: true, build_id: 'x', balance: 1, limit: 5, active: 1 }, error: null }) } });
  await s.reg.start('a@test.local', 'plan', 'תוכנית');
  assert.equal(s.reg.slots().limit, 5);
});

test('a failed start that changes the limit notifies once', async () => {
  const { reg, changes } = setup({ handlers: { start_build: busy(5, 5) } });
  await reg.start('a@test.local', 'plan', 'תוכנית');
  assert.equal(reg.slots().limit, 5);
  assert.equal(changes(), 1);
});

test('finish failed: status failed, leaves running(), onChange once, returns server data', async () => {
  const { reg, calls, changes } = setup({
    handlers: { finish_build: () => ({ data: { ok: true, status: 'failed', refunded: 100, balance: 1000 }, error: null }) },
  });
  const { job } = await reg.start('a@test.local', 'plan', 'תוכנית');
  const before = changes();
  const r = await reg.finish(job.id, 'failed', null, 'timeout');
  assert.equal(job.status, 'failed');
  assert.equal(reg.running().length, 0);
  assert.equal(reg.list().length, 0);
  assert.equal(changes() - before, 1);
  assert.equal(r.ok, true);
  assert.equal(r.refunded, 100);
  assert.equal(r.balance, 1000);
  const fc = calls.find((c) => c.name === 'finish_build');
  assert.equal(fc.args.p_id, job.id);
  assert.equal(fc.args.p_outcome, 'failed');
  assert.equal(fc.args.p_note, 'timeout');
});

test('finish applied: leaves the list', async () => {
  const { reg } = setup();
  const { job } = await reg.start('a@test.local', 'nutrition', 'תפריט');
  await reg.finish(job.id, 'applied');
  assert.equal(job.status, 'applied');
  assert.equal(reg.list().length, 0);
});

test('finish ready: stays in the list with its result, replaces an older draft of the same kind', async () => {
  const { reg, calls } = setup();
  const a = (await reg.start('a@test.local', 'plan', 'תוכנית')).job;
  await reg.finish(a.id, 'ready', { days: [1] });
  const b = (await reg.start('a@test.local', 'plan', 'תוכנית')).job;
  await reg.finish(b.id, 'ready', { days: [2] });
  assert.equal(reg.running().length, 0);
  assert.equal(reg.list().length, 1);
  assert.equal(reg.list()[0].id, b.id);
  assert.equal(b.status, 'ready');
  assert.equal(b.result.days[0], 2);
  assert.equal(calls.filter((c) => c.name === 'finish_build')[1].args.p_result.days[0], 2);
});

test('finish closed: takes the server status (no ghost running job)', async () => {
  const { reg } = setup({
    handlers: { finish_build: () => ({ data: { ok: false, reason: 'closed', status: 'expired', already_refunded: true }, error: null }) },
  });
  const { job } = await reg.start('a@test.local', 'plan', 'תוכנית');
  const r = await reg.finish(job.id, 'failed');
  assert.equal(r.ok, false);
  assert.equal(job.status, 'expired');
  assert.equal(reg.running().length, 0);
});

test('finish transport error: returns ok:false, job still leaves running()', async () => {
  const { reg, changes } = setup({ handlers: { finish_build: () => ({ data: null, error: { message: 'net' } }) } });
  const { job } = await reg.start('a@test.local', 'plan', 'תוכנית');
  const before = changes();
  const r = await reg.finish(job.id, 'failed');
  assert.equal(r.ok, false);
  assert.equal(reg.running().length, 0);
  assert.equal(changes() - before, 1);
});

test('resolve: calls resolve_build, removes the job, onChange once', async () => {
  const { reg, calls, changes } = setup();
  const { job } = await reg.start('a@test.local', 'plan', 'תוכנית');
  await reg.finish(job.id, 'ready', { days: [] });
  const before = changes();
  await reg.resolve(job.id, 'discarded');
  assert.equal(reg.list().length, 0);
  assert.equal(changes() - before, 1);
  const rc = calls.find((c) => c.name === 'resolve_build');
  assert.equal(rc.args.p_id, job.id);
  assert.equal(rc.args.p_outcome, 'discarded');
  assert.equal(job.status, 'ready'); // לא ממציאים סטטוס: היציאה מהרשימה מספיקה
});

test('resolve fails: the draft stays, no onChange, the result comes back', async () => {
  let reply;
  const { reg, changes } = setup({ handlers: { resolve_build: () => reply } });
  const { job } = await reg.start('a@test.local', 'plan', 'תוכנית');
  await reg.finish(job.id, 'ready', { days: [] });
  const before = changes();

  reply = { data: null, error: { message: 'net' } };
  const r1 = await reg.resolve(job.id, 'discarded');
  assert.equal(r1.ok, false);
  assert.equal(r1.reason, 'error');
  assert.equal(reg.list().length, 1);
  assert.equal(job.status, 'ready');

  reply = { data: { ok: false, reason: 'not_ready', status: 'running' }, error: null };
  const r2 = await reg.resolve(job.id, 'applied');
  assert.equal(r2.reason, 'not_ready');
  assert.equal(reg.list().length, 1);
  assert.equal(changes(), before);

  reply = { data: { ok: false, reason: 'not_found' }, error: null };
  const r3 = await reg.resolve(job.id, 'discarded');
  assert.equal(r3.reason, 'not_found');
  assert.equal(reg.list().length, 0); // not_found: אין מה לסגור, יוצאת
  assert.equal(changes(), before + 1);
});

test('setProgress: updates text, onChange once', async () => {
  const { reg, changes } = setup();
  const { job } = await reg.start('a@test.local', 'plan', 'תוכנית');
  const before = changes();
  reg.setProgress(job.id, 'יום 2 מתוך 4…');
  assert.equal(job.progress, 'יום 2 מתוך 4…');
  assert.equal(changes() - before, 1);
});

test('load: maps rows, keeps running + ready, returns expired, onChange once', async () => {
  const rows = [
    { id: 'r1', client_email: 'a@test.local', kind: 'plan', status: 'running', started_at: '2026-12-13T10:00:00Z', finished_at: null, result: null, note: null, refunded: false },
    { id: 'r2', client_email: 'b@test.local', kind: 'nutrition', status: 'ready', started_at: '2026-12-13T09:00:00Z', finished_at: '2026-12-13T09:03:00Z', result: { meals: ['א'] }, note: null, refunded: false },
    { id: 'r3', client_email: 'c@test.local', kind: 'plan', status: 'expired', started_at: '2026-12-13T08:00:00Z', finished_at: null, result: null, note: null, refunded: true },
  ];
  const { reg, calls, changes } = setup({ handlers: { my_builds: () => ({ data: rows, error: null }) } });
  const expired = await reg.load();
  assert.equal(calls[0].name, 'my_builds');
  assert.equal(changes(), 1);
  assert.equal(expired.length, 1);
  assert.equal(expired[0].id, 'r3');
  assert.equal(expired[0].clientEmail, 'c@test.local');
  assert.equal(expired[0].status, 'expired');
  assert.equal(expired[0].refunded, true);
  assert.equal(reg.list().length, 2);
  assert.equal(reg.running().length, 1);
  const r1 = reg.forClient('a@test.local')[0];
  assert.equal(r1.id, 'r1');
  assert.equal(r1.kind, 'plan');
  assert.equal(r1.status, 'running');
  assert.equal(r1.startedAt.getTime(), Date.parse('2026-12-13T10:00:00Z'));
  const r2 = reg.forClient('b@test.local')[0];
  assert.equal(r2.status, 'ready');
  assert.equal(r2.result.meals[0], 'א');
  assert.equal(reg.isBusy('a@test.local', 'plan'), true);
});

test('load keeps the same job object for a build this page started', async () => {
  let rows = [];
  const { reg } = setup({ handlers: { my_builds: () => ({ data: rows, error: null }) } });
  const { job } = await reg.start('a@test.local', 'plan', 'תוכנית');
  reg.setProgress(job.id, 'שלב 3');
  rows = [{ id: job.id, client_email: 'a@test.local', kind: 'plan', status: 'running', started_at: '2026-12-13T10:00:00Z', finished_at: null, result: null, note: null, refunded: false }];
  await reg.load();
  assert.equal(reg.list().length, 1);
  assert.equal(reg.list()[0] === job, true);
  assert.equal(job.progress, 'שלב 3');
});

test('load: a start that completes while my_builds is pending stays in the list', async () => {
  let release;
  const { reg } = setup({ handlers: { my_builds: () => new Promise((r) => { release = r; }) } });
  const loading = reg.load();
  const { job } = await reg.start('a@test.local', 'plan', 'תוכנית');
  release({ data: [], error: null }); // התמונה של השרת לפני ה-start
  await loading;
  assert.equal(reg.list().length, 1);
  assert.equal(reg.list()[0] === job, true);
  assert.equal(reg.isBusy('a@test.local', 'plan'), true);
});

test('load error: returns [] and leaves the list alone', async () => {
  const { reg } = setup({ handlers: { my_builds: () => ({ data: null, error: { message: 'x' } }) } });
  await reg.start('a@test.local', 'plan', 'תוכנית');
  const expired = await reg.load();
  assert.equal(expired.length, 0);
  assert.equal(reg.list().length, 1);
});

const row = (id, email, kind, status, extra = {}) => ({ id, client_email: email, kind, status,
  started_at: '2026-12-13T08:00:00Z', finished_at: null, result: null, note: null, refunded: false, ...extra });

test('load copies finished_at to finishedAt (the draft banner shows HH:MM after a reload)', async () => {
  const rows = [
    row('r1', 'a@test.local', 'plan', 'running'),
    row('r2', 'b@test.local', 'plan', 'ready', { finished_at: '2026-12-13T09:03:00Z', result: { days: [] } }),
  ];
  const { reg } = setup({ handlers: { my_builds: () => ({ data: rows, error: null }) } });
  await reg.load();
  assert.equal(reg.forClient('b@test.local')[0].finishedAt.getTime(), Date.parse('2026-12-13T09:03:00Z'));
  assert.equal(reg.forClient('a@test.local')[0].finishedAt == null, true);
});

test('reconcile: foreign builds follow the server, mine are untouched, foreign expired come back', async () => {
  let rows = [row('f1', 'b@test.local', 'plan', 'running'), row('f2', 'c@test.local', 'nutrition', 'running')];
  const { reg, changes } = setup({ premium: true, handlers: { my_builds: () => ({ data: rows, error: null }) } });
  await reg.load();
  const m = (await reg.start('a@test.local', 'plan', 'תוכנית')).job; // של הדף הזה
  reg.setProgress(m.id, 'שלב 2');
  const f1 = reg.list().find((j) => j.id === 'f1');
  rows = [
    row('f1', 'b@test.local', 'plan', 'ready', { finished_at: '2026-12-13T08:04:00Z', result: { days: [{ name: 'A', exercises: [] }] } }),
    // f2 נסגרה בלשונית האחרת
    row('f3', 'c@test.local', 'plan', 'running'),
    row('x1', 'c@test.local', 'plan', 'expired', { refunded: true }),
    row(m.id, 'a@test.local', 'plan', 'expired'), // השרת אומר expired — הזרימה של הדף מחליטה
  ];
  const before = changes();
  const expired = await reg.reconcile((id) => id === m.id);
  assert.equal(changes() - before, 1);
  assert.deepEqual(Array.from(expired, (j) => j.id), ['x1']);
  assert.equal(expired[0].clientEmail, 'c@test.local');
  assert.equal(expired[0].status, 'expired');
  assert.equal(expired[0].refunded, true);
  assert.deepEqual(reg.list().map((j) => j.id).sort(), ['f1', 'f3', m.id].sort());
  assert.equal(reg.list().find((j) => j.id === 'f1') === f1, true); // אותו אובייקט: המגירה מחזיקה אותו
  assert.equal(f1.status, 'ready');
  assert.equal(f1.result.days[0].name, 'A');
  assert.equal(f1.finishedAt.getTime(), Date.parse('2026-12-13T08:04:00Z'));
  assert.equal(reg.list().find((j) => j.id === 'f3').status, 'running');
  assert.equal(reg.list().find((j) => j.id === m.id) === m, true);
  assert.equal(m.status, 'running');
  assert.equal(m.progress, 'שלב 2');
});

test('reconcile: a build of mine missing on the server stays; nothing new → no onChange', async () => {
  const rows = [row('f1', 'b@test.local', 'plan', 'running')];
  const { reg, changes } = setup({ handlers: { my_builds: () => ({ data: rows, error: null }) } });
  await reg.load();
  const m = (await reg.start('a@test.local', 'plan', 'תוכנית')).job;
  const before = changes();
  const expired = await reg.reconcile((id) => id === m.id);
  assert.equal(expired.length, 0);
  assert.equal(changes(), before);
  assert.deepEqual(reg.list().map((j) => j.id).sort(), ['f1', m.id].sort());
});

test('reconcile: a draft closed while my_builds is pending does not come back; a start during it stays', async () => {
  let release;
  let pending = false;
  const rows = [row('f1', 'b@test.local', 'plan', 'ready', { result: { days: [] } })];
  const { reg } = setup({ handlers: { my_builds: () => (pending ? new Promise((r) => { release = r; }) : { data: rows, error: null }) } });
  await reg.load();
  pending = true;
  const rec = reg.reconcile(() => false);
  await reg.resolve('f1', 'discarded'); // זרוק מהמגירה בזמן שהבקשה בדרך
  const { job } = await reg.start('a@test.local', 'plan', 'תוכנית'); // עוד לא סומנה "שלי"
  release({ data: rows, error: null }); // תמונה מלפני שתיהן
  await rec;
  assert.deepEqual(reg.list().map((j) => j.id), [job.id]);
});

test('reconcile: an older snapshot does not turn a ready draft back to running', async () => {
  let rows = [];
  const { reg } = setup({ handlers: { my_builds: () => ({ data: rows, error: null }) } });
  const { job } = await reg.start('a@test.local', 'plan', 'תוכנית');
  await reg.finish(job.id, 'ready', { days: [1] });
  rows = [row(job.id, 'a@test.local', 'plan', 'running')];
  await reg.reconcile(() => false);
  assert.equal(job.status, 'ready');
  assert.equal(job.result.days[0], 1);
  assert.equal(reg.list().length, 1);
});

test('reconcile error: returns [] and leaves the list alone, no onChange', async () => {
  let fail = false;
  const { reg, changes } = setup({ handlers: { my_builds: () => (fail ? { data: null, error: { message: 'x' } } : { data: [row('f1', 'b@test.local', 'plan', 'running')], error: null }) } });
  await reg.load();
  fail = true;
  const before = changes();
  const expired = await reg.reconcile(() => false);
  assert.equal(expired.length, 0);
  assert.equal(changes(), before);
  assert.equal(reg.list().length, 1);
});

test('reconcile: a build of this page whose finish is in flight is left alone; the draft still lands', async () => {
  let rows = [];
  let releaseFinish;
  const { reg } = setup({ handlers: {
    my_builds: () => ({ data: rows, error: null }),
    finish_build: () => new Promise((r) => { releaseFinish = r; }),
  } });
  const { job } = await reg.start('a@test.local', 'plan', 'תוכנית');
  const fin = reg.finish(job.id, 'ready', { days: [1] }); // הדף כבר הוציא אותה מ-_myBuilds
  rows = [row(job.id, 'a@test.local', 'plan', 'expired')]; // הטאב חזר מהשהיה: השרת סגר עצלות
  const expired = await reg.reconcile(() => false);
  assert.equal(expired.length, 0); // לא "נקטעה כי הדף נסגר" — הדף חי
  assert.equal(reg.list()[0] === job, true);
  releaseFinish({ data: { ok: true, status: 'ready' }, error: null });
  await fin;
  assert.equal(job.status, 'ready');
  assert.equal(job.result.days[0], 1);
  rows = [row(job.id, 'a@test.local', 'plan', 'ready', { result: { days: [1] } })];
  await reg.reconcile(() => false);
  assert.deepEqual(Array.from(reg.list(), (j) => j.id + ':' + j.status), [job.id + ':ready']);
});

test('reconcile: after finish answered closed (expired), a late expired row is not returned', async () => {
  let rows = [];
  const { reg } = setup({ handlers: {
    my_builds: () => ({ data: rows, error: null }),
    finish_build: () => ({ data: { ok: false, reason: 'closed', status: 'expired', already_refunded: false }, error: null }),
  } });
  const { job } = await reg.start('a@test.local', 'plan', 'תוכנית');
  await reg.finish(job.id, 'ready', { days: [] });
  assert.equal(reg.list().length, 0);
  rows = [row(job.id, 'a@test.local', 'plan', 'expired')];
  const expired = await reg.reconcile(() => false);
  assert.equal(expired.length, 0);
  assert.equal(reg.list().length, 0);
});

test('reconcile: an expired row for a foreign build in the list drops it, emits once and returns it', async () => {
  let rows = [row('f1', 'b@test.local', 'plan', 'running'), row('f2', 'c@test.local', 'plan', 'running')];
  const { reg, changes } = setup({ handlers: { my_builds: () => ({ data: rows, error: null }) } });
  await reg.load();
  rows = [row('f1', 'b@test.local', 'plan', 'expired'), row('f2', 'c@test.local', 'plan', 'running')];
  const before = changes();
  const expired = await reg.reconcile(() => false);
  assert.deepEqual(Array.from(expired, (j) => j.id), ['f1']);
  assert.deepEqual(reg.list().map((j) => j.id), ['f2']);
  assert.equal(changes() - before, 1);
});

test('reconcile: a foreign build gone from the server leaves even when its start time is ahead of this clock', async () => {
  let rows = [row('f1', 'b@test.local', 'plan', 'running', { started_at: '2099-01-01T00:00:00Z' })];
  const { reg } = setup({ handlers: { my_builds: () => ({ data: rows, error: null }) } });
  await reg.load();
  rows = [];
  await reg.reconcile(() => false);
  assert.equal(reg.list().length, 0);
});

test('start(): the job is marked own before anyone hears about it; builds from the server are not', async () => {
  const { reg } = setup({ handlers: { my_builds: () => ({ data: [row('f1', 'b@test.local', 'plan', 'running')], error: null }) } });
  await reg.load();
  let foreignAtEmit = null;
  reg.subscribe(() => { foreignAtEmit = reg.running().filter((j) => !j.own).map((j) => j.id); });
  const { job } = await reg.start('a@test.local', 'plan', 'תוכנית');
  assert.equal(job.own, true);
  assert.deepEqual(foreignAtEmit, ['f1']); // הפס של הדף לא רואה את החדשה כזרה אף לא לרגע
  assert.equal(!!reg.list().find((j) => j.id === 'f1').own, false);
});

test('listeners: several coexist, each fires once per mutation, unsubscribe works', async () => {
  const { reg, changes } = setup();
  let a = 0, b = 0;
  reg.subscribe(() => { a++; });
  const offB = reg.subscribe(() => { b++; });
  const { job } = await reg.start('a@test.local', 'plan', 'תוכנית');
  assert.deepEqual([changes(), a, b], [1, 1, 1]);
  offB();
  reg.setProgress(job.id, 'x');
  assert.deepEqual([changes(), a, b], [2, 2, 1]);
});

const netErr = { data: null, error: { message: 'net' } };

test('finish: no answer, then an answer: one retry after 0.5 s; meanwhile the build stays running and this page\'s', async () => {
  let n = 0;
  let rows = [];
  let reg, job, during = null;
  const s = setup({
    handlers: {
      finish_build: (a) => (++n === 1 ? netErr : { data: { ok: true, status: a.p_outcome }, error: null }),
      my_builds: () => ({ data: rows, error: null }),
    },
    // בזמן ההמתנה לניסיון הבא: השרת כבר סגר עצלות, ו-reconcile רץ
    sleep: async () => {
      rows = [row(job.id, 'a@test.local', 'plan', 'expired')];
      const expired = await reg.reconcile(() => false);
      during = { status: job.status, inList: reg.list().includes(job), expired: expired.length };
    },
  });
  reg = s.reg;
  job = (await reg.start('a@test.local', 'plan', 'תוכנית')).job;
  const r = await reg.finish(job.id, 'ready', { days: [1] });
  assert.equal(s.calls.filter((c) => c.name === 'finish_build').length, 2);
  assert.deepEqual(s.slept, [500]);
  assert.deepEqual(during, { status: 'running', inList: true, expired: 0 }); // לא נסגרה כאן בלי תשובה
  assert.equal(r.ok, true);
  assert.equal(job.status, 'ready');
  assert.equal(job.result.days[0], 1);
  assert.equal(reg.list()[0] === job, true);
});

test('finish: no answer three times: 3 attempts (0.5 s, 1.5 s), reason error; the build leaves the list with no local draft, and reconcile shows what the server has', async () => {
  let rows = [];
  const { reg, calls, slept, changes } = setup({ handlers: {
    finish_build: () => { throw new Error('offline'); },
    my_builds: () => ({ data: rows, error: null }),
  } });
  const { job } = await reg.start('a@test.local', 'plan', 'תוכנית');
  const before = changes();
  const r = await reg.finish(job.id, 'failed', null, 'timeout');
  assert.equal(calls.filter((c) => c.name === 'finish_build').length, 3);
  assert.deepEqual(slept, [500, 1500]);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'error');
  assert.equal(reg.list().length, 0); // לא נשאר ⏳ שהדף כבר לא מריץ
  assert.equal(changes() - before, 1);

  // השרת עוד מחזיק אותה כרצה: הפס מראה את המקום התפוס, כמו בנייה של לשונית אחרת
  rows = [row(job.id, 'a@test.local', 'plan', 'running')];
  await reg.reconcile(() => false);
  assert.deepEqual(Array.from(reg.list(), (j) => j.id + ':' + j.status + ':' + !!j.own), [job.id + ':running:false']);
  // ופגה: יוצאת בשקט — המאמן כבר שמע עליה, היא לא "נקטעה כי הדף נסגר"
  rows = [row(job.id, 'a@test.local', 'plan', 'expired')];
  const expired = await reg.reconcile(() => false);
  assert.equal(expired.length, 0);
  assert.equal(reg.list().length, 0);
});

test('finish ready with no answer: no draft from page memory; a draft that did reach the server comes back through reconcile', async () => {
  let rows = [];
  const { reg } = setup({ handlers: { finish_build: () => netErr, my_builds: () => ({ data: rows, error: null }) } });
  const { job } = await reg.start('a@test.local', 'plan', 'תוכנית');
  const r = await reg.finish(job.id, 'ready', { days: [1] });
  assert.equal(r.reason, 'error');
  assert.equal(reg.list().length, 0);
  assert.equal(job.result, null); // הטיוטה שבזיכרון לא מוצגת כאילו נשמרה
  rows = [row(job.id, 'a@test.local', 'plan', 'ready', { finished_at: '2026-12-13T08:04:00Z', result: { days: [7] } })];
  await reg.reconcile(() => false);
  assert.equal(reg.list().length, 1);
  assert.equal(reg.list()[0].status, 'ready');
  assert.equal(reg.list()[0].result.days[0], 7);
});

test('finish: a retry answered closed with the asked status = the earlier attempt landed, its answer was lost: ok', async () => {
  let n = 0;
  const { reg } = setup({ handlers: { finish_build: () => (++n === 1 ? netErr
    : { data: { ok: false, reason: 'closed', status: 'ready', already_refunded: false }, error: null }) } });
  const { job } = await reg.start('a@test.local', 'plan', 'תוכנית');
  const r = await reg.finish(job.id, 'ready', { days: [1] });
  assert.equal(r.ok, true);
  assert.equal(job.status, 'ready');
  assert.equal(job.result.days[0], 1);
  assert.equal(reg.list().length, 1);
});

test('finish: a first answer of closed is not turned into ok', async () => {
  const { reg, calls } = setup({ handlers: { finish_build: () =>
    ({ data: { ok: false, reason: 'closed', status: 'expired', already_refunded: true }, error: null }) } });
  const { job } = await reg.start('a@test.local', 'plan', 'תוכנית');
  const r = await reg.finish(job.id, 'ready', { days: [] });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'closed');
  assert.equal(calls.filter((c) => c.name === 'finish_build').length, 1); // תשובה = בלי ניסיון נוסף
});

test('resolve: not_ready for a draft already closed elsewhere (applied / discarded / expired) drops it like not_found', async () => {
  for (const status of ['applied', 'discarded', 'expired']) {
    const { reg, changes } = setup({ handlers: { resolve_build: () => ({ data: { ok: false, reason: 'not_ready', status }, error: null }) } });
    const { job } = await reg.start('a@test.local', 'plan', 'תוכנית');
    await reg.finish(job.id, 'ready', { days: [] });
    const before = changes();
    const r = await reg.resolve(job.id, 'applied');
    assert.equal(r.ok, false);
    assert.equal(r.reason, 'not_found', status);
    assert.equal(reg.list().length, 0, status);
    assert.equal(changes() - before, 1, status);
  }
});

// ── DOM: בדיקת עשן עם document מדומה וקטן ──
function fakeDom() {
  class El {
    constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.parent = null; this.attrs = {}; this.listeners = {}; this.hidden = false; this.className = ''; this.disabled = false; this._text = ''; }
    appendChild(c) { c.parent = this; this.children.push(c); return c; }
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((x) => x !== this); this.parent = null; } }
    setAttribute(k, v) { this.attrs[k] = String(v); if (k === 'id') this.id = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    // רק מה שהקוד שואל: רשימת תגיות ו-[מאפיין], מופרדים בפסיק
    querySelectorAll(sel) {
      const parts = sel.split(',').map((s) => s.trim());
      return this.all().slice(1).filter((e) => parts.some((p) => (p[0] === '[' ? p.slice(1, -1) in e.attrs : e.tagName === p.toUpperCase())));
    }
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
    removeEventListener(t, fn) { this.listeners[t] = (this.listeners[t] || []).filter((f) => f !== fn); }
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
    set textContent(v) { this.children = []; this._text = String(v); }
    click() { (this.listeners.click || []).forEach((fn) => fn({ target: this, stopPropagation() {} })); }
    focus() { doc.activeElement = this; }
    get isConnected() { let e = this; while (e.parent) e = e.parent; return e === body || e === head; }
    all() { return [this, ...this.children.flatMap((c) => c.all())]; }
  }
  const head = new El('head'), body = new El('body');
  const doc = {
    head, body, listeners: {}, activeElement: null,
    key(k, prevented = false, shiftKey = false) {
      const e = { key: k, shiftKey, defaultPrevented: prevented, preventDefault() { this.defaultPrevented = true; } };
      (this.listeners.keydown || []).slice().forEach((fn) => fn(e));
      return e;
    },
    createElement: (t) => new El(t),
    getElementById: (id) => [...head.all(), ...body.all()].find((e) => e.id === id) || null,
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    removeEventListener(t, fn) { this.listeners[t] = (this.listeners[t] || []).filter((f) => f !== fn); },
  };
  return { doc, El };
}

test('DOM smoke: bar hides when empty, shows used/limit and items, click opens', async () => {
  const { doc, El } = fakeDom();
  const ctx = load({ document: doc });
  const { BJ, reg } = setup({ ctx });
  const bar = new El('div');
  let opened = 0;
  BJ.mountBar(reg, bar, { onOpen: () => { opened++; } });
  assert.equal(bar.hidden, true);
  assert.equal(doc.head.children.length, 1); // CSS נכנס פעם אחת
  const { job } = await reg.start('a@test.local', 'plan', 'תוכנית');
  assert.equal(bar.hidden, false);
  assert.match(bar.textContent, /בניות 1\/2/);
  assert.match(bar.textContent, /⏳ דני/);
  const chip = bar.children[1];
  reg.setProgress(job.id, 'יום 2'); // התקדמות לא נוגעת בפס
  assert.equal(bar.children[1] === chip, true);
  await reg.finish(job.id, 'ready', { days: [] });
  assert.match(bar.textContent, /✓ דני/);
  bar.click();
  assert.equal(opened, 1);
  BJ.mountBar(reg, new El('div'), {});
  assert.equal(doc.head.children.length, 1);
});

test('DOM smoke: drawer rows and buttons call back; discard resolves; outside tap closes', async () => {
  const { doc } = fakeDom();
  const ctx = load({ document: doc });
  const { BJ, reg, calls } = setup({ ctx, premium: true });
  const a = (await reg.start('a@test.local', 'plan', 'תוכנית')).job;
  const b = (await reg.start('b@test.local', 'nutrition', 'תפריט')).job;
  await reg.finish(b.id, 'ready', { meals: [] });
  const seen = [];
  BJ.openDrawer(reg, { premium: true, onOpenCard: (j) => seen.push(['card', j.id]), onPreview: (j) => seen.push(['preview', j.id]) });
  const ov = doc.body.children[0];
  const btns = ov.all().filter((e) => e.tagName === 'BUTTON');
  const label = (t) => btns.filter((x) => x.textContent === t);
  assert.equal(label('פתח בכרטיס').length, 2);
  assert.equal(label('הצג').length, 1);
  assert.equal(label('זרוק').length, 1);
  assert.match(ov.textContent, /דני/);
  assert.match(ov.textContent, /תוכנית/);
  assert.match(ov.textContent, /תפריט/);
  assert.match(ov.textContent, /✓ מוכנה לבדיקה/);
  label('הצג')[0].click();
  assert.deepEqual(seen[0], ['preview', b.id]);
  label('זרוק')[0].click();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(calls.some((c) => c.name === 'resolve_build' && c.args.p_id === b.id), true);
  assert.equal(reg.list().length, 1);
  ov.click(); // הקשה בחוץ
  assert.equal(doc.body.children.length, 0);
  assert.equal(a.status, 'running');
});

test('DOM smoke: drawer keeps the same elements across changes; a tapped זרוק stays locked until resolve settles', async () => {
  const { doc } = fakeDom();
  const ctx = load({ document: doc });
  let release;
  const { BJ, reg, calls } = setup({ ctx, premium: true, handlers: { resolve_build: () => new Promise((r) => { release = r; }) } });
  const a = (await reg.start('a@test.local', 'plan', 'תוכנית')).job;
  const b = (await reg.start('b@test.local', 'plan', 'תוכנית')).job;
  await reg.finish(b.id, 'ready', { days: [] });
  BJ.openDrawer(reg, { premium: true, onOpenCard() {}, onPreview() {} });
  const ov = doc.body.children[0];
  const buttons = () => ov.all().filter((e) => e.tagName === 'BUTTON');
  const openA = buttons().find((x) => x.textContent === 'פתח בכרטיס'); // השורה הראשונה = a
  const del = buttons().find((x) => x.textContent === 'זרוק');

  reg.setProgress(a.id, 'יום 2 מתוך 4…');
  assert.equal(buttons().includes(openA), true);
  assert.match(ov.textContent, /יום 2 מתוך 4…/);

  del.click();
  assert.equal(del.disabled, true);
  reg.setProgress(a.id, 'יום 3 מתוך 4…'); // ציור נוסף בזמן שהזריקה בדרך
  assert.equal(buttons().includes(del), true);
  assert.equal(del.disabled, true);
  del.click(); // הקשה שנייה: לא נשלחת בקשה נוספת
  assert.equal(calls.filter((c) => c.name === 'resolve_build').length, 1);

  release({ data: null, error: { message: 'net' } });
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(reg.list().length, 2); // נכשלה: הטיוטה נשארת
  assert.equal(del.disabled, false); // והכפתור חוזר לעבוד
});

test('DOM: a failed discard calls onDiscardFailed once; a successful one does not', async () => {
  const { doc } = fakeDom();
  const ctx = load({ document: doc });
  let reply = { data: null, error: { message: 'net' } };
  const { BJ, reg } = setup({ ctx, handlers: { resolve_build: () => reply } });
  const b = (await reg.start('b@test.local', 'plan', 'תוכנית')).job;
  await reg.finish(b.id, 'ready', { days: [] });
  const failed = [];
  BJ.openDrawer(reg, { onOpenCard() {}, onDiscardFailed: (j) => failed.push(j.id) });
  const del = () => doc.body.children[0].all().find((e) => e.tagName === 'BUTTON' && e.textContent === 'זרוק');
  del().click();
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(failed, [b.id]);
  assert.equal(reg.list().length, 1);
  reply = { data: { ok: true, status: 'discarded' }, error: null };
  del().click();
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(failed, [b.id]);
  assert.equal(reg.list().length, 0);
});

test('DOM: זרוק on a draft already closed in another tab: the row leaves, no onDiscardFailed', async () => {
  const { doc } = fakeDom();
  const ctx = load({ document: doc });
  const { BJ, reg } = setup({ ctx, handlers: { resolve_build: () => ({ data: { ok: false, reason: 'not_ready', status: 'discarded' }, error: null }) } });
  const a = (await reg.start('a@test.local', 'plan', 'תוכנית')).job;
  const b = (await reg.start('b@test.local', 'plan', 'תוכנית')).job;
  await reg.finish(b.id, 'ready', { days: [] });
  const failed = [];
  BJ.openDrawer(reg, { onOpenCard() {}, onDiscardFailed: (j) => failed.push(j.id) });
  doc.body.children[0].all().find((e) => e.tagName === 'BUTTON' && e.textContent === 'זרוק').click();
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(failed, []);
  assert.deepEqual(Array.from(reg.list(), (j) => j.id), [a.id]);
});

test('DOM: Tab / Shift+Tab cycle inside the drawer; focus outside comes back in; a Tab handled above it is left alone', async () => {
  const { doc, El } = fakeDom();
  const ctx = load({ document: doc });
  const { BJ, reg } = setup({ ctx, premium: true });
  const b = (await reg.start('b@test.local', 'plan', 'תוכנית')).job;
  await reg.finish(b.id, 'ready', { days: [] });
  const outside = new El('button');
  doc.body.appendChild(outside);
  BJ.openDrawer(reg, { premium: true, onOpenCard() {}, onPreview() {} });
  const ov = doc.body.children[1];
  const btns = ov.all().filter((e) => e.tagName === 'BUTTON'); // ✕ · פתח בכרטיס · הצג · זרוק
  assert.equal(btns.length, 4);
  const at = () => btns.indexOf(doc.activeElement);
  assert.equal(at(), 0);
  let e = doc.key('Tab');
  assert.equal(e.defaultPrevented, true);
  assert.equal(at(), 1);
  doc.key('Tab', false, true);
  assert.equal(at(), 0);
  doc.key('Tab', false, true); // מהראשון אחורה → לאחרון
  assert.equal(at(), 3);
  doc.key('Tab'); // מהאחרון קדימה → לראשון
  assert.equal(at(), 0);
  btns[1].disabled = true; // כפתור כבוי לא מקבל פוקוס
  doc.key('Tab');
  assert.equal(at(), 2);
  outside.focus();
  doc.key('Tab');
  assert.equal(at(), 0);
  e = doc.key('Tab', true); // שכבה מעל (התצוגה המקדימה) כבר טיפלה
  assert.equal(at(), 0);
});

test('trapTab: keeps Tab inside any modal box (the preview over the drawer) and marks it handled', () => {
  const { doc, El } = fakeDom();
  const ctx = load({ document: doc });
  const box = new El('div');
  const one = box.appendChild(new El('button')), two = box.appendChild(new El('button'));
  box.appendChild(new El('span'));
  doc.body.appendChild(box);
  const page = doc.body.appendChild(new El('button'));
  two.focus();
  const e = { key: 'Tab', shiftKey: false, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
  ctx.window.BuildJobs.trapTab(box, e);
  assert.equal(doc.activeElement === one, true);
  assert.equal(e.defaultPrevented, true);
  page.focus();
  const other = { key: 'a', defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
  ctx.window.BuildJobs.trapTab(box, other); // לא Tab: לא נוגע
  assert.equal(doc.activeElement === page, true);
  assert.equal(other.defaultPrevented, false);
});

test('DOM: drawer is labelled by its title, focus moves in and back, Esc handled above it does not close it', async () => {
  const { doc, El } = fakeDom();
  const ctx = load({ document: doc });
  const { BJ, reg } = setup({ ctx });
  await reg.start('a@test.local', 'plan', 'תוכנית');
  const bar = new El('div');
  doc.body.appendChild(bar);
  BJ.mountBar(reg, bar, {});
  bar.focus();
  BJ.openDrawer(reg, { onOpenCard() {} });
  const ov = doc.body.children[1];
  const dialog = ov.all().find((e) => e.attrs.role === 'dialog');
  const label = ov.all().find((e) => e.id && e.id === dialog.attrs['aria-labelledby']);
  assert.match(label.textContent, /בניות 1\/2/);
  assert.equal(ov.all().includes(doc.activeElement), true); // הפוקוס בתוך המגירה
  doc.key('Escape', true); // שכבה מעל (תצוגה מקדימה) כבר טיפלה ב-Esc
  assert.equal(doc.body.children.includes(ov), true);
  doc.key('Escape');
  assert.equal(doc.body.children.includes(ov), false);
  assert.equal(doc.activeElement === bar, true); // חזרה לפס
});

test('DOM: the drawer closing because the list emptied sends focus to fallbackFocus when the bar is hidden', async () => {
  const { doc, El } = fakeDom();
  const ctx = load({ document: doc });
  const { BJ, reg } = setup({ ctx });
  const b = (await reg.start('b@test.local', 'plan', 'תוכנית')).job;
  await reg.finish(b.id, 'ready', { days: [] });
  const bar = new El('div'), main = new El('div');
  doc.body.appendChild(bar); doc.body.appendChild(main);
  BJ.mountBar(reg, bar, {});
  BJ.openDrawer(reg, { onOpenCard() {}, returnFocus: bar, fallbackFocus: () => main });
  const ov = doc.body.children[2];
  ov.all().find((e) => e.tagName === 'BUTTON' && e.textContent === 'זרוק').click();
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(doc.body.children.includes(ov), false); // הטיוטה האחרונה נזרקה: המגירה נסגרה
  assert.equal(bar.hidden, true);
  assert.equal(doc.activeElement === main, true);
});

test('DOM: returnFocus wins over the element that was focused', async () => {
  const { doc, El } = fakeDom();
  const ctx = load({ document: doc });
  const { BJ, reg } = setup({ ctx });
  await reg.start('a@test.local', 'plan', 'תוכנית');
  const bar = new El('div'), other = new El('button');
  doc.body.appendChild(bar); doc.body.appendChild(other);
  other.focus();
  const close = BJ.openDrawer(reg, { onOpenCard() {}, returnFocus: bar });
  close();
  assert.equal(doc.activeElement === bar, true);
});

test('DOM smoke: no preview button without premium', async () => {
  const { doc } = fakeDom();
  const ctx = load({ document: doc });
  const { BJ, reg } = setup({ ctx });
  const b = (await reg.start('b@test.local', 'nutrition', 'תפריט')).job;
  await reg.finish(b.id, 'ready', { meals: [] });
  const seen = [];
  BJ.openDrawer(reg, { premium: false, onOpenCard: (j) => seen.push(j.id), onPreview: () => {} });
  const ov = doc.body.children[0];
  const btns = ov.all().filter((e) => e.tagName === 'BUTTON');
  assert.equal(btns.some((x) => x.textContent === 'הצג'), false);
  btns.find((x) => x.textContent === 'פתח בכרטיס').click();
  assert.deepEqual(seen, [b.id]);
  assert.equal(doc.body.children.length, 0); // פתח בכרטיס סוגר את המגירה
});
