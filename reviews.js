// Fremtidskompasset: reviews on the front page.
// Anyone can write one without logging in. It is only shown once an admin has approved it
// (see supabase/reviews.sql), and the average and count only include the approved ones.
(() => {
  'use strict';

  const C = window.FKCompany;
  const $ = (id) => document.getElementById(id);
  const esc = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const Roles = ['Elev', 'Studerende', 'Forælder', 'Lærer eller vejleder', 'Virksomhed', 'Andet'];
  const PageSize = 6;
  const SentKey = 'fk-review-sent';

  const state = { stats: null, reviews: null, shown: PageSize, error: false, rating: 0 };

  function storeGet(key) {
    try { return localStorage.getItem(key); } catch { return null; }
  }
  function storeSet(key, value) {
    try { localStorage.setItem(key, value); } catch { /* Not saved; that's fine. */ }
  }

  // ---------------------------------------------------------------- Loading

  async function load() {
    if (!C?.configured) return render();
    const [stats, reviews] = await Promise.all([
      C.db.rpc('review_stats'),
      C.db.from('reviews').select('id, role, rating, comment, created_at').eq('status', 'approved').order('created_at', { ascending: false }).limit(60),
    ]);
    state.error = Boolean(stats.error || reviews.error);
    state.stats = stats.data?.[0] || { average: null, total: 0 };
    state.reviews = reviews.data || [];
    render();
  }

  // ---------------------------------------------------------------- Showing

  function summary() {
    const total = Number(state.stats?.total || 0);
    if (state.error) return '<p class="muted">Anmeldelserne kunne ikke hentes lige nu. Prøv igen om lidt.</p>';
    if (state.stats === null) return '<p class="muted">Henter anmeldelser …</p>';
    if (total === 0) {
      return `<div class="rating-summary"><p class="rating-big">–</p><div><p><b>Ingen anmeldelser endnu</b></p><p class="small muted">Bliv den første til at fortælle, hvad du synes.</p></div></div>`;
    }
    const average = Number(state.stats.average);
    const shown = average.toFixed(1).replace('.', ',');
    return `<div class="rating-summary">
      <p class="rating-big">${shown}</p>
      <div>
        <span class="stars-avg" role="img" aria-label="${shown} ud af 5 stjerner"><span style="width:${(average / 5) * 100}%"></span></span>
        <p class="small muted">ud fra ${total === 1 ? '1 anmeldelse' : `${total} anmeldelser`}</p>
      </div>
    </div>`;
  }

  function list() {
    if (!state.reviews || state.reviews.length === 0) return '';
    const items = state.reviews.slice(0, state.shown).map((r) => C.reviewCard(r)).join('');
    const more = state.reviews.length > state.shown ? '<button class="btn btn-ghost" type="button" id="reviews-more">Vis flere anmeldelser</button>' : '';
    return `<div class="review-list">${items}</div>${more}`;
  }

  /** A small badge at the top of the front page: just the stars and the average. */
  function renderBadge() {
    const badge = $('hero-rating');
    if (!badge) return;
    const total = Number(state.stats?.total || 0);
    if (state.error || total === 0) {
      badge.hidden = true;
      return;
    }
    const average = Number(state.stats.average);
    const shown = average.toFixed(1).replace('.', ',');
    const count = total === 1 ? '1 anmeldelse' : `${total} anmeldelser`;
    badge.innerHTML = `<span class="stars-avg" aria-hidden="true"><span style="width:${(average / 5) * 100}%"></span></span><b>${shown}</b><span class="muted">· ${count}</span>`;
    badge.setAttribute('aria-label', `${shown} ud af 5 stjerner ud fra ${count}. Se anmeldelserne`);
    badge.hidden = false;
  }

  function render() {
    renderBadge();
    const out = $('reviews-summary');
    if (!out) return;
    if (!C?.configured) {
      out.innerHTML = '<p class="muted">Anmeldelser kommer snart.</p>';
      return;
    }
    out.innerHTML = summary() + list();
  }

  // ---------------------------------------------------------------- Writing a review

  function renderForm() {
    const form = $('review-form');
    if (!form) return;
    $('r-role').innerHTML = '<option value="">Vælg</option>' + Roles.map((r) => `<option>${esc(r)}</option>`).join('');
    if (storeGet(SentKey)) {
      $('review-sent-note').hidden = false;
    }
  }

  function setRating(value) {
    state.rating = value;
    document.querySelectorAll('#r-stars input').forEach((input) => { input.checked = Number(input.value) === value; });
    const words = ['', 'Dårlig', 'Ikke så god', 'Okay', 'God', 'Rigtig god'];
    $('r-stars-text').textContent = value ? words[value] : '';
  }

  function message(kind, text) {
    $('review-message').innerHTML = text ? `<p class="${kind === 'error' ? 'form-error' : 'form-ok'}" role="${kind === 'error' ? 'alert' : 'status'}">${esc(text)}</p>` : '';
  }

  async function submit(event) {
    event.preventDefault();
    const form = event.target;
    // Reviews are anonymous: no name is sent or stored.
    const data = {
      role: $('r-role').value,
      rating: state.rating,
      comment: $('r-comment').value.trim(),
    };
    // A hidden field people can't see; only spam robots fill it in.
    if ($('r-website').value) return message('ok', 'Tak for din anmeldelse!');
    if (data.rating < 1) return message('error', 'Vælg, hvor mange stjerner du vil give.');
    if (!data.role) return message('error', 'Vælg, hvem du er.');
    if (data.comment.length < 10) return message('error', 'Skriv lidt mere, mindst 10 tegn.');

    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    message('', '');
    const { error } = await C.db.from('reviews').insert(data);
    button.disabled = false;
    if (error) {
      message('error', /venter på at blive læst/.test(error.message) ? error.message : 'Anmeldelsen kunne ikke sendes. Prøv igen om lidt.');
      return;
    }
    form.reset();
    setRating(0);
    storeSet(SentKey, String(Date.now()));
    message('ok', 'Tak! Din anmeldelse bliver vist, når den er læst igennem. Det tager typisk under et døgn.');
  }

  // ---------------------------------------------------------------- Start

  function start() {
    if (!$('reviews-summary')) return;
    renderForm();
    load();
    $('reviews-summary').addEventListener('click', (event) => {
      if (event.target.id === 'reviews-more') {
        state.shown += PageSize;
        render();
      }
    });
    $('r-stars').addEventListener('change', (event) => setRating(Number(event.target.value)));
    $('review-form').addEventListener('submit', submit);
    if (!C?.configured) $('review-form').hidden = true;
    document.addEventListener('fk:reviews-changed', load);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
