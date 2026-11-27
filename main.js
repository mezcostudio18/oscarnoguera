// Home — minimal behaviour. GSAP animations will be layered on top later.

// Smooth scrolling for in-page links (#work, progress bars…), done in JS so it doesn't
// interfere with ScrollTrigger the way CSS scroll-behavior: smooth does.
document.addEventListener('click', (e) => {
  const a = e.target instanceof Element && e.target.closest('a[href^="#"]');
  if (!a || a.getAttribute('href').length < 2) return;
  const target = document.getElementById(a.getAttribute('href').slice(1));
  if (!target) return;
  e.preventDefault();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: target.matches('[data-case]') ? 'center' : 'start' });
  history.replaceState(null, '', a.getAttribute('href'));
});

// Preloader: stays (at least 2s on the first visit, 0.8s after) until the page and fonts have loaded, then fades out.
// The hero intro waits for window.preloaderDone.
window.preloaderDone = new Promise((resolve) => {
  const root = document.documentElement;
  const el = document.querySelector('.preloader');
  if (el && root.classList.contains('no-preloader')) el.remove();       // arrived from another page of the site
  if (!el || !el.isConnected) { root.classList.remove('is-loading'); resolve(); return; }

  // First visit: at least 2s so the animation is seen; later visits: 0.8s
  let firstVisit = true;
  try {
    firstVisit = !localStorage.getItem('on-visited');
    localStorage.setItem('on-visited', '1');
  } catch (e) { /* storage blocked: treat as first visit */ }
  const MIN_TIME = firstVisit ? 2000 : 800;
  const start = performance.now();
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    const wait = Math.max(0, MIN_TIME - (performance.now() - start));
    setTimeout(() => {
      el.classList.add('is-done');
      root.classList.remove('is-loading');
      setTimeout(() => { el.remove(); }, 500);
      setTimeout(resolve, 250);          // intro starts while the preloader is fading
    }, wait);
  };

  const loaded = document.readyState === 'complete'
    ? Promise.resolve()
    : new Promise((r) => window.addEventListener('load', r, { once: true }));
  Promise.all([loaded, document.fonts ? document.fonts.ready : null]).then(finish, finish);
  setTimeout(finish, 6000);              // slow network: don't wait forever
});

// On load: portrait + greeting fade in, then the big headline reveals line by line, rising 100px from below, top line first.
(() => {
  const root = document.documentElement;
  const title = document.querySelector('.hero__title');
  const show = () => root.classList.remove('js-reveal');
  if (!title || !root.classList.contains('js-reveal')) return;

  const { gsap, SplitText } = window;
  if (!gsap || !SplitText) { show(); return; }   // CDN failed → just show the text
  gsap.registerPlugin(SplitText);

  // Leaving the hero (scroll down, while Nequi snaps up): reverse of the intro.
  // Scrolling back to the top plays the intro again.
  let exitTl = null;
  const buildExit = (lines) => {
    const fades = document.querySelectorAll('.hero__portrait, .hero__hello, .hero__note');
    const progress = exitTl ? exitTl.progress() : 0;
    if (exitTl) exitTl.kill();
    // The intro played backwards: lines sink back down into their masks (last line first),
    // then the portrait / greeting / note fade out.
    // Explicit start values (fromTo): reversing always lands on the fully visible hero,
    // even when the page was opened already scrolled down (e.g. back from a case study).
    exitTl = gsap.timeline({ paused: true })
      .fromTo(lines, { y: 0 }, { y: 100, duration: 0.6, ease: 'power3.in', stagger: { each: 0.08, from: 'end' }, immediateRender: false }, 0)
      .fromTo(fades, { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.3, ease: 'power1.in', immediateRender: false }, '-=0.3');
    if (progress) exitTl.progress(progress);
  };

  const { ScrollTrigger } = window;
  if (ScrollTrigger) {
    gsap.registerPlugin(ScrollTrigger);
    const RETURN_AT = 0.5;   // 0 = at the very top, 1 = as soon as Nequi moves
    // Scroll position where Nequi sits centred (kept up to date on resize)
    const nequiCentred = ScrollTrigger.create({ trigger: '[data-case]', start: 'center center' });
    ScrollTrigger.create({
      start: 0,
      end: 'max',
      onUpdate: (self) => {
        if (!exitTl) return;
        const y = self.scroll();
        // going down and leaving the top → hero exits
        if (self.direction > 0 && y > 5) exitTl.timeScale(1).play();
        // going up: bring the hero back once the snap is halfway to the top
        // (early enough that the screen isn't left empty, late enough to see it come in)
        else if (self.direction < 0 && y < nequiCentred.start * RETURN_AT) exitTl.timeScale(1.2).reverse();
      },
    });
  }

  const run = () => {
    const roleLine = title.querySelector('.hero__role-text');
    const intro = document.querySelectorAll('.hero__portrait, .hero__hello');

    SplitText.create('.hero__tagline', {
      type: 'lines',
      mask: 'lines',
      tag: 'span',
      linesClass: 'line',
      autoSplit: true,                 // re-splits on resize/font load, keeps progress
      onSplit(self) {
        const lines = [roleLine, ...self.lines];
        // 1) portrait + "Hey! I'm Oscar Noguera" fade in, 2) headline rises line by line
        const tl = gsap.timeline({ delay: 0.1 })
          .from(intro, { autoAlpha: 0, duration: 0.4, ease: 'power2.out' })   // together
          .from(lines, { y: 100, duration: 1.1, ease: 'power4.out', stagger: 0.14 }, '-=0.1');
        // Page opened already scrolled past the hero (reload, or back from a case study via #nequi):
        // skip the intro and start in the "exited" state, ready to come back when scrolling up.
        const scrolled = window.scrollY > 5;
        if (scrolled) {
          tl.kill();
          gsap.set(intro, { autoAlpha: 1 });   // the exit timeline records these as its "visible" state
          gsap.set(lines, { y: 0 });
        }
        buildExit(lines);
        if (scrolled) exitTl.progress(1);
        gsap.set(title, { visibility: 'visible' });
        show();
        return tl;
      },
    });
  };

  // Line breaks depend on the web font, so wait for it.
  Promise.all([document.fonts ? document.fonts.ready : null, window.preloaderDone])
    .then(run)
    .catch(show);
  setTimeout(show, 9000);              // safety net: never leave the headline hidden
})();

