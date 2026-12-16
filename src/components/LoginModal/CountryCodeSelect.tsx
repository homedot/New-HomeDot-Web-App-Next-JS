"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { colors } from "@/constants/colors";
import { radius, spacing, fontSize, shadow } from "@/utils/size";
import Icon from "@/components/Icon";
import { useListboxNav } from "@/hooks/useListboxNav";
import { COUNTRIES } from "./shared";

const DEFAULT_COUNTRY = COUNTRIES.find((c) => c.code === "IN") ?? COUNTRIES[0];

/** Dial-code picker for the login/registration phone fields: current flag +
 * code as the trigger, a searchable dropdown (by country name, ISO code, or
 * dial code) listing every country from src/utils/CountryCode.ts. */
export default function CountryCodeSelect({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (dialCode: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const selected = COUNTRIES.find((c) => c.dial_code === value) ?? DEFAULT_COUNTRY;

  useEffect(() => {
    if (!open) return;
    const focusTimer = setTimeout(() => searchRef.current?.focus(), 0);
    const onOutside = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(focusTimer);
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const q = query.trim().toLowerCase();
  // Memoised so the keyboard highlight only resets when the results change.
  const filtered = useMemo(
    () =>
      q
        ? COUNTRIES.filter(
            (c) =>
              c.name.toLowerCase().includes(q) ||
              c.code.toLowerCase().includes(q) ||
              c.dial_code.replace(/\s/g, "").includes(q.replace(/\s/g, "")),
          )
        : COUNTRIES,
    [q],
  );

  const pick = (dialCode: string) => {
    onChange(dialCode);
    setOpen(false);
    triggerRef.current?.focus();
  };

  // ArrowUp/ArrowDown move through the list from the search box, Enter picks.
  // Starts on the current country, or the first match once a query is typed.
  const selectedIndex = filtered.findIndex((c) => c.code === selected.code);
  const nav = useListboxNav({
    items: filtered,
    open,
    setOpen: (next) => {
      setOpen(next);
      if (!next) triggerRef.current?.focus();
    },
    onSelect: (i) => pick(filtered[i].dial_code),
    mode: "combobox",
    initialIndex: selectedIndex >= 0 ? selectedIndex : q ? 0 : -1,
  });

  return (
    <div ref={rootRef} style={{ position: "relative", flexShrink: 0 }}>
      <button
        ref={triggerRef}
        type="button"
        onKeyDown={(e) => {
          // ArrowDown/ArrowUp on the closed trigger opens the list.
          if (disabled || open) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setQuery("");
            setOpen(true);
          }
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          if (disabled) return;
          if (!open) setQuery("");
          setOpen((o) => !o);
        }}
        disabled={disabled}
        aria-label="Select country code"
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          border: "none",
          background: "none",
          fontSize: fontSize.md,
          fontWeight: 600,
          color: colors.ink,
          paddingRight: 10,
          borderRight: `1px solid ${colors.line}`,
          marginRight: 2,
          cursor: disabled ? "default" : "pointer",
          opacity: disabled ? 0.7 : 1,
        }}
      >
        <span style={{ fontSize: 17, lineHeight: 1 }}>{selected.flag_emoji}</span>
        {selected.dial_code}
        {!disabled && <Icon name="chevronDown" size={14} color={colors.muted} />}
      </button>

      {open && (
        <div
          style={{
            position: "absolute",
            top: "calc(100% + 8px)",
            left: 0,
            zIndex: 20,
            width: 290,
            maxHeight: 320,
            display: "flex",
            flexDirection: "column",
            background: colors.white,
            border: `1px solid ${colors.line}`,
            borderRadius: radius.md,
            boxShadow: shadow.lg,
            overflow: "hidden",
          }}
        >
          <div style={{ padding: spacing.sm + 2, borderBottom: `1px solid ${colors.line}` }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: spacing.sm,
                height: 38,
                border: `1.5px solid ${colors.line}`,
                borderRadius: radius.sm,
                padding: "0 10px",
                background: colors.bg,
              }}
            >
              <Icon name="search" size={15} color={colors.muted} />
              <input
                ref={searchRef}
                type="text"
                placeholder="Search country or code"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                {...nav.triggerProps}
                style={{
                  border: "none",
                  outline: "none",
                  background: "none",
                  width: "100%",
                  fontSize: fontSize.sm + 0.5,
                  color: colors.ink,
                }}
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    searchRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  style={{ display: "flex", flexShrink: 0, color: colors.muted }}
                >
                  <Icon name="close" size={13} />
                </button>
              )}
            </div>
          </div>

          <div {...nav.listboxProps} style={{ overflowY: "auto" }}>
            {filtered.length === 0 && (
              <p style={{ padding: spacing.md, fontSize: fontSize.sm, color: colors.muted, textAlign: "center" }}>
                No countries found
              </p>
            )}
            {filtered.map((c, i) => (
              <button
                key={c.code}
                type="button"
                {...nav.optionProps(i)}
                role="option"
                aria-selected={c.code === selected.code}
                onClick={() => pick(c.dial_code)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: spacing.sm + 2,
                  width: "100%",
                  padding: "9px 12px",
                  textAlign: "left",
                  background:
                    c.code === selected.code
                      ? colors.primarySoft
                      : i === nav.activeIndex
                        ? "#F5F5F7"
                        : "transparent",
                  boxShadow:
                    i === nav.activeIndex && c.code === selected.code
                      ? `inset 0 0 0 1.5px ${colors.primary}`
                      : "none",
                }}
              >
                <span style={{ fontSize: 17, lineHeight: 1, flexShrink: 0 }}>{c.flag_emoji}</span>
                <span
                  style={{
                    flex: 1,
                    fontSize: fontSize.sm + 0.5,
                    color: colors.ink,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {c.name}
                </span>
                <span style={{ fontSize: fontSize.sm, fontWeight: 600, color: colors.muted, flexShrink: 0 }}>
                  {c.dial_code}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
