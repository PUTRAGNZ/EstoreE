/* Estore v4 — motion.js: animasi 60fps murni transform/opacity (Web Animations API, tanpa library, tanpa canvas).
   Aman: bila animasi tidak didukung / reduced-motion, semua fungsi tetap bekerja tanpa efek. */
(() => {
const reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const an = (el, kf, o = {}) => {
  if (!el || reduce || !el.animate) return null;
  const a = el.animate(kf, { duration: 380, easing: EASE, fill: 'both', ...o });
  a.onfinish = () => { try { a.commitStyles && 0; a.cancel(); } catch { /* diabaikan */ } };
  return a;
};
const T = (x, y, s) => `translate3d(${x}px,${y}px,0)${s ? ` scale(${s})` : ''}`;

function init() { document.documentElement.classList.toggle('calm', reduce); }
/* masuk bertahap untuk elemen [data-s] (maks 14, agar ringan di HP) */
function page(root, quick) {
  if (!root || reduce) return;
  $$('[data-s]', root).slice(0, 14).forEach((e, i) => an(e, [{ opacity: 0, transform: T(0, 14) }, { opacity: 1, transform: T(0, 0) }], { duration: quick ? 240 : 420, delay: quick ? Math.min(i, 4) * 20 : i * 40 }));
}
const fade = el => an(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 220 });
const bump = el => an(el, [{ transform: 'scale(1)' }, { transform: 'scale(1.22)' }, { transform: 'scale(1)' }], { duration: 320 });
const shake = el => an(el, [{ transform: T(0, 0) }, { transform: T(-6, 0) }, { transform: T(6, 0) }, { transform: T(-4, 0) }, { transform: T(0, 0) }], { duration: 300, easing: 'ease-out' });
function count(el, to, fmt) {
  const f = fmt || (n => Math.round(n).toLocaleString('id-ID'));
  if (reduce || !to) { el.textContent = f(to); return; }
  const t0 = performance.now(), D = 650;
  const step = t => { const p = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - p, 3); el.textContent = f(to * e); if (p < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
function bars(root) {
  $$('.chart rect', root).forEach((r, i) => { r.style.transformBox = 'fill-box'; r.style.transformOrigin = '50% 100%'; an(r, [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }], { duration: 520, delay: i * 14 }); });
}

/* Slider banner: scroll-snap native (swipe halus di HP) + panah + dot + auto-slide. Mengembalikan fungsi cleanup. */
function slider(root, auto = 5500) {
  const tr = root.querySelector('.bn-track'); if (!tr) return () => {};
  const n = tr.children.length, dots = $$('.bn-dot', root);
  let i = 0, timer = 0, hold = false, raf = 0;
  const mark = () => { dots.forEach((d, k) => d.classList.toggle('on', k === i)); };
  const go = k => { i = (k + n) % n; tr.scrollTo({ left: i * tr.clientWidth, behavior: reduce ? 'auto' : 'smooth' }); mark(); };
  const onScroll = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; const k = Math.round(tr.scrollLeft / (tr.clientWidth || 1)); if (k !== i) { i = k; mark(); } }); };
  tr.addEventListener('scroll', onScroll, { passive: true });
  const click = e => {
    const b = e.target.closest('[data-bn]'); if (!b) return;
    e.preventDefault(); const v = b.dataset.bn; go(v === 'next' ? i + 1 : v === 'prev' ? i - 1 : +v); restart();
  };
  root.addEventListener('click', click);
  const hold1 = () => { hold = true; }, rel = () => { hold = false; };
  ['pointerenter', 'touchstart', 'focusin'].forEach(ev => root.addEventListener(ev, hold1, { passive: true }));
  ['pointerleave', 'touchend', 'touchcancel', 'focusout'].forEach(ev => root.addEventListener(ev, rel, { passive: true }));
  function restart() { clearInterval(timer); if (n > 1 && auto && !reduce) timer = setInterval(() => { if (!hold && !document.hidden && root.isConnected) go(i + 1); }, auto); }
  restart(); mark();
  return () => { clearInterval(timer); tr.removeEventListener('scroll', onScroll); root.removeEventListener('click', click); cancelAnimationFrame(raf); };
}

window.Motion = { init, page, fade, bump, shake, count, bars, slider, reduce, EASE };
})();
