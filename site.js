// The website's behaviour. All data and logic (educations, jobs, suggestions, the test)
// come from the app's own code in engine.js, so the website works exactly like the app.
(function () {
  'use strict';

  const F = window.FK;

  // The AI routes run on the app's server. While trying the site out locally, use the local one.
  const ApiOrigin = /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
    ? 'http://localhost:8081'
    : 'https://fremtidskompasset.expo.app';

  /**
   * The app's server doesn't allow requests from other sites (CORS), so the chat goes through a
   * small hidden page on that server (public/chat-bridge.html), which we talk to with postMessage.
   */
  const bridge = (() => {
    let frame = null;
    let ready = null;
    let nextId = 1;
    const pending = new Map();

    window.addEventListener('message', (event) => {
      if (event.origin !== ApiOrigin) return;
      const data = event.data || {};
      const resolve = pending.get(data.id);
      if (!resolve) return;
      pending.delete(data.id);
      resolve(data);
    });

    function load() {
      if (ready) return ready;
      ready = new Promise((resolve, reject) => {
        frame = document.createElement('iframe');
        frame.src = ApiOrigin + '/chat-bridge.html';
        frame.title = 'Forbindelse til AI-guiden';
        frame.hidden = true;
        const timer = setTimeout(() => {
          ready = null;
          frame.remove();
          reject(new TypeError('timeout'));
        }, 15000);
        const onReady = (event) => {
          if (event.origin !== ApiOrigin || !event.data || event.data.fremtidskompassetBridge !== 'ready') return;
          window.removeEventListener('message', onReady);
          clearTimeout(timer);
          resolve();
        };
        window.addEventListener('message', onReady);
        document.body.appendChild(frame);
      });
      return ready;
    }

    return {
      /** The visitor's login goes along, so the server can check access (account.js). */
      async post(endpoint, body, token) {
        await load();
        const login = token ?? (await window.FKAccount?.token?.()) ?? null;
        const id = nextId++;
        const result = await new Promise((resolve) => {
          pending.set(id, resolve);
          frame.contentWindow.postMessage({ id, endpoint, body, token: login }, ApiOrigin);
        });
        if (result.network) throw new TypeError('network');
        return result;
      },
    };
  })();

  window.FKBridge = bridge;

  const $ = (id) => document.getElementById(id);
  const esc = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const words = (query) => F.normalize(query).split(/\s+/).filter(Boolean);
  const scrollBehavior = () => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');

  // ---------------------------------------------------------------- Who runs the site
  // Shown on the legal pages (GDPR, Cookies, EU AI Act, Brugervilkår). Fill in cvr and address
  // here, and they appear everywhere they are needed.
  const LegalOwner = {
    name: 'Fremtidskompasset',
    cvr: '',
    address: '',
    email: 'tobiasld@live.dk',
  };
  document.querySelectorAll('[data-legal-name]').forEach((el) => { el.textContent = LegalOwner.name; });
  document.querySelectorAll('[data-legal-cvr]').forEach((el) => { el.textContent = LegalOwner.cvr ? `CVR-nr. ${LegalOwner.cvr}` : ''; });
  document.querySelectorAll('[data-legal-cvr-inline]').forEach((el) => { el.textContent = LegalOwner.cvr ? ` (CVR-nr. ${LegalOwner.cvr})` : ''; });
  document.querySelectorAll('[data-legal-address]').forEach((el) => { el.textContent = LegalOwner.address; });
  document.querySelectorAll('[data-legal-email]').forEach((el) => {
    el.textContent = LegalOwner.email;
    el.href = `mailto:${LegalOwner.email}`;
  });

  // ---------------------------------------------------------------- Pages
  // The site is split into pages: only one is shown at a time, and the bar at the top stays.
  // Every section says which page it belongs to (data-page). The address ends in #<id>, so
  // the back button works and a page can be shared. An id can be a page or a section on a page,
  // e.g. #kontakt opens the "Om" page and scrolls down to the contact form.
  const PageTitles = {
    forside: 'Fremtidskompasset',
    udforsk: 'Udforsk uddannelser',
    soeg: 'Søg',
    ordbog: 'Ordbog',
    profil: 'Profil',
    test: 'Personlighedstest',
    ai: 'Spørg AI-guiden',
    jobs: 'Jobs',
    virksomhed: 'Virksomhed',
    favoritter: 'Favoritter',
    om: 'Om Fremtidskompasset',
    cookies: 'Cookies',
    'ai-act': 'EU AI Act',
    gdpr: 'Privatlivspolitik (GDPR)',
    vilkaar: 'Brugervilkår',
  };
  const pageParts = [...document.querySelectorAll('[data-page]')];
  let currentPage = null;

  /** Which page an id belongs to, and the element to scroll to (none means the top). */
  function resolve(id) {
    if (PageTitles[id]) return { page: id, target: null };
    const element = id && /^[\w-]+$/.test(id) ? document.getElementById(id) : null;
    const part = element?.closest('[data-page]');
    if (!part) return { page: 'forside', target: null };
    // The first part of a page is the page itself, so it opens at the top.
    const first = pageParts.find((p) => p.dataset.page === part.dataset.page);
    return { page: part.dataset.page, target: element === first ? null : element };
  }

  function showPage(id, scrollTarget, initial = false) {
    const { page, target } = resolve(id);
    const changed = page !== currentPage;
    currentPage = page;
    pageParts.forEach((part) => { part.hidden = part.dataset.page !== page; });
    document.title = page === 'forside' ? 'Fremtidskompasset' : `${PageTitles[page]} · Fremtidskompasset`;

    // Show in the bar which page you are on.
    // Links marked data-alias lead to a page that has its own place in the bar, so only that is marked.
    document.querySelectorAll('#site-menu a[href^="#"]:not([data-alias])').forEach((link) => {
      // The front page is reached with the logo, so nothing in the bar is marked there.
      const on = page !== 'forside' && resolve(link.getAttribute('href').slice(1)).page === page;
      if (on) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    document.querySelectorAll('.footer-legal a').forEach((link) => {
      if (link.getAttribute('href') === `#${page}`) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    document.querySelectorAll('.menu-group').forEach((group) => {
      group.classList.toggle('current', Boolean(group.querySelector('a[aria-current="page"]')));
    });

    const scrollTo = scrollTarget || target;
    if (scrollTo) {
      scrollTo.scrollIntoView({ behavior: changed ? 'auto' : scrollBehavior(), block: scrollTarget ? 'center' : 'start' });
    } else if (changed) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
    if (changed && !initial) {
      // Screen readers start reading from the new page's heading.
      const heading = pageParts.find((p) => !p.hidden)?.querySelector('h1, h2');
      if (heading) {
        heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: true });
      }
    }
    return changed;
  }

  /** Goes to a page (or a section on a page) from code, as if a link had been clicked. */
  function goTo(id, scrollTarget) {
    if (location.hash !== `#${id}`) history.pushState(null, '', `#${id}`);
    const changed = showPage(id, scrollTarget);
    // Already on the page: go to its top, like a link to it would.
    if (!changed && !scrollTarget && !resolve(id).target) window.scrollTo({ top: 0, behavior: scrollBehavior() });
  }

  // Links to a page are handled here, so the browser doesn't jump to the section by itself.
  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[href^="#"]');
    if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const id = link.getAttribute('href').slice(1);
    if (!id) return;
    event.preventDefault();
    goTo(id);
  }, true);
  // On back/forward and when a link is opened directly, the browser jumps to the section by
  // itself just after the page is shown. Put the view where it belongs once it has done that.
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  function settle() {
    requestAnimationFrame(() => {
      const { target } = resolve(location.hash.slice(1));
      if (target) target.scrollIntoView({ behavior: 'instant', block: 'start' });
      else window.scrollTo({ top: 0, behavior: 'instant' });
    });
  }
  function onAddressChange() {
    showPage(location.hash.slice(1));
    settle();
  }
  window.addEventListener('hashchange', onAddressChange);
  window.addEventListener('popstate', onAddressChange);
  window.addEventListener('load', settle);
  window.FKPages = { goTo };
  const levelOf = (id) => F.Levels.find((level) => level.id === id);

  /** Browser storage can be blocked or full. The site still works, it just forgets on reload. */
  const store = {
    get(key, fallback) {
      try {
        const value = localStorage.getItem(key);
        return value ? JSON.parse(value) : fallback;
      } catch {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch {
        // Keep it in memory only.
      }
    },
  };

  // ---------------------------------------------------------------- Your data
  // Everything a visitor saves stays in their own browser. These are all the places it lives.
  const LocalKeys = ['fk-profile', 'fk-favorites', 'fk-review-sent', 'fk-last-visit', 'fk-consent'];
  const InactiveDays = 183; // 6 months

  function deleteLocalData() {
    LocalKeys.forEach((key) => { try { localStorage.removeItem(key); } catch { /* Not available. */ } });
    try { indexedDB.deleteDatabase('fremtidskompasset'); } catch { /* Not available. */ }
  }

  // Our deletion policy: data from a browser that hasn't visited for 6 months is deleted.
  (() => {
    const last = Number(store.get('fk-last-visit', 0));
    if (last && Date.now() - last > InactiveDays * 24 * 60 * 60 * 1000) deleteLocalData();
    store.set('fk-last-visit', Date.now());
  })();

  // ---------------------------------------------------------------- Favourites
  const StarIcon = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.8 2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
  let favorites = store.get('fk-favorites', []);

  const programKey = (direction, program) => `program:${direction.id}:${program.name}`;
  const jobKey = (job) => `job:${job.id}`;
  const isFavorite = (key) => favorites.includes(key);

  function starLabel(key, name) {
    return isFavorite(key) ? `Fjern ${name} fra favoritter` : `Gem ${name} som favorit`;
  }

  function star(key, name) {
    return `<button class="star" type="button" data-fav="${esc(key)}" data-fav-name="${esc(name)}"
      aria-pressed="${isFavorite(key)}" aria-label="${esc(starLabel(key, name))}">${StarIcon}</button>`;
  }

  function toggleFavorite(key) {
    favorites = isFavorite(key) ? favorites.filter((k) => k !== key) : [...favorites, key];
    store.set('fk-favorites', favorites);
    document.querySelectorAll('[data-fav]').forEach((button) => {
      if (button.dataset.fav !== key) return;
      button.setAttribute('aria-pressed', String(isFavorite(key)));
      button.setAttribute('aria-label', starLabel(key, button.dataset.favName));
    });
    renderFavorites();
  }

  /** Turns a saved key back into the education or job it points to. */
  function resolveFavorite(key) {
    if (key.startsWith('job:')) {
      const job = F.getJob(key.slice(4));
      return job && { kind: 'job', job };
    }
    if (key.startsWith('program:')) {
      const rest = key.slice(8);
      const split = rest.indexOf(':');
      const direction = F.getDirection(rest.slice(0, split));
      const program = direction && direction.programs.find((p) => p.name === rest.slice(split + 1));
      return program && { kind: 'program', direction, program };
    }
    return null;
  }

  function renderFavorites() {
    const items = favorites.map(resolveFavorite).filter(Boolean);
    $('fav-count').textContent = items.length ? String(items.length) : '';
    $('favorites').innerHTML = items.length === 0
      ? `<div class="empty"><b>Du har ingen favoritter endnu</b><p class="muted">Tryk på ☆ ved en uddannelse eller et job, så bliver den gemt her.</p></div>`
      : `<div class="fav-list">${items.map((item) => item.kind === 'job'
        ? jobCard(item.job)
        : programCard(item.direction, item.program, { showDirection: true })).join('')}</div>`;
  }

  // ---------------------------------------------------------------- Shared cards
  function programCard(direction, program, { showDirection = false, highlight = false } = {}) {
    return `<article class="program${highlight ? ' highlight' : ''}" style="--dir:${direction.color}" data-program="${esc(program.name)}">
      <div class="program-head">
        <div>
          ${showDirection ? `<button class="link-btn from" type="button" data-open-direction="${direction.id}" data-open-program="${esc(program.name)}">${esc(direction.title)} ›</button>` : ''}
          <h4>${esc(program.name)}</h4>
        </div>
        ${star(programKey(direction, program), program.name)}
      </div>
      <p>${esc(program.description)}</p>
      ${program.requirements ? `<p class="meta"><b>Krav:</b> ${esc(program.requirements)}</p>` : ''}
      ${program.grade ? `<p class="meta"><b>Snit:</b> ${esc(program.grade)}</p>` : ''}
    </article>`;
  }

  function jobCard(job) {
    const color = F.JobCategoryColors[job.category];
    const directions = job.directions.map(F.getDirection).filter(Boolean);
    return `<details class="job" style="--job:${color}">
      <summary>
        <span class="badge" aria-hidden="true">${esc(job.name[0])}</span>
        <span class="stack" style="gap:2px">
          <h4>${esc(job.name)}</h4>
          <span class="cat">${esc(job.category)}</span>
          <p>${esc(job.description)}</p>
          <span class="more">Sådan bliver du ${esc(job.name.toLocaleLowerCase('da-DK'))} ›</span>
        </span>
      </summary>
      <div class="job-details">
        <b>Sådan bliver du ${esc(job.name.toLocaleLowerCase('da-DK'))}</b>
        <p>${esc(job.education)}</p>
        <div class="go-chips">${directions.map((d) => `<button class="go-chip" type="button" data-open-direction="${d.id}">Læs om ${esc(d.title)} ›</button>`).join('')}</div>
      </div>
      ${star(jobKey(job), job.name)}
    </details>`;
  }

  // ---------------------------------------------------------------- Explorer
  const explorer = { level: 'ungdomsuddannelse', direction: null, program: null };

  function renderLevelTabs() {
    $('level-tabs').innerHTML = F.Levels.map((level) => `
      <button class="pill" role="tab" type="button" data-level="${level.id}"
        aria-selected="${level.id === explorer.level}" style="--pill:${level.color}">
        <span class="dot"></span>${esc(level.title)}
      </button>`).join('');
  }

  function renderDirectionList() {
    const list = $('dir-list');
    const directions = F.Directions.filter((d) => d.level === explorer.level);
    list.parentElement.classList.toggle('single', directions.length === 0);
    list.hidden = directions.length === 0;
    list.innerHTML = directions.map((d) => `
      <button class="dir-card" type="button" data-direction="${d.id}"
        aria-pressed="${d.id === explorer.direction}" style="--dir:${d.color}">
        <span class="badge">${esc(d.letter)}</span>
        <span><b>${esc(d.title)}</b><small>${esc(d.duration)} · ${d.programs.length} uddannelser og job</small></span>
      </button>`).join('');
  }

  function renderDirectionDetail() {
    const detail = $('detail');
    if (explorer.level === 'andet') {
      detail.style.setProperty('--dir', levelOf('andet').color);
      detail.innerHTML = `
        <div class="detail-head"><span class="badge">?</span><h3>Hvem er du, og hvad passer til dig?</h3></div>
        <p>Det er helt normalt ikke at vide, hvad man vil. Her kan du finde ud af, hvad der passer til dig.</p>
        <div class="hub">
          <a class="hub-card" href="#test" style="background:#4A90E2"><b>Tag personlighedstesten</b><span>Svar på 12 spørgsmål og se, hvilken persona du er, og hvilke uddannelser der passer til dig.</span></a>
          <a class="hub-card" href="#ai" data-chat="persona" style="background:#B44E6B"><b>Spørg AI-vejlederen</b><span>Chat med en AI om dine interesser og styrker, og undersøg, hvad der kunne passe til dig.</span></a>
          <a class="hub-card" href="#ordbog" style="background:#347E83"><b>Ordbog</b><span>Hvad betyder merit, A-niveau, kvote 2 og SU? Få forklaret de ord, der bruges om uddannelse.</span></a>
        </div>`;
      return;
    }

    const d = F.getDirection(explorer.direction);
    detail.style.setProperty('--dir', d.color);
    detail.innerHTML = `
      <div class="detail-head"><span class="badge">${esc(d.letter)}</span><h3>${esc(d.title)}</h3></div>
      <p>${esc(d.summary)}</p>
      <dl class="facts">
        <dt>Varighed</dt><dd>${esc(d.duration)}</dd>
        <dt>Det fører til</dt><dd>${esc(d.leadsTo)}</dd>
      </dl>
      <div>
        <p class="label">Sådan kommer du ind</p>
        <ul class="rules">${d.admission.map((rule) => `<li>${esc(rule)}</li>`).join('')}</ul>
      </div>
      <div>
        <p class="label">Dine muligheder</p>
        <div class="programs">${d.programs.map((p) => programCard(d, p, { highlight: p.name === explorer.program })).join('')}</div>
      </div>
      <div>
        <p class="label">Måske noget for dig, hvis</p>
        <ul class="rules">${d.goodFor.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>
      </div>`;
  }

  function renderExplorer() {
    renderLevelTabs();
    renderDirectionList();
    renderDirectionDetail();
  }

  function selectLevel(levelId) {
    explorer.level = levelId;
    const first = F.Directions.find((d) => d.level === levelId);
    explorer.direction = first ? first.id : null;
    explorer.program = null;
    renderExplorer();
  }

  /** Opens a direction in the explorer, optionally with one program highlighted. */
  function openDirection(directionId, programName) {
    const direction = F.getDirection(directionId);
    if (!direction) return;
    explorer.level = direction.level;
    explorer.direction = direction.id;
    explorer.program = programName || null;
    renderExplorer();
    const target = programName && $('detail').querySelector('.program.highlight');
    goTo('udforsk', target || null);
  }

  $('level-tabs').addEventListener('click', (event) => {
    const button = event.target.closest('[data-level]');
    if (button) selectLevel(button.dataset.level);
  });

  $('dir-list').addEventListener('click', (event) => {
    const button = event.target.closest('[data-direction]');
    if (!button) return;
    explorer.direction = button.dataset.direction;
    explorer.program = null;
    renderDirectionList();
    renderDirectionDetail();
    if (window.matchMedia('(max-width: 900px)').matches) {
      $('detail').scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
    }
  });

  // ---------------------------------------------------------------- Search
  function searchJobs(query) {
    const w = words(query);
    if (w.length === 0) return [];
    return F.Jobs
      .map((job) => ({ job, score: F.score(w, job.name, [job.category, job.description, job.education]) }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((r) => r.job);
  }

  function renderSearch() {
    const query = $('search-input').value;
    const out = $('search-results');
    if (!query.trim()) {
      out.innerHTML = '';
      return;
    }
    const results = F.searchEducations(query);
    const directions = results.filter((r) => r.kind === 'direction');
    const programs = results.filter((r) => r.kind === 'program').slice(0, 12);
    const jobs = searchJobs(query).slice(0, 8);

    if (directions.length + programs.length + jobs.length === 0) {
      out.innerHTML = `<div class="empty"><b>Ingen resultater for “${esc(query.trim())}”</b><p class="muted">Prøv et andet ord, fx et fag eller et job.</p></div>`;
      return;
    }

    const groups = [];
    if (directions.length) {
      groups.push(`<div class="result-group"><h3>Retninger</h3><div class="result-list">${directions.map(({ direction: d }) => `
        <button class="dir-card" type="button" data-open-direction="${d.id}" style="--dir:${d.color}">
          <span class="badge">${esc(d.letter)}</span>
          <span><b>${esc(d.title)}</b><small>${esc(levelOf(d.level).title)} · ${esc(d.duration)}</small></span>
        </button>`).join('')}</div></div>`);
    }
    if (programs.length) {
      groups.push(`<div class="result-group"><h3>Uddannelser</h3><div class="result-list">${programs.map(({ direction, program }) => programCard(direction, program, { showDirection: true })).join('')}</div></div>`);
    }
    if (jobs.length) {
      groups.push(`<div class="result-group"><h3>Jobs</h3><div class="job-list">${jobs.map(jobCard).join('')}</div></div>`);
    }
    out.innerHTML = groups.join('');
  }

  $('search-input').addEventListener('input', renderSearch);

  // ---------------------------------------------------------------- Profile and suggestions
  const EmptyProfile = { name: '', age: '', interests: [], favoriteSubjects: [], dreamJob: '', about: '' };
  let profile = { ...EmptyProfile, ...store.get('fk-profile', {}) };

  function updateProfile(changes) {
    profile = { ...profile, ...changes };
    store.set('fk-profile', profile);
    renderCompleteness();
    renderRecommendations();
  }

  const toggle = (list, item) => (list.includes(item) ? list.filter((i) => i !== item) : [...list, item]);

  function pills(options, isOn) {
    return options.map((option) => `<button class="pill" type="button" data-value="${esc(option)}" aria-pressed="${isOn(option)}">${esc(option)}</button>`).join('');
  }

  function renderProfilePills() {
    $('p-status').innerHTML = pills(F.Statuses, (o) => profile.status === o);
    $('p-region').innerHTML = pills(F.Regions, (o) => profile.region === o);
    const interests = [...F.Interests, ...profile.interests.filter((i) => !F.Interests.includes(i))];
    $('p-interests').innerHTML = pills(interests, (o) => profile.interests.includes(o));
    $('p-subjects').innerHTML = pills(F.Subjects, (o) => profile.favoriteSubjects.includes(o));
  }

  function renderCompleteness() {
    // The same ten things as in the app.
    const filled = [
      profile.name.trim(), profile.age.trim(), profile.photo, profile.status, profile.region,
      profile.interests.length > 0, profile.favoriteSubjects.length > 0, profile.dreamJob.trim(), profile.about.trim(), profile.cv,
    ].filter(Boolean).length;
    const percent = Math.round((filled / 10) * 100);
    $('profile-meter').style.width = `${percent}%`;
    $('profile-percent').textContent = percent === 100 ? 'Din profil er helt udfyldt 🎉' : `Din profil er ${percent}% udfyldt`;
  }

  function renderRecommendations() {
    const out = $('recommendations');
    if (!F.canRecommend(profile)) {
      out.innerHTML = '<p class="small muted">Vælg nogle interesser eller yndlingsfag, eller skriv dit drømmejob, så kommer der forslag her.</p>';
      return;
    }
    const recs = F.recommend(profile);
    if (recs.length === 0) {
      out.innerHTML = '<p class="small muted">Vi har ikke fundet noget, der passer endnu. Prøv at vælge flere interesser eller fag.</p>';
      return;
    }
    out.innerHTML = recs.map(({ direction, program, reason }) => `
      <article class="rec" style="--dir:${direction.color}">
        <span class="badge">${esc(direction.letter)}</span>
        <div class="stack" style="gap:4px">
          <h4>${esc(program.name)}</h4>
          <button class="link-btn small" type="button" data-open-direction="${direction.id}" data-open-program="${esc(program.name)}">${esc(direction.title)} ›</button>
          <p class="reason">${esc(reason)}</p>
        </div>
        ${star(programKey(direction, program), program.name)}
      </article>`).join('');
  }

  function bindPills(id, onPick) {
    $(id).addEventListener('click', (event) => {
      const button = event.target.closest('[data-value]');
      if (!button) return;
      onPick(button.dataset.value);
      renderProfilePills();
    });
  }

  bindPills('p-status', (v) => updateProfile({ status: profile.status === v ? undefined : v }));
  bindPills('p-region', (v) => updateProfile({ region: profile.region === v ? undefined : v }));
  bindPills('p-interests', (v) => updateProfile({ interests: toggle(profile.interests, v) }));
  bindPills('p-subjects', (v) => updateProfile({ favoriteSubjects: toggle(profile.favoriteSubjects, v) }));

  const textFields = { 'p-name': 'name', 'p-age': 'age', 'p-dream': 'dreamJob', 'p-about': 'about' };
  Object.entries(textFields).forEach(([id, field]) => {
    $(id).value = profile[field] || '';
    $(id).addEventListener('input', () => {
      updateProfile({ [field]: $(id).value });
      if (field === 'name') renderPhoto();
    });
  });

  // Profile photo: made small and square, so it fits in the browser's storage.
  function renderPhoto() {
    const button = $('p-photo-btn');
    const initials = profile.name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('');
    button.style.backgroundImage = profile.photo ? `url("${profile.photo}")` : '';
    $('p-initials').textContent = profile.photo ? '' : initials || '+';
    $('p-photo-pick').textContent = profile.photo ? 'Skift billede' : 'Vælg profilbillede';
    $('p-photo-remove').hidden = !profile.photo;
  }

  function shrinkPhoto(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const size = 320;
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        canvas.getContext('2d').drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('bad-image'));
      };
      img.src = url;
    });
  }

  const pickPhoto = () => $('p-photo-input').click();
  $('p-photo-btn').addEventListener('click', pickPhoto);
  $('p-photo-pick').addEventListener('click', pickPhoto);
  $('p-photo-remove').addEventListener('click', () => {
    updateProfile({ photo: undefined });
    renderPhoto();
  });
  $('p-photo-input').addEventListener('change', async (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      updateProfile({ photo: await shrinkPhoto(file) });
    } catch {
      alert('Billedet kunne ikke bruges. Prøv med et andet billede.');
    }
    renderPhoto();
  });
  renderPhoto();

  // CV: the file itself is kept in the browser's database (IndexedDB), which has room for
  // bigger files than localStorage. The profile only remembers its name and size.
  const MaxCvBytes = 10 * 1024 * 1024;
  const cvDb = {
    open() {
      return new Promise((resolve, reject) => {
        const request = indexedDB.open('fremtidskompasset', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('files');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    },
    async run(mode, action) {
      const db = await this.open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction('files', mode);
        const request = action(tx.objectStore('files'));
        tx.oncomplete = () => resolve(request.result);
        tx.onerror = () => reject(tx.error);
      });
    },
    get: () => cvDb.run('readonly', (s) => s.get('cv')),
    put: (file) => cvDb.run('readwrite', (s) => s.put(file, 'cv')),
    remove: () => cvDb.run('readwrite', (s) => s.delete('cv')),
  };
  let cvError = '';

  function formatSize(bytes) {
    return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
  }

  function renderCv() {
    const cv = profile.cv;
    const error = cvError ? `<p class="cv-error" role="alert">${esc(cvError)}</p>` : '';
    $('p-cv').innerHTML = cv
      ? `<div class="cv-file"><span class="cv-icon" aria-hidden="true">📄</span><div class="cv-info">
          <span class="cv-name">${esc(cv.name)}</span>
          <span class="small muted">${formatSize(cv.size)}${cv.savedAt ? ` · gemt ${new Date(cv.savedAt).toLocaleDateString('da-DK')}` : ''}</span>
          <div class="avatar-actions"><button class="link-btn" type="button" data-cv="open">Vis</button><button class="link-btn" type="button" data-cv="pick">Skift</button><button class="link-btn muted" type="button" data-cv="remove">Fjern</button></div>
        </div></div>${error}`
      : `<button class="cv-drop" type="button" data-cv="pick"><span class="cv-icon" aria-hidden="true">📄</span><b>Upload dit CV</b><span class="small muted">PDF, Word eller billede, højst 10 MB. Du kan også trække filen herhen.</span></button>${error}`;
  }

  async function saveCv(file) {
    cvError = '';
    if (file.size > MaxCvBytes) {
      cvError = 'Filen er for stor. Vælg en fil på højst 10 MB.';
      renderCv();
      return;
    }
    try {
      await cvDb.put(file);
      updateProfile({ cv: { name: file.name, size: file.size, type: file.type, savedAt: Date.now() } });
    } catch {
      cvError = 'CV’et kunne ikke gemmes i din browser. Prøv igen, eller prøv en anden browser.';
    }
    renderCv();
  }

  async function openCv() {
    const win = window.open('', '_blank');
    try {
      const file = await cvDb.get();
      if (!file) throw new Error('missing');
      const url = URL.createObjectURL(file);
      if (win) win.location.href = url;
      else window.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch {
      if (win) win.close();
      cvError = 'CV’et findes ikke længere i denne browser. Upload det igen.';
      updateProfile({ cv: undefined });
      renderCv();
    }
  }

  $('p-cv').addEventListener('click', async (event) => {
    const action = event.target.closest('[data-cv]')?.dataset.cv;
    if (action === 'pick') $('p-cv-input').click();
    if (action === 'open') openCv();
    if (action === 'remove') {
      cvError = '';
      try { await cvDb.remove(); } catch { /* Already gone. */ }
      updateProfile({ cv: undefined });
      renderCv();
    }
  });
  $('p-cv-input').addEventListener('change', (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (file) saveCv(file);
  });
  $('p-cv').addEventListener('dragover', (event) => {
    event.preventDefault();
    event.target.closest('.cv-drop')?.classList.add('drag');
  });
  $('p-cv').addEventListener('dragleave', (event) => event.target.closest('.cv-drop')?.classList.remove('drag'));
  $('p-cv').addEventListener('drop', (event) => {
    event.preventDefault();
    const file = event.dataTransfer.files[0];
    if (file) saveCv(file);
  });
  renderCv();

  function addOwnInterest() {
    const input = $('p-own-interest');
    const interest = input.value.trim();
    if (!interest) return;
    if (!profile.interests.includes(interest)) updateProfile({ interests: [...profile.interests, interest] });
    input.value = '';
    renderProfilePills();
  }
  $('p-add-interest').addEventListener('click', addOwnInterest);
  $('p-own-interest').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      addOwnInterest();
    }
  });
  $('profile-form').addEventListener('submit', (event) => event.preventDefault());

  // ---------------------------------------------------------------- Personality test
  const test = { levels: undefined, answers: [] };
  const TotalSteps = F.Questions.length + 1;

  function renderTest() {
    const card = $('test-card');
    const done = test.levels !== undefined && test.answers.length === F.Questions.length;

    if (done) {
      const result = F.buildResult(F.scoreAnswers(test.answers), test.levels);
      card.innerHTML = `
        <div class="persona-card" style="background:${result.trait.color}">
          <small>Din persona</small>
          <b>${esc(result.trait.persona)}</b>
          <p>${esc(result.trait.description)}</p>
        </div>
        <p class="label">Dine træk</p>
        <div class="stack" style="gap:8px">${result.shares.map(({ trait, share }) => `
          <div class="trait"><span>${esc(trait.label)}</span><div class="meter"><span style="width:${share}%;background:${trait.color}"></span></div><span>${share}%</span></div>`).join('')}
        </div>
        <p class="label">Uddannelser, der passer til dig</p>
        <div class="stack" style="gap:8px">${result.matches.map(({ direction, match }) => `
          <button class="match" type="button" data-open-direction="${direction.id}" style="background:${direction.color}"><b>${esc(direction.title)}</b><span>${match}% match</span></button>`).join('')}
        </div>
        <div class="row-actions">
          <button class="btn btn-primary" type="button" id="test-chat">Snak med AI-vejlederen om dit resultat</button>
          <button class="link-btn" type="button" id="test-restart">Tag testen igen</button>
        </div>
        <p class="small muted">Testen er kun et udgangspunkt. Tal også med en uddannelsesvejleder.</p>`;
      $('test-chat').addEventListener('click', () => {
        openChat('persona', F.describeResult(result));
      });
      $('test-restart').addEventListener('click', () => {
        test.levels = undefined;
        test.answers = [];
        renderTest();
      });
      return;
    }

    const step = test.levels === undefined ? 0 : test.answers.length + 1;
    const question = test.levels === undefined ? F.LevelQuestion : F.Questions[test.answers.length];
    card.innerHTML = `
      <div class="progress">
        <div class="meter"><span style="width:${(step / TotalSteps) * 100}%"></span></div>
        <span class="small muted">${step + 1} af ${TotalSteps}</span>
      </div>
      <h3>${esc(question.text)}</h3>
      <div class="answers">${question.answers.map((answer, i) => `<button class="answer" type="button" data-answer="${i}">${esc(answer.text)}</button>`).join('')}</div>
      ${step > 0 ? '<button class="link-btn" type="button" id="test-back">Forrige spørgsmål</button>' : ''}`;

    card.querySelectorAll('[data-answer]').forEach((button) => {
      button.addEventListener('click', () => {
        const answer = question.answers[Number(button.dataset.answer)];
        if (test.levels === undefined) test.levels = answer.levels;
        else test.answers.push(answer);
        renderTest();
        card.querySelector('h3, .persona-card')?.scrollIntoView({ behavior: scrollBehavior(), block: 'nearest' });
      });
    });
    $('test-back')?.addEventListener('click', () => {
      if (test.answers.length > 0) test.answers.pop();
      else test.levels = undefined;
      renderTest();
    });
  }

  // ---------------------------------------------------------------- Jobs
  const jobsState = { tab: 'jobs', query: '', salarySort: 'high' };

  function genericSearch(items, query, fields) {
    const w = words(query);
    if (w.length === 0) return items;
    return items
      .map((item) => ({ item, score: F.score(w, ...fields(item)) }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((r) => r.item);
  }

  function placementCard(placement) {
    const apprenticeship = placement.kind === 'Læreplads';
    return `<article class="placement">
      <div class="placement-head"><h4>${esc(placement.name)}</h4><span class="kind" style="background:${apprenticeship ? '#347E83' : '#3F5F9E'}">${esc(placement.kind)}</span></div>
      <p>${esc(placement.description)}</p>
      <p class="small muted">Fx ${esc(placement.examples.join(', '))}</p>
    </article>`;
  }

  const PlacementIntro = `<div class="intro-card">
    <h4>Hvad er forskellen?</h4>
    <p><b>Læreplads:</b> På en erhvervsuddannelse eller EUX skal du have en uddannelsesaftale med en virksomhed for at komme på hovedforløbet. Du får løn, mens du er i lære.</p>
    <p><b>Praktik:</b> På mange videregående uddannelser er der en periode, hvor du arbejder i en virksomhed eller institution som en del af studiet.</p>
    <p class="muted">Finder du ikke en læreplads, kan du på mange fag komme i skoleoplæring. Spørg din erhvervsskole.</p>
  </div>`;

  function renderJobs() {
    const isJobs = jobsState.tab === 'jobs';
    document.querySelectorAll('[data-jobs-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.jobsTab === jobsState.tab)));
    const input = $('jobs-input');
    if (jobsState.tab === 'vacancies') {
      // Vacancies from companies come from the database, see company.js.
      input.placeholder = 'Søg efter stilling, by eller virksomhed';
      input.setAttribute('aria-label', 'Søg i ledige stillinger');
      window.FKCompany.renderVacancies($('job-list'), jobsState.query, $('jobs-count'));
      return;
    }
    if (jobsState.tab === 'salaries') {
      input.placeholder = 'Søg efter job, fx elektriker';
      input.setAttribute('aria-label', 'Søg i lønoversigten');
      renderSalaries();
      return;
    }
    input.placeholder = isJobs ? 'Søg efter job, fx kok eller læge' : 'Søg efter fag, fx tømrer';
    input.setAttribute('aria-label', isJobs ? 'Søg efter job' : 'Søg efter praktik og lærepladser');

    const hasQuery = jobsState.query.trim().length > 0;
    const items = isJobs
      ? genericSearch(F.Jobs, jobsState.query, (j) => [j.name, [j.category, j.description, j.education]])
      : genericSearch(F.Placements, jobsState.query, (p) => [p.name, [p.kind, p.description, ...p.examples]]);

    $('jobs-count').textContent = hasQuery && items.length > 0 ? (items.length === 1 ? '1 resultat' : `${items.length} resultater`) : '';
    const list = isJobs ? items.map(jobCard) : items.map(placementCard);
    if (!isJobs && !hasQuery) list.unshift(PlacementIntro);
    $('job-list').innerHTML = hasQuery && items.length === 0
      ? `<div class="empty" style="grid-column:1/-1"><b>Ingen resultater for “${esc(jobsState.query.trim())}”</b><p class="muted">Prøv et andet ord, eller ryd søgningen for at se det hele.</p></div>`
      : list.join('');
  }

  // ---------------------------------------------------------------- Salaries
  // Average monthly salary per job from Danmarks Statistik (src/constants/salaries.ts, made by
  // scripts/fetch-salaries.ts). Nothing here is estimated: every figure is the published one.
  const kr = (amount) => `${amount.toLocaleString('da-DK')} kr.`;

  function renderSalaries() {
    const source = F.SalarySource;
    const rows = F.Salaries.map((s) => ({ ...s, job: F.getJob(s.jobId) })).filter((s) => s.job);
    const max = Math.max(...rows.map((s) => s.monthly));
    const w = words(jobsState.query);
    let items = w.length === 0
      ? rows
      : rows
        .map((s) => ({ s, score: F.score(w, s.job.name, [s.job.category, s.occupation]) }))
        .filter((r) => r.score > 0)
        .map((r) => r.s);
    items = [...items].sort((a, b) => (jobsState.salarySort === 'high' ? b.monthly - a.monthly : a.job.name.localeCompare(b.job.name, 'da')));

    $('jobs-count').textContent = w.length > 0 && items.length > 0 ? (items.length === 1 ? '1 resultat' : `${items.length} resultater`) : '';
    const avgLeft = (source.allEmployeesMonthly / max) * 100;
    const tools = `<div class="salary-tools">
      <div class="salary-sort" role="group" aria-label="Sortér">
        <button type="button" data-salary-sort="high" aria-pressed="${jobsState.salarySort === 'high'}">Højeste løn først</button>
        <button type="button" data-salary-sort="name" aria-pressed="${jobsState.salarySort === 'name'}">A–Å</button>
      </div>
      <span class="salary-legend"><i aria-hidden="true"></i>Gennemsnit for alle lønmodtagere: ${kr(source.allEmployeesMonthly)}</span>
    </div>`;
    const list = items.length === 0
      ? `<div class="empty" style="grid-column:1/-1"><b>Ingen job fundet for “${esc(jobsState.query.trim())}”</b><p class="muted">Prøv et andet ord, eller ryd søgningen for at se dem alle.</p></div>`
      : `<div class="salary-list" role="list">${items.map((s) => `
        <div class="salary-row" role="listitem">
          <div class="salary-name"><b>${esc(s.job.name)}</b><span>${esc(s.job.category)}</span></div>
          <div class="salary-bar" aria-hidden="true"><span style="width:${(s.monthly / max) * 100}%"></span><i style="left:${avgLeft}%"></i></div>
          <div class="salary-value">${kr(s.monthly)}<small>om måneden</small></div>
          <p class="salary-meta">Tal for: ${esc(s.occupation)} (DISCO ${esc(s.occupationCode)}) · ${s.employees.toLocaleString('da-DK')} fuldtidsansatte</p>
        </div>`).join('')}</div>`;
    const published = new Date(`${source.published}T12:00:00`).toLocaleDateString('da-DK', { day: 'numeric', month: 'long', year: 'numeric' });
    const note = `<div class="salary-note">
      <h4>Sådan er tallene lavet</h4>
      <ul>
        <li>Tallene er den gennemsnitlige månedsløn <b>før skat</b> for en fuldtidsansat (37 timer om ugen) i ${source.year}. Den indeholder pension, både din egen og arbejdsgiverens, og tillæg og personalegoder, men ikke overtid. Danmarks Statistik kalder det “${esc(source.measure.toLowerCase())}”.</li>
        <li>Det er et gennemsnit for alle i faget, både nyuddannede og dem med mange års erfaring. Som nyuddannet tjener man typisk mindre end gennemsnittet.</li>
        <li>Hvert job er koblet til en betegnelse i Danmarks Statistiks fagklassifikation (DISCO-08). Den står under hvert job, så du kan se, præcis hvad tallet dækker. For nogle job dækker betegnelsen lidt bredere end selve jobbet.</li>
        <li>Tallene gælder både offentligt og privat ansatte, mænd og kvinder, men ikke unge under 18 år og elever eller lærlinge.</li>
        <li><b>Kilde:</b> ${esc(source.publisher)}, Statistikbanken, tabel ${esc(source.table)}: “${esc(source.tableName)}”, ${source.year}. Offentliggjort ${published}.</li>
      </ul>
    </div>`;
    $('job-list').innerHTML = tools + list + note;
  }

  $('job-list').addEventListener('click', (event) => {
    const sort = event.target.closest('[data-salary-sort]');
    if (!sort) return;
    jobsState.salarySort = sort.dataset.salarySort;
    renderSalaries();
  });

  $('jobs-switch').addEventListener('click', (event) => {
    const button = event.target.closest('[data-jobs-tab]');
    if (!button) return;
    jobsState.tab = button.dataset.jobsTab;
    renderJobs();
  });
  $('jobs-input').addEventListener('input', () => {
    jobsState.query = $('jobs-input').value;
    renderJobs();
  });
  document.addEventListener('fk:vacancies', () => {
    if (jobsState.tab === 'vacancies') renderJobs();
  });

  // ---------------------------------------------------------------- AI chat
  const Chats = {
    guide: {
      endpoint: '/api/guide',
      accent: '#61708A',
      greeting: () => 'Hej! Jeg er Fremtidskompassets AI-assistent. Jeg er en AI, ikke et menneske, så tjek altid vigtige ting hos uddannelsesstedet. Spørg mig om, hvad en uddannelse kræver af fag og snit, hvilken linje du skal vælge, eller hvilke fag du mangler. Fortæl mig gerne, hvad du går på nu, og hvilke fag du har.',
      suggestions: ['Hvad kræver det at blive læge?', 'Hvilken studieretning skal jeg vælge for at blive ingeniør?', 'Hvilke fag mangler jeg til psykologi?', 'Hvad er forskellen på kvote 1 og kvote 2?'],
      messages: [],
      context: null,
    },
    persona: {
      endpoint: '/api/persona',
      accent: '#B44E6B',
      greeting: (chat) => (chat.context
        ? 'Hej! Jeg er Fremtidskompassets AI-vejleder, en AI og ikke et menneske. Jeg har set resultatet af din personlighedstest. Lad os undersøge det sammen. Hvad tænker du om din persona, passer den på dig?'
        : 'Hej! Jeg er Fremtidskompassets AI-vejleder, en AI og ikke et menneske. Fortæl mig lidt om dig selv, fx hvad du kan lide at lave, eller hvad du er god til, så finder vi ud af, hvad der kunne passe til dig.'),
      suggestions: ['Hvem er jeg egentlig?', 'Hvilken uddannelse passer til mig?', 'Jeg kan godt lide at arbejde med hænderne', 'Jeg ved slet ikke, hvad jeg vil'],
      messages: [],
      context: null,
    },
  };
  const chatState = { active: 'guide', loading: false, error: null };

  function renderChat() {
    const chat = Chats[chatState.active];
    $('chat').style.setProperty('--accent', chat.accent);
    document.querySelectorAll('[data-chat-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.chatTab === chatState.active)));

    const bubbles = [{ role: 'assistant', content: chat.greeting(chat) }, ...chat.messages]
      .map((m) => `<div class="bubble ${m.role}">${esc(m.content)}</div>`);
    if (chat.messages.length === 0) {
      bubbles.push(`<div class="chat-suggestions">${chat.suggestions.map((s) => `<button type="button" data-suggestion="${esc(s)}">${esc(s)}</button>`).join('')}</div>`);
    }
    if (chatState.loading) bubbles.push('<div class="bubble assistant typing">Skriver …</div>');
    if (chatState.error) bubbles.push(`<p class="chat-error" role="alert">${esc(chatState.error)}</p>`);

    const log = $('chat-log');
    log.innerHTML = bubbles.join('');
    log.scrollTop = log.scrollHeight;
    $('chat-send').disabled = chatState.loading;
  }

  async function sendMessage(text) {
    const content = text.trim();
    if (!content || chatState.loading) return;
    const chat = Chats[chatState.active];
    const before = chat.messages;
    chat.messages = [...before, { role: 'user', content }];
    chatState.loading = true;
    chatState.error = null;
    renderChat();

    try {
      const { ok, data } = await bridge.post(chat.endpoint, { messages: chat.messages, context: chat.context || undefined });
      if (!ok || !data || typeof data.reply !== 'string') {
        throw new Error((data && data.error) || 'Noget gik galt. Prøv igen.');
      }
      chat.messages = [...chat.messages, { role: 'assistant', content: data.reply }];
    } catch (error) {
      chat.messages = before;
      chatState.error = error instanceof TypeError
        ? 'Kunne ikke få forbindelse. Tjek din internetforbindelse, og prøv igen.'
        : error.message;
      $('chat-input').value = content;
    } finally {
      chatState.loading = false;
      renderChat();
    }
  }

  /** Switches to a chat. A test result starts a fresh conversation about that result. */
  function openChat(which, context) {
    chatState.active = which;
    chatState.error = null;
    if (context !== undefined) {
      Chats[which].context = context;
      Chats[which].messages = [];
    }
    renderChat();
    goTo('ai');
  }

  $('chat-tabs').addEventListener('click', (event) => {
    const button = event.target.closest('[data-chat-tab]');
    if (!button || chatState.loading) return;
    chatState.active = button.dataset.chatTab;
    chatState.error = null;
    renderChat();
  });
  $('chat-log').addEventListener('click', (event) => {
    const button = event.target.closest('[data-suggestion]');
    if (button) sendMessage(button.dataset.suggestion);
  });
  $('chat-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const input = $('chat-input');
    const text = input.value;
    input.value = '';
    sendMessage(text);
  });
  $('chat-input').addEventListener('keydown', (event) => {
    // Enter sends, Shift+Enter makes a new line.
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      $('chat-form').requestSubmit();
    }
  });

  // ---------------------------------------------------------------- Glossary
  function renderGlossary() {
    const query = $('glossary-input').value;
    const categories = F.searchGlossary(query);
    $('glossary').innerHTML = categories.length === 0
      ? `<div class="empty" style="margin-top:24px"><b>Ingen ord matcher “${esc(query.trim())}”</b><p class="muted">Prøv et andet ord.</p></div>`
      : categories.map((category) => `
        <div class="glossary-cat">
          <h3>${esc(category.title)}</h3>
          <div class="terms">${category.terms.map((t) => `
            <article class="term"><h3>${esc(t.term)}</h3>${t.aliases && t.aliases.length ? `<span class="aka">Også: ${esc(t.aliases.join(', '))}</span>` : ''}<p>${esc(t.explanation)}</p></article>`).join('')}
          </div>
        </div>`).join('');
  }
  $('glossary-input').addEventListener('input', renderGlossary);

  // ---------------------------------------------------------------- Links between sections
  document.addEventListener('click', (event) => {
    const fav = event.target.closest('[data-fav]');
    if (fav) {
      event.preventDefault();
      event.stopPropagation();
      // Favourites are part of full access.
      if (window.FKAccount && !window.FKAccount.hasAccess()) {
        goTo('konto');
        return;
      }
      toggleFavorite(fav.dataset.fav);
      return;
    }
    const open = event.target.closest('[data-open-direction]');
    if (open) {
      event.preventDefault();
      openDirection(open.dataset.openDirection, open.dataset.openProgram);
      return;
    }
    const levelLink = event.target.closest('a[data-level]');
    if (levelLink) {
      event.preventDefault();
      selectLevel(levelLink.dataset.level);
      goTo('udforsk');
      return;
    }
    const chatLink = event.target.closest('a[data-chat]');
    if (chatLink) {
      event.preventDefault();
      openChat(chatLink.dataset.chat);
      return;
    }
    const jobsLink = event.target.closest('[data-jobs-open]');
    if (jobsLink) {
      jobsState.tab = jobsLink.dataset.jobsOpen;
      renderJobs();
    }
  });

  // ---------------------------------------------------------------- Menu
  // Wide screens: each heading opens a small dropdown. Narrow screens: the Menu button opens
  // one panel with every heading and its sections.
  const header = document.querySelector('.site-header');
  const menuToggle = document.querySelector('.menu-toggle');
  const groups = [...document.querySelectorAll('.menu-group')];

  function closeGroups(except) {
    groups.forEach((group) => {
      if (group === except) return;
      group.classList.remove('open');
      group.querySelector('.menu-title').setAttribute('aria-expanded', 'false');
    });
  }

  function closeMenu() {
    closeGroups();
    header.classList.remove('menu-open');
    menuToggle.setAttribute('aria-expanded', 'false');
  }

  groups.forEach((group) => {
    const title = group.querySelector('.menu-title');
    title.addEventListener('click', () => {
      const open = !group.classList.contains('open');
      closeGroups(group);
      group.classList.toggle('open', open);
      title.setAttribute('aria-expanded', String(open));
    });
  });

  menuToggle.addEventListener('click', () => {
    const open = !header.classList.contains('menu-open');
    closeGroups();
    header.classList.toggle('menu-open', open);
    menuToggle.setAttribute('aria-expanded', String(open));
  });

  // Picking a section, clicking outside or pressing Escape closes the menu.
  document.getElementById('site-menu').addEventListener('click', (event) => {
    if (event.target.closest('a')) closeMenu();
  });
  document.addEventListener('click', (event) => {
    if (!event.target.closest('.site-header')) closeMenu();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const openTitle = document.querySelector('.menu-group.open .menu-title');
    const wasOpen = openTitle || header.classList.contains('menu-open');
    closeMenu();
    if (wasOpen) (openTitle || menuToggle).focus();
  });

  // ---------------------------------------------------------------- Contact form
  // Not connected to an inbox yet, so it only checks the fields.
  const form = $('contact-form');
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const status = $('form-status');
    if (!form.checkValidity()) {
      status.textContent = 'Udfyld navn, en gyldig e-mail og en besked.';
      form.querySelector(':invalid')?.focus();
      return;
    }
    status.textContent = 'Formularen er ikke koblet til en indbakke endnu, så beskeden blev ikke sendt.';
  });

  // ---------------------------------------------------------------- My data (on the GDPR page)
  function readCvFile() {
    return new Promise((resolve) => {
      try {
        const request = indexedDB.open('fremtidskompasset', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('files');
        request.onerror = () => resolve(null);
        request.onsuccess = () => {
          try {
            const get = request.result.transaction('files').objectStore('files').get('cv');
            get.onsuccess = () => resolve(get.result || null);
            get.onerror = () => resolve(null);
          } catch { resolve(null); }
        };
      } catch { resolve(null); }
    });
  }

  function myData() {
    return {
      forklaring: 'Alt, Fremtidskompasset har gemt om dig i denne browser. Vi har ingen kopi.',
      hentet: new Date().toISOString(),
      profil: store.get('fk-profile', null),
      favoritter: store.get('fk-favorites', []),
      senesteBesoeg: new Date(Number(store.get('fk-last-visit', Date.now()))).toISOString(),
      anmeldelseSendt: Boolean(store.get('fk-review-sent', null)),
    };
  }

  function renderMyData() {
    const out = $('my-data-view');
    if (!out) return;
    const data = myData();
    const p = data.profil || {};
    const filled = ['name', 'age', 'status', 'region', 'dreamJob', 'about'].filter((k) => p[k]).length + (p.interests?.length ? 1 : 0) + (p.favoriteSubjects?.length ? 1 : 0);
    out.innerHTML = `<ul>
      <li><b>Profil:</b> ${data.profil ? `${filled} felter udfyldt${p.photo ? ', med profilbillede' : ''}` : 'ingen'}</li>
      <li><b>CV:</b> ${p.cv ? esc(p.cv.name) : 'intet'}</li>
      <li><b>Favoritter:</b> ${data.favoritter.length}</li>
      <li><b>Anmeldelse sendt fra denne browser:</b> ${data.anmeldelseSendt ? 'ja (selve anmeldelsen er anonym)' : 'nej'}</li>
    </ul>`;
    out.hidden = false;
  }

  function downloadFile(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  document.addEventListener('click', async (event) => {
    const action = event.target.closest('[data-my-data]')?.dataset.myData;
    if (!action) return;
    const status = $('my-data-status');
    if (action === 'view') renderMyData();
    if (action === 'download') {
      downloadFile(new Blob([JSON.stringify(myData(), null, 2)], { type: 'application/json' }), 'mine-data-fremtidskompasset.json');
      const cv = await readCvFile();
      if (cv) downloadFile(cv, cv.name || 'cv');
      status.textContent = cv ? 'Dine data og dit CV er hentet.' : 'Dine data er hentet.';
    }
    if (action === 'delete') {
      if (!confirm('Vil du slette din profil, dit CV og dine favoritter fra denne browser? Det kan ikke fortrydes.')) return;
      deleteLocalData();
      status.textContent = 'Alt er slettet. Siden genindlæses …';
      setTimeout(() => location.reload(), 900);
    }
  });

  // ---------------------------------------------------------------- Start
  showPage(location.hash.slice(1), null, true);
  selectLevel(explorer.level);
  renderSearch();
  renderProfilePills();
  renderCompleteness();
  renderRecommendations();
  renderTest();
  renderJobs();
  renderChat();
  renderGlossary();
  renderFavorites();
})();
