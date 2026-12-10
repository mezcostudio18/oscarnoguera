// Case study pages: reading-progress bar (Figma 2655:210), fixed at the bottom of the window.
// Shows once the banner has scrolled away, fills as you read, and fills up and disappears
// as the case study ends (when the end of the article reaches the bottom of the window, before the footer).
(() => {
  const bar = document.querySelector('.cs-progress');
  const fill = bar && bar.querySelector('.cs-progress__fill');
  const banner = document.querySelector('.cs-banner');
  const article = document.querySelector('.cs');
  const blur = document.querySelector('.cs-progress-blur');
  if (!bar || !fill || !banner || !article) return;

  let ticking = false;
  const update = () => {
    ticking = false;
    const y = window.scrollY;
    const start = banner.offsetTop + banner.offsetHeight;                          // banner gone
    const end = article.offsetTop + article.offsetHeight - window.innerHeight;     // article's last line at the bottom
    const p = end > start ? Math.min(1, Math.max(0, (y - start) / (end - start))) : 0;
    fill.style.transform = `scaleX(${p})`;
    bar.setAttribute('aria-valuenow', Math.round(p * 100));
    const visible = y > start && y < end;
    bar.classList.toggle('is-visible', visible);
    if (blur) blur.classList.toggle('is-visible', visible);
  };
  const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);
  window.addEventListener('load', update);
  update();
})();

// Navbar: slides up out of the window while scrolling down, slides back in as soon as you scroll up.
(() => {
  const nav = document.querySelector('.page-case .nav');
  if (!nav) return;
  const THRESHOLD = 6;            // px of movement before it reacts (ignores tiny trackpad jitters)
  let lastY = window.scrollY;
  let ticking = false;
  const update = () => {
    ticking = false;
    const y = window.scrollY;
    if (y < 80) nav.classList.remove('is-hidden');                         // always visible near the top
    else if (y > lastY + THRESHOLD) nav.classList.add('is-hidden');        // going down
    else if (y < lastY - THRESHOLD) nav.classList.remove('is-hidden');     // going up
    else return;                                                           // too small: keep lastY
    lastY = y;
  };
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  nav.addEventListener('focusin', () => nav.classList.remove('is-hidden'));   // keyboard users can always reach it
})();

// Scroll-in motion (subtle):
//  · Big titles (H1/H2) rise line by line out of a mask — same gesture as the Home hero.
//  · Everything else fades in while rising 24px, once, staggered 0.08s when several enter together.
(() => {
  const root = document.documentElement;
  const { gsap, ScrollTrigger, SplitText } = window;
  const done = () => root.classList.remove('js-anim');
  if (!root.classList.contains('js-anim')) return;              // reduced motion
  if (!gsap || !ScrollTrigger) { done(); return; }
  gsap.registerPlugin(ScrollTrigger);
  if (SplitText) gsap.registerPlugin(SplitText);

  // Units to animate (never one inside another)
  const units = [];
  document.querySelectorAll('.cs-intro > *, .cs-band .cs-wrap > *').forEach((el) => units.push(el));
  document.querySelectorAll('.cs-sec > *').forEach((el) => {
    const isGroup = el.matches('.cs-block') && el.querySelector(':scope > .cs-h3, :scope > .cs-text, :scope > .cs-decision__head');
    if (isGroup) [...el.children].forEach((c) => units.push(c));
    else units.push(el);
  });
  // Testing bands: the H2 lives inside .cs-test — animate its parts separately
  const expanded = [];
  units.forEach((el) => {
    if (el.matches('.cs-test')) expanded.push(...el.querySelectorAll(':scope > div > *, :scope > ul'));
    else expanded.push(el);
  });

  const titles = expanded.filter((el) => el.matches('.cs-h1, .cs-h2'));
  const fades = expanded.filter((el) => !titles.includes(el));

  titles.forEach((el) => el.classList.add('cs-title-anim'));
  fades.forEach((el) => el.classList.add('cs-anim'));

  const start = () => {
    // Titles: line-by-line mask reveal
    titles.forEach((el) => {
      const reveal = (targets, after) => {
        gsap.set(el, { visibility: 'visible' });
        gsap.from(targets, {
          yPercent: 110, duration: 0.9, ease: 'power4.out', stagger: 0.12,
          scrollTrigger: { trigger: el, start: 'top 88%', once: true },
          onComplete: after,
        });
      };
      if (SplitText) {
        // Splitting into masked lines loses the cap-height trim, so the title would grow and
        // push the content down. Measure before/after and offset with margins: nothing moves.
        const next = el.nextElementSibling;
        const textTop = () => { const r = document.createRange(); r.selectNodeContents(el); return r.getClientRects()[0].top; };
        const t0 = textTop();
        const n0 = next ? next.getBoundingClientRect().top : el.getBoundingClientRect().bottom;
        const cs = getComputedStyle(el);
        const mt = parseFloat(cs.marginTop) || 0;
        const mb = parseFloat(cs.marginBottom) || 0;

        const split = SplitText.create(el, { type: 'lines', mask: 'lines', linesClass: 'line' });
        el.style.marginTop = `${mt - (textTop() - t0)}px`;
        const n1 = next ? next.getBoundingClientRect().top : el.getBoundingClientRect().bottom;
        el.style.marginBottom = `${mb - (n1 - n0)}px`;

        reveal(split.lines, () => {                               // restore the original text when done
          split.revert();
          el.style.marginTop = '';
          el.style.marginBottom = '';
        });
      } else {
        reveal(el);
      }
    });

    // Everything else: fade + 24px rise, batched
    gsap.set(fades, { autoAlpha: 0, y: 24 });
    ScrollTrigger.batch(fades, {
      start: 'top 92%',
      once: true,
      onEnter: (batch) => gsap.to(batch, {
        autoAlpha: 1, y: 0, duration: 0.7, ease: 'power2.out', stagger: 0.08, overwrite: true,
        clearProps: 'transform',
      }),
    });

    done();
    ScrollTrigger.refresh();
  };

  // wait for fonts so title lines split where they really break
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(start, start);
})();

