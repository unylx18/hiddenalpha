"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

export const stillMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * One observer for the front page: [data-reveal] blocks rise in once, [data-live] blocks pause
 * their loops while off screen. Without JavaScript nothing is ever hidden.
 */
export function WelcomeMotion({ children, className = "" }: { children: ReactNode; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = root.current;
    if (!node) return;
    node.classList.add("wl-js");
    const reveal = new IntersectionObserver(list => list.forEach(e => {
      if (e.isIntersecting) { e.target.classList.add("in"); reveal.unobserve(e.target); }
    }), { rootMargin: "0px 0px -10% 0px" });
    const live = new IntersectionObserver(list => list.forEach(e => e.target.classList.toggle("wl-off", !e.isIntersecting)), { rootMargin: "120px" });
    node.querySelectorAll("[data-reveal]").forEach(el => reveal.observe(el));
    node.querySelectorAll("[data-live]").forEach(el => live.observe(el));
    return () => { reveal.disconnect(); live.disconnect(); };
  }, []);
  return <div ref={root} className={className}>{children}</div>;
}

/** Runs once, the first time the element is properly on screen. */
export function useSeen<T extends Element>(onSeen: () => void | (() => void)) {
  const ref = useRef<T>(null);
  const callback = useRef(onSeen);
  useEffect(() => { callback.current = onSeen; });
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    let stop: void | (() => void);
    const seen = new IntersectionObserver(list => {
      if (!list.some(e => e.isIntersecting)) return;
      seen.disconnect();
      stop = callback.current();
    }, { threshold: 0.5 });
    seen.observe(node);
    return () => { seen.disconnect(); stop?.(); };
  }, []);
  return ref;
}

/** Counts from the last shown number to `value`. */
export function useCountUp(value: number, duration = 450) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    const still = stillMotion();
    let frame = 0, began: number | null = null;
    const step = (now: number) => {
      began ??= now;
      const p = still ? 1 : Math.min(1, (now - began) / duration);
      from.current = p === 1 ? value : start + (value - start) * (1 - (1 - p) ** 4);
      setShown(from.current);
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);
  return shown;
}
