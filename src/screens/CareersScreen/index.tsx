"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { colors } from "@/constants/colors";
import { spacing, radius, fontSize, shadow, maxWidth } from "@/utils/size";
import { hexToRgb } from "@/utils/color";
import Icon from "@/components/Icon";
import SiteNav from "@/components/SiteNav";
import SiteFooter from "@/components/SiteFooter";
import { getActiveRole } from "@/utils/authStorage";
import AmbientBackground from "@/components/AmbientBackground";
import ScrollProgress from "@/components/ScrollProgress";
import Reveal from "@/components/Reveal";
import {
  CAREER_VALUES,
  CAREER_OPENINGS,
  CAREERS_EMAIL,
  CAREERS_WHATSAPP_DISPLAY,
  gmailHref,
  whatsappHref,
  type CareerOpening,
} from "./data";

const wrap: CSSProperties = {
  maxWidth,
  margin: "0 auto",
  padding: `0 ${spacing.xl}px`,
};

const cardStyle: CSSProperties = {
  background: colors.card,
  border: `1px solid ${colors.line}`,
  borderRadius: radius.lg,
  boxShadow: shadow.sm,
};

const sectionTitle: CSSProperties = {
  fontFamily: "var(--font-display)",
  fontSize: "clamp(20px, 2.4vw, 28px)",
  fontWeight: 600,
};

// Matches Button's "primary"/"outline" looks, as a link (mailto) rather than
// a <button>.
const ctaBase: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
  borderRadius: radius.full,
  fontWeight: 600,
  whiteSpace: "nowrap",
};

const WHATSAPP_GREEN = "#25D366";

// Outline button with the WhatsApp icon; opens the chat in a new tab.
function WhatsAppButton({
  href,
  label,
  large = false,
}: {
  href: string;
  label: string;
  large?: boolean;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      style={{
        ...ctaBase,
        padding: large ? "15px 26px" : "12px 22px",
        fontSize: large ? fontSize.md : fontSize.sm,
        background: colors.white,
        color: colors.ink,
        boxShadow: `inset 0 0 0 1.5px ${colors.line}`,
      }}
    >
      <Icon name="whatsapp" size={large ? 18 : 16} color={WHATSAPP_GREEN} />
      {label}
    </a>
  );
}

/** Careers page, reachable from SiteFooter's "Careers" link. Same layout as
 * the Privacy/Terms pages: gradient header band, then white cards. Openings
 * and the "why work with us" cards come from data.ts; with no openings the
 * page shows a general "send us your CV" card. */
