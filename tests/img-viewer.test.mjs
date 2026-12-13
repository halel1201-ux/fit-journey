// בדיקות ל-img-viewer.js: איזה קישור נחשב תמונה (ונפתח בתוך האפליקציה) ואיזה ממשיך החוצה.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const code = readFileSync(new URL('../img-viewer.js', import.meta.url), 'utf8');
const ctx = vm.createContext({ window: {}, URL, console });
vm.runInContext(code, ctx, { filename: 'img-viewer.js' });
const { isImageUrl } = ctx.window.ImgViewer;

test('תמונה מהצ\'אט (כתובת ציבורית של האחסון) נפתחת בפנים', () => {
  assert.equal(isImageUrl('https://abc.supabase.co/storage/v1/object/public/chat-files/a%40b.com/1700_x.jpg'), true);
  assert.equal(isImageUrl('https://abc.supabase.co/storage/v1/object/public/chat-files/x.PNG'), true);
  assert.equal(isImageUrl('https://abc.supabase.co/x/photo.webp'), true);
  assert.equal(isImageUrl('https://abc.supabase.co/x/photo.heic'), true);
});

test('קישור חתום עם ?token עדיין מזוהה כתמונה', () => {
  assert.equal(isImageUrl('https://abc.supabase.co/storage/v1/object/sign/blood-tests/a/1/1_0.jpg?token=eyJhbGci.x.y'), true);
});

test('PDF, סרטון, וואטסאפ וקישור בלי סיומת ממשיכים כרגיל', () => {
  assert.equal(isImageUrl('https://abc.supabase.co/storage/v1/object/sign/blood-tests/a/1/1_0.pdf?token=x'), false);
  assert.equal(isImageUrl('https://abc.supabase.co/chat-files/clip.mp4'), false);
  assert.equal(isImageUrl('https://wa.me/?text=hello.jpg'), false);
  assert.equal(isImageUrl('https://example.com/page'), false);
  assert.equal(isImageUrl(''), false);
  assert.equal(isImageUrl(null), false);
});

test('javascript: ו-data שאינו תמונה לא נפתחים', () => {
  assert.equal(isImageUrl('javascript:alert(1)//x.jpg'), false);
  assert.equal(isImageUrl('data:text/html,<b>x</b>'), false);
  assert.equal(isImageUrl('data:image/png;base64,AAAA'), true);
});
