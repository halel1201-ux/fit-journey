/* ══ 🩸 בדיקות דם — חלק משותף למאמן (coach.html) ולמתאמן (dashboard.html) ══
   המאמן מבקש בדיקות עם תאריך יעד, המתאמן מעלה צילום או PDF.
   הקבצים בתיקייה פרטית (blood-tests): מידע רפואי לא יושב בתיקייה
   ציבורית. כל קובץ נפתח בקישור חתום לשעה, שנוצר כשהרשימה מוצגת,
   כך שהלחיצה היא קישור רגיל ולא חלון שנפתח אחרי המתנה (אייפון חוסם
   חלון כזה). הטבלה והמדיניות: supabase/migrations/2026-12-08_blood_tests.sql */
(function () {
  const BUCKET = 'blood-tests';
  const MAX_FILES = 10;
  const MAX_BYTES = 15 * 1024 * 1024;
  const OK_TYPES = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/;

  const esc = s => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function today() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function dateTxt(d) {
    if (!d) return '';
    return new Date(String(d).slice(0, 10) + 'T12:00:00')
      .toLocaleDateString('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric' });
  }
  function daysLeft(d) {
    const t = new Date(today() + 'T12:00:00'), x = new Date(String(d).slice(0, 10) + 'T12:00:00');
    return Math.round((x - t) / 86400000);
  }
  /* "עוד 5 ימים" / "היום" / "באיחור של 2 ימים" — רק לבקשה שעוד מחכה */
  function dueHtml(r) {
    if (!r.due_date) return '';
    let s = '📅 עד ' + esc(dateTxt(r.due_date));
    if (r.status === 'requested') {
      const n = daysLeft(r.due_date);
      if (n < 0) s += ' · <b style="color:#f87171;">באיחור של ' + (n === -1 ? 'יום' : (-n) + ' ימים') + '</b>';
      else if (n === 0) s += ' · <b style="color:#fbbf24;">היום</b>';
      else if (n === 1) s += ' · <b style="color:#fbbf24;">מחר</b>';
      else s += ' · עוד ' + n + ' ימים';
    }
    return s;
  }
  const STATUS = {
    requested: ['ממתין לתוצאות', '#fbbf24'],
    uploaded:  ['התוצאות הועלו', '#60a5fa'],
    reviewed:  ['המאמן עבר עליהן ✓', '#4ade80'],
  };
  function badge(r) {
    const s = STATUS[r.status] || STATUS.requested;
    return '<span style="display:inline-block;padding:2px 9px;border-radius:999px;font-size:0.7rem;font-weight:800;' +
      'color:' + s[1] + ';border:1px solid ' + s[1] + '66;background:' + s[1] + '1a;">' + s[0] + '</span>';
  }

  /* הקבצים: תמונה מוצגת כתמונה קטנה, PDF כאריח. href/src ריקים עד
     ש-hydrate מחליף אותם בקישור החתום. */
  function filesHtml(r) {
    const files = Array.isArray(r.files) ? r.files : [];
    if (!files.length) return '';
    return '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;">' + files.map((f, i) => {
      const isPdf = /pdf/i.test(f.type || '') || /\.pdf$/i.test(f.name || '');
      const name = esc(f.name || ('קובץ ' + (i + 1)));
      const shown = esc(String(f.name || ('קובץ ' + (i + 1))).replace(/\.(pdf|jpe?g|png|webp|heic|heif)$/i, ''));
      const inner = isPdf
        ? '<div style="width:64px;height:64px;display:flex;align-items:center;justify-content:center;font-size:1.7rem;">📄</div>'
        : '<img data-bt-img="' + esc(f.path) + '" alt="' + name + '" style="width:64px;height:64px;object-fit:cover;border-radius:8px;display:block;background:#1a1a1a;"/>';
      return '<a data-bt-path="' + esc(f.path) + '" target="_blank" rel="noopener" title="' + name + '" ' +
        'style="display:block;width:76px;text-decoration:none;color:#bbb;text-align:center;font-size:0.62rem;line-height:1.25;' +
        'padding:6px;border-radius:10px;border:1px solid rgba(255,255,255,0.1);background:rgba(255,255,255,0.03);">' +
        inner + '<div style="margin-top:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + shown + '</div></a>';
    }).join('') + '</div>';
  }

  /* קישורים חתומים לכל הקבצים שבתוך container, בבקשה אחת */
  async function hydrate(sb, container) {
    if (!container) return;
    const els = [...container.querySelectorAll('[data-bt-path],[data-bt-img]')];
    const paths = [...new Set(els.map(e => e.getAttribute('data-bt-path') || e.getAttribute('data-bt-img')))];
    if (!paths.length) return;
    try {
      const { data, error } = await sb.storage.from(BUCKET).createSignedUrls(paths, 3600);
      if (error || !data) return;
      const map = {};
      data.forEach(d => { if (d && d.signedUrl) map[d.path] = d.signedUrl; });
      els.forEach(e => {
        const p = e.getAttribute('data-bt-path');
        const im = e.getAttribute('data-bt-img');
        if (p && map[p]) e.href = map[p];
        if (im && map[im]) e.src = map[im];
      });
    } catch (e) { /* בלי קישור — הקובץ פשוט לא נפתח, שאר המסך עובד */ }
  }

  /* בודק קבצים לפני העלאה. מחזיר { ok:[], bad:[] } */
  function check(fileList) {
    const ok = [], bad = [];
    [...(fileList || [])].forEach(f => {
      if (!OK_TYPES.test(f.type || '') && !/\.(pdf|jpe?g|png|webp|heic|heif)$/i.test(f.name || '')) bad.push(f.name + ' (סוג קובץ)');
      else if (f.size > MAX_BYTES) bad.push(f.name + ' (מעל 15MB)');
      else ok.push(f);
    });
    return { ok: ok.slice(0, MAX_FILES), bad };
  }

  /* מעלה לתיקייה <מייל המתאמן>/<מזהה הבקשה>/ ומחזיר את רשומות הקבצים
     שהצליחו. לא דורס: כל קובץ מקבל שם חדש. */
  async function upload(sb, clientEmail, rowId, files) {
    const out = [];
    const ts = Date.now();
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      const isPdf = /pdf/i.test(f.type || '') || /\.pdf$/i.test(f.name || '');
      const ext = isPdf ? 'pdf' : ((String(f.type || '').split('/')[1] || 'jpg').replace('jpeg', 'jpg'));
      const type = f.type || (isPdf ? 'application/pdf' : 'image/jpeg');
      const path = clientEmail + '/' + rowId + '/' + ts + '_' + i + '.' + ext;
      const { error } = await sb.storage.from(BUCKET).upload(path, f, { upsert: false, contentType: type });
      if (!error) out.push({ path, name: (f.name || ('קובץ ' + (i + 1))).slice(0, 120), type, size: f.size, at: new Date().toISOString() });
    }
    return out;
  }

  async function removeFiles(sb, paths) {
    if (!paths || !paths.length) return;
    try { await sb.storage.from(BUCKET).remove(paths); } catch (e) {}
  }

  window.BloodTests = { esc, today, dateTxt, daysLeft, dueHtml, badge, filesHtml, hydrate, check, upload, removeFiles, MAX_FILES };
})();