// Hover on "Product Designer" (100ms total): arrow draws → note pops with a bounce → yellow rays draw.
(() => {
  const { gsap } = window;
  const word = document.querySelector('.hero__role-text');   // whole "Product Designer" is the trigger
  const note = document.querySelector('.hero__note');
  const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!gsap || !word || !note || !canHover || reduced) return;   // touch / no GSAP: note stays static

  const line = note.querySelector('.hero__arrow-line');
  const head = note.querySelector('.hero__arrow-head');
  const text = note.querySelector('.hero__note-text');
  const rays = note.querySelectorAll('.hero__ray');
  const len = line.getTotalLength();

  // hidden too, otherwise the round line-cap shows a dot before the line is drawn
  gsap.set(line, { strokeDasharray: len, strokeDashoffset: len, autoAlpha: 0 });
  gsap.set(head, { autoAlpha: 0, scale: 0.4, transformOrigin: '30% 0%' });
  gsap.set(text, { autoAlpha: 0, scale: 0 });
  // each ray grows outward from its end closest to the note
  const origins = ['100% 100%', '50% 100%', '0% 100%'];
  rays.forEach((ray, i) => gsap.set(ray, { scale: 0, transformOrigin: origins[i] }));

  // Timing laid out on a 200ms grid, then compressed to HOVER_DURATION below
  const HOVER_DURATION = 0.1;   // seconds — whole sequence
  const tl = gsap.timeline({ paused: true })
    .set(line, { autoAlpha: 1 }, 0.001)   // just after 0 so it hides again when reversed
    .to(line, { strokeDashoffset: 0, duration: 0.07, ease: 'none' })                          // 0 → 70ms
    .to(head, { autoAlpha: 1, scale: 1, duration: 0.02, ease: 'power2.out' }, 0.065)           // 65 → 85ms
    .to(text, { autoAlpha: 1, scale: 1, duration: 0.08, ease: 'back.out(2)' }, 0.085)          // 85 → 165ms
    .to(rays, { scale: 1, duration: 0.035, ease: 'power2.out', stagger: 0.015 }, 0.135);       // 135 → 200ms

  tl.duration(HOVER_DURATION);

  word.addEventListener('mouseenter', () => tl.play());
  word.addEventListener('mouseleave', () => tl.reverse());
})();

