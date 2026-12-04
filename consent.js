// Fremtidskompasset: consent for statistics cookies, and Microsoft Clarity only after a yes.
//
// Danish cookie rules require consent before statistics cookies are set, so Clarity is not
// loaded at all until the visitor presses "Accepter". "Afvis" is just as easy, the choice is
// remembered for 6 months, and it can be changed at any time from the link at the bottom.
(() => {
  'use strict';

  const ClarityProject = 'zntn1i1u8j';
  const Key = 'fk-consent';
  const ValidDays = 183; // Ask again after 6 months.

  function read() {
    try {
      const saved = JSON.parse(localStorage.getItem(Key) || 'null');
      if (!saved || Date.now() - saved.date > ValidDays * 24 * 60 * 60 * 1000) return null;
      return saved;
    } catch {
      return null;
    }
  }

  function save(analytics) {
    try {
      localStorage.setItem(Key, JSON.stringify({ analytics, date: Date.now() }));
    } catch {
      // Not saved: the banner is simply shown again next time.
    }
  }

  // ---------------------------------------------------------------- Microsoft Clarity

  let clarityLoaded = false;

  function loadClarity() {
    if (clarityLoaded) return;
    clarityLoaded = true;
    // Microsoft's own snippet, run only after consent.
    (function (c, l, a, r, i, t, y) {
      c[a] = c[a] || function () { (c[a].q = c[a].q || []).push(arguments); };
      t = l.createElement(r); t.async = 1; t.src = 'https://www.clarity.ms/tag/' + i;
      y = l.getElementsByTagName(r)[0]; y.parentNode.insertBefore(t, y);
    })(window, document, 'clarity', 'script', ClarityProject);
    window.clarity('consent');
  }

  /** Removes Clarity's cookies on our own domain when consent is withdrawn. */
  function removeClarityCookies() {
    ['_clck', '_clsk', 'CLID', 'ANONCHK', 'MR', 'MUID', 'SM'].forEach((name) => {
      document.cookie = `${name}=; Max-Age=0; path=/`;
      document.cookie = `${name}=; Max-Age=0; path=/; domain=${location.hostname}`;
    });
  }

  // ---------------------------------------------------------------- The banner

  function showBanner() {
    if (document.getElementById('consent-banner')) return;
    const banner = document.createElement('section');
    banner.id = 'consent-banner';
    banner.className = 'consent-banner';
    banner.setAttribute('role', 'region');
    banner.setAttribute('aria-label', 'Cookies');
    banner.innerHTML = `
      <div class="consent-text">
        <h2>Må vi måle, hvordan siden bliver brugt?</h2>
        <p>Med dit ja bruger vi Microsoft Clarity til at se, hvor folk klikker og scroller, så vi kan gøre siden bedre. Det sætter statistik-cookies, og data sendes til Microsoft. Det du skriver, din profil og AI-chatten bliver skjult. Siderne virker helt ens, uanset hvad du vælger. <a href="#cookies">Læs mere om cookies</a>.</p>
      </div>
      <div class="consent-actions">
        <button class="btn btn-primary" type="button" data-consent="yes">Accepter</button>
        <button class="btn btn-primary" type="button" data-consent="no">Afvis</button>
      </div>`;
    document.body.append(banner);
    banner.addEventListener('click', (event) => {
      const choice = event.target.closest('[data-consent]')?.dataset.consent;
      if (!choice) return;
      decide(choice === 'yes');
    });
  }

  function hideBanner() {
    document.getElementById('consent-banner')?.remove();
  }

  function decide(analytics) {
    const before = read();
    save(analytics);
    hideBanner();
    renderStatus();
    if (analytics) {
      loadClarity();
    } else {
      removeClarityCookies();
      // Clarity can't be unloaded from a running page, so start fresh without it.
      if (clarityLoaded || before?.analytics) location.reload();
    }
  }

  /** The current choice, shown on the Cookies page. */
  function renderStatus() {
    const out = document.getElementById('consent-status');
    if (!out) return;
    const saved = read();
    out.textContent = !saved
      ? 'Du har ikke valgt endnu.'
      : saved.analytics
        ? `Du har sagt ja til statistik-cookies den ${new Date(saved.date).toLocaleDateString('da-DK')}.`
        : `Du har sagt nej til statistik-cookies den ${new Date(saved.date).toLocaleDateString('da-DK')}.`;
  }

  function start() {
    const saved = read();
    if (saved?.analytics) loadClarity();
    if (!saved) showBanner();
    renderStatus();
    // "Cookie-indstillinger": open the banner again to change the choice.
    document.addEventListener('click', (event) => {
      if (event.target.closest('[data-consent-open]')) {
        event.preventDefault();
        showBanner();
        document.querySelector('#consent-banner button')?.focus();
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
