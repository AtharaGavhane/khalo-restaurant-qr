/* =====================================================================
   Khalo — Smooth 60fps Landing Animations (GSAP + Lightweight Parallax)
   Respects prefers-reduced-motion gracefully
   ===================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  const nav = document.getElementById('landingNav');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Navbar background switch on scroll (passive listener, zero layout thrash)
  let navTick = false;
  const onScroll = () => {
    if (navTick) return;
    navTick = true;
    requestAnimationFrame(() => {
      nav && nav.classList.toggle('scrolled', window.scrollY > 36);
      navTick = false;
    });
  };
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  document.querySelectorAll('[data-quick-table]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const code = btn.getAttribute('data-quick-table');
      window.location.href = `/order?table=${encodeURIComponent(code)}`;
    });
  });

  if (reducedMotion || typeof window.gsap === 'undefined') {
    return;
  }

  const gsap = window.gsap;
  if (window.ScrollTrigger) gsap.registerPlugin(window.ScrollTrigger);

  // Clean, fast entrance
  gsap.from('.hero-anim', {
    y: 22,
    opacity: 0,
    duration: 0.65,
    stagger: 0.08,
    ease: 'power2.out',
    clearProps: 'transform,opacity',
  });

  // Lightweight transform-only parallax on hero background (no scale re-rasterization!)
  if (window.ScrollTrigger) {
    gsap.to('.hero-bg-layer', {
      yPercent: 12,
      ease: 'none',
      scrollTrigger: {
        trigger: '.hero',
        start: 'top top',
        end: 'bottom top',
        scrub: 0.3,
      },
    });

    gsap.utils.toArray('.reveal-group').forEach((group) => {
      const items = group.querySelectorAll('.reveal-item');
      gsap.from(items, {
        y: 24,
        opacity: 0,
        duration: 0.55,
        stagger: 0.07,
        ease: 'power2.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: group,
          start: 'top 88%',
          once: true,
        },
      });
    });
  }

  // Light 3D pointer tilt on hero card (throttled via requestAnimationFrame)
  const tiltCard = document.getElementById('heroTiltCard');
  if (tiltCard && window.matchMedia('(pointer: fine)').matches) {
    let rafId = null;
    tiltCard.addEventListener('pointermove', (e) => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        const r = tiltCard.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5;
        const y = (e.clientY - r.top) / r.height - 0.5;
        tiltCard.style.transform = `perspective(1000px) rotateY(${(x * 7).toFixed(2)}deg) rotateX(${(-y * 7).toFixed(2)}deg)`;
        rafId = null;
      });
    });
    tiltCard.addEventListener('pointerleave', () => {
      tiltCard.style.transform = '';
    });
  }
});