// Case cards: scale 90% → 100% as they snap into the centre of the screen,
// and back to 90% as they scroll out the top. Tied directly to scroll position.
(() => {
  const { gsap, ScrollTrigger } = window;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!gsap || !ScrollTrigger || reduced) return;
  gsap.registerPlugin(ScrollTrigger);

  document.querySelectorAll('[data-case]').forEach((card) => {
    gsap.timeline({
      scrollTrigger: {
        trigger: card,
        start: 'top bottom',     // card enters from the bottom
        end: 'bottom top',       // card has left through the top
        scrub: 0.3,
      },
    })
      .fromTo(card, { scale: 0.9 }, { scale: 1, ease: 'power1.out', duration: 1 })   // in → centred
      .to(card, { scale: 0.9, ease: 'power1.in', duration: 1 });                       // centred → out
  });
})();

// Card art parallax: layers drift toward the mouse; layers further forward (higher data-depth) move more.
(() => {
  const { gsap } = window;
  const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!gsap || !canHover || reduced) return;

  const MAX_X = 14;   // px a depth-1 layer moves at the card's edge
  const MAX_Y = 10;

  document.querySelectorAll('[data-case]').forEach((card) => {
    const layers = [...card.querySelectorAll('.case__layer')].map((el) => ({
      depth: parseFloat(el.dataset.depth) || 1,
      x: gsap.quickTo(el, 'x', { duration: 0.6, ease: 'power3.out' }),
      y: gsap.quickTo(el, 'y', { duration: 0.6, ease: 'power3.out' }),
    }));
    if (!layers.length) return;

    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      const rx = (e.clientX - r.left) / r.width - 0.5;    // -0.5 … 0.5
      const ry = (e.clientY - r.top) / r.height - 0.5;
      layers.forEach((l) => { l.x(rx * 2 * MAX_X * l.depth); l.y(ry * 2 * MAX_Y * l.depth); });
    });
    card.addEventListener('pointerleave', () => {
      layers.forEach((l) => { l.x(0); l.y(0); });
    });
  });
})();

// Custom cursor: the yellow arrow from Figma (node 2543:2133) follows the mouse.
(() => {
  const cursor = document.querySelector('.cursor');
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (!cursor || !finePointer) return;

  const CLICKABLE = 'a[href], button, [role="button"], label, summary, select, input[type="submit"], input[type="button"]';
  document.documentElement.classList.add('has-custom-cursor');

  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    cursor.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
    cursor.classList.add('is-visible');
    // hand over anything clickable, arrow everywhere else
    const clickable = e.target instanceof Element && e.target.closest(CLICKABLE);
    cursor.classList.toggle('is-pointer', !!clickable);
  }, { passive: true });

  document.documentElement.addEventListener('pointerleave', () => cursor.classList.remove('is-visible'));
  window.addEventListener('blur', () => cursor.classList.remove('is-visible'));
})();

// Project progress bars: fade in when Nequi enters, stay fixed while the projects pass,
// the active bar turns black for the project on screen, and they fade out after the last one.
(() => {
  const root = document.documentElement;
  const progress = document.querySelector('.case-progress');
  const bars = [...document.querySelectorAll('.case-progress__bar')];
  const cases = [...document.querySelectorAll('[data-case]')];
  const { gsap, ScrollTrigger } = window;

  if (!progress || !cases.length || !gsap || !ScrollTrigger) {
    root.classList.remove('js-progress');   // fallback: bars stay static above Nequi
    return;
  }
  gsap.registerPlugin(ScrollTrigger);

  const setActive = (i) => {
    bars.forEach((bar, n) => {
      bar.classList.toggle('is-active', n === i);
      if (n === i) bar.setAttribute('aria-current', 'true');
      else bar.removeAttribute('aria-current');
    });
  };
  setActive(0);

  // Show while any project is on screen
  ScrollTrigger.create({
    trigger: cases[0],
    endTrigger: cases[cases.length - 1],
    start: 'center 55%',      // only once Nequi has (almost) snapped into the centre — never over the hero
    end: 'center 45%',        // hides as soon as the last project starts leaving
    onToggle: (self) => gsap.to(progress, { autoAlpha: self.isActive ? 1 : 0, duration: 0.35, ease: 'power1.out', overwrite: true }),
  });

  // Active bar = project occupying the middle of the screen
  cases.forEach((card, i) => {
    ScrollTrigger.create({
      trigger: card,
      start: 'top center',
      end: 'bottom center',
      onToggle: (self) => { if (self.isActive) setActive(i); },
    });
  });
})();

