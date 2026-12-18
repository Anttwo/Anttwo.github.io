/* =========================================================
   v7-riso.js — the page-specific parts of the riso pages
   (index.html, the Riso · Teal page; riso-pink.html, its pink version, kept locally).
   Runs after ls-core.js (module scripts run in order), so the
   viewers already exist on their canvases (canvas._lsViewer).

   1. Hero: one point cloud in a single ink (data-mode="manual"),
      a slow camera sway with a little pointer parallax.
   2. The stock switch, where the page has one (always dark at first,
      paper if chosen, for this tab only: sessionStorage). The
      hero passes' inks follow the stock.
   3. Small readouts (flow time, toy samples).
   Images (photos, renders, the gallery's 3D view) keep their colours.
   ========================================================= */

const STATIC = /[?&]static\b/.test(location.search);
const REDUCE = STATIC;   // ?static (screenshots) only: the motion plays even with the system's reduced motion (the authors' choice)
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* Hero point-cloud ink: '#shadow,#light' shading by the normal, and the tint of the points in flight
   (the same hue, so the cloud stays one colour). Each page sets them as CSS custom properties per stock
   (--cloud-a, --cloud-a-tint); the table below is the fallback: dark stock, light ink; paper, dark ink. */
const INKS = {
  dark:  { a: '#0e2548,#8fd0ff', aTint: '#4fb1ff' },
  light: { a: '#08326e,#a8cdeb', aTint: '#0078bf' },
};
const HERO_MODE = (location.search.match(/[?&](glow|mono)\b/) || [])[1] || 'xyz';
const FLAT = /[?&]flat\b/.test(location.search);
const stock = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const inks = () => {
  const d = INKS[stock()];
  return { a: cssVar('--cloud-a') || d.a, aTint: cssVar('--cloud-a-tint') || d.aTint };
};

/* ---------- 1. hero: the photo, its points, its mesh ----------
   Everything is in the input camera's frame, so at the input view the photo, the points and the mesh line up.
   0. the photo, alone, as a print in the middle (the points and the mesh load meanwhile)
   1-2. it bursts into points that pass through noise spanning the scene and flow on to the scene's surfaces,
      in one continuous move (no stop between the burst and the flow)
   3. a plane sweeps through depth, from the camera outwards: behind it, the mesh replaces the points
   4. and back, every few seconds; the pointer moves the camera all along (a little parallax).
   Reduced motion (or ?static): no animation, the knight as a mesh in front of the scene's points. */
