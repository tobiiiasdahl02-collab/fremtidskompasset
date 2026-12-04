// Fremtidskompasset: the company section and the vacancies under Jobs.
// Companies sign up, post vacancies, and an admin approves them before anyone else sees them.
// Everything is stored in Supabase. Who may read or change what is decided by the database's
// own rules (supabase/schema.sql), not by this file.
(() => {
  'use strict';

  // The project's public address and publishable key. Both are meant to be public: the
  // database rules decide what each visitor may do. Never put the secret service key here.
  const Config = {
    url: 'https://pogatvskyfezcqxxezrw.supabase.co',
    key: 'sb_publishable_HaH--o1DfqwZgxuKK4o8jg_uUGEA0_l',
  };

  const F = window.FK;
  const $ = (id) => document.getElementById(id);
  const esc = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const words = (query) => F.normalize(query).split(/\s+/).filter(Boolean);

  const Kinds = ['Fuldtid', 'Deltid', 'Studiejob', 'Fritidsjob', 'Læreplads', 'Praktik'];
  const KindColors = { Fuldtid: '#3F5F9E', Deltid: '#5B6FB0', Studiejob: '#7A5AA6', Fritidsjob: '#B44E6B', Læreplads: '#347E83', Praktik: '#2F7D5B' };
  const StatusText = { pending: 'Venter på godkendelse', approved: 'Godkendt og synlig', rejected: 'Afvist' };
  const PostFields = 'id, title, kind, city, description, apply, deadline, status, created_at, company_id, companies(name, city, about)';

  const configured = Boolean(Config.url && Config.key && window.FKSupabase);
  const db = configured
    ? window.FKSupabase.createClient(Config.url, Config.key, { auth: { flowType: 'implicit', persistSession: true, detectSessionInUrl: true } })
    : null;

  const state = {
    view: 'signup', // signup | login | forgot | recovery | checkEmail
    session: null,
    company: null,
    isAdmin: false,
    ownPosts: [],
    pending: [],
    approved: [],
    pendingReviews: [],
    approvedReviews: [],
    licenses: [],
    vacancies: null, // null until loaded
    vacanciesError: false,
    message: '',
    error: '',
    noticeAt: '', // which form the message belongs to
  };

  const today = () => new Date().toISOString().slice(0, 10);
  const isOpen = (post) => !post.deadline || post.deadline >= today();
  const formatDate = (date) => new Date(`${date}T12:00:00`).toLocaleDateString('da-DK', { day: 'numeric', month: 'long', year: 'numeric' });
  const isEmail = (text) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text.trim());

  /** Supabase's English error messages, in plain Danish. */
  function danish(error) {
    const text = String(error?.message || error || '');
    if (/invalid login credentials/i.test(text)) return 'Forkert e-mail eller adgangskode.';
    if (/email not confirmed/i.test(text)) return 'Du mangler at bekræfte din e-mail. Tjek din indbakke, også spam.';
    if (/already registered|already been registered|user already exists/i.test(text)) return 'Der findes allerede en virksomhed med den e-mail. Log ind i stedet.';
    if (/password should be at least|weak password/i.test(text)) return 'Adgangskoden skal være på mindst 8 tegn.';
    if (/rate limit|too many/i.test(text)) return 'Der er prøvet for mange gange. Vent et par minutter, og prøv igen.';
    if (/30 opslag|^Skriv /.test(text)) return text;
    if (/duplicate key|unique/i.test(text)) return 'Koden fandtes i forvejen. Prøv igen.';
    if (/failed to fetch|network/i.test(text)) return 'Der er ingen forbindelse. Tjek dit internet, og prøv igen.';
    return 'Noget gik galt. Prøv igen om lidt.';
  }

  // ---------------------------------------------------------------- Loading data

  async function loadVacancies() {
    if (!db) return;
    const { data, error } = await db.from('job_posts').select(PostFields).eq('status', 'approved').order('created_at', { ascending: false });
    state.vacanciesError = Boolean(error);
    state.vacancies = error ? [] : data.filter(isOpen);
    document.dispatchEvent(new Event('fk:vacancies'));
  }

  async function loadAccount() {
    const user = state.session?.user;
    if (!user) {
      Object.assign(state, { company: null, isAdmin: false, ownPosts: [], pending: [], approved: [], pendingReviews: [], approvedReviews: [] });
      return;
    }
    const [company, admin, own] = await Promise.all([
      db.from('companies').select('id, name, cvr, city, about').eq('id', user.id).maybeSingle(),
      db.from('admins').select('user_id').eq('user_id', user.id).maybeSingle(),
      db.from('job_posts').select(PostFields).eq('company_id', user.id).order('created_at', { ascending: false }),
    ]);
    state.company = company.data;
    state.isAdmin = Boolean(admin.data);
    state.ownPosts = own.data || [];
    if (state.isAdmin) {
      const all = await db.from('job_posts').select(PostFields).order('created_at', { ascending: false });
      const posts = all.data || [];
      state.pending = posts.filter((p) => p.status === 'pending');
      state.approved = posts.filter((p) => p.status === 'approved');
      const reviews = await db.from('reviews').select('id, role, rating, comment, status, created_at').neq('status', 'rejected').order('created_at', { ascending: false });
      state.pendingReviews = (reviews.data || []).filter((r) => r.status === 'pending');
      state.approvedReviews = (reviews.data || []).filter((r) => r.status === 'approved');
      const [licenses, members] = await Promise.all([
        db.from('licenses').select('id, school, code, valid_until, seats').order('valid_until', { ascending: false }),
        db.from('members').select('license_id').not('license_id', 'is', null),
      ]);
      const used = {};
      (members.data || []).forEach((m) => { used[m.license_id] = (used[m.license_id] || 0) + 1; });
      state.licenses = (licenses.data || []).map((l) => ({ ...l, used: used[l.id] || 0 }));
    }
  }

  async function refresh() {
    await loadAccount();
    render();
  }

  // ---------------------------------------------------------------- Reviews

  /** Stars as text, e.g. 4 of 5. Used for single reviews; the average uses its own bar. */
  const stars = (rating) => `<span class="stars" aria-label="${rating} ud af 5 stjerner">${'★'.repeat(rating)}<span class="stars-off">${'★'.repeat(5 - rating)}</span></span>`;

  function reviewCard(review, actions = '') {
    return `<article class="review">
      <div class="review-head">${stars(review.rating)}<span class="small muted">${esc(new Date(review.created_at).toLocaleDateString('da-DK', { day: 'numeric', month: 'long', year: 'numeric' }))}</span></div>
      <p class="review-text">${esc(review.comment)}</p>
      <p class="review-by"><b>${esc(review.role)}</b></p>
      ${actions ? `<div class="row-actions">${actions}</div>` : ''}
    </article>`;
  }

  // ---------------------------------------------------------------- Vacancies under Jobs

  function vacancyCard(post, { showStatus = false, actions = '' } = {}) {
    const company = post.companies || {};
    const apply = isEmail(post.apply)
      ? `<a href="mailto:${esc(post.apply.trim())}?subject=${encodeURIComponent(`Ansøgning: ${post.title}`)}">${esc(post.apply.trim())}</a>`
      : esc(post.apply);
    return `<article class="vacancy">
      <div class="placement-head"><h4>${esc(post.title)}</h4><span class="kind" style="background:${KindColors[post.kind] || '#3F5F9E'}">${esc(post.kind)}</span></div>
      <p class="vacancy-meta"><b>${esc(company.name || 'Virksomhed')}</b> · ${esc(post.city)}${post.deadline ? ` · Frist ${esc(formatDate(post.deadline))}` : ''}</p>
      ${showStatus ? `<p class="status status-${esc(post.status)}">${esc(StatusText[post.status] || post.status)}</p>` : ''}
      <details class="vacancy-more">
        <summary>Læs mere</summary>
        <p class="vacancy-text">${esc(post.description)}</p>
        ${company.about ? `<p class="small muted"><b>Om ${esc(company.name)}:</b> ${esc(company.about)}</p>` : ''}
      </details>
      <p class="vacancy-apply"><b>Sådan søger du:</b> ${apply}</p>
      ${actions ? `<div class="row-actions">${actions}</div>` : ''}
    </article>`;
  }

  /** Called from site.js when the "Ledige stillinger" tab is shown. */
  function renderVacancies(target, query, countEl) {
    countEl.textContent = '';
    const cta = `<p class="small muted" style="grid-column:1/-1">Er du en virksomhed? <a href="#virksomhed">Slå jeres ledige stillinger op her</a>.</p>`;
    if (!configured) {
      target.innerHTML = `<div class="empty" style="grid-column:1/-1"><b>Ledige stillinger kommer snart</b><p class="muted">Her kan du snart se stillinger, lærepladser og praktikpladser fra virksomheder.</p></div>`;
      return;
    }
    if (state.vacancies === null) {
      target.innerHTML = '<p class="muted" style="grid-column:1/-1">Henter ledige stillinger …</p>';
      return;
    }
    if (state.vacanciesError) {
      target.innerHTML = `<div class="empty" style="grid-column:1/-1"><b>Stillingerne kunne ikke hentes</b><p class="muted">Tjek din forbindelse, og prøv igen om lidt.</p></div>`;
      return;
    }
    const w = words(query);
    const items = w.length === 0
      ? state.vacancies
      : state.vacancies
        .map((post) => ({ post, score: F.score(w, post.title, [post.kind, post.city, post.companies?.name || '', post.description]) }))
        .filter((r) => r.score > 0)
        .sort((a, b) => b.score - a.score)
        .map((r) => r.post);
    if (w.length > 0 && items.length > 0) countEl.textContent = items.length === 1 ? '1 resultat' : `${items.length} resultater`;
    if (items.length === 0) {
      target.innerHTML = w.length > 0
        ? `<div class="empty" style="grid-column:1/-1"><b>Ingen ledige stillinger for “${esc(query.trim())}”</b><p class="muted">Prøv et andet ord, eller ryd søgningen for at se dem alle.</p></div>`
        : `<div class="empty" style="grid-column:1/-1"><b>Der er ingen ledige stillinger lige nu</b><p class="muted">Kig forbi igen snart. Nye opslag kommer løbende.</p></div>${cta}`;
      return;
    }
    target.innerHTML = items.map((post) => vacancyCard(post)).join('') + cta;
  }

  // ---------------------------------------------------------------- The company panel

  const field = (id, label, input, hint = '') => `<div class="field"><label for="${id}">${label}</label>${input}${hint ? `<span class="small muted">${hint}</span>` : ''}</div>`;
  const noticeHtml = () => [
    state.error ? `<p class="form-error" role="alert">${esc(state.error)}</p>` : '',
    state.message ? `<p class="form-ok" role="status">${esc(state.message)}</p>` : '',
  ].join('');
  const notice = (where) => `<div class="form-notice" data-notice="${where}">${state.noticeAt === where ? noticeHtml() : ''}</div>`;

  function authView() {
    if (state.view === 'checkEmail') {
      return `<div class="stack"><h3>Tjek din e-mail</h3>
        <p>Vi har sendt en mail med et link. Tryk på linket for at bekræfte din e-mail, så er jeres virksomhed oprettet, og I kan logge ind.</p>
        <p class="small muted">Kan du ikke finde mailen, så kig i spam.</p>
        <button class="link-btn" type="button" data-company-view="login">Gå til log ind</button></div>`;
    }
    if (state.view === 'recovery') {
      return `<form class="company-form" data-company-form="recovery" novalidate><h3>Vælg en ny adgangskode</h3>${notice('recovery')}
        ${field('c-new-password', 'Ny adgangskode', '<input id="c-new-password" name="password" type="password" autocomplete="new-password" minlength="8" required>', 'Mindst 8 tegn')}
        <button class="btn btn-primary" type="submit">Gem adgangskode</button></form>`;
    }
    if (state.view === 'forgot') {
      return `<form class="company-form" data-company-form="forgot" novalidate><h3>Glemt adgangskode</h3>${notice('forgot')}
        <p class="small muted">Skriv jeres e-mail, så sender vi et link, hvor du kan vælge en ny adgangskode.</p>
        ${field('c-forgot-email', 'E-mail', '<input id="c-forgot-email" name="email" type="email" autocomplete="email" required>')}
        <button class="btn btn-primary" type="submit">Send link</button>
        <button class="link-btn" type="button" data-company-view="login">Tilbage til log ind</button></form>`;
    }
    const signup = state.view === 'signup';
    const tabs = `<div class="switch company-switch" role="tablist" aria-label="Opret eller log ind">
      <button type="button" role="tab" data-company-view="signup" aria-selected="${signup}">Opret virksomhed</button>
      <button type="button" role="tab" data-company-view="login" aria-selected="${!signup}">Log ind</button></div>`;
    if (signup) {
      return `${tabs}<form class="company-form" data-company-form="signup" novalidate>${notice('signup')}
        ${field('c-name', 'Virksomhedens navn', '<input id="c-name" name="company_name" autocomplete="organization" required maxlength="120">')}
        <div class="row-2">
          ${field('c-cvr', 'CVR-nummer', '<input id="c-cvr" name="cvr" inputmode="numeric" maxlength="8" pattern="[0-9]{8}" required>', '8 cifre')}
          ${field('c-city', 'By', '<input id="c-city" name="city" autocomplete="address-level2" required maxlength="80">')}
        </div>
        ${field('c-email', 'E-mail', '<input id="c-email" name="email" type="email" autocomplete="email" required>', 'Bruges til at logge ind. Den bliver ikke vist på siden.')}
        ${field('c-password', 'Adgangskode', '<input id="c-password" name="password" type="password" autocomplete="new-password" minlength="8" required>', 'Mindst 8 tegn')}
        <label class="check"><input type="checkbox" name="terms" required> <span>Jeg har læst og accepterer <a href="#vilkaar">brugervilkårene</a> og <a href="#gdpr">privatlivspolitikken</a>.</span></label>
        <label class="check"><input type="checkbox" name="real" required> <span>Vi slår kun rigtige, ledige stillinger op og ved, at alle opslag bliver tjekket, før de vises.</span></label>
        <button class="btn btn-primary" type="submit">Opret virksomhed</button></form>`;
    }
    return `${tabs}<form class="company-form" data-company-form="login" novalidate>${notice('login')}
      ${field('c-login-email', 'E-mail', '<input id="c-login-email" name="email" type="email" autocomplete="email" required>')}
      ${field('c-login-password', 'Adgangskode', '<input id="c-login-password" name="password" type="password" autocomplete="current-password" required>')}
      <button class="btn btn-primary" type="submit">Log ind</button>
      <button class="link-btn" type="button" data-company-view="forgot">Glemt adgangskode?</button></form>`;
  }

  function postForm() {
    const kinds = Kinds.map((k) => `<option>${esc(k)}</option>`).join('');
    return `<form class="company-form" data-company-form="post" novalidate>
      <h3>Slå en stilling op</h3>
      <p class="small muted">Opslaget bliver tjekket, før det bliver vist under Jobs. Det tager typisk under et døgn.</p>
      ${field('c-title', 'Stillingens titel', '<input id="c-title" name="title" required maxlength="120" placeholder="Fx tømrerlærling eller servicemedarbejder">')}
      <div class="row-2">
        ${field('c-kind', 'Type', `<select id="c-kind" name="kind" required>${kinds}</select>`)}
        ${field('c-post-city', 'Hvor', `<input id="c-post-city" name="city" required maxlength="80" value="${esc(state.company?.city || '')}">`)}
      </div>
      ${field('c-desc', 'Beskrivelse', '<textarea id="c-desc" name="description" required minlength="20" maxlength="4000" placeholder="Hvad skal man lave, og hvad forventer I? Skriv, så en ung kan forstå det."></textarea>')}
      <div class="row-2">
        ${field('c-apply', 'Sådan søger man', '<input id="c-apply" name="apply" required maxlength="300" placeholder="E-mail eller telefonnummer">', 'Vises på opslaget')}
        ${field('c-deadline', 'Ansøgningsfrist', `<input id="c-deadline" name="deadline" type="date" min="${today()}">`, 'Valgfri. Opslaget forsvinder efter fristen.')}
      </div>
      ${notice('post')}
      <button class="btn btn-primary" type="submit">Send til godkendelse</button></form>`;
  }

  function companyDetails() {
    const c = state.company || {};
    return `<details class="company-edit"${state.noticeAt === 'company' ? ' open' : ''}><summary>Rediger virksomhedens oplysninger</summary>
      <form class="company-form" data-company-form="company" novalidate>
        ${field('c-edit-name', 'Navn', `<input id="c-edit-name" name="name" required maxlength="120" value="${esc(c.name || '')}">`)}
        ${field('c-edit-city', 'By', `<input id="c-edit-city" name="city" maxlength="80" value="${esc(c.city || '')}">`)}
        ${field('c-edit-about', 'Om virksomheden', `<textarea id="c-edit-about" name="about" maxlength="2000" placeholder="Kort om, hvem I er, og hvad I laver. Vises på jeres opslag.">${esc(c.about || '')}</textarea>`)}
        ${notice('company')}
        <button class="btn btn-ghost" type="submit">Gem oplysninger</button>
      </form></details>`;
  }

  function dashboard() {
    const c = state.company || {};
    const own = state.ownPosts.length
      ? state.ownPosts.map((p) => vacancyCard(p, { showStatus: true, actions: `${state.isAdmin && p.status !== 'approved' ? `<button class="btn btn-primary" type="button" data-post-status="approved" data-post-id="${esc(p.id)}">Godkend</button>` : ''}<button class="link-btn muted" type="button" data-post-delete="${esc(p.id)}">Slet opslag</button>` })).join('')
      : '<p class="small muted">I har ikke slået nogen stillinger op endnu.</p>';
    const admin = state.isAdmin ? `<div class="admin-box">
        <h3>Godkend opslag <span class="count">${state.pending.length}</span></h3>
        ${state.pending.length
          ? state.pending.map((p) => vacancyCard(p, { actions: `<button class="btn btn-primary" type="button" data-post-status="approved" data-post-id="${esc(p.id)}">Godkend</button><button class="btn btn-ghost" type="button" data-post-status="rejected" data-post-id="${esc(p.id)}">Afvis</button>` })).join('')
          : '<p class="small muted">Der er ingen opslag, der venter.</p>'}
        ${state.approved.length ? `<details class="company-edit"><summary>Godkendte opslag fra virksomheder (${state.approved.length})</summary><div class="stack">
          ${state.approved.map((p) => vacancyCard(p, { actions: `<button class="btn btn-ghost" type="button" data-post-status="rejected" data-post-id="${esc(p.id)}">Skjul igen</button>` })).join('')}</div></details>` : ''}
      </div>
      <div class="admin-box">
        <h3>Skolelicenser <span class="count">${state.licenses.length}</span></h3>
        <p class="small muted">Giv skolen koden. Eleverne skriver den under Profil og får fuld adgang, til licensen udløber.</p>
        ${state.licenses.length ? `<div class="legal-table-wrap"><table class="legal-table"><thead><tr><th scope="col">Skole</th><th scope="col">Kode</th><th scope="col">Gælder til</th><th scope="col">Elever</th><th scope="col"></th></tr></thead><tbody>
          ${state.licenses.map((l) => `<tr><td data-label="Skole">${esc(l.school)}</td><td data-label="Kode"><code>${esc(l.code)}</code></td><td data-label="Gælder til">${esc(new Date(l.valid_until + 'T12:00:00').toLocaleDateString('da-DK'))}</td><td data-label="Elever">${l.used} af ${l.seats}</td><td><button class="link-btn muted" type="button" data-license-delete="${esc(l.id)}">Slet</button></td></tr>`).join('')}
        </tbody></table></div>` : '<p class="small muted">Der er ingen licenser endnu.</p>'}
        <form class="company-form" data-company-form="license" novalidate>
          <div class="row-2">
            <div class="field"><label for="l-school">Skole eller kommune</label><input id="l-school" name="school" maxlength="120" placeholder="Fx Østerbro Skole"></div>
            <div class="field"><label for="l-until">Gælder til og med</label><input id="l-until" name="until" type="date" min="${today()}"></div>
          </div>
          <div class="field"><label for="l-seats">Antal elever</label><input id="l-seats" name="seats" type="number" min="1" max="100000" value="200"></div>
          ${notice('license')}
          <button class="btn btn-primary" type="submit">Opret licens og kode</button>
        </form>
      </div>
      <div class="admin-box">
        <h3>Godkend anmeldelser <span class="count">${state.pendingReviews.length}</span></h3>
        <p class="small muted">Godkend dem, der er ægte og handler om Fremtidskompasset, også de kritiske. Afvis spam og upassende indhold.</p>
        ${state.pendingReviews.length
          ? state.pendingReviews.map((r) => reviewCard(r, `<button class="btn btn-primary" type="button" data-review-status="approved" data-review-id="${esc(r.id)}">Godkend</button><button class="btn btn-ghost" type="button" data-review-status="rejected" data-review-id="${esc(r.id)}">Afvis</button>`)).join('')
          : '<p class="small muted">Der er ingen anmeldelser, der venter.</p>'}
        ${state.approvedReviews.length ? `<details class="company-edit"><summary>Godkendte anmeldelser (${state.approvedReviews.length})</summary><div class="stack">
          ${state.approvedReviews.map((r) => reviewCard(r, `<button class="btn btn-ghost" type="button" data-review-status="rejected" data-review-id="${esc(r.id)}">Skjul igen</button>`)).join('')}</div></details>` : ''}
      </div>` : '';
    return `<div class="company-top"><div><p class="small muted">Logget ind som</p><h3>${esc(c.name || 'Jeres virksomhed')}</h3></div>
        <button class="btn btn-ghost" type="button" data-company-logout>Log ud</button></div>
      ${notice('top')}
      ${admin}
      ${postForm()}
      <div class="stack"><h3>Jeres opslag</h3>${own}</div>
      ${companyDetails()}`;
  }

  function render() {
    const panel = $('company-app');
    if (!panel) return;
    if (!configured) {
      panel.innerHTML = '<h3>Åbner snart</h3><p class="muted">Snart kan virksomheder oprette sig her og slå ledige stillinger, lærepladser og praktikpladser op.</p>';
      return;
    }
    if (state.session && !state.company && state.view !== 'recovery') {
      panel.innerHTML = `<h3>Du er logget ind som elev eller privat bruger</h3>
        <p>Log ud for at logge ind som virksomhed eller oprette en virksomhed.</p>
        <button class="btn btn-ghost" type="button" data-company-logout>Log ud</button>`;
      return;
    }
    panel.innerHTML = state.session && state.view !== 'recovery' ? dashboard() : authView();
  }

  function setView(view) {
    Object.assign(state, { view, error: '', message: '', noticeAt: '' });
    render();
  }

  /** Shows a message in one form without drawing the form again, so nothing typed is lost. */
  function showNotice(where) {
    const slot = document.querySelector(`#company-app [data-notice="${where}"]`);
    if (slot) slot.innerHTML = noticeHtml();
    slot?.scrollIntoView({ block: 'nearest' });
  }

  /**
   * Runs an action with its button disabled. If it fails, only the message is shown;
   * if it works, the panel is drawn again with the new state.
   */
  async function withBusy(where, action, button) {
    Object.assign(state, { error: '', message: '', noticeAt: where });
    if (button) button.disabled = true;
    try {
      await action();
    } catch (error) {
      state.error = danish(error);
      if (button) button.disabled = false;
      showNotice(where);
      return;
    }
    if (button) button.disabled = false;
    render();
    document.querySelector(`#company-app [data-notice="${where}"]`)?.scrollIntoView({ block: 'nearest' });
  }

  // ---------------------------------------------------------------- Forms

  const Validate = {
    signup(d) {
      if (d.company_name.trim().length < 2) return 'Skriv virksomhedens navn.';
      if (!/^[0-9]{8}$/.test(d.cvr.trim())) return 'CVR-nummeret skal være 8 cifre.';
      if (d.city.trim().length < 2) return 'Skriv, hvilken by I ligger i.';
      if (!isEmail(d.email)) return 'Skriv en gyldig e-mail.';
      if (d.password.length < 8) return 'Adgangskoden skal være på mindst 8 tegn.';
      if (!d.terms) return 'Sæt flueben for at acceptere brugervilkårene.';
      if (!d.real) return 'Sæt flueben for at bekræfte, at I kun slår rigtige stillinger op.';
      return '';
    },
    post(d) {
      if (d.title.trim().length < 2) return 'Skriv stillingens titel.';
      if (d.city.trim().length < 2) return 'Skriv, hvor stillingen er.';
      if (d.description.trim().length < 20) return 'Beskrivelsen skal være på mindst 20 tegn.';
      if (d.apply.trim().length < 3) return 'Skriv, hvordan man søger, fx en e-mail.';
      return '';
    },
  };

  /** A code that is easy to read aloud: the school's name and four characters without 0/O or 1/I. */
  function licenseCode(school) {
    const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const random = [...crypto.getRandomValues(new Uint8Array(6))].map((n) => letters[n % letters.length]).join('');
    const name = school.toUpperCase().replace(/Æ/g, 'AE').replace(/Ø/g, 'OE').replace(/Å/g, 'AA').replace(/[^A-Z0-9]/g, '').slice(0, 10) || 'SKOLE';
    return `${name}-${random}`;
  }

  const Submit = {
    async license(d) {
      if (d.school.trim().length < 2) throw new Error('Skriv skolens eller kommunens navn.');
      if (!d.until) throw new Error('Skriv, hvornår licensen udløber.');
      const seats = Number(d.seats);
      if (!Number.isInteger(seats) || seats < 1) throw new Error('Skriv, hvor mange elever licensen gælder for.');
      const code = licenseCode(d.school);
      const { error } = await db.from('licenses').insert({ school: d.school.trim(), code, valid_until: d.until, seats });
      if (error) throw error;
      await loadAccount();
      state.message = `Licensen er oprettet. Koden er ${code}.`;
    },
    async signup(d) {
      const { data, error } = await db.auth.signUp({
        email: d.email.trim(),
        password: d.password,
        options: {
          emailRedirectTo: `${location.origin}${location.pathname}`,
          data: { company_name: d.company_name.trim(), cvr: d.cvr.trim(), city: d.city.trim() },
        },
      });
      if (error) throw error;
      // Supabase hides whether an e-mail is already in use; an empty identities list means it is.
      if (data.user && data.user.identities && data.user.identities.length === 0) throw new Error('already registered');
      if (!data.session) state.view = 'checkEmail';
    },
    async login(d) {
      const { error } = await db.auth.signInWithPassword({ email: d.email.trim(), password: d.password });
      if (error) throw error;
    },
    async forgot(d) {
      if (!isEmail(d.email)) throw new Error('Skriv en gyldig e-mail.');
      const { error } = await db.auth.resetPasswordForEmail(d.email.trim(), { redirectTo: `${location.origin}${location.pathname}` });
      if (error) throw error;
      state.message = 'Hvis e-mailen findes, har vi sendt et link. Tjek din indbakke, også spam.';
    },
    async recovery(d) {
      if (d.password.length < 8) throw new Error('password should be at least');
      const { error } = await db.auth.updateUser({ password: d.password });
      if (error) throw error;
      state.view = 'login';
      state.message = 'Din adgangskode er gemt.';
    },
    async post(d, form) {
      const { error } = await db.from('job_posts').insert({
        company_id: state.session.user.id,
        title: d.title.trim(),
        kind: d.kind,
        city: d.city.trim(),
        description: d.description.trim(),
        apply: d.apply.trim(),
        deadline: d.deadline || null,
      });
      if (error) throw error;
      form.reset();
      await loadAccount();
      state.message = 'Tak! Opslaget er sendt til godkendelse. Du kan se det under “Jeres opslag”.';
    },
    async company(d) {
      if (d.name.trim().length < 2) throw new Error('Skriv virksomhedens navn.');
      const { error } = await db.from('companies').update({ name: d.name.trim(), city: d.city.trim() || null, about: d.about.trim() || null }).eq('id', state.session.user.id);
      if (error) throw error;
      await loadAccount();
      await loadVacancies();
      state.message = 'Oplysningerne er gemt.';
    },
  };

  function formData(form) {
    const data = {};
    new FormData(form).forEach((value, key) => { data[key] = String(value); });
    form.querySelectorAll('input[type="checkbox"]').forEach((box) => { data[box.name] = box.checked; });
    return data;
  }

  function bind() {
    const panel = $('company-app');
    panel.addEventListener('submit', (event) => {
      const form = event.target.closest('[data-company-form]');
      if (!form) return;
      event.preventDefault();
      const kind = form.dataset.companyForm;
      const data = formData(form);
      const problem = Validate[kind]?.(data);
      if (problem) {
        Object.assign(state, { error: problem, message: '', noticeAt: kind });
        showNotice(kind);
        return;
      }
      withBusy(kind, () => Submit[kind](data, form), form.querySelector('[type="submit"]'));
    });

    panel.addEventListener('click', (event) => {
      const view = event.target.closest('[data-company-view]');
      if (view) return setView(view.dataset.companyView);

      if (event.target.closest('[data-company-logout]')) {
        withBusy('login', async () => {
          await db.auth.signOut();
          state.view = 'login';
        });
        return;
      }

      const del = event.target.closest('[data-post-delete]');
      if (del) {
        if (!confirm('Vil du slette opslaget? Det kan ikke fortrydes.')) return;
        withBusy('top', async () => {
          const { error } = await db.from('job_posts').delete().eq('id', del.dataset.postDelete);
          if (error) throw error;
          await loadAccount();
          await loadVacancies();
          state.message = 'Opslaget er slettet.';
        });
        return;
      }

      const licenseDelete = event.target.closest('[data-license-delete]');
      if (licenseDelete) {
        if (!confirm('Vil du slette licensen? Eleverne mister adgangen med det samme.')) return;
        withBusy('top', async () => {
          const { error } = await db.from('licenses').delete().eq('id', licenseDelete.dataset.licenseDelete);
          if (error) throw error;
          await loadAccount();
          state.message = 'Licensen er slettet.';
        });
        return;
      }

      const reviewStatus = event.target.closest('[data-review-status]');
      if (reviewStatus) {
        withBusy('top', async () => {
          const { error } = await db.from('reviews').update({ status: reviewStatus.dataset.reviewStatus }).eq('id', reviewStatus.dataset.reviewId);
          if (error) throw error;
          await loadAccount();
          document.dispatchEvent(new Event('fk:reviews-changed'));
          state.message = reviewStatus.dataset.reviewStatus === 'approved' ? 'Anmeldelsen er godkendt og kan nu ses på forsiden.' : 'Anmeldelsen er skjult.';
        });
        return;
      }

      const status = event.target.closest('[data-post-status]');
      if (status) {
        withBusy('top', async () => {
          const { error } = await db.from('job_posts').update({ status: status.dataset.postStatus }).eq('id', status.dataset.postId);
          if (error) throw error;
          await loadAccount();
          await loadVacancies();
          state.message = status.dataset.postStatus === 'approved' ? 'Opslaget er godkendt og kan nu ses under Jobs.' : 'Opslaget er skjult.';
        });
      }
    });

    // Menu links can open the log-in form directly.
    document.addEventListener('click', (event) => {
      const link = event.target.closest('a[data-company-open]');
      if (link && !state.session) setView(link.dataset.companyOpen);
    });
  }

  // ---------------------------------------------------------------- Start

  function start() {
    render();
    if (!db) return;
    bind();
    db.auth.onAuthStateChange((event, session) => {
      const sameUser = state.session?.user?.id === session?.user?.id;
      state.session = session;
      // A refreshed token (or the same user signing in again when the tab gets focus) changes
      // nothing on screen, so the panel is left alone and nothing being typed is lost.
      if (event === 'TOKEN_REFRESHED' || (event === 'SIGNED_IN' && sameUser)) return;
      if (event === 'PASSWORD_RECOVERY') {
        state.view = 'recovery';
        setTimeout(() => window.FKPages?.goTo('virksomhed'), 0);
      }
      // Coming back from the link in the confirmation e-mail.
      if (event === 'SIGNED_IN' && /type=signup/.test(location.hash) && session?.user?.user_metadata?.account_type !== 'member') setTimeout(() => window.FKPages?.goTo('virksomhed'), 0);
      if (event === 'SIGNED_OUT') state.view = 'login';
      // Supabase calls this inside its own lock, so the database is queried just after.
      setTimeout(refresh, 0);
    });
    loadVacancies();
  }

  window.FKCompany = { renderVacancies, configured, db, reviewCard, stars };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
