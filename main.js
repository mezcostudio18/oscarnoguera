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
  const ready = () => root.classList.add('hero-ready');   // the sketch layer behind the hero may appear now
  if (!title || !root.classList.contains('js-reveal')) return;

  const { gsap, SplitText } = window;
  if (!gsap || !SplitText) { show(); ready(); return; }   // CDN failed → just show the text
  gsap.registerPlugin(SplitText);

  // Leaving the hero (scroll down, while Nequi snaps up): reverse of the intro.
  // Scrolling back to the top plays the intro again.
  let exitTl = null, introTl = null, heroLines = [];
  const buildExit = (lines) => {
    heroLines = lines;
    const fades = document.querySelectorAll('.hero__portrait, .hero__hello, .hero__note, .hero__bottom');
    const progress = exitTl ? exitTl.progress() : 0;
    if (exitTl) exitTl.kill();
    // Lines rise up out of their masks (top line first), as the page moves up,
    // then the portrait / greeting / note fade out.
    // Explicit start values (fromTo): reversing always lands on the fully visible hero,
    // even when the page was opened already scrolled down (e.g. back from a case study).
    exitTl = gsap.timeline({ paused: true })
      .fromTo(lines, { y: 0 }, { y: -100, duration: 0.6, ease: 'power3.in', stagger: { each: 0.08, from: 'start' }, immediateRender: false }, 0)
      .fromTo(fades, { autoAlpha: 1 }, { autoAlpha: 0, duration: 0.3, ease: 'power1.in', immediateRender: false }, '-=0.3');
    if (progress) exitTl.progress(progress);
  };

  const { ScrollTrigger } = window;
  if (ScrollTrigger) {
    gsap.registerPlugin(ScrollTrigger);
    const RETURN_AT = 0.5;   // 0 = at the very top, 1 = as soon as Nequi moves
    // Scroll position where Nequi sits centred (kept up to date on resize)
    const nequiCentred = ScrollTrigger.create({ trigger: '[data-case]', start: 'center center' });
    // The hero is taller than the window (styles.css), so it can be scrolled a little before it leaves:
    // the exit starts once ~85% of that free stretch has been scrolled.
    const heroEl = document.querySelector('.hero');
    const exitAt = () => Math.max(5, ((heroEl ? heroEl.offsetHeight : 0) - window.innerHeight) * 0.85);
    const returnAt = () => Math.max(exitAt(), nequiCentred.start * RETURN_AT);
    ScrollTrigger.create({
      start: 0,
      end: 'max',
      onUpdate: (self) => {
        if (!exitTl) return;
        const y = self.scroll();
        // going down and leaving the top → hero exits
        if (self.direction > 0 && y > exitAt()) {
          if (introTl && introTl.progress() < 1) introTl.progress(1);   // don't let the intro fight the exit (incl. its start delay)
          exitTl.timeScale(1).play();
        }
        // going up: bring the hero back once the snap is halfway to the top
        // (early enough that the screen isn't left empty, late enough to see it come in)
        else if (self.direction < 0 && y < returnAt()) exitTl.timeScale(1.2).reverse();
      },
    });
    // Safety net, decided by position rather than scroll direction. Opening the Home with a hash
    // (e.g. index.html#work from a case study) jumps the page after the intro has started, and the
    // hero could stay in its "exited" state at the top. Whenever scrolling stops near the top,
    // make sure the hero is fully visible; when it stops further down, make sure it has exited.
    const sync = () => {
      if (!exitTl) return;
      const y = window.scrollY;
      if (y <= exitAt()) {
        if (exitTl.progress() > 0) exitTl.timeScale(1.2).reverse();
        else if (!(introTl && introTl.isActive())) {
          gsap.set(heroLines, { y: 0 });
          gsap.set('.hero__portrait, .hero__hello, .hero__note, .hero__bottom', { autoAlpha: 1 });
        }
      } else if (y >= returnAt() && exitTl.progress() < 1 && !(exitTl.isActive() && !exitTl.reversed())) {
        if (introTl) introTl.progress(1);
        exitTl.progress(1);
      }
    };
    ScrollTrigger.addEventListener('scrollEnd', sync);
    window.addEventListener('load', () => setTimeout(sync, 150));
    window.addEventListener('pageshow', (e) => { if (e.persisted) setTimeout(sync, 50); });
    window.addEventListener('hashchange', () => setTimeout(sync, 50));
    window.heroSync = sync;
  }

  const run = () => {
    const roleLine = title.querySelector('.hero__role-text');
    const intro = document.querySelectorAll('.hero__portrait, .hero__hello, .hero__bottom');

    SplitText.create('.hero__tagline', {
      type: 'lines',
      mask: 'lines',
      tag: 'span',
      linesClass: 'line',
      autoSplit: true,                 // re-splits on resize/font load, keeps progress
      onSplit(self) {
        const lines = [roleLine, ...self.lines];
        // 1) portrait + "Hey! I'm Oscar Noguera" fade in, 2) headline rises line by line
        const tl = gsap.timeline({ delay: 0.1, onComplete: ready })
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
        if (scrolled) ready();
        introTl = scrolled ? null : tl;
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
    .catch(() => { show(); ready(); });
  setTimeout(() => { show(); ready(); }, 9000);              // safety net: never leave the headline hidden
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

// Hero doodles: absolute positions per breakpoint and per language, stored in the page
// (<script class="hero__doodle-data">). A breakpoint without its own positions borrows the "xl" ones, squeezed
// horizontally to the hero's width.
// Editor: open index.html?edit → pick a breakpoint, drag the doodles, "Copy positions" and send the result.
const HERO_BPS = [
  { k: 'xl', min: 1440, w: 1536, label: '≥ 1440' },
  { k: 'l',  min: 1280, w: 1280, label: '1280–1439' },
  { k: 'm',  min: 0,    w: 1024, label: '1024–1279' },   // below 1024 the layer is hidden (styles.css)
];
(() => {
  const layer = document.querySelector('.hero__reveal');
  if (!layer) return;
  const lang = document.documentElement.lang;
  const params = new URLSearchParams(location.search);
  const editor = params.has('edit');
  const frame = params.has('edit-frame');
  const doodles = [...layer.querySelectorAll('.hero__doodle')];
  let data = {};
  try { data = JSON.parse((layer.querySelector('.hero__doodle-data') || {}).textContent || '{}'); } catch (e) { data = {}; }
  const bpOf = (w) => HERO_BPS.find((b) => w >= b.min).k;
  const storeKey = (bp) => `heroDoodles3-${lang}-${bp}`;
  const fromStore = (bp) => { try { return JSON.parse(localStorage.getItem(storeKey(bp)) || 'null'); } catch (e) { return null; } };

  const positionsFor = (bp) => {
    if (frame) { const s = fromStore(bp); if (s) return s; }
    if (data[bp]) return data[bp];
    const xl = data.xl || {};
    const k = Math.min(1, layer.clientWidth / 1536);
    return Object.fromEntries(Object.entries(xl).map(([id, [x, y]]) => [id, [Math.round(x * k), y]]));
  };
  let bp = bpOf(window.innerWidth);
  // Doodles that follow the layout (class hero__auto), on every breakpoint:
  //  · the big arrow starts at the end of the grey sentence's first line, the bolt sits just above it
  //  · "sketch-book freak" + its arrow: the arrow starts right after "Product Designer"
  //  · "bilingual" + its arrow: the arrow's tip points at the EN / ES toggle
  //  · "Claude helps me code": above the tool logos, halfway between the headline and the bottom of the hero
  const byId = (id) => layer.querySelector(`.hero__doodle[data-id="${id}"]`);
  const role = document.querySelector('.hero__role');
  const title = document.querySelector('.hero__title');
  const tools = document.querySelector('.hero__tools');
  const toggle = document.querySelector('.topbar .lang-toggle');
  const bar = document.querySelector('.topbar');
  const es = lang === 'es';
  const set = (el, x, y, w) => { if (!el) return; el.style.left = Math.round(x) + 'px'; el.style.top = Math.round(y) + 'px'; if (w) el.style.width = Math.round(w) + 'px'; };
  const placeAuto = () => {
    const L = layer.getBoundingClientRect();
    const rel = (r) => ({ left: r.left - L.left, right: r.right - L.left, top: r.top - L.top, bottom: r.bottom - L.top, width: r.width, height: r.height });
    // end of the first line of the grey sentence (ignoring the lines' intro / exit slide)
    let start = null;
    const tagline = document.querySelector('.hero__tagline');
    const firstLine = tagline && tagline.querySelector('.line');
    if (firstLine) {
      const r = firstLine.getBoundingClientRect();
      const ty = new DOMMatrixReadOnly(getComputedStyle(firstLine).transform).m42;
      // the line box can be wider than its text: measure the text itself
      const range = document.createRange(); range.selectNodeContents(firstLine);
      const rects = [...range.getClientRects()].filter((x) => x.width > 0);
      const right = rects.length ? Math.max(...rects.map((x) => x.right)) : r.right;
      start = { x: right - L.left, y: r.top - ty - L.top + r.height * 0.5, top: r.top - ty - L.top };
    }
    // sketch-book note: arrow (img 94×55, starts at 5.8,48.2) right after "Product Designer"
    if (role) {
      const r = rel(role.getBoundingClientRect());
      const ax = r.right + 10 - 5.8, ay = r.top + r.height * 0.62 - 48.2;
      set(byId('arrow-small'), ax, ay);
      set(byId('note'), ax + 23, ay - 66);
    }
    // bilingual: arrow (img 59×69, tip at 34.3,6.8) points up at the language toggle, as it sits at the top
    if (toggle && bar) {
      const t = toggle.getBoundingClientRect(), br = bar.getBoundingClientRect();
      const top = (parseFloat(getComputedStyle(bar).top) || 0) + (t.top - br.top) - (L.top + window.scrollY);
      const barBottom = (parseFloat(getComputedStyle(bar).top) || 0) + br.height - (L.top + window.scrollY);
      const tipX = t.left - L.left + t.width / 2, tipY = Math.max(top + t.height, barBottom) + 6;   // just under the navbar pill
      const ax = tipX - 34.3, ay = tipY - 6.8;
      set(byId('arrow-curve'), ax, ay);
      set(byId('bilingual'), ax + (es ? -10 : -24), ay + (es ? 74 : 72));
    }
    // Claude note: centred over the tool logos, halfway between the headline and the bottom of the hero
    const claude = byId('claude');
    if (claude && title && tools) {
      const tt = rel(title.getBoundingClientRect()), to = rel(tools.getBoundingClientRect());
      const midY = (tt.bottom + L.height) / 2;
      const y = Math.min(midY - claude.offsetHeight / 2, to.top - 48 - claude.offsetHeight);   // keep clear of the logos
      set(claude, to.left + to.width / 2 - claude.offsetWidth / 2, y);
    }
    // lightning bolt: just above the end of that line, clear of the arrow that leaves it to the right
    const bolt = byId('bolt');
    if (bolt && start) set(bolt, start.x - 14 - bolt.offsetWidth, start.top - 10 - bolt.offsetHeight);
    // big arrow: starts right after the first line and lands just above the Claude note
    // (img 310 wide: the line starts at 113,27 and the tip is at 166,298; it's turned and scaled to fit)
    const big = byId('arrow-big');
    if (big && start && claude) {
      const sx = start.x + 14, sy = start.y;
      const ex = parseFloat(claude.style.left) + claude.offsetWidth / 2, ey = parseFloat(claude.style.top) - 24;
      const v0x = 166 - 113, v0y = 298 - 27;
      const s = Math.max(0.35, Math.min(1.4, Math.hypot(ex - sx, ey - sy) / Math.hypot(v0x, v0y)));
      const rot = Math.atan2(ey - sy, ex - sx) - Math.atan2(v0y, v0x);
      big.style.width = '310px';
      big.style.transformOrigin = '113px 27px';
      big.style.transform = `rotate(${rot}rad) scale(${s})`;
      set(big, sx - 113, sy - 27);
    }
  };
  const placeRing = placeAuto;
  const apply = () => {
    const pos = positionsFor(bp);
    doodles.forEach((d) => { if (d.classList.contains('hero__auto')) return; const p = pos[d.dataset.id]; if (p) { d.style.left = p[0] + 'px'; d.style.top = p[1] + 'px'; } });
    placeAuto();
  };
  apply();
  window.addEventListener('resize', () => { const n = bpOf(window.innerWidth); if (n !== bp || !data[n]) { bp = n; apply(); } placeRing(); });
  window.addEventListener('load', placeRing);
  if (document.fonts) document.fonts.ready.then(() => setTimeout(placeRing, 50));
  if (window.ResizeObserver && title) new ResizeObserver(placeRing).observe(title);
  if (window.MutationObserver && title) {             // the headline is re-split (fonts, resize): re-place right after
    let t = 0;
    new MutationObserver(() => { cancelAnimationFrame(t); t = requestAnimationFrame(placeRing); }).observe(title, { childList: true, subtree: true });
  }
  setTimeout(placeRing, 2500);                          // after the headline's intro

  const T = es
    ? { hint: 'Breakpoint:', copy: 'Copiar posiciones', done: '¡Copiado!', reset: 'Restablecer este', drag: 'Arrastra las ilustraciones' }
    : { hint: 'Breakpoint:', copy: 'Copy positions', done: 'Copied!', reset: 'Reset this one', drag: 'Drag the doodles' };

  // ---- Inside the editor's frame: drag, save per breakpoint, report to the editor ----
  if (frame) {
    document.documentElement.classList.add('doodle-edit');
    const movable = doodles.filter((d) => !d.classList.contains('hero__auto'));
    const current = () => Object.fromEntries(movable.map((d) => [d.dataset.id, [Math.round(parseFloat(d.style.left)), Math.round(parseFloat(d.style.top))]]));
    const report = () => parent.postMessage({ type: 'hero-doodles', lang, bp, positions: current() }, '*');
    const save = () => { try { localStorage.setItem(storeKey(bp), JSON.stringify(current())); } catch (e) { /* ignore */ } report(); };
    movable.forEach((d) => {
      d.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        d.setPointerCapture(e.pointerId);
        d.classList.add('is-dragging');
        const sx = e.clientX, sy = e.clientY, ox = parseFloat(d.style.left), oy = parseFloat(d.style.top);
        const move = (ev) => { d.style.left = Math.round(ox + ev.clientX - sx) + 'px'; d.style.top = Math.round(oy + ev.clientY - sy) + 'px'; };
        const up = () => { d.classList.remove('is-dragging'); d.removeEventListener('pointermove', move); d.removeEventListener('pointerup', up); save(); };
        d.addEventListener('pointermove', move);
        d.addEventListener('pointerup', up);
      });
    });
    window.addEventListener('message', (e) => {
      if (e.data && e.data.type === 'hero-doodles-reset') { try { localStorage.removeItem(storeKey(bp)); } catch (err) { /* ignore */ } location.reload(); }
    });
    window.addEventListener('load', report);
    report();
    return;
  }
  if (!editor) return;

  // ---- The editor: the page shown at each breakpoint's width in a frame ----
  document.documentElement.classList.add('doodle-editor');
  const collected = {};
  HERO_BPS.forEach((b) => { const s = fromStore(b.k); if (s) collected[b.k] = s; });
  const ui = document.createElement('div');
  ui.className = 'doodle-editor';
  ui.innerHTML = `
    <div class="doodle-editor__bar">
      <span>${T.hint}</span>
      ${HERO_BPS.map((b) => `<button type="button" data-bp="${b.k}">${b.k.toUpperCase()} <small>${b.label}</small></button>`).join('')}
      <span class="doodle-editor__sep"></span>
      <span class="doodle-editor__hint">${T.drag}</span>
      <button type="button" data-copy>${T.copy}</button>
      <button type="button" data-reset>${T.reset}</button>
    </div>
    <div class="doodle-editor__stage"><iframe title="Hero"></iframe></div>`;
  document.body.appendChild(ui);
  const iframe = ui.querySelector('iframe');
  const stage = ui.querySelector('.doodle-editor__stage');
  let active = bpOf(window.innerWidth);
  const show = (k) => {
    active = k;
    const b = HERO_BPS.find((x) => x.k === k);
    ui.querySelectorAll('[data-bp]').forEach((el) => el.classList.toggle('is-active', el.dataset.bp === k));
    const h = stage.clientHeight - 24;
    const scale = Math.min(1, (stage.clientWidth - 24) / b.w);
    iframe.style.width = b.w + 'px';
    iframe.style.height = Math.round(h / scale) + 'px';
    iframe.style.transform = `scale(${scale})`;
    iframe.src = location.pathname + '?edit-frame&bp=' + k;
  };
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (d && d.type === 'hero-doodles' && d.lang === lang) collected[d.bp] = d.positions;
  });
  ui.querySelectorAll('[data-bp]').forEach((el) => el.addEventListener('click', () => show(el.dataset.bp)));
  ui.querySelector('[data-copy]').addEventListener('click', async (e) => {
    const text = JSON.stringify(collected);
    try { await navigator.clipboard.writeText(text); e.target.textContent = T.done; }
    catch (err) { window.prompt(T.copy, text); }
    setTimeout(() => { e.target.textContent = T.copy; }, 1500);
  });
  ui.querySelector('[data-reset]').addEventListener('click', () => {
    delete collected[active];
    try { localStorage.removeItem(storeKey(active)); } catch (err) { /* ignore */ }
    iframe.contentWindow.postMessage({ type: 'hero-doodles-reset' }, '*');
  });
  show(active);
})();

