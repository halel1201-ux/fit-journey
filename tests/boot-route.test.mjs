// בדיקות לפתיחה מהירה: מי שכבר מחובר במכשיר עובר ישר לאפליקציה, בלי
// לחכות במסך ההתחברות לשלוש שאילתות ניתוב. boot-route.js נטען ב-vm.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = p => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const code = read('../boot-route.js');
const B = (() => { const ctx = vm.createContext({ window: {} }); vm.runInContext(code, ctx); return ctx.window.BootRoute; })();
const KEY = 'sb-luwknflmhvcxgifzxgrk-auth-token';
const store = o => k => (k in o ? o[k] : null);
const sess = (email, extra = {}) => JSON.stringify({ access_token: 'a', refresh_token: 'r', user: { email }, ...extra });

test('מחובר, ויש ניתוב שמור לאותו מייל → הניתוב', () => {
  assert.equal(B.AUTH_KEY, KEY);
  assert.equal(B.pick(store({ [KEY]: sess('a@b.com'), fj_route: 'dashboard.html', fj_route_for: 'a@b.com' })), 'dashboard.html');
  assert.equal(B.pick(store({ [KEY]: sess('A@B.com'), fj_route: 'coach.html', fj_route_for: 'a@b.com' })), 'coach.html');
  assert.equal(B.pick(store({ [KEY]: sess('x@y.com'), fj_route: 'admin.html', fj_route_for: 'x@y.com' })), 'admin.html');
});

test('כל השאר → null: מייל אחר, ניתוב ישן בלי מייל, בלי התחברות, בלי refresh_token, יעד זר, JSON שבור, אחסון חסום', () => {
  assert.equal(B.pick(store({ [KEY]: sess('a@b.com'), fj_route: 'dashboard.html', fj_route_for: 'c@d.com' })), null);
  assert.equal(B.pick(store({ [KEY]: sess('a@b.com'), fj_route: 'dashboard.html' })), null);
  assert.equal(B.pick(store({ fj_route: 'dashboard.html', fj_route_for: 'a@b.com' })), null);
  assert.equal(B.pick(store({ [KEY]: sess('a@b.com', { refresh_token: '' }), fj_route: 'dashboard.html', fj_route_for: 'a@b.com' })), null);
  assert.equal(B.pick(store({ [KEY]: sess('a@b.com'), fj_route: 'https://evil.example/x.html', fj_route_for: 'a@b.com' })), null);
  assert.equal(B.pick(store({ [KEY]: '{broken', fj_route: 'dashboard.html', fj_route_for: 'a@b.com' })), null);
  assert.equal(B.pick(() => { throw new Error('blocked'); }), null);
});

const splash = read('../splash.html');
const login = read('../login.html');
const sw = read('../sw.js');

test('splash.html: טוען את boot-route.js ומנתב דרכו, ואחרת למסך ההתחברות', () => {
  assert.ok(splash.includes('<script src="boot-route.js"></script>'));
  assert.match(splash, /BootRoute\.pick\(/);
  assert.match(splash, /\|\| 'login\.html'/);
});

test('login.html: קפיצה לפני הציור, פעם אחת בלשונית, ושומר למי הניתוב', () => {
  const head = login.slice(0, login.indexOf('</head>'));
  assert.ok(head.includes('<script src="boot-route.js"></script>'));
  const m = head.match(/<script id="fj-boot-jump">([\s\S]*?)<\/script>/);
  assert.ok(m, 'fj-boot-jump script missing from head');
  // הרצה ב-vm: מחובר עם ניתוב שמור → replace, ובפעם השנייה באותה לשונית לא
  const ls = { [KEY]: sess('a@b.com'), fj_route: 'dashboard.html', fj_route_for: 'a@b.com' };
  const ss = {};
  const jumps = [];
  const ctx = vm.createContext({ window: {}, localStorage: { getItem: k => (k in ls ? ls[k] : null) },
    sessionStorage: { getItem: k => (k in ss ? ss[k] : null), setItem: (k, v) => { ss[k] = String(v); } },
    location: { replace: u => jumps.push(u) } });
  vm.runInContext(code, ctx);
  ctx.BootRoute = ctx.window.BootRoute;
  vm.runInContext(m[1], ctx);
  vm.runInContext(m[1], ctx);
  assert.deepEqual(jumps, ['dashboard.html']);
  // כל מקום ששומר fj_route שומר גם fj_route_for
  assert.equal(login.split("localStorage.setItem('fj_route',").length - 1, login.split("localStorage.setItem('fj_route_for',").length - 1);
  assert.ok(login.includes("localStorage.setItem('fj_route_for',"));
});

test('sw.js: boot-route.js במטמון', () => {
  assert.ok(sw.includes("'./boot-route.js',"));
});
