import { useEffect } from "react";
import { useSupportChatStore } from "@/store/useSupportChatStore";

// Opens on this many scrolls, once they add up to a real move down the page...
const SCROLLS_TO_OPEN = 2;
const MIN_TRAVEL = 400;
// ...or on one long scroll of this many screens.
const LONG_SCROLL_SCREENS = 1.5;
// A gap this long separates one scroll from the next.
const PAUSE_MS = 250;
// Browsing pages only, never forms or account pages.
const PAGES = ["/", "/realty", "/professionals", "/blog"];

// Lasts until the site is reloaded, same as dismissing the chat's message.
let seen = false;

/** In the middle of filling in a field. One that merely kept the focus, empty
 * or scrolled out of view, doesn't count. */
function isTyping(): boolean {
  const field = document.activeElement;
  if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement)) return false;
  const { top, bottom } = field.getBoundingClientRect();
  const visible = bottom > 0 && top < window.innerHeight;
  return visible && (field.value !== "" || field.getAttribute("aria-expanded") === "true");
}

/** Typing, or a popup covering the page. */
function isBusy(): boolean {
  if (isTyping()) return true;
  let el = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
  for (; el; el = el.parentElement) {
    const style = getComputedStyle(el);
    if (style.position === "fixed" && Number(style.zIndex) >= 100) return true;
  }
  return false;
}

/** Opens the chat by itself, once per page load, after the visitor's
 * second scroll — so they notice it's there. Opening it by hand first, or
 * dismissing its message (`enabled` false), cancels this. */
export function useAutoOpen(pathname: string, enabled: boolean) {
  const phase = useSupportChatStore((s) => s.phase);

  useEffect(() => {
    if (phase !== "closed") seen = true;
  }, [phase]);

  const watching = enabled && phase === "closed" && PAGES.includes(pathname);
  useEffect(() => {
    if (!watching || seen) return;
    let scrolls = 0;
    let travelled = 0;
    let lastY = window.scrollY;
    let lastAt = -Infinity;

    const onScroll = () => {
      const now = performance.now();
      if (now - lastAt > PAUSE_MS) scrolls += 1;
      lastAt = now;
      travelled += Math.abs(window.scrollY - lastY);
      lastY = window.scrollY;
      // Downloads the chat ahead of time, so it opens without a delay.
      if (scrolls === 1) void import("./ChatWindow");
      const enough =
        (scrolls >= SCROLLS_TO_OPEN && travelled >= MIN_TRAVEL) ||
        travelled >= window.innerHeight * LONG_SCROLL_SCREENS;
      if (enough && !isBusy()) useSupportChatStore.getState().autoOpen();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [watching, pathname]);
}
