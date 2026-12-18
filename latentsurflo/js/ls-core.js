/* =========================================================
   ls-core.js — interactive pieces of the LatentSurflo page(s).

   One ES module, shared by every page variant. Each page imports it
   (after an importmap that resolves `three` to ../assets/vendor/three)
   and styles the markup it builds; ls-core.css holds only the structural
   rules. Everything is wired from data attributes on DOMContentLoaded:

     [data-reveal]                 gets .is-in once on screen (stagger with style="--i:n")
     [data-ls-count="32.1"]        counts up from 0 when revealed (data-decimals)
     [data-ls-compare]             before/after slider: .ls-compare-a (left) / .ls-compare-b (right)
                                   data-start="0.5", data-hover (follow the pointer),
                                   data-sweep="0>1" (animate once when revealed)
     [data-ls-tabs]                scope; [data-tab="k"] buttons toggle [data-tab-panel="k"]
     [data-ls-copy="#id"]          copies the text of #id
     [data-ls-wiggle="knight1"]    five renders around the input camera, driven by the pointer
                                   (data-kind="mesh|points", data-auto for an idle sway)
     canvas[data-ls-cloud="url"]   point-cloud viewer; the points flow in from Gaussian noise
                                   data-mode="hero|orbit|manual", data-fit="cover|contain",
                                   data-min-fovy (cover only: the least vertical field of view, as a
                                   fraction of the input's; default 1 = never crop the input's height),
                                   (manual: the page drives it through canvas._lsViewer:
                                   setT(t), setView(az, el, dist), load(url), setMono(), setTint(),
                                   setPointSize(); with data-autoplay="false" the flow waits for setT)
                                   data-shift="0.18" (hero: push the subject right),
                                   data-size (px), data-count (max points), data-count-phone (max points
                                   below 700 px wide, default 120K), data-tint (css colour),
                                   data-mono="#dark,#light" (shade by normal in two colours instead
                                   of the normal colours), data-zoom, data-flow-ms, data-autoplay="false",
                                   data-lit (lighting with the ambient occlusion and shadows baked in v2
                                   files, see setLit), data-xyz="12 numbers" (colour by position, affine x,y,depth -> RGB, lit by
                                   the normals; see setXyz),
                                   data-style="glow" (the Surflo page's luminous additive sprites; colours
                                   data-glow="#core,#edge", strength data-glow-alpha; dark backgrounds only)
                                   A [data-ls-resample] button in the same [data-ls-cloud-scope]
                                   (or parent) re-samples the noise and replays the flow.
     [data-ls-mesh="cube|file.ply|file.mesh.gz|sceneId"]  mesh viewer shaded like the normal-map renders
                                   (section 5b); data-meshes="id,id" adds a scene switcher, data-mesh-sets="a,b"
                                   a switch between candidate sets of meshes (same viewpoint kept)
     [data-ls-ambiguity="surflo|latent"]  the toy of the method section (2D canvas)
                                   [data-ls-resample-amb] in the [data-ls-amb-group] resamples
     [data-ls-gallery]             builds the scene gallery (photo / points / mesh / 3D)
                                   data-scenes="knight1,robot,..." (default: all), data-start,
                                   data-cloud-mono / data-cloud-size / data-cloud-tint for its 3D view
     [data-ls-comparison="single|multi|single,multi"]  builds the baseline comparison (several sets: one figure,
                                   a scene group per set); data-layout="explore" for the riso pages' layout
     [data-ls-chart="views|normals|single|mv|spider|autoencoder|meshing|spread"]  builds an SVG chart
     [data-ls-spiders="sv:f1,mv:recall,...,legend"]  a mosaic of small spider graphs with one shared legend
     [data-ls-teaser]              builds the teaser tiles (photo wiped off its mesh)
     [data-ls-tiles="teaser|turn|grog3d"]  a tile figure (ls-data TILE_FIGS): labelled renders, per scene

   Colours come from CSS custom properties, so each page variant themes
   the canvases and charts: --ls-bg, --ls-fg, --ls-muted, --ls-grid,
   --ls-ours, --ls-surflo, --ls-base1..3, --ls-a, --ls-b, --ls-lav, --ls-amber.

   Events (bubbling, on the element): ls:flow {t}, ls:cloud {state, count},
   ls:sample {surface, h}, ls:scene {id}.
   ========================================================= */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import * as D from './ls-data.js?v=20261218m';   // bump with the pages' ?v= tokens

export const DATA = D;
// ?static (used for screenshots): no motion, and everything initialises at once.
const STATIC = /[?&]static\b/.test(location.search);
const reduceMotion = STATIC;   // ?static (screenshots) only: the page's motion plays even with the system's reduced motion (the authors' choice)
document.documentElement.classList.add('ls-js');

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => t * t * (3 - 2 * t);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const css = (el, name, fallback) => (getComputedStyle(el).getPropertyValue(name) || '').trim() || fallback;
const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null) el.append(c.nodeType ? c : document.createTextNode(c));
  return el;
};
const emit = (el, name, detail) => el.dispatchEvent(new CustomEvent(name, { detail, bubbles: true }));

/* Runs fn(entry) the first time el is at least `ratio` visible. */
function onceVisible(el, fn, ratio = 0.15, margin = '0px') {
  if (STATIC || !('IntersectionObserver' in window)) { fn(); return; }
  const io = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) { io.disconnect(); fn(); break; }
  }, { threshold: ratio, rootMargin: margin });
  io.observe(el);
}
/* Calls fn(visible) whenever el enters / leaves the viewport. */
function watchVisible(el, fn, margin = '120px') {
  if (STATIC || !('IntersectionObserver' in window)) { fn(true); return; }
  new IntersectionObserver((es) => { for (const e of es) fn(e.isIntersecting); }, { rootMargin: margin }).observe(el);
}

/* =========================================================
   1. Reveal and counters
   ========================================================= */
export function initReveal(root = document) {
  root.querySelectorAll('[data-reveal]').forEach((el) => {
    if (reduceMotion) { el.classList.add('is-in'); return; }
    onceVisible(el, () => el.classList.add('is-in'), 0.12, '0px 0px -6% 0px');
  });
  root.querySelectorAll('[data-ls-count]').forEach((el) => {
    const target = parseFloat(el.dataset.lsCount);
    const dec = parseInt(el.dataset.decimals || (String(el.dataset.lsCount).split('.')[1] || '').length, 10);
    const fmt = (v) => v.toFixed(dec);
    if (reduceMotion) { el.textContent = fmt(target); return; }
    el.textContent = fmt(0);
    onceVisible(el, () => {
      const t0 = performance.now(), dur = 1400;
      const step = (now) => {
        const k = clamp((now - t0) / dur, 0, 1);
        el.textContent = fmt(target * easeOut(k));
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }, 0.5);
  });
}

/* =========================================================
   2. Before / after slider
   ========================================================= */
export function initCompare(el) {
  if (el._lsCompare) return el._lsCompare;
  let pos = parseFloat(el.dataset.start ?? '0.5');
  if (!el.querySelector('.ls-compare-handle')) {
    el.append(h('span', { class: 'ls-compare-handle', 'aria-hidden': 'true' }, h('span', { class: 'ls-compare-knob' })));
  }
  el.setAttribute('role', 'slider');
  el.setAttribute('tabindex', el.getAttribute('tabindex') || '0');
  el.setAttribute('aria-valuemin', '0');
  el.setAttribute('aria-valuemax', '100');
  if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', 'Drag to compare');
  let anim = null;
  const set = (p) => {
    pos = clamp(p, 0, 1);
    el.style.setProperty('--pos', pos);
    el.setAttribute('aria-valuenow', Math.round(pos * 100));
  };
  set(pos);
  const fromEvent = (e) => {
    const r = el.getBoundingClientRect();
    return (e.clientX - r.left) / r.width;
  };
  let dragging = false;
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    dragging = true; anim = null;
    el.setPointerCapture(e.pointerId);
    el.classList.add('is-dragging');
    set(fromEvent(e));
  });
  el.addEventListener('pointermove', (e) => {
    if (dragging || (el.hasAttribute('data-hover') && e.pointerType === 'mouse')) { anim = null; set(fromEvent(e)); }
  });
  const up = () => { dragging = false; el.classList.remove('is-dragging'); };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('keydown', (e) => {
    const k = e.key;
    if (k === 'ArrowLeft' || k === ',') { set(pos - 0.05); e.preventDefault(); }
    else if (k === 'ArrowRight' || k === '.') { set(pos + 0.05); e.preventDefault(); }
    else if (k === 'Home') { set(0); e.preventDefault(); }
    else if (k === 'End') { set(1); e.preventDefault(); }
  });
  const api = {
    get pos() { return pos; },
    set,
    animate(from, to, dur = 1400, delay = 0) {
      if (reduceMotion) { set(to); return; }
      const t0 = performance.now() + delay;
      const token = anim = {};
      set(from);
      const step = (now) => {
        if (anim !== token) return;
        const k = clamp((now - t0) / dur, 0, 1);
        set(from + (to - from) * ease(k));
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },
  };
  if (el.dataset.sweep) {
    const [a, b] = el.dataset.sweep.split('>').map(parseFloat);
    set(a);
    onceVisible(el, () => api.animate(a, b, parseFloat(el.dataset.sweepDur || 1500), parseFloat(el.dataset.sweepDelay || 0)), 0.45);
  }
  el._lsCompare = api;
  return api;
}

/* =========================================================
   3. Tabs, copy
   ========================================================= */
export function initTabs(scope) {
  const buttons = [...scope.querySelectorAll('[data-tab]')].filter((b) => b.closest('[data-ls-tabs]') === scope);
  const panels = [...scope.querySelectorAll('[data-tab-panel]')].filter((p) => p.closest('[data-ls-tabs]') === scope);
  const show = (key) => {
    buttons.forEach((b) => { const on = b.dataset.tab === key; b.classList.toggle('is-active', on); b.setAttribute('aria-selected', on); });
    panels.forEach((p) => { const on = p.dataset.tabPanel === key; p.classList.toggle('is-active', on); p.hidden = !on; });
    emit(scope, 'ls:tab', { key });
  };
  buttons.forEach((b) => { b.setAttribute('role', 'tab'); b.addEventListener('click', () => show(b.dataset.tab)); });
  const first = buttons.find((b) => b.classList.contains('is-active')) || buttons[0];
  if (first) show(first.dataset.tab);
}

function initCopy(btn) {
  btn.addEventListener('click', async () => {
    const src = document.querySelector(btn.dataset.lsCopy);
    if (!src) return;
    const label = btn.querySelector('.ls-copy-label') || btn;
    const old = label.textContent;
    try { await navigator.clipboard.writeText(src.textContent.trim()); label.textContent = 'Copied'; }
    catch (e) { label.textContent = 'Select & copy'; }
    btn.classList.add('is-done');
    setTimeout(() => { label.textContent = old; btn.classList.remove('is-done'); }, 1600);
  });
}

/* =========================================================
   4. Wiggle: five renders around the input camera
      0 yaw-12 | 1 up8 yaw-8 | 2 input | 3 up8 yaw+8 | 4 yaw+12
   ========================================================= */
export function initWiggle(el) {
  if (el._lsWiggle) return el._lsWiggle;
  const kind = el.dataset.kind || 'mesh';
  let imgs = [];
  let target = 2, cur = 2, idle = true, raf = 0, visible = false, last = performance.now(), phase = Math.random() * 6;
  const load = (id) => {
    el.querySelectorAll('.ls-wiggle-frame').forEach((n) => n.remove());
    imgs = [0, 1, 2, 3, 4].map((i) => {
      const im = h('img', { class: 'ls-wiggle-frame', src: `${D.M}wiggle/${id}/${kind}_${i}.webp`, alt: i === 2 ? (el.dataset.alt || '') : '', loading: 'lazy', decoding: 'async', draggable: 'false' });
      if (i !== 2) im.setAttribute('aria-hidden', 'true');
      el.append(im);
      return im;
    });
    paint();
  };
  const paint = () => {
    const f = clamp(cur, 0, 4), i0 = Math.floor(f), w = f - i0;
    imgs.forEach((im, i) => { im.style.opacity = i === i0 ? 1 : (i === i0 + 1 ? w : 0); });
  };
  const loop = (now) => {
    raf = 0;
    if (!visible) return;
    const dt = Math.min(64, now - last); last = now;
    if (idle && el.hasAttribute('data-auto') && !reduceMotion) {
      phase += dt / 1000;
      target = 2 + 2 * Math.sin(phase * 0.9);
    }
    cur += (target - cur) * (1 - Math.exp(-dt / 90));
    paint();
    raf = requestAnimationFrame(loop);
  };
  const kick = () => { if (!raf && visible) { last = performance.now(); raf = requestAnimationFrame(loop); } };
  el.addEventListener('pointermove', (e) => {
    const r = el.getBoundingClientRect();
    idle = false;
    target = clamp((e.clientX - r.left) / r.width, 0, 1) * 4;
    kick();
  });
  el.addEventListener('pointerleave', () => { idle = true; if (!el.hasAttribute('data-auto')) target = 2; kick(); });
  watchVisible(el, (v) => { visible = v; if (v) kick(); });
  load(el.dataset.lsWiggle);
  const api = { load, set: (v) => { idle = false; target = clamp(v, 0, 1) * 4; kick(); } };
  el._lsWiggle = api;
  return api;
}

/* =========================================================
   5. Point-cloud viewer — the points flow in from Gaussian noise
      (straight paths, as in flow matching), then orbit.
   ========================================================= */
/* Point clouds: 'LSPC' files (tools/build_3d_assets.py, bake_light.py), gzipped or not.
   Only the last few decoded clouds stay in memory (a million points is ~9 MB decoded). */
const cloudCache = new Map();
const CLOUD_CACHE = 3;
async function gunzip(buf) {
  if (!('DecompressionStream' in window)) throw new Error('this browser cannot decompress gzip');
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
function parseCloud(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, false) !== 0x4c535043) throw new Error('not an LSPC file');   // 'LSPC'
  const ver = dv.getUint32(4, true), count = dv.getUint32(8, true), fovx = dv.getFloat32(12, true);
  const min = [16, 20, 24].map((o) => dv.getFloat32(o, true));
  const ext = [28, 32, 36].map((o) => dv.getFloat32(o, true));
  if (ver === 3) {
    // positions as 2 byte planes, colours as 3 delta-coded planes; Morton-sorted, so not a uniform prefix
    const n3 = 3 * count, by = new Uint8Array(buf, 40, 3 * n3);
    const pos = new Uint16Array(n3), col = new Uint8Array(n3);
    for (let i = 0; i < n3; i++) pos[i] = by[i] | (by[n3 + i] << 8);
    for (let c = 0; c < 3; c++) {
      let acc = 0;
      const plane = 2 * n3 + c * count;
      for (let i = 0; i < count; i++) { acc = (acc + by[plane + i]) & 255; col[3 * i + c] = acc; }
    }
    return { count, fovx, min, ext, light: null, pos, col, lit: null, sorted: true };
  }
  // v1 (and v2: + f32 light[3] in the header, + u8 (ambient occlusion, shadow) per point, baked offline)
  const light = ver >= 2 ? [40, 44, 48].map((o) => dv.getFloat32(o, true)) : null;
  const off = ver >= 2 ? 52 : 40;
  return { count, fovx, min, ext, light,
    pos: new Uint16Array(buf, off, count * 3), col: new Uint8Array(buf, off + count * 6, count * 3),
    lit: ver >= 2 ? new Uint8Array(buf, off + count * 9, count * 2) : null };
}
export function loadCloud(url, onProgress) {
  if (cloudCache.has(url)) {                     // most recently used last
    const hit = cloudCache.get(url);
    cloudCache.delete(url); cloudCache.set(url, hit);
    return hit;
  }
  const p = (async () => {
    let buf = await fetchBytes(url, onProgress);
    const b0 = new Uint8Array(buf, 0, 2);
    if (b0[0] === 0x1f && b0[1] === 0x8b) buf = await gunzip(buf);
    return parseCloud(buf);
  })();
  p.catch(() => cloudCache.delete(url));
  cloudCache.set(url, p);
  while (cloudCache.size > CLOUD_CACHE) cloudCache.delete(cloudCache.keys().next().value);
  return p;
}
/* every k-th point (for a sorted cloud, a prefix would be a region of the scene, not a subsample) */
function strideCloud(cloud, cap) {
  const step = cloud.count / cap, pos = new Uint16Array(3 * cap), col = new Uint8Array(3 * cap);
  for (let i = 0; i < cap; i++) {
    const j = 3 * Math.floor(i * step);
    pos[3 * i] = cloud.pos[j]; pos[3 * i + 1] = cloud.pos[j + 1]; pos[3 * i + 2] = cloud.pos[j + 2];
    col[3 * i] = cloud.col[j]; col[3 * i + 1] = cloud.col[j + 1]; col[3 * i + 2] = cloud.col[j + 2];
  }
  return Object.assign({}, cloud, { count: cap, pos, col, lit: null, sorted: false });
}

