/* ══ תצוגת התוכנית והאימון — בעיצוב החוברת ══

   התוכנית הוצגה כאקורדיון של ימים, וכל יום כרשימת שורות "4×12". המתאמן
   לא ראה מה הדגש בכל תרגיל, איך מבצעים את הטכניקה, ומה היה בפעם הקודמת
   עד שפתח את האימון — והחוברת המודפסת, עם כל ההסברים, נשארה מחוץ
   לאפליקציה.

   כאן אותה תוכנית בעיצוב של החוברת ושל פאנל המאמן:
   - כל אימון הוא כרטיס, ולחיצה פותחת אותו במסך משלו.
   - בכל תרגיל: הדגשים, הטכניקות (לחיצה = ההסבר המלא), ו"פירוט מלא"
     כשהמאמן כתב אותו (ex.details).
   - בכל סט: ק"ג וחזרות, והמספרים מהפעם הקודמת באפור. ✓ על שורה ריקה
     שומר את המספרים האפורים כמו שהם.
   - טיימר מובנה לאיזומיקס מתקדם ולאיזובראסט, לפי ההגדרה של השיטה.

   המודול רק מצייר. המצב (workoutSession), השמירה (persistWorkout),
   הסימון (toggleSet), טיימר המנוחה והשליחה נשארים בדשבורד כפי שהיו,
   והמזהים שהם נשענים עליהם (sr-, wt-, ‎.s-inp, ‎.btn-done-set) נשמרו.
   אם הקובץ לא נטען — הדשבורד חוזר לתצוגה הקודמת.

   שדות רשות חדשים בתוכנית (תוכנית קיימת עובדת בלעדיהם):
     תרגיל: focus (שורת הדגשים), details (הפירוט המלא), extra_techniques,
            subtitle, note (מתחת לסטים), sets_label ("סבבים"), sets_count
     סט:    label ("הפעלה"), tag + tag_kind (התווית שמתחת למספר הסט), note */