// Hero: a layer of "fog" (the page colour) hides the sketchbook drawing. Moving the pointer stirs it open —
// the faster the pointer, the clearer the view; shaking it in one spot keeps a hole open — and the fog swirls
// back in when the pointer rests. A small fluid-like field: clearance + velocity, advected and slowly refilled.
(() => {
  const layer = document.querySelector('.hero__reveal');
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (!layer || !finePointer || /[?&]edit/.test(location.search)) return;
  const wide = window.matchMedia('(min-width: 1024px)');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Tuned in the demo: sensitivity 7, turbulence 2, refill 3, size 80
  const SENS = 7, TURB = 2, REFILL = 3, SIZE = 80;
  const S = 5;                                     // px per fog cell

  const cvs = document.createElement('canvas');
  cvs.className = 'hero__fog';
  layer.appendChild(cvs);
  layer.classList.add('has-fog');
  const ctx = cvs.getContext('2d');
  const small = document.createElement('canvas');
  const sctx = small.getContext('2d');
  let W = 0, H = 0, gw = 0, gh = 0, N = 0, f, f2, u, v, u2, v2, noise, img, rgb = [255, 255, 255];

  const setup = () => {
    W = layer.clientWidth; H = layer.clientHeight;
    if (!W || !H) return;
    gw = Math.ceil(W / S) + 2; gh = Math.ceil(H / S) + 2; N = gw * gh;
    f = new Float32Array(N); f2 = new Float32Array(N); u = new Float32Array(N); v = new Float32Array(N);
    u2 = new Float32Array(N); v2 = new Float32Array(N); noise = new Float32Array(N);
    for (let i = 0; i < N; i++) noise[i] = Math.random();
    for (let k = 0; k < 4; k++) {
      const n2 = noise.slice();
      for (let y = 1; y < gh - 1; y++) for (let x = 1; x < gw - 1; x++) { const i = y * gw + x; noise[i] = (n2[i] * 2 + n2[i - 1] + n2[i + 1] + n2[i - gw] + n2[i + gw]) / 6; }
    }
    small.width = gw; small.height = gh;
    img = sctx.createImageData(gw, gh);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cvs.width = Math.round(W * dpr); cvs.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const el of [document.body, document.documentElement]) {        // the fog is the page's own colour
      const c = (getComputedStyle(el).backgroundColor.match(/[\d.]+/g) || []).map(Number);
      if (c.length >= 3 && (c.length < 4 || c[3] > 0)) { rgb = c.slice(0, 3); break; }
    }
    render(0);
  };
  const sample = (a, x, y) => {
    x = Math.max(0, Math.min(gw - 1.001, x)); y = Math.max(0, Math.min(gh - 1.001, y));
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * gw + x0;
    return (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + gw] * (1 - fx) + a[i + gw + 1] * fx) * fy;
  };
  const stamp = (cx, cy, dx, dy, rate, cap) => {
    const R = SIZE / S, gx = cx / S + 1, gy = cy / S + 1;
    for (let y = Math.max(1, Math.floor(gy - R)); y < Math.min(gh - 1, gy + R); y++)
      for (let x = Math.max(1, Math.floor(gx - R)); x < Math.min(gw - 1, gx + R); x++) {
        const d = Math.hypot(x - gx, y - gy) / R; if (d >= 1) continue;
        const i = y * gw + x, fall = (1 - d * d) * (0.5 + noise[i]);
        const lim = cap * fall * 1.3;
        if (f[i] < lim) f[i] = Math.min(lim, f[i] + rate * fall);
        const sx = (x - gx) / R, sy = (y - gy) / R;
        u[i] += (dx * 0.05 + sx * rate * 6) * fall;
        v[i] += (dy * 0.05 + sy * rate * 6) * fall;
      }
  };
  const render = (t) => {
    const d = img.data, ox = Math.floor(t * 12) % gw;
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) {
      const i = y * gw + x, n = noise[y * gw + ((x + ox) % gw)], clear = Math.min(1, f[i]);
      const a = Math.max(0, Math.min(1, 1 - clear * 1.15 + (n - 0.5) * 0.35 * clear));
      const o = i * 4; d[o] = rgb[0]; d[o + 1] = rgb[1]; d[o + 2] = rgb[2]; d[o + 3] = Math.round(a * 255);
    }
    sctx.putImageData(img, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(small, -S, -S, gw * S, gh * S);
  };

  let t = 0, running = false, speed = 0, last = null, idle = 0;
  const step = () => {
    t += 0.016; speed *= 0.9;
    const turb = TURB * 0.06, back = 0.003 + 0.003 * REFILL;
    let busy = 0;
    for (let y = 1; y < gh - 1; y++) for (let x = 1; x < gw - 1; x++) {
      const i = y * gw + x, px = x * 0.11, py = y * 0.11;
      const dpsidy = Math.cos(px * 1.3 + t * 0.9) * Math.cos(py * 1.7 - t * 0.6) * -1.7 + Math.cos((px + py) * 0.8 + t * 1.4) * 0.8;
      const dpsidx = -Math.sin(px * 1.3 + t * 0.9) * Math.sin(py * 1.7 - t * 0.6) * 1.3 + Math.cos((px + py) * 0.8 + t * 1.4) * 0.8;
      const swirl = turb * (0.3 + Math.min(1, f[i]) * 1.6);
      u[i] = u[i] * 0.93 + dpsidy * swirl * 0.25;
      v[i] = v[i] * 0.93 - dpsidx * swirl * 0.25;
    }
    for (let y = 1; y < gh - 1; y++) for (let x = 1; x < gw - 1; x++) {
      const i = y * gw + x, bx = x - u[i], by = y - v[i];
      u2[i] = sample(u, bx, by); v2[i] = sample(v, bx, by);
      const adv = sample(f, bx, by), avg = (f[i - 1] + f[i + 1] + f[i - gw] + f[i + gw]) * 0.25;
      const val = Math.max(0, adv * 0.8 + avg * 0.2 - back * (0.5 + noise[i] * 1.1));
      f2[i] = val; if (val > busy) busy = val;
    }
    let s = f; f = f2; f2 = s; s = u; u = u2; u2 = s; s = v; v = v2; v2 = s;
    render(t);
    idle = busy < 0.002 && speed < 0.01 ? idle + 1 : 0;
    if (idle > 30) { running = false; f.fill(0); u.fill(0); v.fill(0); render(t); return; }   // all fog again: rest
    requestAnimationFrame(step);
  };
  const kick = () => { if (!running && N) { running = true; requestAnimationFrame(step); } };

  window.addEventListener('pointermove', (e) => {
    if ((e.pointerType !== 'mouse' && e.pointerType !== 'pen') || !wide.matches || !N) { last = null; return; }
    const b = layer.getBoundingClientRect();
    const x = e.clientX - b.left, y = e.clientY - b.top, now = performance.now();
    if (x < 0 || y < 0 || x > b.width || y > b.height) { last = null; return; }
    if (last) {
      const dt = Math.max(4, now - last.t), dx = x - last.x, dy = y - last.y, dist = Math.hypot(dx, dy);
      speed = speed * 0.6 + (dist / dt) * 0.4;
      const sp = Math.max(0, speed * SENS / 5 - 0.15);
      const cap = Math.min(1, sp / 1.6);
      const rate = Math.min(0.5, sp * sp * 0.06) * (dt / 16) * (reduced ? 0.6 : 1);
      if (rate > 0) {
        const steps = Math.max(1, Math.ceil(dist / 5));
        for (let k = 1; k <= steps; k++) stamp(last.x + dx * k / steps, last.y + dy * k / steps, dx / S, dy / S, rate / steps * 1.5, cap);
        kick();
      }
    }
    last = { x, y, t: now };
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { last = null; speed = 0; });

  let rt = 0;
  const resize = () => { cancelAnimationFrame(rt); rt = requestAnimationFrame(setup); };
  window.addEventListener('resize', resize);
  if (window.ResizeObserver) new ResizeObserver(resize).observe(layer);
  setup();
})();