const VERT = /* glsl */`
  attribute vec3 aColor;
  attribute vec3 aNoise;
  attribute vec3 aStart;
  attribute float aBurst;
  attribute float aDelay;
  uniform float uPath;
  attribute vec2 aLight;
  attribute float aSeen;
  varying float vSeen;
  uniform float uLit;
  uniform vec3 uLightDir;
  uniform vec3 uSky;
  uniform vec3 uGround;
  uniform vec3 uKey;
  uniform vec3 uMin;
  uniform vec3 uExt;
  uniform float uT;
  uniform float uSize;
  uniform vec3 uTint;
  uniform float uMono;
  uniform vec3 uMonoA;
  uniform vec3 uMonoB;
  uniform float uGlow;
  uniform float uXyz;
  uniform vec4 uXyzR;
  uniform vec4 uXyzG;
  uniform vec4 uXyzB;
  uniform float uPastel;
  uniform vec2 uShade;
  varying vec3 vColor;
  varying float vK;
  varying vec3 vAlb;
  varying vec3 vNv;
  varying vec3 vLv;
  varying vec3 vUpv;
  varying vec2 vLight;
  varying float vFlight;
  varying float vDepth;
  varying float vBurstA;
  void main() {
    vSeen = aSeen;
    vAlb = vec3(0.0); vNv = vec3(0.0, 0.0, 1.0); vLv = vec3(0.0, 0.0, 1.0); vUpv = vec3(0.0, 1.0, 0.0); vLight = vec2(1.0);
    vec3 target = uMin + position * uExt;
    vDepth = -target.z;                        // depth from the input camera (median depth = 1)
    // colours are the normals as (1 - n) / 2, in the camera frame (OpenCV axes): decode for mono shading
    vec3 n = normalize(1.0 - 2.0 * aColor + 1e-5);
    float sh = clamp(dot(n, normalize(vec3(-0.45, -0.55, -0.7))) * 0.6 + 0.45, 0.0, 1.0);
    vec3 base = mix(aColor, mix(uMonoA, uMonoB, sh), uMono);
    // position colours (like the paper's point renders): an affine map from (x right, y up, depth) to RGB,
    // in units of the median depth (the subject sits near depth 1), lit by the same normal shading
    vec3 q = vec3(target.x, target.y, -target.z);
    vec3 grad = clamp(vec3(dot(uXyzR.xyz, q) + uXyzR.w, dot(uXyzG.xyz, q) + uXyzG.w, dot(uXyzB.xyz, q) + uXyzB.w), 0.0, 1.0);
    grad = mix(grad, vec3(1.0), uPastel);
    base = mix(base, grad * mix(uShade.x, uShade.y, sh), uXyz);
    if (uLit > 0.5) {
      // lit mode: the fragment shader lights each point as a small bead (see FRAG); pass it the albedo
      // (linear), the surface normal, the key light and "up" in view space, and the baked (ao, shadow)
      vec3 alb = uXyz > 0.5 ? grad : (uMono > 0.5 ? mix(uMonoA, uMonoB, 0.55) : aColor);
      vAlb = pow(alb, vec3(2.2));
      mat3 V = mat3(viewMatrix);
      vNv = normalize(V * vec3(n.x, -n.y, -n.z));
      vLv = normalize(V * uLightDir);
      vUpv = normalize(V * vec3(0.0, 1.0, 0.0));
      vLight = aLight;
    }
    float k;
    vec3 p;
    vBurstA = 1.0;
    if (uPath > 0.5) {
      // hero: one continuous path per point, from the photo (aStart) through its noise (aNoise) to its surface,
      // on one clock: a quadratic Bezier through the noise at s = 0.5, so the burst runs into the flow
      // without a stop. aBurst: a few ms of jitter (the whole photo bursts at once).
      float s = clamp((uT - aBurst) / 0.95, 0.0, 1.0);
      s = 1.0 - pow(1.0 - s, 1.8);                 // out of the photo at full speed, settling at the end
      vec3 C = 2.0 * aNoise - 0.5 * (aStart + target);
      float r = 1.0 - s;
      p = r * r * aStart + 2.0 * r * s * C + s * s * target;
      k = s;
      vBurstA = smoothstep(0.0, 0.04, s);          // invisible on the photo, visible as they fly out
    } else {
      k = clamp((uT - aDelay) / 0.7, 0.0, 1.0);
      k = 1.0 - pow(1.0 - k, 2.2);
      p = mix(aNoise, target, k);
    }
    vColor = mix(uTint, base, smoothstep(0.55, 1.0, k));
    vFlight = smoothstep(0.55, 1.0, k);
    vK = k;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    // glow: sprites shrink with distance (the target sits one unit away), like Surflo's sizeAttenuation
    // glow and lit modes: sprites shrink with distance (the subject sits one unit away), like the spheres of a
    // render (Surflo page's sizeAttenuation for glow; Cycles' point spheres for lit)
    float att = (uGlow > 0.5 || uLit > 0.5) ? clamp(1.0 / max(-mv.z, 0.05), 0.35, 1.8) : 1.0;
    gl_PointSize = uSize * att * mix(0.75, 1.0, k);
  }`;
const FRAG = /* glsl */`
  uniform float uOpacity;
  uniform float uLit;
  uniform vec3 uTint;
  uniform vec3 uSky;
  uniform vec3 uGround;
  uniform vec3 uKey;
  uniform float uBead;
  uniform float uShine;
  uniform float uSpec;
  uniform float uExposure;
  uniform float uSat;
  varying vec3 vAlb;
  varying vec3 vNv;
  varying vec3 vLv;
  varying vec3 vUpv;
  varying vec2 vLight;
  varying float vFlight;
  uniform float uGlow;
  uniform vec3 uGlowCore;
  uniform vec3 uGlowEdge;
  uniform float uGlowAlpha;
  varying vec3 vColor;
  varying float vK;
  varying float vDepth;
  varying float vBurstA;
  varying float vSeen;
  uniform float uUnseen;
  uniform vec3 uDimTo;
  // "unseen geometry": the points the input camera saw fade towards the background, the generated rest stays
  vec3 unseenFx(vec3 c) {
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    return mix(c, mix(vec3(l), uDimTo, 0.68), uUnseen * vSeen);
  }
  uniform float uScanOn;
  uniform float uScan;
  uniform float uNearMesh;
  uniform float uScanW;
  uniform vec3 uScanCol;
  void main() {
    if (vBurstA < 0.02) discard;
    vec2 c = gl_PointCoord - 0.5;
    // depth scan (hero): the mesh is drawn on one side of the plane at depth uScan, the points on the other
    float sd = vDepth - uScan;
    if (uScanOn > 0.5 && ((sd < 0.0) == (uNearMesh > 0.5))) discard;
    float band = uScanOn * vFlight * (1.0 - smoothstep(0.0, uScanW, abs(sd)));
    if (uGlow > 0.5) {
      // the Surflo page's particle sprite: a pale core fading through the accent to nothing,
      // blended additively, so dense surfaces glow and sparse fog stays faint
      float r = length(c) * 2.0;
      if (r > 1.0) discard;
      float a = r < 0.3 ? mix(1.0, 0.85, r / 0.3) : (r < 0.7 ? mix(0.85, 0.18, (r - 0.3) / 0.4) : mix(0.18, 0.0, (r - 0.7) / 0.3));
      vec3 col = mix(uGlowCore, uGlowEdge, smoothstep(0.0, 0.3, r));
      gl_FragColor = vec4(col, a * uGlowAlpha * uOpacity * mix(0.6, 1.0, vK));
      return;
    }
    if (uLit > 0.5) {
      // each point as a small bead, like the paper's Cycles renders of the points: a sphere normal blended
      // with the surface normal, a key light (masked by the baked shadow) with a soft highlight, a sky /
      // ground fill (dimmed by the baked occlusion), and darker rims where neighbouring beads touch
      float r2 = dot(c, c) * 4.0;
      if (r2 > 1.0) discard;
      vec3 sph = vec3(2.0 * c.x, -2.0 * c.y, sqrt(1.0 - r2));
      vec3 nb = normalize(mix(vNv, sph, uBead));
      float ndl = max(dot(nb, vLv), 0.0);
      float spec = pow(max(dot(nb, normalize(vLv + vec3(0.0, 0.0, 1.0))), 0.0), uShine) * uSpec;
      vec3 fill = mix(uGround, uSky, 0.5 + 0.5 * dot(nb, vUpv)) * mix(0.35, 1.0, vLight.x);
      float sh = vLight.y;
      vec3 lin = vAlb * (fill + uKey * ndl * sh * mix(0.7, 1.0, vLight.x)) + uKey * spec * sh;
      lin *= mix(1.0, 0.82, smoothstep(0.5, 1.0, r2)) * uExposure;
      vec3 col = pow(lin / (1.0 + 0.4 * lin), vec3(1.0 / 2.2));
      // saturation, applied last: the look is otherwise unchanged
      float lc = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = clamp(mix(vec3(lc), col, uSat), 0.0, 1.0);
      gl_FragColor = vec4(mix(mix(uTint, unseenFx(col), vFlight), uScanCol, band), uOpacity * mix(0.55, 1.0, vK) * vBurstA);
      return;
    }
    if (dot(c, c) > 0.25) discard;
    gl_FragColor = vec4(mix(unseenFx(vColor), uScanCol, band), uOpacity * mix(0.55, 1.0, vK) * vBurstA);
  }`;

/* The hero's mesh, drawn in the point cloud's scene (same frame and scale): flat normal-map colours, as in the
   mesh viewer, and the other side of the depth scan. */
const HERO_MESH_VERT = /* glsl */`
  varying vec3 vP;
  varying float vDepth;
  void main() {
    vDepth = -position.z;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vP = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }`;
const HERO_MESH_FRAG = /* glsl */`
  uniform float uSoft;
  uniform float uVivid;
  uniform float uScanOn;
  uniform float uScan;
  uniform float uNearMesh;
  uniform float uScanW;
  uniform vec3 uScanCol;
  uniform vec3 uFogCol;
  uniform float uFog;
  varying vec3 vP;
  varying float vDepth;
  vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
  void main() {
    float sd = vDepth - uScan;
    if (uScanOn > 0.5 && ((sd < 0.0) != (uNearMesh > 0.5))) discard;
    vec3 n = normalize(cross(dFdx(vP), dFdy(vP)));
    if (dot(n, -vP) < 0.0) n = -n;
    vec3 v = clamp(n * 0.5 + 0.5, 0.0, 1.0);
    vec3 c = mix(toSRGB(v), v, 0.42 * uVivid);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l), c, 1.0 + 0.22 * uVivid);
    c = mix(c, vec3(l), uSoft * (1.0 - uVivid));
    // volumetric fog: the colour fades towards the page's background with the distance from the camera
    // (the subject sits about one unit away): near-black in dark mode, white in light mode
    float fog = uFog > 0.0 ? min(1.0 - exp(-uFog * max(length(vP) - 0.75, 0.0)), 0.9) : 0.0;
    c = mix(clamp(c, 0.0, 1.0), uFogCol, fog);
    float band = uScanOn * (1.0 - smoothstep(0.0, uScanW, abs(sd)));
    gl_FragColor = vec4(mix(c, uScanCol, band), 1.0);
  }`;

