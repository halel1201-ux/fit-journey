/* ══ 🖼️ צפייה בתמונה בתוך האפליקציה — משותף למאמן (coach.html) ולמתאמן (dashboard.html) ══
   תמונות בצ'אט, בקבוצה, בפיד, בצ'ק-אין ובבדיקות הדם הוצגו כקישור עם
   target="_blank". בדפדפן זה פותח לשונית, אבל באפליקציה (Capacitor)
   קישור לכתובת חיצונית (האחסון של Supabase) נפתח בספארי / בכרום,
   והמשתמש יוצא מהאפליקציה.

   מכאן: מאזין אחד ללחיצות בכל הדף. לחיצה על קישור לתמונה נעצרת,
   והתמונה נפתחת כאן, במסך מלא, עם זום (צביטה או הקשה כפולה), שמירה
   ושיתוף, וסגירה ב-✕, בלחיצה על הרקע או ב-Esc.
   קישור שלא מוביל לתמונה (PDF, וואטסאפ, סרטון) ממשיך כרגיל.
   כדי שקישור לתמונה ייפתח בחוץ בכל זאת: data-no-viewer. */
(function () {
  const IMG_RE = /\.(jpe?g|png|gif|webp|heic|heif|avif)$/i;

  /* הסיומת נבדקת על הנתיב בלבד, כך שקישור חתום (?token=...) עדיין מזוהה */
  function isImageUrl(href) {
    if (!href) return false;
    if (/^data:/i.test(href)) return /^data:image\//i.test(href);
    try {
      const u = new URL(href, 'https://x.invalid/');
      if (!/^(https?|blob):$/.test(u.protocol)) return false;
      return IMG_RE.test(decodeURIComponent(u.pathname));
    } catch (e) { return false; }
  }

  let ov = null, img = null, url = '';
  let scale = 1, tx = 0, ty = 0;
  const pts = new Map();
  let pinch = null, pan = null, lastTap = 0, moved = false, downOnImg = false;

  function apply() {
    img.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + scale + ')';
    img.style.cursor = scale > 1 ? 'grab' : 'zoom-in';
  }
  function reset() { scale = 1; tx = 0; ty = 0; apply(); }
  /* זום סביב נקודה במסך: הנקודה שמתחת לאצבע נשארת במקומה */
  function zoomAt(ns, cx, cy) {
    ns = Math.max(1, Math.min(5, ns));
    const r = ov.getBoundingClientRect();
    const ox = cx - (r.left + r.width / 2), oy = cy - (r.top + r.height / 2);
    tx = ox - (ox - tx) * (ns / scale);
    ty = oy - (oy - ty) * (ns / scale);
    scale = ns;
    if (scale === 1) { tx = 0; ty = 0; }
    apply();
  }

  /* התמונה ממלאת את המסך עם object-fit:contain, ולכן הפסים שמסביב
     הם חלק מאלמנט ה-img. כאן בודקים אם הנקודה על התמונה עצמה. */
  function onPicture(x, y) {
    const r = img.getBoundingClientRect();
    const nw = img.naturalWidth, nh = img.naturalHeight;
    if (!nw || !nh) return false;
    const k = Math.min(r.width / nw, r.height / nh);
    const w = nw * k, h = nh * k;
    const left = r.left + (r.width - w) / 2, top = r.top + (r.height - h) / 2;
    return x >= left && x <= left + w && y >= top && y <= top + h;
  }

  function build() {
    ov = document.createElement('div');
    ov.id = 'img-viewer';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.setAttribute('aria-label', 'תמונה');
    ov.style.cssText = 'position:fixed;inset:0;z-index:100000;background:#000;display:none;' +
      'overflow:hidden;touch-action:none;-webkit-user-select:none;user-select:none;';
    const btn = 'background:rgba(255,255,255,0.12);border:1px solid rgba(255,255,255,0.22);color:#fff;' +
      'border-radius:999px;padding:8px 15px;font-family:Heebo,sans-serif;font-size:0.85rem;font-weight:800;cursor:pointer;';
    ov.innerHTML =
      '<img alt="" draggable="false" style="position:absolute;inset:0;width:100%;height:100%;' +
      'object-fit:contain;transform-origin:center center;will-change:transform;">' +
      '<div data-bar style="position:absolute;top:0;left:0;right:0;display:flex;gap:8px;justify-content:space-between;' +
      'align-items:center;padding:calc(env(safe-area-inset-top,0px) + 12px) 14px 12px;' +
      'background:linear-gradient(rgba(0,0,0,0.7),rgba(0,0,0,0));">' +
      '<button type="button" data-x aria-label="סגור" style="' + btn + 'font-size:1rem;padding:7px 14px;">✕</button>' +
      '<button type="button" data-s style="' + btn + '">⬇ שמור / שתף</button></div>';
    document.body.appendChild(ov);
    img = ov.querySelector('img');
    ov.querySelector('[data-x]').onclick = close;
    ov.querySelector('[data-s]').onclick = save;

    ov.addEventListener('pointerdown', e => {
      if (e.target.closest('[data-bar]')) return;
      if (ov.setPointerCapture) { try { ov.setPointerCapture(e.pointerId); } catch (_) {} }
      if (!pts.size) downOnImg = onPicture(e.clientX, e.clientY);   /* אחרי setPointerCapture היעד של pointerup הוא תמיד ov */
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = false;
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, s: scale, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
        pan = null;
      } else if (pts.size === 1 && scale > 1) {
        pan = { x: e.clientX, y: e.clientY, tx, ty };
      }
    });
    ov.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return;
      const p = pts.get(e.pointerId);
      if (Math.abs(e.clientX - p.x) + Math.abs(e.clientY - p.y) > 6) moved = true;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pts.size === 2) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        zoomAt(pinch.s * d / pinch.d, pinch.cx, pinch.cy);
      } else if (pan) {
        tx = pan.tx + (e.clientX - pan.x); ty = pan.ty + (e.clientY - pan.y); apply();
      }
    });
    const up = e => {
      if (!pts.has(e.pointerId)) return;
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (pts.size === 1 && scale > 1) {        /* אצבע אחת נשארה אחרי צביטה: ממשיכים להזיז ממנה */
        const [p] = [...pts.values()];
        pan = { x: p.x, y: p.y, tx, ty };
        moved = true;
      }
      if (pts.size === 0) {
        pan = null;
        if (e.type === 'pointercancel' || moved) return;
        const now = Date.now();
        if (now - lastTap < 300) {            /* הקשה כפולה: זום פנימה / חזרה */
          lastTap = 0;
          if (scale > 1) reset(); else zoomAt(2.5, e.clientX, e.clientY);
        } else {
          lastTap = now;
          /* הקשה אחת על הרקע (לא על התמונה) סוגרת, כשאין זום */
          if (!downOnImg && scale === 1) setTimeout(() => { if (lastTap === now) close(); }, 300);
        }
      }
    };
    ov.addEventListener('pointerup', up);
    ov.addEventListener('pointercancel', up);
    ov.addEventListener('wheel', e => { e.preventDefault(); zoomAt(scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY); }, { passive: false });
  }

  function onKey(e) { if (e.key === 'Escape') close(); }

  function open(href) {
    if (!href) return;
    if (!ov) build();
    url = href;
    pts.clear(); pinch = null; pan = null; lastTap = 0;
    img.src = href;
    reset();
    ov.style.display = 'block';
    document.addEventListener('keydown', onKey);
  }

  function close() {
    if (!ov || ov.style.display === 'none') return;
    ov.style.display = 'none';
    img.removeAttribute('src');
    pts.clear(); pinch = null; pan = null;
    document.removeEventListener('keydown', onKey);
  }

  /* שמירה: שיתוף כקובץ (בטלפון זה פותח "שמור תמונה" / וואטסאפ).
     בלי שיתוף קבצים — הורדה רגילה. ואם גם זה נכשל, ההוראה
     ללחוץ לחיצה ארוכה על התמונה. */
  async function save() {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error('http ' + res.status);
      const blob = await res.blob();
      const type = blob.type || 'image/jpeg';
      const ext = (type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
      const file = new File([blob], 'image-' + Date.now() + '.' + ext, { type });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file] });
        return;
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = file.name;
      a.setAttribute('data-no-viewer', '');
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch (e) {
      if (e && e.name === 'AbortError') return;   /* המשתמש סגר את חלון השיתוף */
      alert('לא הצלחתי לשמור. אפשר ללחוץ לחיצה ארוכה על התמונה ולשמור משם.');
    }
  }

  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('click', e => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target && e.target.closest && e.target.closest('a[href]');
      if (!a || a.hasAttribute('data-no-viewer') || a.hasAttribute('download')) return;
      if (!isImageUrl(a.getAttribute('href'))) return;
      e.preventDefault();
      e.stopPropagation();
      open(a.href);
    }, true);
  }

  window.ImgViewer = { isImageUrl, open, close };
})();