(function () {
  'use strict';

  /* ── עיצוב: הטוקנים של פאנל המאמן (שחור, כתום, זהב; כרטיס ‎.04/‎.08/16) ── */
  const CSS = `
:root{ --w-card:rgba(255,255,255,.04); --w-card2:rgba(255,255,255,.07); --w-line:rgba(255,255,255,.08); --w-line2:rgba(255,255,255,.12);
  --w-text2:#D6D6D6; --w-muted:#8f8f8f; --w-hint:#8C8C8C; --w-acc:var(--orange,#FF6B00); --w-acc2:var(--orange2,#FF8C00); --w-gold:#FFD700; --w-ink:#140800;
  --w-tint:rgba(var(--orange-rgb,255,107,0),.12); --w-bord:rgba(var(--orange-rgb,255,107,0),.40); --w-glow:rgba(var(--orange-rgb,255,107,0),.35); --w-gold-b:rgba(255,215,0,.30); --w-gold-t:rgba(255,215,0,.06);
  --w-grad:linear-gradient(135deg,var(--orange,#FF6B00),var(--orange-light,#FFD700)); --w-btn:linear-gradient(135deg,var(--orange,#FF6B00),var(--orange2,#FF8C00));
  --w-ok:#70DD70; --w-ok-t:rgba(60,200,60,.08); --w-ok-b:rgba(60,200,60,.30); }
.wui-gnum, .wui-hl{ background:var(--w-grad); -webkit-background-clip:text; background-clip:text; -webkit-text-fill-color:transparent; color:transparent; }
.wui-gnum{ font-weight:900; font-variant-numeric:tabular-nums; padding-inline:.06em .12em; filter:drop-shadow(0 0 12px var(--w-glow)); }

/* רשימת האימונים */
.wui-list{ display:flex; flex-direction:column; gap:12px; }
.wui-card{ display:block; width:100%; padding:0; background:var(--w-card); border:1px solid var(--w-line); border-radius:16px; color:#fff; font-family:'Heebo',sans-serif; text-align:start; cursor:pointer; transition:border-color .2s; }
.wui-card:active, .wui-card:focus-visible{ border-color:var(--w-bord); outline:none; }
.wui-card-in{ display:grid; grid-template-columns:auto minmax(0,1fr); gap:5px 14px; align-items:center; padding:16px; }
.wui-card .wui-n{ grid-row:span 3; font-size:54px; line-height:.86; }
.wui-ct{ font-size:19px; font-weight:900; line-height:1.2; }
.wui-cm{ font-size:12.5px; color:var(--w-muted); }
.wui-chips{ display:flex; flex-wrap:wrap; gap:5px; }
.wui-mchip{ font-size:11px; font-weight:700; padding:2px 8px; border-radius:99px; color:var(--w-acc); background:var(--w-tint); border:1px solid var(--w-bord); }
.wui-go{ grid-column:1 / -1; display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:8px; padding-top:10px; border-top:1px solid var(--w-line); font-size:12.5px; color:var(--w-muted); }
.wui-go b{ display:inline-flex; align-items:center; gap:4px; color:var(--w-acc); font-weight:800; white-space:nowrap; }
.wui-sec{ margin:18px 0 8px; font-size:13px; font-weight:800; color:var(--w-muted); }
.wui-guide{ display:flex; flex-direction:column; gap:8px; }
.wui-gbtn{ display:flex; align-items:center; gap:12px; width:100%; padding:12px 14px; border-radius:10px; border:1px solid rgba(255,255,255,.07); background:rgba(255,255,255,.03); color:#fff; font:800 15px 'Heebo',sans-serif; text-align:start; cursor:pointer; }
.wui-gbtn .wui-gi{ width:34px; height:34px; flex:none; display:grid; place-items:center; border-radius:50%; background:var(--w-tint); border:1px solid var(--w-bord); color:var(--w-acc); }
.wui-gbtn > span:nth-child(2){ flex:1; min-width:0; }
.wui-gbtn small{ display:block; font-size:12px; font-weight:400; color:var(--w-muted); }
.wui-gbtn > svg{ flex:none; color:var(--w-muted); }

/* מסך האימון */
.wui-hero{ display:flex; align-items:flex-end; justify-content:space-between; gap:12px; padding:2px 2px 8px; }
.wui-hero-t{ min-width:0; }
.wui-kicker{ display:inline-flex; font-size:12px; font-weight:800; color:var(--w-acc); background:var(--w-tint); border:1px solid var(--w-bord); border-radius:99px; padding:3px 10px; }
.wui-h1{ margin:8px 0 3px; font-size:28px; font-weight:900; line-height:1.1; overflow-wrap:anywhere; }
.wui-hmeta{ color:var(--w-muted); font-size:13px; }
.wui-big{ flex:none; font-size:88px; line-height:.84; }
.wui-prog{ display:flex; align-items:center; gap:10px; margin:6px 0 10px; font-size:12px; color:var(--w-muted); }
.wui-bar{ flex:1; height:6px; border-radius:99px; background:var(--w-card2); overflow:hidden; }
.wui-bar i{ display:block; height:100%; width:0; border-radius:inherit; background:linear-gradient(90deg,var(--w-acc2),var(--w-acc)); transition:width .3s; }
.wui-prev{ display:flex; gap:8px; align-items:flex-start; margin-bottom:14px; padding:9px 12px; border-radius:12px; background:var(--w-card); border:1px solid var(--w-line); font-size:12.5px; line-height:1.55; color:var(--w-muted); }
.wui-prev svg{ flex:none; margin-top:2px; color:var(--w-acc); }
.wui-ex{ background:var(--w-card); border:1px solid var(--w-line); border-radius:16px; padding:16px 14px 14px; margin-bottom:14px; transition:border-color .2s; }
.wui-ex.complete{ border-color:var(--w-ok-b); }
.wui-ss{ border:1px dashed var(--w-gold-b); background:var(--w-gold-t); border-radius:18px; padding:12px 10px 0; margin-bottom:14px; }
.wui-ss .wui-ex{ margin-bottom:10px; }
.wui-ss-lbl{ display:flex; align-items:center; gap:6px; margin:0 4px 10px; font-size:12px; font-weight:800; color:var(--w-gold); }
.wui-ex-h{ display:flex; gap:12px; align-items:flex-start; }
.wui-no{ flex:none; font-size:30px; line-height:.95; }
.wui-ex-t{ flex:1; min-width:0; }
.wui-ex-t h3{ font-size:17px; font-weight:800; line-height:1.25; }
.wui-part{ display:inline-grid; place-items:center; width:20px; height:20px; margin-inline-end:6px; border-radius:50%; background:var(--w-gold); color:#111; font-size:11px; font-weight:900; vertical-align:2px; }
.wui-ok{ display:none; margin-inline-start:6px; font-size:11px; font-weight:700; padding:2px 8px; border-radius:10px; background:var(--w-ok-t); border:1px solid var(--w-ok-b); color:var(--w-ok); vertical-align:middle; }
.wui-ex.complete .wui-ok{ display:inline-block; }
.wui-sub{ margin-top:2px; font-size:12px; color:var(--w-muted); }
.wui-meta{ display:flex; flex-wrap:wrap; gap:5px; margin-top:7px; }
.wui-sp{ display:inline-flex; align-items:center; gap:4px; padding:3px 9px; border-radius:99px; background:var(--w-card2); border:1px solid var(--w-line2); font-size:12px; font-weight:700; }
.wui-sp b{ font-weight:900; font-size:14px; color:var(--w-acc); }
.wui-tchip{ display:inline-flex; align-items:center; gap:4px; padding:3px 9px; border-radius:99px; border:1px solid var(--w-bord); background:var(--w-tint); color:var(--w-acc); font:700 12px 'Heebo',sans-serif; cursor:pointer; }
.wui-rest{ display:inline-flex; align-items:center; padding:3px 9px; border-radius:99px; font-size:12px; color:var(--w-muted); border:1px dashed var(--w-line2); }
.wui-cue{ margin-top:10px; padding:9px 11px; border-right:2px solid var(--w-bord); border-radius:8px 0 0 8px; background:rgba(255,255,255,.025); font-size:13px; line-height:1.55; color:var(--w-muted); }
.wui-cue b{ color:#fff; }
.wui-desc{ margin-top:8px; font-size:12.5px; line-height:1.55; color:var(--w-muted); white-space:pre-line; }
.wui-act{ display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin-top:10px; }
.wui-act > button{ height:32px; }
.wui-detail{ display:inline-flex; align-items:center; gap:6px; padding:0 11px; border-radius:8px; border:1px solid var(--w-bord); background:var(--w-tint); color:var(--w-acc); font:800 13px 'Heebo',sans-serif; cursor:pointer; }
.wui-mini{ display:inline-flex; align-items:center; justify-content:center; gap:4px; min-width:34px; padding:0 9px; border-radius:8px; border:1px solid rgba(255,255,255,.12); background:rgba(255,255,255,.05); color:#ccc; font:700 12.5px 'Heebo',sans-serif; cursor:pointer; white-space:nowrap; }
.wui-hint{ display:flex; align-items:center; gap:5px; margin-top:8px; font-size:12px; color:var(--w-muted); }
.wui-hint svg{ color:var(--w-acc); }
.wui-sets{ display:flex; flex-direction:column; gap:6px; margin-top:12px; }
.wui-shead{ display:grid; grid-template-columns:68px minmax(0,1fr) minmax(0,1fr) 34px 40px; gap:6px; padding-inline:6px; font-size:11px; font-weight:700; color:var(--w-hint); }
.wui-shead span{ text-align:center; }
.wui-shead span:first-child{ text-align:start; }
.s-row.wui-row{ display:grid; grid-template-columns:68px minmax(0,1fr) minmax(0,1fr) 34px 40px; gap:6px; align-items:center; margin:0; padding:6px; border-radius:10px; background:rgba(255,255,255,.03); border:1px solid rgba(255,255,255,.07); }
.s-row.wui-row.multi, .wui-shead.multi{ grid-template-columns:60px minmax(48px,.7fr) minmax(0,1.3fr) 34px 40px; }
@media (max-width: 400px){
  .s-row.wui-row, .wui-shead{ grid-template-columns:60px minmax(0,1fr) minmax(0,1fr) 32px 38px; gap:5px; }
  .s-row.wui-row.multi, .wui-shead.multi{ grid-template-columns:54px minmax(44px,.7fr) minmax(0,1.3fr) 32px 38px; }
}
.s-row.wui-row.sub{ margin-top:-3px; }
.s-row.wui-row.done{ background:var(--w-ok-t); border-color:var(--w-ok-b); }
.wui-lab{ display:flex; flex-direction:column; align-items:flex-start; gap:3px; min-width:0; }
.wui-lab .wui-num{ font-size:16px; font-weight:900; line-height:1; }
.wui-lab .wui-tl{ font-size:13px; font-weight:800; line-height:1.1; }
.wui-lab .wui-arrow{ font-size:15px; line-height:1; color:var(--w-muted); padding-inline-start:4px; }
.s-row.wui-row.done .wui-num, .s-row.wui-row.done .wui-tl{ color:var(--w-ok); }
.wui-chip{ max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:10.5px; font-weight:700; padding:1px 6px; border-radius:10px; border:1px solid var(--w-line2); color:var(--w-muted); }
.wui-chip.k-work{ color:var(--w-acc); border-color:rgba(var(--orange-rgb,255,107,0),.3); background:rgba(var(--orange-rgb,255,107,0),.1); }
.wui-chip.k-drop, .wui-chip.k-myo, .wui-chip.k-rp, .wui-chip.k-combo{ color:var(--w-gold); border-color:var(--w-gold-b); background:var(--w-gold-t); }
.wui-chip.k-iso, .wui-chip.k-isob{ color:var(--w-ink); background:var(--w-btn); border-color:transparent; font-weight:800; }
.wui-chip.k-warm{ color:#64b4ff; border-color:rgba(100,180,255,.35); }
.wui-chip.k-fail{ color:var(--w-acc); border-color:var(--w-bord); }
.wui-chip.k-timed{ color:#4ade80; border-color:rgba(74,222,128,.4); }
.wui-chip.k-tempo{ border-style:dashed; }
.wui-cell{ display:flex; flex-direction:column; align-items:stretch; min-width:0; }
.s-inp.wui-in{ width:100%; min-width:0; height:40px; padding:0 4px; border-radius:8px; border:1px solid rgba(255,255,255,.1); background:rgba(255,255,255,.05); color:#fff; font:800 16px 'Heebo',sans-serif; text-align:center; direction:ltr; -moz-appearance:textfield; appearance:textfield; }
.s-inp.wui-in::-webkit-outer-spin-button, .s-inp.wui-in::-webkit-inner-spin-button{ -webkit-appearance:none; margin:0; }
.s-row.wui-row.multi .s-inp.wui-in{ font-size:13px; }
.s-inp.wui-in::placeholder{ color:var(--w-hint); font-style:normal; font-weight:500; font-size:inherit; opacity:1; }
.s-inp.wui-in:focus{ outline:none; border-color:var(--w-acc); box-shadow:0 0 0 3px var(--w-tint); }
.wui-pk{ margin-top:2px; font-size:10px; font-weight:700; color:var(--w-acc); text-align:center; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.wui-tm, .wui-done.btn-done-set{ width:100%; height:38px; margin:0; padding:0; display:grid; place-items:center; border-radius:8px; border:1px solid rgba(255,255,255,.1); background:rgba(255,255,255,.07); color:var(--w-muted); font-size:inherit; cursor:pointer; }
.wui-tm{ color:var(--w-acc); border-color:var(--w-bord); background:var(--w-tint); }
.s-row.wui-row.done .wui-done.btn-done-set{ background:var(--w-ok-t); border-color:var(--w-ok-b); color:var(--w-ok); }
.wui-note{ grid-column:1 / -1; padding-inline:4px; font-size:11.5px; color:var(--w-muted); }
.wui-exnote{ margin-top:10px; font-size:12.5px; color:var(--w-muted); }

/* מגירה תחתונה: פירוט, טכניקה, מדריך, טיימרים */
.wui-sheet{ position:fixed; inset:0; z-index:9500; display:flex; align-items:flex-end; justify-content:center; font-family:'Heebo',sans-serif; color:#fff; }
.wui-sheet[hidden]{ display:none; }
.wui-scrim{ position:absolute; inset:0; background:rgba(0,0,0,.64); }
.wui-panel{ position:relative; width:100%; max-width:520px; max-height:88vh; overflow-y:auto; overscroll-behavior:contain; background:#111; border:1px solid var(--w-line2); border-bottom:0; border-radius:20px 20px 0 0; padding:10px 18px calc(22px + var(--sab, 0px)); }
.wui-panel:focus{ outline:none; }
.wui-grip{ width:44px; height:5px; margin:0 auto 6px; border-radius:99px; background:var(--w-line2); }
.wui-pclose{ position:sticky; top:0; z-index:2; display:flex; justify-content:flex-end; margin-bottom:-30px; pointer-events:none; }
.wui-pclose button{ pointer-events:auto; padding:7px 12px; border-radius:99px; border:0; background:rgba(255,255,255,.07); color:var(--w-text2); font:700 12.5px 'Heebo',sans-serif; cursor:pointer; }
.wui-dh{ display:flex; gap:12px; align-items:flex-start; padding-left:76px; }
.wui-dh .wui-gnum{ font-size:34px; line-height:.95; }
.wui-dh h2{ font-size:20px; font-weight:900; line-height:1.2; }
.wui-mus{ margin-top:5px; font-size:12.5px; line-height:1.5; color:var(--w-muted); }
.wui-ds{ margin-top:16px; }
.wui-ds h4{ margin-bottom:7px; font-size:13px; font-weight:800; color:var(--w-acc); }
.wui-ds p{ font-size:14px; line-height:1.62; color:var(--w-text2); }
.wui-part-box{ margin-top:14px; padding:12px; border-radius:12px; border:1px solid var(--w-line); background:rgba(255,255,255,.02); }
.wui-part-box h5{ display:flex; align-items:center; gap:8px; font-size:15px; font-weight:800; }
.wui-steps{ list-style:none; counter-reset:wst; display:flex; flex-direction:column; gap:8px; }
.wui-steps li{ counter-increment:wst; position:relative; padding-right:31px; font-size:14px; line-height:1.58; }
.wui-steps li::before{ content:counter(wst); position:absolute; right:0; top:1px; width:22px; height:22px; display:grid; place-items:center; border-radius:50%; background:var(--w-tint); border:1px solid var(--w-bord); color:var(--w-acc); font-weight:900; font-size:12px; }
.wui-lst{ list-style:none; display:flex; flex-direction:column; gap:7px; }
.wui-lst li{ position:relative; padding-right:17px; font-size:14px; line-height:1.58; color:var(--w-text2); }
.wui-lst li::before{ content:""; position:absolute; right:2px; top:.75em; width:8px; height:2px; background:var(--w-muted); }
.wui-lst.pos li::before{ width:6px; height:6px; top:.62em; border-radius:50%; background:var(--w-acc); }
.wui-box{ margin-top:16px; padding:12px 13px; border-radius:12px; background:var(--w-tint); border:1px solid var(--w-bord); font-size:14px; line-height:1.62; }
.wui-box b{ color:var(--w-acc); }
.wui-tip{ margin-top:12px; padding:11px 13px; border-radius:12px; border:1px dashed var(--w-line2); font-size:13.5px; line-height:1.6; color:var(--w-text2); }
.wui-tip b{ color:#fff; }
.wui-tag{ display:inline-block; margin-top:6px; padding:2px 9px; border-radius:10px; background:var(--w-btn); color:var(--w-ink); font-size:11.5px; font-weight:800; }
.wui-tag.soft{ background:var(--w-tint); color:var(--w-acc); border:1px solid var(--w-bord); }
.wui-dg{ margin-top:14px; display:flex; flex-direction:column; gap:7px; }
.wui-dg-row{ display:grid; grid-template-columns:52px 1fr; gap:8px; align-items:center; font-size:12px; color:var(--w-muted); }
.wui-dg-bar{ display:flex; height:34px; border-radius:8px; overflow:hidden; border:1px solid var(--w-line2); }
.wui-dg-bar span{ display:grid; place-items:center; min-width:0; font-size:11.5px; font-weight:800; white-space:nowrap; }
.wui-dg-bar .rep{ background:rgba(255,255,255,.08); }
.wui-dg-bar .hold{ background:var(--w-tint); color:var(--w-acc); }
.wui-rule{ margin-top:14px; padding:12px; border-radius:12px; background:rgba(255,255,255,.03); border:1px solid var(--w-line2); font-size:14px; line-height:1.6; }
.wui-rule b{ color:var(--w-acc); }
.wui-bs{ display:grid; grid-template-columns:auto 1fr; gap:4px 10px; margin-top:10px; font-size:13px; line-height:1.5; color:var(--w-text2); }
.wui-bs b{ color:var(--w-acc); white-space:nowrap; }
.wui-glist{ display:flex; flex-direction:column; gap:10px; margin-top:14px; }
.wui-gitem{ display:grid; grid-template-columns:30px 1fr; gap:10px; padding:12px; border-radius:12px; background:rgba(255,255,255,.03); border:1px solid rgba(255,255,255,.07); }
.wui-gitem .wui-gn{ width:28px; height:28px; display:grid; place-items:center; border-radius:50%; background:var(--w-btn); color:var(--w-ink); font-weight:900; font-size:14px; }
.wui-gitem b{ display:block; margin-bottom:3px; font-size:15px; }
.wui-gitem p, .wui-term p{ font-size:14px; line-height:1.6; color:var(--w-text2); }
.wui-term{ padding:11px 12px; border-radius:12px; background:rgba(255,255,255,.03); border:1px solid rgba(255,255,255,.07); }
.wui-term b{ color:var(--w-acc); font-size:14.5px; }
.wui-term p{ margin-top:3px; }
.wui-tlink{ display:flex; align-items:center; justify-content:space-between; gap:10px; width:100%; padding:12px 14px; border-radius:10px; border:1px solid rgba(255,255,255,.07); background:rgba(255,255,255,.03); color:#fff; font:800 15px 'Heebo',sans-serif; text-align:start; cursor:pointer; }
.wui-tlink > span:first-child{ min-width:0; }
.wui-tlink small{ display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; margin-top:2px; font-size:12px; font-weight:400; line-height:1.5; color:var(--w-muted); }
.wui-tlink .wui-tag{ margin:0; flex:none; }
.wui-tlink > svg{ flex:none; color:var(--w-muted); }
.wui-tm-wrap{ text-align:center; padding-top:4px; }
.wui-tm-wrap h2{ padding:0 76px; font-size:19px; font-weight:900; }
.wui-tsub{ font-size:12.5px; color:var(--w-muted); }
.wui-stages{ display:flex; justify-content:center; flex-wrap:wrap; gap:6px; margin:14px 0 6px; }
.wui-stg{ padding:5px 10px; border-radius:99px; border:1px solid var(--w-line2); font-size:12px; font-weight:700; color:var(--w-muted); }
.wui-stg.on{ border-color:var(--w-acc); background:var(--w-tint); color:var(--w-acc); }
.wui-stg.ok{ border-color:var(--w-ok-b); color:var(--w-ok); }
.wui-ring{ position:relative; width:184px; height:184px; margin:8px auto; }
.wui-ring svg{ width:100%; height:100%; transform:rotate(-90deg); }
.wui-ring .trk{ fill:none; stroke:var(--w-card2); stroke-width:10; }
.wui-ring .arc{ fill:none; stroke:var(--w-acc); stroke-width:10; stroke-linecap:round; transition:stroke-dashoffset .25s linear; }
.wui-ring .val{ position:absolute; inset:0; display:grid; place-items:center; align-content:center; font-size:58px; font-weight:900; line-height:1; font-variant-numeric:tabular-nums; }
.wui-ring .val small{ display:block; margin-top:4px; font-size:12px; font-weight:700; color:var(--w-muted); }
.wui-tmsg{ max-width:32ch; margin:8px auto 14px; font-size:14px; line-height:1.55; color:var(--w-text2); }
.wui-big-btn{ width:100%; padding:14px; border:0; border-radius:10px; background:var(--w-btn); color:#fff; font:900 16px 'Heebo',sans-serif; cursor:pointer; }
.wui-big-btn.ghost{ margin-top:8px; background:var(--w-card2); color:var(--w-text2); border:1px solid var(--w-line2); font-weight:800; }
.wui-stepper{ display:flex; align-items:center; justify-content:center; gap:16px; margin:6px 0 14px; }
.wui-stepper button{ width:50px; height:50px; border-radius:14px; border:1px solid var(--w-line2); background:var(--w-card2); color:#fff; font:900 24px 'Heebo',sans-serif; cursor:pointer; }
.wui-stepper output{ min-width:72px; font-size:48px; font-weight:900; line-height:1; }
.wui-segs{ display:flex; justify-content:center; flex-wrap:wrap; gap:6px; margin-top:10px; font-size:12.5px; color:var(--w-muted); }
.wui-segs span{ padding:3px 9px; border-radius:99px; border:1px solid var(--w-line2); }
@media (prefers-reduced-motion: reduce){ .wui-bar i, .wui-ring .arc, .wui-ex, .wui-card{ transition:none; } }
`;
  function ensureCss() {
    if (document.getElementById('wui-css')) return;
    const st = document.createElement('style');
    st.id = 'wui-css';
    st.textContent = CSS;
    document.head.appendChild(st);   // אחרון ב-head, כדי לגבור על הכללים הישנים של ‎.s-row
  }

  /* ── עזרים ── */
  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const h = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ESC[c]);
  /* טווח (8–12) ומספר עם סימן (‎+20%) בתוך משפט בעברית מתהפכים בלי בידוד */
  const bidi = s => String(s)
    .replace(/(\d+(?:\.\d+)?)–(\d+(?:\.\d+)?)(%?)/g, '<bdi dir="ltr">$1–$2$3</bdi>')
    .replace(/(^|[^\d])([+−])(\d+%?)/g, (m, a, b, c) => a + '<bdi dir="ltr">' + b + c + '</bdi>');
  const prose = s => bidi(h(s));
  const pad2 = n => String(n).padStart(2, '0');
  const ORD = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שביעי'];
  const LETTERS = 'אבגד';
  const safeId = s => String(s || '').replace(/[^\w-]/g, '');

  const svg = (p, w) => `<svg viewBox="0 0 24 24" width="${w || 18}" height="${w || 18}" aria-hidden="true">${p}</svg>`;
  const STK = 'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"';
  const ICON = {
    check: svg(`<path d="M5 12.5l4.5 4.5L19 7.5" ${STK} stroke-width="2.8"/>`, 20),
    timer: svg(`<circle cx="12" cy="13.5" r="7.2" ${STK}/><path d="M12 13.5V10M9.6 3h4.8" ${STK}/>`),
    go: svg(`<path d="M14.5 6l-6 6 6 6" ${STK}/>`, 16),
    bolt: svg('<path d="M13 2 5 13.5h6L10 22l8.5-12H12.6L13 2z" fill="currentColor"/>', 12),
    info: svg(`<path d="M5 6h14M5 12h14M5 18h9" ${STK}/>`, 16),
    hist: svg(`<path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4M12 8v4.5l3 2" ${STK}/>`, 16),
    rules: svg(`<path d="M9 6h10M9 12h10M9 18h10M4.5 6h.01M4.5 12h.01M4.5 18h.01" ${STK} stroke-width="2.4"/>`, 17),
    book: svg(`<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5" ${STK}/>`, 17),
  };

  /* הגלובליים של הדשבורד נקראים רק בזמן ריצה — הקובץ נטען לפניהם */
  const guide = () => (typeof TRAINING_GUIDE !== 'undefined' ? TRAINING_GUIDE : null);
  const techMap = () => (typeof TECHNIQUES !== 'undefined' ? TECHNIQUES : {});
  const session = () => (typeof workoutSession !== 'undefined' ? workoutSession : null);
  const logs = () => (typeof workoutLogs !== 'undefined' && Array.isArray(workoutLogs) ? workoutLogs : []);
  const plan = () => (typeof trainingPlanLocal !== 'undefined' && Array.isArray(trainingPlanLocal) ? trainingPlanLocal : []);

  function guideDoc(id) {
    const g = guide();
    if (!g) return null;
    return g.techniques[id] || g.techniques[(g.alias || {})[id]] || null;
  }
  function techName(id) {
    const t = techMap()[id];
    return (t && t.name) || (guideDoc(id) || {}).title || id;
  }
  function techIds(ex) {
    const out = [];
    const add = t => { if (t && t !== 'none' && !out.includes(t)) out.push(t); };
    add(ex.technique);
    (Array.isArray(ex.extra_techniques) ? ex.extra_techniques : []).forEach(add);
    return out;
  }
  const typeOf = s => (typeof setTypeOf === 'function' ? setTypeOf(s) : ((s && s.set_type) || 'working'));
  function setsOf(ex) {
    if (Array.isArray(ex.sets)) return ex.sets;
    return typeof parseSetsToArray === 'function' ? parseSetsToArray(ex.sets) : [];
  }
  /* סט 'drop' שבא אחרי סט אחר הוא ההמשך שלו — הדשבורד ממספר אותו 3.5, 3.6.
     כאן הוא מוצג כ"הורדה" מתחת לסט, ולא נספר כסט נוסף. */
  function rowMeta(sets) {
    let main = 0, drop = 0;
    return sets.map((s, i) => {
      if (i > 0 && typeOf(s) === 'drop') { drop += 1; return { sub: true, num: main, drop }; }
      main += 1; drop = 0;
      return { sub: false, num: main, drop: 0, opensDrop: typeOf(sets[i + 1] || {}) === 'drop' };
    });
  }
  const countSets = ex => +ex.sets_count || rowMeta(setsOf(ex)).filter(m => !m.sub).length;
  /* סופר-סט מחובר ב-linked_next; הצמד נחשב תרגיל אחד, כמו בחוברת */
  function groupsOf(exs) {
    const out = [];
    let i = 0;
    while (i < exs.length) {
      let end = i;
      while (exs[end] && exs[end].linked_next && end < exs.length - 1 && end - i < 2) end++;
      out.push([i, end]);
      i = end + 1;
    }
    return out;
  }
  const repsRange = s => (s.reps_min && s.reps_max && +s.reps_min !== +s.reps_max)
    ? `${s.reps_min}–${s.reps_max}` : String(s.reps_max || s.reps_min || '');

  function lastLogFor(dayName) {
    return logs().find(l => l.day_name === dayName) || null;   // workoutLogs ממוין מהחדש לישן
  }
  function ago(dateStr) {
    const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return '';
    const then = new Date(+m[1], +m[2] - 1, +m[3]);
    const now = new Date(); now.setHours(0, 0, 0, 0);
    const d = Math.round((now - then) / 86400000);
    return d <= 0 ? 'היום' : d === 1 ? 'אתמול' : `לפני ${d} ימים`;
  }
  /* חזרות כפי שנרשמו בפעם הקודמת ("10+6+4" נשאר מחרוזת) — לשדות של כמה כניסות */
  function prevRawReps(exName, si) {
    const ws = session();
    const log = ws && lastLogFor(ws.dayName);
    const ex = log && (log.exercises || []).find(e => e.name === exName);
    const s = ex && (ex.sets || [])[si];
    return s && s.reps != null && s.reps !== '' ? String(s.reps) : '';
  }

  /* ── איזובראסט: המבנה קבוע בהגדרת השיטה ── */
  const ISOB_SEGS = [1, 4, 2, 3];
  const ISOB_SECS = [15, 60, 30, 45];
  const ISOB_NOTE = ['מקטע אחד · משקל קל', '4 מקטעים · החזקה אחרי כל מקטע', '2 מקטעים · אותו משקל · הורדת משקל', '3 מקטעים · משקל +20% · הורדת משקל'];

  function chipOf(ex, s, meta) {
    if (s.tag) return [s.tag, s.tag_kind || 'work'];
    const st = typeOf(s), mi = meta.num - 1;
    if (meta.sub) return ['הורדה ' + meta.drop, 'drop'];
    if (st === 'timed') return ['⏱ ' + (parseInt(s.work_seconds, 10) || 60) + ' שנ׳', 'timed'];
    if (st === 'warm_up') return ['חימום', 'warm'];
    if (meta.opensDrop) return ['דרופ', 'drop'];
    if (st === 'failure') return ['כשל', 'fail'];
    if (ex.technique === 'isoburst') return [(ISOB_SECS[mi] || 15) + ' שנ׳', 'isob'];
    if (ex.technique === 'isomix_adv') return ['איזומיקס', 'iso'];
    if (ex.technique === 'slow_fast') return ['6+6', 'combo'];
    if (ex.technique === 'slow_fast_half') return ['6+6+6', 'combo'];
    const r = repsRange(s);
    return r ? [r, 'work'] : null;
  }
  const isMulti = (ex, s, si) => ex.technique === 'isoburst' || ex.technique === 'rest_pause'
    || /\+/.test(String(s.reps || '')) || /\+/.test(prevRawReps(ex.name, si));

  /* ══ רשימת האימונים ══ */
  function planListHtml(days) {
    ensureCss();
    const cards = days.map((day, di) => {
      const exs = day.exercises || [];
      const title = day.name || day.day || `אימון ${di + 1}`;
      const sets = exs.reduce((a, e) => a + countSets(e), 0);
      const techs = [...new Set(exs.flatMap(techIds))];
      const muscles = (day.muscles || []).filter(m => m && !title.includes(m));
      const last = lastLogFor(day.name || day.day || '');
      return `<button type="button" class="wui-card" onclick="startWorkout(${di})" aria-label="פתיחת ${h(title)}">
        <span class="wui-card-in">
          <span class="wui-n wui-gnum" dir="ltr">${pad2(di + 1)}</span>
          <span class="wui-ct">${h(title)}</span>
          <span class="wui-cm">${muscles.length ? h(muscles.join(' · ')) + ' · ' : ''}${groupsOf(exs).length} תרגילים · ${sets} סטים</span>
          <span class="wui-chips">${techs.slice(0, 4).map(t => `<span class="wui-mchip">${h(techName(t))}</span>`).join('')}</span>
          <span class="wui-go"><span>${last ? 'האימון הקודם: ' + ago(last.log_date) : 'עוד לא בוצע'}</span><b>פתיחת אימון ${ICON.go}</b></span>
        </span>
      </button>`;
    }).join('');
    const g = guide();
    const guideBlock = g ? `<h3 class="wui-sec">מדריך</h3>
      <div class="wui-guide">
        <button type="button" class="wui-gbtn" onclick="WUI.guide('rules')"><span class="wui-gi">${ICON.rules}</span><span>הנחיות כלליות<small>חימום, משקל, מנוחה, התקדמות ועוד · ${g.guidelines.length} נושאים</small></span>${ICON.go}</button>
        <button type="button" class="wui-gbtn" onclick="WUI.guide('tech')"><span class="wui-gi">${ICON.bolt}</span><span>השיטות והטכניקות<small>הסבר מלא לכל שיטה · ${g.order.length} שיטות</small></span>${ICON.go}</button>
        <button type="button" class="wui-gbtn" onclick="WUI.guide('terms')"><span class="wui-gi">${ICON.book}</span><span>מילון מונחים<small>${g.terms.length} מונחים שחוזרים בתוכנית</small></span>${ICON.go}</button>
      </div>` : '';
    return `<div class="wui-plan"><div class="wui-list">${cards}</div>${guideBlock}</div>`;
  }

  /* ══ מסך האימון ══ */
  function dayIndexOf(ws) {
    const p = plan();
    const nm = d => (d && (d.name || d.day)) || '';
    if (Number.isInteger(ws.dayIndex) && nm(p[ws.dayIndex]) === ws.dayName) return ws.dayIndex;
    return p.findIndex(d => nm(d) === ws.dayName);
  }
  function heroHtml(ws) {
    const di = dayIndexOf(ws);
    const exs = ws.exercises;
    const sets = exs.reduce((a, e) => a + countSets(e), 0);
    const last = lastLogFor(ws.dayName);
    const prevTxt = last
      ? `האימון הקודם: ${ago(last.log_date)}. המספרים האפורים בכל סט הם ממנו – כותבים מעליהם, או לוחצים ✓ כדי לשמור אותם כמו שהם.`
      : 'בפעם הראשונה המספרים האפורים הם היעד שבתוכנית. אחרי "סיים ושלח" יופיעו כאן המספרים שלך מהאימון.';
    return `<section class="wui-hero">
        <div class="wui-hero-t">
          <span class="wui-kicker">${di >= 0 ? 'אימון ' + (ORD[di] || di + 1) : 'אימון'}</span>
          <h1 class="wui-h1"><span class="wui-hl">${h(ws.dayName)}</span></h1>
          <div class="wui-hmeta">${groupsOf(exs).length} תרגילים · ${sets} סטים${ws.estMin ? ` · כ-${+ws.estMin} דק׳` : ''}</div>
        </div>
        ${di >= 0 ? `<span class="wui-big wui-gnum" dir="ltr">${pad2(di + 1)}</span>` : ''}
      </section>
      <div class="wui-prog"><div class="wui-bar"><i id="wui-pbar"></i></div><span id="wui-ptxt"></span></div>
      <div class="wui-prev">${ICON.hist}<span>${h(prevTxt)}</span></div>`;
  }

  function setRowHtml(ei, si, s) {
    ensureCss();
    const ex = session().exercises[ei];
    const meta = rowMeta(ex.sets)[si];
    const chip = chipOf(ex, s, meta);
    const multi = isMulti(ex, s, si);
    const workSec = parseInt(s.work_seconds, 10) || (typeOf(s) === 'timed' ? 60 : 0);
    const name = meta.sub ? `סט ${meta.num}, הורדה ${meta.drop}` : `סט ${s.label || meta.num}`;
    let timer = '<span></span>';
    if (workSec > 0) timer = `<button type="button" class="wui-tm s-timer" id="wt-${ei}-${si}" onclick="startWorkTimer(${ei},${si},${workSec})" aria-label="טיימר ${workSec} שניות, ${h(name)}">${ICON.timer}</button>`;
    else if (ex.technique === 'isomix_adv') timer = `<button type="button" class="wui-tm" onclick="WUI.isomix(${ei},${si})" aria-label="טיימר איזומיקס, ${h(name)}">${ICON.timer}</button>`;
    else if (ex.technique === 'isoburst') timer = `<button type="button" class="wui-tm" onclick="WUI.isoburst(${ei},${si})" aria-label="טיימר איזובראסט, ${h(name)}">${ICON.timer}</button>`;
    const lab = meta.sub ? '<b class="wui-arrow" aria-hidden="true">↓</b>'
      : (s.label && !/^[\d.]+$/.test(s.label)) ? `<b class="wui-tl">${h(s.label)}</b>`
      : `<b class="wui-num" dir="ltr">${h(s.label || meta.num)}</b>`;
    const kgPh = s.is_progression ? (s.suggested_kg || '') : (s.prev_weight || s.suggested_kg || '');
    /* רק מספרים: ✓ על שורה ריקה רושם את מה שכתוב כאן, ו"8–12" אינו חזרות */
    const repsPh = (multi && prevRawReps(ex.name, si)) || s.prev_reps || (workSec > 0 ? '' : (s.reps_max || s.reps_min || ''));
    const prog = s.is_progression && s.suggested_kg > 0
      ? `<div class="wui-pk">↑ ${s.suggested_kg}${s.suggested_high && s.suggested_high !== s.suggested_kg ? '–' + s.suggested_high : ''}${s.prev_weight ? ' · קודם ' + s.prev_weight : ''}</div>` : '';
    const note = s.note || (ex.technique === 'isoburst' && !meta.sub ? ISOB_NOTE[meta.num - 1] : '');
    const bind = f => `workoutSession.exercises[${ei}].sets[${si}].${f}=this.value;persistWorkoutDebounced()`;
    return `<div class="s-row wui-row${s.completed ? ' done' : ''}${multi ? ' multi' : ''}${meta.sub ? ' sub' : ''}" id="sr-${ei}-${si}">
      <div class="wui-lab">${lab}${chip ? `<span class="wui-chip k-${safeId(chip[1])}">${prose(chip[0])}</span>` : ''}</div>
      <div class="wui-cell"><input class="s-inp wui-in" type="number" min="0" step="0.5" inputmode="decimal" autocomplete="off" value="${h(s.weight)}" placeholder="${h(kgPh)}" aria-label="משקל בק״ג, ${h(name)}" oninput="${bind('weight')}">${prog}</div>
      <div class="wui-cell"><input class="s-inp wui-in" ${multi ? 'type="text" inputmode="tel"' : 'type="number" min="0" inputmode="numeric"'} autocomplete="off" value="${h(s.reps)}" placeholder="${h(repsPh)}" aria-label="חזרות, ${h(name)}${multi ? ' (כניסות עם +)' : ''}" oninput="${bind('reps')}"></div>
      ${timer}
      <button type="button" class="btn-done-set wui-done" aria-pressed="${s.completed ? 'true' : 'false'}" aria-label="סיום ${h(name)}" onclick="toggleSet(${ei},${si})">${ICON.check}</button>
      ${note ? `<div class="wui-note">${prose(note)}</div>` : ''}
    </div>`;
  }

  function exBlockHtml(ex, ei, no, part) {
    ensureCss();
    const techs = techIds(ex);
    const count = countSets(ex);
    const label = ex.sets_label || (count === 1 ? 'סט' : 'סטים');
    const vid = typeof setVideos !== 'undefined' && setVideos[ei];
    const timerHint = ex.technique === 'isomix_adv' ? 'טיימר להחזקות בכל סט'
      : ex.technique === 'isoburst' ? 'טיימר למקטעים ולהחזקות' : '';
    const rest = +ex.restTime > 0 && typeof fmtRest === 'function' ? `<span class="wui-rest">⏱ מנוחה ${h(fmtRest(+ex.restTime))}</span>` : '';
    const ov = ex.overloadTip;
    const rows = ex.sets.map((s, si) => setRowHtml(ei, si, s)).join('');
    const allMulti = ex.sets.length && ex.sets.every((s, si) => isMulti(ex, s, si));
    return `<article class="wui-ex" id="wex-${ei}">
      <header class="wui-ex-h">
        <span class="wui-no wui-gnum" dir="ltr">${pad2(no)}</span>
        <div class="wui-ex-t">
          <h3>${part ? `<span class="wui-part">${part}</span>` : ''}${h(ex.name)}<span class="wui-ok">✓ הושלם</span></h3>
          ${ex.subtitle ? `<div class="wui-sub">${prose(ex.subtitle)}</div>` : ''}
          <div class="wui-meta"><span class="wui-sp"><b>${count}</b>${h(label)}</span>${techs.map(t => `<button type="button" class="wui-tchip" onclick="WUI.tech('${safeId(t)}')">${ICON.bolt}${h(techName(t))}</button>`).join('')}${rest}</div>
        </div>
      </header>
      ${typeof exTargetBanner === 'function' ? exTargetBanner(ex.name) : ''}
      ${ov ? `<div style="margin:8px 0 0;padding:7px 10px;background:${ov.color}14;border:1px solid ${ov.color}55;border-radius:8px;font-size:0.78rem;line-height:1.45;color:${ov.color};">${ov.icon} <strong>עומס מתקדם:</strong> ${h(ov.text)}</div>` : ''}
      ${ex.focus ? `<p class="wui-cue"><b>דגשים:</b> ${prose(ex.focus)}</p>` : ''}
      ${ex.description ? `<p class="wui-desc">${prose(ex.description)}</p>` : ''}
      <div class="wui-act">
        ${ex.details ? `<button type="button" class="wui-detail" onclick="WUI.detail(${ei})">${ICON.info} פירוט מלא</button>` : ''}
        <button type="button" class="wui-mini" onclick="openDemoSession(${ei})">▶ הדגמה</button>
        <button type="button" class="wui-mini" onclick="openSwapModal(${ei})" title="החלפת תרגיל" aria-label="החלפת תרגיל">🔄</button>
        ${typeof exNoteBtn === 'function' ? exNoteBtn(ex.name, ei) : ''}
        <button type="button" class="wui-mini" id="setvid-btn-${ei}" onclick="typeof FilmGuide !== 'undefined' ? FilmGuide.onRecordTap(${ei}) : document.getElementById('setvid-inp-${ei}').click()" title="צלם סט לבדיקת המאמן (עד סרטון אחד לתרגיל)" aria-label="צילום סט לבדיקת המאמן" style="${vid ? 'border-color:#4ade80;color:#4ade80;' : ''}">${vid ? '🎥 ✓' : '🎥'}</button>
        <input type="file" id="setvid-inp-${ei}" accept="video/*" capture="environment" style="display:none;" onchange="attachSetVideo(${ei}, this.files[0]); this.value='';">
        ${typeof FilmGuide !== 'undefined' ? FilmGuide.linkHtml(ei) : ''}
      </div>
      ${timerHint ? `<div class="wui-hint">${ICON.timer} ${timerHint}</div>` : ''}
      <div class="wui-sets"><div class="wui-shead${allMulti ? ' multi' : ''}"><span>סט</span><span>ק״ג</span><span>חזרות</span><span></span><span></span></div>${rows}</div>
      ${ex.note ? `<p class="wui-exnote">${prose(ex.note)}</p>` : ''}
    </article>`;
  }

  function sessionHtml() {
    ensureCss();
    const ws = session();
    const exs = ws.exercises;
    let html = heroHtml(ws);
    groupsOf(exs).forEach(([a, b], gi) => {
      if (b > a) {
        const size = b - a + 1;
        html += `<section class="wui-ss"><div class="wui-ss-lbl">${ICON.bolt} ${size === 2 ? 'סופר סט · א ו-ב ברצף' : 'טריפל סט · א, ב ו-ג ברצף'}, ורק אז מנוחה</div>`;
        for (let j = a; j <= b; j++) html += exBlockHtml(exs[j], j, gi + 1, LETTERS[j - a]);
        html += '</section>';
      } else {
        html += exBlockHtml(exs[a], a, gi + 1, '');
      }
    });
    return html;
  }

  function updateProgress() {
    const ws = session();
    if (!ws) return;
    const exs = ws.exercises;
    let rows = 0, done = 0;
    exs.forEach((ex, ei) => {
      const d = ex.sets.filter(s => s.completed).length;
      rows += ex.sets.length; done += d;
      const card = document.getElementById('wex-' + ei);
      if (card) card.classList.toggle('complete', ex.sets.length > 0 && d === ex.sets.length);
    });
    const groups = groupsOf(exs);
    const exDone = groups.filter(([a, b]) => exs.slice(a, b + 1).every(e => e.sets.length && e.sets.every(s => s.completed))).length;
    const bar = document.getElementById('wui-pbar'), txt = document.getElementById('wui-ptxt');
    if (bar) bar.style.width = (rows ? 100 * done / rows : 0) + '%';
    if (txt) txt.textContent = `${exDone} / ${groups.length} תרגילים`;
  }

  /* נקרא מ-toggleSet אחרי שהסט סומן או בוטל */
  function onSetToggled(ei, si) {
    const ws = session();
    if (!ws) return;
    const s = ws.exercises[ei].sets[si];
    const row = document.getElementById(`sr-${ei}-${si}`);
    if (row) {
      /* ✓ על שורה ריקה = "כמו בפעם הקודמת": המספרים האפורים נרשמים */
      if (s.completed) {
        const ins = row.querySelectorAll('.s-inp');
        const fill = (inp, key) => {
          if (!inp || (s[key] !== '' && s[key] != null)) return;
          const v = String(inp.placeholder || '').trim();
          if (v && v !== '0') { s[key] = v; inp.value = v; }
        };
        fill(ins[0], 'weight');
        fill(ins[1], 'reps');
      }
      row.classList.toggle('done', !!s.completed);
      const b = row.querySelector('.btn-done-set');
      if (b) b.setAttribute('aria-pressed', String(!!s.completed));
    }
    updateProgress();
  }

  /* ══ מגירה תחתונה ══ */
  let onClose = null, lastFocus = null, prevOverflow = '';
  function sheetEl() {
    let el = document.getElementById('wui-sheet');
    if (el) return el;
    el = document.createElement('div');
    el.className = 'wui-sheet';
    el.id = 'wui-sheet';
    el.hidden = true;
    el.setAttribute('dir', 'rtl');
    el.innerHTML = `<div class="wui-scrim" data-wui-close></div>
      <div class="wui-panel" role="dialog" aria-modal="true" aria-labelledby="wui-sheet-title" tabindex="-1">
        <div class="wui-grip"></div>
        <div class="wui-pclose"><button type="button" data-wui-close>סגירה</button></div>
        <div id="wui-sheet-body"></div>
      </div>`;
    el.addEventListener('click', e => { if (e.target.closest('[data-wui-close]')) closeSheet(); });
    document.body.appendChild(el);
    return el;
  }
  function openSheet(html, cb) {
    ensureCss();
    const el = sheetEl();
    if (el.hidden) { lastFocus = document.activeElement; prevOverflow = document.body.style.overflow; }
    document.getElementById('wui-sheet-body').innerHTML = html;
    el.hidden = false;
    const panel = el.querySelector('.wui-panel');
    panel.scrollTop = 0;
    panel.focus({ preventScroll: true });
    document.body.style.overflow = 'hidden';
    onClose = cb || null;
  }
  function closeSheet() {
    const el = document.getElementById('wui-sheet');
    if (!el || el.hidden) return;
    el.hidden = true;
    document.body.style.overflow = prevOverflow;
    timer.stop();
    const cb = onClose; onClose = null;
    if (cb) cb();
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
  }
  document.addEventListener('keydown', e => {
    const el = document.getElementById('wui-sheet');
    if (e.key === 'Escape' && el && !el.hidden) closeSheet();
  });
  const body = () => document.getElementById('wui-sheet-body');

  const lst = (items, pos) => `<ul class="wui-lst${pos ? ' pos' : ''}">${items.map(t => `<li>${prose(t)}</li>`).join('')}</ul>`;
  const steps = items => `<ol class="wui-steps">${items.map(t => `<li>${prose(t)}</li>`).join('')}</ol>`;
  const sec = (title, inner) => `<section class="wui-ds"><h4>${h(title)}</h4>${inner}</section>`;
  const arr = v => (Array.isArray(v) ? v : v ? [v] : []);

  function detail(ei) {
    const ws = session();
    const ex = ws && ws.exercises[ei];
    const D = ex && ex.details;
    if (!D) return;
    const no = groupsOf(ws.exercises).findIndex(([a, b]) => ei >= a && ei <= b) + 1;
    let main = '';
    if (Array.isArray(D.parts) && D.parts.length) {
      main = D.parts.map((p, pi) => `<div class="wui-part-box"><h5><span class="wui-part">${LETTERS[pi]}</span>${h(p.name || '')}</h5>
        ${p.setup ? sec('מנח פתיחה', `<p>${prose(p.setup)}</p>`) : ''}${arr(p.steps).length ? sec('ביצוע – שלב אחר שלב', steps(arr(p.steps))) : ''}${arr(p.mistakes).length ? sec('להימנע', lst(arr(p.mistakes))) : ''}</div>`).join('');
    } else {
      main = (D.setup ? sec('מנח פתיחה', `<p>${prose(D.setup)}</p>`) : '')
        + (arr(D.steps).length ? sec('ביצוע – שלב אחר שלב', steps(arr(D.steps))) : '')
        + (arr(D.mistakes).length ? sec('טעויות נפוצות', lst(arr(D.mistakes))) : '');
    }
    openSheet(`<div class="wui-dh"><span class="wui-gnum" dir="ltr">${pad2(no)}</span><div><h2 id="wui-sheet-title">${h(ex.name)}</h2>${D.muscles ? `<p class="wui-mus"><b>שרירים עובדים:</b> ${prose(D.muscles)}</p>` : ''}</div></div>
      ${main}
      ${D.transition ? sec('מעבר בין התרגילים', `<p>${prose(D.transition)}</p>`) : ''}
      ${D.breath ? sec('נשימה', `<p>${prose(D.breath)}</p>`) : ''}
      ${D.feel ? sec('מה מרגישים', `<p>${prose(D.feel)}</p>`) : ''}
      ${D.tip ? `<div class="wui-tip"><b>טיפ:</b> ${prose(D.tip)}</div>` : ''}
      ${D.plan ? `<div class="wui-box"><b>בתוכנית שלך:</b> ${prose(D.plan)}</div>` : ''}`);
  }

  function techHtml(id) {
    const T = guideDoc(id);
    const short = techMap()[id];
    if (!T) {
      return `<div class="wui-dh"><div><h2 id="wui-sheet-title">${h(techName(id))}</h2></div></div>
        <div class="wui-ds"><p>${prose((short && short.explain) || '')}</p></div>`;
    }
    let dg = '';
    if (id === 'isomix_adv') {
      dg = `<div class="wui-dg">${[5, 10, 15].map((s, i) => `<div class="wui-dg-row"><span>שלב ${i + 1}</span><div class="wui-dg-bar"><span class="rep" style="flex:20">5 חזרות</span><span class="hold" style="flex:${s * 2.4}">החזקה ${s} שנ׳</span></div></div>`).join('')}</div>`
        + (T.examples ? `<p class="wui-mus"><b>דוגמאות:</b> <bdi dir="ltr">${h(T.examples)}</bdi></p>` : '');
    }
    if (id === 'isoburst') {
      dg = `<div class="wui-rule"><b>משך ההחזקה = מספר החזרות שבוצעו ב-15 השניות הדינמיות.</b> 10 חזרות – החזקה של 10 שניות.</div>`
        + (T.sets ? `<div class="wui-bs">${T.sets.map(([a, b, c]) => `<b>${h(a)}</b><span>${h(b)} · ${prose(c)}</span>`).join('')}</div>` : '');
    }
    return `<div class="wui-dh"><div><h2 id="wui-sheet-title">${h(T.title)}</h2>${T.original ? '<span class="wui-tag">שיטה מקורית</span>' : ''}</div></div>
      <div class="wui-ds"><p>${prose(T.what)}</p></div>
      ${dg}
      ${T.items ? T.items.map(([a, b]) => sec(a, `<p>${prose(b)}</p>`)).join('') : ''}
      ${T.steps ? sec('איך מבצעים – שלב אחר שלב', steps(T.steps)) : ''}
      ${T.why ? sec('למה זה עובד', `<p>${prose(T.why)}</p>`) : ''}
      ${T.weight ? sec('בחירת משקל', `<p>${prose(T.weight)}</p>`) : ''}
      ${T.example ? `<div class="wui-tip">${prose(T.example)}</div>` : ''}
      ${T.mistakes ? sec('טעויות נפוצות', lst(T.mistakes)) : ''}
      ${T.tips ? sec('טיפים', lst(T.tips, true)) : ''}`;
  }
  const tech = id => openSheet(techHtml(id));

  function guideSheet(kind) {
    const g = guide();
    if (!g) return;
    if (kind === 'rules') {
      return openSheet(`<div class="wui-dh"><div><h2 id="wui-sheet-title">הנחיות כלליות</h2><p class="wui-mus">לכל האימונים בתוכנית</p></div></div>
        <div class="wui-glist">${g.guidelines.map(([a, b], i) => `<div class="wui-gitem"><span class="wui-gn" dir="ltr">${i + 1}</span><div><b>${h(a)}</b><p>${prose(b)}</p></div></div>`).join('')}</div>`);
    }
    if (kind === 'terms') {
      return openSheet(`<div class="wui-dh"><div><h2 id="wui-sheet-title">מילון מונחים</h2><p class="wui-mus">מונחים שחוזרים בתוכנית ובהסברים</p></div></div>
        <div class="wui-glist">${g.terms.map(([a, b]) => `<div class="wui-term"><b>${h(a)}</b><p>${prose(b)}</p></div>`).join('')}</div>`);
    }
    const alias = g.alias || {};
    const used = new Set(plan().flatMap(d => (d.exercises || []).flatMap(techIds)).map(t => alias[t] || t));
    if (plan().some(d => (d.exercises || []).some(e => e.linked_next))) used.add('superset');
    openSheet(`<div class="wui-dh"><div><h2 id="wui-sheet-title">השיטות והטכניקות</h2><p class="wui-mus">לחיצה על שיטה פותחת את ההסבר המלא</p></div></div>
      <div class="wui-glist">${g.order.map(id => {
        const T = g.techniques[id];
        const first = String(T.what).split('. ')[0].replace(/\.$/, '') + '.';
        const tag = used.has(id) ? '<span class="wui-tag soft">בתוכנית שלך</span>' : T.original ? '<span class="wui-tag">שיטה מקורית</span>' : ICON.go;
        return `<button type="button" class="wui-tlink" onclick="WUI.tech('${safeId(id)}')"><span>${h(T.title)}<small>${prose(first)}</small></span>${tag}</button>`;
      }).join('')}</div>`);
  }

  /* ══ טיימרים: איזומיקס מתקדם ואיזובראסט ══ */
  const R = 80, C = 2 * Math.PI * R;
  const ring = (val, label) => `<div class="wui-ring"><svg viewBox="0 0 184 184"><circle class="trk" cx="92" cy="92" r="${R}"/><circle class="arc" id="wui-arc" cx="92" cy="92" r="${R}" stroke-dasharray="${C}" stroke-dashoffset="0"/></svg><div class="val" id="wui-tval" dir="ltr">${val}<small>${label || ''}</small></div></div>`;
  const unlock = () => { if (typeof fjAudioUnlock === 'function') fjAudioUnlock(); };
  const beep = n => { if (typeof fjBeep === 'function') fjBeep(n); };
  const timer = {
    id: null, lock: null,
    stop() {
      clearInterval(this.id); this.id = null;
      try { if (this.lock) this.lock.release(); } catch (e) { }
      this.lock = null;
    },
    run(secs, label, onEnd) {
      clearInterval(this.id);
      /* המסך לא כבה באמצע החזקה */
      try {
        if (!this.lock && navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { if (this.id) this.lock = l; else l.release(); }).catch(() => { });
      } catch (e) { }
      const end = Date.now() + secs * 1000;   // לפי שעון קיר: מעבר אפליקציה לא מקפיא
      const draw = () => {
        const left = Math.max(0, end - Date.now()), s = Math.ceil(left / 1000);
        const v = document.getElementById('wui-tval'), a = document.getElementById('wui-arc');
        if (v) v.innerHTML = `${s}<small>${label}</small>`;
        if (a) a.style.strokeDashoffset = String(C * (1 - left / (secs * 1000)));
        if (left <= 0) { clearInterval(this.id); this.id = null; beep(2); onEnd(); }
      };
      this.id = setInterval(draw, 200);
      draw();
    },
  };
  /* מה שהטיימר מדד נכתב לשורה, והסימון עובר דרך toggleSet — כדי שגם טיימר המנוחה והשמירה יפעלו */
  function commitSet(ei, si, reps) {
    const ws = session();
    if (!ws) return;
    const s = ws.exercises[ei].sets[si];
    const row = document.getElementById(`sr-${ei}-${si}`);
    const ins = row ? row.querySelectorAll('.s-inp') : [];
    if (reps != null && reps !== '') { s.reps = String(reps); if (ins[1]) ins[1].value = s.reps; }
    closeSheet();
    if (!s.completed) toggleSet(ei, si);
    else if (typeof persistWorkout === 'function') persistWorkout();
    if (typeof showDashToast === 'function') showDashToast('הסט נרשם ✓');
  }
  function setTitle(ei, si) {
    const ex = session().exercises[ei], meta = rowMeta(ex.sets)[si];
    return `${h(ex.name)} · סט ${h(ex.sets[si].label || meta.num)}`;
  }

  function isomix(ei, si) {
    if (!session()) return;
    unlock();
    const holds = [5, 10, 15];
    let st = 0;
    const view = phase => {
      const stages = holds.map((x, i) => `<span class="wui-stg${i < st || phase === 'done' ? ' ok' : i === st ? ' on' : ''}">שלב ${i + 1} · ${x} שנ׳</span>`).join('');
      let mid;
      if (phase === 'reps') mid = `${ring(5, 'חזרות')}<p class="wui-tmsg">מבצעים 5 חזרות מבוקרות, ואז לוחצים להתחלת ההחזקה.</p><button type="button" class="wui-big-btn" id="wui-go">התחלת החזקה · ${holds[st]} שניות</button>`;
      else if (phase === 'hold') mid = `${ring(holds[st], 'שניות החזקה')}<p class="wui-tmsg">מחזיקים סטטית, עם מתח מלא בשריר. נושמים באופן רציף.</p><button type="button" class="wui-big-btn ghost" id="wui-skip">דילוג על ההחזקה</button>`;
      else mid = `${ring(15, 'חזרות')}<p class="wui-tmsg">הסט הושלם: 15 חזרות ו-30 שניות החזקה.</p><button type="button" class="wui-big-btn" id="wui-mark">סימון הסט כבוצע</button>`;
      body().innerHTML = `<div class="wui-tm-wrap"><h2 id="wui-sheet-title">איזומיקס מתקדם</h2><div class="wui-tsub">${setTitle(ei, si)}</div><div class="wui-stages">${stages}</div>${mid}</div>`;
      const go = document.getElementById('wui-go'), skip = document.getElementById('wui-skip'), mark = document.getElementById('wui-mark');
      if (go) go.onclick = () => { unlock(); view('hold'); timer.run(holds[st], 'שניות החזקה', next); };
      if (skip) skip.onclick = () => { timer.stop(); next(); };
      if (mark) mark.onclick = () => { const s = session().exercises[ei].sets[si]; commitSet(ei, si, s.reps || 15); };
    };
    const next = () => { st += 1; view(st >= holds.length ? 'done' : 'reps'); };
    openSheet('<div></div>');
    view('reps');
  }

  function isoburst(ei, si) {
    const ws = session();
    if (!ws) return;
    unlock();
    const ex = ws.exercises[ei], meta = rowMeta(ex.sets)[si];
    const n = +ex.sets[si].segs || ISOB_SEGS[meta.num - 1] || 1;
    const prev = (prevRawReps(ex.name, si) || String(ex.sets[si].prev_reps || '')).split('+').map(Number);
    const reps = [];
    let seg = 0, cnt = 10;
    const note = ex.sets[si].note || ISOB_NOTE[meta.num - 1] || '';
    const segs = () => (reps.length ? `<div class="wui-segs">${reps.map((x, i) => `<span>מקטע ${i + 1}: ${x} חז׳ · ${x} שנ׳</span>`).join('')}</div>` : '');
    const view = phase => {
      let mid;
      if (phase === 'ready') mid = `${ring(15, 'שניות בתנועה')}<p class="wui-tmsg">מקטע ${seg + 1} מתוך ${n}: 15 שניות של חזרות רצופות בקצב קבוע. סופרים חזרות.</p><button type="button" class="wui-big-btn" id="wui-go">התחלת מקטע ${seg + 1}</button>`;
      else if (phase === 'work') mid = `${ring(15, 'שניות בתנועה')}<p class="wui-tmsg">חזרות רצופות, טווח מלא, וסופרים.</p>`;
      else if (phase === 'count') mid = `<p class="wui-tmsg">כמה חזרות יצאו ב-15 השניות?</p><div class="wui-stepper"><button type="button" id="wui-plus" aria-label="עוד חזרה">+</button><output id="wui-cnt" dir="ltr">${cnt}</output><button type="button" id="wui-minus" aria-label="פחות חזרה">−</button></div><button type="button" class="wui-big-btn" id="wui-hold">החזקה של ${cnt} שניות</button>`;
      else if (phase === 'hold') mid = `${ring(cnt, 'שניות החזקה')}<p class="wui-tmsg">מחזיקים סטטית – כמספר החזרות שבוצעו.</p>`;
      else mid = `<p class="wui-tmsg">הסט הושלם.</p><button type="button" class="wui-big-btn" id="wui-mark">סימון הסט כבוצע</button>`;
      body().innerHTML = `<div class="wui-tm-wrap"><h2 id="wui-sheet-title">איזובראסט</h2><div class="wui-tsub">${setTitle(ei, si)}${note ? ' · ' + prose(note) : ''}</div>${mid}${segs()}</div>`;
      const $ = id => document.getElementById(id);
      if ($('wui-go')) $('wui-go').onclick = () => { unlock(); view('work'); timer.run(15, 'שניות בתנועה', () => { cnt = prev[seg] > 0 ? prev[seg] : cnt; view('count'); }); };
      if ($('wui-plus')) $('wui-plus').onclick = () => { cnt += 1; view('count'); };
      if ($('wui-minus')) $('wui-minus').onclick = () => { cnt = Math.max(1, cnt - 1); view('count'); };
      if ($('wui-hold')) $('wui-hold').onclick = () => { unlock(); view('hold'); timer.run(cnt, 'שניות החזקה', () => { reps.push(cnt); seg += 1; view(seg >= n ? 'done' : 'ready'); }); };
      if ($('wui-mark')) $('wui-mark').onclick = () => commitSet(ei, si, reps.join('+'));
    };
    openSheet('<div></div>');
    view('ready');
  }

  window.WUI = {
    planListHtml, sessionHtml, exBlockHtml, setRowHtml, updateProgress, onSetToggled,
    detail, tech, guide: guideSheet, isomix, isoburst, closeSheet,
  };
})();