function gauss() { // Box-Muller
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export class CloudViewer {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.frame = this.frame.bind(this);
    this.opts = Object.assign({ mode: 'orbit', fit: 'contain', shift: 0, size: 1.7, count: 0, flowMs: 2600, autoplay: true }, opts);
    this.mode = this.opts.mode;
    this.t = 0; this.playing = false; this.visible = false; this.points = null; this.url = null;
    this.fovx = (this.opts.fovx || 70) * Math.PI / 180;   // data-fovx: known before the file loads (hero photo)
    // depth scan, shared by the points and the hero mesh (off until a mesh is attached)
    this.scanU = { uScanOn: { value: 0 }, uScan: { value: -1e3 }, uNearMesh: { value: 1 }, uScanW: { value: 0.03 },
      uScanCol: { value: new THREE.Color('#ffffff') } };
    this.pointer = { x: 0, y: 0, sx: 0, sy: 0 };
    this.clock = 0;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: STATIC });
    } catch (e) { this.failed = true; this.state('error'); return; }
    this.renderer = renderer;
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.01, 200);
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: true,
      uniforms: {
        uMin: { value: new THREE.Vector3() }, uExt: { value: new THREE.Vector3(1, 1, 1) },
        uT: { value: 0 }, uSize: { value: 2 }, uOpacity: { value: 1 }, uPath: { value: 0 },
        uUnseen: { value: 0 }, uDimTo: { value: new THREE.Color('#000000') },
        uTint: { value: new THREE.Color(this.opts.tint || '#5ee0d6') },
        uMono: { value: this.opts.mono ? 1 : 0 },
        uMonoA: { value: new THREE.Color((this.opts.mono || '#000000,#ffffff').split(',')[0].trim()) },
        uMonoB: { value: new THREE.Color((this.opts.mono || '#000000,#ffffff').split(',')[1].trim()) },
        ...this.scanU,
        uGlow: { value: 0 }, uGlowAlpha: { value: this.opts.glowAlpha ?? 0.3 },
        uXyz: { value: 0 }, uXyzR: { value: new THREE.Vector4() }, uXyzG: { value: new THREE.Vector4() }, uXyzB: { value: new THREE.Vector4() },
        uPastel: { value: 0.15 }, uShade: { value: new THREE.Vector2(0.3, 1.12) },
        uLit: { value: this.opts.lit ? 1 : 0 },
        uLightDir: { value: new THREE.Vector3(-0.62, 0.58, 0.53).normalize() },   // overridden by v2 files' baked light
        uSky: { value: new THREE.Vector3(0.72, 0.78, 0.86) }, uGround: { value: new THREE.Vector3(0.3, 0.28, 0.25) },
        uKey: { value: new THREE.Vector3(1.45, 1.38, 1.25) },
        uBead: { value: 0.6 }, uShine: { value: 28 }, uSpec: { value: 0.3 }, uExposure: { value: 1.2 }, uSat: { value: 1 },
        uGlowCore: { value: new THREE.Color('#c8fff5') }, uGlowEdge: { value: new THREE.Color('#5ee0d6') },
      },
    });
    if (this.mode === 'orbit') {
      const c = this.controls = new OrbitControls(this.camera, canvas);
      c.enableDamping = true; c.dampingFactor = 0.08; c.screenSpacePanning = true; c.zoomToCursor = true;
      c.rotateSpeed = 0.55; c.panSpeed = 0.8; c.zoomSpeed = 0.9; c.minDistance = 0.05; c.maxDistance = 8;
      c.addEventListener('start', () => { this.settle = null; this.fly = null; this.interacted = true; });
    } else if (this.mode === 'hero') {
      window.addEventListener('pointermove', (e) => {
        this.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
        this.pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
      }, { passive: true });
    }
    this.resize = this.resize.bind(this);
    if ('ResizeObserver' in window) new ResizeObserver(this.resize).observe(canvas);
    else window.addEventListener('resize', this.resize);
    this.resize();
    watchVisible(canvas, (v) => { this.visible = v; if (v) this.kick(); }, '200px');
  }

  state(s, extra = {}) {
    const host = this.canvas.closest('.ls-cloud') || this.canvas.parentElement;
    if (host) host.dataset.state = s;
    emit(this.canvas, 'ls:cloud', Object.assign({ state: s }, extra));
  }

  /* keepView: keep the camera and its field of view, and show the points at rest (to compare two versions of the
     same scene from the same viewpoint) */
  async load(url, { keepView = false } = {}) {
    if (this.failed) return;
    this.url = url;
    this.state('loading', { progress: 0 });
    let cloud;
    try {
      cloud = await loadCloud(url, (p) => this.state('loading', { progress: p }));
    } catch (e) { console.warn('[latentsurflo]', e); this.state('error'); return; }
    if (this.url !== url) return;
    this.build(cloud, keepView && !!this.points);
    this.state('ready', { count: this.count });
    if (STATIC) setTimeout(() => this.snapshot(), 700);
  }

  /* Screenshots only (?static): headless browsers do not capture WebGL, so show a still copy. */
  snapshot() {
    this.renderer.render(this.scene, this.camera);
    const c = this.canvas;
    let im = c.parentElement.querySelector(':scope > img.ls-snapshot');
    if (!im) { im = h('img', { class: 'ls-snapshot', alt: '' }); c.after(im); }
    im.src = c.toDataURL();
    Object.assign(im.style, { position: 'absolute', left: c.offsetLeft + 'px', top: c.offsetTop + 'px', width: c.offsetWidth + 'px', height: c.offsetHeight + 'px', pointerEvents: 'none' });
  }

  build(cloud, keepView = false) {
    // narrow screens (phones): 120K points unless the canvas says otherwise (data-count-phone)
    const cap = this.opts.count || (window.innerWidth < 700 ? (this.opts.countPhone || 120000) : cloud.count);
    if (cloud.sorted && cap < cloud.count) cloud = strideCloud(cloud, cap);
    const n = Math.min(cloud.count, cap);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(cloud.pos.subarray(0, n * 3), 3, true));
    geo.setAttribute('aColor', new THREE.BufferAttribute(cloud.col.subarray(0, n * 3), 3, true));
    geo.setAttribute('aLight', new THREE.BufferAttribute(cloud.lit ? cloud.lit.subarray(0, n * 2) : new Uint8Array(n * 2).fill(255), 2, true));
    if (cloud.light) this.material.uniforms.uLightDir.value.set(...cloud.light).normalize();
    geo.setAttribute('aNoise', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    // aStart / aBurst (the hero's burst) and aSeen (unseen geometry) are allocated when used: a missing attribute
    // reads as 0 in the shader, which is what the other modes need
    this.seenFor = null;
    const delay = new Float32Array(n);
    const P = cloud.pos, mn = cloud.min, ex = cloud.ext;
    for (let i = 0; i < n; i++) {
      const x = mn[0] + P[3 * i] / 65535 * ex[0], y = mn[1] + P[3 * i + 1] / 65535 * ex[1], z = mn[2] + P[3 * i + 2] / 65535 * ex[2];
      const d = Math.sqrt(x * x + y * y + (z + 1) * (z + 1));
      delay[i] = Math.min(0.3, 0.2 * Math.random() + 0.04 * d);
    }
    geo.setAttribute('aDelay', new THREE.BufferAttribute(delay, 1));
    if (this.points) { this.scene.remove(this.points); this.points.geometry.dispose(); }
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.scene.add(this.points);
    this.count = n;
    this.cloud = cloud;
    { // depth range of the scene (2nd to 97th percentile), for the hero's depth scan
      const ds = [];
      for (let i = 0; i < n; i += 97) ds.push(-(mn[2] + P[3 * i + 2] / 65535 * ex[2]));
      ds.sort((a, b) => a - b);
      this.depthRange = [ds[Math.floor(ds.length * 0.02)], ds[Math.floor(ds.length * 0.97)]];
    }
    this.material.uniforms.uMin.value.set(...mn);
    this.material.uniforms.uExt.value.set(...ex);
    if (!keepView) this.fovx = cloud.fovx * Math.PI / 180;
    this.resize();
    if (!keepView) this.home(true);
    this.resample();
    if (keepView) { this.playing = false; this.setT(1); } else if (this.opts.autoplay) this.play(); else this.setT(this.t);
  }

  /* New Gaussian noise (the flow's source), then replay. */
  resample() {
    if (!this.points) return;
    const a = this.points.geometry.attributes.aNoise, arr = a.array;
    const s = 0.55;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i] = gauss() * s * 1.25; arr[i + 1] = gauss() * s * 0.7 + 0.25; arr[i + 2] = gauss() * s - 1.05;
    }
    a.needsUpdate = true;
  }
  replay() { this.resample(); this.play(); }
  play() { this.t = 0; this.playing = !reduceMotion; if (reduceMotion) this.t = 1; this.setT(this.t); this.kick(); }
  setT(t) {
    this.t = clamp(t, 0, 1);
    this.material.uniforms.uT.value = this.t;
    emit(this.canvas, 'ls:flow', { t: this.t });
    this.kick();
  }

  /* Camera on a sphere about the orbit target (0, 0, -1): az / el in radians, dist in units of the
     median depth (1 = the input camera's distance). az = el = 0, dist = 1 is the input view. */
  placeAt(az, el, dist = 1) {
    const tgt = new THREE.Vector3(0, 0, -1);
    this.camera.position.set(dist * Math.sin(az) * Math.cos(el), dist * Math.sin(el), -1 + dist * Math.cos(az) * Math.cos(el));
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(tgt);
    if (this.controls) { this.controls.target.copy(tgt); this.controls.update(); }
  }
  /* data-mode="manual": the page drives the camera. The view eases towards the last setView(). */
  setView(az = 0, el = 0, dist = 1, immediate = false) {
    this.viewTarget = { az, el, dist };
    if (immediate || !this.viewCur || reduceMotion) this.viewCur = { az, el, dist };
    this.kick();
  }
  setTint(color) { this.material.uniforms.uTint.value.set(color); this.kick(); }
  /* colours: '#shadow,#light' for two-colour shading by the normal, or null for the normal colours */
  setMono(colors) {
    const u = this.material.uniforms;
    u.uMono.value = colors ? 1 : 0;
    if (colors) { const [a, b] = colors.split(','); u.uMonoA.value.set(a.trim()); u.uMonoB.value.set(b.trim()); }
    this.kick();
  }
  setPointSize(px) { this.opts.size = px; this.resize(); }

  /* Which points the input camera saw: a z-buffer of the input view (16:9, the cloud's horizontal fov) on a
     coarse grid; a point is seen if it is in frame and within 4% of the nearest depth around its cell.
     The others (occluded or out of frame) were generated without any pixel to go on. */
  computeSeen() {
    if (!this.points || this.seenFor === this.cloud) return;
    const c = this.cloud, n = this.count, P = c.pos, mn = c.min, ex = c.ext;
    const tx = Math.tan(this.fovx / 2), ty = tx * 9 / 16, GW = 192, GH = 108;
    const zb = new Float32Array(GW * GH).fill(Infinity), cell = new Int32Array(n), dep = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = mn[0] + P[3 * i] / 65535 * ex[0], y = mn[1] + P[3 * i + 1] / 65535 * ex[1], d = -(mn[2] + P[3 * i + 2] / 65535 * ex[2]);
      cell[i] = -1;
      if (d <= 1e-3) continue;
      const u = (x / d / tx + 1) / 2, v = (1 - y / d / ty) / 2;
      if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;
      const k = Math.floor(v * GH) * GW + Math.floor(u * GW);
      cell[i] = k; dep[i] = d;
      if (d < zb[k]) zb[k] = d;
    }
    const z3 = new Float32Array(GW * GH);
    for (let r = 0; r < GH; r++) for (let q = 0; q < GW; q++) {
      let m = Infinity;
      for (let dr = -1; dr <= 1; dr++) for (let dq = -1; dq <= 1; dq++) {
        const rr = r + dr, qq = q + dq;
        if (rr >= 0 && rr < GH && qq >= 0 && qq < GW) m = Math.min(m, zb[rr * GW + qq]);
      }
      z3[r * GW + q] = m;
    }
    const g = this.points.geometry;
    if (!g.attributes.aSeen) g.setAttribute('aSeen', new THREE.BufferAttribute(new Uint8Array(n), 1, true));
    const a = g.attributes.aSeen;
    for (let i = 0; i < n; i++) a.array[i] = cell[i] >= 0 && dep[i] <= z3[cell[i]] * 1.04 + 0.003 ? 255 : 0;
    a.needsUpdate = true;
    this.seenFor = this.cloud;
  }
  /* on: the points the photo saw fade towards dimTo (the page's background), so the generated ones stand out */
  setUnseen(on, dimTo) {
    if (on) this.computeSeen();
    if (dimTo) this.material.uniforms.uDimTo.value.set(dimTo);
    const u = this.material.uniforms.uUnseen, from = u.value, to = on ? 1 : 0, t0 = performance.now();
    this.unseenOn = on;
    const step = (now) => {
      const k = reduceMotion ? 1 : Math.min(1, (now - t0) / 450);
      u.value = from + (to - from) * k * k * (3 - 2 * k);
      this.kick();
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  /* Orbit viewers: fly the camera to (az, el, dist) around the orbit target (0, 0, -1), the target easing back to
     it too; az / el in radians, dist in median depths (1 = the input camera's distance). Any drag stops it. */
  flyTo(az, el, dist, ms = 1600, done = null) {   // done(): called when the flight ends (not if a drag stops it)
    const T = new THREE.Vector3(0, 0, -1), r0 = this.camera.position.clone().sub(this.controls ? this.controls.target : T);
    const d0 = r0.length() || 1;
    this.fly = { t: 0, ms: reduceMotion ? 1 : ms, az0: Math.atan2(r0.x, r0.z), el0: Math.asin(Math.max(-1, Math.min(1, r0.y / d0))), d0,
      az, el, dist, tgt0: (this.controls ? this.controls.target : T).clone(), done };
    this.settle = null;
    this.kick();
  }

  /* ----- hero: points, photo plane and mesh ----- */
  /* The points start on their own camera rays at depth d0 (seen from the input camera they form a flat image,
     in place), and the flow carries them back to their depths. Call play() after. */
  resampleOnRays(d0 = 1) {
    if (!this.points || !this.cloud) return;
    const a = this.points.geometry.attributes.aNoise, arr = a.array, P = this.cloud.pos, mn = this.cloud.min, ex = this.cloud.ext;
    for (let i = 0, j = 0; j < arr.length; i += 3, j += 3) {
      const x = mn[0] + P[i] / 65535 * ex[0], y = mn[1] + P[i + 1] / 65535 * ex[1], z = mn[2] + P[i + 2] / 65535 * ex[2];
      const k = d0 / Math.max(-z, 1e-3);
      arr[j] = x * k + gauss() * 0.0015; arr[j + 1] = y * k + gauss() * 0.0015; arr[j + 2] = z * k;
    }
    a.needsUpdate = true;
  }
  /* Hero: the points start inside a rectangle of the canvas (CSS px; the photo), on a plane at depth d seen from
     the current camera, and the flow's noise is spread over the whole scene. Then setPath(true), play(). */
  resampleOnCard(rect, d = 1) {
    if (!this.points || !this.cloud) return;
    const w = this.canvas.clientWidth, hh = this.canvas.clientHeight;
    this.applyFov();
    this.camera.updateMatrixWorld();
    const g = this.points.geometry, cnt = g.attributes.position.count;
    if (!g.attributes.aStart) g.setAttribute('aStart', new THREE.BufferAttribute(new Float32Array(cnt * 3), 3));
    if (!g.attributes.aBurst) g.setAttribute('aBurst', new THREE.BufferAttribute(new Float32Array(cnt), 1));
    const st = g.attributes.aStart, arr = st.array, o = this.camera.position, q = new THREE.Vector3();
    const bu = g.attributes.aBurst;
    for (let j = 0; j < arr.length; j += 3) {
      const x = rect.left + Math.random() * rect.width, y = rect.top + Math.random() * rect.height;
      bu.array[j / 3] = 0.05 * Math.random();          // the whole photo bursts at once
      q.set(x / w * 2 - 1, 1 - y / hh * 2, 0.5).unproject(this.camera).sub(o);       // the ray through that pixel
      const t = (-d - o.z) / (q.z || -1e-6);                                         // to the plane z = -d
      arr[j] = o.x + q.x * t; arr[j + 1] = o.y + q.y * t; arr[j + 2] = o.z + q.z * t;
    }
    st.needsUpdate = true; bu.needsUpdate = true;
    this.spreadNoise();
  }
  /* Gaussian noise around the scene's middle (the flow's source), wide enough to fill most of the view but kept
     away from the camera (points very close to it would cover the whole screen) */
  spreadNoise() {
    const a = this.points.geometry.attributes.aNoise, arr = a.array, P = this.cloud.pos, mn = this.cloud.min, ex = this.cloud.ext;
    const xs = [], ys = [], zs = [];
    for (let i = 0; i < arr.length; i += 3 * 101) { xs.push(mn[0] + P[i] / 65535 * ex[0]); ys.push(mn[1] + P[i + 1] / 65535 * ex[1]); zs.push(mn[2] + P[i + 2] / 65535 * ex[2]); }
    const med = (v) => v.sort((p, q) => p - q)[v.length >> 1];
    const c = [med(xs), med(ys), med(zs)];
    const tx = Math.tan(this.fovx / 2) * -c[2];                 // half-width of the view at that depth
    const sg = [tx * 0.62, tx * 0.36, 0.32 * -c[2]];
    for (let j = 0; j < arr.length; j += 3) {
      arr[j] = c[0] + gauss() * sg[0]; arr[j + 1] = c[1] + gauss() * sg[1];
      arr[j + 2] = Math.min(c[2] + gauss() * sg[2], c[2] * 0.5);
    }
    a.needsUpdate = true;
  }
  /* hero path: photo -> noise -> surface in one move (see the vertex shader); off: the usual flow from the noise */
  setPath(on) { this.material.uniforms.uPath.value = on ? 1 : 0; this.kick(); }
  /* Where the input photo (16:9, horizontal fov = the cloud's) falls in the canvas, in CSS px, at the input view. */
  inputFrameRect() {
    const w = this.canvas.clientWidth, hh = this.canvas.clientHeight;
    if (!w || !hh) return null;
    this.applyFov();
    const tx = Math.tan(this.fovx / 2), ty = tx * 9 / 16, P = this.camera.projectionMatrix;
    const pr = (x, y) => { const v = new THREE.Vector4(x, y, -1, 1).applyMatrix4(P); return [(v.x / v.w + 1) / 2 * w, (1 - v.y / v.w) / 2 * hh]; };
    const [l, t] = pr(-tx, ty), [r, b] = pr(tx, -ty);
    return { left: l, top: t, width: r - l, height: b - t };
  }
  /* The mesh of the same scene, in the same frame: a packed mesh (OpenCV axes, scene units) and the scale that
     normalised the cloud (1 / its median depth). */
  async attachMesh(url, scale) {
    const m = await loadPackedMesh(url);
    const pos = new Float32Array(m.pos.length);
    for (let i = 0; i < pos.length; i += 3) { pos[i] = m.pos[i] * scale; pos[i + 1] = -m.pos[i + 1] * scale; pos[i + 2] = -m.pos[i + 2] * scale; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(new THREE.BufferAttribute(m.idx, 1));
    this.meshMaterial = new THREE.ShaderMaterial({ vertexShader: HERO_MESH_VERT, fragmentShader: HERO_MESH_FRAG, side: THREE.DoubleSide,
      uniforms: { ...this.scanU, uSoft: { value: 0.06 }, uVivid: { value: 0 },
        uFogCol: { value: new THREE.Color('#000000') }, uFog: { value: 0 } } });
    this.heroMesh = new THREE.Mesh(geo, this.meshMaterial);
    this.heroMesh.frustumCulled = false;
    this.heroMesh.renderOrder = -1;
    this.scene.add(this.heroMesh);
    this.meshTone();
    this.setScan(-1e3, true);                 // points only, until the page scans
    emit(this.canvas, 'ls:heromesh', { state: 'ready', faces: m.nf });
    return this.heroMesh;
  }
  /* --ls-mesh-vivid (more saturated normals), --ls-mesh-fog (fog density; 0: none) and its colour --ls-fog
     (default: the page's --ls-bg), and --ls-scan (the band's colour), read from the page */
  meshTone() {
    if (this.meshMaterial) {
      const u = this.meshMaterial.uniforms;
      u.uVivid.value = parseFloat(css(this.canvas, '--ls-mesh-vivid', '0')) || 0;
      u.uFog.value = parseFloat(css(this.canvas, '--ls-mesh-fog', '0')) || 0;
      u.uFogCol.value.set(css(this.canvas, '--ls-fog', css(this.canvas, '--ls-bg', '#000000')));
    }
    this.scanU.uScanCol.value.set(css(this.canvas, '--ls-scan', '#ffffff'));
    this.kick();
  }
  /* The plane at depth d: the mesh is drawn on the near side if nearIsMesh, else on the far side. */
  setScan(d, nearIsMesh = true, width) {
    const u = this.scanU;
    u.uScanOn.value = this.heroMesh ? 1 : 0;
    u.uScan.value = d; u.uNearMesh.value = nearIsMesh ? 1 : 0;
    if (width != null) u.uScanW.value = width;
    if (this.heroMesh && this.depthRange) {
      const [lo, hi] = this.depthRange, meshAll = nearIsMesh ? d > hi * 3 : d < lo * 0.3, meshNone = nearIsMesh ? d < lo * 0.3 : d > hi * 3;
      this.heroMesh.visible = !meshNone;
      if (this.points) this.points.visible = !meshAll;
    }
    this.kick();
  }
  /* Lit mode: the point colour (position colours, mono, or normal colours) as an albedo, lit by a sky /
     ground fill and a key light, with the ambient occlusion and shadows baked in v2 cloud files
     (lighting.sky / ground / key: [r, g, b] intensities). Files without baked terms are lit unshadowed. */
  setLit(on, lighting = {}) {
    const u = this.material.uniforms;
    u.uLit.value = on ? 1 : 0;
    if (lighting.sky) u.uSky.value.fromArray(lighting.sky);
    if (lighting.ground) u.uGround.value.fromArray(lighting.ground);
    if (lighting.key) u.uKey.value.fromArray(lighting.key);
    for (const [k, name] of [['bead', 'uBead'], ['shine', 'uShine'], ['spec', 'uSpec'], ['exposure', 'uExposure'], ['saturation', 'uSat']]) {
      if (lighting[k] != null) u[name].value = lighting[k];
    }
    this.kick();
  }
  /* Position colours: coeffs = 12 numbers 'rx,ry,rd,r0, gx,gy,gd,g0, bx,by,bd,b0' (x right, y up, d depth,
     in median-depth units; the subject is near d = 1), or null to go back to normal / mono colours.
     The colour is lit by the normal shading (lo..hi) and lifted towards white by pastel. */
  setXyz(coeffs, { pastel = 0.15, shade = [0.3, 1.12] } = {}) {
    const u = this.material.uniforms;
    const c = typeof coeffs === 'string' ? coeffs.split(/[\s,]+/).filter(Boolean).map(Number) : coeffs;
    u.uXyz.value = c && c.length === 12 ? 1 : 0;
    if (u.uXyz.value) { u.uXyzR.value.fromArray(c, 0); u.uXyzG.value.fromArray(c, 4); u.uXyzB.value.fromArray(c, 8); }
    u.uPastel.value = pastel; u.uShade.value.set(shade[0], shade[1]);
    this.kick();
  }
  /* 'glow': the Surflo page's luminous sprites, added up (colors '#core,#edge', default the site teal);
     'shade' (default): opaque dots, normal colours or setMono() shading. Glow wants a dark background. */
  setStyle(style, colors, alpha) {
    const u = this.material.uniforms, glow = style === 'glow';
    u.uGlow.value = glow ? 1 : 0;
    if (colors) { const [a, b] = colors.split(','); u.uGlowCore.value.set(a.trim()); u.uGlowEdge.value.set(b.trim()); }
    if (alpha != null) u.uGlowAlpha.value = alpha;
    this.material.blending = glow ? THREE.AdditiveBlending : THREE.NormalBlending;
    this.material.depthWrite = !glow;
    // light adds up best on an opaque ground: clear to the page's --ls-bg (transparent again for 'shade')
    if (glow) this.renderer.setClearColor(new THREE.Color(css(this.canvas, '--ls-bg', '#000000')), 1);
    else this.renderer.setClearColor(0x000000, 0);
    this.material.needsUpdate = true;
    this.kick();
  }
  home(animate) {
    if (animate && !reduceMotion && this.mode === 'orbit') this.settle = { t: 0, az: 0.2, el: 0.08 };
    else this.settle = null;
    if (this.mode === 'manual') { this.setView(0, 0, 1, !animate); return; }
    this.placeAt(this.settle ? this.settle.az : 0, this.settle ? this.settle.el : 0);
  }

  applyFov() {
    const cam = this.camera, a = cam.aspect || 16 / 9;
    const fovyIn = 2 * Math.atan(Math.tan(this.fovx / 2) * 9 / 16);
    const fovyFromX = 2 * Math.atan(Math.tan(this.fovx / 2) / a);
    const contain = this.opts.fit !== 'cover';
    // contain: the whole 16:9 input frame is visible; cover: it fills the canvas.
    // Cover never shows less than minFovy x the input's vertical field of view (default 1): on a canvas
    // wider than 16:9 it reveals more of the scene's sides instead of cropping the subject's head and feet.
    const useX = contain ? a < 16 / 9 : a > 16 / 9;
    let fovy = useX ? fovyFromX : fovyIn;
    if (!contain) fovy = Math.max(fovy, fovyIn * (this.opts.minFovy ?? 1));
    cam.fov = fovy * 180 / Math.PI * (this.opts.zoom || 1);
    const w = this.canvas.clientWidth, hh = this.canvas.clientHeight;
    if (this.opts.shift && w) cam.setViewOffset(w, hh, -this.opts.shift * w, 0, w, hh); else cam.clearViewOffset();
    cam.updateProjectionMatrix();
  }
  resize() {
    const w = this.canvas.clientWidth, hh = this.canvas.clientHeight;
    if (!w || !hh || !this.renderer) return;
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, hh, false);
    this.material.uniforms.uSize.value = this.opts.size * pr;
    this.camera.aspect = w / hh;
    this.applyFov();
    this.kick();
  }

  kick() { if (!this.raf && this.visible && this.renderer) { this.last = performance.now(); this.raf = requestAnimationFrame(this.frame); } }
  frame(now) {
    this.raf = 0;
    if (!this.visible || document.hidden) return;
    const dt = Math.min(50, now - this.last); this.last = now;
    this.clock += dt / 1000;
    let busy = false;
    if (this.playing) {
      this.t = Math.min(1, this.t + dt / this.opts.flowMs);
      this.material.uniforms.uT.value = this.t;
      emit(this.canvas, 'ls:flow', { t: this.t });
      if (this.t >= 1) { this.playing = false; emit(this.canvas, 'ls:flowend', {}); }
      busy = true;
    }
    if (this.mode === 'manual') {
      if (!this.viewTarget) this.setView(0, 0, 1, true);
      const c = this.viewCur, g = this.viewTarget, k = 1 - Math.exp(-dt / 140);
      c.az += (g.az - c.az) * k; c.el += (g.el - c.el) * k; c.dist += (g.dist - c.dist) * k;
      this.placeAt(c.az, c.el, c.dist);
      busy = busy || Math.abs(g.az - c.az) + Math.abs(g.el - c.el) + Math.abs(g.dist - c.dist) > 1e-4;
    } else if (this.mode === 'hero') {
      const p = this.pointer;
      p.sx += (p.x - p.sx) * 0.04; p.sy += (p.y - p.sy) * 0.04;
      const sway = reduceMotion ? 0 : Math.sin(this.clock * 0.25) * 0.12;
      this.placeAt(sway + p.sx * 0.14, 0.03 - p.sy * 0.06);
      busy = true;
    } else if (this.fly) {
      const f = this.fly;
      f.t += dt;
      const k = Math.min(1, f.t / f.ms), e = k * k * (3 - 2 * k);
      let daz = f.az - f.az0; daz = Math.atan2(Math.sin(daz), Math.cos(daz));       // the short way round
      const az = f.az0 + daz * e, el = f.el0 + (f.el - f.el0) * e, d = f.d0 + (f.dist - f.d0) * e;
      const tgt = f.tgt0.clone().lerp(new THREE.Vector3(0, 0, -1), e);
      this.camera.position.set(tgt.x + d * Math.sin(az) * Math.cos(el), tgt.y + d * Math.sin(el), tgt.z + d * Math.cos(az) * Math.cos(el));
      this.camera.up.set(0, 1, 0);
      if (this.controls) this.controls.target.copy(tgt);
      this.camera.lookAt(tgt);
      if (k >= 1) { const cb = f.done; this.fly = null; if (cb) cb(); }
      busy = true;
    } else if (this.settle) {
      this.settle.t += dt;
      const e = easeOut(Math.min(1, this.settle.t / 1800));
      this.placeAt(this.settle.az * (1 - e), this.settle.el * (1 - e));
      if (this.settle.t >= 1800) this.settle = null;
      busy = true;
    }
    if (this.controls) busy = this.controls.update() || busy || this.dragging;
    this.renderer.render(this.scene, this.camera);
    // orbit views keep rendering while the controls damp; hero views always animate.
    // Only one frame may be scheduled (a handler of ls:flow can kick() during this frame).
    if ((busy || this.controls) && !this.raf) this.raf = requestAnimationFrame(this.frame);
  }
}

export function initCloud(canvas) {
  if (canvas._lsViewer) return canvas._lsViewer;
  const ds = canvas.dataset;
  const v = new CloudViewer(canvas, {
    mode: ds.mode || 'orbit', fit: ds.fit || 'contain', shift: parseFloat(ds.shift || 0),
    size: parseFloat(ds.size || 1.7), count: parseInt(ds.count || 0, 10), countPhone: parseInt(ds.countPhone || 0, 10), zoom: parseFloat(ds.zoom || 1),
    minFovy: ds.minFovy !== undefined ? parseFloat(ds.minFovy) : undefined,
    tint: ds.tint || css(canvas, '--ls-ours', '#5ee0d6'), flowMs: parseFloat(ds.flowMs || 2600),
    fovx: ds.fovx ? parseFloat(ds.fovx) : undefined,
    autoplay: ds.autoplay !== 'false', mono: ds.mono || null,
    glowAlpha: ds.glowAlpha !== undefined ? parseFloat(ds.glowAlpha) : undefined,
    lit: ds.lit !== undefined,
  });
  if (ds.style === 'glow' && !v.failed) v.setStyle('glow', ds.glow || null);
  if (ds.xyz && !v.failed) v.setXyz(ds.xyz);
  canvas._lsViewer = v;
  const scope = canvas.closest('[data-ls-cloud-scope]') || canvas.parentElement;
  scope.querySelectorAll('[data-ls-resample]').forEach((b) => b.addEventListener('click', () => v.replay()));
  scope.querySelectorAll('[data-ls-home]').forEach((b) => b.addEventListener('click', () => v.home(true)));
  const start = () => v.load(ds.lsCloud);
  if (ds.eager !== undefined) start(); else onceVisible(canvas, start, 0.05, '300px');
  return v;
}

/* =========================================================
   5b. Mesh viewer, shaded like the paper's normal-map renders.

   Flat shading. Colour = sRGB-encode((n + 1) / 2), n the triangle's normal in the VIEWING camera's frame (x right, y up,
   z towards the viewer), with a touch of desaturation. Measured on the mesh renders (Blender writes the
   normal colours as linear light and the AgX view encodes them): a surface facing the camera reads
   (0.74, 0.74, 1.0) lavender, an upward one mint green, one facing right pink, one facing left cyan.
   Since the normal is taken in the viewer's frame, the colours follow the camera as you orbit.

   [data-ls-mesh="cube" | "path/to/mesh.ply"]  host element; the viewer builds its canvas and tools inside.
     data-frame="object" (default: centred, fitted, seen from three quarters) or "camera" (the mesh is in
     the input camera's frame, OpenCV axes, like the clouds; it opens from that camera, data-fovx),
     data-autorotate (slow turn until the first interaction), data-soft (desaturation, default 0.06).
     For a light backdrop, set --ls-mesh-vivid: 1 on the host (e.g. under [data-theme="light"]): less of the
     sRGB lift and more saturation; the viewer re-reads it when <html>'s data-theme or class changes.
   PLY files (binary or ASCII, with or without normals) load through the vendored PLYLoader.
   ========================================================= */
const MESH_VERT = /* glsl */`
  varying vec3 vP;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vP = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }`;
const MESH_FRAG = /* glsl */`
  uniform float uSoft;
  uniform float uVivid;
  varying vec3 vP;
  vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
  void main() {
    // flat shading: the triangle's own normal, from the screen-space derivatives of the view-space position
    // (no vertex normals, no smoothing across triangles)
    vec3 n = normalize(cross(dFdx(vP), dFdy(vP)));
    if (dot(n, -vP) < 0.0) n = -n;             // the normal faces the viewer (as in Cycles): open surfaces, any winding
    vec3 v = clamp(n * 0.5 + 0.5, 0.0, 1.0);
    // dark backgrounds (uVivid = 0): the renders' pale look. Light backgrounds (uVivid = 1): less of the
    // sRGB lift and more saturation, so the faces keep their contrast against white.
    vec3 c = mix(toSRGB(v), v, 0.42 * uVivid);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l), c, 1.0 + 0.22 * uVivid);
    c = mix(c, vec3(l), uSoft * (1.0 - uVivid));
    gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
  }`;

/* Packed meshes (tools/convert_meshes.py): a gzipped 'LSMS' file; see that script for the layout.
   Gzip is undone here (DecompressionStream), unless the server already did it (Content-Encoding). */
const meshCache = new Map();
function fetchBytes(url, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', url);
    xhr.responseType = 'arraybuffer';
    xhr.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 && xhr.response ? resolve(xhr.response) : reject(new Error('HTTP ' + xhr.status)));
    xhr.onerror = () => reject(new Error('network error'));
    xhr.send();
  });
}
export function loadPackedMesh(url, onProgress) {
  if (meshCache.has(url)) return meshCache.get(url);
  const p = (async () => {
    let buf = await fetchBytes(url, onProgress);
    const b0 = new Uint8Array(buf, 0, 2);
    if (b0[0] === 0x1f && b0[1] === 0x8b) buf = await gunzip(buf);
    const dv = new DataView(buf);
    if (dv.getUint32(0, false) !== 0x4c534d53) throw new Error('not an LSMS file');   // 'LSMS'
    const nv = dv.getUint32(8, true), nf = dv.getUint32(12, true);
    const min = [16, 20, 24].map((o) => dv.getFloat32(o, true));
    const ext = [28, 32, 36].map((o) => dv.getFloat32(o, true));
    const fovx = dv.getFloat32(40, true);
    const bytes = new Uint8Array(buf, 44);
    // positions: 2 byte planes of 3 nv u16 values
    const m = 3 * nv, lo = bytes.subarray(0, m), hi = bytes.subarray(m, 2 * m);
    const pos = new Float32Array(m);
    for (let i = 0; i < m; i++) { const c = i % 3; pos[i] = min[c] + ((hi[i] << 8) | lo[i]) / 65535 * ext[c]; }
    // indices: 4 byte planes of 3 nf u32 values
    const k = 3 * nf, o = 2 * m, idx = new Uint32Array(k);
    const p0 = bytes.subarray(o, o + k), p1 = bytes.subarray(o + k, o + 2 * k), p2 = bytes.subarray(o + 2 * k, o + 3 * k), p3 = bytes.subarray(o + 3 * k, o + 4 * k);
    for (let i = 0; i < k; i++) idx[i] = (p0[i] | (p1[i] << 8) | (p2[i] << 16) | (p3[i] << 24)) >>> 0;
    return { nv, nf, fovx, pos, idx };
  })();
  p.catch(() => meshCache.delete(url));
  meshCache.set(url, p);
  while (meshCache.size > 2) meshCache.delete(meshCache.keys().next().value);   // the current mesh and the previous one
  return p;
}