function initHero() {
  const hero = $('.hero');
  const canvas = $('#plate-blue');
  const plates = $('.hero-plates');
  const photo = $('[data-hero-photo]');
  if (!hero || !canvas) return;
  const viewer = () => (canvas._lsViewer && !canvas._lsViewer.failed ? canvas._lsViewer : null);
  // The <head> hides the title (html.hero-intro) with a safety timeout, in case this script never runs. It runs: from
  // here on, only the sequence below lets the title in, after the captions (a timeout could cut into them).
  clearTimeout(window.__heroIntroSafety);

  // Framing: the hero's data-shift-wide / -mid / -narrow push the subject sideways (fraction of the width),
  // so it stands clear of the title on wide screens and stays in view on phones. The photo follows.
  const num = (k, d) => (hero.dataset[k] != null ? parseFloat(hero.dataset[k]) : d);
  // Fit the hero to the window: the 3D view gets the height that the top bar and the band under it (subtitle,
  // authors, buttons) leave, so the whole first screen shows at once, whatever the window's proportions.
  // Twice: the title's size depends on the view's height, and the band a little on the title.
  const fitHero = () => {
    const top = $('.topbar'), foot = $('.hero-foot');
    if (!plates || !foot) return;
    for (let i = 0; i < 2; i++) {
      const band = foot.getBoundingClientRect().bottom - plates.getBoundingClientRect().bottom;
      const bar = top ? top.getBoundingClientRect().height : 0;
      const h = Math.round(Math.min(900, Math.max(window.innerHeight * 0.42, window.innerHeight - bar - band - 22)));
      document.documentElement.style.setProperty('--hero-h', h + 'px');
    }
  };
  const frame = () => {
    fitHero();
    const w = window.innerWidth, v = viewer();
    const s = w > 1100 ? num('shiftWide', 0.15) : w > 860 ? num('shiftMid', 0.08) : num('shiftNarrow', 0);
    // phones: a slightly wider view (data-zoom-phone), so the knight's head sits below the venue badge
    const z = w <= 560 ? num('zoomPhone', 1) : parseFloat(canvas.dataset.zoom || '1');
    if (v && (v.opts.shift !== s || v.opts.zoom !== z)) { v.opts.shift = s; v.opts.zoom = z; v.resize(); }
  };
  // the photo's rectangle in the canvas (CSS px), where the points start
  const cardRect = () => {
    const a = photo.getBoundingClientRect(), b = canvas.getBoundingClientRect();
    return { left: a.left - b.left, top: a.top - b.top, width: a.width, height: a.height };
  };
  frame();
  window.addEventListener('resize', () => requestAnimationFrame(frame));
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => requestAnimationFrame(frame));   // the band's height depends on the fonts

  const stage = (k) => { if (plates) plates.dataset.stage = k; };
  // the intro's captions (one per step) and, after them, the title
  const caps = $$('[data-hero-caption]');
  let capOn = -1, titled = false;
  const caption = (i) => {
    if (i === capOn) return;
    caps.forEach((c, j) => { c.classList.toggle('is-on', j === i); c.classList.toggle('is-out', j === capOn && j !== i); });
    capOn = i;
  };
  // The captions end first: the one on screen fades out (0.7 s), and only then does the title come in.
  // now = true (Skip): at once.
  let titleTimer = 0;
  const showTitle = (now = false) => {
    if (titled) return;
    titled = true;
    const fading = capOn >= 0;
    caption(-1);
    clearTimeout(titleTimer);
    titleTimer = setTimeout(() => { if (titled) document.documentElement.classList.remove('hero-intro'); }, now || !fading ? 0 : 750);
    const rb = $('[data-hero-resample]'); if (rb) rb.setAttribute('aria-label', 'Replay the intro');
  };
  const meshUrl = canvas.dataset.heroMesh, meshScale = parseFloat(canvas.dataset.heroMeshScale || '0');
  let meshReady = false, meshFailed = !meshUrl || !meshScale, cloudReady = false, skipped = false;

  // Reduced motion: one still frame, the knight (up to just behind it) as a mesh, the rest as points.
  const still = () => {
    const v = viewer();
    if (!v) return;
    stage('3d');
    v.setT(1);
    if (meshReady) v.setScan(1.2, true, 0.02);
    if (STATIC) setTimeout(() => v.snapshot(), 400);
  };
  const loadMesh = () => {
    const v = viewer();
    if (!v || !meshUrl || !meshScale || v.heroMesh) return;
    v.attachMesh(meshUrl, meshScale)
      .then(() => { meshReady = true; if (REDUCE) still(); })
      .catch((e) => { meshFailed = true; console.warn('[latentsurflo] hero mesh', e); });
  };

  canvas.addEventListener('ls:cloud', (e) => {
    if (e.detail.state === 'error') { showTitle(true); return; }   // no points: no intro to wait for
    if (e.detail.state !== 'ready') return;
    cloudReady = true;
    frame();
    loadMesh();
    if (REDUCE) still();
    else if (skipped) { const v = viewer(); v.setPath(false); v.setT(1); stage('3d'); }   // skipped before the points came
  });
  if (canvas._lsViewer && canvas._lsViewer.failed) showTitle(true);   // no WebGL: no intro
  if (REDUCE) {                                  // no intro, so nothing to replay
    stage('3d'); document.documentElement.classList.remove('hero-intro');
    const rb = $('[data-hero-resample]'); if (rb) rb.hidden = true;
    return;
  }

  // ----- the sequence -----
  const T = { photo: 1800, pause: 900, scan: 2600, hold: 4500, giveUp: 15000 };   // ms (giveUp: waiting for a file)
  let phase = 'photo', clock = 0, nearIsMesh = true, raf = 0, last = 0, visible = true, scans = 0;
  let px = 0, py = 0, sx = 0, sy = 0, swingAz = 0, swingEl = 0;
  const ease = (u) => u * u * (3 - 2 * u);
  stage('photo');

  // re-aim only when the target moves: each setView asks the viewer for frames (420K lit points + the mesh)
  let lastAz = NaN, lastEl = NaN;
  const aim = () => {
    const v = viewer(), az = swingAz + sx * 0.1, el = 0.025 + swingEl - sy * 0.045;
    if (!v || (Math.abs(az - lastAz) < 1e-4 && Math.abs(el - lastEl) < 1e-4)) return;
    lastAz = az; lastEl = el;
    v.setView(az, el, 1);
  };
  const go = (k) => { phase = k; clock = 0; };
  const scanDepth = (u) => {                      // through depth, faster far away: linear in log-depth
    const v = viewer(), range = (v && v.depthRange) || [0.4, 3];
    const a = Math.log(Math.max(range[0] * 0.8, 0.05)), b = Math.log(range[1] * 1.05);
    return Math.exp(a + (b - a) * ease(u));
  };

  const tick = (now) => {
    raf = 0;
    if (!visible) return;
    const dt = Math.min(64, now - (last || now)); last = now;
    clock += dt;
    const v = viewer();
    sx += (px - sx) * 0.06; sy += (py - sy) * 0.06;      // pointer parallax, eased
    if (phase === 'photo') {
      if (!titled && clock > 250) caption(0);           // "From one or a few images..."
      if (!titled && !cloudReady && clock > T.giveUp) showTitle();   // the points do not come: end the captions
      if (cloudReady && v && clock > T.photo) {
        v.resampleOnCard(cardRect(), 1.0);              // the points, on the photo
        v.setPath(true); v.setT(0); v.play();            // burst into noise and flow to the surfaces, in one move
        stage('split');
        if (!titled) caption(1);                          // "...a full 3D scene as an arbitrary number of points..."
        go('flow');
      }
    } else if (phase === 'flow') {
      const u = v.t;                                     // photo -> noise -> surfaces
      swingAz = 0.08 * Math.sin(Math.PI * u);            // a slight swing: the depth shows
      swingEl = 0.03 * Math.sin(Math.PI * u);
      if (!v.playing && u >= 1) { swingAz = 0; swingEl = 0; stage('3d'); go('pause'); }
    } else if (phase === 'pause') {
      if (meshReady && clock > T.pause) { if (!titled && scans === 0) caption(2); go('scan'); }   // "...and a detailed mesh."
      // no mesh (yet): caption 2 waits for it (it names the mesh); if it does not come, the captions end there
      else if (!meshReady && (meshFailed || clock > T.giveUp)) showTitle();
    } else if (phase === 'scan') {
      const u = Math.min(1, clock / T.scan);
      v.setScan(scanDepth(u), nearIsMesh, 0.04);
      if (u >= 1) { v.setScan(1e4, nearIsMesh); scans++; go('hold'); }
    } else if (phase === 'hold') {
      if (!titled && scans === 1 && clock > 1400) showTitle();   // the captions end, the title arrives
      if (clock > T.hold) { nearIsMesh = !nearIsMesh; go('scan'); }
    }
    aim();
    raf = requestAnimationFrame(tick);
  };
  const run = () => { if (!raf && visible) { last = 0; raf = requestAnimationFrame(tick); } };
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((es) => { visible = es[0].isIntersecting; run(); }).observe(hero);
  }
  window.addEventListener('pointermove', (e) => {
    px = (e.clientX / window.innerWidth) * 2 - 1;
    py = (e.clientY / window.innerHeight) * 2 - 1;
  }, { passive: true });
  run();

  // Skip: straight to the end of the intro (points in place, the mesh, the title), the loop goes on from there.
  const skip = () => {
    const v = viewer();
    skipped = true;
    swingAz = 0; swingEl = 0;
    caption(-1);
    if (v && cloudReady) { v.playing = false; v.setT(1); }
    stage('3d');
    showTitle(true);
    if (v && meshReady) { nearIsMesh = true; v.setScan(1e4, true); scans = 1; go('hold'); }
    else { scans = 1; go('pause'); }
    run();
  };
  // The button: Skip while the intro plays, Replay after it (the label morphs, see the CSS).
  const btn = $('[data-hero-resample]');
  const label = () => { if (btn) btn.setAttribute('aria-label', titled ? 'Replay the intro' : 'Skip the intro'); };
  btn && btn.addEventListener('click', () => {
    if (!titled) skip();
    else if (document.documentElement.classList.contains('hero-intro')) {   // the title is on its way: now
      clearTimeout(titleTimer); document.documentElement.classList.remove('hero-intro');
    } else replay();
    label();
  });
  const replay = () => {
    const v = viewer();
    if (!v) return;
    skipped = false;
    if (v.heroMesh) v.setScan(-1e3, true);
    nearIsMesh = true; swingAz = 0; swingEl = 0; scans = 0;
    v.playing = false; v.setT(0);
    titled = false; caps.forEach((c) => c.classList.remove('is-on', 'is-out')); capOn = -1;
    clearTimeout(titleTimer);
    document.documentElement.classList.add('hero-intro');
    stage('photo'); go('photo');
    run();
  };
}

