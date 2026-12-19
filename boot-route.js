/* ══ 🚀 פתיחה מהירה: לאן לקפוץ בלי לחכות לשרת ══
   קודם כל פתיחה עברה דרך מסך ההתחברות, וגם מי שכבר מחובר חיכה שם לשלוש
   שאילתות ניתוב (עד 4 שניות כשהמסד עמוס). כאן ההחלטה נעשית מהמכשיר בלבד:
   יש התחברות שמורה, ויש ניתוב שמור מהכניסה הקודמת של אותו מייל → ישר לשם.
   ניתוב שהתיישן מתקן את עצמו בעמוד היעד, והתחברות שפגה מחזירה למסך הכניסה.

   שום דבר כאן לא נוגע ב-document: getItem מועבר מבחוץ, והבדיקות טוענות
   את הקובץ בלי דפדפן. */
(function () {
  /* המפתח שבו supabase-js v2 שומר את ההתחברות: sb-<מזהה הפרויקט>-auth-token */
  const AUTH_KEY = 'sb-luwknflmhvcxgifzxgrk-auth-token';
  const ROUTES = Object.freeze(['dashboard.html', 'coach.html', 'admin.html']);

  function pick(getItem) {
    try {
      const s = JSON.parse(getItem(AUTH_KEY) || 'null');
      const email = s && s.user && s.user.email;
      if (!email || !s.refresh_token) return null;
      const route = getItem('fj_route');
      const forEmail = getItem('fj_route_for');
      if (ROUTES.indexOf(route) === -1 || !forEmail) return null;
      return String(forEmail).toLowerCase() === String(email).toLowerCase() ? route : null;
    } catch (e) {
      return null;
    }
  }

  window.BootRoute = Object.freeze({ AUTH_KEY, ROUTES, pick });
})();