// "Let's talk": everything else disappears and only the portrait with a speech bubble stays,
// holding the email (opens the mail app) and LinkedIn. Works on every page: any link ending in #contact opens it.
(() => {
  const EMAIL = 'oscar.s7325-26@hotmail.com';
  const LINKEDIN = 'https://www.linkedin.com/in/oscarnog/';
  const root = document.documentElement;
  const { gsap } = window;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const ES = root.lang === 'es';
  const L = ES
    ? { label: 'Hablemos', close: 'Cerrar', face: 'Retrato dibujado a mano de Oscar Noguera sonriendo' }
    : { label: "Let's talk", close: 'Close', face: 'Hand-drawn sketch portrait of Oscar Noguera smiling' };

  const talk = document.createElement('div');
  talk.className = 'talk';
  talk.id = 'lets-talk';
  talk.hidden = true;
  talk.setAttribute('role', 'dialog');
  talk.setAttribute('aria-modal', 'true');
  talk.setAttribute('aria-label', L.label);
  talk.innerHTML = `
    <button class="talk__close" type="button">${L.close}
      <svg width="13" height="13" viewBox="0 0 13 13" fill="none" aria-hidden="true"><path d="M.5.5l12 12M12.5.5l-12 12" stroke="#000" stroke-linecap="round"/></svg>
    </button>
    <div class="talk__card">
      <img class="talk__face" src="assets/img/oscar-portrait.webp" width="164" height="204" alt="${L.face}">
      <img class="talk__tail" src="assets/svg/talk-tail.svg" width="117" height="34" alt="">
      <div class="talk__bubble">
        <img class="talk__bubble-bg" src="assets/svg/talk-bubble.svg" width="332" height="110" alt="">
        <ul class="talk__links">
          <li><a href="mailto:${EMAIL}">
            <span class="talk__ic" aria-hidden="true"><img src="assets/svg/talk-mail.svg" width="24" height="22" alt=""></span>
            <span>${EMAIL}</span></a></li>
          <li><a href="${LINKEDIN}" target="_blank" rel="noopener">
            <span class="talk__ic" aria-hidden="true"><img src="assets/svg/talk-linkedin.svg" width="14" height="29" alt=""></span>
            <span>LinkedIn</span></a></li>
        </ul>
      </div>
    </div>`;
  document.body.appendChild(talk);

  const close = talk.querySelector('.talk__close');
  const face = talk.querySelector('.talk__face');
  const tail = talk.querySelector('.talk__tail');
  const bubble = talk.querySelector('.talk__bubble');
  const links = talk.querySelectorAll('.talk__links li');
  let opener = null;
  let tl = null;
  let closing = null;

  // opacity (not autoAlpha) on everything that holds a link, so keyboard focus can land on it straight away
  if (gsap && !reduced) {
    // Snappy, with overshoot: things land with some punch
    tl = gsap.timeline({ paused: true })
      // a white circle grows from the centre until it covers the whole screen (72% = half the diagonal)
      .fromTo(talk, { clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(72% at 50% 50%)', duration: 0.7, ease: 'power2.inOut' })
      .addLabel('content', '-=0.05')                    // portrait and bubble come in together
      .fromTo(face, { autoAlpha: 0, scale: 0.4, rotation: -12 }, { autoAlpha: 1, scale: 1, rotation: 0, duration: 0.55, ease: 'back.out(2.6)' }, 'content')
      .fromTo(tail, { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: 0.18, ease: 'power2.in' }, 'content')   // shot out from the face
      .fromTo(bubble, { opacity: 0, scale: 0, rotation: -6 }, { opacity: 1, scale: 1, rotation: 0, duration: 0.45, ease: 'power3.out', transformOrigin: '0% 100%' }, 'content')
      .fromTo(links, { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 0.4, ease: 'power3.out', stagger: 0.07 }, 'content+=0.1')
      .fromTo(close, { opacity: 0 }, { opacity: 1, duration: 0.3 }, 0.15);
    tl.timeScale(2);                                   // whole entrance in ~0.7s, same choreography
  }

  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); hide(); return; }
    if (e.key !== 'Tab') return;                       // keep focus inside while open
    const items = [...talk.querySelectorAll('a, button')];
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  function show(trigger) {
    if (!talk.hidden && !closing) return;
    if (closing) { closing.kill(); closing = null; }
    opener = trigger || null;
    talk.hidden = false;
    root.style.overflow = 'hidden';                    // page behind can't scroll
    if (tl) tl.restart();
    document.addEventListener('keydown', onKey);
    talk.querySelector('.talk__links a').focus({ preventScroll: true });
    history.replaceState(null, '', '#contact');
  }
  function hide() {
    if (talk.hidden || closing) return;
    document.removeEventListener('keydown', onKey);
    root.style.overflow = '';
    // closing is quick: the circle closes over everything (the intro doesn't replay backwards)
    if (tl) {
      tl.pause();
      closing = gsap.to(talk, { clipPath: 'circle(0% at 50% 50%)', duration: 0.35, ease: 'power2.in', onComplete: () => { talk.hidden = true; closing = null; } });   // circle shrinks back to the centre
    } else talk.hidden = true;
    history.replaceState(null, '', location.pathname + location.search);
    if (opener) opener.focus({ preventScroll: true });
  }

  document.addEventListener('click', (e) => {
    const a = e.target instanceof Element && e.target.closest('a[href$="#contact"]');
    if (!a) return;
    e.preventDefault();
    show(a);
  });
  close.addEventListener('click', hide);
  // a click on the empty white area (anywhere outside the portrait and the bubble) closes it too
  talk.addEventListener('click', (e) => {
    if (!(e.target instanceof Element) || !e.target.closest('.talk__face, .talk__bubble')) hide();
  });

  // Opened from a link to …#contact (e.g. "Let's talk" on a page without JS) → open on arrival
  if (location.hash === '#contact') {
    (window.preloaderDone || Promise.resolve()).then(() => show());
  }
})();