export class MeshViewer {
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this.opts = Object.assign({ frame: 'object', fovx: 60, autorotate: false, soft: 0.06 }, opts);
    this.frame = this.frame.bind(this);
    this.visible = false; this.mesh = null; this.url = null;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: STATIC });
    } catch (e) { this.failed = true; this.state('error'); return; }
    this.renderer = renderer;
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;   // the shader writes display values
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, 16 / 9, 0.01, 100);
    this.material = new THREE.ShaderMaterial({
      vertexShader: MESH_VERT, fragmentShader: MESH_FRAG, side: THREE.DoubleSide,
      uniforms: { uSoft: { value: this.opts.soft }, uVivid: { value: 0 } },
    });
    // the page's light / dark theme: --ls-mesh-vivid (0 or 1) and --ls-mesh-soft, re-read when it changes
    this.tone();
    new MutationObserver(() => this.tone()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
    const c = this.controls = new OrbitControls(this.camera, canvas);
    c.enableDamping = true; c.dampingFactor = 0.08; c.screenSpacePanning = true; c.zoomToCursor = true;
    c.rotateSpeed = 0.6; c.zoomSpeed = 0.9;
    c.autoRotate = !!this.opts.autorotate && !reduceMotion; c.autoRotateSpeed = 0.8;
    c.addEventListener('start', () => { c.autoRotate = false; });
    c.addEventListener('change', () => this.kick());
    if ('ResizeObserver' in window) new ResizeObserver(() => this.resize()).observe(canvas);
    else window.addEventListener('resize', () => this.resize());
    watchVisible(canvas, (v) => { this.visible = v; if (v) this.kick(); }, '200px');
    this.resize();
  }
  state(s, extra = {}) {
    const host = this.canvas.closest('.ls-mesh') || this.canvas.parentElement;
    if (host) host.dataset.state = s;
    emit(this.canvas, 'ls:mesh', Object.assign({ state: s }, extra));
  }
  tone() {
    const u = this.material.uniforms;
    u.uVivid.value = parseFloat(css(this.canvas, '--ls-mesh-vivid', '0')) || 0;
    const soft = parseFloat(css(this.canvas, '--ls-mesh-soft', ''));
    u.uSoft.value = Number.isFinite(soft) ? soft : this.opts.soft;
    this.kick();
  }
  /* keepView: keep the current camera (to compare two versions of the same mesh from the same viewpoint) */
  async load(url, { keepView = false } = {}) {
    if (this.failed) return;
    this.url = url;
    this.state('loading', { progress: 0 });
    let geo;
    try {
      if (!url || url === 'cube') {
        geo = new THREE.BoxGeometry(1, 1, 1);           // placeholder; per-face normals, so flat faces
      } else if (/\.mesh(\.gz)?$/.test(url.split('?')[0])) {   // (a ?v= version token may follow)
        const m = await loadPackedMesh(url, (p) => this.state('loading', { progress: p }));
        if (this.url !== url) return;
        this.state('loading', { progress: 1, decoding: true });
        geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(m.pos.slice(), 3));
        geo.setIndex(new THREE.BufferAttribute(m.idx, 1));   // flat-shaded: no vertex normals needed
        this.robust = false;
        if (m.fovx > 0) { this.opts.frame = 'camera'; this.opts.fovx = m.fovx; }   // in the input camera's frame
        else { this.opts.frame = 'object'; this.robust = true; }                     // e.g. a multi-view scene
      } else {
        const { PLYLoader } = await import(new URL('../../assets/vendor/three/loaders/PLYLoader.js', import.meta.url).href);
        geo = await new Promise((res, rej) => new PLYLoader().load(url, res,
          (e) => { if (e.lengthComputable) this.state('loading', { progress: e.loaded / e.total }); }, rej));
      }
    } catch (e) { console.warn('[latentsurflo] mesh', e); this.state('error'); return; }
    if (this.url !== url) return;
    this.build(geo, keepView && !!this.mesh);
    this.state('ready', { faces: geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3 });
    if (STATIC) setTimeout(() => this.snapshot(), 300);
  }
  build(geo, keepView = false) {
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); }
    if (this.opts.frame === 'camera') {
      // OpenCV camera frame -> three (x, -y, -z), scaled so the median depth is 1 (as the clouds)
      const p = geo.attributes.position, zs = [];
      const step = Math.max(1, Math.floor(p.count / 20000));
      for (let i = 0; i < p.count; i += step) { const z = p.getZ(i); if (z > 0) zs.push(z); }
      zs.sort((a, b) => a - b);
      // keepView (another version of the same scene): reuse the previous scale, so the same camera pose sees
      // exactly the same framing; two meshes of a scene have slightly different median depths
      const k = keepView && this.frameScale ? this.frameScale : 1 / (zs.length ? zs[zs.length >> 1] : 1);
      this.frameScale = k;
      geo.applyMatrix4(new THREE.Matrix4().makeScale(k, -k, -k));   // also rotates the normals
    } else if (this.robust) {
      // a whole scene: centre on the median vertex and scale by a robust radius, so stray outer geometry
      // (background crops) does not shrink the subject
      const p = geo.attributes.position, step = Math.max(1, Math.floor(p.count / 30000)), xs = [], ys = [], zs = [];
      for (let i = 0; i < p.count; i += step) { xs.push(p.getX(i)); ys.push(p.getY(i)); zs.push(p.getZ(i)); }
      const med = (a) => a.sort((u, v) => u - v)[a.length >> 1];
      const c = [med(xs), med(ys), med(zs)];
      const ds = xs.map((x, i) => Math.hypot(x - c[0], ys[i] - c[1], zs[i] - c[2])).sort((u, v) => u - v);
      const r = ds[Math.floor(ds.length * 0.6)] || 1;
      geo.translate(-c[0], -c[1], -c[2]);
      geo.scale(1 / r, 1 / r, 1 / r);
    } else {
      geo.computeBoundingSphere();
      const s = geo.boundingSphere;
      geo.translate(-s.center.x, -s.center.y, -s.center.z);
      geo.scale(1 / s.radius, 1 / s.radius, 1 / s.radius);
    }
    this.mesh = new THREE.Mesh(geo, this.material);
    this.scene.add(this.mesh);
    if (keepView) { this.applyFov(); this.kick(); } else this.home();
  }
  home() {
    const c = this.controls;
    if (this.opts.frame === 'camera') {
      c.autoRotate = false;
      this.camera.position.set(0, 0, 0); c.target.set(0, 0, -1);
    } else {
      // three-quarter view of the unit sphere with margin; a whole scene (robust framing) from closer and lower
      const [az, el, d] = this.robust ? [0.42, 0.3, 1.75] : [0.62, 0.42, 3.7];
      this.camera.position.set(d * Math.sin(az) * Math.cos(el), d * Math.sin(el), d * Math.cos(az) * Math.cos(el));
      c.target.set(0, 0, 0);
    }
    this.camera.up.set(0, 1, 0);
    this.applyFov();
    c.update();
    this.kick();
  }
  applyFov() {
    const a = this.camera.aspect || 16 / 9;
    if (this.opts.frame === 'camera') {
      const fx = this.opts.fovx * Math.PI / 180;
      this.camera.fov = 2 * Math.atan(Math.tan(fx / 2) / Math.min(a, 16 / 9)) * 180 / Math.PI;
    } else {
      this.camera.fov = a < 1 ? 2 * Math.atan(Math.tan(35 * Math.PI / 360) / a) * 180 / Math.PI : 35;
    }
    this.camera.updateProjectionMatrix();
  }
  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h || !this.renderer) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.applyFov();
    this.kick();
  }
  kick() { if (!this.raf && this.visible && this.renderer) this.raf = requestAnimationFrame(this.frame); }
  frame() {
    this.raf = 0;
    if (!this.visible || document.hidden) return;
    // controls.update() fires 'change', whose listener kicks a frame: only ever keep one scheduled,
    // otherwise every frame schedules two and the count doubles each frame
    const moving = this.controls.update();
    this.renderer.render(this.scene, this.camera);
    if ((moving || this.controls.autoRotate) && !this.raf) this.raf = requestAnimationFrame(this.frame);
  }
  snapshot() { CloudViewer.prototype.snapshot.call(this); }
}

