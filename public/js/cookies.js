// IS 403 REQUIREMENT: COOKIES
//cookies using express session are located in index.js. 
//these cookies are just used to manage user consent


// The cookie_notice cookie remembers for 180 days that a visitor closed the
// notice. The server also uses connect.sid for sessions.
// If you add a cookie, list it in views/partials/cookie-banner.ejs. Ask before
// saving any cookie the site does not need. This cookie can be changed in the
// browser, so never use one like it for logins or anything private.
// Cookie helpers read and write the consent preference without a server round trip.
const parseCookie = (cookies, name) => {
  const pair = cookies.split('; ').find(item => item.startsWith(`${name}=`));
  return pair ? pair.slice(name.length + 1) : '';
};
const cookieText = (name, value, days, secure) =>
  `${name}=${value}; Max-Age=${days * 86400}; Path=/; SameSite=Lax${secure ? '; Secure' : ''}`;

if (typeof document !== 'undefined') (() => {
  const banner = document.querySelector('[data-cookie-banner]');
  const info = document.querySelector('[data-cookie-info]');
  let reopened = false;

  // IS 403 REQUIREMENT: COOKIES - READ the cookie.
  // If the visitor has already closed the notice, keep it hidden.
  banner.hidden = parseCookie(document.cookie, 'cookie_notice') === 'closed';
  info.hidden = false;
  info.addEventListener('click', () => {
    reopened = true;
    banner.hidden = false;
    banner.focus();
  });
  banner.querySelector('[data-cookie-close]').addEventListener('click', () => {
    // IS 403 REQUIREMENT: COOKIES - SAVE the cookie.
    // When the visitor selects "Got it", remember that for 180 days.
    document.cookie = cookieText('cookie_notice', 'closed', 180, window.location.protocol === 'https:');
    banner.hidden = true;
    if (reopened) info.focus();
    reopened = false;
  });
})();

if (typeof module !== 'undefined') module.exports = { parseCookie, cookieText };
