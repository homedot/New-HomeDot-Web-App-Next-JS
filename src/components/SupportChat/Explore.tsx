"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import Icon from "@/components/Icon";
import type { Conversation } from "./conversation";
import SmileMark from "./SmileMark";
import type { ChatMode, Chip } from "./types";

interface Tab {
  label: string;
  items: Chip[];
}

const TABS: Record<ChatMode, Tab[]> = {
  user: [
    {
      label: "Homes",
      items: [
        { label: "Find a property", icon: "search", hint: "Buy or rent, by area and budget" },
        { label: "List my property", icon: "house", hint: "Free, in about five minutes" },
        { label: "Request a visit", send: "schedule a visit", icon: "calendar", hint: "A consultant calls you to fix a time" },
        { label: "Work out an EMI", send: "calculate emi", icon: "key", hint: "Monthly payment for a home loan" },
      ],
    },
    {
      label: "Professionals",
      items: [
        { label: "Find a professional", icon: "hardhat", hint: "Architects, electricians and more" },
        { label: "Submit an enquiry", icon: "chat", hint: "One request, several replies" },
        { label: "Read a response", send: "review response", icon: "mail", hint: "Then accept or decline it" },
        { label: "Plan a new house", send: "stages of house construction", icon: "compass", hint: "The stages, from plan to handover" },
      ],
    },
    {
      label: "My account",
      items: [
        { label: "My enquiries", icon: "mail", hint: "See who has replied" },
        { label: "My projects", icon: "briefcase", hint: "Progress, completion and reviews" },
        { label: "My favourites", icon: "heart", hint: "Homes and people you saved" },
        { label: "My notifications", icon: "bell", hint: "What's new for you" },
      ],
    },
  ],
  professional: [
    {
      label: "Customers",
      items: [
        { label: "New enquiries", icon: "mail", hint: "See who needs your help" },
        { label: "Reply to an enquiry", send: "respond to enquiry", icon: "chat", hint: "Write to a customer from here" },
        { label: "Get more enquiries", icon: "star", hint: "What makes a profile stand out" },
        { label: "My notifications", icon: "bell", hint: "What's new for you" },
      ],
    },
    {
      label: "Work",
      items: [
        { label: "Start a project", icon: "hardhat", hint: "From an accepted enquiry" },
        { label: "My projects", icon: "briefcase", hint: "Ongoing and completed" },
        { label: "Add work photos", icon: "camera", hint: "Straight to your Workfolio" },
        { label: "Write a blog", icon: "book", hint: "Show customers what you know" },
      ],
    },
    {
      label: "Profile",
      items: [
        { label: "Am I verified?", icon: "verified", hint: "Your status and what's missing" },
        { label: "Edit my profile", icon: "user", hint: "Photo, rate, area and more" },
        { label: "Manage my skills", icon: "sparkle", hint: "How customers find you" },
        { label: "Switch to homeowner", send: "switch to home owner", icon: "house", hint: "Same login, other side" },
      ],
    },
  ],
};

const PROMPTS: Record<ChatMode, string[]> = {
  user: ["3 BHK villa in Kochi under 2 crore", "Find a plumber near Aluva", "What documents should I check before buying?", "How do enquiries work?"],
  professional: ["What makes a good reply?", "How do I get paid?", "Job vs direct enquiries"],
};

const ORBIT = ["house", "hardhat", "key", "heart"] as const;

/** Top of a new chat: the assistant, with what it knows about circling it. */
export function Welcome({ title, text }: { title: string; text: string }) {
  return (
    <div className="sc-welcome">
      <div className="sc-orb" aria-hidden="true">
        <div>
          {ORBIT.map((name) => (
            <span key={name}>
              <Icon name={name} size={15} strokeWidth={2} />
            </span>
          ))}
        </div>
        <i>
          <SmileMark size={38} />
        </i>
      </div>
      <h3>{title}</h3>
      <p>{text}</p>
    </div>
  );
}

/** Everything the chat can do, to browse rather than having to ask. */
export default function Explore({ chat }: { chat: Conversation }) {
  const tabs = TABS[chat.mode];
  const [at, setAt] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (at + step + tabs.length) % tabs.length;
    setAt(next);
    buttons.current[next]?.focus();
  };

  return (
    <div className="sc-explore">
      <div className="sc-tabs" role="tablist" aria-label="What I can help with" onKeyDown={onKeyDown}>
        <i aria-hidden="true" style={{ transform: `translateX(${at * 100}%)` }} />
        {tabs.map((t, i) => (
          <button
            key={t.label}
            ref={(el) => {
              buttons.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`sc-tab-${i}`}
            aria-selected={i === at}
            aria-controls="sc-tabpanel"
            tabIndex={i === at ? 0 : -1}
            onClick={() => setAt(i)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {/* Keyed so the rows come in afresh with each tab. */}
      <div key={at} className="sc-options" role="tabpanel" id="sc-tabpanel" aria-labelledby={`sc-tab-${at}`}>
        {tabs[at].items.map((c, i) => (
          <button key={c.label} type="button" style={{ animationDelay: `${i * 55}ms` }} onClick={() => chat.tap(c)}>
            <span>{c.icon && <Icon name={c.icon} size={19} strokeWidth={2} />}</span>
            <strong>{c.label}</strong>
            <small>{c.hint}</small>
            <i aria-hidden="true">
              <Icon name="arrow" size={16} strokeWidth={2.2} />
            </i>
          </button>
        ))}
      </div>
      <div className="sc-prompts" role="group" aria-label="Try asking">
        {PROMPTS[chat.mode].map((p) => (
          <button key={p} type="button" onClick={() => chat.send(p)}>
            {p}
          </button>
        ))}
        <button type="button" onClick={() => chat.send("Talk to our team", "contact support")}>
          Talk to our team
        </button>
      </div>
    </div>
  );
}
