(function () {
  'use strict';

  const root = document.documentElement;
  const body = document.body;
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const header = document.querySelector('.site-header');
  const hero = document.querySelector('.editorial-hero');
  const menu = document.querySelector('#mobileMenu');
  const menuButton = document.querySelector('.menu-button');
  const menuClose = document.querySelector('.mobile-menu__close');
  const menuBackdrop = document.querySelector('.mobile-menu__backdrop');

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function updateHeader() {
    if (!header || !hero) return;
    const heroHeight = Math.max(hero.offsetHeight - header.offsetHeight, 1);
    const progress = clamp(window.scrollY / heroHeight, 0, 1);
    const alpha = progress * 0.94;
    header.style.setProperty('--header-alpha', alpha.toFixed(3));
    header.classList.toggle('is-dark', progress > 0.06);
  }

  let headerTicking = false;
  function requestHeaderUpdate() {
    if (headerTicking) return;
    headerTicking = true;
    window.requestAnimationFrame(function () {
      updateHeader();
      headerTicking = false;
    });
  }

  function setMenu(open) {
    if (!menu || !menuButton) return;
    menu.classList.toggle('is-open', open);
    menuButton.classList.toggle('is-open', open);
    menu.setAttribute('aria-hidden', String(!open));
    menuButton.setAttribute('aria-expanded', String(open));
    menuButton.setAttribute('aria-label', open ? 'Navigation schließen' : 'Navigation öffnen');
    body.classList.toggle('menu-open', open);

    if (open) {
      window.setTimeout(function () {
        const firstLink = menu.querySelector('a, summary, button');
        firstLink?.focus({ preventScroll: true });
      }, 80);
    } else {
      menu.querySelector('.mobile-services')?.removeAttribute('open');
    }
  }

  function initMenu() {
    if (!menu || !menuButton) return;
    menuButton.addEventListener('click', function () {
      setMenu(!menu.classList.contains('is-open'));
    });
    menuClose?.addEventListener('click', function () { setMenu(false); });
    menuBackdrop?.addEventListener('click', function () { setMenu(false); });
    menu.querySelectorAll('a').forEach(function (link) {
      link.addEventListener('click', function () { setMenu(false); });
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') setMenu(false);
    });
  }

  function initAnchorScrolling() {
    document.addEventListener('click', function (event) {
      const link = event.target.closest('a[href^="#"]');
      if (!link) return;
      const href = link.getAttribute('href');
      if (!href || href === '#') return;
      const target = document.querySelector(href);
      if (!target) return;
      event.preventDefault();
      const offset = (header?.offsetHeight || 0) + 12;
      const top = Math.max(0, target.getBoundingClientRect().top + window.scrollY - offset);
      window.scrollTo({ top: top, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
      setMenu(false);
    });
  }

  function initReveal() {
    const items = Array.from(document.querySelectorAll('[data-reveal]'));
    if (!items.length || prefersReducedMotion || !('IntersectionObserver' in window)) {
      items.forEach(function (item) { item.classList.add('is-visible'); });
      return;
    }

    body.classList.add('motion-ready');
    const observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -8% 0px' });

    items.forEach(function (item) { observer.observe(item); });
  }


  function initLiveDesignFrame() {
    const frame = document.querySelector('.original-live-test-frame');
    if (!frame) return;

    function fallbackHeight() {
      const width = window.innerWidth;
      const height = width <= 430 ? 960 : width <= 760 ? 1040 : width <= 1100 ? 1240 : 1040;
      frame.style.height = height + 'px';
    }

    fallbackHeight();
    window.addEventListener('resize', fallbackHeight, { passive: true });
    window.addEventListener('message', function (event) {
      if (event.source !== frame.contentWindow) return;
      if (!event.data || event.data.type !== 'mwp-live-test-height') return;
      const height = Number(event.data.height);
      if (!Number.isFinite(height) || height < 500 || height > 6000) return;
      frame.style.height = Math.ceil(height) + 'px';
    });
  }

  function initHeroVideo() {
    const video = document.querySelector('.hero__video');
    if (!video) return;
    video.muted = true;
    const promise = video.play();
    if (promise && typeof promise.catch === 'function') {
      promise.catch(function () {
        video.controls = true;
        video.setAttribute('aria-label', 'Hero-Video abspielen');
      });
    }
  }

  function init() {
    updateHeader();
    initMenu();
    initAnchorScrolling();
    initReveal();
    initLiveDesignFrame();
    initHeroVideo();

    window.addEventListener('scroll', requestHeaderUpdate, { passive: true });
    window.addEventListener('resize', requestHeaderUpdate, { passive: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
