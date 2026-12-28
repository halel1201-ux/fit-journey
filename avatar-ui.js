/* ══ 🧍 האווטאר: מסך היצירה והעריכה ══
   נפתח מהפרופיל, מהכרטיס בבית וממפת השרירים (dashboard.html).
   הבחירות עצמן ב-avatar.js והציור ב-avatar-art.js. החלון, הכפתורים
   והמתג הם של מפת השרירים (muscle-map-ui.js).

   open(o):
     look     האווטאר הנוכחי, או ברירת המחדל
     isNew    עוד לא נשמר אווטאר: מתחילים ממסך הפתיחה
     metrics  { weight, height, fat }, למבנה גוף אוטומטי
     byG      לשון זכר או נקבה (המין של המתאמן, לא של הדמות)
     ask      (גוף הבקשה) → Promise של התשובה הגולמית מה-AI
     save     (avatar) → Promise<boolean> */
(function () {
  const V = window.Avatar, CSS = `
.av-stage{ position:relative; width:min(100%,46vh); min-width:250px; margin:0 auto; border-radius:26px; overflow:hidden; background:#04070f; aspect-ratio:1; }
.av-stage canvas{ display:block; width:100%; height:auto; }
.av-stage .mm-fig{ margin:0; cursor:default; padding:0 5%; }
.av-stage .mm-fig canvas{ width:auto; height:100%; max-width:100%; margin:0 auto; }
.av-body{ position:absolute; inset:0; display:flex; align-items:center; justify-content:center; }
.av-body[hidden], .av-stage > canvas[hidden]{ display:none; }
.av-busy{ position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:14px; background:rgba(4,7,15,.72); font-size:15px; font-weight:800; }
.av-busy[hidden]{ display:none; }
.av-busy i{ width:34px; height:34px; border-radius:50%; border:3px solid rgba(255,211,107,.25); border-top-color:#ffd36b; animation:av-spin .9s linear infinite; }
@keyframes av-spin{ to{ transform:rotate(360deg); } }
.av-top{ width:200px; margin:0 auto 12px; }
.av-note{ min-height:20px; margin:12px 4px 0; text-align:center; font-size:13.5px; line-height:1.5; color:#c3cad8; }
.av-note.bad{ color:#ffa04d; }
.av-tabs{ display:flex; gap:6px; margin:12px -16px 0; padding:0 16px 4px; overflow-x:auto; scrollbar-width:none; }
.av-tabs::-webkit-scrollbar{ display:none; }
.av-tabs button{ flex:none; height:38px; padding:0 15px; border-radius:19px; border:1px solid rgba(255,255,255,.12); background:rgba(255,255,255,.05); color:#c3cad8; font:800 14px/1 'Heebo',sans-serif; cursor:pointer; }
.av-tabs button[aria-pressed=true]{ border-color:rgba(255,211,107,.6); background:rgba(255,211,107,.14); color:#ffd36b; }
.av-opts{ display:grid; grid-template-columns:repeat(3,1fr); gap:9px; margin-top:12px; }
.av-opts button{ display:flex; flex-direction:column; align-items:center; justify-content:center; gap:7px; min-height:52px; padding:9px 6px; border-radius:18px; border:1.5px solid rgba(255,255,255,.10); background:rgba(255,255,255,.04); color:#e4e8f0; font:700 13.5px/1.25 'Heebo',sans-serif; cursor:pointer; }
.av-opts button[aria-pressed=true]{ border-color:#ffd36b; background:rgba(255,211,107,.10); color:#fff; }
.av-opts canvas{ width:100%; max-width:104px; aspect-ratio:1; border-radius:13px; background:#04070f; }
.av-opts .dot{ width:38px; height:38px; border-radius:50%; border:1px solid rgba(255,255,255,.22); }
.av-opts .wide{ grid-column:1/-1; flex-direction:row; }
.av-hint{ grid-column:1/-1; margin:2px 4px 0; font-size:12.5px; line-height:1.55; color:#a9b4c8; }
.av-foot{ flex:none; display:flex; gap:10px; padding:10px 16px calc(12px + var(--sab,0px)); border-top:1px solid rgba(255,255,255,.08); background:#07090f; }
.av-foot > *{ flex:1; max-width:255px; } .av-foot{ justify-content:center; }
.av-foot .mm-btn:disabled{ opacity:.5; }
.av-intro{ text-align:center; padding:18px 6px 0; }
.av-intro h3{ margin:0 0 8px; font-size:23px; font-weight:900; line-height:1.25; }
.av-intro p{ margin:0 auto 18px; max-width:340px; font-size:15px; line-height:1.6; color:#c3cad8; }
.av-intro .mm-btn{ display:flex; align-items:center; justify-content:center; width:100%; margin-top:10px; }
.av-intro small{ display:block; margin:16px auto 0; max-width:350px; font-size:12.5px; line-height:1.6; color:#8f99ac; }
@media (prefers-reduced-motion:reduce){ .av-busy i{ animation-duration:2.4s; } }`;
  function css() {
    window.MuscleUI.css();
    if (document.getElementById('av-css')) return;
    const s = document.createElement('style'); s.id = 'av-css'; s.textContent = CSS; document.head.appendChild(s);
  }

  /* התמונה מוקטנת במכשיר לפני שהיא נשלחת: מספיק לקריאת המראה, ומהיר ברשת סלולרית */
  function shrink(file, max) {
    return new Promise((ok, bad) => {
      const im = new Image(), url = URL.createObjectURL(file);
      im.onload = () => {
        const s = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(im.width * s)); c.height = Math.max(1, Math.round(im.height * s));
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
        ok(c.toDataURL('image/jpeg', 0.85).split(',')[1]);
      };
      im.onerror = () => { URL.revokeObjectURL(url); bad(new Error('selfie')); };
      im.src = url;
    });
  }
  const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), ms))]);

  function open(o) {
    css(); close();
    const byG = o.byG || (m => m), start = V.clean(o.look, o.look && o.look.sex);
    let a = { ...start }, tab = 'hair', side = 'face', busy = false, shot = 0;
    const ov = document.createElement('div');
    ov.className = 'mm-open'; ov.id = 'av-screen';
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'האווטאר שלי');
    ov.innerHTML = `<div class="mm-hdr"><h2>האווטאר שלי</h2><button type="button" class="mm-x" aria-label="סגירה">✕</button></div>
      <div class="mm-body"><div class="mm-in">
        <div class="mm-seg av-top" data-edit><button type="button" data-side="face">פנים</button><button type="button" data-side="body">גוף</button></div>
        <div class="av-stage"><canvas data-face role="img" aria-label="הפנים של האווטאר"></canvas><div class="av-body" data-body hidden></div><div class="av-busy" hidden role="status"><i></i><span>${byG('קורא', 'קוראת')} את התמונה...</span></div></div>
        <div class="av-intro" data-intro><h3>שהדמות תיראה כמוך</h3>
          <p>סלפי אחד, והאווטאר מקבל את גוון העור, השיער${a.sex === 'm' ? ', הזקן' : ''} והמשקפיים שלך. אחר כך אפשר לשנות הכול.</p>
          <button type="button" class="mm-btn" data-selfie>${byG('העלה סלפי', 'העלי סלפי')}</button>
          <button type="button" class="mm-btn sec" data-manual>בחירה ידנית</button>
          <p class="av-note" data-note></p>
          <small>התמונה נשלחת פעם אחת לשירות AI שקורא ממנה את המראה. היא לא נשמרת באפליקציה, והמאמן רואה רק את האווטאר.</small></div>
        <div data-edit><p class="av-note" data-note></p><div class="av-tabs" role="group" aria-label="מה לשנות"></div><div class="av-opts"></div></div>
      </div></div>
      <div class="av-foot" data-edit><button type="button" class="mm-btn" data-save>שמירה</button><button type="button" class="mm-btn sec" data-selfie>סלפי</button></div>
      <input type="file" accept="image/*" hidden>`;
    document.body.appendChild(ov);
    const keep = document.body.style.overflow; document.body.style.overflow = 'hidden'; document.body.classList.add('mm-on');
    const q = s => ov.querySelector(s), all = s => ov.querySelectorAll(s), face = q('[data-face]'), bodyEl = q('[data-body]'), file = q('input[type=file]');
    const note = (t, bad) => all('[data-note]').forEach(n => { n.textContent = t || ''; n.classList.toggle('bad', !!bad); });
    const dirty = () => V.key(a) !== V.key(start) || a.auto !== start.auto;

    function editing(on) {
      all('[data-edit]').forEach(e => { e.style.display = on ? '' : 'none'; }); q('[data-intro]').style.display = on ? 'none' : '';
      if (on) { tabs(); opts(); }
    }
    /* הבמה: דיוקן, או כל הגוף מלפנים ומאחור */
    let fig = null, drawn = false;
    function stage() {
      all('[data-side]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.side === side)));
      face.hidden = side !== 'face'; bodyEl.hidden = side !== 'body';
      if (side === 'face') window.AvatarArt.portrait(face, a, { width: 720 }).then(ok => { if (ok) drawn = true; else if (!drawn && ok === null) note('התמונות לא נטענו. כדאי לבדוק את החיבור ולנסות שוב.', true); });
      else {
        const el = document.createElement('div'); fig = window.MuscleUI.figure(el, { look: a, once: true, alt: 'האווטאר מלפנים ומאחור' });
        const me = fig; me.set({}).then(ok => { if (me === fig && ok) bodyEl.replaceChildren(el); else if (ok === false) note('התמונות לא נטענו. כדאי לבדוק את החיבור ולנסות שוב.', true); });
      }
    }
    const auto = () => V.buildFor({ ...(o.metrics || {}), sex: a.sex });
    const TABS = () => [['hair', 'שיער'], ['haircol', 'צבע שיער'], ['skin', 'עור']].concat(a.sex === 'm' ? [['beard', 'זקן']] : [], [['eyes', 'עיניים'], ['face', 'צורת פנים'], ['glasses', 'משקפיים'], ['build', 'מבנה גוף']]);
    const LIST = { hair: () => V.HAIR[a.sex], haircol: () => V.HAIRCOL, skin: () => V.SKIN, beard: () => V.BEARD, eyes: () => V.EYES, face: () => V.FACE, glasses: () => V.GLASSES, build: () => V.BUILD };
    const PICS = { hair: 1, beard: 1, face: 1, glasses: 1 };
    const as = (k, v) => ({ ...a, [k]: k === 'glasses' ? v === 'yes' : v });
    function tabs() {
      if (!TABS().some(t => t[0] === tab)) tab = 'hair';
      q('.av-tabs').innerHTML = TABS().map(t => `<button type="button" data-tab="${t[0]}" aria-pressed="${t[0] === tab}">${t[1]}</button>`).join('');
    }
    function opts() {
      const box = q('.av-opts'), k = tab, on = v => (k === 'glasses' ? (a.glasses ? 'yes' : 'no') === v : k === 'build' ? !a.auto && a.build === v : a[k] === v), b = auto();
      const name = id => V.BUILD.find(x => x[0] === id)[1];
      box.innerHTML = (k === 'build' ? (b
        ? `<button type="button" class="wide" data-auto aria-pressed="${a.auto}">לפי המשקל והגובה שלי: ${name(b)}</button>` : '') : '')
        + LIST[k]().map(x => `<button type="button" data-v="${x[0]}" aria-pressed="${on(x[0])}">${PICS[k] ? `<canvas data-pic="${x[0]}" aria-hidden="true"></canvas>` : x[2] ? `<span class="dot" style="background:${x[2]}"></span>` : ''}${x[1]}</button>`).join('')
        + (k === 'build' ? `<p class="av-hint">${b ? 'בבחירה הראשונה הגוף מתעדכן לבד כשהמשקל משתנה.' : 'כדי שהגוף יתעדכן לבד, צריך משקל וגובה ב"הפרטים שלי".'}</p>
          <div class="mm-seg" style="grid-column:1/-1" role="group" aria-label="הדמות">${V.SEX.map(x => `<button type="button" data-sex="${x[0]}" aria-pressed="${a.sex === x[0]}">${x[1]}</button>`).join('')}</div>` : '');
      /* תמונה קטנה לכל אפשרות, על הדמות עצמה. אחת אחרי השנייה, כדי שהלחיצות יישארו חלקות */
      const seq = opts.n = (opts.n || 0) + 1, pics = [...box.querySelectorAll('[data-pic]')];
      (async () => { for (const c of pics) { if (seq !== opts.n || !ov.isConnected) return; await window.AvatarArt.portrait(c, as(k, c.dataset.pic), { close: true, width: 208 }); await new Promise(r => setTimeout(r)); } })();
    }
    function set(next) {
      a = V.clean(next, next.sex); const s = tab === 'build' ? 'body' : side; side = s;
      note(''); stage();
      q('.av-opts').querySelectorAll('[data-v]').forEach(b => b.setAttribute('aria-pressed', String(tab === 'glasses' ? (a.glasses ? 'yes' : 'no') === b.dataset.v : tab === 'build' ? !a.auto && a.build === b.dataset.v : a[tab] === b.dataset.v)));
      const au = q('[data-auto]'); if (au) au.setAttribute('aria-pressed', String(a.auto));
    }

    async function read(f) {
      if (busy || !f) return;
      const me = ++shot; busy = true; side = 'face'; stage(); q('.av-busy').hidden = false; note(''); all('[data-save],[data-selfie],[data-manual]').forEach(b => { b.disabled = true; });
      let r = null, net = false;
      try { r = V.parse(await within(shrink(f, 768).then(b64 => o.ask(V.request(b64, a.sex))), 45000), a); } catch (e) { net = true; }
      if (me !== shot || !ov.isConnected) return;
      busy = false; q('.av-busy').hidden = true; all('[data-save],[data-selfie],[data-manual]').forEach(b => { b.disabled = false; });
      if (!r || !r.ok) { note(net ? 'הקריאה לא הצליחה. אפשר לנסות שוב, או לבחור ידנית.' : 'לא זוהו פנים ברורות בתמונה. עדיף סלפי מלפנים ובאור טוב, ואפשר גם לבחור ידנית.', true); return; }
      a = r.avatar; const b = auto(); if (b && !o.isNew) { if (a.auto) a.build = b; } else if (b) { a.auto = true; a.build = b; }
      editing(true); stage(); note('זה מה שיצא מהתמונה. אפשר לשנות כל דבר כאן למטה.');
    }
    async function save() {
      if (busy) return; busy = true;
      const b = q('[data-save]'), t = b.textContent; b.disabled = true; b.textContent = 'שומר...';
      let ok = false; try { ok = await o.save({ ...a }); } catch (e) { ok = false; }
      if (!ov.isConnected) return;
      busy = false; b.disabled = false; b.textContent = t;
      if (ok) close(); else note('השמירה לא הצליחה. כדאי לבדוק את החיבור ולנסות שוב.', true);
    }
    function leave() { if (q('[data-intro]').style.display === 'none' && dirty() && !confirm('לצאת בלי לשמור את האווטאר?')) return; close(); }

    file.addEventListener('change', () => { const f = file.files && file.files[0]; file.value = ''; read(f); });
    ov.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      if (b.matches('.mm-x')) return leave();
      if (b.dataset.selfie !== undefined) return file.click();
      if (b.dataset.manual !== undefined) { const x = auto(); if (x && o.isNew) { a.auto = true; a.build = x; } editing(true); return stage(); }
      if (b.dataset.save !== undefined) return save();
      if (busy) return;
      if (b.dataset.side) { side = b.dataset.side; return stage(); }
      if (b.dataset.tab) { tab = b.dataset.tab; side = tab === 'build' ? 'body' : 'face'; tabs(); opts(); stage(); return b.scrollIntoView ? q(`[data-tab=${tab}]`).scrollIntoView({ inline: 'center', block: 'nearest' }) : undefined; }
      if (b.dataset.auto !== undefined) return set({ ...a, auto: true, build: auto() });
      if (b.dataset.sex) { if (b.dataset.sex === a.sex) return; const n = V.clean({ ...a, sex: b.dataset.sex, hair: null, beard: null }, b.dataset.sex); a = n; if (a.auto) a.build = auto() || a.build; tabs(); opts(); return stage(); }
      if (b.dataset.v) return set(tab === 'build' ? { ...a, build: b.dataset.v, auto: false } : as(tab, b.dataset.v));
    });
    const key = e => { if (e.key === 'Escape') leave(); };
    document.addEventListener('keydown', key);
    ov._done = () => { document.removeEventListener('keydown', key); document.body.style.overflow = keep; document.body.classList.remove('mm-on'); };
    editing(!o.isNew); stage();
    q('.mm-x').focus({ preventScroll: true });
  }
  function close() { const ov = document.getElementById('av-screen'); if (ov) { ov._done(); ov.remove(); } }

  window.AvatarUI = Object.freeze({ open, close });
})();
