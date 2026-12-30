// App store links on every page. On Android, App Store links become Google
// Play links. PowHour has been live there since Dec 29, 2026; if it's ever
// taken down, set PLAY_LIVE = false and they say "Coming soon" again.
const PLAY_LIVE = true;
const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.nearbyutah.app';
const APP_STORE_URL = 'https://apps.apple.com/us/app/id6812937568';

// For buttons a page adds later (share-kit.js, after someone RSVPs): where
// "Get the app" should go on this phone. installable is false on Android until
// PLAY_LIVE, and on computers (nothing to install there).
window.powhourStore = function () {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return { href: PLAY_LIVE ? PLAY_URL : null, store: 'Google Play', installable: PLAY_LIVE, android: true };
  const apple = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  return { href: APP_STORE_URL, store: 'the App Store', installable: apple, android: false };
};

// On a computer the App Store link stays, and the page's first visible one gets
// a Google Play link beside it: the visitor's phone could be either kind.
(function () {
  if (!PLAY_LIVE || /Android/i.test(navigator.userAgent) || window.powhourStore().installable) return;
  const first = [...document.querySelectorAll('a[href*="apps.apple.com"]')].find(a => !a.closest('[hidden]'));
  if (!first) return;
  const play = document.createElement('a');
  play.href = PLAY_URL; play.textContent = 'Google Play';
  if (!first.className) { // a link inside a sentence
    play.style.cssText = first.style.cssText;
    first.after(' (iPhone) or ', play, ' (Android)');
    return;
  }
  const line = document.createElement('p');
  line.style.cssText = 'text-align:center;font-size:15px;margin:10px 0';
  play.style.color = 'inherit';
  line.append('On Android? Get it on ', play, '.');
  first.after(line);
})();

(function () {
  if (!/Android/i.test(navigator.userAgent)) return;
  document.querySelectorAll('a[href*="apps.apple.com"]').forEach(a => {
    if (PLAY_LIVE) {
      a.href = PLAY_URL;
      a.textContent = a.textContent.replace(/(the )?App Store/g, 'Google Play');
      return;
    }
    const note = document.createElement('span');
    note.className = a.className; note.style.background = '#4a586b'; note.style.color = '#fff'; note.style.cursor = 'default';
    note.textContent = 'Coming soon to Android';
    note.setAttribute('role', 'note');
    a.replaceWith(note);
  });
})();