/* ---------- 2. stock ---------- */
function applyStockInks() {
  const k = inks();
  const a = $('#plate-blue');
  if (a && a._lsViewer) {
    const v = a._lsViewer;
    v.setMono(k.a); v.setTint(k.aTint);
    // Colour by position (--cloud-xyz, like the paper's point renders), lit with the baked light, in both
    // dark and light mode. ?glow shows the Surflo page's luminous rendering (dark only) and ?mono the
    // single-ink shading, kept for comparison.
    const mode = HERO_MODE;
    const glow = cssVar('--cloud-glow'), xyz = cssVar('--cloud-xyz');
    const useGlow = mode === 'glow' && !!glow && glow !== 'none';
    v.setStyle(useGlow ? 'glow' : 'shade', useGlow ? glow : null, useGlow ? parseFloat(cssVar('--cloud-glow-alpha')) || 0.16 : null);
    v.setXyz(mode === 'xyz' && xyz && xyz !== 'none' ? xyz : null, { pastel: parseFloat(cssVar('--cloud-xyz-pastel')) || 0 });
    // baked lighting (ambient occlusion + key-light shadows, in the v2 hero file); ?flat for the plain shading
    v.setLit(!useGlow && !FLAT, { saturation: parseFloat(cssVar('--cloud-saturation')) || 1 });
    v.setPointSize(useGlow ? parseFloat(cssVar('--cloud-glow-size')) || 3.6 : parseFloat(a.dataset.size) || 2);
  }
  if (a && a._lsViewer && a._lsViewer.meshTone) a._lsViewer.meshTone();
  if (typeof explorePoints !== 'undefined') explorePoints.forEach(lookPoints);   // the 3D section's points too
  $$('[data-ls-ambiguity]').forEach((el) => el._lsAmb && el._lsAmb.redraw());
}

