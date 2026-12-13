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
    const listeners = new Set();
    let jobs = [];
    let lastLimit = null; // ה-limit האחרון ש-start_build החזיר

    function nameOf(email) {
      let n = '';
      try { n = opts.nameOf ? opts.nameOf(email) : ''; } catch (e) { /* בלי שם: המייל */ }
      return n || email || '';
    }
    const find = (id) => jobs.find((j) => j.id === id);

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
        const job = { id: d.build_id, clientEmail, kind, status: 'running',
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

      // outcome: 'ready' | 'applied' | 'failed'. גם כשהשרת אומר closed או לא עונה,
      // הבנייה יוצאת מ"רצות" כאן, כדי שלא יישאר בפס ⏳ שאף אחד לא יסגור
      async finish(id, outcome, result, note) {
        const d = await call('finish_build', { p_id: id, p_outcome: outcome,
          p_result: result == null ? null : result, p_note: note == null ? null : note });
        const j = find(id);
        if (j) {
          j.status = (d && d.status) || outcome;
          if (outcome === 'ready') j.result = result == null ? null : result;
          if (j.status === 'ready') {
            // השרת שומר טיוטה אחת לכל מתאמן וסוג: הישנה יוצאת
            jobs = jobs.filter((x) => x === j ||
              !(x.status === 'ready' && x.clientEmail === j.clientEmail && x.kind === j.kind));
          }
          jobs = jobs.filter(live);
          emit();
        }
        return d || { ok: false };
      },

      // outcome: 'applied' (נטענה לעורך) | 'discarded' (נזרקה).
      // נכשל (שגיאה, או ok:false שאינו not_found): הטיוטה נשארת, בלי onChange,
      // והתשובה חוזרת כדי ש-coach.html יציג טוסט. not_found = כבר אין מה לסגור, יוצאת.
      async resolve(id, outcome) {
        const d = await call('resolve_build', { p_id: id, p_outcome: outcome });
        if (!d) return { ok: false, reason: 'error' };
        if (!d.ok && d.reason !== 'not_found') return d;
        if (find(id)) {
          jobs = jobs.filter((x) => x.id !== id);
          emit();
        }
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
        const fresh = rows.map((r) => {
          // בנייה שהדף הזה התחיל נשארת אותו אובייקט (עם ההתקדמות שלה)
          const j = mine.get(r.id) || { id: r.id, clientEmail: r.client_email, kind: r.kind,
                                        progress: '', startedAt: new Date(r.started_at) };
          j.status = r.status;
          j.result = r.result == null ? null : r.result;
          j.note = r.note == null ? null : r.note;
          j.refunded = !!r.refunded;
          return j;
        });
        // בנייה שהתחילה בזמן שהבקשה הייתה בדרך עוד לא בתמונה של השרת
        const ids = new Set(rows.map((r) => r.id));
        const late = jobs.filter((j) => !ids.has(j.id) && j.status === 'running' && j.startedAt.getTime() >= t0);
        jobs = fresh.filter(live).concat(late);
        emit();
        return fresh.filter((j) => j.status === 'expired');
      },
    };

    if (opts.onChange) listeners.add(opts.onChange);
    return reg;
  }

  // ── DOM: פס ומגירה. נוגעים ב-document רק כשקוראים לפונקציות ──

  const CSS = `
.bj-bar{position:sticky;top:var(--bj-top,0px);z-index:9997;display:flex;align-items:center;gap:8px;overflow-x:auto;white-space:nowrap;scrollbar-width:none;padding:7px 14px;background:rgba(9,9,9,.97);border-bottom:1px solid rgba(255,107,0,.2);cursor:pointer;font-family:'Heebo',sans-serif;font-size:.8rem;color:#fff;-webkit-tap-highlight-color:transparent}
.bj-bar[hidden]{display:none}
.bj-bar::-webkit-scrollbar{display:none}
.bj-count{flex-shrink:0;font-weight:900;color:#FF6B00}
.bj-chip{flex-shrink:0;padding:3px 10px;border-radius:12px;font-weight:700;background:rgba(255,107,0,.1);border:1px solid rgba(255,107,0,.3)}
.bj-chip.bj-ready{background:rgba(60,200,60,.08);border-color:rgba(60,200,60,.3);color:#70dd70}
.bj-ov{position:fixed;inset:0;z-index:9998;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.6)}
.bj-dr{box-sizing:border-box;width:100%;max-width:520px;max-height:70vh;overflow-y:auto;background:#131313;border:1px solid rgba(255,107,0,.2);border-radius:18px 18px 0 0;padding:18px 16px calc(18px + var(--sab,0px));color:#fff;font-family:'Heebo',sans-serif}
@media (min-width:768px){.bj-ov{align-items:stretch;justify-content:flex-start}.bj-dr{max-width:380px;max-height:none;height:100%;border-radius:0;border-width:0 0 0 1px}}
.bj-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;font-size:1rem;font-weight:900}
.bj-x{width:30px;height:30px;border:none;border-radius:50%;background:rgba(255,255,255,.07);color:#888;font-size:1rem;cursor:pointer}
.bj-row{padding:12px;margin-bottom:8px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.07);border-radius:10px}
.bj-top{display:flex;align-items:center;gap:8px;font-size:.92rem}
.bj-kind{padding:2px 8px;border-radius:10px;font-size:.72rem;color:#FF6B00;background:rgba(255,107,0,.1);border:1px solid rgba(255,107,0,.3)}
.bj-prog{margin-top:6px;font-size:.8rem;color:#999}
.bj-prog.bj-ready{color:#70dd70}
.bj-acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.bj-btn{min-height:36px;padding:7px 14px;border-radius:7px;font-family:inherit;font-size:.8rem;font-weight:700;cursor:pointer;background:transparent;border:1px solid rgba(255,255,255,.15);color:#fff}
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

  // מגירה: גיליון תחתון בטלפון, מגירת צד מ-768px. נסגרת בהקשה בחוץ, ב-✕ וב-Esc,
  // ולבד כשאין יותר בניות להציג. מחזירה close.
  let closeOpen = null;
  function openDrawer(reg, opts) {
    opts = opts || {};
    if (closeOpen) closeOpen();
    ensureCss();
    const ov = el('div', 'bj-ov');
    ov.setAttribute('dir', 'rtl');
    const dr = el('div', 'bj-dr');
    dr.setAttribute('role', 'dialog');
    dr.setAttribute('aria-modal', 'true');
    const head = el('div', 'bj-head');
    const title = el('span');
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
      // הצליחה: השורה יוצאת ב-onChange. נכשלה: הכפתור חוזר לעבוד
      reg.resolve(id, 'discarded').then(() => {
        discarding.delete(id);
        const it = rows.get(id);
        if (it) update(it);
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

    const onKey = (e) => { if (e.key === 'Escape') close(); };
    function close() {
      if (closeOpen !== close) return;
      closeOpen = null;
      off();
      document.removeEventListener('keydown', onKey);
      ov.remove();
    }

    x.addEventListener('click', close);
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
    document.addEventListener('keydown', onKey);
    const off = reg.subscribe(render);
    closeOpen = close;
    document.body.appendChild(ov);
    render();
    return close;
  }

  root.BuildJobs = { create, mountBar, openDrawer };
})();
