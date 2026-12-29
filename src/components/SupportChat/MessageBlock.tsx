"use client";

import Icon from "@/components/Icon";
import type { Conversation } from "./conversation";
import { Welcome } from "./Explore";
import { SUPPORT_EMAIL, SUPPORT_PHONE, SUPPORT_PHONE_DISPLAY, SUPPORT_WHATSAPP } from "./knowledge/shared";
import type { Block } from "./types";

/** **bold** and *italic* only. The text is always our own, never HTML. */
export function RichText({ text }: { text: string }) {
  return text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/).map((part, i) => {
    if (part.startsWith("**") && part.length > 4) return <b key={i}>{part.slice(2, -2)}</b>;
    if (part.startsWith("*") && part.length > 2) return <em key={i}>{part.slice(1, -1)}</em>;
    return part;
  });
}

export default function MessageBlock({ block, chat }: { block: Block; chat: Conversation }) {
  const go = (href: string) => chat.tap({ label: "", href });

  switch (block.type) {
    case "welcome":
      return <Welcome title={block.title} text={block.text} />;

    case "steps":
      return (
        <ol className="sc-card sc-steps">
          {block.items.map((s, i) => (
            <li key={s} style={{ animationDelay: `${i * 70}ms` }}>
              <i>{i + 1}</i>
              <span>
                <RichText text={s} />
              </span>
            </li>
          ))}
        </ol>
      );

    case "properties":
      return (
        <div className="sc-rail">
          {block.items.map((p, i) => (
            <div key={p.href + i} className="sc-property" style={{ animationDelay: `${i * 70}ms` }}>
              <button type="button" onClick={() => go(p.href)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.img} alt="" loading="lazy" />
                <span>
                  <b>{p.price}</b>
                  <strong>{p.title}</strong>
                  <small>
                    <Icon name="location" size={12} /> {p.location}
                  </small>
                  {p.meta && <small>{p.meta}</small>}
                </span>
              </button>
              <div>
                <button type="button" className="is-primary" onClick={() => chat.visitProperty(p)}>
                  Visit
                </button>
                <button type="button" className="sc-save" onClick={() => chat.saveProperty(p)} aria-label={`Save ${p.title}`}>
                  <Icon name="heart" size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      );

    case "pros":
      return (
        <div className="sc-rail">
          {block.items.map((p, i) => (
            <div key={p.slug} className="sc-pro" style={{ animationDelay: `${i * 70}ms` }}>
              {p.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.avatar} alt="" loading="lazy" />
              ) : (
                <i>{p.name.charAt(0).toUpperCase()}</i>
              )}
              <strong>
                <span>{p.name}</span> {p.verified && <Icon name="verified" size={14} filled />}
              </strong>
              <small>{p.profession}</small>
              {p.meta && <small>{p.meta}</small>}
              <div>
                <button type="button" onClick={() => chat.viewPro(p)}>
                  View
                </button>
                {p.userId && (
                  <button type="button" className="is-primary" onClick={() => chat.enquireWith(p)}>
                    Enquire
                  </button>
                )}
                {p.userId && (
                  <button type="button" className="sc-save" onClick={() => chat.savePro(p)} aria-label={`Save ${p.name}`}>
                    <Icon name="heart" size={15} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      );

    case "rows":
      return (
        <div className="sc-card sc-rows">
          {block.items.map((r, i) => (
            <button key={i} type="button" disabled={!r.pick && !r.href} onClick={() => (r.pick ? chat.pickRow(r.pick, r.title) : r.href && go(r.href))}>
              <span>
                <strong>{r.title}</strong>
                {r.sub && <small>{r.sub}</small>}
              </span>
              {r.status && <em className={`is-${r.tone ?? "info"}`}>{r.status}</em>}
            </button>
          ))}
        </div>
      );

    case "summary":
      return (
        <div className="sc-card sc-summary">
          <strong>{block.title}</strong>
          {!!block.images?.length && (
            <div>
              {block.images.map((src) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={src} src={src} alt="" />
              ))}
            </div>
          )}
          <dl>
            {block.rows.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      );

    case "contact":
      return (
        <div className="sc-card sc-contact">
          <a href={`tel:+91${SUPPORT_PHONE}`}>
            <span>
              <Icon name="phone" size={17} />
            </span>
            <strong>Call us</strong>
            <small>{SUPPORT_PHONE_DISPLAY}</small>
          </a>
          <a href={SUPPORT_WHATSAPP} target="_blank" rel="noopener noreferrer">
            <span>
              <Icon name="whatsapp" size={17} />
            </span>
            <strong>WhatsApp</strong>
            <small>{SUPPORT_PHONE_DISPLAY}</small>
          </a>
          <a href={`mailto:${SUPPORT_EMAIL}`}>
            <span>
              <Icon name="mail" size={17} />
            </span>
            <strong>Email</strong>
            <small>{SUPPORT_EMAIL}</small>
          </a>
        </div>
      );

    case "success":
      return (
        <div className="sc-card sc-success">
          <svg viewBox="0 0 52 52" aria-hidden="true">
            <circle cx="26" cy="26" r="23" />
            <path d="M15 27l8 8 15-17" />
          </svg>
          <strong>{block.title}</strong>
          <p>{block.text}</p>
        </div>
      );
  }
}
