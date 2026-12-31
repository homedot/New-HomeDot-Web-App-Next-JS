import { useEffect } from "react";

/** Stops the page behind an overlay from scrolling while `locked` is true.
 * Set on <body> rather than <html>: globals.css gives body `overflow-x:
 * hidden`, so locking <html> would turn body into its own scroll container
 * and break sticky elements. The scroll position is left untouched. */
export function useBodyScrollLock(locked: boolean) {
  useEffect(() => {
    if (!locked) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [locked]);
}
