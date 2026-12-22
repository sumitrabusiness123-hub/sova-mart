// Motion for the site: one clock (GSAP ticker) drives smooth scroll, reveals, the signature word and page changes.
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger);
const EASE = 'expo.out';
const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

let lenis: Lenis | null = null;
let ctx: gsap.Context | null = null;
let booted = false;
let cleanups: (() => void)[] = [];

function initScroll() {
  if (reduce() || lenis) return;
  lenis = new Lenis({ lerp: 0.1 });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis?.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}

/* Signature: the name keeps taking form, রূপক → Rupak → form., outline first, then a gold line fills it. */
function signature() {
  const words = gsap.utils.toArray<HTMLElement>('[data-form-word]');
  if (!words.length) return;
  if (reduce()) {
    words.forEach((w, i) => gsap.set(w, { autoAlpha: i === 1 ? 1 : 0 }));
    gsap.set('[data-form-word] .form__fill', { clipPath: 'inset(0 0% 0 0)' });
    return;
  }
  gsap.set(words, { autoAlpha: 0 });
  const tl = gsap.timeline({ repeat: -1, delay: 0.2 });
  words.forEach((w) => {
    const fill = w.querySelector('.form__fill');
    const line = w.querySelector('.form__line');
    const outline = w.querySelector('.form__outline');
    tl.set(w, { autoAlpha: 1 })
      .fromTo(outline, { clipPath: 'inset(100% 0 0 0)', yPercent: 8 }, { clipPath: 'inset(0% 0 0 0)', yPercent: 0, duration: 1, ease: EASE })
      .set(line, { opacity: 1, xPercent: 0, left: 0 }, '-=0.25')
      .fromTo(fill, { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', duration: 1.4, ease: 'power2.inOut' }, '<')
      .fromTo(line, { left: '0%' }, { left: '100%', duration: 1.4, ease: 'power2.inOut' }, '<')
      .to(line, { opacity: 0, duration: 0.3 })
      .to(w, { yPercent: -6, autoAlpha: 0, duration: 0.7, ease: 'power2.in' }, '+=1.6')
      .set(w, { yPercent: 0 });
  });
  // Only run while the hero is on screen.
  ScrollTrigger.create({ trigger: '.hero', start: 'top bottom', end: 'bottom top', onToggle: (s) => (s.isActive ? tl.play() : tl.pause()) });
}

function reveals() {
  const els = gsap.utils.toArray<HTMLElement>('[data-reveal]');
  if (!els.length) return;
  if (reduce()) return void gsap.set(els, { opacity: 1, translate: 'none' });
  ScrollTrigger.batch(els, {
    start: 'top 88%',
    once: true,
    onEnter: (batch) => gsap.to(batch, { opacity: 1, translate: '0 0', duration: 0.9, ease: EASE, stagger: 0.04 }),
  });
}

/* Work rows: the project cover follows the pointer (desktop with a mouse only).
   Visibility follows what is under the pointer, so it also hides when the page scrolls away. */
function workPreview() {
  const box = document.querySelector<HTMLElement>('[data-preview]');
  if (!box || !document.querySelector('[data-row]') || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const img = box.querySelector('img')!;
  const x = gsap.quickTo(box, 'x', { duration: 0.6, ease: EASE });
  const y = gsap.quickTo(box, 'y', { duration: 0.6, ease: EASE });
  let shown: HTMLElement | null = null;
  let px = -1, py = -1;
  const sync = () => {
    const hit = px < 0 ? null : (document.elementFromPoint(px, py)?.closest('[data-row]') as HTMLElement | null);
    if (hit === shown) return;
    shown = hit;
    if (hit) { img.src = hit.dataset.cover || ''; gsap.to(box, { opacity: 1, scale: 1, duration: 0.5, ease: EASE, overwrite: true }); }
    else gsap.to(box, { opacity: 0, scale: 0.96, duration: 0.35, ease: EASE, overwrite: true });
  };
  const move = (e: PointerEvent) => { px = e.clientX; py = e.clientY; x(px + 28); y(py - box.offsetHeight / 2); sync(); };
  const out = () => { px = py = -1; sync(); };
  window.addEventListener('pointermove', move);
  document.addEventListener('pointerleave', out);
  ScrollTrigger.create({ start: 0, end: 'max', onUpdate: sync });
  cleanups.push(() => { window.removeEventListener('pointermove', move); document.removeEventListener('pointerleave', out); });
}

/* The top frame steps aside while scrolling down and returns on scroll up. */
function frame() {
  const f = document.querySelector('[data-frame]');
  if (!f) return;
  ScrollTrigger.create({ start: 0, end: 'max', onUpdate: (s) => f.classList.toggle('is-hidden', s.direction === 1 && s.scroll() > 140) });
}

function initPage() {
  ctx = gsap.context(() => { signature(); reveals(); workPreview(); frame(); });
  ScrollTrigger.refresh();
}
function cleanupPage() {
  cleanups.forEach((c) => c()); cleanups = [];
  ctx?.revert(); ctx = null;
  ScrollTrigger.getAll().forEach((t) => t.kill());
}

function leave() {
  if (reduce()) return Promise.resolve();
  return new Promise<void>((res) => gsap.fromTo('#curtain', { scaleY: 0, transformOrigin: 'bottom' }, { scaleY: 1, duration: 0.55, ease: 'power3.inOut', onComplete: res }));
}
function enter() {
  lenis?.scrollTo(0, { immediate: true });
  if (reduce()) return;
  gsap.fromTo('#curtain', { scaleY: 1, transformOrigin: 'top' }, { scaleY: 0, duration: 0.7, ease: 'power3.inOut', delay: 0.05 });
}

export function start() {
  if (booted) return;
  booted = true;
  initScroll();
  let navigating = false;
  document.addEventListener('astro:before-preparation', (e: any) => {
    navigating = true;
    const load = e.loader;
    e.loader = async () => { await Promise.all([leave(), load()]); };
  });
  document.addEventListener('astro:before-swap', cleanupPage);
  document.addEventListener('astro:after-swap', () => {
    document.documentElement.classList.add('js');
    if (!reduce()) document.documentElement.classList.add('motion');
  });
  document.addEventListener('astro:page-load', () => {
    if (!navigating) return;
    navigating = false;
    initPage();
    enter();
    (document.getElementById('main') as HTMLElement | null)?.focus({ preventScroll: true });
  });
  initPage();
}
