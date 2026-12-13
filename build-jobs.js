/* build-jobs.js — הבניות של המאמן (תוכנית / תפריט ב-AI) שרצות במקביל: רשימה, פס ומגירה.
 * סקריפט קלאסי, חושף window.BuildJobs. החלק הלוגי בלי DOM, כדי שייטען גם ב-Node (tests/).
 * השרת (ai_builds: start_build / finish_build / resolve_build / my_builds) הוא מקור האמת;
 * כאן רק מה שהדף הזה יודע, בשביל הפס והמגירה. בלי תור ובלי רענון דף.
 */
(function () {
  'use strict';
  const root = typeof window !== 'undefined' ? window : globalThis;

  const KIND = { plan: 'תוכנית', nutrition: 'תפריט' };
  const ERR_START = 'לא הצלחתי להתחיל את הבנייה — נסה שוב';
  // finish_build בלי תשובה (רשת): עוד שני ניסיונות, אחרי ההמתנות האלה. 3 בסך הכל
  const FINISH_RETRY_MS = [500, 1500];

  const busyMsg = (n, premium) =>
    `אתה בונה עכשיו ל-${n} מתאמנים. כשאחת תסתיים אפשר להתחיל עוד אחת.` +
    (premium ? '' : '\nבפרימיום אפשר 5 במקביל.');
  const dupMsg = (name) => `כבר נבנה כאן משהו ל${name} — חכה שיסתיים`;
  const progressText = (kind, name) => `בונה ${KIND[kind] || ''} ל${name}…`;
  // ברשימה נשארות רק בניות שרצות או טיוטות שמחכות לבדיקה
  const live = (j) => j.status === 'running' || j.status === 'ready';

  function create(opts) {
    const rpc = opts.rpc;
    const isPremium = opts.isPremium || (() => false);
    const sleep = opts.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));
    const listeners = new Set();
    let jobs = [];
    let lastLimit = null; // ה-limit האחרון ש-start_build החזיר
    // בניות שיצאו מהרשימה כאן כי נסגרו (סיום, טיוטה שנטענה / נזרקה, נעלמה מהשרת).
    // סגירה בשרת סופית: תמונה של my_builds שיצאה לפני הסגירה לא מחזירה אותן
    const closed = new Set();
    // בניות שה-finish שלהן לא קיבל תשובה: המאמן כבר שמע מה קרה, ולכן כשהן פגות
    // בשרת reconcile לא מחזיר אותן ל"נקטעה כי הדף נסגר"
    const quiet = new Set();

    function nameOf(email) {
      let n = '';
      try { n = opts.nameOf ? opts.nameOf(email) : ''; } catch (e) { /* בלי שם: המייל */ }
      return n || email || '';
    }
    const find = (id) => jobs.find((j) => j.id === id);

    // שורה של my_builds → job. j קיים נשאר אותו אובייקט (המגירה והבנייה מחזיקות אותו)
    function fromRow(r, j) {
      j = j || { id: r.id, clientEmail: r.client_email, kind: r.kind, progress: '',
                 startedAt: new Date(r.started_at), finishedAt: null };
      j.status = r.status;
      j.result = r.result == null ? null : r.result;
      j.note = r.note == null ? null : r.note;
      j.refunded = !!r.refunded;
      if (r.finished_at) j.finishedAt = new Date(r.finished_at); // השעה בפס הטיוטה
      return j;
    }
    // מוציא מהרשימה את מה ש-pred מסמן, וזוכר שנסגרו. מחזיר אם משהו יצא
    function drop(pred) {
      const n = jobs.length;
      jobs = jobs.filter((x) => { if (!pred(x)) return true; closed.add(x.id); return false; });
      return jobs.length !== n;
    }

    function emit() {
      Array.from(listeners).forEach((fn) => {
        try { fn(); } catch (e) { if (typeof console !== 'undefined') console.error('BuildJobs listener', e); }
      });
    }

    // data של השרת, או null בשגיאת רשת / מסד
    async function call(name, args) {
      try {
        const r = await rpc(name, args);
        return r && !r.error ? r.data : null;
      } catch (e) {
        return null;
      }
    }

    function startMsg(d, email, label) {
      switch (d.reason) {
        case 'busy': return busyMsg(d.active != null ? d.active : reg.slots().used, isPremium());
        case 'duplicate': return dupMsg(nameOf(email));
        case 'insufficient': return `אין מספיק טוקנים לבניית ${label}`;
        case 'forbidden': return 'אין לך גישה למתאמן הזה';
        default: return ERR_START;
      }
    }

    const reg = {
      nameOf,
      subscribe(fn) { listeners.add(fn); return () => { listeners.delete(fn); }; },
      list: () => jobs.slice(),
      running: () => jobs.filter((j) => j.status === 'running'),
      forClient: (email) => jobs.filter((j) => j.clientEmail === email),
      isBusy: (email, kind) =>
        jobs.some((j) => j.status === 'running' && j.clientEmail === email && j.kind === kind),
      slots() {
        const used = new Set(reg.running().map((j) => j.clientEmail)).size;
        return { used, limit: lastLimit != null ? lastLimit : (isPremium() ? 5 : 2) };
      },

      async start(clientEmail, kind, label) {
        const d = await call('start_build', { p_client: clientEmail, p_kind: kind, p_label: label });
        if (!d) return { ok: false, reason: 'error', message: ERR_START };
        const limitBefore = reg.slots().limit;
        if (typeof d.limit === 'number') lastLimit = d.limit;
        if (!d.ok) {
          if (reg.slots().limit !== limitBefore) emit(); // הפס מציג את התקרה
          return { ok: false, reason: d.reason, message: startMsg(d, clientEmail, label),
                   limit: d.limit, active: d.active, balance: d.balance };
        }
        // own: הדף הזה התחיל אותה. כל עוד היא רצה — כולל בזמן ש-finish בדרך לשרת —
        // reconcile לא נוגע בה, והדף לא סופר אותה כזרה גם לפני שרשם אותה אצלו
        const job = { id: d.build_id, clientEmail, kind, status: 'running', own: true,
                      progress: progressText(kind, nameOf(clientEmail)), startedAt: new Date(), result: null };
        jobs.push(job);
        emit();
        return { ok: true, job, balance: d.balance, limit: d.limit, active: d.active };
      },

      setProgress(id, text) {
        const j = find(id);
        if (!j) return;
        j.progress = text == null ? '' : String(text);
        emit();
      },

      // outcome: 'ready' | 'applied' | 'failed'. finish_build בטוחה לחזרה, ולכן בלי
      // תשובה (רשת) מנסים שוב: עד 3 ניסיונות, אחרי 0.5 ו-1.5 שניות. עד שיש תשובה
      // הבנייה נשארת רצה ושל הדף (own), ו-reconcile לא נוגע בה.
      // ניסיון חוזר שעונה closed עם הסטטוס שביקשנו: הניסיון הקודם עבר ורק התשובה
      // שלו אבדה — ok. תשובה (גם closed): הבנייה יוצאת מ"רצות" כאן, כדי שלא יישאר
      // בפס ⏳ שאף אחד לא יסגור.
      // בלי תשובה אחרי כל הניסיונות הדף לא יודע מה בשרת: הבנייה יוצאת מהרשימה בלי
      // להיחשב סגורה ובלי טיוטה מקומית, ו-reconcile / load מראים את מה שבשרת (רצה,
      // או טיוטה שבכל זאת נשמרה). מחזירה { ok:false, reason:'error' }
      async finish(id, outcome, result, note) {
        const args = { p_id: id, p_outcome: outcome,
          p_result: result == null ? null : result, p_note: note == null ? null : note };
        let d = null;
        for (let i = 0; !d && i <= FINISH_RETRY_MS.length; i++) {
          if (i) await sleep(FINISH_RETRY_MS[i - 1]);
          d = await call('finish_build', args);
          if (d && i && !d.ok && d.reason === 'closed' && d.status === outcome) d = Object.assign({}, d, { ok: true });
        }
        const j = find(id);
        if (!d) {
          quiet.add(id);
          if (j) { jobs = jobs.filter((x) => x !== j); emit(); }
          return { ok: false, reason: 'error' };
        }
        if (j) {
          j.status = (d && d.status) || outcome;
          if (outcome === 'ready') j.result = result == null ? null : result;
          if (j.status === 'ready') {
            // השרת שומר טיוטה אחת לכל מתאמן וסוג: הישנה יוצאת
            drop((x) => x !== j && x.status === 'ready' && x.clientEmail === j.clientEmail && x.kind === j.kind);
          }
          drop((x) => !live(x));
          emit();
        }
        return d;
      },

      // outcome: 'applied' (נטענה לעורך) | 'discarded' (נזרקה).
      // נכשל (שגיאה, או ok:false אחר): הטיוטה נשארת, בלי onChange, והתשובה חוזרת
      // כדי ש-coach.html יציג טוסט. כבר אין מה לסגור — not_found, או not_ready של
      // טיוטה שכבר נסגרה במקום אחר (נטענה / נזרקה / פגה בלשונית אחרת) — יוצאת,
      // ולמתקשר שתיהן not_found, בלי טוסט שגיאה.
      async resolve(id, outcome) {
        let d = await call('resolve_build', { p_id: id, p_outcome: outcome });
        if (!d) return { ok: false, reason: 'error' };
        if (!d.ok && d.reason === 'not_ready' && d.status && d.status !== 'running') {
          d = Object.assign({}, d, { reason: 'not_found' });
        }
        if (!d.ok && d.reason !== 'not_found') return d;
        closed.add(id);
        if (drop((x) => x.id === id)) emit();
        return d;
      },

      // ממלא את הרשימה מהשרת; מחזיר את הבניות שנקטעו (expired) בשביל טוסט.
      // לקרוא פעם אחת באתחול הדף, לפני שהלשונית הזו מתחילה בנייה: finish / resolve
      // שנגמרים בזמן ההמתנה ל-my_builds לא מטופלים כאן. מטופל רק start שנגמר
      // בזמן ההמתנה (נשאר ברשימה, ראו late).
      async load() {
        const t0 = Date.now();
        const rows = await call('my_builds', {});
        if (!Array.isArray(rows)) return [];
        const mine = new Map(jobs.map((j) => [j.id, j]));
        // בנייה שהדף הזה התחיל נשארת אותו אובייקט (עם ההתקדמות שלה)
        const fresh = rows.map((r) => fromRow(r, mine.get(r.id)));
        // בנייה שהתחילה בזמן שהבקשה הייתה בדרך עוד לא בתמונה של השרת
        const ids = new Set(rows.map((r) => r.id));
        const late = jobs.filter((j) => !ids.has(j.id) && j.status === 'running' && j.startedAt.getTime() >= t0);
        jobs = fresh.filter(live).concat(late);
        emit();
        return fresh.filter((j) => j.status === 'expired');
      },

      // בניות שהדף הזה לא מריץ (לשונית אחרת, מכשיר אחר, או מלפני רענון) מתעדכנות
      // מהשרת, כדי שלא יישארו בפס ⏳ לתמיד: חדשה נכנסת, running שהפכה ל-ready מקבלת
      // את הטיוטה, ומה שכבר לא בשרת (נסגרה, נטענה, נזרקה) יוצאת. בבנייה שהדף מריץ לא
      // נוגעים: own שעוד רצה (מ-start ועד שתשובת finish הגיעה — גם אם השרת כבר סגר
      // אותה עצלות, finish_build מקבל אותה ומסמן אותה כנראתה), או isMine(id). מחזיר את
      // הבניות שנקטעו (expired) שאינן של הדף, לא נסגרו כאן ולא דווחו כבר (quiet), לטוסט
      // כמו load(). אפשר לקרוא שוב ושוב, ובניגוד ל-load() בלי להחליף את הרשימה.
      async reconcile(isMine) {
        const mine = (id) => {
          const j = find(id);
          return !!(j && j.own && j.status === 'running') || !!(isMine && isMine(id));
        };
        const rows = await call('my_builds', {});
        if (!Array.isArray(rows)) return [];
        const ids = new Set(rows.map((r) => r.id));
        const expired = [];
        let changed = false;
        rows.forEach((r) => {
          // closed: הדף כבר יודע שנסגרה (ולרוב כבר אמר משהו) — גם expired לא חוזרת
          if (mine(r.id) || closed.has(r.id)) return;
          const j = find(r.id);
          if (r.status === 'expired') {
            if (!quiet.has(r.id)) expired.push(fromRow(r)); // עותק: הטוסט, לא הרשימה
            if (j) changed = drop((x) => x === j) || changed;
            return;
          }
          if (!live(r)) return;
          if (!j) { jobs.push(fromRow(r)); changed = true; }
          // רק קדימה: running → ready. תמונה ישנה לא מחזירה טיוטה ל"רצה"
          else if (j.status === 'running' && r.status === 'ready') { fromRow(r, j); changed = true; }
        });
        // נעלמה מהשרת = נסגרה. בנייה שהדף התחיל ועוד רצה היא "שלי" ולא יוצאת
        changed = drop((j) => !ids.has(j.id) && !mine(j.id)) || changed;
        if (changed) emit();
        return expired;
      },
    };

    if (opts.onChange) listeners.add(opts.onChange);
    return reg;
  }

  // ── DOM: פס ומגירה. נוגעים ב-document רק כשקוראים לפונקציות ──

  const CSS = `
.bj-bar{position:sticky;top:var(--bj-top,0px);z-index:9997;box-sizing:border-box;min-height:44px;display:flex;align-items:center;gap:8px;overflow-x:auto;white-space:nowrap;scrollbar-width:none;padding:7px 14px;background:rgba(9,9,9,.97);border-bottom:1px solid rgba(255,107,0,.2);cursor:pointer;font-family:'Heebo',sans-serif;font-size:.8rem;color:#fff;-webkit-tap-highlight-color:transparent}
.bj-bar[hidden]{display:none}
.bj-bar::-webkit-scrollbar{display:none}
.bj-count{flex-shrink:0;font-weight:900;color:#FF6B00}
.bj-chip{flex-shrink:0;padding:3px 10px;border-radius:12px;font-weight:700;background:rgba(255,107,0,.1);border:1px solid rgba(255,107,0,.3)}
.bj-chip.bj-ready{background:rgba(60,200,60,.08);border-color:rgba(60,200,60,.3);color:#70dd70}
.bj-ov{position:fixed;inset:0;z-index:9998;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.6)}
.bj-dr{box-sizing:border-box;width:100%;max-width:520px;max-height:70vh;overflow-y:auto;background:#131313;border:1px solid rgba(255,107,0,.2);border-radius:18px 18px 0 0;padding:18px 16px calc(18px + var(--sab,0px));color:#fff;font-family:'Heebo',sans-serif}
@media (min-width:768px){.bj-ov{align-items:stretch;justify-content:flex-start}.bj-dr{max-width:380px;max-height:none;height:100%;border-radius:0;border-width:0 0 0 1px}}
.bj-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;font-size:1rem;font-weight:900}
.bj-x{flex-shrink:0;width:44px;height:44px;border:none;border-radius:50%;background:rgba(255,255,255,.07);color:#888;font-size:1rem;cursor:pointer}
.bj-row{padding:12px;margin-bottom:8px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.07);border-radius:10px}
.bj-top{display:flex;align-items:center;gap:8px;font-size:.92rem}
.bj-kind{padding:2px 8px;border-radius:10px;font-size:.72rem;color:#FF6B00;background:rgba(255,107,0,.1);border:1px solid rgba(255,107,0,.3)}
.bj-prog{margin-top:6px;font-size:.8rem;color:#999}
.bj-prog.bj-ready{color:#70dd70}
.bj-acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.bj-btn{min-height:44px;padding:7px 14px;border-radius:7px;font-family:inherit;font-size:.8rem;font-weight:700;cursor:pointer;background:transparent;border:1px solid rgba(255,255,255,.15);color:#fff}
.bj-btn.bj-main{background:rgba(255,107,0,.15);border-color:#FF6B00;color:#FF6B00}
.bj-btn.bj-del{color:#ff7070;border-color:rgba(255,112,112,.35)}
.bj-btn:disabled{opacity:.5;cursor:default}
.bj-bar:focus-visible,.bj-btn:focus-visible,.bj-x:focus-visible{outline:2px solid #FF6B00;outline-offset:2px}
`;

  function ensureCss() {
    if (document.getElementById('bj-css')) return;
    const st = document.createElement('style');
    st.id = 'bj-css';
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  // שמות הם מידע של משתמשים: רק textContent, אף פעם לא innerHTML
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function button(label, cls, onClick) {
    const b = el('button', 'bj-btn' + (cls ? ' ' + cls : ''), label);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  // פס דביק מתחת לכותרת: "בניות 1/2 · ⏳ דני · ✓ רוני". מוסתר כשאין בניות.
  function mountBar(reg, bar, opts) {
    opts = opts || {};
    ensureCss();
    if (!/(^|\s)bj-bar(\s|$)/.test(bar.className || '')) bar.className = ((bar.className || '') + ' bj-bar').trim();
    bar.setAttribute('role', 'button');
    bar.setAttribute('tabindex', '0');
    bar.setAttribute('aria-haspopup', 'dialog');
    let shown = null;
    function render() {
      const list = reg.list();
      const s = reg.slots();
      const chips = list.map((j) => (j.status === 'ready' ? '✓ ' : '⏳ ') + reg.nameOf(j.clientEmail));
      const next = list.length ? `בניות ${s.used}/${s.limit}\n${chips.join('\n')}` : '';
      // setProgress לא משנה את הפס: לא מחליפים אלמנטים מתחת לאצבע
      if (next === shown) return;
      shown = next;
      bar.hidden = !list.length;
      bar.textContent = '';
      if (!list.length) return;
      bar.appendChild(el('span', 'bj-count', `בניות ${s.used}/${s.limit}`));
      chips.forEach((t) => bar.appendChild(el('span', 'bj-chip' + (t[0] === '✓' ? ' bj-ready' : ''), t)));
    }
    const open = () => { if (opts.onOpen) opts.onOpen(); };
    const onKey = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
    bar.addEventListener('click', open);
    bar.addEventListener('keydown', onKey);
    const off = reg.subscribe(render);
    render();
    return function unmount() {
      off();
      bar.removeEventListener('click', open);
      bar.removeEventListener('keydown', onKey);
      bar.textContent = '';
      bar.hidden = true;
    };
  }

  // אלמנט שאפשר להחזיר אליו פוקוס: במסמך, לא hidden, ותופס מקום על המסך
  const shown = (e) => !!e && typeof e.focus === 'function' && e.isConnected !== false && !e.hidden &&
    (typeof e.getClientRects !== 'function' || e.getClientRects().length > 0);

  // Tab / Shift+Tab בתוך שכבה מודלית (aria-modal): הפוקוס עובר במעגל בין מה שאפשר
  // להגיע אליו בתוכה ולא בורח לדף שמתחת. כל Tab מטופל כאן (preventDefault), כך
  // ששכבה שמתחתיה — המגירה, כשהתצוגה המקדימה פתוחה מעליה — רואה defaultPrevented
  // ולא נוגעת. פוקוס שנמצא מחוץ לשכבה חוזר לתחילתה (או לסופה ב-Shift+Tab)
  const FOCUSABLE = 'button,[href],input,select,textarea,[tabindex]';
  function trapTab(box, e) {
    if (e.key !== 'Tab' || e.defaultPrevented) return;
    e.preventDefault();
    const list = Array.from(box.querySelectorAll(FOCUSABLE))
      .filter((x) => !x.disabled && x.getAttribute('tabindex') !== '-1' && shown(x));
    if (!list.length) return;
    const n = list.length;
    const i = list.indexOf(document.activeElement);
    const next = i < 0 ? (e.shiftKey ? n - 1 : 0) : (i + (e.shiftKey ? n - 1 : 1)) % n;
    list[next].focus({ preventScroll: true });
  }

  // מגירה: גיליון תחתון בטלפון, מגירת צד מ-768px. נסגרת בהקשה בחוץ, ב-✕ וב-Esc,
  // ולבד כשאין יותר בניות להציג. Tab נשאר בתוכה (trapTab). הפוקוס נכנס ל-✕, ובסגירה חוזר ל-opts.returnFocus
  // (הפס) או למה שהיה בפוקוס; אם הוא כבר לא על המסך — ל-opts.fallbackFocus (אלמנט
  // או פונקציה). Esc ששכבה מעליה כבר טיפלה בו (preventDefault, למשל התצוגה
  // המקדימה של opts.onPreview) לא סוגר אותה. מחזירה close.
  let closeOpen = null;
  function openDrawer(reg, opts) {
    opts = opts || {};
    if (closeOpen) closeOpen();
    ensureCss();
    const back = opts.returnFocus || document.activeElement;
    const ov = el('div', 'bj-ov');
    ov.setAttribute('dir', 'rtl');
    const dr = el('div', 'bj-dr');
    dr.setAttribute('role', 'dialog');
    dr.setAttribute('aria-modal', 'true');
    dr.setAttribute('aria-labelledby', 'bj-title');
    const head = el('div', 'bj-head');
    const title = el('span');
    title.id = 'bj-title';
    const x = el('button', 'bj-x', '✕');
    x.type = 'button';
    x.setAttribute('aria-label', 'סגור');
    const body = el('div');
    head.appendChild(title);
    head.appendChild(x);
    dr.appendChild(head);
    dr.appendChild(body);
    ov.appendChild(dr);

    // שורה לכל job.id. בשינוי לא בונים מחדש: מוסיפים / מסירים שורות ומעדכנים טקסט
    // וכפתורים במקום, כדי שפוקוס והקשה באמצע לא יאבדו
    const rows = new Map();
    const discarding = new Set(); // זריקות בדרך לשרת, שורדות כל ציור

    function discard(item) {
      const id = item.job.id;
      if (discarding.has(id)) return;
      discarding.add(id);
      update(item);
      // הצליחה: השורה יוצאת ב-onChange. נכשלה: הכפתור חוזר לעבוד, ו-onDiscardFailed (טוסט)
      reg.resolve(id, 'discarded').then((d) => {
        discarding.delete(id);
        const it = rows.get(id);
        if (it) update(it);
        if (!(d && (d.ok || d.reason === 'not_found')) && opts.onDiscardFailed) opts.onDiscardFailed(item.job, d);
      });
    }

    function makeRow() {
      const item = { root: el('div', 'bj-row'), name: el('b'), prog: el('div', 'bj-prog'),
                     acts: el('div', 'bj-acts'), status: null, extra: [], del: null };
      const top = el('div', 'bj-top');
      item.kind = el('span', 'bj-kind');
      top.appendChild(item.name);
      top.appendChild(item.kind);
      item.root.appendChild(top);
      item.root.appendChild(item.prog);
      item.root.appendChild(item.acts);
      item.acts.appendChild(button('פתח בכרטיס', 'bj-main', () => { close(); if (opts.onOpenCard) opts.onOpenCard(item.job); }));
      return item;
    }

    function setText(e, t) { if (e.textContent !== t) e.textContent = t; }

    function update(item) {
      const job = item.job;
      const ready = job.status === 'ready';
      const name = reg.nameOf(job.clientEmail);
      setText(item.name, name);
      setText(item.kind, KIND[job.kind] || job.kind);
      setText(item.prog, ready ? '✓ מוכנה לבדיקה' : (job.progress || progressText(job.kind, name)));
      item.prog.className = 'bj-prog' + (ready ? ' bj-ready' : '');
      if (item.status !== job.status) { // כפתורים לפי מצב: רק כשהמצב משתנה
        item.status = job.status;
        item.extra.forEach((b) => b.remove());
        item.extra = [];
        item.del = null;
        if (ready && opts.premium && opts.onPreview) item.extra.push(button('הצג', '', () => opts.onPreview(item.job, close)));
        if (ready) item.extra.push(item.del = button('זרוק', 'bj-del', () => discard(item)));
        item.extra.forEach((b) => item.acts.appendChild(b));
      }
      if (item.del) item.del.disabled = discarding.has(job.id);
    }

    function render() {
      const list = reg.list();
      if (!list.length) { close(); return; }
      const s = reg.slots();
      setText(title, `בניות ${s.used}/${s.limit}`);
      const ids = new Set(list.map((j) => j.id));
      rows.forEach((item, id) => { if (!ids.has(id)) { item.root.remove(); rows.delete(id); } });
      list.forEach((job) => {
        let item = rows.get(job.id);
        if (!item) { item = makeRow(); rows.set(job.id, item); body.appendChild(item.root); }
        item.job = job; // load() יכול להחליף את האובייקט
        update(item);
      });
    }

    const onKey = (e) => {
      if (e.key === 'Escape' && !e.defaultPrevented) close();
      else trapTab(dr, e);
    };
    function close() {
      if (closeOpen !== close) return;
      closeOpen = null;
      off();
      document.removeEventListener('keydown', onKey);
      ov.remove();
      // הפס מוסתר כשהרשימה התרוקנה: אז opts.fallbackFocus, ולא body
      const fb = typeof opts.fallbackFocus === 'function' ? opts.fallbackFocus() : opts.fallbackFocus;
      const to = [back, fb].find(shown);
      if (to) to.focus({ preventScroll: true });
    }

    x.addEventListener('click', close);
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
    document.addEventListener('keydown', onKey);
    const off = reg.subscribe(render);
    closeOpen = close;
    document.body.appendChild(ov);
    render();
    if (closeOpen === close) x.focus({ preventScroll: true }); // render סוגר כשאין בניות
    return close;
  }

  root.BuildJobs = { create, mountBar, openDrawer, trapTab };
})();