// Project cards: each stat counts up fast from 0 to its value the first time it comes into view
// ("+55%", "~10", "4/5": only the first number counts, the rest of the text stays as it is).
(() => {
  const stats = [...document.querySelectorAll('.case__stats dt')];
  if (!stats.length || !('IntersectionObserver' in window)) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const DUR = 900;
  const ease = (p) => 1 - Math.pow(1 - p, 3);
  const items = stats.map((el) => {
    const text = el.textContent.trim();
    const m = text.match(/^(\D*)(\d+)(.*)$/);
    if (!m) return null;
    el.setAttribute('aria-label', text);              // screen readers get the final value straight away
    el.style.minWidth = el.getBoundingClientRect().width + 'px';   // no width jumps while counting
    const item = { el, pre: m[1], to: +m[2], post: m[3] };
    el.textContent = item.pre + '0' + item.post;
    return item;
  }).filter(Boolean);
  const run = (it) => {
    const t0 = performance.now();
    const tick = (t) => {
      const p = Math.min(1, (t - t0) / DUR);
      it.el.textContent = it.pre + Math.round(it.to * ease(p)) + it.post;
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      const it = items.find((x) => x.el === e.target);
      io.unobserve(e.target);
      if (it) setTimeout(() => run(it), 120 * [...it.el.closest('.case__stats').children].indexOf(it.el.parentElement));
    });
  }, { threshold: 0.6 });
  items.forEach((it) => io.observe(it.el));
})();

