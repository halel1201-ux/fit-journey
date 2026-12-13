/* ══ 🖨️ מסמך כתמונה ו-PDF — משותף למאמן (coach.html) ולמתאמן (dashboard.html) ══
   רשימת בדיקות דם וקבלה צריכות לצאת כקובץ אמיתי — תמונה (PNG) או
   PDF — שאפשר לשלוח בוואטסאפ או לשמור, בדפדפן, באייפון ובאנדרואיד.
   בלי פלאגין חדש באפליקציה ובלי ספרייה: כל מסמך מצויר כאן ישר על
   קנבס (עברית מימין לשמאל, Heebo, לוגו המאמן), וה-PDF נבנה ביד
   מתמונות ה-JPEG של העמודים (PDF מינימלי, תמונה לכל עמוד).

   החלק הטהור (פריסה, עטיפת שורות, בניית ה-PDF, בחירת הכפתורים) נבדק
   ב-tests/doc-image.test.mjs בלי דפדפן. לכן שום דבר כאן לא נוגע
   ב-document בזמן הטעינה. */
(function () {
  const HEB = /[֐-׿]/;

  /* עטיפה חמדנית לפי רווחים. מילה שרחבה מהשורה לבדה (קישור, מספר
     ארוך בלי רווח) נשברת לפי תווים — אחרת היא נחתכת בקצה הדף.
     שורה חדשה בטקסט נשמרת (הערות בקבלה). */
  function wrapLines(text, maxW, measure) {
    const paras = String(text == null ? '' : text).split(/\r?\n/);
    const out = [];
    paras.forEach(par => {
      const s = par.replace(/\s+/g, ' ').trim();
      if (!s) { out.push(''); return; }
      let cur = '';
      for (const w of s.split(' ')) {
        const tryLine = cur ? cur + ' ' + w : w;
        if (measure(tryLine) <= maxW) { cur = tryLine; continue; }
        if (cur) { out.push(cur); cur = ''; }
        if (measure(w) <= maxW) { cur = w; continue; }
        let part = '';
        for (const ch of Array.from(w)) {
          if (part && measure(part + ch) > maxW) { out.push(part); part = ch; }
          else part += ch;
        }
        cur = part;
      }
      if (cur) out.push(cur);
    });
    /* שורות ריקות בקצוות לא תופסות מקום; טקסט ריק לגמרי → [''] */
    while (out.length > 1 && out[out.length - 1] === '') out.pop();
    while (out.length > 1 && out[0] === '') out.shift();
    return out.length ? out : [''];
  }

  /* כיוון לכל שורה בנפרד: "ALT (GPT)" בכיוון ימין-לשמאל היה מציג את
     הסוגריים הפוכים. שורה בלי אות עברית — משמאל לימין. */
  function dirOf(text) { return HEB.test(String(text || '')) ? 'rtl' : 'ltr'; }

  function parseHex(hex) {
    const s = String(hex || '').trim().replace('#', '');
    const full = s.length === 3 ? s.split('').map(c => c + c).join('') : s;
    if (!/^[0-9a-f]{6}$/i.test(full)) return null;
    return [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16));
  }

  /* מאמן שבחר צבע כהה (כחול נייבי, שחור) היה מקבל כותרות שלא רואים
     על הרקע הכהה. מתחת לבהירות 0.18 מערבבים 55% לבן; צבע בהיר נשאר. */
  function readableOn(hex) {
    const rgb = parseHex(hex);
    if (!rgb) return hex;
    const lin = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    const L = 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
    if (L >= 0.18) return hex;
    return '#' + rgb.map(c => Math.round(c + (255 - c) * 0.55).toString(16).padStart(2, '0')).join('');
  }

  function rgba(hex, a) {
    const rgb = parseHex(hex) || [128, 128, 128];
    return 'rgba(' + rgb.join(',') + ',' + a + ')';
  }

  /* פריסה לעמודות ולעמודים. blocks = [{ h, keepNext }] בפיקסלים.
     מחזיר pages[עמוד][עמודה][אינדקס בלוק]. עמודה 0 היא הימנית.
     כותרת חלק (keepNext) לא נשארת לבד בתחתית: אם היא והפריט שאחריה
     לא נכנסים — שתיהן עוברות לעמודה הבאה. בלוק גבוה מעמודה שלמה
     מקבל עמודה ריקה משלו, כך שהלולאה תמיד מתקדמת. */
  function flowOnce(blocks, idx, colH) {
    const columns = [];
    let col = [], used = 0;
    for (let k = 0; k < idx.length; k++) {
      const i = idx[k];
      const h = blocks[i].h;
      if (col.length) {
        let need = h;
        if (blocks[i].keepNext && k + 1 < idx.length) need += blocks[idx[k + 1]].h;
        if (used + need > colH) { columns.push(col); col = []; used = 0; }
      }
      col.push(i);
      used += h;
    }
    if (col.length) columns.push(col);
    return columns;
  }

  function flowColumns(blocks, o) {
    const cols = Math.max(1, (o && o.cols) || 1);
    const colH = (o && o.colH) || 1;
    if (!blocks || !blocks.length) return [];
    const columns = flowOnce(blocks, blocks.map((_, i) => i), colH);
    const pages = [];
    for (let i = 0; i < columns.length; i += cols) pages.push(columns.slice(i, i + cols));
    /* איזון של העמוד האחרון בלבד: בלי זה רשימה קצרה ממלאת עמודה
       ימנית אחת עד הסוף ומשאירה את השמאלית כמעט ריקה */
    const last = pages[pages.length - 1];
    const idx = [].concat(...last);
    if (cols === 2 && idx.length > 1) {
      const T = idx.reduce((s, i) => s + blocks[i].h, 0);
      const tallest = Math.max(...idx.map(i => blocks[i].h));
      for (let L = Math.max(Math.ceil(T / 2), tallest); L <= colH; L += 10) {
        const c = flowOnce(blocks, idx, L);
        if (c.length <= 2) { pages[pages.length - 1] = c; break; }
      }
    }
    return pages;
  }

  /* PDF מינימלי ביד: תמונת JPEG לכל עמוד (DCTDecode — ה-JPEG נכנס
     כמו שהוא, בלי לפענח). בתים בלבד, בלולאת charCode, כדי שיעבוד
     בכל דפדפן ובבדיקות. רוחב העמוד A4 ‏(595.28pt), הגובה לפי התמונה. */
  function buildPdf(pages) {
    const parts = [];
    let len = 0;
    const offsets = [];
    const bytes = s => {
      const b = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255;
      parts.push(b); len += b.length;
    };
    const raw = b => { parts.push(b); len += b.length; };
    const obj = (num, body) => { offsets[num] = len; bytes(num + ' 0 obj\n' + body + '\nendobj\n'); };

    const n = pages.length;
    const size = 3 + 3 * n;
    bytes('%PDF-1.4\n%');
    raw(new Uint8Array([0xFF, 0xFF, 0xFF, 0xFF]));   // סימן שהקובץ בינארי
    bytes('\n');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Kids [' + pages.map((_, i) => (3 + 3 * i) + ' 0 R').join(' ') + '] /Count ' + n + ' >>');
    pages.forEach((p, i) => {
      const P = 3 + 3 * i, C = 4 + 3 * i, I = 5 + 3 * i;
      const PH = (595.28 * p.h / p.w).toFixed(2);
      obj(P, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 ' + PH + '] /Resources << /XObject << /Im0 ' + I +
        ' 0 R >> >> /Contents ' + C + ' 0 R >>');
      const content = 'q 595.28 0 0 ' + PH + ' 0 0 cm /Im0 Do Q';
      obj(C, '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream');
      offsets[I] = len;
      bytes(I + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + p.w + ' /Height ' + p.h +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.jpeg.length + ' >>\nstream\n');
      raw(p.jpeg);
      bytes('\nendstream\nendobj\n');
    });
    const xref = len;
    let x = 'xref\n0 ' + size + '\n0000000000 65535 f \n';
    for (let k = 1; k < size; k++) x += String(offsets[k]).padStart(10, '0') + ' 00000 n \n';
    bytes(x);
    bytes('trailer\n<< /Size ' + size + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
    const out = new Uint8Array(len);
    let at = 0;
    parts.forEach(b => { out.set(b, at); at += b.length; });
    return out;
  }

  /* אילו כפתורים מוצגים, לפי מה שהמכשיר יודע לעשות:
     - שיתוף קבצים קיים (אייפון, אנדרואיד בדפדפן) → שתף כתמונה / כ-PDF.
     - בדפדפן (לא באפליקציה) → גם שמירה רגילה.
     - באפליקציית האנדרואיד אין שיתוף ואין הורדה: הקובץ עולה ונפתח
       בכרום בקישור רגיל. תמונה רק כשיש עמוד אחד.
     - שליחה בצ'אט כשהמסך שפתח את המסמך יודע לשלוח. */
  function pickActions(env) {
    const e = env || {};
    const a = [];
    if (e.shareImg) a.push('share-img');
    if (e.sharePdf) a.push('share-pdf');
    if (!e.native) a.push('save-img', 'save-pdf');
    if (e.native && !e.shareImg && e.hasUpload) {
      a.push('open-pdf');
      if (e.pages === 1) a.push('open-img');
    }
    if (e.hasChat) a.push('chat');
    return a;
  }

  window.DocImage = { wrapLines, dirOf, readableOn, rgba, flowColumns, buildPdf, pickActions };
})();