// Inline videos (Desinova final design): muted loop that plays only while on screen.
// With reduced motion it stays on its poster and shows the controls instead.
(() => {
  const vids = document.querySelectorAll('.cs-video__media');
  if (!vids.length) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  vids.forEach((v) => {
    v.muted = true;
    if (reduce || !('IntersectionObserver' in window)) { v.controls = true; return; }
    new IntersectionObserver(([e]) => {
      if (e.isIntersecting) {
        const p = v.play();
        if (p && p.catch) p.catch(() => { v.controls = true; });
      } else {
        v.pause();
      }
    }, { threshold: 0.25 }).observe(v);
  });
})();

// Zoomable images (Nequi research + ideation): click/tap or Enter opens the image large in a light-box.
// Images opt in with data-zoom (optional data-zoom-src for a sharper file). Esc, the close button or a
// click on the backdrop closes it. If the image is bigger than the screen, clicking it toggles 100% size
// and the overlay can be scrolled to pan.
(() => {
  const imgs = document.querySelectorAll('img[data-zoom]');
  if (!imgs.length) return;
  const es = document.documentElement.lang === 'es';
  const T = es ? { open: 'Ampliar imagen', close: 'Cerrar', zoom: 'Ver a tamaño real', fit: 'Ajustar a la pantalla' }
               : { open: 'Enlarge image', close: 'Close', zoom: 'View at full size', fit: 'Fit to screen' };

  imgs.forEach((img) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cs-zoom';
    btn.setAttribute('aria-label', `${T.open}: ${img.alt}`);
    btn.setAttribute('aria-haspopup', 'dialog');
    img.replaceWith(btn);
    btn.appendChild(img);
  });

  const box = document.createElement('div');
  box.className = 'cs-lightbox';
  box.hidden = true;
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-modal', 'true');
  box.tabIndex = -1;
  box.innerHTML = `<button class="cs-lightbox__close" type="button">${T.close}<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M1 1l10 10M11 1L1 11" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg></button>
    <div class="cs-lightbox__scroll"><img class="cs-lightbox__img" alt=""></div>`;
  document.body.appendChild(box);
  const big = box.querySelector('.cs-lightbox__img');
  const scroller = box.querySelector('.cs-lightbox__scroll');
  const closeBtn = box.querySelector('.cs-lightbox__close');
  let opener = null;

  const canZoom = () => big.naturalWidth > big.clientWidth + 40 || big.naturalHeight > big.clientHeight + 40;
  const updateZoomable = () => {
    const z = box.classList.contains('is-actual');
    box.classList.toggle('is-zoomable', z || canZoom());
    big.title = box.classList.contains('is-zoomable') ? (z ? T.fit : T.zoom) : '';
  };

  const open = (btn, keyboard) => {
    const img = btn.querySelector('img');
    opener = btn;
    box.classList.remove('is-actual');
    big.src = img.dataset.zoomSrc || img.currentSrc || img.src;
    big.alt = img.alt;
    box.setAttribute('aria-label', img.alt);
    box.hidden = false;
    document.documentElement.classList.add('lightbox-open');
    requestAnimationFrame(() => box.classList.add('is-open'));
    if (big.complete) updateZoomable(); else big.onload = updateZoomable;
    (keyboard ? closeBtn : box).focus({ preventScroll: true });
  };
  const close = () => {
    box.classList.remove('is-open');
    document.documentElement.classList.remove('lightbox-open');
    setTimeout(() => { box.hidden = true; big.removeAttribute('src'); }, 250);
    if (opener) opener.focus({ preventScroll: true });
  };

  document.addEventListener('click', (e) => {
    const btn = e.target instanceof Element && e.target.closest('.cs-zoom');
    if (btn) open(btn, e.detail === 0);
  });
  closeBtn.addEventListener('click', close);
  box.addEventListener('click', (e) => {
    if (e.target === big) {
      if (!box.classList.contains('is-zoomable')) return;
      // toggle 100% ⇄ fit, keeping the clicked point under the pointer
      const r = big.getBoundingClientRect();
      const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
      box.classList.toggle('is-actual');
      updateZoomable();
      if (box.classList.contains('is-actual')) {
        scroller.scrollLeft = fx * big.offsetWidth - scroller.clientWidth / 2;
        scroller.scrollTop = fy * big.offsetHeight - scroller.clientHeight / 2;
      }
      return;
    }
    if (e.target === box || e.target === scroller) close();
  });
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    if (e.key === 'Tab') { e.preventDefault(); closeBtn.focus(); }   // only one control inside
  });
  window.addEventListener('resize', () => { if (!box.hidden) updateZoomable(); });
})();

// Personas (Nequi): three stacked cards. Clicking (or Enter/Space on) a card at the back swaps it
// with the one in front; the cards glide between their places.
(() => {
  document.querySelectorAll('.cs-personas').forEach((fig) => {
    const cards = [...fig.querySelectorAll('.cs-persona')];
    fig.addEventListener('click', (e) => {
      const card = e.target instanceof Element && e.target.closest('.cs-persona');
      if (!card || card.dataset.slot === 'front') return;
      const front = cards.find((c) => c.dataset.slot === 'front');
      front.dataset.slot = card.dataset.slot;
      card.dataset.slot = 'front';
      cards.forEach((c) => c.setAttribute('aria-pressed', String(c === card)));
    });
  });
})();