export default function CareersScreen() {
  // Like the Privacy page: the public site header is left out for an account
  // in professional mode (RoleGate exempts this route for them).
  const [professionalMode, setProfessionalMode] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the role lives in localStorage, a client-only system; read after mount like PrivacyPolicyScreen
    setProfessionalMode(getActiveRole() === "professional");
  }, []);

  return (
    <div
      style={{
        background: colors.bg,
        color: colors.ink,
        position: "relative",
        zIndex: 0,
      }}
    >
      <AmbientBackground />
      <ScrollProgress />
      {!professionalMode && <SiteNav />}

      <section
        style={{ ...wrap, paddingTop: spacing.xl, paddingBottom: spacing.huge }}
      >
        {/* header */}
        <Reveal
          style={{
            position: "relative",
            borderRadius: radius.lg,
            overflow: "hidden",
            padding: "clamp(28px, 5vw, 44px)",
            background: `linear-gradient(120deg, ${colors.primary} 0%, #1c3155 60%, ${colors.price} 130%)`,
            boxShadow: shadow.md,
            marginBottom: spacing.xxl,
          }}
        >
          <span
            className="pd-map-glow"
            style={{
              position: "absolute",
              right: -60,
              top: -60,
              width: 220,
              height: 220,
              borderRadius: "50%",
              background: colors.accent,
              filter: "blur(70px)",
              opacity: 0.35,
            }}
          />
          <div
            style={{
              position: "relative",
              display: "flex",
              alignItems: "center",
              gap: 6,
              fontSize: fontSize.sm,
              color: "rgba(255,255,255,0.75)",
            }}
          >
            <span>Home</span>
            <Icon name="arrow" size={13} />
            <span style={{ color: colors.white }}>Careers</span>
          </div>
          <h1
            style={{
              position: "relative",
              fontFamily: "var(--font-display)",
              fontSize: "clamp(26px, 3.4vw, 38px)",
              fontWeight: 600,
              letterSpacing: "-0.03em",
              color: colors.white,
              marginTop: spacing.sm,
            }}
          >
            Careers at HomeDot
          </h1>
          <p
            style={{
              position: "relative",
              color: "rgba(255,255,255,0.82)",
              fontSize: fontSize.base,
              lineHeight: 1.6,
              marginTop: 6,
              maxWidth: 560,
            }}
          >
            Help us make planning, building and caring for a home simple for
            everyone. Come build HomeDot with us.
          </p>
          <div
            style={{
              position: "relative",
              display: "flex",
              flexWrap: "wrap",
              gap: 10,
              marginTop: spacing.lg,
            }}
          >
            <a
              href="#openings"
              style={{
                ...ctaBase,
                padding: "12px 20px",
                fontSize: fontSize.sm,
                background: colors.white,
                color: colors.primary,
              }}
            >
              <Icon name="briefcase" size={15} color={colors.primary} />
              View open positions
            </a>
            <a
              href={gmailHref()}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                ...ctaBase,
                padding: "12px 20px",
                fontSize: fontSize.sm,
                color: colors.white,
                boxShadow: "inset 0 0 0 1.5px rgba(255,255,255,0.45)",
              }}
            >
              <Icon name="mail" size={15} color={colors.white} />
              Send your CV
            </a>
          </div>
        </Reveal>

        {/* why work with us */}
        <Reveal style={{ marginBottom: spacing.lg }}>
          <h2 style={sectionTitle}>Why work with us</h2>
          <p
            style={{
              color: colors.muted,
              fontSize: fontSize.base,
              marginTop: 5,
            }}
          >
            What it&apos;s like to be part of the team.
          </p>
        </Reveal>
        <Reveal
          stagger
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4"
          style={{ gap: spacing.lg, marginBottom: spacing.huge }}
        >
          {CAREER_VALUES.map((v) => (
            <div
              key={v.title}
              style={{ ...cardStyle, padding: "clamp(20px, 2.4vw, 26px)" }}
            >
              <span
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 12,
                  background: `rgba(${hexToRgb(colors.primary)}, 0.1)`,
                  display: "grid",
                  placeItems: "center",
                  marginBottom: spacing.md,
                }}
              >
                <Icon name={v.icon} size={19} color={colors.primary} />
              </span>
              <h3 style={{ fontSize: fontSize.md, fontWeight: 700 }}>
                {v.title}
              </h3>
              <p
                style={{
                  color: colors.ink2,
                  fontSize: fontSize.base,
                  lineHeight: 1.6,
                  marginTop: 6,
                }}
              >
                {v.text}
              </p>
            </div>
          ))}
        </Reveal>

        {/* open positions */}
        <div id="openings" style={{ scrollMarginTop: 100 }}>
          <Reveal style={{ marginBottom: spacing.lg }}>
            <h2 style={sectionTitle}>Open positions</h2>
            <p
              style={{
                color: colors.muted,
                fontSize: fontSize.base,
                marginTop: 5,
              }}
            >
              {CAREER_OPENINGS.length
                ? `${CAREER_OPENINGS.length} ${
                    CAREER_OPENINGS.length === 1 ? "role" : "roles"
                  } open right now`
                : "No openings right now, but we'd still love to hear from you."}
            </p>
          </Reveal>

          {CAREER_OPENINGS.length > 0 ? (
            <Reveal
              stagger
              style={{
                display: "flex",
                flexDirection: "column",
                gap: spacing.md,
                marginBottom: spacing.huge,
              }}
            >
              {CAREER_OPENINGS.map((o) => (
                <OpeningCard key={o.id} opening={o} />
              ))}
            </Reveal>
          ) : null}
        </div>

        {/* general application */}
        <Reveal
          style={{
            ...cardStyle,
            padding: "clamp(24px, 4vw, 40px)",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: spacing.lg,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: spacing.md,
              minWidth: 0,
              flex: "1 1 320px",
            }}
          >
            <span
              style={{
                width: 46,
                height: 46,
                borderRadius: 14,
                background: `rgba(${hexToRgb(colors.accent)}, 0.12)`,
                display: "grid",
                placeItems: "center",
                flexShrink: 0,
              }}
            >
              <Icon name="briefcase" size={20} color={colors.accent} />
            </span>
            <div style={{ minWidth: 0 }}>
              <h2 style={{ fontSize: fontSize.lg, fontWeight: 700 }}>
                {CAREER_OPENINGS.length
                  ? "Don't see the right role?"
                  : "Send us your CV"}
              </h2>
              <p
                style={{
                  color: colors.ink2,
                  fontSize: fontSize.base,
                  lineHeight: 1.6,
                  marginTop: 4,
                  overflowWrap: "anywhere",
                }}
              >
                Tell us what you&apos;re great at and the kind of work
                you&apos;re looking for. Email your CV to{" "}
                <b style={{ color: colors.ink }}>{CAREERS_EMAIL}</b> or send it
                on WhatsApp to{" "}
                <b style={{ color: colors.ink, whiteSpace: "nowrap" }}>
                  {CAREERS_WHATSAPP_DISPLAY}
                </b>
                , and we&apos;ll get back to you when something fits.
              </p>
            </div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            <a
              href={gmailHref()}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                ...ctaBase,
                padding: "15px 26px",
                fontSize: fontSize.md,
                background: colors.primary,
                color: colors.white,
              }}
            >
              <Icon name="mail" size={16} color={colors.white} />
              Email your CV
            </a>
            <WhatsAppButton
              href={whatsappHref()}
              label="WhatsApp your CV"
              large
            />
          </div>
        </Reveal>
      </section>

      <SiteFooter variant={professionalMode ? "professional" : "user"} />
    </div>
  );
}

