"use client";

import { useEffect } from "react";

export function ScrollIndicators() {
  useEffect(() => {
    const timers = new Map<Element, number>();
    const onScroll = (event: Event) => {
      const target = event.target === document ? document.documentElement : event.target;
      if (!(target instanceof Element)) return;
      target.classList.add("is-scrolling");
      const previous = timers.get(target);
      if (previous !== undefined) window.clearTimeout(previous);
      timers.set(target, window.setTimeout(() => {
        target.classList.remove("is-scrolling");
        timers.delete(target);
      }, 1000));
    };
    const onWheel = (event: WheelEvent) => {
      const active = document.activeElement;
      if (active instanceof HTMLInputElement && active.type === "number") {
        active.blur();
      }
      const target = event.target;
      if (target instanceof HTMLInputElement && target.type === "number") {
        target.blur();
      }
    };
    document.addEventListener("scroll", onScroll, true);
    document.addEventListener("wheel", onWheel, { passive: true });
    return () => {
      document.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("wheel", onWheel);
      timers.forEach((timer, target) => {
        window.clearTimeout(timer);
        target.classList.remove("is-scrolling");
      });
    };
  }, []);
  return null;
}
