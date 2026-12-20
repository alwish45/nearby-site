// App store links on every page. On Android, App Store links become Google
// Play links once PowHour is live there. Until then they say "Coming soon".
//
// LAUNCH DAY: when Google Play shows the app as live, set PLAY_LIVE = true.
const PLAY_LIVE = false;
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

(function () {
  if (!/Android/i.test(navigator.userAgent)) return;
  document.querySelectorAll('a[href*="apps.apple.com"]').forEach(a => {
    if (PLAY_LIVE) {
      a.href = PLAY_URL;
      a.textContent = a.textContent.replace(/App Store/g, 'Google Play');
      return;
    }
    const note = document.createElement('span');
    note.className = a.className; note.style.background = '#4a586b'; note.style.color = '#fff'; note.style.cursor = 'default';
    note.textContent = 'Coming soon to Android';
    note.setAttribute('role', 'note');
    a.replaceWith(note);
  });
})();