// Cursor: the normal system pointer, trailed by a 16px yellow ring whose centre eases after it.
(() => {
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  if (!finePointer) return;
  const ring = document.createElement('span');
  ring.className = 'cursor-ring';
  ring.setAttribute('aria-hidden', 'true');
  document.body.appendChild(ring);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let tx = 0, ty = 0, x = 0, y = 0, started = false, last = 0;
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    tx = e.clientX;
    ty = e.clientY;
    if (!started) { x = tx; y = ty; started = true; }
    ring.classList.add('is-visible');
  }, { passive: true });
  const hide = () => ring.classList.remove('is-visible');
  document.documentElement.addEventListener('pointerleave', hide);
  window.addEventListener('blur', hide);
  const loop = (t) => {
    const dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016;
    last = t;
    const k = reduced ? 1 : 1 - Math.exp(-dt * 6);    // ~0.25s lag
    x += (tx - x) * k;
    y += (ty - y) * k;
    ring.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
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
(() => {
  const bar = document.querySelector('html:not(.page-case) .topbar');
  if (!bar) return;
  const TOP_ZONE = 80;            // near the top: always visible
  const THRESHOLD = 6;            // ignore tiny trackpad jitters
  let lastY = window.scrollY;
  let ticking = false;
  const update = () => {
    ticking = false;
    const y = window.scrollY;
    if (y < TOP_ZONE) bar.classList.remove('is-hidden');
    else if (y > lastY + THRESHOLD) bar.classList.add('is-hidden');
    else if (y < lastY - THRESHOLD) bar.classList.remove('is-hidden');
    else return;
    lastY = y;
  };
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  bar.addEventListener('focusin', () => bar.classList.remove('is-hidden'));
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
    if (a.closest('.lang-toggle')) {       // language switch: fade only
      root.classList.add('is-lang');
      try { sessionStorage.setItem('vt-lang', '1'); } catch (err) { /* ignore */ }
    }
    root.classList.add('is-leaving');
    setTimeout(() => { location.href = url.href; }, 280);
  });
  window.addEventListener('pageshow', (e) => { if (e.persisted) root.classList.remove('is-leaving'); });   // back from the bfcache
})();