function initStockSwitch() {
  const root = document.documentElement;
  const label = () => $$('[data-stock-switch]').forEach((b) => {
    const light = stock() === 'light';
    b.setAttribute('aria-pressed', String(light));
    const l = b.querySelector('.stock-switch-label');
    if (l) l.textContent = light ? 'Light' : 'Dark';
  });
  $$('[data-stock-switch]').forEach((b) => b.addEventListener('click', () => {
    const next = stock() === 'light' ? 'dark' : 'light';
    root.dataset.theme = next;
    // this tab only, and never the site's shared 'theme': the page always opens dark
    try { sessionStorage.setItem('latentsurflo-theme', next); } catch (e) { /* storage unavailable */ }
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', cssVar('--paper') || (next === 'light' ? '#f2eee4' : '#131117'));
    label();
    applyStockInks();
  }));
  label();
  applyStockInks(); // the page's inks, for the current stock (the markup carries a default)
}

/* ---------- 3. readouts ---------- */
function initReadouts() {
  const status = $('[data-amb-status]');
  document.addEventListener('ls:sample', (e) => {
    const d = e.detail;
    if (!status || d.surface === 'mixture') return;
    status.textContent = `generated latent ${d.n}: surface ${d.surface}`;
    status.classList.toggle('t-blue', d.surface === 'A');
    status.classList.toggle('t-pink', d.surface === 'B');
  });
}

