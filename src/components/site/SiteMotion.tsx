import { useEffect, useRef, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";

// Content stays visible without JavaScript; entrances never remount the route.
export function SiteMotion({ children }: { children: ReactNode }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof IntersectionObserver === "undefined") return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const selector = ".cosmic-card, .motion-card, [data-motion-surface], h1";
    const seen = new WeakSet<Element>();
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        if (entry.target instanceof HTMLElement && !preference.matches) {
          entry.target.classList.add("motion-arrive");
        }
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.08 });

    function observe(element: Element) {
      if (seen.has(element) || element.closest('nav, [role="dialog"], [role="alertdialog"]')) return;
      seen.add(element);
      observer.observe(element);
    }
    function scan(element: Element) {
      if (element.matches(selector)) observe(element);
      element.querySelectorAll(selector).forEach(observe);
    }
    scan(root);
    const mutations = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof Element) scan(node);
        }
      }
    });
    mutations.observe(root, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      mutations.disconnect();
    };
  }, [pathname]);

  return <div ref={rootRef} className="site-motion-root contents">{children}</div>;
}