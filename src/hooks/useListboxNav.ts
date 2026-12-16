"use client";

import { useCallback, useEffect, useId, useState } from "react";
import type { KeyboardEvent } from "react";

type Options = {
  /** The options currently rendered in the dropdown. Must be a stable array
   *  (state, memo or a module constant) — a new array resets the highlight. */
  items: readonly unknown[];
  open: boolean;
  setOpen: (open: boolean) => void;
  onSelect: (index: number) => void;
  /** "menu" for a button trigger (Space/Home/End also handled), "combobox"
   *  for a text input (those keys stay with the caret). */
  mode?: "menu" | "combobox";
  /** Option highlighted when the list opens — e.g. the current selection.
   *  Defaults to none (-1). */
  initialIndex?: number;
};

/**
 * Keyboard navigation for custom dropdowns: ArrowUp/ArrowDown move the
 * highlight (wrapping), Enter picks it, Escape/Tab close. Focus stays on the
 * trigger and the highlight is exposed through aria-activedescendant.
 *
 * Spread `triggerProps` on the input/button, `listboxProps` on the popup and
 * `optionProps(i)` on each option; style options with `activeIndex`.
 */
export function useListboxNav({
  items,
  open,
  setOpen,
  onSelect,
  mode = "menu",
  initialIndex = -1,
}: Options) {
  const baseId = useId();
  const count = items.length;
  const [activeIndex, setActiveIndex] = useState(-1);

  // Reset the highlight whenever the list opens/closes or its contents
  // change (adjusting state during render, per React's guidance).
  const [prev, setPrev] = useState({ open, items });
  if (prev.open !== open || prev.items !== items) {
    setPrev({ open, items });
    setActiveIndex(open && initialIndex < count ? initialIndex : -1);
  }

  const optionId = useCallback(
    (i: number) => `${baseId}-option-${i}`,
    [baseId],
  );
  const listboxId = `${baseId}-listbox`;

  // Keep the highlighted option visible in scrollable lists.
  useEffect(() => {
    if (!open || activeIndex < 0) return;
    document
      .getElementById(optionId(activeIndex))
      ?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex, optionId]);

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const last = count - 1;
    switch (e.key) {
      case "ArrowDown":
      case "ArrowUp": {
        if (count === 0) return;
        e.preventDefault();
        const down = e.key === "ArrowDown";
        if (!open) {
          setOpen(true);
          // Opening from the keyboard lands on something useful straight away.
          if (initialIndex < 0) {
            setPrev({ open: true, items });
            setActiveIndex(down ? 0 : last);
          }
          return;
        }
        setActiveIndex((i) => {
          if (i < 0 || i > last) return down ? 0 : last;
          if (down) return i >= last ? 0 : i + 1;
          return i <= 0 ? last : i - 1;
        });
        return;
      }
      case "Home":
      case "End": {
        if (mode !== "menu" || !open || count === 0) return;
        e.preventDefault();
        setActiveIndex(e.key === "Home" ? 0 : last);
        return;
      }
      case " ":
        if (mode !== "menu") return;
      // falls through
      case "Enter": {
        // Leave Enter alone (form submit / button toggle) unless an option is
        // actually highlighted.
        if (!open || activeIndex < 0 || activeIndex > last) return;
        e.preventDefault();
        onSelect(activeIndex);
        return;
      }
      case "Escape": {
        if (!open) return;
        // Close only the dropdown — don't let a surrounding modal's window
        // Escape listener close the whole dialog too.
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        return;
      }
      case "Tab": {
        if (open) setOpen(false);
        return;
      }
    }
  };

  const isOpen = open && count > 0;

  return {
    activeIndex,
    setActiveIndex,
    onKeyDown,
    optionId,
    triggerProps: {
      onKeyDown,
      ...(mode === "combobox"
        ? { role: "combobox" as const, "aria-autocomplete": "list" as const }
        : {}),
      "aria-expanded": isOpen,
      "aria-controls": listboxId,
      "aria-activedescendant":
        isOpen && activeIndex >= 0 ? optionId(activeIndex) : undefined,
    },
    listboxProps: { id: listboxId, role: "listbox" as const },
    optionProps: (i: number) => ({
      id: optionId(i),
      role: "option" as const,
      tabIndex: -1,
      onMouseEnter: () => setActiveIndex(i),
    }),
  };
}
