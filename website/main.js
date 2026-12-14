(function () {
  "use strict";

  const config = window.TYPEFOUNDRY_SITE || {};
  const doc = document;
  const root = doc.documentElement;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Version labels
  doc.querySelectorAll("[data-version]").forEach((el) => {
    el.textContent = config.version ? `v${config.version}` : el.textContent;
  });
  doc.querySelectorAll("[data-platform]").forEach((el) => {
    el.textContent = config.platform || el.textContent;
  });

  // Download links
  const downloadMap = {
    dmg: config.downloadDmg,
    zip: config.downloadZip,
    checksum: config.checksum,
  };
  doc.querySelectorAll("[data-download]").forEach((el) => {
    const key = el.getAttribute("data-download");
    const url = downloadMap[key];
    if (!url) {
      el.setAttribute("aria-disabled", "true");
      el.addEventListener("click", (event) => event.preventDefault());
      return;
    }
    el.setAttribute("href", url);
    if (key === "dmg" || key === "zip") {
      el.setAttribute("download", "");
    }
  });

  // Year
  doc.querySelectorAll("[data-year]").forEach((el) => {
    el.textContent = String(new Date().getFullYear());
  });

  // Sticky header
  const header = doc.querySelector(".site-header");
  const yongHero = doc.querySelector(".yong-hero");
  const yongAi = doc.querySelector(".yong-ai");
  const onScroll = () => {
    if (header) header.classList.toggle("scrolled", window.scrollY > 18);
    if (!reduceMotion) {
      if (yongHero) yongHero.style.setProperty("--yong-shift", `${Math.min(90, window.scrollY * 0.045)}px`);
      if (yongAi) yongAi.style.setProperty("--yong-shift", `${Math.min(60, Math.max(0, window.scrollY - 1400) * 0.025)}px`);
    }
  };
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  // Active section navigation
  const navAnchors = [...doc.querySelectorAll(".nav-links a")];
  const sections = navAnchors
    .map((link) => doc.querySelector(link.getAttribute("href")))
    .filter(Boolean);
  if (!reduceMotion && "IntersectionObserver" in window && sections.length) {
    const navObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const id = `#${entry.target.id}`;
          navAnchors.forEach((link) => link.classList.toggle("is-active", link.getAttribute("href") === id));
        });
      },
      { rootMargin: "-28% 0px -58% 0px", threshold: 0.01 },
    );
    sections.forEach((section) => navObserver.observe(section));
  }

  // Mobile menu
  const toggle = doc.querySelector(".menu-toggle");
  const mobileMenu = doc.querySelector("#mobile-menu");
  const closeMenu = () => {
    if (!toggle || !mobileMenu) return;
    toggle.setAttribute("aria-expanded", "false");
    mobileMenu.hidden = true;
    doc.body.classList.remove("no-scroll");
  };
  if (toggle && mobileMenu) {
    toggle.addEventListener("click", () => {
      const open = toggle.getAttribute("aria-expanded") === "true";
      toggle.setAttribute("aria-expanded", String(!open));
      mobileMenu.hidden = open;
      doc.body.classList.toggle("no-scroll", !open);
    });
    mobileMenu.querySelectorAll("a").forEach((link) => link.addEventListener("click", closeMenu));
    doc.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeMenu();
    });
  }
  window.addEventListener("resize", () => {
    if (window.innerWidth > 820) closeMenu();
  });

  // Reveal on scroll
  const revealItems = [...doc.querySelectorAll("[data-reveal]")];
  if (!reduceMotion && "IntersectionObserver" in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.1, rootMargin: "0px 0px -8% 0px" },
    );
    revealItems.forEach((item) => observer.observe(item));
  } else {
    revealItems.forEach((item) => item.classList.add("is-visible"));
  }

  // Count-up stats
  const counters = [...doc.querySelectorAll("[data-count]")];
  const formatNumber = (value) => Math.round(value).toLocaleString("zh-CN");
  const animateCount = (el) => {
    const target = Number(el.getAttribute("data-count"));
    if (!Number.isFinite(target)) return;
    const prefix = el.getAttribute("data-prefix") || "";
    const suffix = el.getAttribute("data-suffix") || "";
    if (reduceMotion) {
      el.textContent = `${prefix}${formatNumber(target)}${suffix}`;
      return;
    }
    const started = performance.now();
    const duration = 1000;
    const tick = (now) => {
      const progress = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      el.textContent = `${prefix}${formatNumber(target * eased)}${suffix}`;
      if (progress < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  if ("IntersectionObserver" in window) {
    const counterObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          animateCount(entry.target);
          counterObserver.unobserve(entry.target);
        });
      },
      { threshold: 0.7 },
    );
    counters.forEach((el) => counterObserver.observe(el));
  } else {
    counters.forEach(animateCount);
  }

  // Subtle hero parallax
  const parallax = doc.querySelector("[data-parallax]");
  if (parallax && !reduceMotion && window.matchMedia("(pointer: fine)").matches) {
    const hero = doc.querySelector(".hero-visual");
    hero?.addEventListener("pointermove", (event) => {
      const rect = hero.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      parallax.style.transform = `rotate(-1.4deg) translate3d(${x * 10}px, ${y * 8}px, 0)`;
    });
    hero?.addEventListener("pointerleave", () => {
      parallax.style.transform = "";
    });
  }

  // Screenshot lightbox
  const lightbox = doc.querySelector("#lightbox");
  const lightboxImg = lightbox?.querySelector("img");
  const closeLightbox = () => {
    if (lightbox && typeof lightbox.close === "function" && lightbox.open) lightbox.close();
  };
  doc.querySelectorAll("[data-zoom]").forEach((figure) => {
    figure.addEventListener("click", () => {
      if (!lightbox || !lightboxImg) return;
      const src = figure.getAttribute("data-zoom");
      if (!src) return;
      lightboxImg.setAttribute("src", src);
      lightboxImg.setAttribute("alt", figure.querySelector("img")?.getAttribute("alt") || "截图预览");
      if (typeof lightbox.showModal === "function") lightbox.showModal();
    });
  });
  lightbox?.querySelector(".lightbox-close")?.addEventListener("click", closeLightbox);
  lightbox?.addEventListener("click", (event) => {
    if (event.target === lightbox) closeLightbox();
  });
  doc.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeLightbox();
  });
})();