export function buildMeshViewer(host) {
  if (host._lsMesh) return host._lsMesh;
  const ds = host.dataset;
  // data-ls-mesh: 'cube', a file, or a scene id of ls-data (SCENES[id].mesh3d); data-meshes="id,id,..." adds a
  // scene switcher (the gallery's pill buttons, so the page's styles apply) right before the viewer;
  // data-mesh-sets="key,key" (ls-data MESH_SETS) adds a switch between candidate sets of meshes
  const sets = (ds.meshSets ? ds.meshSets.split(',').map((x) => x.trim()) : []).filter((k) => D.MESH_SETS.some((m) => m.key === k));
  let set = sets[0] || null;
  // the key of the mesh a scene shows in a set: the set's own; without sets, 'paper' (or its only one); in a set of
  // earlier candidates, a scene with a single earlier mesh shows it whatever the set
  const keyOf = (k, st = set) => {
    const sc = D.SCENES[k], m = sc && sc.mesh3d;
    if (!m || typeof m === 'string') return null;
    if (!st) return m.paper ? 'paper' : Object.keys(m)[0];
    if (m[st]) return st;
    const prev = Object.keys(m).filter((x) => x !== 'paper');
    return st !== 'paper' && prev.length === 1 ? prev[0] : null;
  };
  const fileOf = (k, st = set) => {
    const m = D.SCENES[k] && D.SCENES[k].mesh3d;
    if (typeof m === 'string') return m;
    const key = keyOf(k, st);
    return key ? m[key] : null;
  };
  const resolve = (k) => fileOf(k) || (D.SCENES[k] ? null : k);
  const canvas = h('canvas', { class: 'ls-mesh-canvas', 'aria-label': ds.label || 'Mesh in 3D: drag to orbit, scroll to zoom' });
  const status = h('span', { class: 'ls-mesh-status ls-cloud-status' });   // reuses the pages' cloud-viewer styles
  host.classList.add('ls-mesh');
  host.append(canvas, status,
    h('div', { class: 'ls-mesh-tools' }, h('button', { type: 'button', class: 'ls-mesh-btn ls-cloud-btn', 'data-ls-mesh-home': true }, 'Input view')),
    h('span', { class: 'ls-mesh-hint ls-cloud-hint' }, 'drag to orbit \u00b7 scroll to zoom \u00b7 right-drag to pan'));
  const v = new MeshViewer(canvas, {
    frame: ds.frame || 'object', fovx: parseFloat(ds.fovx || 60), autorotate: ds.autorotate !== undefined,
    soft: ds.soft !== undefined ? parseFloat(ds.soft) : 0.06,
  });
  host._lsMesh = v;
  canvas.addEventListener('ls:mesh', (e) => {
    const d = e.detail;
    status.textContent = d.state === 'loading' ? (d.decoding ? 'preparing mesh' : `loading mesh ${Math.round((d.progress || 0) * 100)}%`)
      : d.state === 'error' ? 'WebGL or the file is unavailable' : '';
  });
  host.querySelector('[data-ls-mesh-home]').addEventListener('click', () => v.home());
  let cur = ds.lsMesh;
  const ids = ds.meshes ? ds.meshes.split(',').map((x) => x.trim()).filter((k) => D.SCENES[k] && D.SCENES[k].mesh3d) : [];
  let pills = null, setBar = null;
  const paint = () => {
    if (pills) pills.querySelectorAll('button').forEach((b) => {
      const k = b.dataset.k, ok = !!fileOf(k), on = k === cur;
      b.disabled = !ok;
      b.title = ok ? '' : 'No mesh of this scene in this set';
      b.classList.toggle('is-active', on); b.setAttribute('aria-selected', on);
      const n = D.SCENES[k].views;
      b.querySelector('.lsg-pill-views').textContent = n === 1 ? '1 view' : `${n} views`;
    });
    if (setBar) {
      setBar.querySelectorAll('button').forEach((b) => { const on = b.dataset.k === set; b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', on); });
      const key = keyOf(cur);   // a scene shown with its single earlier mesh: which one
      setBar.querySelector('.ls-mesh-sets-note').textContent = key && key !== set ? `this scene: ${key}` : '';
    }
    emit(host, 'ls:meshscene', { id: cur, set });
  };
  if (sets.length > 1) {
    setBar = h('div', { class: 'lsg-modes ls-mesh-sets', role: 'group', 'aria-label': 'Mesh set' },
      h('span', { class: 'ls-mesh-sets-label' }, 'Mesh set'));
    sets.forEach((k) => setBar.append(h('button', { type: 'button', class: 'lsg-mode', 'data-k': k,
      onclick: () => {
        if (set === k) return;
        set = k;
        // the same scene, from the same viewpoint, in the other set (or the first scene this set has)
        if (fileOf(cur)) v.load(resolve(cur), { keepView: true });
        else { cur = ids.find((x) => fileOf(x)) || cur; v.load(resolve(cur)); }
        paint();
      } }, D.MESH_SETS.find((m) => m.key === k).label)));
    setBar.append(h('span', { class: 'ls-mesh-sets-label ls-mesh-sets-note' }));
    host.before(setBar);
  }
  if (ids.length) {
    // data-groups: the list in two groups, one image / 16 views (as the riso pages' gallery)
    const grouped = 'groups' in ds;
    pills = h('div', { class: 'lsg-pills ls-mesh-pills' + (grouped ? ' is-grouped' : ''), role: 'tablist', 'aria-label': 'Mesh' });
    const pill = (k) => h('button', { type: 'button', class: 'lsg-pill', role: 'tab', 'data-k': k,
      onclick: () => { if (cur === k || !fileOf(k)) return; cur = k; paint(); v.load(resolve(cur)); } },
      h('span', { class: 'lsg-pill-label' }, D.SCENES[k].label), h('span', { class: 'lsg-pill-views' }));
    if (grouped) {
      [['From one image', ids.filter((k) => D.SCENES[k].views === 1)], ['From 16 views', ids.filter((k) => D.SCENES[k].views > 1)]]
        .filter(([, list]) => list.length)
        .forEach(([name, list]) => pills.append(h('div', { class: 'lsg-group' }, h('p', { class: 'lsg-group-head' }, name), h('div', { class: 'lsg-group-pills' }, list.map(pill)))));
    } else ids.forEach((k) => pills.append(pill(k)));
    host.before(pills);
  }
  paint();
  onceVisible(host, () => v.load(resolve(cur) || 'cube'), 0.05, '300px');
  return v;
}

/* =========================================================
   6. The ambiguity toy (2D): an object seen from one camera.
      Its front is seen; its back is not, and two shapes are
      plausible (A: short and round, B: long and sloping).
      'surflo' : one regressed latent -> each point picks its own
                 surface: the marginal, a thick fog.
      'latent' : sample the latent first -> every point lands on
                 the one surface it describes.
   ========================================================= */
export function initAmbiguity(host) {
  if (host._lsAmb) return host._lsAmb;
  const variant = host.dataset.lsAmbiguity;
  const canvas = host.querySelector('canvas') || host.appendChild(h('canvas'));
  const ctx = canvas.getContext('2d');
  const N = parseInt(host.dataset.points || 1100, 10);
  // data-spread (Surflo only): how thick its shells are, 1 = the default; it scales each point's own surface draw
  // (shift and length of the back) and its jitter
  const spread = variant === 'surflo' ? Math.max(0.2, parseFloat(host.dataset.spread || '1')) : 1;
  const pts = Array.from({ length: N }, () => ({ x0: 0, y0: 0, x1: 0, y1: 0, d: 0, c: 0 }));
  let W = 0, H = 0, S = 1, t = 1, playing = false, raf = 0, visible = false, hold = 0, sampleNo = 0;
  let current = { surf: 'A', h: 0.2, dz: 0 };
  // world: x in [-1.6, 1.6], y in [-1, 1] (y up)
  const cx = 0.05, base = -0.55, top = 0.34;
  const front = (u, dz) => { // quadratic Bezier from the base to the top, seen by the camera
    const p0 = [cx - 0.42 + dz, base], p1 = [cx - 0.50 + dz, 0.22], p2 = [cx - 0.04 + dz, top];
    const a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, c = u * u;
    return [a * p0[0] + b * p1[0] + c * p2[0], a * p0[1] + b * p1[1] + c * p2[1]];
  };
  const back = (u, hh, dz) => { // from the top down to the ground, behind: hh in [0,1], A ~ 0.15, B ~ 0.85
    const len = 0.18 + 0.95 * hh;
    const p0 = [cx - 0.04 + dz, top], p1 = [cx + 0.18 + len * (0.35 + 0.6 * (1 - hh)) + dz, top - 0.05 + 0.25 * (1 - hh)], p2 = [cx + len + dz, base];
    const a = (1 - u) * (1 - u), b = 2 * (1 - u) * u, c = u * u;
    return [a * p0[0] + b * p1[0] + c * p2[0], a * p0[1] + b * p1[1] + c * p2[1]];
  };
  const HA = 0.12, HB = 0.88;
  const drawShape = (own = false) => {   // own: a point's own surface (Surflo), with its spread
    const surf = Math.random() < 0.5 ? 'A' : 'B', k = own ? spread : 1;
    return { surf, h: clamp((surf === 'A' ? HA : HB) + gauss() * 0.05 * Math.sqrt(k), 0, 1), dz: gauss() * 0.035 * k };
  };
  const target = (p, latent) => {
    // per point: which part (ground / front / back) and where along it
    const r = Math.random();
    let s = latent;
    if (variant === 'surflo') s = drawShape(true); // each point draws its own surface: the marginal
    const jitter = variant === 'surflo' ? 0.006 * Math.pow(spread, 1.3) : 0.0035;
    let x, y, c = 0;
    if (r < 0.42) { // ground, on both sides
      x = -1.25 + Math.random() * 2.75; y = base; c = 0;
      const backEnd = cx + 0.18 + 0.95 * s.h + s.dz;
      if (x > cx - 0.45 + s.dz && x < backEnd) { x = Math.random() < 0.5 ? -1.25 + Math.random() * (cx + 0.8) : backEnd + Math.random() * (1.5 - backEnd); }
      if (x > cx + 0.1) c = 3; // ground behind the object: unseen
    } else if (r < 0.66) { [x, y] = front(Math.random(), s.dz); c = 1; }
    else { [x, y] = back(Math.random(), s.h, s.dz); c = s.surf === 'A' ? 2 : 4; }
    p.x1 = x + gauss() * jitter; p.y1 = y + gauss() * jitter; p.c = c;
  };
  const sample = () => {
    current = drawShape();
    sampleNo++;
    for (const p of pts) {
      p.x0 = cx + 0.1 + gauss() * 0.5; p.y0 = -0.1 + gauss() * 0.42;
      p.d = Math.random() * 0.35;
      target(p, current);
    }
    t = 0; playing = !reduceMotion; if (reduceMotion) t = 1;
    hold = 0;
    emit(host, 'ls:sample', variant === 'latent' ? { surface: current.surf, h: current.h, n: sampleNo } : { surface: 'mixture', n: sampleNo });
    kick();
  };
  const resize = () => {
    const r = canvas.getBoundingClientRect();
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    W = r.width; H = r.height;
    if (!W || !H) return;
    canvas.width = Math.round(W * pr); canvas.height = Math.round(H * pr);
    ctx.setTransform(pr, 0, 0, pr, 0, 0);
    S = Math.min(W / 3.25, H / 1.32);
    draw();
  };
  const X = (x) => W / 2 + (x + 0.02) * S, Y = (y) => H / 2 - (y + 0.1) * S;
  const curvePath = (fn, n = 40) => { ctx.beginPath(); for (let i = 0; i <= n; i++) { const [x, y] = fn(i / n); i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y)); } };
  const draw = () => {
    if (!W) return;
    const col = {
      bg: css(host, '--ls-bg', '#0b0d10'), fg: css(host, '--ls-fg', '#e8e8e8'), muted: css(host, '--ls-muted', '#8a8f98'),
      grid: css(host, '--ls-grid', 'rgba(255,255,255,0.08)'), a: css(host, '--ls-a', '#6cc6ff'), b: css(host, '--ls-b', '#ff7a90'),
      amber: css(host, '--ls-amber', '#ffc857'), lav: css(host, '--ls-lav', '#b89cff'),
    };
    ctx.clearRect(0, 0, W, H);
    // camera and its view
    const cam = [-1.42, 0.0];
    const topPt = front(1, 0);
    ctx.save();
    ctx.globalAlpha = 0.07; ctx.fillStyle = col.fg;
    ctx.beginPath(); ctx.moveTo(X(cam[0]), Y(cam[1]));
    const far = 3.2, dir = [topPt[0] - cam[0], topPt[1] - cam[1]];
    ctx.lineTo(X(cam[0] + dir[0] * far), Y(cam[1] + dir[1] * far));
    ctx.lineTo(X(cam[0] + 3), Y(base)); ctx.lineTo(X(cam[0] + 0.3), Y(base)); ctx.closePath(); ctx.fill();
    ctx.restore();
    // the shadow: what the camera cannot see
    const tEnd = (1.55 - cam[0]) / dir[0];
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(X(topPt[0]), Y(topPt[1])); ctx.lineTo(X(1.55), Y(cam[1] + dir[1] * tEnd)); ctx.lineTo(X(1.55), Y(base)); ctx.lineTo(X(cx - 0.1), Y(base)); ctx.closePath();
    ctx.clip();
    ctx.strokeStyle = col.grid; ctx.lineWidth = 1;
    for (let k = -H; k < W; k += 7) { ctx.beginPath(); ctx.moveTo(k, H); ctx.lineTo(k + H, 0); ctx.stroke(); }
    ctx.restore();
    // camera glyph
    ctx.save();
    ctx.translate(X(cam[0]), Y(cam[1]));
    ctx.fillStyle = col.fg; ctx.globalAlpha = 0.9;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-14, -9); ctx.lineTo(-14, 9); ctx.closePath(); ctx.fill();
    ctx.fillRect(-30, -8, 16, 16);
    ctx.restore();
    // the two plausible backs, as thin dashed guides
    ctx.save();
    ctx.setLineDash([3, 4]); ctx.lineWidth = 1.2;
    ctx.strokeStyle = col.a; ctx.globalAlpha = 0.55; curvePath((u) => back(u, HA, 0)); ctx.stroke();
    ctx.strokeStyle = col.b; curvePath((u) => back(u, HB, 0)); ctx.stroke();
    ctx.restore();
    // labels
    ctx.save();
    ctx.font = `500 ${Math.max(10, Math.round(S * 0.075))}px ${css(host, '--ls-font-mono', 'ui-monospace, Menlo, monospace')}`;
    ctx.fillStyle = col.muted; ctx.textBaseline = 'middle';
    ctx.fillText('camera', Math.max(4, X(cam[0]) - 34), Y(cam[1]) + 22);
    ctx.fillText('seen', X(cx - 0.78), Y(0.12));
    ctx.fillText('unseen', X(0.98), Y(0.0));
    const [ax, ay] = back(0.45, HA, 0), [bx, by] = back(0.55, HB, 0);
    ctx.fillStyle = col.a; ctx.fillText('A', X(ax) + 6, Y(ay) - 10);
    ctx.fillStyle = col.b; ctx.fillText('B', X(bx) + 8, Y(by) - 8);
    ctx.restore();
    // points
    const colors = [col.fg, col.fg, col.a, col.muted, col.b];
    const r = Math.max(1.1, S * 0.0085);
    for (let k = 0; k < 5; k++) {
      ctx.fillStyle = colors[k];
      ctx.beginPath();
      for (const p of pts) {
        if (p.c !== k) continue;
        const q = clamp((t - p.d) / 0.65, 0, 1), e = ease(q);
        const x = p.x0 + (p.x1 - p.x0) * e, y = p.y0 + (p.y1 - p.y0) * e;
        ctx.moveTo(X(x) + r, Y(y));
        ctx.arc(X(x), Y(y), r, 0, 6.2832);
      }
      ctx.globalAlpha = k === 3 ? 0.7 : 0.92;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };
  const loop = (now) => {
    raf = 0;
    if (!visible) return;
    const dt = Math.min(50, now - (loop.last || now)); loop.last = now;
    if (playing) { t = Math.min(1, t + dt / 1700); if (t >= 1) playing = false; }
    else if (host.dataset.auto) { hold += dt; if (hold > parseFloat(host.dataset.auto)) { sample(); } }
    draw();
    // sample() kicks a frame from inside this loop: keep only one scheduled
    if ((playing || host.dataset.auto) && !raf) raf = requestAnimationFrame(loop);
  };
  function kick() { if (!raf && visible) { loop.last = performance.now(); raf = requestAnimationFrame(loop); } }
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(canvas); else window.addEventListener('resize', resize);
  watchVisible(host, (v) => { visible = v; if (v) kick(); });
  const api = { sample, redraw: draw, get current() { return current; } };
  host._lsAmb = api;
  resize();
  onceVisible(host, sample, 0.3);
  return api;
}

