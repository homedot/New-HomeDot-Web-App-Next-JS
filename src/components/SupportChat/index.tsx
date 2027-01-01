"use client";

import { useEffect, useState, useSyncExternalStore, type CSSProperties } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import Icon from "@/components/Icon";
import { colors } from "@/constants/colors";
import { hexToRgb } from "@/utils/color";
import { useAuthStore } from "@/store/useAuthStore";
import { useProfileStore } from "@/store/useProfileStore";
import { useProfessionalHomeStore } from "@/store/useProfessionalHomeStore";
import { useSupportChatStore } from "@/store/useSupportChatStore";
import { getActiveRole, getAuthToken } from "@/utils/authStorage";
import SmileMark from "./SmileMark";
import type { ChatMode } from "./types";
import { useAutoOpen } from "./useAutoOpen";
import "./support-chat.css";

// The chat itself only downloads once someone opens it.
const ChatWindow = dynamic(() => import("./ChatWindow"), { ssr: false });

// The least time between one toast going away and scrolling showing the next.
const TOAST_REST_MS = 15000;

// Professionals get their own chat, with their own answers, wherever the
// professional workspace is in use (same split as RoleGate).
function currentMode(pathname: string): ChatMode {
  if (pathname === "/professional" || pathname.startsWith("/professional/")) return "professional";
  return getAuthToken() && getActiveRole() === "professional" ? "professional" : "user";
}

// Buttons, icons and the user's own messages. The site's accent blue is too
// light behind white text, so this is a deeper shade of it.
const THEME: Record<ChatMode, { main: string; tint: string }> = {
  user: { main: "#0B66D0", tint: "#E8F2FF" },
  professional: { main: colors.primary, tint: "#FFF3DC" },
};

const never = () => () => {};

/** Floating support chat, mounted once in the root layout so a conversation
 * carries on while the user moves between pages. */
export default function SupportChat() {
  const pathname = usePathname();
  const { phase, round, open } = useSupportChatStore();
  // Re-read on login/logout as well as on navigation.
  useAuthStore((s) => s.token);
  const mode = useSyncExternalStore<ChatMode | null>(never, () => currentMode(pathname), () => null);
  const [unread, setUnread] = useState(0);
  // Each page gets its own toast, and a long scroll brings it back. Closing it
  // with the X keeps it away until the site is reloaded.
  const [scrolls, setScrolls] = useState(0);
  const [finished, setFinished] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const toastKey = `${pathname}-${scrolls}`;
  const showToast = phase === "closed" && !muted && finished !== toastKey;
  const waiting = phase === "closed" && !muted && finished === toastKey;

  useAutoOpen(pathname, mode === "user" && !muted);

  useEffect(() => {
    if (!waiting) return;
    const readyAt = Date.now() + TOAST_REST_MS;
    // Listening in the capture phase also covers pages that scroll inside a
    // panel rather than the window.
    const last = new WeakMap<Element, number>();
    let travelled = 0;
    const onScroll = (e: Event) => {
      const el = e.target instanceof Element ? e.target : document.documentElement;
      const top = el.scrollTop;
      travelled += Math.abs(top - (last.get(el) ?? top));
      last.set(el, top);
      if (travelled > window.innerHeight && Date.now() > readyAt) setScrolls((n) => n + 1);
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", onScroll, { capture: true });
  }, [waiting]);

  // Logging out ends the chat, since it may show account details. Every
  // logout clears the tokens and then the loaded profile; an expired session
  // only loses the tokens, and there the chat stays, so a half-written
  // enquiry survives logging back in.
  useEffect(() => {
    const signedInAs = () => useProfileStore.getState().profile ?? useProfessionalHomeStore.getState().home;
    return useAuthStore.subscribe((now, before) => {
      if (now.token || !before.token || !signedInAs()) return;
      setTimeout(() => {
        if (!signedInAs()) useSupportChatStore.getState().reset();
      }, 0);
    });
  }, []);

  if (!mode) return null;

  const vars = {
    "--sc-primary": THEME[mode].main,
    "--sc-deep": colors.primaryDeep,
    "--sc-soft": THEME[mode].tint,
    "--sc-accent": mode === "professional" ? colors.gold : colors.accent,
    "--sc-accent-rgb": hexToRgb(mode === "professional" ? colors.gold : colors.accent),
    "--sc-bg": colors.bg,
    "--sc-card": colors.card,
    "--sc-ink": colors.ink,
    "--sc-ink2": colors.ink2,
    "--sc-muted": colors.muted,
    "--sc-line": colors.line,
    "--sc-price": colors.price,
  } as CSSProperties;

  const showLauncher = phase === "closed" || phase === "minimised";
  const openChat = () => {
    setUnread(0);
    setFinished(toastKey);
    open();
  };

  return (
    <div className={`sc-root sc-${mode}`} style={vars}>
      {phase !== "closed" && <ChatWindow key={`${mode}-${round}`} mode={mode} phase={phase} onUnread={() => setUnread((n) => n + 1)} />}

      {showLauncher && (
        <div className="sc-dock">
          {showToast && (
            <div
              key={toastKey}
              className="sc-teaser"
              onAnimationEnd={(e) => {
                if (e.target === e.currentTarget) setFinished(toastKey);
              }}
            >
              <button type="button" className="sc-teaser-open" onClick={openChat}>
                <span className="sc-avatar" aria-hidden="true">
                  <SmileMark size={24} />
                </span>
                <span>
                  {mode === "professional" ? "Questions about enquiries or projects?" : "Looking for a property or a project quote?"} <b>I can help.</b>
                </span>
              </button>
              <button type="button" className="sc-teaser-close" onClick={() => setMuted(true)} aria-label="Dismiss message">
                <Icon name="close" size={12} strokeWidth={2.6} />
              </button>
            </div>
          )}
          <button type="button" className="sc-launcher" onClick={openChat} aria-label={phase === "minimised" ? "Continue support chat" : "Open support chat"}>
            <SmileMark />
            {unread > 0 && <span className="sc-unread">{unread > 9 ? "9+" : unread}</span>}
          </button>
        </div>
      )}
    </div>
  );
}