/* ---------- 4. the 3D sections: the full scene as points, and the meshes ----------
   Both show the input, small, on the left, with the scene list under it. */
const LSD = () => (window.LS && window.LS.DATA) || null;
const explorePoints = [];            // the section's point viewers (their dimming follows the page's colour)
function lookPoints(v) {             // the normal colours, as decoded (the hero's palette is for the hero only)
  if (v.unseenOn) v.setUnseen(true, cssVar('--paper'));
}
function setInput(root, sc, id) {
  const fig = $('.explore-input', root), img = $('[data-explore-input]', root), views = $('[data-explore-views]', root);
  if (!fig || !img || !sc) return;
  if (views) views.textContent = sc.views === 1 ? '1 view' : `${sc.views} views`;
  const D = LSD(), src = (D && D.PAPER_INPUTS && D.PAPER_INPUTS[id]) || sc.input;   // the paper's photos first
  if (src) {
    img.hidden = false; img.src = src; img.alt = `The input: ${sc.label}`;
    fig.classList.remove('no-input');
  } else {                           // e.g. a multi-view scene whose images are not on the page
    img.hidden = true; img.removeAttribute('src'); img.alt = '';
    fig.classList.add('no-input'); fig.dataset.views = `${sc.views} input views`;
  }
}

function initPointsSection() {
  const root = $('[data-explore="points"]'), D = LSD();
  if (!root || !D) return;
  const canvas = $('canvas[data-ls-cloud]', root), pills = $('[data-explore-pills]', root), status = $('[data-explore-status]', root);
  const v = () => (canvas._lsViewer && !canvas._lsViewer.failed ? canvas._lsViewer : null);
  const ids = (root.dataset.scenes || '').split(',').filter((k) => D.SCENES[k] && D.SCENES[k].cloud);
  if (!canvas || !ids.length) return;
  // all the points (~1M) on large screens, 240K on phones; only the scene on screen is loaded
  const urlOf = (sc) => (window.innerWidth >= 700 && sc.cloudFull) || sc.cloud;
  let cur = ids[0];
  if (!canvas._lsViewer || !canvas._lsViewer.url) canvas.dataset.lsCloud = urlOf(D.SCENES[cur]);   // before it loads
  const paint = () => pills.querySelectorAll('button').forEach((b) => {
    const on = b.dataset.k === cur; b.classList.toggle('is-active', on); b.setAttribute('aria-selected', on);
  });
  // the list in two groups, one image / 16 views (as the gallery)
  const groups = {};
  if ('groups' in root.dataset) {
    pills.classList.add('is-grouped');
    [['one', 'From one image'], ['many', 'From 16 views']].forEach(([g, name]) => {
      if (!ids.some((k) => (D.SCENES[k].views === 1) === (g === 'one'))) return;
      const box = document.createElement('div'); box.className = 'lsg-group';
      const head = document.createElement('p'); head.className = 'lsg-group-head'; head.textContent = name;
      const list = document.createElement('div'); list.className = 'lsg-group-pills';
      box.append(head, list); pills.append(box); groups[g] = list;
    });
  }
  ids.forEach((k) => {
    const sc = D.SCENES[k], b = document.createElement('button');
    b.type = 'button'; b.className = 'lsg-pill'; b.dataset.k = k; b.setAttribute('role', 'tab');
    const l = document.createElement('span'); l.className = 'lsg-pill-label'; l.textContent = sc.label;
    const n = document.createElement('span'); n.className = 'lsg-pill-views'; n.textContent = sc.views === 1 ? '1 view' : `${sc.views} views`;
    b.append(l, n);
    b.addEventListener('click', () => {
      if (k === cur) return;
      cur = k; paint(); setInput(root, sc, k); syncUnseen();
      const w = v();
      if (w) { if (w.controls) w.controls.autoRotate = false; w.load(urlOf(sc)); }
    });
    (groups[sc.views === 1 ? 'one' : 'many'] || pills).append(b);
  });
  paint();
  setInput(root, D.SCENES[cur], cur);

  const unseen = $('[data-explore-unseen]', root);
  // Unseen geometry is what the input camera did not see: for a multi-view scene, only its first camera is known
  // here, so the tool is off and disabled while one is shown
  const syncUnseen = () => {
    if (!unseen) return;
    const multi = D.SCENES[cur].views > 1;
    if (multi && unseen.getAttribute('aria-pressed') === 'true') {
      unseen.setAttribute('aria-pressed', 'false');
      const w = v(); if (w) w.setUnseen(false);
    }
    unseen.disabled = multi;
    unseen.title = multi ? 'Single-view scenes only: the other input views of this scene are not on the page' : '';
  };
  syncUnseen();
  canvas.addEventListener('ls:cloud', (e) => {
    const d = e.detail, w = v();
    if (status) status.textContent = d.state === 'loading' ? `loading points ${Math.round((d.progress || 0) * 100)}%` : d.state === 'error' ? 'WebGL or the file is unavailable' : '';
    if (d.state === 'ready' && w) {
      if (!explorePoints.includes(w)) explorePoints.push(w);
      lookPoints(w);
      if (unseen && unseen.getAttribute('aria-pressed') === 'true') w.setUnseen(true, cssVar('--paper'));
    }
  });
  const w0 = v();
  if (w0 && w0.controls) w0.controls.addEventListener('start', () => { w0.controls.autoRotate = false; });
  unseen && unseen.addEventListener('click', () => {
    const on = unseen.getAttribute('aria-pressed') !== 'true', w = v();
    unseen.setAttribute('aria-pressed', String(on));
    if (w) w.setUnseen(on, cssVar('--paper'));
  });
  // Zoom out: an overview from above and to the side, then a slow turn; Input view: back to the photo's viewpoint
  const out = $('[data-explore-out]', root), home = $('[data-explore-home]', root);
  out && out.addEventListener('click', () => {
    const w = v(); if (!w || !w.controls) return;
    w.controls.autoRotate = false;
    // then a slow turn, from the moment the flight ends (a drag during the flight cancels both)
    w.flyTo(0.75, 0.5, 4.0, 1900, () => { if (!REDUCE) { w.controls.autoRotateSpeed = 0.5; w.controls.autoRotate = true; } });
  });
  home && home.addEventListener('click', () => {
    const w = v(); if (!w) return;
    if (w.controls) w.controls.autoRotate = false;
    w.flyTo(0, 0, 1, 1400);
  });
}

