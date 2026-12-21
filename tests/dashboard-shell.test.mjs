// בדיקות סטטיות על dashboard.html כטקסט: דברים שהעיצוב החדש של האפליקציה
// לא אמור לשנות, ודברים שהוא חייב להוסיף.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// עותק עבודה בווינדוס (autocrlf) הוא CRLF, והקובץ שנשמר ב-git הוא LF
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const html = read('../dashboard.html');
const sw = read('../sw.js');
const navCode = read('../app-nav.js');
const count = s => html.split(s).length - 1;
const matches = re => (html.match(new RegExp(re.source, 'g')) || []).length;

test('מה שלא משתנה: קישור ביט, רענון רק בלחיצה, רישום ה-service worker', () => {
  assert.equal(count("if (bitLink && bitLink.startsWith('http')) {"), 1);
  assert.equal(count('location.reload'), 3);
  assert.equal(count('serviceWorker.register('), 1);
});

test('sw.js: גרסת מטמון חדשה, ו-app-nav.js נשמר במטמון לצד הדשבורד', () => {
  assert.match(sw, /const CACHE = 'hf-v76';/);
  assert.ok(sw.includes("'./app-nav.js',"), 'app-nav.js not in STATIC');
  assert.ok(sw.includes("'./dashboard.html',"), 'dashboard.html not in STATIC');
});

test('app-nav.js נטען פעם אחת', () => {
  assert.equal(count('<script src="app-nav.js"></script>'), 1);
});

test('עטיפת המגדר: clientIsFemale ו-byG מוגדרות פעם אחת', () => {
  assert.equal(matches(/function clientIsFemale\(\)/), 1);
  assert.equal(matches(/function byG\(m, f\)/), 1);
});

test('הסרגל הצף: div עם role ולא nav, חמש לשוניות בסדר הנכון', () => {
  /* nav מקבל באפליקציית iOS ריפוד עליון של שורת הסטטוס, ובדף הוא הסרגל העליון הדביק */
  assert.equal(matches(/<div class="fjbar tabbar" id="tabbar" role="navigation" aria-label="ניווט ראשי" style="display:none;">/), 1);
  assert.deepEqual([...html.matchAll(/data-nav="(\w+)"/g)].map(m => m[1]), ['home', 'workouts', 'nutrition', 'progress', 'profile']);
  assert.equal(count('id="tab-btn-nutrition"'), 1);
  assert.equal(count('tab-btn-blood'), 0);
  assert.equal(count('data-tab='), 0);
});

test('השוליים הבטוחים בתחתית: env עם ברירת מחדל בלבד, ש-sync-web.js לא מחליף', () => {
  assert.equal(count('env(safe-area-inset-bottom, 0px)'), 1);
  assert.equal(count('env(safe-area-inset-bottom)'), 0);
});

test('מסך הפרופיל מחזיק את "החשבון שלי", וכפתור הבית העליון ירד', () => {
  assert.equal(count('id="profile-screen"'), 1);
  assert.equal(count('id="acct-email"'), 1);
  assert.equal(count('onclick="goHome()"'), 0);
});

