// Cookie notice. The site's only cookie, cookie_notice, remembers for 180 days
// that a visitor closed the notice.
// If you add a cookie, list it in views/partials/cookie-banner.ejs. Ask before
// saving any cookie the site does not need. This cookie can be changed in the
// browser, so never use one like it for logins or anything private.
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

  banner.hidden = parseCookie(document.cookie, 'cookie_notice') === 'closed';
  info.hidden = false;
  info.addEventListener('click', () => {
    reopened = true;
    banner.hidden = false;
    banner.focus();
  });
  banner.querySelector('[data-cookie-close]').addEventListener('click', () => {
    document.cookie = cookieText('cookie_notice', 'closed', 180, window.location.protocol === 'https:');
    banner.hidden = true;
    if (reopened) info.focus();
    reopened = false;
  });
})();

if (typeof module !== 'undefined') module.exports = { parseCookie, cookieText };
