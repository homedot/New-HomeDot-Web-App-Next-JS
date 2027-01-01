"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import Icon from "@/components/Icon";
import LoginModal, { type LoginModalHandle } from "@/components/LoginModal";
import { useAuthStore } from "@/store/useAuthStore";
import { useProfileStore } from "@/store/useProfileStore";
import { useProfessionalHomeStore } from "@/store/useProfessionalHomeStore";
import { useSupportChatStore } from "@/store/useSupportChatStore";
import { getAuthToken } from "@/utils/authStorage";
import { Conversation } from "./conversation";
import Composer from "./Composer";
import Explore from "./Explore";
import MessageBlock, { RichText } from "./MessageBlock";
import SmileMark from "./SmileMark";
import type { ChatMode, Message } from "./types";

// LoginModal shows its "success" step for 1.5s before it closes.
const LOGIN_SETTLE_MS = 1700;
const SMALL_SCREEN = "(max-width: 640px)";

const clock = (at: number) => new Date(at).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });

export default function ChatWindow({ mode, phase, onUnread }: { mode: ChatMode; phase: "open" | "minimised" | "closing"; onUnread: () => void }) {
  const router = useRouter();
  const [chat] = useState(() => new Conversation(mode));
  const state = useSyncExternalStore(chat.subscribe, chat.getState, chat.getState);
  const { minimise, close, peeking, engage } = useSupportChatStore();
  const loginRef = useRef<LoginModalHandle>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const token = useAuthStore((s) => s.token);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    chat.start({
      isLoggedIn: () => !!getAuthToken(),
      firstName: () => {
        if (!getAuthToken()) return undefined;
        const name = mode === "professional" ? useProfessionalHomeStore.getState().home?.name : useProfileStore.getState().profile?.name;
        return name?.trim().split(/\s+/)[0];
      },
      profile: () => {
        const p = useProfileStore.getState().profile;
        return { name: p?.name?.trim() || undefined, phone: p?.mobile };
      },
      openLogin: () => loginRef.current?.open(),
      go: (href) => {
        if (/^https?:/.test(href)) {
          window.open(href, "_blank", "noopener,noreferrer");
          return;
        }
        // On a phone the chat covers the page, so step aside to show it.
        if (window.matchMedia(SMALL_SCREEN).matches) minimise();
        router.push(href);
      },
    });
    return () => chat.destroy();
  }, [chat, mode, router, minimise]);

  // Pick up where we left off once a login goes through.
  const hadToken = useRef(!!token);
  useEffect(() => {
    if (!token || hadToken.current) {
      hadToken.current = !!token;
      return;
    }
    hadToken.current = true;
    const timer = setTimeout(() => chat.loggedIn(), LOGIN_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [token, chat]);

  useLayoutEffect(() => {
    const log = logRef.current;
    // A new chat opens on its greeting, not on the end of the Explore screen.
    log?.scrollTo({ top: state.messages.length > 1 ? log.scrollHeight : 0, behavior: "smooth" });
  }, [state.messages.length, state.typing, state.chips, state.menu, phase]);

  // The photo picker, a longer draft or the phone's keyboard all shrink the
  // list; keep the latest message in view unless the user has scrolled up.
  useEffect(() => {
    const log = logRef.current;
    if (!log) return;
    let height = log.clientHeight;
    const observer = new ResizeObserver(() => {
      const lost = height - log.clientHeight;
      height = log.clientHeight;
      if (lost > 0 && log.scrollHeight - log.scrollTop - log.clientHeight <= lost + 80) log.scrollTop = log.scrollHeight;
    });
    observer.observe(log);
    return () => observer.disconnect();
  }, []);

  // Replies that arrive while minimised show as a count on the button.
  const counted = useRef(0);
  const last = state.messages[state.messages.length - 1];
  useEffect(() => {
    if (!last || last.id <= counted.current) return;
    counted.current = last.id;
    if (phase === "minimised" && last.from === "support") onUnread();
  }, [last, phase, onUnread]);

  const pro = mode === "professional";
  const requestClose = () => (state.drafting ? setConfirming(true) : close());

  return (
    <>
      <section
        className={`sc-window${phase === "minimised" ? " is-hidden" : ""}${phase === "closing" ? " is-closing" : ""}${peeking ? " is-peeking" : ""}`}
        role="dialog"
        aria-label={pro ? "HomeDot Pro Support chat" : "HomeDot Support chat"}
        onClick={peeking ? engage : undefined}
        onFocus={peeking ? engage : undefined}
        onKeyDown={(e) => {
          if (e.key === "Escape") minimise();
        }}
      >
        <header className="sc-head">
          <span className="sc-face" aria-hidden="true">
            <SmileMark size={27} />
          </span>
          <div>
            <h2>
              HomeDot Support{pro && <em>Pro</em>}
            </h2>
            <p>Automated assistant</p>
          </div>
          {!state.menu && (
            <button type="button" onClick={() => chat.explore()} aria-label="Explore what I can do" title="Explore">
              <Icon name="grid" size={18} strokeWidth={2} />
            </button>
          )}
          <button type="button" onClick={minimise} aria-label="Minimise chat">
            <Icon name="minus" size={19} strokeWidth={2.2} />
          </button>
          <button type="button" onClick={requestClose} aria-label="End chat">
            <Icon name="close" size={18} strokeWidth={2.2} />
          </button>
        </header>

        {state.progress && (
          <div className="sc-progress">
            <span>{state.progress.label}</span>
            <div role="progressbar" aria-label={state.progress.label} aria-valuemin={0} aria-valuemax={state.progress.total} aria-valuenow={state.progress.done}>
              <i style={{ transform: `scaleX(${state.progress.done / state.progress.total})` }} />
            </div>
            <b>
              {state.progress.done}/{state.progress.total}
            </b>
          </div>
        )}

        <div className="sc-log" ref={logRef} role="log" aria-live="polite">
          {state.messages.map((m, i) => (
            <Row key={m.id} message={m} previous={state.messages[i - 1]} next={state.messages[i + 1]} chat={chat} />
          ))}
          {state.typing && (
            <div className="sc-row">
              <span className="sc-avatar is-thinking" aria-hidden="true">
                <SmileMark size={17} />
              </span>
              <span className="sc-bubble sc-typing" aria-label="Typing">
                <i />
                <i />
                <i />
              </span>
            </div>
          )}
          {state.menu && !state.typing && <Explore chat={chat} />}
          {state.chips.length > 0 && !state.menu && !state.typing && (
            <div className="sc-chips">
              {state.chips.map((c, i) => (
                <button key={`${c.label}-${i}`} type="button" className={c.primary ? "is-primary" : undefined} style={{ animationDelay: `${Math.min(i, 10) * 45}ms` }} onClick={() => chat.tap(c)}>
                  {c.icon && (
                    <span>
                      <Icon name={c.icon} size={14} strokeWidth={2} />
                    </span>
                  )}
                  {c.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <Composer chat={chat} ask={state.ask} active={phase === "open" && !peeking} />

        {confirming && (
          <div className="sc-confirm" role="alertdialog" aria-label="End chat?">
            <div>
              <h3>End this chat?</h3>
              <p>You haven&apos;t finished yet. Ending the chat clears your answers. You can minimise it instead and come back.</p>
              <button
                type="button"
                className="is-primary"
                autoFocus
                onClick={() => {
                  setConfirming(false);
                  minimise();
                }}
              >
                Minimise
              </button>
              <button type="button" onClick={close}>
                End chat
              </button>
              <button type="button" onClick={() => setConfirming(false)}>
                Keep chatting
              </button>
            </div>
          </div>
        )}
      </section>
      <LoginModal ref={loginRef} hideTrigger />
    </>
  );
}

function Row({ message: m, previous, next, chat }: { message: Message; previous?: Message; next?: Message; chat: Conversation }) {
  const mine = m.from === "user";
  const first = previous?.from !== m.from;
  const last = next?.from !== m.from;
  if (m.block?.type === "welcome") return <MessageBlock block={m.block} chat={chat} />;
  return (
    <Fragment>
      <div className={`sc-row${mine ? " is-mine" : ""}${first ? " is-first" : ""}`}>
        {!mine && <span className={`sc-avatar${last ? "" : " is-blank"}`} aria-hidden="true">{last && <SmileMark size={17} />}</span>}
        {m.block ? (
          <MessageBlock block={m.block} chat={chat} />
        ) : (
          <p className={`sc-bubble${last ? " is-last" : ""}`}>{mine ? m.text : <RichText text={m.text ?? ""} />}</p>
        )}
      </div>
      {last && (
        <span className={`sc-time${mine ? " is-mine" : ""}`}>
          {clock(m.at)}
        </span>
      )}
    </Fragment>
  );
}