test('אין כתום קשיח חדש (#FF6B00, #FF8C00, 255,140,0)', () => {
  /* ב-e166b65 יש 58, ועוד 1: ברירת המחדל של --orange ב-:root (תיקון ההגדרה שהפנתה לעצמה). רכיבים חדשים משתמשים רק ב-var(--orange) וב-rgba(var(--orange-rgb),α) */
  assert.ok((html.match(/#FF6B00|#FF8C00|255,140,0/gi) || []).length <= 59);
});

test('בתוך detail-view: עטיפת כרטיסי הראש, כפתור חזרה ובורר ההתקדמות', () => {
  assert.equal(count('id="dv-head"'), 1);
  assert.equal(count('id="sub-back"'), 1);
  assert.equal(count('id="progress-seg"'), 1);
  assert.deepEqual([...html.matchAll(/data-seg="(\w+)"/g)].map(m => m[1]), ['measurements', 'records', 'history', 'photos']);
  /* #paid-modal הוא fixed ונשאר מחוץ לעטיפה; כרטיסי הראש בתוכה */
  const order = ['id="dv-head"', 'id="timer-card"', 'id="pkg-card"', 'id="peak-week-client-card"', 'id="debt-card-client"', 'id="tab-workouts"'].map(s => html.indexOf(s));
  assert.ok(order.every(i => i > 0), JSON.stringify(order));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  /* כפתור החזרה הוא הדבר הראשון בכל תת-מסך, גם כשכרטיסי הראש מוצגים (ליווי, תשלומים) */
  assert.ok(html.indexOf('id="sub-back"') < html.indexOf('id="dv-head"'), 'sub-back must come before dv-head');
});

test('לשונית האימונים בלי המקטעים שעברו, ותשלומים וחידוש כמסכי משנה', () => {
  assert.equal(matches(/function scopeWorkoutsExcept\(hideIds\)/), 1);
  assert.equal(count("goDetail('workouts','debt-card-client')"), 0);
  /* referral-card מוסתר בשורש האימונים; הקיצור פותח את הקהילה, שם הוא מוצג */
  assert.equal(count("goDetail('workouts','referral-card')"), 0);
  /* נשאר רק הכפתור בכרטיס הטיימר; השאר עוברים ל-renewFromHome */
  assert.equal(count("getElementById('renewal-section')?.scrollIntoView"), 1);
});

test('חלונות שנפתחים כשהסרגל מוצג יושבים מחוץ ל-#main, כדי שיכסו אותו', () => {
  /* #main הוא שכבה משלו (z-index:1): חלון בתוכו מצויר מתחת לסרגל (120) גם עם z-index:9999 */
  const mainEnd = html.indexOf('</div><!-- /detail-view -->\n</div>');
  assert.ok(mainEnd > 0);
  for (const id of ['del-acct-modal', 'paid-modal', 'guide-modal', 'meal-opt-host']) {
    assert.equal(count(`id="${id}"`), 1, id);
    assert.ok(html.indexOf(`id="${id}"`) > mainEnd, `${id} is inside #main`);
  }
});

test('הבית החדש: ה-ids של ה-renderers פעם אחת, והחדשים פעם אחת', () => {
  /* ids שה-renderers הקיימים כותבים אליהם */
  for (const id of ['hl-renew', 'hl-steps-fill', 'hl-steps-num', 'hl-checkin-due', 'hl-meetings', 'hl-weigh', 'hl-cardio', 'guide-modal',
    'hl-debt', 'hl-blood', 'health-decl-banner', 'notif-banner', 'notif-toggle', 'today-card']) assert.equal(count(`id="${id}"`), 1, id);
  for (const id of ['hl-fl-slot', 'hl-alerts', 'hl-next', 'hl-kcal', 'hl-steps', 'hl-streak', 'hl-community', 'hl-renew-top', 'hl-renew-bottom'])
    assert.equal(count(`id="${id}"`), 1, id);
});

test('הבית החדש: הצהרת הבריאות וההתראות בבית, בסדר של המסך', () => {
  const at = id => html.indexOf(`id="${id}"`);
  const chain = ['home-launcher', 'health-decl-banner', 'notif-banner', 'hl-next', 'detail-view'].map(at);
  assert.ok(chain.every(i => i > 0), JSON.stringify(chain));
  assert.deepEqual(chain, [...chain].sort((a, b) => a - b));
  /* כל הבית, מלמעלה למטה. #guide-modal יושב מחוץ ל-#main (חלון מעל הסרגל) ולכן לא ברשימה */
  const order = ['home-launcher', 'hl-fl-slot', 'hl-alerts', 'health-decl-banner', 'hl-checkin-due', 'hl-blood', 'hl-debt', 'hl-meetings', 'hl-renew-top',
    'notif-banner', 'hl-next', 'hl-kcal', 'hl-steps', 'hl-weigh', 'hl-cardio', 'hl-streak', 'hl-community', 'hl-renew-bottom', 'profile-screen'].map(at);
  assert.ok(order.every(i => i > 0), JSON.stringify(order));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});

test('הבית החדש: בלי הכפתורים והאריחים הישנים, והצהרת הבריאות יצאה מ-WORKOUT_SECTIONS', () => {
  assert.equal(count('class="hl-book'), 0);
  assert.equal(count('class="hl-tile"'), 0);
  assert.equal(count('id="hl-extra"'), 0);
  assert.ok(!/WORKOUT_SECTIONS = \[[^\]]*health-decl-banner/.test(html));
});

test('מסך הפרופיל: השורות, הכפתורים שירדו מהסרגל העליון, ויציאה עליונה רק לפני שהאפליקציה נטענה', () => {
  const at = s => html.indexOf(s);
  /* מ-#profile-screen עד detail-view, האח הבא שלו */
  const prof = html.slice(at('id="profile-screen"'), at('<div id="detail-view"'));
  assert.ok(prof.length > 0);
  for (const id of ['acct-email', 'btn-admin-link', 'btn-coach-link', 'coach-switch', 'prof-row-blood', 'prof-row-pay', 'prof-notif-toggle']) {
    assert.ok(prof.includes(`id="${id}"`), id + ' not in #profile-screen');
    assert.equal(count(`id="${id}"`), 1, id);
  }
  for (const s of ['openProfile()', 'goCheckin()', 'goCommunity()', 'goBlood()', 'goCycle()', 'goPayments()', 'openGuide()', 'forceAppUpdate()',
    'logout()', 'openDeleteAccount()', 'openBlockedList()', 'privacy.html', 'terms.html', 'support.html']) assert.ok(prof.includes(s), s);
  assert.ok(prof.includes('id="prof-notif-toggle" onchange="onNotifToggle(this)"'));
  /* הסרגל העליון: בלי הכפתורים שעברו, עם יציאה שמוסתרת אחרי טעינה מוצלחת */
  const nav = html.slice(at('<nav style="z-index:51;">'), at('</nav>'));
  for (const s of ['btn-admin-link', 'btn-coach-link', 'coach-switch', 'forceAppUpdate()']) assert.ok(!nav.includes(s), s + ' still in the top nav');
  assert.ok(nav.includes('<button class="btn-logout" id="nav-logout" onclick="logout()">יציאה</button>'));
  assert.equal(count('id="nav-logout"'), 1);
  assert.equal(count('body.fj-app #nav-logout{display:none;}'), 1);
  /* מצב מאמן ופאנל ניהול גם למעלה, רק לפני body.fj-app (ממתין לאישור, תקלת טעינה): אותו קישור, אותו מתג, אותן מילים */
  assert.ok(nav.includes('<a id="nav-admin-link" class="nav-pre" href="admin.html">פאנל ניהול</a>'));
  assert.ok(nav.includes('<label id="nav-coach-link" class="nav-pre">'));
  assert.ok(nav.includes('<span>מצב מאמן</span>'));
  assert.ok(nav.includes(`<input type="checkbox" onchange="if(this.checked){window.location.href='coach.html';}">`));
  assert.ok(prof.includes(`<input type="checkbox" id="coach-switch" onchange="if(this.checked){window.location.href='coach.html';}">`));
  for (const id of ['nav-admin-link', 'nav-coach-link']) assert.equal(count(`id="${id}"`), 1, id);
  assert.equal(count('body.fj-app .nav-pre{display:none!important;}'), 1);
  assert.equal(count("document.getElementById('nav-admin-link').style.display = 'inline-flex';"), 1);
  assert.equal(count("document.getElementById('nav-coach-link').style.display = 'inline-flex';"), 1);
  assert.equal(count("document.body.classList.add('fj-app')"), 1);
  assert.equal(count('id="nav-dot-profile"'), 1);
  /* הקוד של ממתין לאישור, תקלת טעינה והטעינה הרגילה עדיין כותב אליו */
  assert.equal(count('id="client-name"'), 1);
  assert.ok(nav.includes('id="client-name"'));
  assert.equal(matches(/function renderProfile\(\)/), 1);
  assert.equal(matches(/function syncProfileDot\(\)/), 1);
});

test('הסרגל העליון: כותרת המסך וכפתור הצ\'אט עם אותם ids, ו-showFab ו-updateFabBadge לא השתנו', () => {
  const nav = html.slice(html.indexOf('<nav style="z-index:51;">'), html.indexOf('</nav>'));
  for (const s of ['id="chat-fab"', 'id="chat-fab-badge"', 'id="screen-title"']) assert.ok(nav.includes(s), s + ' not in the top nav');
  assert.equal(count('id="chat-fab"'), 1);
  assert.equal(count('id="chat-fab-badge"'), 1);
  assert.equal(count('id="screen-title"'), 1);
  assert.ok(nav.includes(`onclick="openChat('private')"`));
  assert.ok(nav.includes(`aria-label="צ'אט עם המאמן"`));
  assert.ok(html.includes("if (fab) { fab.style.display = 'flex'; updateFabBadge(); }"));
  /* הסרגל התחתון אינו nav: באפליקציית iOS כל nav מקבל ריפוד של שורת הסטטוס */
  assert.equal(count('<nav'), 1);
  /* הכפתור בתוך הסרגל העליון, לא צף מעל התוכן */
  const fabRule = /\.chat-fab\s*\{([^}]*)\}/.exec(html);
  assert.ok(fabRule, '.chat-fab rule');
  assert.ok(!/position\s*:\s*fixed/.test(fabRule[1]), '.chat-fab is still position:fixed');
  /* הברכה הישנה יורדת, #client-name נשאר (ממתין לאישור ותקלת טעינה כותבים אליו) */
  assert.ok(/\.nav-greeting\s*\{\s*display\s*:\s*none/.test(html), '.nav-greeting is not hidden');
  /* setNav כותב את הכותרת בכל קריאה, דרך textContent בלבד */
  const sn = html.slice(html.indexOf('function setNav('), html.indexOf('function navTo('));
  assert.ok(sn.includes('screen-title'), 'setNav does not write #screen-title');
  assert.ok(!sn.includes('innerHTML'), 'setNav uses innerHTML');
});

test('צבע המותג: --on-brand ו---fj-ink נקבעים ב-applyBranding, והטקסט הפעיל בסרגל ובבורר לפי --fj-ink', () => {
  /* החישוב עבר ל-AppNav.brandVars (בדיקות ב-app-nav.test.mjs); כאן רק שהדף מחיל את שניהם */
  assert.equal(count('const vars = AppNav.brandVars(b.brand_color);'), 1);
  assert.equal(count("for (const k of ['--orange', '--orange2', '--orange-rgb', '--on-brand', '--orange-light', '--fj-ink'])"), 1);
  assert.ok(/\.fjbar \.tab-btn\.on\{[^}]*color:var\(--fj-ink, var\(--orange\)\)/.test(html));
  assert.ok(/\.fj-seg \.on\{[^}]*color:var\(--fj-ink, var\(--orange\)\)/.test(html));
});

test('באנר מאגר התרגילים: רק בשורש האימונים ובתוכנית (class מ-setNav)', () => {
  const sn = html.slice(html.indexOf('function setNav('), html.indexOf('function navTo('));
  assert.ok(sn.includes("classList.toggle('wk-sub', !!_navSub && _navSub !== 'plan')"));
  assert.equal(count('#tab-workouts.wk-sub > .lib-banner{display:none;}'), 1);
});

test('הודעות שלא נקראו: הסימון נשמר במכשיר לכל משתמש, נכתב בפתיחת הצ\'אט ולא בטעינה', () => {
  assert.equal(count("'fj_chat_seen_' + currentEmail"), 1);
  const lm = html.slice(html.indexOf('async function loadMessages('), html.indexOf('async function loadGroupMessages('));
  assert.ok(lm.length > 0);
  assert.ok(!/_last(Private|Group)Seen\s*=\s*Date\.now\(\)/.test(lm), 'loadMessages marks everything as read again');
  assert.ok(lm.includes('localStorage.getItem(_chatSeenKey())'));
  const sw = html.slice(html.indexOf('function switchChatTab('), html.indexOf('function renderOverlayMsgs('));
  assert.ok(sw.includes('saveChatSeen();'));
  /* מה שנספר כ"לא נקרא" לא השתנה */
  assert.ok(html.includes('const unreadPrv = chatMessages.filter(m => m.sender_email !== currentEmail && new Date(m.created_at).getTime() > _lastPrivateSeen).length;'));
  assert.ok(html.includes('const unreadGrp = groupMessages.filter(m => m.sender_email !== currentEmail && new Date(m.created_at).getTime() > _lastGroupSeen).length;'));
});

test('כרטיס החוב: רק ה-classes של dv-head קובעים אם הוא מוסתר במסך, בלי תמונת מצב של goTrainingPlan', () => {
  for (const fn of ['function goTrainingPlan(', 'function clearWorkoutScope(']) {
    const at = html.indexOf(fn), body = html.slice(at, html.indexOf('\n  }\n', at));
    assert.ok(at > 0, fn);
    assert.ok(!body.includes('debt-card-client'), fn + ' touches the debt card');
  }
});

test('תיקונים קטנים: מסכי משנה, ברכה, צבע, WebView ישן ונגישות', () => {
  /* M6: מסך משנה מסתיר גם ב-class, כך ש-renderer מאוחר לא מחזיר מקטע */
  const sw = html.slice(html.indexOf('function scopeWorkouts('), html.indexOf('function scopeWorkoutsExcept('));
  assert.ok(sw.includes("el.classList.add('fj-out')"));
  /* M7: הכותרת בפונקציה אחת, ונכתבת גם מ-renderLauncher ובחזרה לאפליקציה כשהבית מוצג */
  assert.equal(matches(/function renderScreenTitle\(\)/), 1);
  assert.equal(count("if (_nav === 'home' && document.body.classList.contains('fj-app')) renderScreenTitle();"), 1);
  assert.equal(count("if (document.visibilityState === 'visible' && _nav === 'home' && document.body.classList.contains('fj-app')) renderScreenTitle();"), 1);
  /* M8: "שלום, שם" רק לפני body.fj-app */
  assert.ok(/body:not\(\.fj-app\) \.nav-greeting \{ display: block;/.test(html));
  /* M12: הסף של --fj-ink ב-AppNav */
  assert.ok(navCode.includes("'--fj-ink': needsInk(hex) ? light : null"));
  assert.equal(count('AppNav.luminance(b.brand_color) < 0.1'), 0);
  /* M13: 12 קבוע לפני הערך המחושב, וצד פיזי לפני inset-inline-end */
  assert.ok(/\.fjbar\{\s*position:fixed; z-index:120; bottom:12px;/.test(html));
  assert.equal(count('@supports (bottom:max(0px, 1px)){ .fjbar{bottom:var(--fjbar-gap);} }'), 1);
  const logical = [...html.matchAll(/\{[^{}]*inset-inline-end:[^{}]*\}/g)].map(m => m[0]);
  assert.ok(logical.length >= 2);
  for (const rule of logical) assert.ok(/[;{\s]left:[^;]*;[^{}]*inset-inline-end:/.test(rule), 'no physical fallback before inset-inline-end: ' + rule.slice(0, 80));
  /* M14: aria-pressed בבורר, ושם מסך המשנה לקוראי מסך בלבד */
  assert.equal(count('aria-pressed="false"'), 4);
  assert.ok(html.includes(`b.setAttribute('aria-pressed', on ? 'true' : 'false');`));
  assert.ok(html.includes('<button type="button" onclick="navBack()" aria-describedby="sub-title">'));
  assert.equal(count('<h2 id="sub-title" class="fj-sr"></h2>'), 1);
});

test('צבע המאמן לפני הציור הראשון: סקריפט בראש הדף, אחרי app-nav.js, מהמטמון של הכניסה הקודמת', () => {
  const head = html.slice(0, html.indexOf('</head>'));
  const nav = head.indexOf('<script src="app-nav.js"></script>');
  const m = head.match(/<script id="fj-early-brand">([\s\S]*?)<\/script>/);
  assert.ok(m, 'fj-early-brand missing from head');
  assert.ok(nav > -1 && head.indexOf('id="fj-early-brand"') > nav, 'must run after app-nav.js');

  const run = (ls) => {
    const set = {};
    const meta = { content: '#FF6B00' };
    const ctx = vm.createContext({
      window: {}, localStorage: { getItem: k => (k in ls ? ls[k] : null) },
      document: { documentElement: { style: { setProperty: (k, v) => { set[k] = v; } } },
                  querySelector: () => meta },
    });
    vm.runInContext(navCode, ctx);
    ctx.AppNav = ctx.window.AppNav;
    vm.runInContext(m[1], ctx);
    return { set, meta };
  };
  const KEY = 'sb-luwknflmhvcxgifzxgrk-auth-token';
  const sess = JSON.stringify({ refresh_token: 'r', user: { email: 'a@b.com' } });
  // מטמון של אותו מתאמן → הצבע מוחל, כולל theme-color
  let r = run({ fj_brand_cache: JSON.stringify({ color: '#1E90FF', for: 'a@b.com' }), [KEY]: sess });
  assert.equal(r.set['--orange'], '#1E90FF');
  assert.equal(r.set['--orange-rgb'], '30,144,255');
  assert.equal(r.meta.content, '#1E90FF');
  // מטמון ישן בלי "for" → מוחל (עד הטעינה הבאה)
  r = run({ fj_brand_cache: JSON.stringify({ color: '#1E90FF' }) });
  assert.equal(r.set['--orange'], '#1E90FF');
  // מטמון של משתמש אחר במכשיר → לא מוחל
  r = run({ fj_brand_cache: JSON.stringify({ color: '#1E90FF', for: 'other@b.com' }), [KEY]: sess });
  assert.deepEqual(r.set, {});
  // בלי מטמון, או צבע ברירת מחדל → כלום
  assert.deepEqual(run({}).set, {});
  assert.deepEqual(run({ fj_brand_cache: JSON.stringify({ color: '#FF6B00' }) }).set, {});
});

test('המיתוג נטען מיד אחרי שורת המתאמן, לא בסוף כל הטעינות', () => {
  assert.equal(count('() => loadCoachBranding(client.coach_email),'), 0);
  const call = html.indexOf('loadCoachBranding(client.coach_email)');
  assert.ok(call > -1);
  assert.ok(call < html.indexOf('renderTraining(trainingPlanLocal);'), 'branding must start before the plan renders');
});

test('applyBranding דרך AppNav.brandVars, מאפס כשאין צבע, והמטמון יודע של מי הוא', () => {
  assert.ok(html.includes('AppNav.brandVars(b.brand_color)'));
  assert.ok(html.includes('root.style.removeProperty(k)'));
  assert.match(html, /localStorage\.setItem\('fj_brand_cache', JSON\.stringify\(\{\n\s+for:/);
});
