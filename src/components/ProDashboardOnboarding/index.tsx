"use client";

import { useRouter } from "next/navigation";
import { colors } from "@/constants/colors";
import { spacing, radius, fontSize } from "@/utils/size";
import { hexToRgb } from "@/utils/color";
import { useCountUp } from "@/utils/useCountUp";
import Icon, { type IconName } from "@/components/Icon";
import Reveal from "@/components/Reveal";
import type { ProfessionalHomeRecord } from "@/services/ProfessionalDashboardService";

const GREEN = "#22c55e";

type Step = { key: string; icon: IconName; title: string; hint: string; done: boolean; href: string };

/** Shown in place of ProDashboardAnalytics while a professional has no
 * projects and no enquiries yet (a fresh sign-up), so the slot isn't a 0%
 * donut and three empty bars. Scores how complete the profile is from fields
 * the HOME record already carries (no new endpoint) and turns each missing
 * piece into a one-click task — the things that actually get a new
 * professional discovered. Chrome-less, same as the panel it replaces. */
export default function ProDashboardOnboarding({ home }: { home: ProfessionalHomeRecord }) {
  const router = useRouter();
  const info = home.professionalInfo?.[0];

  const steps: Step[] = [
    {
      key: "photo",
      icon: "camera",
      title: "Add a profile photo",
      hint: "Clients trust a face over a blank avatar",
      done: !!home.profileImage,
      href: "/professional/profile",
    },
    {
      key: "about",
      icon: "edit",
      title: "Write about your work",
      hint: "A short intro on how you work and what you do",
      done: !!info?.description?.trim(),
      href: "/professional/profile",
    },
    {
      key: "skills",
      icon: "sparkle",
      title: "List your skills",
      hint: "Skills help clients find you in search",
      done: (info?.skills?.length ?? 0) > 0,
      href: "/professional/profile",
    },
    {
      key: "area",
      icon: "location",
      title: "Set your working area and rate",
      hint: "So nearby clients know you cover their area",
      done: !!info?.workingArea?.trim() && Number(info?.squareFeetRate ?? 0) > 0,
      href: "/professional/profile",
    },
    {
      key: "verified",
      icon: "verified",
      title: "Get verified",
      hint: info?.verified ? "Your verified badge is live" : "Our team is reviewing your profile",
      done: !!info?.verified,
      href: "/professional/profile",
    },
  ];

  const doneCount = steps.filter((s) => s.done).length;
  const pct = Math.round((doneCount / steps.length) * 100);
  const animatedPct = useCountUp(pct);
  const nextStep = steps.find((s) => !s.done && s.key !== "verified");

  return (
    <Reveal style={{ padding: "clamp(18px, 2.4vw, 26px)", height: "100%" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: spacing.lg }}>
        <span
          style={{
            width: 34,
            height: 34,
            borderRadius: 10,
            background: `rgba(${hexToRgb(GREEN)}, 0.12)`,
            display: "grid",
            placeItems: "center",
            flexShrink: 0,
          }}
        >
          <Icon name="sparkle" size={16} color={GREEN} />
        </span>
        <div>
          <h2 style={{ fontSize: fontSize.md, fontWeight: 700, color: colors.ink, margin: 0 }}>Get ready for your first client</h2>
          <p style={{ fontSize: 11.5, color: colors.muted, margin: 0, marginTop: 1 }}>
            Complete profiles get noticed first
          </p>
        </div>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: spacing.lg, marginBottom: spacing.lg }}>
        <StrengthRing pct={animatedPct} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <p style={{ fontSize: fontSize.sm, fontWeight: 700, color: colors.ink, margin: 0 }}>
            {pct === 100 ? "Your profile is all set" : `${doneCount} of ${steps.length} steps done`}
          </p>
          <p style={{ fontSize: 11.5, color: colors.muted, margin: "3px 0 0", lineHeight: 1.45 }}>
            {pct === 100
              ? "Add work to your workfolio and share a blog to keep showing up."
              : nextStep
                ? `Next: ${nextStep.title.toLowerCase()}.`
                : "Hang tight while we verify your profile."}
          </p>
          {nextStep && (
            <button
              type="button"
              onClick={() => router.push(nextStep.href)}
              style={{
                marginTop: 9,
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "7px 13px",
                borderRadius: radius.full,
                border: "none",
                background: colors.ink,
                color: colors.white,
                fontSize: 11.5,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Complete profile
              <Icon name="arrow" size={12} color={colors.white} />
            </button>
          )}
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {steps.map((s) => (
          <StepRow key={s.key} step={s} onClick={() => router.push(s.href)} />
        ))}
      </div>
    </Reveal>
  );
}

function StrengthRing({ pct, size = 76, strokeWidth = 8 }: { pct: number; size?: number; strokeWidth?: number }) {
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const cx = size / 2;
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={cx} cy={cx} r={r} fill="none" stroke={colors.bg} strokeWidth={strokeWidth} />
        <circle
          cx={cx}
          cy={cx}
          r={r}
          fill="none"
          stroke={GREEN}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)}
          transform={`rotate(-90 ${cx} ${cx})`}
        />
      </svg>
      <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <span style={{ fontSize: fontSize.md, fontWeight: 700, color: colors.ink, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>
          {Math.round(pct)}%
        </span>
        <span style={{ fontSize: 9, fontWeight: 600, color: colors.muted, textTransform: "uppercase", letterSpacing: 0.4, marginTop: 3 }}>
          Profile
        </span>
      </div>
    </div>
  );
}

function StepRow({ step, onClick }: { step: Step; onClick: () => void }) {
  const interactive = !step.done && step.key !== "verified";
  return (
    <button
      type="button"
      onClick={interactive ? onClick : undefined}
      disabled={!interactive}
      className={interactive ? "pdash-onboard-step" : undefined}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 11,
        width: "100%",
        textAlign: "left",
        padding: "8px 10px",
        borderRadius: radius.md,
        border: "none",
        background: "transparent",
        cursor: interactive ? "pointer" : "default",
      }}
    >
      <span
        style={{
          width: 26,
          height: 26,
          borderRadius: radius.full,
          display: "grid",
          placeItems: "center",
          flexShrink: 0,
          background: step.done ? GREEN : colors.bg,
          border: step.done ? "none" : `1px dashed ${colors.line}`,
        }}
      >
        <Icon name={step.done ? "check" : step.icon} size={13} color={step.done ? colors.white : colors.muted} />
      </span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span
          style={{
            display: "block",
            fontSize: fontSize.xs,
            fontWeight: 700,
            color: step.done ? colors.muted : colors.ink,
            textDecoration: step.done ? "line-through" : "none",
          }}
        >
          {step.title}
        </span>
        <span style={{ display: "block", fontSize: 11, color: colors.muted, marginTop: 1 }}>{step.hint}</span>
      </span>
      {interactive && <Icon name="arrow" size={13} color={colors.muted} />}
      {!step.done && step.key === "verified" && (
        <span style={{ fontSize: 10, fontWeight: 700, color: colors.goldDeep, whiteSpace: "nowrap" }}>In review</span>
      )}
    </button>
  );
}