/* =========================================================
   7. Charts (SVG). Identity never rests on colour alone:
      lines carry a marker shape and a dash, bars a label.
   ========================================================= */
const SVGNS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}, parent) => {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, v);
  if (parent) parent.append(el);
  return el;
};
const f1 = (v) => Number(v).toFixed(1);
const MARK = { ours: 'circle', surflo: 'diamond', base1: 'square', base2: 'triangle', base3: 'cross' };
const DASH = { ours: null, surflo: null, base1: '6 4', base2: '2 4', base3: '9 3 2 3' };
function marker(g, kind, x, y, r, cls) {
  switch (kind) {
    case 'circle': return s('circle', { cx: x, cy: y, r, class: cls }, g);
    case 'square': return s('rect', { x: x - r * 0.85, y: y - r * 0.85, width: r * 1.7, height: r * 1.7, rx: 1.5, class: cls }, g);
    case 'diamond': return s('path', { d: `M${x} ${y - r * 1.2}L${x + r * 1.2} ${y}L${x} ${y + r * 1.2}L${x - r * 1.2} ${y}Z`, class: cls }, g);
    case 'triangle': return s('path', { d: `M${x} ${y - r * 1.1}L${x + r} ${y + r * 0.8}L${x - r} ${y + r * 0.8}Z`, class: cls }, g);
    default: return s('path', { d: `M${x - r} ${y - r}L${x + r} ${y + r}M${x + r} ${y - r}L${x - r} ${y + r}`, class: cls + ' is-stroke' }, g);
  }
}
function tipLayer(host) {
  let tip = host.querySelector(':scope > .ls-tip');
  if (!tip) { tip = h('div', { class: 'ls-tip', role: 'status' }); host.append(tip); }
  return {
    show(html, x, y) { tip.innerHTML = html; tip.style.left = x + 'px'; tip.style.top = y + 'px'; tip.classList.add('is-on'); },
    hide() { tip.classList.remove('is-on'); },
  };
}

/* Line chart over the view counts. */
function lineChart(host, cfg) {
  host.innerHTML = '';
  const narrow = host.clientWidth > 0 && host.clientWidth < 520;
  const W = narrow ? 470 : 640, H = cfg.height || (narrow ? 330 : 370), m = { l: 40, r: narrow ? 128 : 132, t: 34, b: 44 };
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ls-chart-svg', role: 'img', 'aria-label': cfg.aria });
  host.append(svg);
  const xs = cfg.x, n = xs.length;
  const X = (i) => m.l + (i / (n - 1)) * (W - m.l - m.r);
  const [y0, y1] = cfg.yDomain;
  const Y = (v) => H - m.b - ((v - y0) / (y1 - y0)) * (H - m.t - m.b);
  const grid = s('g', { class: 'ls-grid' }, svg);
  for (const v of cfg.yTicks) {
    s('line', { x1: m.l, x2: W - m.r + 8, y1: Y(v), y2: Y(v) }, grid);
    s('text', { x: m.l - 10, y: Y(v), class: 'ls-tick', 'text-anchor': 'end', 'dominant-baseline': 'middle' }, grid).textContent = v;
  }
  xs.forEach((x, i) => { s('text', { x: X(i), y: H - m.b + 22, class: 'ls-tick', 'text-anchor': 'middle' }, grid).textContent = x; });
  s('text', { x: (m.l + W - m.r) / 2, y: H - 4, class: 'ls-axis-label', 'text-anchor': 'middle' }, svg).textContent = cfg.xLabel;
  s('text', { x: m.l - 36, y: 12, class: 'ls-axis-label' }, svg).textContent = cfg.yLabel;
  const order = cfg.series.slice().reverse(); // ours drawn last, on top
  const groups = [];
  for (const key of order) {
    const role = D.METHODS[key].role, vals = cfg.data[key];
    const g = s('g', { class: `ls-series r-${role}`, 'data-key': key }, svg);
    const d = vals.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('');
    const path = s('path', { d, class: 'ls-line' + (DASH[role] ? '' : ' is-draw'), 'stroke-dasharray': DASH[role] }, g);
    vals.forEach((v, i) => marker(g, MARK[role], X(i), Y(v), role === 'ours' ? 4.6 : 3.8, 'ls-mark'));
    groups.push({ key, g, path, vals });
  }
  // direct labels at the right end, nudged apart
  const ends = cfg.series.map((key) => ({ key, y: Y(cfg.data[key][n - 1]) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 15) ends[i].y = ends[i - 1].y + 15;
  for (const e of ends) {
    const role = D.METHODS[e.key].role;
    const t = s('text', { x: X(n - 1) + 14, y: e.y, class: `ls-end-label r-${role}`, 'dominant-baseline': 'middle' }, svg);
    const name = narrow ? D.METHODS[e.key].label.replace(' + fusion', '') : D.METHODS[e.key].label;
    t.textContent = `${name}  ${f1(cfg.data[e.key][n - 1])}`;
  }
  // hover: a column per view count
  const tip = tipLayer(host);
  const hover = s('g', { class: 'ls-hover' }, svg);
  const guide = s('line', { y1: m.t, y2: H - m.b, class: 'ls-guide' }, hover);
  xs.forEach((x, i) => {
    const r = s('rect', { x: X(i) - (W - m.l - m.r) / (2 * (n - 1)), y: m.t, width: (W - m.l - m.r) / (n - 1), height: H - m.t - m.b, fill: 'transparent' }, svg);
    r.addEventListener('pointerenter', () => {
      guide.setAttribute('x1', X(i)); guide.setAttribute('x2', X(i)); hover.classList.add('is-on');
      const rows = cfg.series.map((k) => [k, cfg.data[k][i]]).sort((a, b) => cfg.lowerBetter ? a[1] - b[1] : b[1] - a[1]);
      const box = host.getBoundingClientRect(), sb = svg.getBoundingClientRect();
      tip.show(`<b>${x} ${cfg.xUnit || ''}</b>` + rows.map(([k, v]) => `<span class="r-${D.METHODS[k].role}"><i></i>${D.METHODS[k].label}<em>${f1(v)}</em></span>`).join(''),
        (X(i) / W) * sb.width + sb.left - box.left, (m.t / H) * sb.height + sb.top - box.top);
    });
    r.addEventListener('pointerleave', () => { hover.classList.remove('is-on'); tip.hide(); });
  });
  // draw-in
  if (!reduceMotion) {
    groups.forEach(({ path }) => { const L = path.getTotalLength(); path.style.setProperty('--len', Math.ceil(L) + 1); });
    host.classList.add('ls-chart-pre');
    onceVisible(host, () => host.classList.add('ls-chart-in'), 0.35);
  }
}

/* Horizontal bars, one row per method. */
function barChart(host, cfg) {
  host.innerHTML = '';
  const narrow = host.clientWidth > 0 && host.clientWidth < 520;
  const rows = cfg.rows, W = narrow ? 440 : 640, rowH = cfg.rowH || 34, m = { l: cfg.left || 170, r: narrow ? 52 : 64, t: cfg.title ? 30 : 8, b: 8 };
  const H = m.t + rows.length * rowH + m.b;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ls-chart-svg ls-bars', role: 'img', 'aria-label': cfg.aria });
  host.append(svg);
  if (cfg.title) s('text', { x: 0, y: 14, class: 'ls-axis-label' }, svg).textContent = cfg.title;
  const max = cfg.max || Math.max(...rows.map((r) => r.v));
  const X = (v) => m.l + (v / max) * (W - m.l - m.r);
  const tip = tipLayer(host);
  rows.forEach((r, i) => {
    const y = m.t + i * rowH;
    const g = s('g', { class: `ls-bar-row r-${r.role || 'base1'}${r.ref ? ' is-ref' : ''}` }, svg);
    s('text', { x: m.l - 12, y: y + rowH / 2, class: 'ls-bar-label', 'text-anchor': 'end', 'dominant-baseline': 'middle' }, g).textContent = r.label;
    s('rect', { x: m.l, y: y + rowH * 0.22, width: W - m.l - m.r, height: rowH * 0.56, rx: 3, class: 'ls-bar-track' }, g);
    const bar = s('rect', { x: m.l, y: y + rowH * 0.22, width: Math.max(2, X(r.v) - m.l), height: rowH * 0.56, rx: 3, class: 'ls-bar' }, g);
    bar.style.setProperty('--w', Math.max(2, X(r.v) - m.l));
    const txt = r.text || (cfg.dec != null ? Number(r.v).toFixed(cfg.dec) : f1(r.v));
    s('text', { x: X(r.v) + 8, y: y + rowH / 2, class: 'ls-bar-value', 'dominant-baseline': 'middle' }, g).textContent = txt;
    const hit = s('rect', { x: 0, y, width: W, height: rowH, fill: 'transparent' }, g);
    hit.addEventListener('pointerenter', () => {
      const box = host.getBoundingClientRect(), sb = svg.getBoundingClientRect();
      tip.show(`<b>${r.label}</b><span>${cfg.metric}<em>${txt}</em></span>`, (X(r.v) / W) * sb.width + sb.left - box.left, ((y) / H) * sb.height + sb.top - box.top);
    });
    hit.addEventListener('pointerleave', () => tip.hide());
  });
  if (!reduceMotion) { host.classList.add('ls-chart-pre'); onceVisible(host, () => host.classList.add('ls-chart-in'), 0.35); }
}

const chartHosts = new Set();
let chartW = window.innerWidth;
window.addEventListener('resize', () => {
  clearTimeout(initChart.tid);
  initChart.tid = setTimeout(() => {
    const was = chartW < 560, now = window.innerWidth < 560;
    chartW = window.innerWidth;
    if (was !== now) chartHosts.forEach((c) => { initChart(c); c.classList.add('ls-chart-in'); });
  }, 200);
});

/* A legend entry: the method's line and marker, then its name */
function legendItem(key) {
  const role = D.METHODS[key].role;
  const sw = document.createElementNS(SVGNS, 'svg');
  sw.setAttribute('viewBox', '0 0 26 12'); sw.setAttribute('class', `ls-legend-sw r-${role} m-${key}`);
  s('line', { x1: 1, y1: 6, x2: 25, y2: 6, class: 'ls-line', 'stroke-dasharray': DASH[role] }, sw);
  marker(sw, MARK[role], 13, 6, 3.4, 'ls-mark');
  return h('span', { class: `ls-legend-item r-${role} m-${key}` }, sw, D.METHODS[key].label);
}

/* A mosaic of small spider graphs: data-ls-spiders="sv:f1,mv:precision,...,legend" (set:metric per cell, in
   reading order; 'legend' is the cell for the shared legend). */
const SPIDER_ORDER = ['ours', 'surflo', 'omega', 'vggt', 'da3', 'nova3r', 'volfill'];   // the paper's legends
const BETTER = { f1: '\u2191', precision: '\u2191', recall: '\u2191', spread: '\u2193', normal_err: '\u2193' };   // higher / lower is better
export function buildSpiderMosaic(host) {
  host.innerHTML = '';
  const GROUP = { sv: 'One image', mv: '16 views' };
  host.dataset.lsSpiders.split(',').map((c) => c.trim()).forEach((cell) => {
    if (cell === 'legend') {
      const groups = [['Both', ['ours', 'surflo']], ['16 views', ['omega', 'vggt', 'da3']], ['One image', ['nova3r', 'volfill']]];
      host.append(h('div', { class: 'ls-spider-cell is-legend ls-chart' },
        groups.map(([name, keys]) => h('div', { class: 'ls-legend-group' }, h('p', { class: 'ls-legend-head' }, name), h('div', { class: 'ls-legend' }, keys.map(legendItem)))),
        h('p', { class: 'ls-legend-note' }, '\u2191 higher is better, \u2193 lower is better. Each axis is normalized by the best method on that benchmark (for \u2193, the best value divided by the method\u2019s), so the outer ring is the best.')));
      return;
    }
    const [setKey, metric] = cell.split(':'), m = D.SPIDERS[setKey] && D.SPIDERS[setKey][metric];
    if (!m) return;
    const plot = h('div', { class: 'ls-chart ls-spider-plot' });
    host.append(h('div', { class: 'ls-spider-cell' },
      h('p', { class: 'ls-spider-head' }, h('b', {}, m.label, ' ', h('span', { class: 'ls-dir' }, BETTER[metric] || '')), ` \u00b7 ${GROUP[setKey]}`), plot));
    spiderChart(plot, { axes: m.axes, values: m.values, series: SPIDER_ORDER.filter((k) => k in m.values), small: true, legend: false,
      aria: `${m.label} per benchmark, ${GROUP[setKey].toLowerCase()}, normalized by the best method` });
  });
}

/* Spider graph: one polygon per method over the benchmarks, at the paper's angles; values normalized by the best
   method on each benchmark (1 = the outer ring). Baselines first, ours last and filled; marker shapes and dashes as
   in the line charts, so identity never rests on colour alone. */
function spiderChart(host, cfg) {
  host.innerHTML = '';
  // small: for the mosaics (a smaller drawing, so the labels keep their size once scaled down)
  const W = cfg.small ? 390 : 520, H = cfg.small ? 340 : 470, cx = W / 2, cy = H / 2 + 2, R = cfg.small ? 112 : 168;
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'ls-chart-svg ls-spider' + (cfg.small ? ' is-small' : ''), role: 'img', 'aria-label': cfg.aria });
  host.append(svg);
  const P = (a, r) => [cx + R * r * Math.cos(a * Math.PI / 180), cy - R * r * Math.sin(a * Math.PI / 180)];
  const poly = (vals) => cfg.axes.map((ax, i) => P(ax.angle, vals[i]).map((v) => v.toFixed(1)).join(',')).join(' ');
  const grid = s('g', { class: 'ls-grid' }, svg);
  [0.25, 0.5, 0.75, 1].forEach((r) => s('polygon', { points: poly(cfg.axes.map(() => r)), class: 'ls-spider-ring' + (r === 1 ? ' is-outer' : '') }, grid));
  cfg.axes.forEach((ax) => {
    const [x, y] = P(ax.angle, 1);
    s('line', { x1: cx, y1: cy, x2: x, y2: y, class: 'ls-spider-spoke' }, grid);
    const [lx, ly] = P(ax.angle, 1.13), c = Math.cos(ax.angle * Math.PI / 180), sn = Math.sin(ax.angle * Math.PI / 180);
    s('text', { x: lx, y: ly, class: 'ls-spider-label', 'text-anchor': Math.abs(c) < 0.3 ? 'middle' : (c > 0 ? 'start' : 'end'),
      'dominant-baseline': Math.abs(sn) < 0.3 ? 'middle' : (sn > 0 ? 'auto' : 'hanging') }, grid).textContent = ax.name;
  });
  const mid = cfg.axes[0].angle - 180 / cfg.axes.length;   // the scale, between the first two axes (clockwise)
  [0.5, 1].forEach((r) => {
    const [x, y] = P(mid, r * 0.93);
    s('text', { x, y, class: 'ls-tick ls-spider-tick', 'text-anchor': 'middle', 'dominant-baseline': 'middle' }, grid).textContent = r.toFixed(1);
  });
  const tip = tipLayer(host);
  const body = s('g', { class: 'ls-spider-body' }, svg);
  // ours first, underneath: its filled area would veil the baselines; it reaches the outer ring anyway, so it stays
  // visible. The baselines go on top of it (Surflo last, on top of the others).
  const order = cfg.series.filter((k) => k === 'ours').concat(cfg.series.filter((k) => k !== 'ours').reverse());
  for (const key of order) {
    const role = D.METHODS[key].role, vals = cfg.values[key];
    const g = s('g', { class: `ls-series r-${role} m-${key}`, 'data-key': key }, body);
    s('polygon', { points: poly(vals), class: 'ls-spider-area', 'stroke-dasharray': DASH[role] }, g);
    vals.forEach((v, i) => {
      const [x, y] = P(cfg.axes[i].angle, v);
      marker(g, MARK[role], x, y, role === 'ours' ? 4.4 : 3.6, 'ls-mark');
      const hit = s('circle', { cx: x, cy: y, r: 10, fill: 'transparent', class: 'ls-spider-hit' }, g);
      hit.addEventListener('pointerenter', () => {
        const box = host.getBoundingClientRect(), sb = svg.getBoundingClientRect();
        tip.show(`<b>${cfg.axes[i].name}</b><span class="r-${role} m-${key}"><i></i>${D.METHODS[key].label}<em>${v.toFixed(2)}</em></span>` +
          `<span class="ls-tip-note">1.00 = the best on this benchmark</span>`, (x / W) * sb.width + sb.left - box.left, (y / H) * sb.height + sb.top - box.top);
      });
      hit.addEventListener('pointerleave', () => tip.hide());
    });
  }
  // legend: always present (several series), in the series' order; a mosaic has one shared legend instead
  if (cfg.legend !== false) host.append(h('div', { class: 'ls-legend' }, cfg.series.map(legendItem)));
  if (!reduceMotion) { host.classList.add('ls-chart-pre'); onceVisible(host, () => host.classList.add('ls-chart-in'), 0.3); }
}