function OpeningCard({ opening }: { opening: CareerOpening }) {
  const tags = [
    { icon: "briefcase" as const, text: opening.department },
    { icon: "location" as const, text: opening.location },
    { icon: "clock" as const, text: opening.type },
  ];
  return (
    <div
      style={{
        ...cardStyle,
        padding: "clamp(18px, 2.4vw, 24px)",
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        justifyContent: "space-between",
        gap: spacing.md,
      }}
    >
      <div style={{ minWidth: 0, flex: "1 1 320px" }}>
        <h3 style={{ fontSize: fontSize.lg, fontWeight: 700 }}>
          {opening.title}
        </h3>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 8,
            marginTop: 8,
          }}
        >
          {tags.map((t) => (
            <span
              key={t.icon}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                fontSize: fontSize.xs + 0.5,
                fontWeight: 600,
                color: colors.ink2,
                background: colors.bg,
                border: `1px solid ${colors.line}`,
                padding: "5px 10px",
                borderRadius: radius.full,
              }}
            >
              <Icon name={t.icon} size={12} color={colors.muted} />
              {t.text}
            </span>
          ))}
        </div>
        <p
          style={{
            color: colors.ink2,
            fontSize: fontSize.base,
            lineHeight: 1.6,
            marginTop: 10,
          }}
        >
          {opening.summary}
        </p>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
        <a
          href={gmailHref(opening.title)}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            ...ctaBase,
            padding: "12px 22px",
            fontSize: fontSize.sm,
            background: colors.primary,
            color: colors.white,
          }}
        >
          Apply now
          <Icon name="arrow" size={15} color={colors.white} />
        </a>
        <WhatsAppButton href={whatsappHref(opening.title)} label="WhatsApp" />
      </div>
    </div>
  );
}