// About me: same scroll-in as the case studies (title lines rise out of a mask, text fades up),
// and the photos slide up from below at different speeds (scroll parallax) and drift with the mouse for depth.
(() => {
  const about = document.querySelector('.about');
  const { gsap, ScrollTrigger, SplitText } = window;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!about || !gsap || !ScrollTrigger || reduced) return;
  gsap.registerPlugin(ScrollTrigger);

  const title = about.querySelector('.about__title');
  const texts = about.querySelectorAll('.about__bio p, .about__favs li');
  const photos = about.querySelectorAll('.about__photo');

  gsap.set(texts, { autoAlpha: 0, y: 24 });
  if (SplitText) gsap.set(title, { visibility: 'hidden' });

  // Title: line by line, like the case-study headings
  const revealTitle = () => {
    if (!SplitText) return;
    gsap.registerPlugin(SplitText);
    SplitText.create(title, {
      type: 'lines', mask: 'lines', linesClass: 'line', autoSplit: true,
      onSplit(self) {
        gsap.set(title, { visibility: 'visible' });
        return gsap.from(self.lines, {
          yPercent: 110, duration: 0.9, ease: 'power4.out', stagger: 0.12,
          scrollTrigger: { trigger: title, start: 'top 88%', once: true },
        });
      },
    });
  };
  (document.fonts ? document.fonts.ready : Promise.resolve()).then(revealTitle);

  ScrollTrigger.batch(texts, {
    start: 'top 92%',
    once: true,
    onEnter: (els) => gsap.to(els, { autoAlpha: 1, y: 0, duration: 0.7, ease: 'power2.out', stagger: 0.08 }),
  });

  // Photos: tied to scroll. Each starts lower and travels at its own speed, so they arrive one after
  // another (slow ones first) and keep drifting apart a little as the section scrolls past — parallax depth.
  const SPEEDS = [0.55, 1.15, 0.8, 1.45, 1.0];        // per photo, in DOM order; higher = further away below, moves faster
  photos.forEach((photo, i) => {
    const k = SPEEDS[i] ?? 1;
    gsap.timeline({
      scrollTrigger: { trigger: about.querySelector('.about__photos'), start: 'top bottom', end: 'bottom top', scrub: 0.8 },
    })
      .fromTo(photo, { y: 320 * k }, { y: 0, ease: 'power2.out', duration: 1 })   // slides in from below
      .to(photo, { y: -70 * k, ease: 'none', duration: 1 });                        // keeps drifting at its own pace
  });

  // Mouse depth: each photo shifts in its own direction and amount as the pointer moves across the screen
  const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (canHover) {
    const DRIFT = [ [16, 10], [-26, 14], [12, -18], [-18, -12], [30, 20] ];   // max px [x, y] at the screen edge
    const movers = [...photos].map((photo, i) => ({
      photo,
      d: DRIFT[i] || [15, 15],
      x: gsap.quickTo(photo, 'x', { duration: 0.9, ease: 'power3.out' }),
      // y belongs to the scroll parallax, so the mouse uses yPercent (it adds on top)
      yp: gsap.quickTo(photo, 'yPercent', { duration: 0.9, ease: 'power3.out' }),
    }));
    let onScreen = false;
    ScrollTrigger.create({ trigger: about, start: 'top bottom', end: 'bottom top', onToggle: (self) => { onScreen = self.isActive; } });
    window.addEventListener('pointermove', (e) => {
      if (!onScreen || e.pointerType !== 'mouse') return;
      const rx = e.clientX / window.innerWidth - 0.5;    // -0.5 … 0.5
      const ry = e.clientY / window.innerHeight - 0.5;
      movers.forEach((m) => {
        m.x(rx * 2 * m.d[0]);
        m.yp((ry * 2 * m.d[1]) / (m.photo.offsetHeight || 300) * 100);
      });
    }, { passive: true });
  }

  setTimeout(() => {                                  // safety net: never leave the section hidden
    if (gsap.getProperty(title, 'visibility') === 'hidden') gsap.set(title, { visibility: 'visible' });
  }, 9000);
})();

