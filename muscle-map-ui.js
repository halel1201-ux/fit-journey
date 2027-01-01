/* ══ 💪 מפת השרירים: הציור והמסכים ══
   משותף למתאמן (dashboard.html) ולמאמן (coach.html). החישוב ב-muscle-map.js.

   הדמות היא האווטאר של המתאמן (look, ראו avatar.js). לכל מבנה גוף שלוש
   שכבות באותו גודל, שרונדרו מאותו מודל:
     glass  האדם כמו שהוא, בלי שריר דולק. מצויר ב-avatar-art.js
     gold   כל השרירים בזהב, והשקיפות היא כמה זהב יש בפיקסל
     map    לכל פיקסל: אדום = מספר השריר × 12 (הסדר ב-MuscleMap.KEYS),
            ירוק = התור של הסיב הזה להידלק, כחול = עור
   כל מצב מורכב מהן כאן, בקנבס: סיב שהתור שלו הגיע הוא זהב, וסיב בשריר
   שעבד ועוד מחכה לסטים הוא ברונזה כהה. לכן אין תמונה לכל מצב, וכל סט
   ממלא עוד סיבים.

   sm לבית, לאימון ולקיר. lg רק במסך המפה, ונטען כשפותחים אותו. */
(function () {
  const M = window.MuscleMap;
  const DIR = 'img/avatar/';
  const CSS = `
.mm-fig{ position:relative; }
.mm-fig[hidden]{ display:none !important; }
.mm-pc{ --p:0%; position:absolute; z-index:1; transform:translate(-50%,-50%); min-width:35px; padding:1px 5px 2px; border-radius:8px; border:1px solid rgba(255,211,107,.55); background:linear-gradient(90deg,rgba(226,140,20,.92) var(--p),rgba(4,7,15,.78) var(--p)); color:#fff; font:900 11px/1.35 'Heebo',sans-serif; text-align:center; text-shadow:0 1px 2px rgba(0,0,0,.75); direction:ltr; pointer-events:none; transition:opacity .2s; }
.mm-pc.zero{ border-color:rgba(255,255,255,.20); color:#aab2c2; } .mm-pc.full{ border-color:#ffe3a0; background:#ffd36b; color:#1a1204; text-shadow:none; } .mm-pc.dim{ opacity:.28; } .mm-open .mm-pc{ min-width:42px; padding:2px 7px 3px; border-radius:10px; font-size:13px; }
.mm-fig canvas{ display:block; width:100%; height:auto; -webkit-mask-image:linear-gradient(transparent,#000 5%,#000 90%,transparent),linear-gradient(90deg,transparent,#000 4%,#000 96%,transparent); -webkit-mask-composite:source-in; mask-image:linear-gradient(transparent,#000 5%,#000 90%,transparent),linear-gradient(90deg,transparent,#000 4%,#000 96%,transparent); mask-composite:intersect; }
.mm-card{ display:block; width:100%; padding:14px 14px 12px; margin-bottom:12px; border-radius:26px; border:1px solid rgba(255,200,90,.22); background:radial-gradient(90% 60% at 50% 45%,#081226,#06080e 78%); color:#fff; font-family:'Heebo',sans-serif; text-align:start; cursor:pointer; -webkit-tap-highlight-color:transparent; transition:transform .12s; }
.mm-card:active{ transform:scale(.985); }
.mm-top{ display:flex; align-items:baseline; justify-content:space-between; gap:10px; padding:0 4px; }
.mm-t{ font-size:15px; font-weight:900; }
.mm-n{ font-size:12.5px; font-weight:700; color:#a9b4c8; white-space:nowrap; }
.mm-n b{ color:#ffd36b; font-weight:900; font-size:15px; }
.mm-card .mm-fig{ width:min(100%,310px); margin:2px auto -6px; }
.mm-gap{ font-size:14px; font-weight:800; line-height:1.4; text-align:center; color:#ffe2a3; }
.mm-open{ position:fixed; inset:0; z-index:3400; display:flex; flex-direction:column; background:#07090f; color:#fff; font-family:'Heebo',sans-serif; }
/* הכפתור הצף של הסרגל בפאנל המאמן מונח מעל כל החלונות */
body.mm-on #nav-toggle-btn, body.mm-on #scroll-top-btn, body.mm-wall-on #nav-toggle-btn, body.mm-wall-on #scroll-top-btn{ display:none !important; }
.mm-hdr{ flex:none; display:flex; align-items:center; justify-content:space-between; gap:10px; padding:calc(12px + var(--sat,0px)) 16px 10px; }
.mm-hdr h2{ margin:0; font-size:19px; font-weight:900; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.mm-x{ flex:none; width:40px; height:40px; border-radius:50%; border:1px solid rgba(255,255,255,.14); background:rgba(255,255,255,.07); color:#fff; font-size:16px; cursor:pointer; }
.mm-body{ flex:1; min-height:0; overflow-y:auto; overscroll-behavior:contain; -webkit-overflow-scrolling:touch; padding:0 16px calc(24px + var(--sab,0px)); }
.mm-in{ max-width:520px; margin:0 auto; }
.mm-seg{ display:flex; gap:4px; padding:4px; border-radius:16px; background:rgba(255,255,255,.06); }
.mm-seg button{ flex:1; height:34px; border:0; border-radius:12px; background:none; color:#a9b4c8; font:800 13.5px/1 'Heebo',sans-serif; cursor:pointer; }
.mm-seg button[aria-pressed=true]{ background:rgba(255,211,107,.16); color:#ffd36b; }
.mm-open .mm-fig{ margin:0 -8px; cursor:pointer; }
.mm-big{ margin:2px 0 0; text-align:center; font-size:17px; font-weight:900; color:#ffe2a3; line-height:1.4; }
.mm-meta{ margin:3px 0 14px; text-align:center; font-size:13px; color:#a9b4c8; }
.mm-row{ display:grid; grid-template-columns:84px 1fr 62px; align-items:center; gap:10px; width:100%; padding:9px 12px; border:0; border-radius:14px; background:none; color:#fff; font-family:'Heebo',sans-serif; text-align:start; cursor:pointer; }
.mm-row[aria-pressed=true]{ background:rgba(255,211,107,.10); }
.mm-row > b{ font-size:14px; font-weight:800; }
.mm-bar{ height:8px; border-radius:5px; background:rgba(120,165,255,.16); overflow:hidden; }
.mm-bar i{ display:block; height:100%; border-radius:5px; background:linear-gradient(270deg,#8a5a14,#ffd36b); transition:width .5s; }
.mm-num{ font-size:13px; font-weight:700; color:#a9b4c8; text-align:end; white-space:nowrap; }
.mm-num b{ color:#fff; font-size:15px; }
.mm-det{ margin:12px 0 14px; border-radius:22px; overflow:hidden; border:1px solid rgba(255,200,90,.26); background:#0b101c; }
.mm-det canvas{ display:block; width:100%; height:auto; }
.mm-dt{ padding:12px 16px 16px; }
.mm-dt h3{ display:flex; align-items:baseline; justify-content:space-between; gap:10px; margin:0; font-size:19px; font-weight:900; }
.mm-dt h3 span{ font-size:13px; font-weight:700; color:#ffd36b; white-space:nowrap; }
.mm-dt h4{ margin:12px 0 4px; font-size:12.5px; font-weight:800; color:#a9b4c8; }
.mm-li{ display:flex; justify-content:space-between; gap:12px; padding:4px 0; font-size:14px; line-height:1.4; }
.mm-li span:last-child{ flex:none; color:#ffd36b; font-weight:800; }
.mm-li.left span:last-child{ color:#8fb4ff; }
.mm-help{ margin:0; font-size:13.5px; line-height:1.5; color:#c3cad8; }
.mm-acts{ display:grid; grid-auto-flow:column; grid-auto-columns:1fr; gap:10px; margin:14px 0 4px; }
.mm-btn{ height:48px; border:0; border-radius:16px; background:linear-gradient(180deg,#ffd97c,#e0a53a); color:#241500; font:900 15px/1 'Heebo',sans-serif; cursor:pointer; }
.mm-btn.sec{ background:rgba(255,255,255,.08); color:#fff; border:1px solid rgba(255,255,255,.14); }
/* באימון: רצועה בראש, והבזק כשמסמנים סט */
.mm-strip{ display:grid; grid-template-columns:136px 1fr; align-items:center; gap:12px; margin-bottom:14px; padding:6px 10px 6px 14px; border-radius:20px; border:1px solid rgba(255,200,90,.22); background:radial-gradient(60% 110% at 84% 50%,#081226,#06080e 80%); }
.mm-strip.nofig{ grid-template-columns:1fr; }
.mm-strip b.mm-t{ display:block; margin-bottom:7px; }
.mm-chips{ display:flex; flex-wrap:wrap; gap:5px; }
.mm-chip{ padding:3px 9px; border-radius:99px; font-size:12px; font-weight:700; color:#a9b4c8; background:rgba(120,165,255,.10); border:1px solid rgba(120,165,255,.20); white-space:nowrap; }
.mm-chip.on{ color:#ffd36b; background:rgba(255,211,107,.10); border-color:rgba(255,211,107,.32); }
.mm-chip.full{ color:#241500; background:#ffd36b; border-color:#ffd36b; }
.mm-pop{ position:fixed; z-index:3300; top:calc(70px + var(--sat,0px)); left:50%; width:min(74vw,290px); border-radius:22px; overflow:hidden; background:#0b101c; border:1px solid rgba(255,211,107,.45); box-shadow:0 18px 50px rgba(0,0,0,.6),0 0 40px rgba(255,190,70,.18); color:#fff; font-family:'Heebo',sans-serif; pointer-events:none; opacity:0; transform:translate(-50%,-14px) scale(.96); transition:opacity .22s,transform .22s; }
.mm-pop.on{ opacity:1; transform:translate(-50%,0); }
.mm-pop canvas{ display:block; width:100%; height:auto; }
.mm-pop div{ display:flex; justify-content:space-between; align-items:baseline; padding:8px 14px 10px; font-weight:900; font-size:16px; }
.mm-pop div span{ font-size:14px; color:#ffd36b; }
/* קיר המתאמנים */
.mm-wall{ max-width:1180px; margin:0 auto; }
.mm-tools{ display:flex; flex-wrap:wrap; gap:10px; align-items:center; justify-content:space-between; margin-bottom:12px; }
.mm-tools .mm-seg{ width:230px; }
.mm-fil{ display:flex; gap:6px; flex-wrap:wrap; }
.mm-fil button{ height:34px; padding:0 13px; border-radius:99px; border:1px solid rgba(255,255,255,.14); background:rgba(255,255,255,.05); color:#c3cad8; font:700 13px/1 'Heebo',sans-serif; cursor:pointer; }
.mm-fil button[aria-pressed=true]{ background:#fff; color:#0a0d14; border-color:#fff; }
.mm-grid{ display:grid; grid-template-columns:repeat(auto-fill,minmax(158px,1fr)); gap:12px; }
.mm-p{ display:flex; flex-direction:column; min-width:0; padding:10px 10px 11px; border-radius:20px; border:1px solid rgba(120,165,255,.16); background:radial-gradient(90% 55% at 50% 38%,#081226,#06080e 78%); color:#fff; font-family:'Heebo',sans-serif; text-align:center; cursor:pointer; }
.mm-p.gone{ border-color:rgba(255,140,40,.62); }
.mm-p.done{ border-color:rgba(255,211,107,.60); }
.mm-p strong{ display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:15px; font-weight:900; }
.mm-p small{ display:block; margin-top:1px; font-size:12px; color:#a9b4c8; }
.mm-p em{ display:block; margin-top:4px; min-height:17px; font-style:normal; font-size:12.5px; font-weight:800; line-height:1.35; color:#c3cad8; }
.mm-p.gone em{ color:#ffa04d; } .mm-p.done em{ color:#ffd36b; }
.mm-p .mm-fig{ min-height:80px; margin:0 -4px -2px; }
.mm-none{ padding:46px 10px; text-align:center; font-size:14.5px; line-height:1.6; color:#a9b4c8; }
.mm-silent{ margin-top:20px; padding:12px 16px; border-radius:16px; background:rgba(255,255,255,.04); font-size:13.5px; line-height:1.7; color:#a9b4c8; }
.mm-silent b{ color:#fff; }
@media (max-width:420px){ .mm-grid{ grid-template-columns:1fr 1fr; gap:10px; } }
@media (prefers-reduced-motion:reduce){ .mm-card,.mm-bar i,.mm-pop{ transition:none; } }`;
  function css() {
    if (document.getElementById('mm-css')) return;
    const s = document.createElement('style'); s.id = 'mm-css'; s.textContent = CSS; document.head.appendChild(s);
  }
  const h = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const calm = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches);
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

  /* ── התמונות ── השרירים (bodies) משותפים לכל מי שיש לו אותו מבנה גוף, והאדם עצמו
     (packs) הוא של אווטאר אחד. טעינה אחת לכל אחד מהם, וטעינה שנכשלה לא נזכרת */
  const bodies = {}, packs = {};
  function body(look, size) {
    const id = look.sex + '-' + look.build + '-' + size;
    if (!bodies[id]) bodies[id] = Promise.all(['gold', 'map'].map(k => pixels(DIR + id + '-' + k + '.webp'))).then(index)
      .catch(e => { delete bodies[id]; throw e; });
    return bodies[id];
  }
  const dress = (look, size) => body(look, size).then(B => window.AvatarArt.paint(look, size, { skin: B.skin }).then(p => ({ ...B, glass: p.data, occ: p.occ })));
  /* once: בקיר כל כרטיס הוא אדם אחר שמצויר פעם אחת, ואין טעם לשמור את כולם */
  function pack(look, size, once) {
    const id = window.Avatar.key(look) + '-' + size;
    if (packs[id]) return packs[id];
    const p = dress(look, size); if (once) return p;
    return (packs[id] = p.catch(e => { delete packs[id]; throw e; }));
  }
  /* הגדולה תופסת כ-40MB בזיכרון. משוחררת כשאין מפה פתוחה ואין אימון */
  function dropLarge() {
    if (live || document.getElementById('mm-screen')) return;
    drop('lg');
  }
  function drop(size) {
    [bodies, packs].forEach(m => Object.keys(m).forEach(k => { if (k.endsWith('-' + size)) delete m[k]; }));
    if (window.AvatarArt) window.AvatarArt.drop(size);
  }
  function pixels(src) {
    return new Promise((ok, bad) => {
      const im = new Image();
      im.onload = () => {
        try {
          const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
          const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0);
          ok(x.getImageData(0, 0, c.width, c.height));
        } catch (e) { bad(e); }
      };
      im.onerror = () => bad(new Error('muscle image: ' + src));
      im.src = src;
    });
  }
  /* רק הפיקסלים של השרירים, ולכל שריר המסגרת שלו (לתקריב): מלפנים או מאחור, ובכל
     אחד מהם 0 = חצי הגוף השמאלי בתמונה, 1 = הימני. במנות קצרות: התמונה הגדולה
     נטענת באמצע אימון, והדף לא צריך לקפוא בשבילה */
  async function index([gold, map]) {
    const w = map.width, H = map.height, n = w * H, m = map.data, id = new Uint8Array(n), skin = new Uint8Array(n), turn = new Uint8Array(n), at = new Uint32Array(n), box = {}, half = w / 4;
    let c = 0;
    for (let y = 0; y < H; y++) {
      if (y % 120 === 119) await new Promise(z => setTimeout(z));
      for (let x = 0, i = y * w; x < w; x++, i++) {
        skin[i] = m[i * 4 + 2];
        const r = m[i * 4]; if (!r) continue;
        const g = (r + 6) / 12 | 0; if (g > M.KEYS.length) continue;
        id[i] = g; turn[i] = m[i * 4 + 1]; at[c++] = i;
        const q = x / half | 0, k = g * 4 + q, b = box[k];
        if (!b) box[k] = [x, y, x, y, 1];
        else { if (x < b[0]) b[0] = x; if (x > b[2]) b[2] = x; b[3] = y; b[4]++; }
      }
    }
    return { w, h: H, gold: gold.data, skin, id, turn, at: at.slice(0, c), box, A: new Uint8Array(n), T: new Uint8Array(n) };   // A, T: ראו compose
  }

  /* הרכבה: levels = { שריר: 0..1 }. only: קבוצה שנבחרה, והשאר מתעמעמות.
     flash: { שריר: 0..1 } הבזק של סט חדש. r: מלבן, כדי להרכיב רק תקריב */
  function compose(p, levels, o) {
    o = o || {};
    const { w, id, turn, gold: G, occ, A, T } = p, r = o.rect || null, W = r ? r[2] : w, out = new ImageData(W, r ? r[3] : p.h), d = out.data;
    if (r) for (let y = 0; y < r[3]; y++) { const s = ((y + r[1]) * w + r[0]) * 4; d.set(p.glass.subarray(s, s + W * 4), y * W * 4); }
    else d.set(p.glass);
    const act = [], lit = [], mul = [];
    M.KEYS.forEach((k, i) => {
      const L = levels[k] || 0, g = i + 1;
      if (L <= 0) return;
      const base = Math.min(1, 0.7 + 0.6 * L), a = act[g] = new Uint8Array(256), t = lit[g] = new Uint8Array(256);
      for (let v = 0; v < 256; v++) {
        const q = L >= 0.999 ? 1 : Math.max(0, Math.min(1, (L * 1.1 - v / 255) / 0.1));
        const z = q * q * (3 - 2 * q); t[v] = z * 255; a[v] = Math.max(z, base) * 255;
      }
      mul[g] = (1 + ((o.flash && o.flash[k]) || 0) * 0.55) * (o.only && M.GROUP_OF[k] !== o.only ? 0.42 : 1);
    });
    let list = p.at;
    if (r) {
      list = [];
      for (let y = r[1]; y < r[1] + r[3]; y++) for (let i = y * w + r[0], e = i + W; i < e; i++) if (id[i]) list.push(i);
    }
    /* שני מעברים: קודם כמה זהב וכמה ברונזה בכל פיקסל, ואז ממוצע עם השכנים. המפה היא
       מספרים בלי החלקה, ובלי הממוצע הגבול בין סיב לסיב משונן בתקריב */
    const N = list.length;
    for (let n = 0; n < N; n++) {
      const i = list[n], a = act[id[i]];
      if (a) { A[i] = a[turn[i]]; T[i] = lit[id[i]][turn[i]]; } else { A[i] = 0; T[i] = 0; }
    }
    for (let n = 0; n < N; n++) {
      const i = list[n], F0 = mul[id[i]];
      if (!F0) {
        /* השריר שנבחר ועוד לא עבד: הזכוכית שלו מוארת, כדי שיראו מה נבחר */
        if (o.only && M.GROUP_OF[M.KEYS[id[i] - 1]] === o.only) { const j = r ? (((i / w | 0) - r[1]) * W + i % w - r[0]) * 4 : i * 4; d[j] = d[j] * 1.12 + 22; d[j + 1] = d[j + 1] * 1.12 + 18; d[j + 2] = d[j + 2] * 1.12 + 14; }
        continue;
      }
      const a = (A[i] * 2 + A[i - 1] + A[i + 1] + A[i - w] + A[i + w]) / 1530, t = (T[i] * 2 + T[i - 1] + T[i + 1] + T[i - w] + T[i + w]) / 1530;   // 6 × 255
      /* סיב שנדלק = כל הזהב, סיב שעוד מחכה = גוון חם וקל. שיער ארוך שיורד על הגב מסתיר */
      const s = i * 4, j = r ? (((i / w | 0) - r[1]) * W + i % w - r[0]) * 4 : s, F = F0 > 1 ? F0 : 1;
      const k = (t + Math.max(0, a - t) * 0.30) * (F0 < 1 ? F0 : 1) * G[s + 3] / 255 * (occ ? 1 - occ[i] / 255 : 1), b = 1 - k;
      d[j] = d[j] * b + G[s] * k * F; d[j + 1] = d[j + 1] * b + G[s + 1] * k * F; d[j + 2] = d[j + 2] * b + G[s + 2] * k * F;
    }
    return out;
  }

  /* מסגרת התקריב של שרירים (KEYS): הצד, קדימה או אחורה, שבו רואים מהם יותר.
     half: רק צד אחד של הגוף, כדי להתקרב לכתף או ליד ולא לכל הרוחב */
  function zoomRect(p, keys, ratio, half) {
    const side = s => keys.flatMap(k => (half ? [s] : [s, s + 1]).map(q => p.box[(M.KEYS.indexOf(k) + 1) * 4 + q])).filter(Boolean);   // 0-1 מלפנים, 2-3 מאחור
    const area = l => l.reduce((a, b) => a + b[4], 0);
    const f = side(0), b = side(2), l = area(f) >= area(b) ? f : b;
    if (!l.length) return null;
    const x0 = Math.min(...l.map(q => q[0])), y0 = Math.min(...l.map(q => q[1])), x1 = Math.max(...l.map(q => q[2])), y1 = Math.max(...l.map(q => q[3]));
    let w = Math.max((x1 - x0) * 1.16, p.w * 0.24), hh = (y1 - y0) * 1.16;
    if (w / hh < ratio) w = hh * ratio; else hh = w / ratio;
    const mid = p.w / 2; if (w > mid) { w = mid; hh = w / ratio; }
    const lo = l === f ? 0 : mid, x = Math.max(lo, Math.min(lo + mid - w, (x0 + x1 - w) / 2)), y = Math.max(0, Math.min(p.h - hh, (y0 + y1 - hh) / 2));
    return [x, y, w, hh].map(Math.floor);
  }
  const mix = (a, b, t) => { const o = {}; M.KEYS.forEach(k => { const v = (a[k] || 0) + ((b[k] || 0) - (a[k] || 0)) * t; if (v > 0) o[k] = v; }); return o; };
  const raf = (ms, step, end) => { const t0 = performance.now(); (function f(t) { const q = Math.min(1, Math.max(0, (t - t0) / ms)); step(1 - Math.pow(1 - q, 3), q); if (q < 1) requestAnimationFrame(f); else if (end) end(); })(t0); };

  /* ── דמות על המסך ── set(levels, { from, only }) מצייר, ועם from ממלא בהדרגה.
     look: האווטאר.  width: רוחב הקנבס בפיקסלים, כשצריך פחות מגודל התמונה.
     once: ציור אחד, ואז התמונות משוחררות (הקיר) */
  /* איפה כל מספר: השריר, מלפנים או מאחור, וצד אחד (0 שמאל בתמונה, 1 ימין) או באמצע */
  const SPOT = { chest: [['chest'], 'f'], delts: [['deltS', 'deltF'], 'f', 1], biceps: [['biceps'], 'f', 0], abs: [['abs'], 'f'], quads: [['quads'], 'f', 1],
    back: [['lats', 'traps'], 'b'], triceps: [['triceps'], 'b', 1], glutes: [['glutes'], 'b'], hams: [['hams'], 'b', 0], calves: [['calves'], 'b', 1] };
  function figure(el, o) {
    css();
    el.classList.add('mm-fig');
    const cv = el.querySelector('canvas') || el.appendChild(document.createElement('canvas'));
    cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', o.alt || 'מפת השרירים');
    let P = null, run = 0;
    const put = (levels, x) => {
      const img = compose(P, levels, x);
      if (!o.width || o.width >= P.w) { if (cv.width !== P.w) { cv.width = P.w; cv.height = P.h; } cv.getContext('2d').putImageData(img, 0, 0); return; }
      const t = document.createElement('canvas'); t.width = P.w; t.height = P.h; t.getContext('2d').putImageData(img, 0, 0);
      cv.width = o.width; cv.height = Math.round(o.width * P.h / P.w);
      const c = cv.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(t, 0, 0, cv.width, cv.height);
    };
    /* המספרים על הגוף. המקום נלקח מהמסגרת של השריר במפה, ולכן מתאים לכל מבנה גוף */
    let pcs = null, pcRun = 0;
    function spot([keys, view, side]) {
      const q0 = view === 'f' ? 0 : 2;
      for (const k of keys) {
        const g = (M.KEYS.indexOf(k) + 1) * 4, b = (side == null ? [q0, q0 + 1] : [q0 + side]).map(q => P.box[g + q]).filter(Boolean);
        if (b.length) return [(Math.min(...b.map(x => x[0])) + Math.max(...b.map(x => x[2]))) / 2 / P.w * 100, (Math.min(...b.map(x => x[1])) + Math.max(...b.map(x => x[3]))) / 2 / P.h * 100];
      }
      return null;
    }
    /* בגוף צר או במסך קטן מספרים שכנים נוגעים זה בזה: מרחיקים אותם, כל אחד חצי מהדרך */
    function apart(list) {
      const W = el.clientWidth || 310, H = W * P.h / P.w, big = o.size === 'lg', w = (big ? 52 : 42) / W * 100, t = (big ? 24 : 20) / H * 100;
      for (let n = 0; n < 24; n++) {
        let hit = false;
        for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
          const a = list[i], b = list[j], dx = w - Math.abs(a.x - b.x), dy = t - Math.abs(a.y - b.y); if (dx <= 0.01 || dy <= 0.01) continue;
          hit = true; const k = dx / w < dy / t ? 'x' : 'y', d = (k === 'x' ? dx : dy) / 2 + 0.05, sign = a[k] <= b[k] ? 1 : -1; a[k] -= d * sign; b[k] += d * sign;
        }
        if (!hit) break;
      }
      list.forEach(x => { x.x = Math.max(w / 2, Math.min(100 - w / 2, x.x)); });
    }
    function percents(pct, from, only) {
      if (pct) {
        el.querySelectorAll('.mm-pc').forEach(x => x.remove());      // גם של דמות קודמת באותו מקום: האווטאר נטען אחרי הכרטיס
        pcs = Object.keys(SPOT).filter(id => pct[id] != null).map(id => {
          const at = spot(SPOT[id]); if (!at) return null;
          const s = document.createElement('span'); s.className = 'mm-pc'; s.setAttribute('aria-hidden', 'true'); el.appendChild(s);
          return { id, el: s, x: at[0], y: at[1], a: from ? from[id] || 0 : pct[id], b: pct[id] };
        }).filter(Boolean);
        apart(pcs); pcs.forEach(x => { x.el.style.left = x.x.toFixed(2) + '%'; x.el.style.top = x.y.toFixed(2) + '%'; });
        const me = ++pcRun, paint = t => pcs.forEach(x => { const v = Math.floor(x.a + (x.b - x.a) * t + 1e-6); x.el.textContent = v + '%'; x.el.style.setProperty('--p', v + '%'); x.el.classList.toggle('full', v >= 100); x.el.classList.toggle('zero', !v); });
        if (!from || calm()) paint(1); else raf(1100, t => { if (me === pcRun) paint(t); });
      }
      if (pcs) pcs.forEach(x => x.el.classList.toggle('dim', !!only && only !== x.id));
    }
    const ready = pack(o.look, o.size || 'sm', o.once).then(p => { P = p; return p; });
    /* הדמות הגדולה מתמלאת עם התמונה הקטנה, ורק הפריים האחרון בגדולה: בטלפון איטי
       הרכבה אחת של הגדולה לוקחת יותר מפריים */
    const light = o.size === 'lg' ? pack(o.look, 'sm').catch(() => null) : null;
    const soft = (S, levels, x) => {
      const t = soft.c || (soft.c = document.createElement('canvas')); t.width = S.w; t.height = S.h;
      t.getContext('2d').putImageData(compose(S, levels, x), 0, 0);
      if (cv.width !== P.w) { cv.width = P.w; cv.height = P.h; }
      const c = cv.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(t, 0, 0, P.w, P.h);
    };
    return {
      el, ready,
      set(levels, x) {
        x = x || {};
        const me = ++run;
        return Promise.all([ready, light]).then(([, S]) => {
          if (me !== run) return;
          el.hidden = false; percents(x.pct, x.pctFrom, x.only);
          if (!x.from || calm()) { put(levels, x); return true; }
          raf(1100, (t, q) => { if (me !== run) return; if (S && q < 1) soft(S, mix(x.from, levels, t), x); else put(mix(x.from, levels, t), x); });
          return true;
        }).catch(() => { el.hidden = true; return false; });
      },
      /* איזו קבוצה נמצאת מתחת לאצבע (ועד 14 פיקסלים מסביב) */
      hit(ev) {
        if (!P) return null;
        const r = cv.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * P.w | 0, y = (ev.clientY - r.top) / r.height * P.h | 0;
        for (let d = 0; d <= 14; d += 2) for (const [a, b] of [[0, 0], [d, 0], [-d, 0], [0, d], [0, -d]]) {
          const X = x + a, Y = y + b;
          if (X < 0 || Y < 0 || X >= P.w || Y >= P.h) continue;
          const g = P.id[Y * P.w + X];
          if (g) return M.GROUP_OF[M.KEYS[g - 1]];
        }
        return null;
      },
    };
  }

  /* ══ מסך המפה ══
     o: { title, look, plan, logs, today, start, coach, actions: [{ label, run, sec }] } */
  function open(o) {
    css(); close();
    const now = o.today || today(), cur = M.weekStart(now), plan = M.planTally(o.plan);
    const ov = document.createElement('div');
    ov.className = 'mm-open'; ov.id = 'mm-screen';
    ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', o.title || 'מפת השרירים');
    ov.innerHTML = `<div class="mm-hdr"><h2>${h(o.title || 'מפת השרירים')}</h2><button type="button" class="mm-x" aria-label="סגירה">✕</button></div>
      <div class="mm-body"><div class="mm-in">
        <div class="mm-seg"><button type="button" data-w="${cur}">השבוע</button><button type="button" data-w="${M.addDays(cur, -7)}">שבוע שעבר</button></div>
        <div data-fig></div><p class="mm-big" data-gap></p><p class="mm-meta" data-meta></p>
        <div data-det></div><div data-rows></div>
        ${o.actions && o.actions.length ? `<div class="mm-acts">${o.actions.map((a, i) => `<button type="button" class="mm-btn${a.sec ? ' sec' : ''}" data-act="${i}">${h(a.label)}</button>`).join('')}</div>` : ''}
      </div></div>`;
    document.body.appendChild(ov);
    const keep = document.body.style.overflow; document.body.style.overflow = 'hidden'; document.body.classList.add('mm-on');
    const q = s => ov.querySelector(s), fig = figure(q('[data-fig]'), { look: o.look, size: 'lg', alt: 'הגוף מלפנים ומאחור, והשרירים שעבדו בזהב' });
    let start = o.start || cur, sel = null, done, lv = {}, pcts = {};
    fig.ready.catch(() => { q('[data-fig]').innerHTML = '<div class="mm-none">התמונה לא נטענה. הרשימה למטה מעודכנת.</div>'; q('[data-fig]').hidden = false; });

    function week(from) {
      done = M.weekTally(o.logs, start); const next = M.levels(done, plan);
      ov.querySelectorAll('[data-w]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.w === start)));
      const g = M.gap(done, plan), last = start !== cur;
      q('[data-gap]').textContent = !last ? M.gapText(g, o.coach) : !g ? '' : g.state === 'done' ? 'שבוע מלא. כל הסטים נעשו.' : g.state === 'empty' ? 'לא נרשמו אימונים בשבוע הזה.' : `נשאר חסר: ${g.label}, ${M.setsWord(g.left)}`;
      const days = M.trainedDays(o.logs, start), pd = M.planDays(o.plan).length;
      q('[data-meta]').textContent = (plan.total ? `${done.total} מתוך ${plan.total} סטים` : M.setsWord(done.total)) + ' · ' + (pd ? `${days} מתוך ${pd} אימונים` : days === 1 ? 'אימון אחד' : days + ' אימונים');
      const pct = M.percents(done, plan); fig.set(next, { from: from || lv, only: sel, pct, pctFrom: pcts }); lv = next; pcts = pct; list(); detail();
    }
    function list() {
      q('[data-rows]').innerHTML = M.rows(done, plan).map(r => `<button type="button" class="mm-row" data-g="${r.id}" aria-pressed="${sel === r.id}"><b>${r.label}</b>
        <span class="mm-bar"><i style="width:${Math.min(100, r.done / (r.plan || r.done) * 100)}%"></i></span><span class="mm-num"><b>${r.done}</b>${r.plan ? '/' + r.plan : ''}</span></button>`).join('');
    }
    function detail() {
      const box = q('[data-det]'), g = sel && M.groupById(sel);
      if (!g) { box.innerHTML = ''; return; }
      const d = done.groups[sel] || 0, p = plan.groups[sel] || 0, did = done.items[sel] || [], names = l => l.map(x => x.name).join(', ');
      const left = (plan.items[sel] || []).map(x => ({ name: x.name, sets: x.sets - ((did.find(y => y.name === x.name) || {}).sets || 0) })).filter(x => x.sets > 0);
      const li = (l, c) => l.map(x => `<div class="mm-li ${c}"><span>${h(x.name)}</span><span>${M.setsWord(x.sets)}</span></div>`).join('');
      box.innerHTML = `<div class="mm-det"><canvas></canvas><div class="mm-dt"><h3>${g.label}<span>${p ? `${d} מתוך ${p} סטים` : M.setsWord(d)}</span></h3>
        ${did.length ? `<h4>מה מילא אותו</h4>${li(did, '')}` : ''}${left.length && d < p ? `<h4>נשאר בתוכנית</h4>${li(left, 'left')}` : ''}
        ${done.helped[sel] ? `<h4>עזר גם ב</h4><p class="mm-help">${h(names(done.helped[sel]))}</p>` : ''}
        ${!did.length && !left.length && !done.helped[sel] ? '<p class="mm-help" style="margin-top:8px;">אין לו סטים בתוכנית של השבוע.</p>' : ''}</div></div>`;
      fig.ready.then(P => {
        const r = zoomRect(P, M.groupById(sel).keys, 1.6), c = box.querySelector('canvas'); if (!c) return;
        if (!r) { c.remove(); return; }
        c.width = r[2]; c.height = r[3]; c.getContext('2d').putImageData(compose(P, lv, { rect: r, only: sel }), 0, 0);
      }).catch(() => { const c = box.querySelector('canvas'); if (c) c.remove(); });
    }
    function pick(g, scroll) {
      sel = g === sel ? null : g; fig.set(lv, { only: sel }); list(); detail();
      if (sel && scroll) { const b = q('.mm-det'); if (b && b.scrollIntoView) b.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'nearest' }); }
    }
    const key = e => { if (e.key === 'Escape') close(); };
    ov.addEventListener('click', e => {
      const t = e.target, b = t.closest('button');
      if (t.closest('.mm-x')) return close();
      if (b && b.dataset.w) { start = b.dataset.w; return week(); }
      if (b && b.dataset.g) return pick(b.dataset.g, true);
      if (b && b.dataset.act) { const a = o.actions[+b.dataset.act]; close(); return a.run(); }
      if (t.closest('[data-fig]')) { const g = fig.hit(e); if (g) pick(g, true); else if (sel) pick(sel); }
    });
    document.addEventListener('keydown', key);
    ov._done = () => { document.removeEventListener('keydown', key); document.body.style.overflow = keep; document.body.classList.remove('mm-on'); };
    week({});
    q('.mm-x').focus({ preventScroll: true });
  }
  function close() { const ov = document.getElementById('mm-screen'); if (ov) { ov._done(); ov.remove(); dropLarge(); } }

  /* ══ הכרטיס בבית ══ מצויר מ-renderLauncher, שנקרא הרבה: כשדבר לא השתנה לא מציירים שוב */
  function homeCard(el, o) {
    if (!el) return;
    const now = o.today || today(), start = M.weekStart(now), plan = M.planTally(o.plan), done = M.weekTally(o.logs, start);
    if (!plan.total && !done.total) { el.style.display = 'none'; el.innerHTML = ''; el._sig = ''; return; }
    const lv = M.levels(done, plan), who = window.Avatar.key(o.look), sig = JSON.stringify([start, who, lv, done.total, plan.total]);
    el.style.display = '';
    if (el._sig === sig) return;
    css();
    const first = !el._sig; el._sig = sig;
    if (first) {
      el.innerHTML = `<button type="button" class="mm-card" aria-label="מפת השרירים של השבוע"><span class="mm-top"><span class="mm-t">השרירים שלי השבוע</span><span class="mm-n" data-n></span></span><span class="mm-fig" style="display:block" data-f></span><span class="mm-gap" style="display:block" data-g></span></button>`;
      el._fig = null;
    }
    el.querySelector('button').onclick = o.onOpen;
    el.querySelector('[data-n]').innerHTML = `<b>${done.total}</b>${plan.total ? ' מתוך ' + plan.total : ''} סטים`;
    el.querySelector('[data-g]').textContent = M.gapText(M.gap(done, plan));
    if (!el._fig || el._who !== who) { el._fig = figure(el.querySelector('[data-f]'), { look: o.look }); el._who = who; }
    /* בלי תמונה הכרטיס יורד, והציור הבא של הבית מנסה שוב */
    const pct = M.percents(done, plan);
    el._fig.set(lv, { from: el._lv || {}, pct, pctFrom: el._pct || {} }).then(ok => { if (ok === false) { el.style.display = 'none'; el.innerHTML = ''; el._sig = ''; el._lv = null; if (o.onHide) o.onHide(); } });
    el._lv = lv; el._pct = pct;
  }

  /* ══ באימון ══ המלא כאן הוא האימון עצמו: כשכל הסטים שלו סומנו, כל השרירים שלו בזהב */
  /* באימון אחד שריר שרק עוזר מקבל מעט סטים ומתמלא ראשון. לכן הוא נעצר בברונזה */
  const HELPER = 0.4;
  let live = null;   // { fig, lv, plan, look, sharp }
  function sessionTally(ws, doneOnly) { return M.tally(((ws && ws.exercises) || []).map(e => ({ name: e.name, demo_ex_id: e.demo_ex_id, sets: e.sets })), doneOnly); }
  function sessionStrip(ws, look) {
    const body = document.getElementById('session-body');
    if (!body || !ws) return;
    css();
    const plan = sessionTally(ws, false); if (!Object.keys(plan.groups).length) { live = null; return; }
    const el = document.createElement('div'); el.className = 'mm-strip'; el.id = 'mm-strip';
    el.innerHTML = '<div data-f></div><div><b class="mm-t">השרירים של האימון</b><div class="mm-chips"></div></div>';
    const old = document.getElementById('mm-strip'); if (old) old.remove();
    const prog = body.querySelector('.wui-prog');   // מתחת לכותרת ולפס ההתקדמות
    if (prog) prog.after(el); else body.insertBefore(el, body.firstChild);
    const lv = M.levels(sessionTally(ws, 'ticked'), plan, HELPER);
    live = { fig: figure(el.firstChild, { look }), lv, plan, look, sharp: null };
    live.fig.set(lv).then(ok => { if (ok === false) el.classList.add('nofig'); }); chips(sessionTally(ws, 'ticked'));
    /* התקריב של ההבזק מהתמונה הגדולה. נטענת אחרי שהאימון כבר על המסך; עד אז הקטנה */
    const me = live;
    setTimeout(() => { if (live === me) pack(look, 'lg').then(P => { me.sharp = P; }, () => {}); }, 1500);
  }
  function chips(done) {
    const el = document.querySelector('#mm-strip .mm-chips'); if (!el || !live) return;
    el.innerHTML = M.rows(done, live.plan).map(r => `<span class="mm-chip${r.done >= r.plan ? ' full' : r.done ? ' on' : ''}">${r.label} ${r.done}/${r.plan}</span>`).join('');
  }
  /* אחרי כל סימון. סט שסומן: הבזק של השריר שלו. ביטול סימון: רק מתעדכן */
  function onSet(ws, ei, marked) {
    if (!live || !ws) return;
    const done = sessionTally(ws, 'ticked'), lv = M.levels(done, live.plan, HELPER), from = live.lv;
    live.lv = lv; live.fig.set(lv, { from }); chips(done);
    const ex = ws.exercises[ei], r = ex && M.resolve(ex.name, ex.demo_ex_id);
    if (marked && r && r.d.length) pop(M.GROUP_OF[r.d[0]], r.d, from, lv, done);
  }
  const SIDES = ['delts', 'biceps', 'triceps', 'forearm', 'calves'];
  let popT = 0;
  function pop(gid, keys, from, to, done) {
    const me = live;
    (me.sharp ? Promise.resolve(me.sharp) : pack(me.look, 'sm')).then(P => {
      const r = zoomRect(P, keys, 1.6, SIDES.includes(gid)); if (!r || me !== live) return;
      let el = document.getElementById('mm-pop');
      if (!el) { el = document.createElement('div'); el.id = 'mm-pop'; el.className = 'mm-pop'; el.setAttribute('aria-hidden', 'true'); document.body.appendChild(el); }
      const p = me.plan.groups[gid] || 0, d = done.groups[gid] || 0;
      el.innerHTML = `<canvas width="${r[2]}" height="${r[3]}"></canvas><div>${M.groupById(gid).label}<span>${d} מתוך ${p}</span></div>`;
      const c = el.firstChild.getContext('2d'), draw = (lv, f) => c.putImageData(compose(P, lv, { rect: r, flash: f }), 0, 0);
      draw(from); requestAnimationFrame(() => el.classList.add('on'));
      clearTimeout(popT); popT = setTimeout(() => el.classList.remove('on'), 1900);
      if (calm()) { draw(to); return; }
      raf(1000, (t, q) => { const f = {}; keys.forEach(k => { f[k] = Math.sin(Math.PI * q); }); draw(mix(from, to, t), f); });
    }).catch(() => {});
  }
  function endSession() { live = null; const p = document.getElementById('mm-pop'); if (p) p.remove(); clearTimeout(popT); dropLarge(); }

  /* ══ קיר המתאמנים ══
     o: { rows(start) → שורות של MuscleMap.wallRow, today, onOpen(row), title } */
  const FILTERS = [['all', 'כולם'], ['gone', 'נעלמו'], ['idle', 'עוד לא התחילו'], ['on', 'באמצע'], ['done', 'סיימו']];
  function wall(el, o) {
    css();
    const cur = M.weekStart(o.today || today()); let start = cur, fil = 'all', io = null;
    const seen = new WeakMap();
    function draw() {
      const all = M.sortWall(o.rows(start)), rows = all.filter(r => r.status !== 'silent'), quiet = all.filter(r => r.status === 'silent');
      const n = k => k === 'all' ? rows.length : rows.filter(r => r.status === k).length;
      if (fil !== 'all' && !n(fil)) fil = 'all';
      const show = rows.filter(r => fil === 'all' || r.status === fil);
      el.innerHTML = `<div class="mm-wall"><div class="mm-tools"><div class="mm-fil">${FILTERS.filter(f => f[0] === 'all' || n(f[0])).map(f => `<button type="button" data-f="${f[0]}" aria-pressed="${fil === f[0]}">${f[1]} ${n(f[0])}</button>`).join('')}</div>
        <div class="mm-seg"><button type="button" data-w="${cur}" aria-pressed="${start === cur}">השבוע</button><button type="button" data-w="${M.addDays(cur, -7)}" aria-pressed="${start !== cur}">שבוע שעבר</button></div></div>
        ${show.length ? `<div class="mm-grid">${show.map((r, i) => `<button type="button" class="mm-p ${r.status}" data-i="${i}"><span class="mm-fig" style="display:block"></span><strong>${h(r.name)}</strong><small>${r.planned ? `${r.days} מתוך ${r.planned} אימונים` : r.days === 1 ? 'אימון אחד' : r.days + ' אימונים'}</small><em>${h(M.wallText(r))}</em></button>`).join('')}</div>`
          : '<div class="mm-none">אין עדיין אימונים רשומים אצל המתאמנים שלך.<br>ברגע שמישהו ירשום אימון, הגוף שלו יידלק כאן.</div>'}
        ${quiet.length ? `<div class="mm-silent"><b>לא רשמו אימון ב-5 השבועות האחרונים (${quiet.length}):</b> ${quiet.map(r => h(r.name)).join(', ')}</div>` : ''}</div>`;
      if (io) io.disconnect();
      const paint = b => { if (seen.has(b)) return; seen.set(b, 1); const r = show[+b.dataset.i]; figure(b.querySelector('.mm-fig'), { look: r.look, width: 330, once: true, alt: 'השרירים שעבדו אצל ' + r.name }).set(r.levels); };
      const cards = el.querySelectorAll('.mm-p');
      if (!window.IntersectionObserver) { cards.forEach(paint); return; }
      /* כרטיס אחד בכל פריים, כדי שהגלילה תישאר חלקה */
      const wait = []; let busy = false;
      const next = () => { const c = wait.shift(); if (!c) { busy = false; return; } if (c.isConnected) paint(c); requestAnimationFrame(next); };
      io = new IntersectionObserver(l => { l.forEach(x => { if (x.isIntersecting) { io.unobserve(x.target); wait.push(x.target); } }); if (!busy && wait.length) { busy = true; requestAnimationFrame(next); } }, { rootMargin: '300px' });
      cards.forEach(c => io.observe(c));
      el.onclick = e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.w) { start = b.dataset.w; draw(); } else if (b.dataset.f) { fil = b.dataset.f; draw(); } else if (b.dataset.i) o.onOpen(show[+b.dataset.i], start);
      };
    }
    draw();
  }

  /* הקיר נסגר: כל מבני הגוף שנטענו בו משתחררים */
  const endWall = () => { drop('sm'); dropLarge(); };

  window.MuscleUI = Object.freeze({ css, open, close, endWall, homeCard, sessionStrip, onSet, endSession, wall, figure, compose, zoomRect });
})();