function initMeshSection() {
  const root = $('[data-explore="meshes"]'), D = LSD();
  if (!root || !D) return;
  const host = $('[data-ls-mesh]', root), slot = $('[data-explore-pills]', root), pills = $('.ls-mesh-pills', root);
  if (!host) return;
  if (pills && slot) { pills.classList.add('explore-pills'); slot.replaceWith(pills); }   // the scene list, under the input
  setInput(root, D.SCENES[host.dataset.lsMesh], host.dataset.lsMesh);
  host.addEventListener('ls:meshscene', (e) => setInput(root, D.SCENES[e.detail.id], e.detail.id));
}

/* The overview's three videos ([data-sync-videos]): loaded when they come near, muted, and restarted together, so
   their steps (input, points, mesh, camera move) stay side by side although their lengths differ; paused off screen.
   With reduced motion, they wait for a click (controls shown). */
function initVideos() {
  const row = $('[data-sync-videos]');
  if (!row) return;
  const vids = [...row.querySelectorAll('video')];
  const load = () => vids.forEach((v) => { if (!v.src) { v.src = v.dataset.src; v.load(); } });
  if (REDUCE) { vids.forEach((v) => { v.controls = true; v.preload = 'metadata'; }); load(); return; }
  let visible = false;
  const play = (v) => { const p = v.play(); if (p && p.catch) p.catch(() => {}); };
  // the first start: once all three can play
  const ready = () => vids.every((v) => v.readyState >= 3);
  let started = false;
  const start = () => { if (started || !visible || !ready()) return; started = true; vids.forEach(play); };
  vids.forEach((v) => {
    v.addEventListener('canplay', start);
    // the shorter ones wait on their last frame; when the last one ends, all three restart
    v.addEventListener('ended', () => {
      if (!vids.every((x) => x.ended)) return;
      vids.forEach((x) => { x.currentTime = 0; });
      if (visible) vids.forEach(play);
    });
  });
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) { load(); if (started) vids.filter((v) => !v.ended).forEach(play); else start(); }
    else vids.forEach((v) => v.pause());
  }, { rootMargin: '300px 0px' }).observe(row);
}

