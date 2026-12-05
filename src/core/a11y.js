// RehabCounselor AI - Accessibility Runtime & Keyboard Navigation Primitives (M10 / D24)
// Traces to PRD v4: "Everyone Can Operate It" & plan/10-keyboard-only-journey.md

/**
 * Query OS reduced-motion preference live without caching or persisting to localStorage
 * (OS preference is the single source of truth).
 */
export function prefersReducedMotion() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Mark decorative FontAwesome icons aria-hidden="true" so screen readers skip PUA glyphs.
 */
export function silenceDecorativeIcons(root) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  const icons = root.querySelectorAll('i[class*="fa-"]:not([aria-hidden])');
  icons.forEach((icon) => icon.setAttribute("aria-hidden", "true"));
}

let a11yRuntimeInitialized = false;

/**
 * Install global delegated keyboard activation ([data-activate]) and icon aria-hidden observer.
 * Called once during initApp().
 */
export function initA11yRuntime() {
  if (a11yRuntimeInitialized || typeof document === "undefined") return;
  a11yRuntimeInitialized = true;

  // Single delegated Enter / Space activation primitive for non-button interactive controls
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const target = e.target;
    if (!target || typeof target.closest !== "function") return;

    const tag = (target.tagName || "").toUpperCase();
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable) {
      return;
    }

    const activatable = target.closest("[data-activate]");
    if (!activatable) return;

    // Native buttons/links already handle Enter natively; avoid double-click
    const actTag = (activatable.tagName || "").toUpperCase();
    if (actTag === "BUTTON" || (actTag === "A" && activatable.hasAttribute("href"))) {
      return;
    }

    if (e.key === " ") e.preventDefault();
    activatable.click();
  });

  // Initial icon sweep + MutationObserver for dynamically rendered views
  silenceDecorativeIcons(document.body);
  if (typeof MutationObserver !== "undefined") {
    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (node.nodeType === 1) {
            if (node.matches && node.matches('i[class*="fa-"]:not([aria-hidden])')) {
              node.setAttribute("aria-hidden", "true");
            }
            silenceDecorativeIcons(node);
          }
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }
}

/**
 * Enable roving tabindex keyboard navigation (Arrow keys + Home/End) on a group of items.
 */
export function bindRovingNavigation(items, orientation = "both") {
  const list = Array.from(items || []).filter(Boolean);
  if (list.length === 0) return;

  list.forEach((el, idx) => {
    if (!el.hasAttribute("tabindex")) {
      el.setAttribute("tabindex", idx === 0 ? "0" : "-1");
    }
    el.addEventListener("keydown", (e) => {
      const visible = list.filter((item) => item.style.display !== "none" && item.offsetParent !== null);
      if (visible.length === 0) return;
      const curIdx = visible.indexOf(el);
      if (curIdx === -1) return;

      let nextIdx = null;
      const isNext =
        (orientation !== "horizontal" && e.key === "ArrowDown") ||
        (orientation !== "vertical" && e.key === "ArrowRight");
      const isPrev =
        (orientation !== "horizontal" && e.key === "ArrowUp") ||
        (orientation !== "vertical" && e.key === "ArrowLeft");

      if (isNext) nextIdx = (curIdx + 1) % visible.length;
      else if (isPrev) nextIdx = (curIdx - 1 + visible.length) % visible.length;
      else if (e.key === "Home") nextIdx = 0;
      else if (e.key === "End") nextIdx = visible.length - 1;

      if (nextIdx !== null) {
        e.preventDefault();
        visible.forEach((item, i) => item.setAttribute("tabindex", i === nextIdx ? "0" : "-1"));
        visible[nextIdx].focus();
      }
    });
  });
}

/**
 * Recompute accessible name on an ICF drop zone header (<h4>) from its currently placed items.
 */
export function updateZoneAccessibleName(zoneEl, zoneLabel) {
  if (!zoneEl) return;
  const header = zoneEl.querySelector("h4");
  if (!header) return;
  const mount = zoneEl.querySelector(".zone-mount-point");
  const itemTexts = mount
    ? Array.from(mount.querySelectorAll(".factor-tag > span:first-child, .spring-snapped"))
        .map((n) => n.textContent.trim())
        .filter(Boolean)
    : [];
  const label = itemTexts.length > 0
    ? `放入「${zoneLabel}」，目前 ${itemTexts.length} 項：${itemTexts.join("、")}`
    : `放入「${zoneLabel}」，目前 0 項`;
  header.setAttribute("aria-label", label);
}

/**
 * Enhance a modal overlay with dialog semantics, Escape close, Tab focus trap, and focus return.
 */
export function enhanceModalDialog(overlay, closeFn, triggerEl = null) {
  if (!overlay) return;
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");

  const getFocusable = () =>
    Array.from(
      overlay.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter((el) => el.offsetParent !== null);

  const onKeyDown = (e) => {
    if (!overlay.classList.contains("show")) return;
    if (e.key === "Escape") {
      e.preventDefault();
      closeFn();
      return;
    }
    if (e.key === "Tab") {
      const focusable = getFocusable();
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  if (overlay._a11yKeyHandler) {
    document.removeEventListener("keydown", overlay._a11yKeyHandler);
  }
  overlay._a11yKeyHandler = onKeyDown;
  document.addEventListener("keydown", onKeyDown);

  setTimeout(() => {
    const focusable = getFocusable();
    if (focusable.length > 0) focusable[0].focus();
  }, 60);

  return () => {
    document.removeEventListener("keydown", onKeyDown);
    if (triggerEl && typeof triggerEl.focus === "function" && triggerEl.isConnected) {
      triggerEl.focus();
    }
  };
}
