/* ══ 💊 תוספים: המסכים ══
   הכרטיס בבית, המסך המלא, הטופס, הכרטיס אצל המאמן ולשונית הקיר. החישוב
   ב-supplements.js. כאן אין גישה למסד: הדפים מעבירים רשימה, סימונים ופעולות.

   הצבעים: הכול מ---orange-rgb ו---orange-light, שמחושבים מצבע המאמן
   (AppNav.brandVars). בלי צבע מאמן: הכתום והזהב. גם התמונות נצבעות (pics). */
(function () {
  const S = window.Supp;
  const h = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg>';
  const CSS = `
.sp{ --sp-a:var(--fj-ink,rgb(var(--orange-rgb,255,107,0))); --sp-l:var(--orange-light,#ffd36b); --sp-on:var(--on-brand,#fff); font-family:'Heebo',sans-serif; color:#fff; }
.sp canvas[data-k]{ display:block; width:74px; height:74px; opacity:0; transition:filter .35s,opacity .25s; } .sp canvas[data-k].ok{ opacity:1; }
.sp button{ font-family:inherit; -webkit-tap-highlight-color:transparent; }
.sp-card{ padding:15px 12px 12px; margin-bottom:12px; border-radius:26px; border:1px solid rgba(var(--orange-rgb,255,107,0),.30); background:linear-gradient(180deg,rgba(var(--orange-rgb,255,107,0),.07),rgba(var(--orange-rgb,255,107,0),.02) 60%),#0b0b0d; }
.sp-top{ display:flex; align-items:baseline; justify-content:space-between; gap:10px; width:100%; padding:2px 6px 11px; border:0; background:none; color:#fff; cursor:pointer; text-align:start; }
.sp-top > b{ font-size:15px; font-weight:900; } .sp-top > span{ font-size:12.5px; font-weight:700; color:#b4b6bd; white-space:nowrap; } .sp-top > span b{ font-size:15px; font-weight:900; color:var(--sp-l); }
.sp-g{ display:grid; grid-template-columns:repeat(6,1fr); gap:8px; }
.sp-i{ position:relative; min-width:0; display:flex; flex-direction:column; align-items:center; padding:28px 5px 11px; border-radius:19px; border:1px solid rgba(255,255,255,.09); background:rgba(255,255,255,.035); color:#fff; text-align:center; cursor:pointer; transition:transform .12s,border-color .3s,background-color .3s; }
.sp-i:active{ transform:scale(.97); } .sp-i.w{ padding-top:10px; } .sp-i.w canvas[data-k]{ width:86px; height:86px; }
.sp-i canvas[data-k]{ filter:grayscale(.75) brightness(.55); } .sp-i.on canvas[data-k]{ filter:none; }
.sp-i strong{ max-width:100%; margin-top:7px; font-size:14px; font-weight:900; line-height:1.2; overflow-wrap:anywhere; } .sp-i small{ margin-top:2px; font-size:12px; font-weight:600; line-height:1.3; color:#b4b6bd; overflow-wrap:anywhere; } .sp-i em{ margin-top:auto; padding-top:5px; font-style:normal; font-size:12px; font-weight:800; color:#d6d7db; }
.sp-i.on{ border-color:var(--fj-ink,rgba(var(--orange-rgb,255,107,0),.75)); background:radial-gradient(90% 62% at 50% 34%,rgba(var(--orange-rgb,255,107,0),.30),rgba(var(--orange-rgb,255,107,0),.07) 80%); } .sp-i.on em{ color:var(--sp-l); }
.sp-ck{ position:absolute; top:9px; inset-inline-start:9px; width:24px; height:24px; border-radius:50%; border:2px solid rgba(255,255,255,.32); display:grid; place-items:center; } .sp-ck svg{ width:14px; height:14px; fill:none; stroke:var(--sp-on); stroke-width:3.4; stroke-linecap:round; stroke-linejoin:round; opacity:0; }
.sp-i.on .sp-ck{ border-color:transparent; background:var(--sp-a); } .sp-i.on .sp-ck svg{ opacity:1; }
.sp-i.pop canvas[data-k]{ animation:sp-pop .45s cubic-bezier(.2,1.6,.4,1); } @keyframes sp-pop{ 0%{ transform:scale(.86); } 60%{ transform:scale(1.09); } 100%{ transform:none; } }
.sp-all{ margin:11px 0 1px; text-align:center; font-size:14px; font-weight:800; color:var(--sp-l); } .sp-none{ padding:4px 6px 8px; font-size:13.5px; color:#b4b6bd; }
.sp-open{ position:fixed; inset:0; z-index:3400; display:flex; flex-direction:column; background:#08080a; }
.sp-hdr{ flex:none; display:flex; align-items:center; justify-content:space-between; gap:10px; padding:calc(12px + var(--sat,0px)) 16px 10px; } .sp-hdr h2{ margin:0; font-size:19px; font-weight:900; }
.sp-x{ flex:none; width:40px; height:40px; border-radius:50%; border:1px solid rgba(255,255,255,.14); background:rgba(255,255,255,.07); color:#fff; font-size:16px; cursor:pointer; }
.sp-body{ flex:1; min-height:0; overflow-y:auto; overscroll-behavior:contain; -webkit-overflow-scrolling:touch; padding:0 16px calc(28px + var(--sab,0px)); } .sp-in{ max-width:520px; margin:0 auto; }
.sp-rem{ display:flex; align-items:center; justify-content:space-between; gap:12px; width:100%; padding:14px 16px; margin:2px 0 12px; border-radius:20px; border:1px solid rgba(255,255,255,.085); background:rgba(255,255,255,.045); color:#fff; text-align:start; cursor:pointer; } .sp-rem b{ display:block; font-size:15px; font-weight:800; } .sp-rem span span{ display:block; margin-top:1px; font-size:12.5px; color:#b4b6bd; }
.sp-sw{ flex:none; position:relative; width:46px; height:27px; border-radius:20px; background:rgba(255,255,255,.18); transition:background-color .2s; } .sp-sw::after{ content:''; position:absolute; top:3px; right:3px; width:21px; height:21px; border-radius:50%; background:#fff; transition:transform .2s; box-shadow:0 1px 3px rgba(0,0,0,.4); }
.sp-rem[aria-checked=true] .sp-sw{ background:var(--sp-a); } .sp-rem[aria-checked=true] .sp-sw::after{ transform:translateX(-19px); }
.sp-row{ padding:14px; margin-bottom:10px; border-radius:22px; border:1px solid rgba(255,255,255,.085); background:rgba(255,255,255,.035); } .sp-row.on{ border-color:var(--fj-ink,rgba(var(--orange-rgb,255,107,0),.50)); background:radial-gradient(60% 120% at 88% 30%,rgba(var(--orange-rgb,255,107,0),.20),rgba(var(--orange-rgb,255,107,0),.03) 80%); }
.sp-h{ display:grid; grid-template-columns:66px minmax(0,1fr) auto; gap:12px; align-items:center; } .sp-h canvas[data-k]{ width:66px; height:66px; } .sp-h b{ display:block; font-size:17px; font-weight:900; overflow-wrap:anywhere; } .sp-h div > span{ display:block; margin-top:1px; font-size:13.5px; line-height:1.4; color:#c6c8ce; overflow-wrap:anywhere; }
.sp-st{ text-align:center; } .sp-h .sp-st b{ font-size:22px; line-height:1; color:var(--sp-l); } .sp-h .sp-st span{ font-size:11.5px; color:#b4b6bd; }
.sp-note{ margin:10px 0 0; font-size:13.5px; line-height:1.5; color:#e2e3e7; overflow-wrap:anywhere; }
.sp-wk{ display:grid; grid-template-columns:repeat(7,1fr); gap:6px; margin-top:10px; } .sp-wk > *{ min-height:34px; padding:6px 0 0; border:0; background:none; font-size:11.5px; font-weight:700; color:#8f939b; text-align:center; } .sp-wk > *::before{ content:''; display:block; height:8px; margin-bottom:5px; border-radius:5px; background:rgba(255,255,255,.11); } .sp-wk button{ cursor:pointer; } .sp-wk .y::before{ background:linear-gradient(270deg,var(--sp-a),var(--sp-l)); } .sp-wk .t{ color:#fff; } .sp-wk .z::before{ height:6px; margin-top:2px; border-radius:0; border-top:2px dotted rgba(255,255,255,.2); background:none; }
.sp-sec{ margin:18px 4px 10px; font-size:15px; font-weight:900; } .sp-hint, .sp-med{ margin:0 4px 10px; font-size:12.5px; line-height:1.55; color:#9a9ea6; }
.sp-acts{ display:flex; gap:8px; margin-top:12px; } .sp-b{ min-height:40px; padding:9px 16px; border-radius:13px; border:1px solid rgba(255,255,255,.15); background:rgba(255,255,255,.06); color:#fff; font-size:14px; font-weight:800; cursor:pointer; } .sp-b.p{ border-color:transparent; background:var(--sp-a); color:var(--sp-on); } .sp-b.d{ color:#f87171; border-color:rgba(248,113,113,.35); background:none; } .sp-b:disabled{ opacity:.5; } .sp-b[hidden]{ display:none; }
.sp-add{ width:100%; min-height:48px; margin-bottom:12px; font-size:15px; }
.sp-f{ padding:15px; margin-bottom:12px; border-radius:20px; border:1px solid rgba(var(--orange-rgb,255,107,0),.42); background:rgba(var(--orange-rgb,255,107,0),.06); } .sp-f h3{ margin:0 0 10px; font-size:16px; font-weight:900; }
.sp-k{ display:grid; grid-template-columns:repeat(auto-fit,minmax(66px,1fr)); gap:8px; margin-bottom:13px; } .sp-k button{ padding:8px 3px 9px; border-radius:14px; border:1px solid rgba(255,255,255,.11); background:rgba(255,255,255,.03); color:#fff; font-size:13px; font-weight:800; cursor:pointer; } .sp-k canvas[data-k]{ width:54px; height:54px; margin:0 auto 4px; } .sp-k [aria-pressed=true]{ border-color:var(--sp-l); background:rgba(var(--orange-rgb,255,107,0),.20); color:var(--sp-l); }
.sp-r{ display:grid; grid-template-columns:repeat(auto-fit,minmax(128px,1fr)); gap:0 11px; } .sp-f label{ display:block; min-width:0; margin-bottom:11px; font-size:12.5px; font-weight:700; color:#b4b6bd; } .sp-f input, .sp-f select{ display:block; width:100%; min-width:0; height:44px; margin-top:5px; padding:0 12px; border-radius:11px; border:1px solid rgba(255,255,255,.14); background:#17181b; color:#fff; font:600 16px/1.2 'Heebo',sans-serif; color-scheme:dark; } .sp-f input:focus, .sp-f select:focus{ outline:2px solid var(--sp-l); outline-offset:1px; } .sp-f input[aria-invalid=true]{ border-color:#f87171; }
.sp-d{ display:flex; gap:6px; margin:5px 0 12px; } .sp-d button{ flex:1; max-width:52px; height:40px; border-radius:11px; border:1px solid rgba(255,255,255,.14); background:none; color:#b4b6bd; font-size:14px; font-weight:800; cursor:pointer; } .sp-d [aria-pressed=true]{ border-color:transparent; background:var(--sp-a); color:var(--sp-on); }
.sp-lb{ font-size:12.5px; font-weight:700; color:#b4b6bd; } .sp-err{ margin:0 0 10px; font-size:13px; font-weight:700; color:#fca5a5; } .sp-err:empty{ display:none; }
.sp button:focus-visible{ outline:2px solid var(--sp-l); outline-offset:2px; }
.sp-c{ display:grid; grid-template-columns:58px minmax(0,1fr) auto 84px auto; gap:14px; align-items:center; padding:10px 14px; margin-bottom:8px; border-radius:16px; border:1px solid rgba(255,255,255,.09); background:rgba(255,255,255,.03); } .sp-c canvas[data-k]{ width:58px; height:58px; } .sp-c b{ display:block; font-size:15.5px; font-weight:900; overflow-wrap:anywhere; } .sp-c div > span{ display:block; font-size:13px; line-height:1.4; color:#a8abb3; overflow-wrap:anywhere; }
.sp-q{ display:flex; gap:4px; } .sp-q i{ width:22px; height:22px; border-radius:7px; background:rgba(255,255,255,.10); display:grid; place-items:center; font-style:normal; font-size:11px; font-weight:800; color:#8f939b; } .sp-q .y{ background:var(--sp-a); color:var(--sp-on); } .sp-q .n{ background:none; box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.25); } .sp-q .z{ background:none; color:#55585f; }
.sp-p{ font-size:13.5px; font-weight:800; color:var(--sp-l); white-space:nowrap; } .sp-p.lo{ color:#ffa04d; } .sp-ed{ display:flex; gap:6px; } .sp-ed button{ width:36px; height:36px; border-radius:10px; border:1px solid rgba(255,255,255,.14); background:rgba(255,255,255,.05); color:#ccc; font-size:14px; cursor:pointer; }
.sp-fil{ display:flex; flex-wrap:wrap; gap:6px; margin-bottom:12px; } .sp-fil button{ height:34px; padding:0 13px; border-radius:99px; border:1px solid rgba(255,255,255,.14); background:rgba(255,255,255,.05); color:#c6c8ce; font-size:13px; font-weight:700; cursor:pointer; } .sp-fil [aria-pressed=true]{ background:#fff; border-color:#fff; color:#0a0d14; }
.sp-w{ display:grid; grid-template-columns:52px minmax(0,1fr) 230px 62px 132px; gap:16px; align-items:center; padding:9px 16px; margin-bottom:8px; border-radius:18px; border:1px solid rgba(255,255,255,.09); background:rgba(255,255,255,.03); } .sp-w.forgot{ border-color:rgba(255,140,40,.60); } .sp-w > canvas{ width:52px; height:52px; border-radius:50%; background:#04070f; } .sp-w strong{ display:block; font-size:16px; font-weight:900; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; } .sp-w small{ font-size:13px; color:#a8abb3; } .sp-w.forgot small{ color:#ffa04d; font-weight:700; }
.sp-im{ display:flex; flex-wrap:wrap; gap:5px; } .sp-im canvas[data-k]{ width:38px; height:38px; } .sp-im canvas[data-k].off{ filter:grayscale(1) brightness(.42); } .sp-w .sp-p{ text-align:center; } .sp-w .sp-p i{ display:block; font-style:normal; font-size:11px; font-weight:600; color:#8f939b; } .sp-w .sp-b{ min-height:36px; padding:6px 10px; font-size:13px; }
.sp-ord{ display:block; width:100%; min-height:46px; margin-top:11px; border-color:rgba(var(--orange-rgb,255,107,0),.55); background:rgba(var(--orange-rgb,255,107,0),.12); color:var(--sp-l); font-size:14.5px; }
.sp-o{ cursor:pointer; } .sp-qt{ display:flex; align-items:center; gap:4px; } .sp-h .sp-qt b{ min-width:24px; text-align:center; font-size:18px; } .sp-qt button{ width:42px; height:42px; border-radius:50%; border:1px solid rgba(255,255,255,.18); background:rgba(255,255,255,.07); color:#fff; font-size:21px; font-weight:800; line-height:1; cursor:pointer; } .sp-qt button:disabled{ opacity:.35; }
.sp-msg{ margin:4px 0 14px; padding:13px 15px; border-radius:18px; background:rgba(255,255,255,.07); color:#e8e9ec; font-size:14px; line-height:1.6; white-space:pre-line; overflow-wrap:anywhere; } .sp-msg:empty{ display:none; }
.sp-ok{ padding:46px 10px 20px; text-align:center; } .sp-ok i{ display:grid; place-items:center; width:74px; height:74px; margin:0 auto 16px; border-radius:50%; background:var(--sp-a); } .sp-ok svg{ width:40px; height:40px; fill:none; stroke:var(--sp-on); stroke-width:3; stroke-linecap:round; stroke-linejoin:round; } .sp-ok b{ display:block; font-size:22px; font-weight:900; } .sp-ok p{ margin:8px auto 22px; max-width:330px; font-size:14.5px; line-height:1.6; color:#c6c8ce; overflow-wrap:anywhere; }
.sp-last{ display:flex; align-items:center; gap:12px; padding:11px 14px; margin-bottom:10px; border-radius:16px; border:1px solid rgba(var(--orange-rgb,255,107,0),.50); background:rgba(var(--orange-rgb,255,107,0),.10); } .sp-last div{ flex:1; min-width:0; } .sp-last b{ display:block; font-size:14px; font-weight:900; } .sp-last span{ font-size:13.5px; line-height:1.45; color:#d6d7db; overflow-wrap:anywhere; }
@media (max-width:760px){
  .sp-c{ grid-template-columns:52px minmax(0,1fr) auto; gap:8px 12px; } .sp-c canvas[data-k]{ width:52px; height:52px; } .sp-c .sp-q{ grid-column:1 / 3; grid-row:2; } .sp-c .sp-p{ grid-column:3; grid-row:2; text-align:end; } .sp-c .sp-ed{ grid-column:3; grid-row:1; }
  .sp-w{ grid-template-columns:48px minmax(0,1fr) auto; gap:8px 12px; padding:11px 12px; } .sp-w > canvas{ width:48px; height:48px; } .sp-w .sp-im{ grid-column:1 / 3; grid-row:2; } .sp-w .sp-p{ grid-column:3; grid-row:1; } .sp-w .sp-b{ grid-column:3; grid-row:2; }
}
@media (prefers-reduced-motion:reduce){ .sp *, .sp *::before, .sp *::after{ animation:none !important; transition:none !important; } }`;
  function css() { if (document.getElementById('sp-css')) return; const s = document.createElement('style'); s.id = 'sp-css'; s.textContent = CSS; document.head.appendChild(s); }

  /* ── התמונות ── כל קובץ נטען פעם אחת, ונצבע פעם אחת לכל צבע */
  const files = new Map(), painted = new Map();
  function file(name) {
    if (!files.has(name)) files.set(name, new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { files.delete(name); no(new Error('img ' + name)); }; i.src = 'img/supp/' + name + '.webp'; }));
    return files.get(name);
  }
  function picture(el, id, fj) {
    const cs = getComputedStyle(el), rgb = cs.getPropertyValue('--orange-rgb').trim(), light = cs.getPropertyValue('--orange-light').trim(), name = S.picFile(id, fj), key = [name, rgb, light].join('|');
    if (!painted.has(key)) {
      const p = file(name).then(img => {
        const w = img.naturalWidth, H = img.naturalHeight, c = document.createElement('canvas'); c.width = w; c.height = H;
        const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
        const d = x.getImageData(0, 0, w, H), col = S.colors(rgb, light); S.tint(d.data, w, H, col.brand, col.trim);
        const out = document.createElement('canvas'); out.width = w >> 1; out.height = H; out.getContext('2d').putImageData(d, 0, 0);
        return out;
      });
      p.catch(() => painted.delete(key));
      painted.set(key, p);
    }
    return painted.get(key);
  }
  const pic = (id, cls) => `<canvas data-k="${h(id)}" width="1" height="1" aria-hidden="true"${cls ? ` class="${cls}"` : ''}></canvas>`;
  function pics(root, fj) {
    root.querySelectorAll('canvas[data-k]').forEach(c => picture(c, c.dataset.k, fj).then(src => {
      c.width = src.width; c.height = src.height; c.getContext('2d').drawImage(src, 0, 0); c.classList.add('ok');
    }).catch(() => {}));
  }

  const orderBtn = o => o.onOrder ? `<button type="button" class="sp-b sp-ord" data-order>${o.orderText || 'הזמנת תוספים מהמאמן'}</button>` : '';
  const streakText = n => n <= 1 ? 'נלקח היום' : `${n} ימים ברצף`;
  const meta = s => [s.dose, s.timing, S.hhmm(s.remind_at), S.daysText(s)].filter(Boolean).map(h).join(', ');

  /* ══ הכרטיס בבית ══ נקרא מ-renderLauncher, שרץ הרבה: כשרק סימון השתנה מעדכנים במקום,
     כדי שהמעבר מכהה לצבע ייראה.
     o: { list, map, today, fj, onTick(s, on), onOpen, onOrder: ריק כשאין ממי להזמין, orderText: כיתוב אחר לכפתור } */
  function homeCard(el, o) {
    if (!el) return;
    const own = (o.list || []).some(s => !s.shot), d = S.day(o.list || [], o.map, o.today), shot = d.items.some(x => x.s.shot);
    /* בלי תוספים, ביום שאין בו זריקה: אין כרטיס */
    if (!own && !d.total) { el.style.display = 'none'; el.innerHTML = ''; el._sig = ''; return; }
    css();
    const sp = S.spans(d.total), cs = getComputedStyle(document.documentElement);
    const sig = JSON.stringify([d.items.map(x => [x.s.id, x.s.kind, x.s.name, x.s.dose, x.s.timing, x.s.remind_at]), own, !!o.fj, !!o.onOrder, cs.getPropertyValue('--orange-rgb'), cs.getPropertyValue('--orange-light')]);
    const fresh = el._sig !== sig; el._sig = sig; el.style.display = '';
    if (fresh) {
      el.innerHTML = `<div class="sp sp-card"><button type="button" class="sp-top" data-open><b>${!shot ? 'התוספים שלי' : own ? 'תוספים וזריקות להיום' : 'הזריקות של היום'}</b><span data-n></span></button>${d.total
        ? `<div class="sp-g">${d.items.map((x, i) => `<button type="button" class="sp-i${sp[i] > 2 ? ' w' : ''}" style="grid-column:span ${sp[i]}" data-id="${h(x.s.id)}"><span class="sp-ck">${CHECK}</span>${pic(x.s.kind)}<strong>${h(x.s.name)}</strong>${x.s.dose ? `<small>${h(x.s.dose)}</small>` : ''}<em></em></button>`).join('')}</div><div class="sp-all" hidden>${shot ? 'הכול סומן להיום' : 'הכול נלקח להיום'}</div>`
        : '<div class="sp-none">אין תוספים להיום.</div>'}${orderBtn(o)}</div>`;
      pics(el, o.fj);
    }
    el.querySelector('[data-n]').innerHTML = d.total ? `<b>${d.done}</b> מתוך ${d.total} היום` : '';
    const all = el.querySelector('.sp-all'); if (all) all.hidden = d.done < d.total;
    const tiles = [...el.querySelectorAll('[data-id]')];
    d.items.forEach(x => {
      const b = tiles.find(n => n.dataset.id === String(x.s.id)); if (!b) return;
      if (!fresh && x.on && !b.classList.contains('on')) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
      b.classList.toggle('on', x.on); b.setAttribute('aria-pressed', String(x.on));
      const at = S.hhmm(x.s.remind_at);
      b.querySelector('em').textContent = x.s.shot ? (x.on ? 'סומן היום' : 'זריקה') : x.on ? streakText(S.streak(x.s, o.map, o.today)) : at ? 'ב־' + at : x.s.timing || 'עוד לא סומן';
    });
    el.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-open')) { o.onOpen(); return; }
      if (b.hasAttribute('data-order')) { o.onOrder(); return; }
      const x = d.items.find(v => String(v.s.id) === b.dataset.id); if (x) o.onTick(x.s, !b.classList.contains('on'));
    };
  }

  /* ══ הטופס ══ למאמן, ולעצמאי אצל עצמו.
     o: { row, fj, onSave(row) → Promise<bool>, onCancel } */
  function form(el, o) {
    css();
    const r = o.row || {}; let kind = r.id ? r.kind : '', days = (r.days || S.ALL_DAYS).map(Number);
    const whens = S.WHEN.map(w => w.t), odd = r.timing && !whens.includes(r.timing);
    el.innerHTML = `<form class="sp-f" novalidate><h3>${r.id ? 'עריכת תוסף' : 'תוסף חדש'}</h3>
      <div class="sp-k" role="group" aria-label="סוג התוסף">${S.KINDS.map(k => `<button type="button" data-kind="${k.id}" aria-pressed="${k.id === kind}">${pic(k.id)}${h(k.label)}</button>`).join('')}</div>
      <div class="sp-r"><label>שם<input name="title" maxlength="60" autocomplete="off" value="${h(r.name)}"></label><label>כמות<input name="dose" maxlength="60" autocomplete="off" placeholder="למשל: כמוסה אחת" value="${h(r.dose)}"></label></div>
      <div class="sp-r"><label>מתי<select name="timing"><option value="">לא משנה</option>${odd ? `<option selected>${h(r.timing)}</option>` : ''}${whens.map(t => `<option${t === r.timing ? ' selected' : ''}>${h(t)}</option>`).join('')}</select></label><label>שעה לתזכורת (לא חובה)<input name="at" type="time" value="${S.hhmm(r.remind_at) || ''}"></label></div>
      <span class="sp-lb">באילו ימים</span><div class="sp-d" role="group" aria-label="באילו ימים">${S.LETTERS.map((l, i) => `<button type="button" data-day="${i}" aria-pressed="${days.includes(i)}" aria-label="יום ${l}'">${l}'</button>`).join('')}</div>
      <label>הערה (לא חובה)<input name="note" maxlength="300" autocomplete="off" placeholder="למשל: לא על בטן ריקה" value="${h(r.note)}"></label>
      <p class="sp-err" role="alert"></p><div class="sp-acts" style="margin-top:0;"><button type="submit" class="sp-b p">${r.id ? 'שמירה' : 'הוספה לרשימה'}</button><button type="button" class="sp-b" data-cancel>ביטול</button></div></form>`;
    pics(el, o.fj);
    const f = el.querySelector('form'), F = f.elements, at = F.namedItem('at'), title = F.namedItem('title'), when = F.namedItem('timing'), err = el.querySelector('.sp-err');
    const press = (sel, test) => el.querySelectorAll(sel).forEach(b => b.setAttribute('aria-pressed', String(test(b))));
    const calmErr = () => { err.textContent = ''; title.removeAttribute('aria-invalid'); };
    title.oninput = calmErr;
    let auto = '';                                    // השעה שהטופס הציע לפי "מתי". שעה שנכתבה ביד לא נדרסת
    when.onchange = () => { const w = S.WHEN.find(x => x.t === when.value), v = w ? w.at : ''; if (!at.value || at.value === auto) { at.value = v; auto = v; } };
    el.onclick = e => {
      const b = e.target.closest('button'); if (!b || !el.contains(b)) return;
      if (b.dataset.kind || b.dataset.day) calmErr();
      if (b.dataset.kind) {
        const names = S.KINDS.map(k => k.name).filter(Boolean);
        kind = b.dataset.kind; press('[data-kind]', x => x.dataset.kind === kind);
        if (!title.value.trim() || names.includes(title.value.trim())) title.value = S.kind(kind).name;
        if (kind === 'other' && !title.value) title.focus();
      } else if (b.dataset.day) {
        const d = +b.dataset.day; days = days.includes(d) ? days.filter(x => x !== d) : days.concat(d); press('[data-day]', x => days.includes(+x.dataset.day));
      } else if (b.hasAttribute('data-cancel')) o.onCancel();
    };
    f.onsubmit = async e => {
      e.preventDefault();
      const c = S.clean({ kind: kind || 'other', name: title.value, dose: F.namedItem('dose').value, timing: when.value, remind_at: at.value, days, note: F.namedItem('note').value });
      if (c.error) { err.textContent = c.error === 'name' ? 'צריך לבחור תוסף או לכתוב שם.' : 'צריך לבחור לפחות יום אחד.'; if (c.error === 'name') { title.setAttribute('aria-invalid', 'true'); title.focus(); } return; }
      err.textContent = ''; const go = f.querySelector('[type=submit]'); go.disabled = true;
      let ok = false; try { ok = await o.onSave(c.row); } catch (x) { ok = false; }
      if (!ok && f.isConnected) { go.disabled = false; err.textContent = 'השמירה לא הצליחה. כדאי לבדוק את החיבור ולנסות שוב.'; }
    };
    return f;
  }

  /* ══ המסך המלא של המתאמן ══
     o: { get() → { list, map, remind }, today(), fj, onTick(s, date, on), onRemind(on), onCycle(), onOrder,
          edit: null | { save(row, id) → Promise<bool>, remove(s) } } */
  let cur = null;
  /* החלון: כותרת, סגירה, מקלדת והחזרת הפוקוס. המסך המלא וההזמנה יושבים בתוכו */
  function shell(title, inner) {
    css(); close();
    const ov = document.createElement('div'); ov.className = 'sp sp-open'; ov.id = 'sp-screen';
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', title);
    ov.innerHTML = '<div class="sp-hdr"><h2>' + title + '</h2><button type="button" class="sp-x" aria-label="סגירה">✕</button></div><div class="sp-body"><div class="sp-in">' + inner + '</div></div>';
    document.body.appendChild(ov);
    /* mm-on: מסתיר את הכפתורים הצפים, כמו במפת השרירים */
    const keep = document.body.style.overflow, was = document.activeElement; document.body.style.overflow = 'hidden'; document.body.classList.add('mm-on');
    const key = e => {
      if (e.key === 'Escape') { close(); return; }
      if (e.key !== 'Tab') return;
      const f = [...ov.querySelectorAll('button:not(:disabled),input,select')].filter(x => x.offsetParent); if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    };
    document.addEventListener('keydown', key);
    ov.querySelector('.sp-x').onclick = close;
    return cur = { ov, draw() { }, done() { document.removeEventListener('keydown', key); document.body.style.overflow = keep; document.body.classList.remove('mm-on'); if (was && was.focus) was.focus({ preventScroll: true }); } };
  }
  function open(o) {
    const me = shell(o.get().list.some(s => s.shot) ? 'תוספים וזריקות' : 'התוספים שלי', '<div data-form></div><div data-list></div>'), ov = me.ov;
    const box = ov.querySelector('[data-list]'), fbox = ov.querySelector('[data-form]');
    let editing = false;
    function draw() {
      const { list, map, remind } = o.get(), today = o.today(), items = S.sorted(list.filter(s => !s.shot)), shots = list.filter(s => s.shot), timed = items.some(s => s.remind_at);
      box.innerHTML = (o.edit && !editing ? '<button type="button" class="sp-b p sp-add" data-new>הוספת תוסף</button>' : '')
        + (timed ? `<button type="button" class="sp-rem" role="switch" aria-checked="${!!remind}"><span><b>תזכורת לטלפון</b><span>בשעה של כל תוסף, רק אם עוד לא סומן</span></span><span class="sp-sw"></span></button>` : '')
        + (shots.length ? `<h3 class="sp-sec">הזריקות מהסייקל</h3>${shots.map(row).join('')}<p class="sp-med">הימים והכמויות מהסייקל שהמאמן שלך הגדיר, והם לא ייעוץ רפואי. זריקה שפוספסה: לא מכפילים כמות בפעם הבאה, שואלים רופא.</p><button type="button" class="sp-b" data-cycle style="margin:0 4px 6px;">לסייקל המלא</button>${items.length ? '<h3 class="sp-sec">התוספים</h3>' : ''}` : '')
        + (items.length ? items.map(row).join('') + '<p class="sp-hint">אפשר לסמן כאן את היום וגם את אתמול, בלחיצה על היום בפס.</p>' : editing || shots.length ? '' : '<p class="sp-hint" style="margin-top:14px;">עוד אין תוספים ברשימה.</p>')
        + (o.onOrder && items.length ? orderBtn(o) + '<div style="height:14px"></div>' : '')
        + (items.length || !shots.length ? `<p class="sp-med">${o.edit ? 'זו רשימה אישית לתזכורת, לא המלצה ולא ייעוץ רפואי.' : 'המאמן שלך קבע את הרשימה. היא לא ייעוץ רפואי.'} אם יש מחלה, תרופה קבועה או היריון, שואלים רופא לפני שמתחילים.</p>` : '');
      function row(s) {
          const w = S.week(s, map, today), n = s.shot ? 0 : S.streak(s, map, today);
          return `<div class="sp-row${w[6].on ? ' on' : ''}" data-id="${h(s.id)}"><div class="sp-h">${pic(s.kind)}<div><b>${h(s.name)}</b><span>${s.shot ? h(S.doseText(s) + ', ' + (S.daysText(s) || 'כל יום')) : meta(s)}</span></div>${n ? `<div class="sp-st"><b>${n}</b><span>${n === 1 ? 'יום ברצף' : 'ימים ברצף'}</span></div>` : ''}</div>${s.note ? `<p class="sp-note">${h(s.note)}</p>` : ''}
            <div class="sp-wk">${w.map(x => { const c = (x.on ? 'y' : x.due ? '' : 'z') + (x.today ? ' t' : ''), t = x.today ? 'היום' : x.letter + "'"; return x.edit ? `<button type="button" class="${c}" data-date="${x.date}" aria-pressed="${x.on}" aria-label="${h(s.name)}, ${x.today ? 'היום' : 'אתמול'}">${t}</button>` : `<span class="${c}">${t}</span>`; }).join('')}</div>
            ${o.edit && !s.shot ? '<div class="sp-acts"><button type="button" class="sp-b" data-edit>עריכה</button><button type="button" class="sp-b d" data-del>הסרה</button></div>' : ''}</div>`;
      }
      pics(box, o.fj);
    }
    const shut = () => { editing = false; fbox.innerHTML = ''; fbox.onclick = null; draw(); };
    function edit(row) {
      editing = true; draw();
      form(fbox, { row, fj: o.fj, onCancel: shut, onSave: async r => { const ok = await o.edit.save(r, row && row.id); if (ok && ov.isConnected) shut(); return ok; } });
      ov.querySelector('.sp-body').scrollTo(0, 0);
    }
    box.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      const row = b.closest('[data-id]'), s = row && o.get().list.find(x => String(x.id) === row.dataset.id);
      if (b.hasAttribute('data-new')) edit(null);
      else if (b.hasAttribute('data-order')) o.onOrder();
      else if (b.hasAttribute('data-cycle')) { close(); o.onCycle(); }
      else if (b.getAttribute('role') === 'switch') o.onRemind(b.getAttribute('aria-checked') !== 'true');
      else if (s && b.dataset.date) o.onTick(s, b.dataset.date, b.getAttribute('aria-pressed') !== 'true');
      else if (s && b.hasAttribute('data-edit')) edit(s);
      else if (s && b.hasAttribute('data-del')) o.edit.remove(s);
    };
    me.draw = draw;
    if (o.edit && !o.get().list.length) edit(null); else draw();   // עצמאי בלי כלום: ישר לטופס
    ov.querySelector('.sp-x').focus({ preventScroll: true });
  }
  /* ══ הזמנה מהמאמן ══ המתאמן בוחר מה נגמר, ולחיצה אחת שולחת.
     o: { list, fj, wa() → יש למאמן מספר לווצאפ, onSend(items, again) → Promise<bool>.
          again: ניסיון חוזר, בלי לפתוח שוב את הווצאפ } */
  function order(o) {
    const me = shell('הזמנת תוספים', '<div data-o></div>'), box = me.ov.querySelector('[data-o]'), qty = new Map(o.list.length === 1 ? [[String(o.list[0].id), 1]] : []);
    let tried = false, busy = false;
    const items = () => o.list.filter(s => qty.get(String(s.id))).map(s => ({ name: s.name, qty: qty.get(String(s.id)) }));
    box.innerHTML = `<p class="sp-hint" style="margin-top:4px;font-size:14px;">מה נגמר? בוחרים כאן, והמאמן מקבל את ההזמנה.</p>${o.list.map(s => `<div class="sp-row sp-o" data-id="${h(s.id)}"><div class="sp-h">${pic(s.kind)}<div><b>${h(s.name)}</b>${s.dose ? `<span>${h(s.dose)}</span>` : ''}</div>
      <div class="sp-qt"><button type="button" data-d="-1" aria-label="פחות ${h(s.name)}">−</button><b aria-live="polite">0</b><button type="button" data-d="1" aria-label="עוד ${h(s.name)}">+</button></div></div></div>`).join('')}
      <div class="sp-msg" data-msg></div><p class="sp-err" role="alert"></p><button type="button" class="sp-b p sp-add" data-send></button>
      <p class="sp-hint" data-how></p>`;
    pics(box, o.fj);
    const send = box.querySelector('[data-send]'), err = box.querySelector('.sp-err');
    function draw() {
      box.querySelectorAll('.sp-o').forEach(r => { const n = qty.get(r.dataset.id) || 0; r.classList.toggle('on', n > 0); r.querySelector('.sp-qt b').textContent = n; r.querySelector('[data-d="-1"]').disabled = !n; r.querySelector('[data-d="1"]').disabled = n >= S.MAX_QTY; });
      const it = items(), wa = o.wa() && !tried;
      box.querySelector('[data-msg]').textContent = it.length ? S.orderText(it, o) : '';
      send.disabled = busy || !it.length; send.textContent = busy ? 'שולח...' : tried ? 'ניסיון נוסף' : wa ? 'שליחה בווצאפ' : 'שליחה למאמן';
      box.querySelector('[data-how]').textContent = (o.wa() ? "הווצאפ נפתח עם ההודעה מוכנה, ונשאר רק ללחוץ על שליחה. ההזמנה נכנסת לבד גם לצ'אט באפליקציה." : "ההזמנה נשלחת למאמן בצ'אט באפליקציה.") + ' המחיר והמשלוח מסוכמים איתו.';
    }
    box.onclick = async e => {
      const b = e.target.closest('button'), r = e.target.closest('.sp-o');
      if (busy) return;
      if (r) { const id = r.dataset.id, n = qty.get(id) || 0; qty.set(id, Math.max(0, Math.min(S.MAX_QTY, b ? n + Number(b.dataset.d) : n ? 0 : 1))); draw(); return; }
      if (!b || !b.hasAttribute('data-send') || !items().length) return;
      const it = items(), wa = o.wa() && !tried; err.textContent = '';
      const p = o.onSend(it, tried);                          // באותה לחיצה: אחרת אייפון חוסם את פתיחת הווצאפ
      busy = true; draw();
      let ok = false; try { ok = await p; } catch (x) { ok = false; }
      busy = false; if (!me.ov.isConnected) return;
      if (!ok) { tried = true; err.textContent = wa ? "ההזמנה לא נכנסה לצ'אט. אם שלחת אותה בווצאפ, היא אצל המאמן." : 'ההזמנה לא נשלחה. כדאי לבדוק את החיבור ולנסות שוב.'; draw(); return; }
      box.innerHTML = `<div class="sp-ok"><i>${CHECK}</i><b>ההזמנה נשלחה</b><p>${h(S.orderItems(S.orderChat(it)))}</p><button type="button" class="sp-b p" data-done>סגירה</button></div>`;
      box.onclick = ev => { if (ev.target.closest('[data-done]')) close(); }; me.draw = () => { }; box.querySelector('[data-done]').focus({ preventScroll: true });
    };
    me.draw = draw; draw(); me.ov.querySelector('.sp-x').focus({ preventScroll: true });
  }
  function refresh() { if (cur) cur.draw(); }
  function close() { if (!cur) return; const c = cur; cur = null; c.done(); c.ov.remove(); }

  /* צבע המאמן על אלמנט אחד: בפאנל המאמן העיצוב כתום לכולם, והתוספים נראים כמו אצל המתאמן */
  function brand(el, vars) {
    ['--orange', '--orange-rgb', '--orange-light', '--on-brand', '--fj-ink'].forEach(k => { if (vars && vars[k]) el.style.setProperty(k, vars[k]); else el.style.removeProperty(k); });
  }

  /* ══ הכרטיס אצל המאמן ══
     o: { list, map, today, fj, vars, readOnly, save(row, id) → Promise<bool>, remove(s),
          last: { text, when } ההזמנה האחרונה של המתאמן, onChat() } */
  function coach(el, o) {
    if (!el) return;
    css(); el.classList.add('sp'); brand(el, o.vars);
    const items = S.sorted(o.list);
    el.innerHTML = `${o.last ? `<div class="sp-last"><div><b>הזמנה אחרונה, ${h(o.last.when)}</b><span>${h(o.last.text)}</span></div><button type="button" class="sp-b" data-chat>לצ'אט</button></div>` : ''}<div data-list>${items.map(s => {
      const k = S.kept(s, o.map, o.today, 7), w = S.week(s, o.map, o.today);
      return `<div class="sp-c" data-id="${h(s.id)}">${pic(s.kind)}<div><b>${h(s.name)}</b><span>${meta(s)}</span>${s.note ? `<span>${h(s.note)}</span>` : ''}</div>
        <div class="sp-q" role="img" aria-label="${k.due ? `${k.done} מתוך ${k.due} בשבעת הימים האחרונים` : 'עוד אין סימונים'}">${w.map(x => `<i class="${x.on ? 'y' : !x.due ? 'z' : x.today ? 'n' : ''}">${x.letter}</i>`).join('')}</div>
        <div class="sp-p${k.due && k.done / k.due < 0.7 ? ' lo' : ''}">${k.due ? `${k.done} מתוך ${k.due}` : 'חדש'}</div>
        ${o.readOnly ? '' : `<div class="sp-ed"><button type="button" data-edit aria-label="עריכת ${h(s.name)}">✏️</button><button type="button" data-del aria-label="הסרת ${h(s.name)}">🗑</button></div>`}</div>`;
    }).join('')}</div>${items.length ? '' : `<p class="sp-hint">${o.readOnly ? 'לא הוגדרו תוספים.' : 'עוד לא הוגדרו תוספים. מה שמוסיפים כאן מופיע למתאמן במסך הבית, והסימונים שלו חוזרים לכאן.'}</p>`}
      ${o.readOnly ? '' : '<div data-form></div><button type="button" class="sp-b p" data-new>הוספת תוסף</button>'}`;
    pics(el, o.fj);
    const chat = e => { if (!e.target.closest('[data-chat]')) return false; o.onChat(); return true; };
    if (o.readOnly) { el.onclick = chat; return; }
    const fbox = el.querySelector('[data-form]'), add = el.querySelector('[data-new]');
    const shut = () => { fbox.innerHTML = ''; fbox.onclick = null; add.hidden = false; add.focus({ preventScroll: true }); };
    const edit = row => { add.hidden = true; form(fbox, { row, fj: o.fj, onCancel: shut, onSave: r => o.save(r, row && row.id) }); fbox.scrollIntoView({ block: 'nearest' }); };
    el.onclick = e => {
      const b = e.target.closest('button'); if (!b || fbox.contains(b) || chat(e)) return;
      if (b === add) { edit(null); return; }
      const row = b.closest('[data-id]'), s = row && items.find(x => String(x.id) === row.dataset.id); if (!s) return;
      if (b.hasAttribute('data-edit')) edit(s); else if (b.hasAttribute('data-del')) o.remove(s);
    };
  }

  /* ══ סימוני הזריקות אצל המאמן, מתחת לעורך הסייקל ══ לצפייה בלבד.
     o: { list: Supp.shots, map, today, first: היום הראשון שסומן, או ריק, vars, fj } */
  function shots(el, o) {
    if (!el) return;
    css(); el.classList.add('sp'); brand(el, o.vars);
    if (!o.list.length) { el.innerHTML = ''; return; }
    el.innerHTML = `<h3 class="sp-sec">סימוני הזריקות של המתאמן, 7 ימים</h3>${o.list.map(s => {
      const x = { ...s, created_at: o.first ? o.first + 'T12:00:00' : '' }, k = o.first ? S.kept(x, o.map, o.today, 7) : { done: 0, due: 0 };
      return `<div class="sp-c">${pic('shot')}<div><b>${h(s.name)}</b><span>${h(S.doseText(s) + ', ' + (S.daysText(s) || 'כל יום'))}</span></div>
        <div class="sp-q" role="img" aria-label="${k.due ? `${k.done} מתוך ${k.due} סומנו` : 'עוד לא סומן'}">${S.week(s, o.map, o.today).map(d => `<i class="${d.on ? 'y' : !d.due ? 'z' : d.today || !k.due ? 'n' : ''}">${d.letter}</i>`).join('')}</div>
        <div class="sp-p">${k.due ? `${k.done} מתוך ${k.due}` : 'עוד לא סומן'}</div></div>`;
    }).join('')}`;
    pics(el, o.fj);
  }

  /* ══ הקיר ══  o: { rows: שורות של Supp.wallRow, fj, vars, onOpen(row), onMessage(row) } */
  const FILTERS = [['all', 'כולם'], ['forgot', 'שכחו'], ['part', 'באמצע'], ['done', 'הכול נלקח']];
  function wall(el, o) {
    css(); el.classList.add('sp'); brand(el, o.vars);
    const rows = S.sortWall(o.rows); let fil = 'all';
    const n = k => k === 'all' ? rows.length : rows.filter(r => r.status === k).length;
    function draw() {
      const show = rows.filter(r => fil === 'all' || r.status === fil);
      el.innerHTML = rows.length ? `<div class="sp-fil">${FILTERS.filter(f => f[0] === 'all' || n(f[0])).map(f => `<button type="button" data-f="${f[0]}" aria-pressed="${fil === f[0]}">${f[1]} ${n(f[0])}</button>`).join('')}</div>`
        + show.map((r, i) => `<div class="sp-w ${r.status}"><canvas data-av="${i}" width="1" height="1" aria-hidden="true"></canvas><div><strong>${h(r.name)}</strong><small>${h(S.wallText(r))}</small></div>
          <div class="sp-im">${r.items.map(x => pic(x.s.kind, x.on ? '' : 'off')).join('')}</div><div class="sp-p${r.pct != null && r.pct < 70 ? ' lo' : ''}">${r.pct == null ? '' : r.pct + '%<i>שבועיים</i>'}</div>
          <button type="button" class="sp-b" data-i="${i}">${r.status === 'forgot' ? "הודעה בצ'אט" : 'לכרטיס'}</button></div>`).join('')
        : '<p class="sp-hint" style="text-align:center;padding:40px 10px;font-size:14px;">עוד לא הוגדרו תוספים לאף מתאמן.<br>מוסיפים אותם בכרטיס של כל מתאמן, מתחת לבדיקות הדם.</p>';
      pics(el, o.fj);
      /* האווטארים אחד אחרי השני, כדי שהמסך לא ייתקע */
      (async () => { for (const c of el.querySelectorAll('[data-av]')) { if (!c.isConnected) return; try { if (window.AvatarArt) await window.AvatarArt.portrait(c, window.Avatar.of(show[+c.dataset.av].client), { close: true, width: 104 }); } catch (e) { } await new Promise(r => setTimeout(r)); } })();
      el.onclick = e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.f) { fil = b.dataset.f; draw(); return; }
        const r = show[+b.dataset.i]; if (r) (r.status === 'forgot' ? o.onMessage : o.onOpen)(r);
      };
    }
    draw();
  }

  window.SuppUI = Object.freeze({ css, homeCard, shell, open, order, refresh, close, form, coach, shots, wall, brand });
})();