/* The nav ([data-nav]): the section on screen is marked (aria-current); on phones, a button shows its name and opens
   the list of sections ([data-nav-toggle]). */
function initNav() {
  const nav = $('[data-nav]'), bar = $('.topbar'), toggle = $('[data-nav-toggle]'), label = $('[data-nav-current]');
  if (!nav) return;
  const links = [...nav.querySelectorAll('a[href^="#"]')];
  const secs = links.map((a) => document.getElementById(a.getAttribute('href').slice(1))).filter(Boolean);
  let current = null;
  const mark = () => {
    // the last section whose top is above a line at 35% of the window
    const y = window.innerHeight * 0.35;
    let cur = null;
    secs.forEach((s) => { if (s.getBoundingClientRect().top <= y) cur = s; });
    if (cur === current) return;
    current = cur;
    links.forEach((a) => { const on = !!cur && a.getAttribute('href') === '#' + cur.id; if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    if (label) {
      const a = cur && links.find((l) => l.getAttribute('href') === '#' + cur.id);
      label.textContent = a ? a.textContent.replace(/^(\d+)/, '$1 \u00b7 ') : 'Sections';
    }
  };
  let raf = 0;
  window.addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; mark(); }); }, { passive: true });
  window.addEventListener('resize', mark);
  mark();
  if (!toggle || !bar) return;
  const open = (on) => { bar.classList.toggle('is-open', on); toggle.setAttribute('aria-expanded', String(on)); };
  toggle.addEventListener('click', (e) => { e.stopPropagation(); open(!bar.classList.contains('is-open')); });
  links.forEach((a) => a.addEventListener('click', () => open(false)));
  document.addEventListener('click', (e) => { if (!bar.contains(e.target)) open(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') open(false); });
}

/* The training stages' diagrams (.ts-grid, 480 px at least): on a narrow screen, scaled down to their card's width
   (CSS zoom: text, boxes and images together) instead of scrolling sideways. */
function fitTraining() {
  const grids = $$('.ts-grid');
  if (!grids.length) return;
  let lastW = 0;
  const fit = () => {
    if (window.innerWidth === lastW) return;   // width changes only (a phone's toolbar changes the height)
    lastW = window.innerWidth;
    grids.forEach((g) => {
      g.style.zoom = '';
      const body = g.parentElement, cs = getComputedStyle(body);
      const avail = body.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const need = g.scrollWidth;
      if (avail > 0 && need > avail + 1) g.style.zoom = String(Math.floor((avail / need) * 1000) / 1000);
    });
  };
  fit();
  window.addEventListener('resize', fit);
}

initHero();
initStockSwitch();
initReadouts();
initPointsSection();
initMeshSection();
initVideos();
initNav();
fitTraining();