export function initChart(host) {
  chartHosts.add(host);
  const kind = host.dataset.lsChart;
  const metric = host.dataset.metric;
  if (kind === 'views' || kind === 'normals') {
    const key = kind === 'normals' ? 'normal_err' : (metric || 'f1_01');
    const cfg = {
      f1_01: { yDomain: [5, 35], yTicks: [10, 15, 20, 25, 30, 35], yLabel: 'F-score at 0.1% of the scene size ↑' },
      f1_03: { yDomain: [15, 65], yTicks: [20, 30, 40, 50, 60], yLabel: 'F-score at 0.3% of the scene size ↑' },
      normal_err: { yDomain: [15, 42], yTicks: [20, 25, 30, 35, 40], yLabel: 'Median normal error (degrees) ↓', lowerBetter: true },
    }[key];
    lineChart(host, Object.assign({
      x: D.VIEWS, xLabel: 'Number of unposed input views', xUnit: 'views',
      series: ['ours', 'surflo', 'omega', 'vggt', 'da3'], data: D.MULTIVIEW[key],
      aria: `${cfg.yLabel} against the number of views, for LatentSurflo, Surflo, VGGT, VGGT-Omega and DA3`,
    }, cfg));
  } else if (kind === 'single') {
    const gt = host.dataset.gt || 'pseudo', key = metric || 'p_01', T = D.SINGLE[gt];
    const names = { f1_01: 'F-score at 0.1%', p_01: 'Precision at 0.1%', r_01: 'Recall at 0.1%', f1_03: 'F-score at 0.3%', spread: 'Spread, lower is thinner (10\u207b\u00b3 of the scene size)' };
    const order = ['ours', 'surflo', 'nova3r', 'volfill'];   // a fixed order: the colours follow the methods
    barChart(host, {
      metric: names[key], title: `${names[key]} \u00b7 one image`, left: 120, aria: `${names[key]} from a single image`, dec: key === 'spread' ? 2 : 1,
      rows: order.map((k) => ({ label: D.METHODS[k].label, v: T[key][k], role: D.METHODS[k].role })),
    });
  } else if (kind === 'mv') {
    // Table 2, means over the benchmarks, for one view count (data-views) and one metric
    const key = metric || 'f1_01', views = parseInt(host.dataset.views || '16', 10), vi = Math.max(0, D.VIEWS.indexOf(views));
    const meta = {
      f1_01: ['F-score at 0.1%', 35, 1], f1_03: ['F-score at 0.3%', 65, 1],
      spread: ['Spread, lower is thinner (10\u207b\u00b3 of the scene size)', 1.05, 2], normal_err: ['Median normal error, lower is better (degrees)', 42, 1],
    }[key];
    barChart(host, {
      metric: `${meta[0]}, ${views} views`, title: `${meta[0]} \u00b7 ${views} views`, max: meta[1], dec: meta[2], left: 160, aria: `${meta[0]} with ${views} views`,
      rows: ['ours', 'surflo', 'omega', 'vggt', 'da3'].map((k) => ({ label: D.METHODS[k].label, v: D.MULTIVIEW[key][k][vi], role: D.METHODS[k].role })),
    });
  } else if (kind === 'spider') {
    const set = D.SPIDERS[host.dataset.set || 'mv'], key = metric || 'f1', m = set[key];
    spiderChart(host, { axes: m.axes, values: m.values, series: SPIDER_ORDER.filter((k) => k in m.values),
      aria: `${m.label} per benchmark, normalized by the best method` });
  } else if (kind === 'spread') {
    const i = 3;
    const rows = ['ours', 'vggt', 'omega', 'da3', 'surflo'].map((k) => ({ label: D.METHODS[k].label, v: D.MULTIVIEW.spread[k][i], text: D.MULTIVIEW.spread[k][i].toFixed(2), role: D.METHODS[k].role }));
    barChart(host, { metric: 'Spread, 16 views (10⁻³ of the scene size)', rows, max: 1.05, left: 150, aria: 'Thickness of the reconstructed surfaces with 16 views' });
  } else if (kind === 'autoencoder') {
    const r = host.dataset.radius || 'r1', j = metric === 'f1_03' ? 1 : 0;
    barChart(host, {
      metric: `F-score at ${j ? '0.3' : '0.1'}%, crop radius ${r.slice(1)}`, max: 100, left: 190,
      aria: 'Reading the same latent as a TSDF level set or with the point flow',
      rows: D.AUTOENCODER.rows.map((row) => ({ label: row.label, v: row[r][j], role: row.ours ? 'ours' : (row.ref ? 'ref' : 'base1'), ref: row.ref })),
    });
  } else if (kind === 'meshing') {
    const which = host.dataset.views === '1' ? 'sv' : 'mv';
    barChart(host, {
      metric: `F-score at 0.1%, ${which === 'sv' ? 'one image' : '16 views'}`, max: which === 'sv' ? 25 : 50, left: 200,
      aria: 'Meshes extracted from the decoded scene',
      rows: D.MESHING.rows.map((row) => ({ label: row.label, v: row[which][0], role: row.ours ? 'ours' : (row.ref ? 'ref' : 'base1'), ref: row.ref })),
    });
  }
}

/* =========================================================
   8. Builders: teaser, comparison, gallery
   ========================================================= */
export function buildTeaser(host) {
  const items = (host.dataset.items ? host.dataset.items.split(',') : D.TEASER.map((t) => t.id)).map((id) => D.TEASER.find((t) => t.id === id));
  items.forEach((t, i) => {
    const tile = h('figure', { class: 'ls-teaser-tile', style: `--i:${i}` },
      h('div', { class: 'ls-compare', 'data-hover': true, 'data-sweep': '0>1', 'data-sweep-delay': String(250 + i * 160), 'data-sweep-dur': '1500', 'aria-label': `${t.alt}: drag to compare the photo and the generated mesh` },
        h('img', { class: 'ls-compare-a', src: t.mesh, alt: `Generated mesh: ${t.alt}`, loading: 'lazy', decoding: 'async' }),
        h('img', { class: 'ls-compare-b', src: t.photo, alt: `Input photo: ${t.alt}`, loading: 'lazy', decoding: 'async' }),
      ),
      h('figcaption', { class: 'ls-teaser-tag' }, t.tag));
    host.append(tile);
    initCompare(tile.querySelector('.ls-compare'));
  });
}

/* Tile figures (data-ls-tiles="teaser|turn|grog3d", ls-data TILE_FIGS): a scene picker above a grid of labelled
   renders of that scene; a figure with rows: true shows every scene at once, a row each, under its name. */
