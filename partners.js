// Fremtidskompasset: our partners, shown as a picture that changes every minute.
// Every element with data-partner-show gets one. They all show the same picture, so the
// page feels calm, and the dots let you pick a picture yourself.
(() => {
  'use strict';

  // Set ai: true on a picture that is made or changed with AI, so it is labelled "Lavet med AI"
  // as the EU AI Act requires for AI-made pictures of real people, places or things.
  const Partners = [
    { src: 'partners/osterbro-skole.jpg', width: 934, height: 1100, alt: 'Vores første B2G-samarbejde: Østerbro Skole bliver den første folkeskole, der bruger Fremtidskompasset i uddannelsesvejledningen.' },
    { src: 'partners/holm-og-son-forste-partner.jpg', width: 627, height: 1100, alt: 'Vores første B2B-partner: Tømrerfirmaet Holm & Søn er den første virksomhed på Fremtidskompasset.' },
    { src: 'partners/holm-og-son.jpg', width: 693, height: 1100, alt: 'Tømrerfirmaet Holm & Søn, et lokalt tømrerfirma, der gennem Fremtidskompasset vil tiltrække nye lærlinge og unge talenter.' },
    { src: 'partners/ncc.jpg', width: 727, height: 1100, alt: 'Ny partner: NCC, en af Danmarks førende bygge- og anlægsvirksomheder, får gennem Fremtidskompasset adgang til unge, der søger lærepladser, praktik og elevstillinger.' },
    { src: 'partners/orsted.jpg', width: 738, height: 1100, alt: 'Ny partner: Ørsted, B2B-samarbejde med Fremtidskompasset. Billedet viser havvindmøller i solnedgang.' },
    { src: 'partners/dentsu.jpg', width: 952, height: 1100, alt: 'Ny B2B-partner: gymnasial praktik hos Dentsu, der vil have flere unge ind i marketingbranchen.' },
  ];
  const Interval = 60 * 1000;

  const shows = [...document.querySelectorAll('[data-partner-show]')];
  if (shows.length === 0) return;

  let index = 0;
  let timer = null;

  function build(show) {
    show.innerHTML = `
      <div class="partner-frame">
        <span class="ai-label" hidden>Lavet med AI</span>
        ${Partners.map((p, i) => `<img src="${p.src}" width="${p.width}" height="${p.height}" alt="${p.alt.replace(/"/g, '&quot;')}" loading="${i === 0 ? 'eager' : 'lazy'}" decoding="async"${i === 0 ? '' : ' aria-hidden="true"'} class="${i === 0 ? 'is-shown' : ''}">`).join('')}
      </div>
      <div class="partner-dots" role="group" aria-label="Vælg partner">
        ${Partners.map((p, i) => `<button type="button" data-partner="${i}" aria-label="Vis partner ${i + 1} af ${Partners.length}" aria-pressed="${i === 0}"></button>`).join('')}
      </div>`;
  }

  function show(next) {
    index = (next + Partners.length) % Partners.length;
    shows.forEach((el) => {
      el.querySelectorAll('img').forEach((img, i) => {
        const on = i === index;
        img.classList.toggle('is-shown', on);
        if (on) {
          img.removeAttribute('aria-hidden');
          img.loading = 'eager';
        } else {
          img.setAttribute('aria-hidden', 'true');
        }
      });
      el.querySelectorAll('[data-partner]').forEach((dot, i) => dot.setAttribute('aria-pressed', String(i === index)));
      el.querySelector('.ai-label').hidden = !Partners[index].ai;
    });
  }

  function start() {
    clearInterval(timer);
    timer = setInterval(() => {
      // Don't change while the page is in a background tab.
      if (!document.hidden) show(index + 1);
    }, Interval);
  }

  shows.forEach((el) => {
    build(el);
    el.querySelector('.ai-label').hidden = !Partners[0].ai;
    el.addEventListener('click', (event) => {
      const dot = event.target.closest('[data-partner]');
      if (!dot) return;
      show(Number(dot.dataset.partner));
      start(); // A new full minute after you pick one yourself.
    });
  });
  start();
})();