// Home navbar: slides up out of the window while scrolling down, back in when scrolling up.
// Away from the top it becomes a frosted pill (switched while it's hidden, so nothing visibly jumps).
(() => {
  const nav = document.querySelector('html:not(.page-case) .nav');
  if (!nav) return;
  const TOP_ZONE = 80;            // near the top: always visible, no pill (as in Figma)
  const THRESHOLD = 6;            // ignore tiny trackpad jitters
  let lastY = window.scrollY;
  let ticking = false;
  const update = () => {
    ticking = false;
    const y = window.scrollY;
    if (y < TOP_ZONE) {
      nav.classList.remove('is-hidden', 'is-floating');
    } else if (y > lastY + THRESHOLD) {
      nav.classList.add('is-hidden');
      nav.classList.add('is-floating');
    } else if (y < lastY - THRESHOLD) {
      nav.classList.add('is-floating');
      nav.classList.remove('is-hidden');
    } else return;
    lastY = y;
  };
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  nav.addEventListener('focusin', () => nav.classList.remove('is-hidden'));
  if (window.scrollY >= TOP_ZONE) nav.classList.add('is-floating');   // page opened scrolled (e.g. #about)
})();

// Sketchbook: tiles with several drawings cross-fade to the next one every few seconds (each tile on its own
// rhythm, only while on screen); tiles fade up as they scroll in.
(() => {
  const grid = document.querySelector('.sk-grid');
  if (!grid) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const { gsap, ScrollTrigger } = window;

  if (gsap && ScrollTrigger && !reduced) {
    gsap.registerPlugin(ScrollTrigger);
    const tiles = grid.querySelectorAll('.sk-tile');
    gsap.set(tiles, { autoAlpha: 0, y: 40 });
    ScrollTrigger.batch(tiles, {
      start: 'top 92%',
      once: true,
      onEnter: (els) => gsap.to(els, { autoAlpha: 1, y: 0, duration: 0.8, ease: 'power3.out', stagger: 0.08 }),
    });
    const title = document.querySelector('.sk__title');
    if (title) gsap.from(title, { autoAlpha: 0, y: 30, duration: 0.8, ease: 'power3.out', delay: 0.1 });
  }

  if (reduced) return;
  grid.querySelectorAll('.sk-tile--rotate').forEach((tile, i) => {
    const imgs = [...tile.querySelectorAll('.sk-img')];
    let current = 0, timer = null;
    const period = 3800 + (i % 4) * 900;            // 3.8s, 4.7s, 5.6s, 6.5s… so they never change all at once
    const next = () => {
      imgs[current].classList.remove('is-active');
      current = (current + 1) % imgs.length;
      imgs[current].classList.add('is-active');
    };
    const start = () => { if (!timer) timer = setTimeout(function tick() { next(); timer = setTimeout(tick, period); }, period * 0.5 + i * 400); };
    const stop = () => { clearTimeout(timer); timer = null; };
    new IntersectionObserver(([e]) => (e.isIntersecting ? start() : stop())).observe(tile);
  });
})();

// Page transition fallback for browsers without cross-page View Transitions: fade/slide the page out,
// then navigate. (Browsers with support do it natively, see styles.css.)
(() => {
  const root = document.documentElement;
  if (!root.classList.contains('no-vt') || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target instanceof Element && e.target.closest('a[href]');
    if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search)) return;   // same page / external
    e.preventDefault();
    root.classList.add('is-leaving');
    setTimeout(() => { location.href = url.href; }, 280);
  });
  window.addEventListener('pageshow', (e) => { if (e.persisted) root.classList.remove('is-leaving'); });   // back from the bfcache
})();