export function buildTiles(host) {
  const F = D.TILE_FIGS && D.TILE_FIGS[host.dataset.lsTiles];
  if (!F) return;
  const tilesOf = (sc) => sc.tiles || F.tiles;
  // F.switch: buttons above the figure that change the file of one tile (F.switch.tile) in every scene, e.g. the seed
  const SW = F.switch;
  let opt = SW ? SW.options[0][0] : null;
  const fileKey = (k) => (SW && k === SW.tile ? opt : k);
  const labelOf = (k, label) => (SW && k === SW.tile ? SW.options.find(([o]) => o === opt)[1] : label);
  // the switch's buttons: above the figure, or (switch.under) under the tile they change, in each scene's grid
  const switchBar = () => {
    const bar = h('div', { class: 'ls-tiles-scenes ls-tiles-switch lsg-pills', role: 'group', 'aria-label': SW.label });
    SW.options.forEach(([k, label]) => bar.append(h('button', { type: 'button', class: 'lsg-pill', 'data-k': k, onclick: () => { opt = k; host._paintSwitch(); } }, label)));
    return bar;
  };
  const tile = (sc, k, label) => h('figure', { class: 'ls-tile', 'data-tile': k, 'data-scene': sc.id },
    h('img', { src: F.file(sc.id, fileKey(k)), alt: `${labelOf(k, label)}: ${sc.label}`, loading: 'lazy', decoding: 'async' }),
    h('figcaption', { class: 'ls-tile-label' }, labelOf(k, label)));
  const grid = (sc) => h('div', { class: 'ls-tiles-grid', 'data-k': sc.id, style: F.cols ? `--cols:${F.cols}` : null },
    tilesOf(sc).map(([k, label]) => (SW && SW.under && k === SW.tile
      ? h('div', { class: 'ls-tile-cell' }, tile(sc, k, label), switchBar()) : tile(sc, k, label))));
  if (SW) {
    const paintSw = () => {
      host.querySelectorAll('.ls-tiles-switch button').forEach((b) => { const on = b.dataset.k === opt; b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', on); });
      host.querySelectorAll(`.ls-tile[data-tile="${SW.tile}"]`).forEach((fig) => {
        const sc = F.scenes.find((x) => x.id === fig.dataset.scene), label = labelOf(SW.tile);
        fig.querySelector('img').src = F.file(sc.id, opt);
        fig.querySelector('img').alt = `${label}: ${sc.label}`;
        fig.querySelector('.ls-tile-label').textContent = label;
      });
    };
    if (!SW.under) host.append(switchBar());
    host._paintSwitch = paintSw;
    // the other options' renders, once the figure is near: switching is then instant
    onceVisible(host, () => F.scenes.forEach((sc) => SW.options.forEach(([k]) => { const im = new Image(); im.src = F.file(sc.id, k); })), 0.05, '300px');
  }
  if (F.rows) {
    F.scenes.forEach((sc) => host.append(h('div', { class: 'ls-tiles-row' }, h('p', { class: 'ls-tiles-name' }, sc.label), grid(sc))));
    if (SW) host._paintSwitch();
    return;
  }
  // data-start: the scene shown first (default: the first)
  let cur = F.scenes.some((x) => x.id === host.dataset.start) ? host.dataset.start : F.scenes[0].id;
  const bar = h('div', { class: 'ls-tiles-scenes lsg-pills', role: 'tablist', 'aria-label': 'Scene' });
  const stage = h('div', { class: 'ls-tiles-stage' });
  const paint = () => {
    bar.querySelectorAll('button').forEach((b) => { const on = b.dataset.k === cur; b.classList.toggle('is-active', on); b.setAttribute('aria-selected', on); });
    if (!stage.querySelector(`.ls-tiles-grid[data-k="${cur}"]`)) { stage.append(grid(F.scenes.find((x) => x.id === cur))); if (SW) host._paintSwitch(); }
    stage.querySelectorAll('.ls-tiles-grid').forEach((g) => { g.hidden = g.dataset.k !== cur; });
    // captions of the enclosing figure written for one scene (data-caption-for="<scene id>"): only the current one shows
    const fig = host.closest('figure');
    if (fig) fig.querySelectorAll('[data-caption-for]').forEach((c) => { c.hidden = c.dataset.captionFor !== cur; });
  };
  F.scenes.forEach((sc) => bar.append(h('button', { type: 'button', class: 'lsg-pill', role: 'tab', 'data-k': sc.id, onclick: () => { cur = sc.id; paint(); } }, sc.label)));
  host.append(bar, stage);
  paint();
  // the other scenes' renders, once the figure is near: switching scenes is then instant
  onceVisible(host, () => F.scenes.forEach((sc) => tilesOf(sc).forEach(([k]) => { if (SW && k === SW.tile) return; const im = new Image(); im.src = F.file(sc.id, k); })), 0.05, '300px');
}

export function buildComparison(host) {
  // data-ls-comparison: one set ("single") or several ("single,multi"): one figure, the scene list with a group per
  // set; picking a scene of another set brings that set's baselines.
  // data-layout="explore": the layout of the riso pages' 3D sections (the input, small, with the scene list under
  // it on the left; the comparison, its controls and the host's own children, e.g. captions, on the right). A
  // child with data-set="single" shows only while a scene of that set is on.
  const keys = host.dataset.lsComparison.split(',').map((k) => k.trim()).filter((k) => D.COMPARISONS[k]);
  if (!keys.length) return;
  const side = host.dataset.layout === 'explore', own = [...host.children];
  const viewsOf = (k) => D.COMPARISONS[k].views || (k === 'multi' ? 16 : 1);
  let cur = keys[0], scene = D.COMPARISONS[cur].scenes[0].id, left = 'surflo', right = 'ours_points';
  const S = () => D.COMPARISONS[cur];
  const stage = h('div', { class: 'ls-compare lsx-stage', 'data-start': '0.5', 'aria-label': 'Drag to compare a baseline with LatentSurflo' });
  const imgL = h('img', { class: 'ls-compare-a', alt: '', decoding: 'async', loading: 'lazy' });
  const imgR = h('img', { class: 'ls-compare-b', alt: '', decoding: 'async', loading: 'lazy' });
  const labL = h('span', { class: 'ls-compare-label ls-compare-label-a' });
  const labR = h('span', { class: 'ls-compare-label ls-compare-label-b' });
  stage.append(imgL, imgR, labL, labR);
  const input = h('img', { class: 'lsx-input-img', alt: 'Input image', decoding: 'async', loading: 'lazy' });
  const inputCap = h('figcaption', {});
  let warm = false;
  const sceneBar = h('div', { class: 'lsx-scenes', role: 'tablist', 'aria-label': 'Scene' });
  const leftBar = h('div', { class: 'lsx-methods lsx-left', role: 'group', 'aria-label': 'Baseline (left)' });
  const rightBar = h('div', { class: 'lsx-methods lsx-right', role: 'group', 'aria-label': 'LatentSurflo output (right)' });
  const btn = (bar, label, on, cls) => { const b = h('button', { type: 'button', class: `lsx-btn ${cls || ''}`, onclick: on }, label); bar.append(b); return b; };
  const pick = (k, id) => { if (k !== cur) { cur = k; methods(); } scene = id; paint(); };
  keys.forEach((k) => {
    const set = D.COMPARISONS[k], n = viewsOf(k);
    let bar = sceneBar;
    if (keys.length > 1) {   // a group per set: its heading, then its scenes
      bar = h('div', { class: side ? 'explore-pills' : 'lsx-scene-pills' });
      sceneBar.append(h('div', { class: 'lsx-scene-group' }, h('p', { class: 'lsx-group-head' }, set.group || (n === 1 ? 'From one image' : `From ${n} views`)), bar));
    }
    set.scenes.forEach((sc) => {
      let b;
      const nv = sc.views || n;   // a scene may have its own number of input views
      if (side) {   // the 3D sections' scene buttons: name, then view count
        b = h('button', { type: 'button', class: 'lsg-pill', role: 'tab', onclick: () => pick(k, sc.id) },
          h('span', { class: 'lsg-pill-label' }, sc.label), h('span', { class: 'lsg-pill-views' }, sc.viewsLabel || (nv === 1 ? '1 view' : `${nv} views`)));
        bar.append(b);
      } else b = btn(bar, sc.label, () => pick(k, sc.id));
      b.dataset.k = `${k}:${sc.id}`;
    });
  });
  // the baselines of the current set; the one on the left stays if the new set has it (Surflo), else its first.
  // The right: our outputs (set.ours, default points and mesh); the current one stays if the set has it
  const OURS = [['ours_points', 'Ours · Points'], ['ours_mesh', 'Ours · Mesh']];
  const methods = () => {
    leftBar.innerHTML = '';
    const bls = S().baselines;
    if (!bls.some((b) => b.key === left)) left = bls.some((b) => b.key === 'surflo') ? 'surflo' : bls[0].key;
    bls.forEach((bl) => { const b = btn(leftBar, bl.label, () => { left = bl.key; paint(); }); b.dataset.k = bl.key; });
    rightBar.innerHTML = '';
    const ours = S().ours || OURS;
    if (!ours.some(([k]) => k === right)) right = ours[0][0];
    ours.forEach(([k, label]) => { btn(rightBar, label, () => { right = k; paint(); }).dataset.k = k; });
  };
  const warmUp = () => S().baselines.forEach((b) => { const im = new Image(); im.src = S().file(scene, b.key); });
  const paint = () => {
    const set = S(), bl = set.baselines.find((b) => b.key === left), sc = set.scenes.find((x) => x.id === scene) || {};
    const n = sc.views || viewsOf(cur), lab = sc.labels || {};   // a scene's own view count and stage labels
    imgL.src = set.file(scene, left); imgL.alt = `${bl.label}, ${scene}`;
    imgR.src = set.file(scene, right); imgR.alt = `LatentSurflo ${right === 'ours_mesh' ? 'mesh' : 'points'}, ${scene}`;
    input.src = set.file(scene, 'input');
    inputCap.textContent = side ? (n === 1 ? 'Input · 1 view' : `Input · 1 of ${n} views`) : (n === 1 ? 'Input image' : `One of the ${n} input views`);
    labL.textContent = lab[left] || bl.label;
    labR.textContent = lab[right] || `Ours · ${right === 'ours_mesh' ? 'Mesh' : 'Points'}`;
    sceneBar.querySelectorAll('button').forEach((b) => b.classList.toggle('is-active', b.dataset.k === `${cur}:${scene}`));
    leftBar.querySelectorAll('button').forEach((b) => b.classList.toggle('is-active', b.dataset.k === left));
    rightBar.querySelectorAll('button').forEach((b) => b.classList.toggle('is-active', b.dataset.k === right));
    own.forEach((el) => { if (el.dataset && el.dataset.set) el.hidden = el.dataset.set !== cur; });
    own.forEach((el) => { if (el.dataset && el.dataset.scene) el.hidden = el.dataset.scene !== scene; });   // a caption per scene
    if (warm) warmUp();   // the other baselines of this scene, ahead of a click
  };
  onceVisible(host, () => { warm = true; warmUp(); }, 0.05, '200px');
  const controls = h('div', { class: 'lsx-controls' },
    h('div', { class: 'lsx-control' }, h('span', { class: 'lsx-control-label' }, 'Left'), leftBar),
    h('div', { class: 'lsx-control' }, h('span', { class: 'lsx-control-label' }, 'Right'), rightBar));
  if (side) {
    if (keys.length === 1) sceneBar.classList.add('explore-pills');
    host.classList.add('explore', 'lsx-explore');
    host.append(
      h('div', { class: 'explore-side' }, h('figure', { class: 'explore-input lsx-input' }, input, inputCap), sceneBar),
      h('div', { class: 'explore-main' }, stage, controls, ...own));
  } else {
    host.append(
      h('div', { class: 'lsx-top' }, sceneBar),
      h('div', { class: 'lsx-body' }, h('figure', { class: 'lsx-input' }, input, inputCap), stage),
      controls);
  }
  initCompare(stage);
  methods();
  paint();
}

export function buildGallery(host) {
  // data-source="paper": the riso pages' scenes (ls-data PAPER_SCENES, the paper's renders); data-groups: the scene
  // list in two groups, one image / 16 views
  const SC = host.dataset.source === 'paper' ? D.PAPER_SCENES : D.SCENES;
  const order = host.dataset.source === 'paper' ? D.PAPER_ORDER : D.GALLERY_ORDER;
  const ids = (host.dataset.scenes ? host.dataset.scenes.split(',') : order).filter((id) => SC[id]);
  const grouped = 'groups' in host.dataset;
  let cur = host.dataset.start || ids[0], mode = host.dataset.mode || 'mesh';
  const pills = h('div', { class: 'lsg-pills' + (grouped ? ' is-grouped' : ''), role: 'tablist', 'aria-label': 'Scene' });
  const pill = (id) => {
    const sc = SC[id];
    return h('button', { type: 'button', class: 'lsg-pill', role: 'tab', 'data-k': id, onclick: () => { cur = id; paint(); } },
      h('span', { class: 'lsg-pill-label' }, sc.label), grouped ? null : h('span', { class: 'lsg-pill-views' }, sc.views === 1 ? '1 view' : `${sc.views} views`));
  };
  if (grouped) {
    // one group only (a gallery of one setting): no group head, the section's title says it
    const groups = [['From one image', ids.filter((id) => SC[id].views === 1)], ['From 16 views', ids.filter((id) => SC[id].views > 1)]]
      .filter(([, list]) => list.length);
    groups.forEach(([name, list]) => pills.append(h('div', { class: 'lsg-group' }, groups.length > 1 ? h('p', { class: 'lsg-group-head' }, name) : null,
      h('div', { class: 'lsg-group-pills' }, list.map(pill)))));
  } else ids.forEach((id) => pills.append(pill(id)));
  const modes = h('div', { class: 'lsg-modes', role: 'group', 'aria-label': 'View' });
  const MODES = [['mesh', 'Input ↔ mesh'], ['points', 'Input ↔ points'], ['3d', '3D points']]
    .filter(([k]) => !host.dataset.modes || host.dataset.modes.split(',').includes(k));   // data-modes="mesh,points"
  MODES.forEach(([k, label]) => modes.append(h('button', { type: 'button', class: 'lsg-mode', 'data-k': k, onclick: () => { mode = k; paint(); } }, label)));
  // a multi-view scene's second viewpoint (input2, points2, mesh2; without points2, photo and mesh only)
  let view = 1;
  const viewBar = h('div', { class: 'lsg-modes lsg-views', role: 'group', 'aria-label': 'Viewpoint' });
  [[1, 'Main view'], [2, 'View 2']].forEach(([v, label]) => viewBar.append(h('button', { type: 'button', class: 'lsg-mode', 'data-v': v,
    onclick: () => { view = v; paint(); } }, label)));
  const cmp = h('div', { class: 'ls-compare lsg-compare', 'data-start': '0.5' });
  const imgA = h('img', { class: 'ls-compare-a', alt: '', decoding: 'async', loading: 'lazy' });
  const imgB = h('img', { class: 'ls-compare-b', alt: '', decoding: 'async', loading: 'lazy' });
  const labA = h('span', { class: 'ls-compare-label ls-compare-label-a' });
  const labB = h('span', { class: 'ls-compare-label ls-compare-label-b' });
  cmp.append(imgA, imgB, labA, labB);
  const canvas = h('canvas', { class: 'lsg-canvas', 'aria-label': 'Decoded points in 3D: drag to orbit, scroll to zoom' });
  const status = h('span', { class: 'ls-cloud-status' });
  const cloud = h('div', { class: 'ls-cloud lsg-cloud', 'data-ls-cloud-scope': true }, canvas, status,
    h('div', { class: 'ls-cloud-tools' },
      h('button', { type: 'button', class: 'ls-cloud-btn', 'data-ls-resample': true, title: 'Sample new noise and flow the points again' }, 'Replay flow'),
      h('button', { type: 'button', class: 'ls-cloud-btn', 'data-ls-home': true, title: 'Back to the input view' }, 'Input view')),
    h('span', { class: 'ls-cloud-hint' }, 'drag to orbit · scroll to zoom · right-drag to pan'));
  const stage = h('div', { class: 'lsg-stage' }, cmp, cloud);
  const caption = h('p', { class: 'lsg-caption' });
  const bar = h('div', { class: 'lsg-bar' }, modes, viewBar, caption);
  // data-layout="explore": the 3D sections' layout (the input photo, small, and the scene list under it on the left;
  // the renders and their buttons on the right)
  const thumb = h('img', { alt: '', decoding: 'async' }), thumbCap = h('figcaption', {});
  if (host.dataset.layout === 'explore') {
    host.classList.add('explore', 'lsg-explore');
    host.append(h('div', { class: 'explore-side' }, h('figure', { class: 'explore-input' }, thumb, thumbCap), pills),
      h('div', { class: 'explore-main' }, stage, bar));
  } else host.append(pills, stage, bar);
  initCompare(cmp);
  let viewer = null;
  cloud.addEventListener('ls:cloud', (e) => {
    const d = e.detail;
    status.textContent = d.state === 'loading' ? `loading points ${Math.round((d.progress || 0) * 100)}%` : d.state === 'error' ? 'WebGL or the file is unavailable' : '';
  });
  const paint = () => {
    const sc = SC[cur];
    if (mode === '3d' && !sc.cloud) mode = 'mesh';
    if (!sc.mesh2) view = 1;
    const v2 = view === 2;
    if (v2 && mode === 'points' && !sc.points2) mode = 'mesh';
    pills.querySelectorAll('button').forEach((b) => { const on = b.dataset.k === cur; b.classList.toggle('is-active', on); b.setAttribute('aria-selected', on); });
    modes.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.k === mode);
      const noPoints = v2 && b.dataset.k === 'points' && !sc.points2;
      b.disabled = (b.dataset.k === '3d' && !sc.cloud) || noPoints;
      b.title = noPoints ? 'The points are rendered from the main view only' : '';
    });
    viewBar.hidden = !sc.mesh2;
    viewBar.querySelectorAll('button').forEach((b) => b.classList.toggle('is-active', +b.dataset.v === view));
    host.dataset.view = mode;
    imgA.src = mode === 'points' ? (v2 ? sc.points2 : sc.points) : (v2 ? sc.mesh2 : sc.mesh);
    imgA.alt = `LatentSurflo ${mode === 'points' ? 'points' : 'mesh'}: ${sc.label}`;
    imgB.src = v2 ? sc.input2 : sc.input; imgB.alt = `Input: ${sc.label}`;
    thumb.src = imgB.src; thumb.alt = `Input: ${sc.label}`;
    thumbCap.textContent = sc.views === 1 ? 'Input \u00b7 1 view' : `Input \u00b7 ${v2 ? 'another' : 'one'} of the ${sc.views} views`;
    labA.textContent = mode === 'points' ? 'Decoded points' : 'Generated mesh';
    labB.textContent = sc.views === 1 ? 'Input image' : 'One input view';
    caption.textContent = sc.views === 1
      ? `${sc.label}, from one image. Click the buttons to switch between points and mesh.`
      : v2 ? `${sc.label}, another of its 16 input views. ${sc.points2 ? 'Click the buttons to switch between points and mesh.' : 'Mesh only from this view.'}`
        : `${sc.label}, one of its 16 input views. Click the buttons to switch between points and mesh.`;
    if (mode === '3d') {
      if (!viewer) {
        canvas.dataset.lsCloud = sc.cloud;
        canvas.dataset.eager = '';
        // the gallery's 3D look, from the host: data-cloud-mono, data-cloud-size, data-cloud-tint
        if (host.dataset.cloudMono) canvas.dataset.mono = host.dataset.cloudMono;
        if (host.dataset.cloudSize) canvas.dataset.size = host.dataset.cloudSize;
        if (host.dataset.cloudTint) canvas.dataset.tint = host.dataset.cloudTint;
        viewer = initCloud(canvas);
      } else if (viewer.url !== sc.cloud) viewer.load(sc.cloud);
    }
    emit(host, 'ls:scene', { id: cur, mode });
  };
  paint();
  return { show: (id, m) => { if (id) cur = id; if (m) mode = m; paint(); } };
}

/* =========================================================
   9. Boot
   ========================================================= */
export function boot(root = document) {
  root.querySelectorAll('[data-ls-teaser]').forEach(buildTeaser);
  root.querySelectorAll('[data-ls-tiles]').forEach(buildTiles);
  root.querySelectorAll('[data-ls-comparison]').forEach(buildComparison);
  root.querySelectorAll('[data-ls-gallery]').forEach(buildGallery);
  root.querySelectorAll('[data-ls-compare]').forEach(initCompare);
  root.querySelectorAll('[data-ls-tabs]').forEach(initTabs);
  root.querySelectorAll('[data-ls-copy]').forEach(initCopy);
  root.querySelectorAll('[data-ls-wiggle]').forEach(initWiggle);
  root.querySelectorAll('canvas[data-ls-cloud]').forEach(initCloud);
  root.querySelectorAll('[data-ls-mesh]').forEach(buildMeshViewer);
  root.querySelectorAll('[data-ls-ambiguity]').forEach(initAmbiguity);
  root.querySelectorAll('[data-ls-chart]').forEach(initChart);
  root.querySelectorAll('[data-ls-spiders]').forEach(buildSpiderMosaic);
  root.querySelectorAll('[data-ls-resample-amb]').forEach((b) => b.addEventListener('click', () => {
    const g = b.closest('[data-ls-amb-group]') || document;
    g.querySelectorAll('[data-ls-ambiguity]').forEach((el) => el._lsAmb && el._lsAmb.sample());
  }));
  // chart controls: [data-ls-chart-set="metric:f1_03"] buttons inside [data-ls-chart-scope]
  root.querySelectorAll('[data-ls-chart-set]').forEach((b) => b.addEventListener('click', () => {
    const scope = b.closest('[data-ls-chart-scope]');
    const [k, v] = b.dataset.lsChartSet.split(':');
    scope.querySelectorAll('[data-ls-chart-set]').forEach((o) => { if (o.dataset.lsChartSet.split(':')[0] === k) o.classList.toggle('is-active', o === b); });
    scope.querySelectorAll('[data-ls-chart]').forEach((c) => { c.dataset[k] = v; c.classList.remove('ls-chart-pre', 'ls-chart-in'); initChart(c); c.classList.add('ls-chart-in'); });
  }));
  initReveal(root);
  window.LS = { DATA: D, initCompare, initWiggle, initCloud, initAmbiguity, initChart, buildGallery, CloudViewer, MeshViewer, buildMeshViewer };
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => boot());
else boot();