// Other projects: drag-to-scroll carousel + gallery pop-up (Figma 2727:161 / 2736:401)
(() => {
  const track = document.querySelector('.others__track');
  if (!track) return;
  const ES = document.documentElement.lang === 'es';
  const T = ES
    ? { close: 'Cerrar', prev: 'Imagen anterior', next: 'Imagen siguiente', of: 'de', thumb: 'Ver imagen' }
    : { close: 'Close', prev: 'Previous image', next: 'Next image', of: 'of', thumb: 'Show image' };

  // Images per project, in order. alt: [English, Spanish]
  const img = (key, n, en, es) => ({ src: `assets/others/${key}-${n}.webp`, thumb: `assets/others/${key}-${n}-t.webp`, alt: ES ? es : en });
  const PROJECTS = {
    orm: { title: 'OMR', items: [
      { video: 'assets/others/orm.mp4', poster: 'assets/others/orm-poster.webp',
        alt: ES ? 'Recorrido en video por el sitio web del Osservatorio Museale Regionale' : 'Video walkthrough of the Osservatorio Museale Regionale website' } ] },
    oiwc: { title: 'OIWC', items: [
      img('oiwc', 1, 'Poster of a woman welcoming with open arms under the OIWC logo', 'Afiche de una mujer dando la bienvenida con los brazos abiertos bajo el logo de OIWC'),
      img('oiwc', 2, 'OIWC street banners on a lamp post', 'Pendones de OIWC en un poste de la calle'),
      img('oiwc', 3, 'OIWC billboard reading "Join us in an exciting journey"', 'Valla de OIWC que dice "Join us in an exciting journey"'),
      img('oiwc', 4, 'OIWC staff ID badge on a lanyard', 'Carné de OIWC colgado de una cinta'),
      img('oiwc', 5, 'OIWC business cards', 'Tarjetas de presentación de OIWC'),
      img('oiwc', 6, 'Oslo International Welcome Center logo on red', 'Logo del Oslo International Welcome Center sobre rojo') ] },
    inga: { title: 'Inga de Aponte Coffee', items: [
      img('inga', 1, 'Inga de Aponte logo and brand mark', 'Logo y símbolo de Inga de Aponte'),
      img('inga', 2, 'Inga de Aponte coffee bags with ancestral patterns', 'Empaques de café Inga de Aponte con patrones ancestrales'),
      img('inga', 3, 'Inga de Aponte coffee packaging line-up', 'Línea de empaques de café Inga de Aponte'),
      img('inga', 4, 'Coffee cup with the Inga de Aponte mark on coffee beans', 'Vaso de café con el símbolo de Inga de Aponte sobre granos de café'),
      img('inga', 5, 'Inga de Aponte roll-up banner', 'Pendón de Inga de Aponte'),
      img('inga', 6, 'Inga de Aponte symbol embroidered on a traditional garment', 'Símbolo de Inga de Aponte bordado en una prenda tradicional') ] },
    sabe: { title: 'Sabe Soluciones', items: [
      img('sabe', 1, 'Sabe logo: transit procedure experts', 'Logo de Sabe: expertos en trámites de tránsito'),
      img('sabe', 2, 'Sabe ad with a smiling woman giving a thumbs up', 'Pieza de Sabe con una mujer sonriendo y el pulgar arriba'),
      img('sabe', 3, 'Sabe ad about traffic camera fines', 'Pieza de Sabe sobre fotomultas'),
      img('sabe', 4, 'Traffic officer next to the Sabe logo', 'Agente de tránsito junto al logo de Sabe'),
      img('sabe', 5, 'Sabe business cards', 'Tarjetas de presentación de Sabe'),
      img('sabe', 6, 'Car branded with the Sabe identity', 'Carro con la identidad de Sabe') ] },
    kutukuney: { title: 'Kutukuney Maku', items: [
      img('kutukuney', 1, 'Kutukuney Maku logo next to pancakes with honey', 'Logo de Kutukuney Maku junto a pancakes con miel'),
      img('kutukuney', 2, 'Kutukuney Maku honey jar: honey from the Sierra Nevada', 'Frasco de miel Kutukuney Maku: miel de la Sierra Nevada'),
      img('kutukuney', 3, 'Kutukuney Maku Instagram post and pattern', 'Publicación de Instagram y patrón de Kutukuney Maku') ] },
  };

  // --- marquee: duplicate the cards and let the list slide in a loop (styles.css) ---
  // With reduced motion it stays a normal horizontal list you can scroll / drag.
  const marquee = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (marquee) {
    [...track.children].forEach((li) => {
      const copy = li.cloneNode(true);
      copy.setAttribute('aria-hidden', 'true');
      copy.querySelectorAll('button, a').forEach((el) => el.setAttribute('tabindex', '-1'));
      track.appendChild(copy);
    });
    track.classList.add('is-marquee');

    // Drifts left on its own. While the mouse is over it, the pointer steers it:
    // right half → moves right, left half → moves left, faster towards the edges.
    const BASE = -45;          // px/s when idle (negative = to the left)
    const MAX = 160;           // px/s at the very edge while hovering
    let x = 0, v = BASE, target = BASE, half = 0, last = performance.now(), hovering = false;
    const measure = () => { half = track.scrollWidth / 2; };
    measure();
    window.addEventListener('resize', measure);
    track.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      hovering = true;
      const r = track.parentElement.getBoundingClientRect();
      const n = ((e.clientX - r.left) / r.width) * 2 - 1;          // -1 (left edge) … 1 (right edge)
      target = Math.abs(n) < 0.08 ? 0 : n * MAX;                  // small dead zone in the middle
    });
    track.addEventListener('pointerleave', () => { hovering = false; target = BASE; });

    // Drag (mouse or touch) and horizontal scroll gestures (trackpad / tilt wheel / shift + wheel)
    // move it by hand; after a drag it keeps the throw speed for a moment, then eases back.
    let dragging = false, dragMoved = false, startX = 0, startOff = 0, lastX = 0, lastT = 0, flick = 0;
    track.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      dragging = true; dragMoved = false;
      startX = lastX = e.clientX; startOff = x; lastT = performance.now(); flick = 0;
    });
    window.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      if (!dragMoved && Math.abs(dx) > 6) {
        dragMoved = true;
        track.classList.add('is-dragging');
        try { track.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      }
      if (!dragMoved) return;
      x = startOff + dx;
      const now = performance.now();
      if (now > lastT) flick = (e.clientX - lastX) / ((now - lastT) / 1000);
      lastX = e.clientX; lastT = now;
    });
    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      track.classList.remove('is-dragging');
      if (dragMoved) v = Math.max(-1500, Math.min(1500, flick));   // keep the throw, then ease back
    };
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
    // a drag must not open the gallery
    track.addEventListener('click', (e) => { if (dragMoved) { e.preventDefault(); e.stopPropagation(); dragMoved = false; } }, true);
    track.addEventListener('wheel', (e) => {
      const dx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : (e.shiftKey ? e.deltaY : 0);
      if (!dx) return;                                             // vertical scrolling stays with the page
      e.preventDefault();
      x -= dx * (e.deltaMode === 1 ? 16 : 1);
      v = 0;                                                       // pick up speed again smoothly afterwards
    }, { passive: false });

    const wrap = () => {
      if (!half) return;
      while (x <= -half) { x += half; startOff += half; }
      while (x > 0) { x -= half; startOff -= half; }
    };
    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!dragging) {
        const paused = track.matches(':focus-within') || document.documentElement.classList.contains('gallery-open');
        const goal = paused ? 0 : (hovering ? target : BASE);
        v += (goal - v) * Math.min(1, dt * 4);                     // ease towards the wanted speed
        x += v * dt;
      }
      wrap();
      if (half) track.style.transform = `translate3d(${x}px, 0, 0)`;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  // --- drag to scroll with the mouse (touch scrolls natively) ---
  let down = false, moved = false, startX = 0, startLeft = 0;
  track.addEventListener('pointerdown', (e) => {
    if (marquee || e.pointerType !== 'mouse' || e.button !== 0) return;
    down = true; moved = false; startX = e.clientX; startLeft = track.scrollLeft;
  });
  window.addEventListener('pointermove', (e) => {
    if (!down) return;
    const dx = e.clientX - startX;
    if (!moved && Math.abs(dx) > 5) { moved = true; track.classList.add('is-dragging'); }
    if (moved) track.scrollLeft = startLeft - dx;
  });
  const endDrag = () => {
    if (!down) return;
    down = false;
    if (moved) {
      // re-enable snapping and settle on the nearest card
      const cards = [...track.children];
      const pad = parseFloat(getComputedStyle(track).paddingLeft) || 0;
      const target = cards.reduce((best, c) => (Math.abs(c.offsetLeft - pad - track.scrollLeft) < Math.abs(best.offsetLeft - pad - track.scrollLeft) ? c : best), cards[0]);
      track.classList.remove('is-dragging');
      track.scrollTo({ left: target.offsetLeft - pad, behavior: 'smooth' });
    }
  };
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);
  track.addEventListener('click', (e) => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);

  // --- gallery pop-up ---
  const arrow = (d) => `<svg width="16" height="27" viewBox="0 0 16 27" fill="none" aria-hidden="true"><path d="${d}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const g = document.createElement('div');
  g.className = 'gallery';
  g.hidden = true;
  g.setAttribute('role', 'dialog');
  g.setAttribute('aria-modal', 'true');
  g.tabIndex = -1;
  g.innerHTML = `
    <button class="gallery__close" type="button">${T.close}<svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M1 1l10 10M11 1L1 11" stroke="currentColor" stroke-linecap="round"/></svg></button>
    <div class="gallery__stage">
      <div class="gallery__media" aria-live="polite"></div>
    </div>
    <div class="gallery__bar">
      <button class="gallery__nav gallery__nav--prev" type="button" aria-label="${T.prev}">${arrow('M15 1L1 13.5 15 26')}</button>
      <ul class="gallery__thumbs" role="list"></ul>
      <button class="gallery__nav gallery__nav--next" type="button" aria-label="${T.next}">${arrow('M1 1l14 12.5L1 26')}</button>
    </div>`;
  document.body.appendChild(g);
  const media = g.querySelector('.gallery__media');
  const thumbs = g.querySelector('.gallery__thumbs');
  const prev = g.querySelector('.gallery__nav--prev');
  const next = g.querySelector('.gallery__nav--next');
  const close = g.querySelector('.gallery__close');
  const bar = g.querySelector('.gallery__bar');   // arrows fixed at both sides of the thumbnails (Figma 2736:401)
  let items = [], idx = 0, opener = null;

  const show = (i) => {
    idx = (i + items.length) % items.length;
    const it = items[idx];
    media.innerHTML = '';
    if (it.video) {
      const v = document.createElement('video');
      Object.assign(v, { src: it.video, poster: it.poster, controls: true, muted: true, autoplay: true, loop: true, playsInline: true });
      v.setAttribute('aria-label', it.alt);
      media.appendChild(v);
    } else {
      const im = new Image();
      im.alt = it.alt; im.decoding = 'async';
      im.src = it.src;
      media.appendChild(im);
      // warm up the neighbours
      [items[(idx + 1) % items.length], items[(idx - 1 + items.length) % items.length]].forEach((n) => { if (n && n.src) new Image().src = n.src; });
    }
    thumbs.querySelectorAll('.gallery__thumb').forEach((b, j) => b.setAttribute('aria-current', j === idx ? 'true' : 'false'));
  };

  const open = (key, btn, keyboard) => {
    const p = PROJECTS[key];
    if (!p) return;
    items = p.items; opener = btn;
    g.setAttribute('aria-label', p.title);
    const many = items.length > 1;
    bar.hidden = !many;
    thumbs.innerHTML = many ? items.map((it, j) => `<li><button class="gallery__thumb" type="button" data-i="${j}" aria-label="${T.thumb} ${j + 1} ${T.of} ${items.length}"><img src="${it.thumb}" alt="" loading="lazy"></button></li>`).join('') : '';
    show(0);
    g.hidden = false;
    document.documentElement.classList.add('gallery-open');
    requestAnimationFrame(() => g.classList.add('is-open'));
    (keyboard ? close : g).focus({ preventScroll: true });
  };
  const shut = () => {
    if (g.hidden) return;
    g.classList.remove('is-open');
    document.documentElement.classList.remove('gallery-open');
    const v = media.querySelector('video'); if (v) v.pause();
    setTimeout(() => { g.hidden = true; media.innerHTML = ''; }, 300);
    if (opener) opener.focus({ preventScroll: true });
  };

  track.addEventListener('click', (e) => {
    const btn = e.target instanceof Element && e.target.closest('.other__card');
    if (btn) open(btn.dataset.project, btn, e.detail === 0);
  });
  prev.addEventListener('click', () => show(idx - 1));
  next.addEventListener('click', () => show(idx + 1));
  thumbs.addEventListener('click', (e) => { const b = e.target instanceof Element && e.target.closest('.gallery__thumb'); if (b) show(+b.dataset.i); });
  close.addEventListener('click', shut);
  // click on the empty dark area closes, like "Let's talk"
  g.addEventListener('click', (e) => { if (e.target === g || e.target === media || e.target.classList.contains('gallery__stage')) shut(); });
  document.addEventListener('keydown', (e) => {
    if (g.hidden) return;
    if (e.key === 'Escape') shut();
    else if (e.key === 'ArrowRight' && items.length > 1) show(idx + 1);
    else if (e.key === 'ArrowLeft' && items.length > 1) show(idx - 1);
    else if (e.key === 'Tab') {   // keep focus inside the dialog
      const f = [...g.querySelectorAll('button, video')].filter((el) => el.offsetParent !== null && getComputedStyle(el).visibility !== 'hidden');
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });
  // swipe on touch
  let sx = null;
  media.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
  media.addEventListener('touchend', (e) => {
    if (sx === null || items.length < 2) return;
    const dx = e.changedTouches[0].clientX - sx; sx = null;
    if (Math.abs(dx) > 40) show(idx + (dx < 0 ? 1 : -1));
  });
})();
