"use client";

import { useEffect, useId, useRef, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { colors } from "@/constants/colors";
import { radius, fontSize } from "@/utils/size";
import Icon, { type IconName } from "@/components/Icon";

type Tone = "danger" | "primary";

const TONES: Record<
  Tone,
  { soft: string; ring: string; ink: string; solid: string; solidHover: string }
> = {
  danger: {
    soft: "#FDECEC",
    ring: "rgba(220,38,38,0.18)",
    ink: "#C62828",
    solid: "#DC2626",
    solidHover: "#B91C1C",
  },
  primary: {
    soft: colors.primarySoft,
    ring: "rgba(16,28,48,0.14)",
    ink: colors.primary,
    solid: colors.primary,
    solidHover: colors.primaryDeep,
  },
};

/** Standard confirmation dialog, shared across the app (Log out, Reject /
 * Ignore enquiry, …). Accessible alertdialog: Escape and the backdrop
 * cancel, focus starts on Cancel (the safe choice) and Tab stays inside,
 * page scroll is locked while open. `tone` picks red for destructive
 * actions (default) or navy for neutral ones. */
export default function ConfirmModal({
  icon,
  title,
  message,
  confirmLabel,
  cancelLabel = "Cancel",
  loadingLabel = "Working…",
  tone = "danger",
  loading,
  onClose,
  onConfirm,
}: {
  icon: IconName;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  loadingLabel?: string;
  tone?: Tone;
  loading: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const t = TONES[tone];
  const titleId = useId();
  const messageId = useId();
  const cardRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  // Kept in a ref so the keydown listener below isn't re-bound (and focus
  // isn't re-grabbed) every time the parent re-renders with a new closure.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  const loadingRef = useRef(loading);
  useEffect(() => {
    loadingRef.current = loading;
  }, [loading]);

  useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    cancelRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        if (!loadingRef.current) closeRef.current();
        return;
      }
      if (e.key !== "Tab" || !cardRef.current) return;
      const focusables = Array.from(
        cardRef.current.querySelectorAll<HTMLElement>(
          "button:not([disabled])",
        ),
      );
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus?.();
    };
  }, []);

  const cancel = () => {
    if (!loading) onClose();
  };

  // Portalled to <body> so a transformed / sticky ancestor (Reveal, the
  // pro sidebar) can't trap the fixed overlay inside its own box.
  return createPortal(
    <div className="cm-overlay" onClick={cancel} style={overlayStyle}>
      <div
        ref={cardRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={messageId}
        onClick={(e) => e.stopPropagation()}
        className="cm-card"
        style={cardStyle}
      >
        <button
          type="button"
          aria-label="Close"
          onClick={cancel}
          disabled={loading}
          className="cm-close"
          style={{
            position: "absolute",
            top: 14,
            right: 14,
            width: 36,
            height: 36,
            borderRadius: "50%",
            color: colors.muted,
            display: "grid",
            placeItems: "center",
          }}
        >
          <Icon name="close" size={16} />
        </button>

        <span
          className="cm-icon"
          style={{
            width: 56,
            height: 56,
            borderRadius: 18,
            background: t.soft,
            color: t.ink,
            display: "grid",
            placeItems: "center",
            boxShadow: `0 0 0 8px ${t.ring}`,
            marginBottom: 22,
          }}
        >
          <Icon name={icon} size={24} />
        </span>

        <h2
          id={titleId}
          style={{
            fontFamily: "var(--font-display)",
            fontSize: fontSize.xl,
            fontWeight: 600,
            letterSpacing: "-0.02em",
            color: colors.ink,
            marginBottom: 8,
            paddingRight: 32,
          }}
        >
          {title}
        </h2>
        <p
          id={messageId}
          style={{
            color: colors.muted,
            fontSize: fontSize.base,
            lineHeight: 1.55,
          }}
        >
          {message}
        </p>

        <div className="cm-actions">
          <button
            ref={cancelRef}
            type="button"
            onClick={cancel}
            disabled={loading}
            className="cm-btn cm-btn-ghost"
            style={{
              height: 46,
              padding: "0 20px",
              borderRadius: radius.md,
              border: `1.5px solid ${colors.line}`,
              background: colors.card,
              color: colors.ink2,
              fontWeight: 600,
              fontSize: fontSize.sm,
            }}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            aria-busy={loading}
            className="cm-btn cm-btn-solid"
            style={
              {
                "--cm-solid": t.solid,
                "--cm-solid-hover": t.solidHover,
                height: 46,
                padding: "0 22px",
                borderRadius: radius.md,
                color: colors.white,
                fontWeight: 700,
                fontSize: fontSize.sm,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
              } as CSSProperties
            }
          >
            {loading && <span className="cm-spinner" aria-hidden="true" />}
            {loading ? loadingLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

const overlayStyle = {
  position: "fixed" as const,
  inset: 0,
  zIndex: 1000,
  background: colors.overlay,
  backdropFilter: "blur(6px)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: 20,
};

const cardStyle = {
  position: "relative" as const,
  width: "min(440px, 100%)",
  background: colors.card,
  borderRadius: 24,
  padding: "30px 28px 24px",
  boxShadow: "0 40px 90px -30px rgba(10,20,34,0.6)",
  textAlign: "left" as const,
};
