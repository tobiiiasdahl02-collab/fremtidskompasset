// Fremtidskompasset: accounts for students and private users, school licences, the 19 kr.
// subscription, and the paywall in front of the paid parts.
//
// Free: looking around (educations, search, glossary, jobs, salaries, vacancies).
// Paid: the AI chats, the personality test, the profile with CV and suggestions, favourites.
// The page only hides the paid parts; the AI server checks access itself (src/utils/access.ts).
(() => {
  'use strict';

  const C = window.FKCompany;
  const db = C?.configured ? C.db : null;
  const $ = (id) => document.getElementById(id);
  const esc = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const isEmail = (text) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim());
  const date = (value) => new Date(value).toLocaleDateString('da-DK', { day: 'numeric', month: 'long', year: 'numeric' });
  const returnUrl = () => `${location.origin}${location.pathname}`;

  const state = {
    ready: false,
    session: null,
    access: null, // the row from my_access()
    isCompany: false,
    view: 'signup', // signup | login | forgot | checkEmail
    message: '',
    error: '',
  };

  const hasAccess = () => Boolean(state.access?.access);

  // ---------------------------------------------------------------- Loading

  async function load() {
    if (!state.session) {
      state.access = null;
      state.isCompany = false;
    } else {
      db.rpc('touch_activity').then(() => {}, () => {});
      const [access, company] = await Promise.all([
        db.rpc('my_access'),
        db.from('companies').select('id').eq('id', state.session.user.id).maybeSingle(),
      ]);
      state.access = access.data?.[0] || null;
      state.isCompany = Boolean(company.data);
    }
    state.ready = true;
    render();
    applyPaywall();
  }

  // ---------------------------------------------------------------- The paywall

  const PaidSections = ['test', 'ai', 'profil', 'favoritter'];

  function paywallCard() {
    return `<div class="paywall" role="note">
      <p class="paywall-badge" aria-hidden="true">🔒</p>
      <div class="stack">
        <h3>Det her kræver fuld adgang</h3>
        <p>Med fuld adgang kan du bruge AI-guiden og AI-vejlederen, tage personlighedstesten, lave din profil med CV og forslag og gemme favoritter.</p>
        <p class="paywall-price"><b>19 kr. om måneden</b> eller gratis gennem din skoles licens.</p>
        <a class="btn btn-primary" href="#konto">${state.session ? 'Få fuld adgang' : 'Opret bruger eller log ind'}</a>
      </div>
    </div>`;
  }

  function applyPaywall() {
    const locked = Boolean(db) && !hasAccess();
    PaidSections.forEach((id) => {
      const section = $(id);
      if (!section) return;
      section.classList.toggle('is-locked', locked);
      const wrap = section.querySelector('.wrap');
      let card = wrap.querySelector(':scope > .paywall');
      if (locked && id !== 'profil') {
        if (!card) {
          wrap.querySelector('.section-head').insertAdjacentHTML('afterend', '<div class="paywall-slot"></div>');
          card = wrap.querySelector(':scope > .paywall-slot');
        }
        card.outerHTML = paywallCard();
      } else if (card) {
        card.remove();
      }
    });
    document.body.classList.toggle('has-access', !locked);
  }

  // ---------------------------------------------------------------- The account panel (#konto)

  const notice = () => [
    state.error ? `<p class="form-error" role="alert">${esc(state.error)}</p>` : '',
    state.message ? `<p class="form-ok" role="status">${esc(state.message)}</p>` : '',
  ].join('');

  function loggedOut() {
    if (state.view === 'checkEmail') {
      return `<h3>Tjek din e-mail</h3>
        <p>Vi har sendt en mail med et link. Tryk på linket for at bekræfte din e-mail, og log så ind her.</p>
        <p class="small muted">Kan du ikke finde mailen, så kig i spam.</p>
        <button class="link-btn" type="button" data-account-view="login">Gå til log ind</button>`;
    }
    if (state.view === 'forgot') {
      return `<form class="company-form" data-account-form="forgot" novalidate>
        <h3>Glemt adgangskode</h3>
        <div class="field"><label for="a-forgot-email">E-mail</label><input id="a-forgot-email" name="email" type="email" autocomplete="email"></div>
        <div class="form-notice">${notice()}</div>
        <button class="btn btn-primary" type="submit">Send link</button>
        <button class="link-btn" type="button" data-account-view="login">Tilbage til log ind</button>
      </form>`;
    }
    const signup = state.view === 'signup';
    return `<div class="switch company-switch" role="tablist" aria-label="Opret bruger eller log ind">
        <button type="button" role="tab" data-account-view="signup" aria-selected="${signup}">Opret bruger</button>
        <button type="button" role="tab" data-account-view="login" aria-selected="${!signup}">Log ind</button>
      </div>
      <form class="company-form" data-account-form="${signup ? 'signup' : 'login'}" novalidate>
        <div class="field"><label for="a-email">E-mail</label><input id="a-email" name="email" type="email" autocomplete="email"></div>
        <div class="field"><label for="a-password">Adgangskode</label><input id="a-password" name="password" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}">${signup ? '<span class="small muted">Mindst 8 tegn</span>' : ''}</div>
        ${signup ? '<div class="field"><label for="a-code">Kode fra din skole <span class="muted">(valgfri)</span></label><input id="a-code" name="code" placeholder="Fx OSTERBRO-7K2Q" autocomplete="off" autocapitalize="characters"><span class="small muted">Med koden får du fuld adgang med det samme, uden at bekræfte din e-mail.</span></div>' : ''}
        ${signup ? '<label class="check"><input type="checkbox" name="terms"> <span>Jeg har læst og accepterer <a href="#vilkaar">brugervilkårene</a> og <a href="#gdpr">privatlivspolitikken</a>.</span></label>' : ''}
        <div class="form-notice">${notice()}</div>
        <button class="btn btn-primary" type="submit">${signup ? 'Opret bruger' : 'Log ind'}</button>
        ${signup ? '' : '<button class="link-btn" type="button" data-account-view="forgot">Glemt adgangskode?</button>'}
      </form>`;
  }

  function status() {
    const a = state.access || {};
    if (a.subscription_status && ['active', 'trialing', 'past_due'].includes(a.subscription_status)) {
      const late = a.subscription_status === 'past_due';
      return `<p class="access-status ok">✓ Fuld adgang med abonnement, 19 kr. om måneden.</p>
        ${a.subscription_period_end ? `<p class="small muted">${late ? 'Betalingen er ikke gået igennem. Opdater dit kort.' : `Næste betaling ${date(a.subscription_period_end)}.`}</p>` : ''}
        <button class="btn btn-ghost" type="button" data-account-action="portal">Kvitteringer, kort og opsigelse</button>`;
    }
    if (a.access && a.school) {
      return `<p class="access-status ok">✓ Fuld adgang gennem ${esc(a.school)}.</p>
        <p class="small muted">Licensen gælder til ${date(a.license_valid_until)}.</p>`;
    }
    if (a.access) return '<p class="access-status ok">✓ Du har fuld adgang.</p>';
    return `<p class="access-status">Du har ikke fuld adgang endnu. Vælg en af de to måder:</p>
      <div class="access-options">
        <form class="access-option" data-account-form="license" novalidate>
          <h4>Kode fra din skole</h4>
          <p class="small muted">Har din skole en licens, har du fået en kode af din lærer eller vejleder.</p>
          <div class="add-row"><input name="code" placeholder="Fx OSTERBRO-7K2Q" aria-label="Licenskode" autocomplete="off" autocapitalize="characters"><button class="btn btn-primary" type="submit">Brug kode</button></div>
        </form>
        <form class="access-option" data-account-form="buy" novalidate>
          <h4>19 kr. om måneden</h4>
          <p class="small muted">Betal sikkert med kort eller MobilePay. Opsig, når du vil. 14 dages fortrydelsesret.</p>
          <label class="check"><input type="checkbox" name="adult"> <span>Jeg er fyldt 18 år, eller jeg er forælder og betaler for mit barn.</span></label>
          <button class="btn btn-primary" type="submit">Gå til betaling</button>
        </form>
      </div>`;
  }

  function loggedIn() {
    const email = esc(state.session.user.email || '');
    if (state.isCompany && !state.access?.access) {
      return `<h3>Du er logget ind som virksomhed</h3>
        <p>Virksomhedskonti har ikke adgang til elevernes funktioner. Log ud for at logge ind som elev eller privat bruger.</p>
        <div class="form-notice">${notice()}</div>
        <button class="btn btn-ghost" type="button" data-account-action="logout">Log ud</button>`;
    }
    return `<div class="company-top"><div><p class="small muted">Logget ind som</p><h3>${email}</h3></div>
        <button class="btn btn-ghost" type="button" data-account-action="logout">Log ud</button></div>
      <div class="form-notice">${notice()}</div>
      ${status()}
      ${state.access?.is_member ? '<button class="link-btn muted" type="button" data-account-action="delete">Slet min konto</button>' : ''}`;
  }

  function render() {
    const panel = $('konto');
    if (!panel) return;
    if (!db) {
      panel.hidden = true;
      return;
    }
    panel.hidden = false;
    panel.innerHTML = !state.ready ? '<p class="muted">Henter …</p>' : state.session ? loggedIn() : loggedOut();
  }

  function say(kind, text) {
    state.error = kind === 'error' ? text : '';
    state.message = kind === 'ok' ? text : '';
  }

  /** Shows a message without drawing the form again, so nothing typed is lost. */
  function sayInPlace(kind, text) {
    say(kind, text);
    const slot = $('konto').querySelector('.form-notice');
    if (slot) slot.innerHTML = notice();
    else render();
  }

  function danish(error) {
    const text = String(error?.message || error || '');
    if (/invalid login credentials/i.test(text)) return 'Forkert e-mail eller adgangskode.';
    if (/email not confirmed/i.test(text)) return 'Du mangler at bekræfte din e-mail. Tjek din indbakke, også spam.';
    if (/already registered|already been registered|user already exists/i.test(text)) return 'Der findes allerede en bruger med den e-mail. Log ind i stedet.';
    if (/rate limit|too many/i.test(text)) return 'Der er prøvet for mange gange. Vent et par minutter, og prøv igen.';
    if (/failed to fetch|network/i.test(text)) return 'Der er ingen forbindelse. Tjek dit internet, og prøv igen.';
    // Our own messages from the database are already in Danish.
    if (/[æøå]|Koden|kode|Opsig|logget ind|allerede|gyldig/i.test(text) && text.length < 160) return text;
    return 'Noget gik galt. Prøv igen om lidt.';
  }

  async function goToStripe(endpoint) {
    const token = state.session?.access_token;
    const { ok, data } = await window.FKBridge.post(endpoint, { returnUrl: returnUrl() }, token);
    if (!ok || !data?.url) throw new Error(data?.error || 'Betalingen kunne ikke startes. Prøv igen om lidt.');
    location.href = data.url;
  }

  // ---------------------------------------------------------------- Forms and buttons

  async function submit(event) {
    const form = event.target.closest('[data-account-form]');
    if (!form) return;
    event.preventDefault();
    const kind = form.dataset.accountForm;
    const get = (name) => form.elements[name];
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      if (kind === 'signup') {
        const email = get('email').value.trim();
        const password = get('password').value;
        if (!isEmail(email)) throw new Error('Skriv en gyldig e-mail.');
        if (password.length < 8) throw new Error('Adgangskoden skal være på mindst 8 tegn.');
        if (!get('terms').checked) throw new Error('Sæt flueben for at acceptere brugervilkårene.');
        const code = get('code').value.trim();
        if (code) {
          // With the school's code the account is ready at once, so log straight in.
          const { data: school, error: codeError } = await db.rpc('signup_with_license', { signup_email: email, signup_password: password, license_code: code });
          if (codeError) throw codeError;
          const { error: loginError } = await db.auth.signInWithPassword({ email, password });
          if (loginError) throw loginError;
          say('ok', `Velkommen! Du har nu fuld adgang gennem ${school}.`);
        } else {
          const { data, error } = await db.auth.signUp({ email, password, options: { emailRedirectTo: returnUrl(), data: { account_type: 'member' } } });
          if (error) throw error;
          if (data.user?.identities?.length === 0) throw new Error('already registered');
          if (!data.session) {
            state.view = 'checkEmail';
            render();
          }
        }
      }
      if (kind === 'login') {
        const { error } = await db.auth.signInWithPassword({ email: get('email').value.trim(), password: get('password').value });
        if (error) throw error;
      }
      if (kind === 'forgot') {
        const email = get('email').value.trim();
        if (!isEmail(email)) throw new Error('Skriv en gyldig e-mail.');
        const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo: returnUrl() });
        if (error) throw error;
        sayInPlace('ok', 'Hvis e-mailen findes, har vi sendt et link. Tjek din indbakke, også spam.');
      }
      if (kind === 'license') {
        const code = get('code').value.trim();
        if (code.length < 6) throw new Error('Skriv koden fra din skole.');
        const { data, error } = await db.rpc('redeem_license', { license_code: code });
        if (error) throw error;
        say('ok', `Velkommen! Du har nu fuld adgang gennem ${data}.`);
        await load();
      }
      if (kind === 'buy') {
        if (!get('adult').checked) throw new Error('Er du under 18 år, skal en forælder betale. Sæt flueben, når det er på plads.');
        await goToStripe('/api/checkout');
      }
    } catch (error) {
      sayInPlace('error', danish(error));
    }
    button.disabled = false;
  }

  async function click(event) {
    const view = event.target.closest('[data-account-view]');
    if (view) {
      state.view = view.dataset.accountView;
      say('', '');
      render();
      return;
    }
    const action = event.target.closest('[data-account-action]')?.dataset.accountAction;
    if (!action) return;
    try {
      if (action === 'logout') {
        await db.auth.signOut();
        state.view = 'login';
        say('', '');
      }
      if (action === 'portal') await goToStripe('/api/billing-portal');
      if (action === 'delete') {
        if (!confirm('Vil du slette din konto? Det kan ikke fortrydes.')) return;
        const { error } = await db.rpc('delete_my_account');
        if (error) throw error;
        await db.auth.signOut();
        state.view = 'signup';
        say('ok', 'Din konto er slettet.');
        render();
      }
    } catch (error) {
      sayInPlace('error', danish(error));
    }
  }

  // ---------------------------------------------------------------- Start

  function start() {
    render();
    applyPaywall();
    if (!db) return;
    const panel = $('konto');
    panel.addEventListener('submit', submit);
    panel.addEventListener('click', click);

    // Back from Stripe.
    const paid = new URLSearchParams(location.search).get('betaling');
    if (paid) {
      say(paid === 'gennemfoert' ? 'ok' : 'error', paid === 'gennemfoert'
        ? 'Tak! Din betaling er gennemført. Det kan tage et øjeblik, før adgangen er aktiv.'
        : 'Betalingen blev afbrudt. Du har ikke betalt noget.');
      history.replaceState(null, '', location.pathname + location.hash);
      if (paid === 'gennemfoert') {
        // Stripe tells our server a moment after; check again a few times.
        let tries = 0;
        const timer = setInterval(async () => {
          tries += 1;
          await load();
          if (hasAccess() || tries >= 10) clearInterval(timer);
        }, 3000);
      }
    }

    let lastUser;
    db.auth.onAuthStateChange((event, session) => {
      state.session = session;
      if (event === 'TOKEN_REFRESHED' || (event === 'SIGNED_IN' && lastUser === session?.user?.id)) return;
      lastUser = session?.user?.id;
      if (event === 'SIGNED_IN' && session?.user?.user_metadata?.account_type === 'member' && /type=signup/.test(location.hash)) {
        setTimeout(() => window.FKPages?.goTo('konto'), 0);
      }
      setTimeout(load, 0);
    });
  }

  window.FKAccount = {
    hasAccess,
    token: async () => (db ? (await db.auth.getSession()).data.session?.access_token : null),
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
