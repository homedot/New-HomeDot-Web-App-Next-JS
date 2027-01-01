"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { colors } from "@/constants/colors";
import { spacing, radius, fontSize, shadow, maxWidth } from "@/utils/size";
import Icon, { type IconName } from "@/components/Icon";
import Button from "@/components/Button";
import EmailField, { type EmailFieldHandle } from "@/components/EmailField";
import { isEmailFormatValid } from "@/hooks/useEmailValidation";
import PropertyCard from "@/components/PropertyCard";
import ProCard, { type Professional } from "@/components/ProCard";
import PhoneFrame, { PhoneChip } from "@/components/PhoneFrame";
import StoreButtons from "@/components/StoreButtons";
import GlobalSearch from "@/components/GlobalSearch";
import HeroPhotoBackdrop from "@/components/HeroPhotoBackdrop";
import Reveal from "@/components/Reveal";
import ScrollProgress from "@/components/ScrollProgress";
import ScrollScrub from "@/components/ScrollScrub";
import Parallax from "@/components/Parallax";
import SiteNav from "@/components/SiteNav";
import SiteFooter, { SOCIALS } from "@/components/SiteFooter";
import LoginModal, { type LoginModalHandle } from "@/components/LoginModal";
import { getAuthToken, setActiveRole } from "@/utils/authStorage";
import { useProfileStore, deriveHasProfessionalRole } from "@/store/useProfileStore";
import { useAuthStore } from "@/store/useAuthStore";
import { useRoleSwitchStore } from "@/store/useRoleSwitchStore";
import SwitchProfessionalService from "@/services/SwitchProfessionalService";
import ProfessionalsScreenService from "@/services/ProfessionalsScreenService";
import type {
  Testimonial,
  BlogPost,
  ServiceCategoryCard,
  PropertyCategoryCard,
} from "@/services/LandingScreenService";
import { submitContactAction } from "./actions";
import type { LandingInitialData } from "./getInitialData";
import appHomeImg from "@/assets/images/app-home-mobile.jpeg";
import { properties, steps, constructionStages, exploreImage } from "./data";
import { getRecaptchaToken } from "@/utils/recaptcha";
const wrap: CSSProperties = {
  maxWidth,
  margin: "0 auto",
  padding: `0 ${spacing.xl}px`,
};

// Same support number/email as ProfileScreen's HelpPanel and the nav's
// ContactModal (mirrors homedot-mobile-app's HelpScreen).
const CONTACT_PHONE = "7012303017";
const CONTACT_ADDRESS =
  "14/77 Recca Valley Road, Mavelipuram, Kakkanad, Kochi, Kerala 682030";
const CONTACT_HOURS = [
  "Monday - Friday: 9:00 AM - 6:00 PM",
  "Saturday: 10:00 AM - 4:00 PM",
];

const contactInputStyle: CSSProperties = {
  width: "100%",
  height: 50,
  border: `1.5px solid ${colors.line}`,
  borderRadius: radius.md,
  padding: "0 16px",
  fontSize: fontSize.md - 1,
  color: colors.ink,
  background: colors.white,
  outline: "none",
};

// Same visual shell as contactInputStyle, but split into a wrap (border) +
// inner input (borderless) so EmailField can slot its own icon/status text
// in — EmailField owns the input element and needs both styles separately.
const contactEmailWrapStyle: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  width: "100%",
  height: 50,
  border: `1.5px solid ${colors.line}`,
  borderRadius: radius.md,
  padding: "0 16px",
  background: colors.white,
};

const contactEmailInputStyle: CSSProperties = {
  flex: 1,
  minWidth: 0,
  height: "100%",
  border: "none",
  outline: "none",
  background: "transparent",
  fontSize: fontSize.md - 1,
  color: colors.ink,
};

const contactSubmitStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 8,
  height: 52,
  borderRadius: radius.full,
  background: colors.primary,
  color: colors.white,
  fontWeight: 600,
  fontSize: fontSize.md - 1,
  marginTop: spacing.sm,
};

const contactSocialIconStyle: CSSProperties = {
  width: 40,
  height: 40,
  borderRadius: "50%",
  background: "rgba(255,255,255,0.14)",
  display: "grid",
  placeItems: "center",
};

export default function LandingScreen({
  initialData,
}: {
  initialData: LandingInitialData;
}) {
  const loginModalRef = useRef<LoginModalHandle>(null);

  useEffect(() => {
    getRecaptchaToken("otp_login").then((recaptchaToken) => {
      console.log("Recaptcha token:", recaptchaToken);
    });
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
      <ScrollProgress />
      <SiteNav />
      <LoginModal ref={loginModalRef} hideTrigger />
      <Hero
        loginModalRef={loginModalRef}
        propertyTypes={initialData.propertyCategories}
        // The fallback categories have placeholder ids that can't be linked.
        services={initialData.categoriesLoaded ? initialData.categories : []}
      />
      <MarqueeStrip />
      <FeatureShowcase />
      <FeaturedProperties />
      <Categories
        items={initialData.categories}
        loaded={initialData.categoriesLoaded}
      />
      <PropertyCategories items={initialData.propertyCategories} />
      <PosterShowcase />
      <TopProfessionals
        pros={initialData.topProfessionals}
        loginModalRef={loginModalRef}
      />
      <HowItWorks />
      <ConstructionStages />
      <StoryShowcase />
      <ProCta loginModalRef={loginModalRef} />
      <LatestInsights
        posts={initialData.blogPosts}
        loginModalRef={loginModalRef}
      />
      <Testimonials items={initialData.testimonials} />
      <ContactSection />
      <SiteFooter />
    </div>
  );
}

function Hero({
  loginModalRef,
  propertyTypes,
  services,
}: {
  loginModalRef: RefObject<LoginModalHandle | null>;
  propertyTypes: PropertyCategoryCard[];
  services: ServiceCategoryCard[];
}) {
  return (
    // Clips sideways only, and sits above the sections after it, so the
    // search results panel can extend past the bottom of the hero.
    <section
      style={{
        position: "relative",
        zIndex: 2,
        overflowX: "clip",
        background: colors.primary,
      }}
    >
      <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
        <HeroPhotoBackdrop />
      </div>
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `linear-gradient(180deg, rgba(10,20,34,0.42) 0%, rgba(10,20,34,0.64) 100%), radial-gradient(120% 90% at 85% 10%, ${colors.primaryDeep} 0%, transparent 55%), radial-gradient(80% 70% at 10% 100%, rgba(41,151,255,0.3) 0%, transparent 50%)`,
        }}
      />
      <div
        className="grid grid-cols-1 lg:grid-cols-[1fr_340px]"
        style={{
          ...wrap,
          position: "relative",
          padding: `${spacing.huge + 20}px ${spacing.xl}px ${spacing.huge}px`,
          alignItems: "center",
          gap: spacing.xxl,
          zIndex: 2,
        }}
      >
        <div style={{ position: "relative", zIndex: 2, minWidth: 0 }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              fontSize: fontSize.sm,
              fontWeight: 600,
              color: colors.white,
              background: "rgba(255,255,255,0.16)",
              padding: "6px 13px",
              borderRadius: radius.full,
            }}
          >
            <Icon name="shield" size={15} /> Verified homes, villas &amp; plots
            across Kerala
          </span>

          <h1
            style={{
              color: colors.white,
              fontFamily: "var(--font-display)",
              fontSize: "clamp(40px, 6vw, 68px)",
              fontWeight: 600,
              letterSpacing: "-0.03em",
              lineHeight: 1.05,
              margin: `${spacing.lg}px 0 0`,
              maxWidth: 720,
            }}
          >
            Find a place to call{" "}
            <span style={{ color: colors.accent }}>home</span>.
          </h1>
          <p
            style={{
              color: "rgba(255,255,255,0.78)",
              fontSize: "clamp(16px, 1.6vw, 20px)",
              marginTop: spacing.lg,
              maxWidth: 600,
              lineHeight: 1.55,
            }}
          >
            Browse verified properties, then design, build and furnish them with
            trusted professionals — your entire home journey, all in one place.
          </p>

          <GlobalSearch
            propertyTypes={propertyTypes}
            services={services}
            onLoginRequired={() => loginModalRef.current?.open()}
          />

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: spacing.md,
              marginTop: spacing.xxl,
              maxWidth: 560,
            }}
          >
            <HeroSegment
              icon="house"
              title="Browse properties"
              subtitle="240+ verified homes, villas & plots"
              href="/realty"
            />
            <HeroSegment
              icon="hardhat"
              title="Hire professionals"
              subtitle="180+ architects, designers & experts"
              href="/professionals"
            />
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: spacing.xxl,
              marginTop: spacing.xxl,
              color: colors.white,
              flexWrap: "wrap",
            }}
          >
            <TrustStat value="240+" label="Properties listed" />
            <span
              style={{
                width: 1,
                height: 34,
                background: "rgba(255,255,255,0.2)",
              }}
            />
            <TrustStat value="180+" label="Verified pros" />
            <span
              style={{
                width: 1,
                height: 34,
                background: "rgba(255,255,255,0.2)",
              }}
            />
            <TrustStat value="4.8★" label="Avg rating" />
          </div>
        </div>

        <div
          className="hidden lg:flex"
          style={{ position: "relative", justifyContent: "center" }}
        >
          <div
            className="animate-glow-pulse"
            style={{
              position: "absolute",
              width: 380,
              height: 380,
              borderRadius: "50%",
              background:
                "radial-gradient(circle, rgba(41,151,255,0.55), transparent 64%)",
              filter: "blur(22px)",
              zIndex: 0,
            }}
          />
          <Parallax
            speed={0.1}
            className="animate-floaty"
            style={{ position: "relative", zIndex: 1 }}
          >
            <PhoneFrame
              src={appHomeImg}
              alt="HomeDot mobile app home screen"
              width={300}
            />
          </Parallax>
          <PhoneChip
            icon={
              <Icon
                name="house"
                size={16}
                strokeWidth={2}
                color={colors.white}
              />
            }
            title="240+ homes"
            subtitle="near you"
            tone="accent"
            style={{ left: -44, top: 128 }}
          />
          <PhoneChip
            icon={<Icon name="sparkle" size={16} filled color={colors.white} />}
            title="Get the app"
            subtitle="iOS & Android"
            tone="green"
            style={{ right: -26, bottom: 158 }}
          />
        </div>
      </div>

      <button
        style={{
          position: "relative",
          zIndex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 8,
          margin: "0 auto",
          paddingBottom: spacing.lg,
          color: "rgba(255,255,255,0.58)",
          fontSize: 11,
          fontWeight: 600,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
        }}
      >
        <span
          style={{
            width: 22,
            height: 34,
            border: "1.6px solid rgba(255,255,255,0.4)",
            borderRadius: 12,
            display: "flex",
            justifyContent: "center",
            paddingTop: 6,
          }}
        >
          <span
            className="animate-scroll-dot"
            style={{
              width: 4,
              height: 7,
              borderRadius: 3,
              background: "rgba(255,255,255,0.85)",
            }}
          />
        </span>
        Scroll to explore
      </button>
    </section>
  );
}

const marqueeItems = [
  "Browse verified properties",
  "Hire architects",
  "Find interior designers",
  "Book contractors",
  "Explore homes across Kerala",
  "Verified professionals only",
];

function MarqueeStrip() {
  const items = [...marqueeItems, ...marqueeItems];
  return (
    <div
      style={{
        background: colors.ink,
        padding: `${spacing.md + 2}px 0`,
        overflow: "hidden",
      }}
    >
      <div className="marquee-row">
        <div className="marquee-track">
          {items.map((t, i) => (
            <span
              key={i}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: spacing.lg,
                color: "rgba(255,255,255,0.85)",
                fontFamily: "var(--font-display)",
                fontSize: fontSize.md + 1,
                fontWeight: 600,
                whiteSpace: "nowrap",
                padding: `0 ${spacing.lg}px`,
              }}
            >
              <Icon name="sparkle" size={14} filled color={colors.accent} />
              {t}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

const FEATURES: {
  id: string;
  icon: IconName;
  tabLabel: string;
  title: string;
  description: string;
  image: string;
  cta: string;
  href: string;
}[] = [
  {
    id: "browse",
    icon: "house",
    tabLabel: "Browse properties",
    title: "Find your next home",
    description:
      "240+ verified homes, villas and plots across Kerala — filtered by budget, location and type.",
    image:
      "https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=1600&q=80",
    cta: "Explore listings",
    href: "/realty",
  },
  {
    id: "hire",
    icon: "hardhat",
    tabLabel: "Hire professionals",
    title: "Work with verified experts",
    description:
      "180+ architects, interior designers and contractors — manually checked, with real portfolios.",
    image:
      "https://images.unsplash.com/photo-1487958449943-2429e8be8625?auto=format&fit=crop&w=1600&q=80",
    cta: "Meet the pros",
    href: "/professionals",
  },
  {
    id: "design",
    icon: "ruler",
    tabLabel: "Design & build",
    title: "Plan it, then build it",
    description:
      "Get matched with the right specialists for every stage — from blueprint to handover.",
    image:
      "https://images.unsplash.com/photo-1503387762-592deb58ef4e?auto=format&fit=crop&w=1600&q=80",
    cta: "See categories",
    href: "/professionals",
  },
  {
    id: "insights",
    icon: "book",
    tabLabel: "Read insights",
    title: "Learn before you leap",
    description:
      "Guides, checklists and stories from real homeowners and professionals on HomeDot.",
    image:
      "https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?auto=format&fit=crop&w=1600&q=80",
    cta: "Browse the blog",
    href: "/blog",
  },
  {
    id: "app",
    icon: "sparkle",
    tabLabel: "Get the app",
    title: "Your whole journey, in your pocket",
    description:
      "Search, chat and book — track every project from one beautiful app.",
    image:
      "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=1600&q=80",
    cta: "Get the app",
    href: "#get-app",
  },
];

const FEATURE_ROTATE_MS = 5000;

/** Tabbed, auto-rotating photo showcase — one tab per core HomeDot feature.
 * Sits right under the Hero as a menu of "what's inside", crossfading a large
 * photo behind each tab's title/description so the page invites exploration
 * beyond just the Hero (mirrors HeroPhotoBackdrop's crossfade convention, but
 * driven by tab state instead of a fixed CSS keyframe loop). Auto-advances on
 * a timer that resets whenever the visitor picks a tab themselves, and stops
 * entirely under prefers-reduced-motion. */
function FeatureShowcase() {
  const [active, setActive] = useState(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const startTimer = () => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    timerRef.current = setInterval(() => {
      setActive((i) => (i + 1) % FEATURES.length);
    }, FEATURE_ROTATE_MS);
  };

  useEffect(() => {
    startTimer();
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const selectTab = (i: number) => {
    setActive(i);
    startTimer();
  };

  const current = FEATURES[active];

  return (
    <section style={{ ...wrap, padding: `${spacing.xxl}px ${spacing.xl}px` }}>
      <ScrollScrub className="scrub-rise">
        <SectionHead
          center
          eyebrow="Explore HomeDot"
          title="One platform, every step of your home journey"
          subtitle="From your first search to move-in day — see what's inside."
        />
      </ScrollScrub>

      <Reveal>
        <div
          className="flex flex-wrap justify-center"
          style={{ gap: spacing.sm, marginBottom: spacing.xl }}
        >
          {FEATURES.map((f, i) => (
            <button
              key={f.id}
              onClick={() => selectTab(i)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                padding: "10px 18px",
                borderRadius: radius.full,
                fontSize: fontSize.sm,
                fontWeight: 600,
                whiteSpace: "nowrap",
                background: i === active ? colors.primary : colors.card,
                color: i === active ? colors.white : colors.ink2,
                boxShadow:
                  i === active ? "none" : `inset 0 0 0 1.5px ${colors.line}`,
                transition: "background .2s ease, color .2s ease",
              }}
            >
              <Icon
                name={f.icon}
                size={15}
                color={i === active ? colors.white : colors.muted}
              />
              {f.tabLabel}
            </button>
          ))}
        </div>

        <div
          style={{
            position: "relative",
            display: "grid",
            gridTemplateColumns: "minmax(0, 1fr)",
            overflow: "hidden",
            borderRadius: radius.lg,
            boxShadow: shadow.lg,
          }}
        >
          {/* Sets the card's minimum height. It shares one grid cell with the
              text, so the card grows instead of clipping when text is taller. */}
          <div
            aria-hidden
            className="aspect-[4/5] min-[480px]:aspect-[4/3] md:aspect-[2/1]"
            style={{ gridArea: "1 / 1" }}
          />
          {FEATURES.map((f, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={f.id}
              src={f.image}
              alt=""
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                objectFit: "cover",
                opacity: i === active ? 1 : 0,
                transform: i === active ? "scale(1.06)" : "scale(1)",
                transition:
                  "opacity 900ms ease, transform 6000ms cubic-bezier(0.16, 1, 0.3, 1)",
              }}
            />
          ))}
          <div
            className="bg-[linear-gradient(180deg,rgba(10,20,34,0.1)_0%,rgba(10,20,34,0.7)_50%,rgba(10,20,34,0.88)_100%)] md:bg-[linear-gradient(180deg,rgba(10,20,34,0.05)_30%,rgba(10,20,34,0.82)_100%)]"
            style={{ position: "absolute", inset: 0 }}
          />
          <div
            style={{
              gridArea: "1 / 1",
              alignSelf: "end",
              position: "relative",
              padding: "clamp(22px, 4vw, 44px)",
              display: "flex",
              alignItems: "flex-end",
              justifyContent: "space-between",
              gap: spacing.xl,
              flexWrap: "wrap",
            }}
          >
            <div style={{ maxWidth: 520 }}>
              <span
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 12,
                  background: "rgba(255,255,255,0.16)",
                  display: "grid",
                  placeItems: "center",
                  marginBottom: spacing.md,
                }}
              >
                <Icon name={current.icon} size={20} color={colors.white} />
              </span>
              <h3
                style={{
                  color: colors.white,
                  fontFamily: "var(--font-display)",
                  fontSize: "clamp(21px, 2.6vw, 30px)",
                  fontWeight: 600,
                  marginBottom: spacing.sm,
                }}
              >
                {current.title}
              </h3>
              <p
                style={{
                  color: "rgba(255,255,255,0.82)",
                  fontSize: fontSize.md - 1,
                  lineHeight: 1.55,
                }}
              >
                {current.description}
              </p>
            </div>
            {current.href.startsWith("#") ? (
              <a
                href={current.href}
                onClick={(e) => {
                  e.preventDefault();
                  document
                    .getElementById(current.href.slice(1))
                    ?.scrollIntoView({ behavior: "smooth" });
                }}
                style={featureCtaStyle}
              >
                {current.cta}{" "}
                <Icon name="arrow" size={16} color={colors.primary} />
              </a>
            ) : (
              <Link href={current.href} style={featureCtaStyle}>
                {current.cta}{" "}
                <Icon name="arrow" size={16} color={colors.primary} />
              </Link>
            )}
          </div>
        </div>
      </Reveal>
    </section>
  );
}

const featureCtaStyle: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
  flexShrink: 0,
  background: colors.white,
  color: colors.primary,
  fontWeight: 600,
  fontSize: fontSize.sm + 0.5,
  padding: "12px 20px",
  borderRadius: radius.full,
  textDecoration: "none",
  whiteSpace: "nowrap",
};

function HeroSegment({
  icon,
  title,
  subtitle,
  href,
}: {
  icon: "house" | "hardhat";
  title: string;
  subtitle: string;
  href: string;
}) {
  return (
    <Link
      href={href}
      style={{
        display: "flex",
        alignItems: "center",
        gap: spacing.lg - 1,
        background: "rgba(255,255,255,0.07)",
        border: "1px solid rgba(255,255,255,0.14)",
        borderRadius: 16,
        padding: "15px 17px",
        textAlign: "left",
        color: colors.white,
        textDecoration: "none",
      }}
    >
      <span
        style={{
          width: 48,
          height: 48,
          borderRadius: 13,
          background: icon === "house" ? colors.accent : "#34A853",
          display: "grid",
          placeItems: "center",
          flexShrink: 0,
        }}
      >
        <Icon name={icon} size={24} strokeWidth={2} />
      </span>
      <span
        style={{ flex: 1, display: "flex", flexDirection: "column", gap: 3 }}
      >
        <b
          style={{
            fontFamily: "var(--font-display)",
            fontSize: fontSize.lg - 1,
            fontWeight: 600,
          }}
        >
          {title}
        </b>
        <em
          style={{
            fontStyle: "normal",
            fontSize: fontSize.sm,
            color: "rgba(255,255,255,0.7)",
          }}
        >
          {subtitle}
        </em>
      </span>
      <span
        style={{
          width: 34,
          height: 34,
          borderRadius: "50%",
          background: "rgba(255,255,255,0.12)",
          display: "grid",
          placeItems: "center",
          flexShrink: 0,
        }}
      >
        <Icon name="arrow" size={18} />
      </span>
    </Link>
  );
}

function TrustStat({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <b
        style={{
          fontFamily: "var(--font-display)",
          fontSize: fontSize.xxl - 4,
          display: "block",
          lineHeight: 1,
        }}
      >
        {value}
      </b>
      <span style={{ fontSize: fontSize.xs, color: "rgba(255,255,255,0.7)" }}>
        {label}
      </span>
    </div>
  );
}

function SectionHead({
  eyebrow,
  title,
  subtitle,
  center,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  center?: boolean;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: center ? "center" : "flex-start",
        textAlign: center ? "center" : "left",
        marginBottom: spacing.xxl - 2,
        gap: spacing.sm,
      }}
    >
      {eyebrow && (
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 7,
            fontSize: fontSize.sm,
            fontWeight: 600,
            color: colors.primary,
            background: colors.primarySoft,
            padding: "6px 13px",
            borderRadius: radius.full,
          }}
        >
          <Icon name="sparkle" size={15} filled color={colors.primary} />{" "}
          {eyebrow}
        </span>
      )}
      <h2
        style={{
          fontFamily: "var(--font-display)",
          fontSize: "clamp(24px, 3vw, 34px)",
          fontWeight: 600,
          letterSpacing: "-0.02em",
        }}
      >
        {title}
      </h2>
      {subtitle && (
        <p
          style={{ color: colors.muted, fontSize: fontSize.md, maxWidth: 560 }}
        >
          {subtitle}
        </p>
      )}
    </div>
  );
}

function FeaturedProperties() {
  const router = useRouter();

  return (
    <section style={{ ...wrap, padding: `${spacing.huge}px ${spacing.xl}px` }}>
      <ScrollScrub
        className="scrub-rise"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          gap: spacing.lg,
          marginBottom: spacing.xxl,
        }}
      >
        <div>
          <h2
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "clamp(24px, 3vw, 34px)",
              fontWeight: 600,
            }}
          >
            Featured properties in Kochi
          </h2>
          <p
            style={{
              color: colors.muted,
              fontSize: fontSize.md,
              marginTop: spacing.sm,
            }}
          >
            Handpicked homes, villas and plots — updated today.
          </p>
        </div>
        <Link
          href="/realty"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontWeight: 600,
            fontSize: fontSize.sm + 0.5,
            color: colors.primary,
            whiteSpace: "nowrap",
          }}
        >
          Explore all <Icon name="arrow" size={16} />
        </Link>
      </ScrollScrub>
      <Reveal
        stagger
        className="grid grid-cols-1 md:grid-cols-3"
        style={{ gap: spacing.xl }}
      >
        {properties.map((p) => (
          // This section still renders the data.ts mock properties (unlike
          // the other sections here, it isn't yet wired to a real listings
          // endpoint), which have no propertySlug to deep link to — so a
          // card click goes to the marketplace in general rather than that
          // specific listing. Viewing a property doesn't require auth
          // (MarketplaceScreen.openDetail isn't gated either), so no login
          // check is needed here.
          <PropertyCard
            key={p.id}
            property={p}
            onOpen={() => router.push("/realty")}
          />
        ))}
      </Reveal>
    </section>
  );
}

function Categories({
  items,
  loaded,
}: {
  items: ServiceCategoryCard[];
  // Whether `items` holds real category ids from the API rather than the
  // local mock's placeholder slugs (e.g. "architects") — ProfessionalsScreen
  // only pre-selects/highlights a category when the id in the URL matches one
  // of its own API-sourced options, so a card must not link with a mock id.
  loaded: boolean;
}) {
  // This page is ISR'd (`revalidate = 300` on app/(home)/page.tsx), so the
  // `count` baked into `items` can be up to 5 minutes stale, while
  // ProfessionalsScreen fetches its own total fresh on every visit — re-
  // querying the same endpoint on mount keeps this card from showing a
  // number ("72 pros") that no longer matches what the listing page it
  // links to shows ("68 professionals found"). Keeps the server-rendered
  // count until this resolves, and silently keeps it if a re-fetch fails.
  const [freshCounts, setFreshCounts] = useState<Record<string, number>>({});
  // Whether the re-fetch above has resolved. The server-rendered `count` is
  // never shown while this is false and `loaded` is true: rendering it first
  // and swapping it a few seconds later (this re-fetch can take a couple of
  // seconds for the largest categories) reads as the number having been made
  // up, so a shimmer placeholder covers that window instead.
  const [freshCountsResolved, setFreshCountsResolved] = useState(false);

  useEffect(() => {
    if (!loaded) return;
    let cancelled = false;
    Promise.all(
      items.map(async (c) => {
        const res = await ProfessionalsScreenService.getProfessionalsFilter(
          1,
          { category: c.id, lat: null, long: null, sqMin: null, sqMax: null },
          { rating: "", minExperience: "", maxExperience: "", professionalType: "" },
        );
        const total = res.data?.data?.[0]?.totalCount?.total_rows;
        return res.success && res.data?.status && typeof total === "number"
          ? ([c.id, total] as const)
          : null;
      }),
    ).then((results) => {
      if (cancelled) return;
      const fresh: Record<string, number> = {};
      for (const r of results) if (r) fresh[r[0]] = r[1];
      setFreshCounts(fresh);
      setFreshCountsResolved(true);
    });
    return () => {
      cancelled = true;
    };
    // Re-runs only when `items` stops being the placeholder mock — not on
    // every render, since `items`/`loaded` come from server-fetched props.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  return (
    <section style={{ ...wrap, padding: `${spacing.xxl}px ${spacing.xl}px` }}>
      <ScrollScrub className="scrub-rise">
        <SectionHead
          title="Design & build professionals"
          subtitle="Plan and construct your dream home with verified experts."
        />
      </ScrollScrub>
      <Reveal
        stagger
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4"
        style={{ gap: spacing.lg }}
      >
        {items.map((c) => (
          <Link
            key={c.id}
            href={
              loaded
                ? `/professionals?category=${encodeURIComponent(c.id)}${
                    freshCountsResolved
                      ? `&count=${freshCounts[c.id] ?? c.count}`
                      : ""
                  }`
                : "/professionals"
            }
            className="card-hover"
            style={{
              background: colors.card,
              border: `1px solid ${colors.line}`,
              borderRadius: radius.md,
              padding: "22px 20px",
              textAlign: "left",
              textDecoration: "none",
              color: "inherit",
              display: "flex",
              flexDirection: "column",
              gap: 6,
              boxShadow: shadow.sm,
            }}
          >
            <span
              style={{
                width: 50,
                height: 50,
                borderRadius: 14,
                background: colors.primarySoft,
                color: colors.primary,
                display: "grid",
                placeItems: "center",
                marginBottom: spacing.sm,
              }}
            >
              <Icon name={c.icon} size={26} />
            </span>
            <span
              style={{
                fontWeight: 700,
                fontFamily: "var(--font-display)",
                fontSize: fontSize.md,
              }}
            >
              {c.name}
            </span>
            <span style={{ fontSize: fontSize.xs, color: colors.muted }}>
              {loaded && !freshCountsResolved ? (
                <span
                  className="skeleton-shimmer"
                  style={{
                    display: "inline-block",
                    width: 46,
                    height: 11,
                    borderRadius: 4,
                    verticalAlign: "middle",
                  }}
                  aria-hidden="true"
                />
              ) : (
                `${(freshCounts[c.id] ?? c.count).toLocaleString()} pros`
              )}
            </span>
          </Link>
        ))}
      </Reveal>
    </section>
  );
}

function PropertyCategories({ items }: { items: PropertyCategoryCard[] }) {
  return (
    <section
      style={{
        ...wrap,
        padding: `${spacing.md}px ${spacing.xl}px ${spacing.xxl}px`,
      }}
    >
      <ScrollScrub className="scrub-rise">
        <SectionHead
          title="Browse by property category"
          subtitle="Find the right space, from villas to office units."
        />
      </ScrollScrub>
      <Reveal
        stagger
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
        style={{ gap: spacing.md }}
      >
        {items.map((s) => (
          <Link
            key={s.id}
            href={`/realty?propertyType=${encodeURIComponent(s.id)}`}
            className="card-hover"
            style={{
              display: "flex",
              alignItems: "center",
              gap: spacing.md + 1,
              background: colors.card,
              border: `1px solid ${colors.line}`,
              borderRadius: radius.md,
              padding: "14px 16px",
              textAlign: "left",
              textDecoration: "none",
              color: "inherit",
            }}
          >
            <span
              style={{
                width: 42,
                height: 42,
                borderRadius: 12,
                background: "rgba(41,151,255,0.14)",
                color: colors.accent,
                display: "grid",
                placeItems: "center",
                flexShrink: 0,
              }}
            >
              <Icon name={s.icon} size={20} />
            </span>
            <span>
              <b
                style={{
                  display: "block",
                  fontSize: fontSize.md - 1.5,
                  fontWeight: 600,
                }}
              >
                {s.name}
              </b>
              <em
                style={{
                  fontStyle: "normal",
                  fontSize: fontSize.xs,
                  color: colors.muted,
                }}
              >
                {s.count.toLocaleString()} listings
              </em>
            </span>
          </Link>
        ))}
      </Reveal>
    </section>
  );
}

const posterBrands: {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  icon: IconName;
  bg: string;
  ink: string;
  muted: string;
  accent: string;
  url: string;
}[] = [
  {
    id: "greatnature",
    eyebrow: "Villa Builders · Kochi",
    title: "Unlock nature-friendly villas",
    description:
      "Constructing legacy — luxury villas designed around Kerala's landscape.",
    icon: "villa",
    bg: "linear-gradient(160deg, #1B1B1B 0%, #31353D 100%)",
    ink: "#FFFFFF",
    muted: "rgba(255,255,255,0.7)",
    accent: "#ED8438",
    url: "https://greatnature.in/",
  },
  {
    id: "homware",
    eyebrow: "Bathroom Renovation",
    title: "Luxurious bathroom makeovers",
    description:
      "Style, functionality and long-lasting performance for every basin, WC and shower space.",
    icon: "drop",
    bg: "linear-gradient(160deg, #e6cfa7 0%, #d5b47f 100%)",
    ink: "#391a09",
    muted: "rgba(57,26,9,0.72)",
    accent: "#11221d",
    url: "https://homware.in/",
  },
  {
    id: "crafthome",
    eyebrow: "Interior Design · Kochi",
    title: "Designing with passion, crafting with care",
    description:
      "Modular kitchens, turnkey interiors and custom furniture — made in-house.",
    icon: "sofa",
    bg: "linear-gradient(160deg, #1f1f1f 0%, #303030 100%)",
    ink: "#FFFFFF",
    muted: "rgba(255,255,255,0.7)",
    accent: "#D4AF6A",
    url: "https://crafthomeinteriors.com/",
  },
];

function PosterShowcase() {
  return (
    <section
      style={{
        ...wrap,
        padding: `0 ${spacing.xl}px ${spacing.xxl}px`,
      }}
    >
      <ScrollScrub className="scrub-rise">
        <SectionHead
          title="Studios we love working with"
          subtitle="A closer look at the builders and designers shaping homes across Kerala."
        />
      </ScrollScrub>
      <Reveal
        stagger
        className="grid grid-cols-1 md:grid-cols-3"
        style={{ gap: spacing.md }}
      >
        {posterBrands.map((p) => (
          <a
            key={p.id}
            href={p.url}
            target="_blank"
            rel="noopener noreferrer"
            className="card-hover poster-card"
            style={{
              position: "relative",
              overflow: "hidden",
              borderRadius: radius.lg,
              padding: "clamp(24px, 3vw, 30px)",
              minHeight: 320,
              background: p.bg,
              color: p.ink,
              textAlign: "left",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
            }}
          >
            <span
              className="poster-glow"
              style={{ background: p.accent }}
              aria-hidden="true"
            />
            <div>
              <span
                className="poster-icon"
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 16,
                  display: "grid",
                  placeItems: "center",
                  background: `${p.accent}26`,
                  color: p.accent,
                  marginBottom: spacing.md,
                }}
              >
                <Icon name={p.icon} size={26} />
              </span>
              <span
                style={{
                  display: "block",
                  fontSize: fontSize.xs,
                  fontWeight: 700,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                  color: p.muted,
                  marginBottom: spacing.sm,
                }}
              >
                {p.eyebrow}
              </span>
              <b
                style={{
                  display: "block",
                  fontFamily: "var(--font-display)",
                  fontSize: fontSize.lg,
                  lineHeight: 1.25,
                  marginBottom: spacing.sm,
                }}
              >
                {p.title}
              </b>
              <span
                style={{
                  display: "block",
                  fontSize: fontSize.sm,
                  color: p.muted,
                  lineHeight: 1.55,
                }}
              >
                {p.description}
              </span>
            </div>
            <span
              className="poster-cta"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                marginTop: spacing.lg,
                fontWeight: 700,
                fontSize: fontSize.sm,
                color: p.accent,
              }}
            >
              Explore <Icon name="arrow" size={16} color={p.accent} />
            </span>
          </a>
        ))}
      </Reveal>
    </section>
  );
}

function TopProfessionals({
  pros,
  loginModalRef,
}: {
  pros: Professional[];
  loginModalRef: RefObject<LoginModalHandle | null>;
}) {
  const router = useRouter();

  // The professional detail screen is signed-in only (same convention as
  // ProfessionalsScreen.openDetail) — guests get the login popup instead of
  // navigating. Deep-links straight to that professional via the same
  // "?professional=<slug>" convention ProfessionalsScreen/FavoritesScreen use.
  const openProfessional = (p: Professional) => {
    if (!getAuthToken()) {
      loginModalRef.current?.open();
      return;
    }
    router.push(`/professionals?professional=${p.slug || p.id}`);
  };

  return (
    <section
      style={{
        background: colors.card,
        borderTop: `1px solid ${colors.line}`,
        borderBottom: `1px solid ${colors.line}`,
      }}
    >
      <div style={{ ...wrap, padding: `${spacing.huge}px ${spacing.xl}px` }}>
        <ScrollScrub
          className="scrub-rise"
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            gap: spacing.lg,
            marginBottom: spacing.xxl,
          }}
        >
          <div>
            <h2
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "clamp(24px, 3vw, 34px)",
                fontWeight: 600,
              }}
            >
              Top rated near you
            </h2>
            <p
              style={{
                color: colors.muted,
                fontSize: fontSize.md,
                marginTop: spacing.sm,
              }}
            >
              Hand-picked professionals in Kochi this week.
            </p>
          </div>
          <Link
            href="/professionals"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontWeight: 600,
              fontSize: fontSize.sm + 0.5,
              color: colors.primary,
              whiteSpace: "nowrap",
            }}
          >
            See all <Icon name="arrow" size={16} />
          </Link>
        </ScrollScrub>
        <Reveal
          stagger
          className="grid grid-cols-1 md:grid-cols-3"
          style={{ gap: spacing.xl }}
        >
          {pros.map((p) => (
            <ProCard key={p.id} pro={p} onOpen={() => openProfessional(p)} />
          ))}
        </Reveal>
      </div>
    </section>
  );
}

function HowItWorks() {
  return (
    <section style={{ ...wrap, padding: `${spacing.huge}px ${spacing.xl}px` }}>
      <ScrollScrub className="scrub-rise">
        <SectionHead
          center
          eyebrow="How HomeDot works"
          title="Three steps from idea to handover"
        />
      </ScrollScrub>
      <Reveal
        stagger
        className="grid grid-cols-1 md:grid-cols-3"
        style={{ gap: spacing.xl }}
      >
        {steps.map((s) => (
          <div key={s.n} style={{ textAlign: "center", padding: "0 10px" }}>
            <span
              style={{
                fontFamily: "var(--font-display)",
                fontSize: fontSize.sm,
                fontWeight: 700,
                color: colors.accent,
                background: "rgba(41,151,255,0.12)",
                width: 54,
                height: 54,
                borderRadius: "50%",
                display: "grid",
                placeItems: "center",
                margin: "0 auto 18px",
              }}
            >
              {s.n}
            </span>
            <h3
              style={{
                fontSize: fontSize.lg + 1,
                fontWeight: 700,
                marginBottom: spacing.sm,
              }}
            >
              {s.title}
            </h3>
            <p
              style={{
                color: colors.muted,
                fontSize: fontSize.md - 1.5,
                lineHeight: 1.55,
                maxWidth: 280,
                margin: "0 auto",
              }}
            >
              {s.text}
            </p>
          </div>
        ))}
      </Reveal>
    </section>
  );
}

type RoadPoint = { x: number; y: number };

// Builds a vertical "road" that always crosses x=100 (the centerline, where
// every stage node sits) but bulges left/right between consecutive nodes —
// alternating sides down the page — so it reads as a single winding route
// without needing the nodes themselves to move off-center.
function buildRoadPath(points: RoadPoint[], bulge: number): string {
  if (points.length === 0) return "";
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const cur = points[i];
    const midY = (prev.y + cur.y) / 2;
    const cx = cur.x + (i % 2 === 1 ? -bulge : bulge);
    d += ` C ${cx} ${midY}, ${cx} ${midY}, ${cur.x} ${cur.y}`;
  }
  return d;
}

const ROAD_ROW_H = 300;

// Same 11 stages as HowTo/HowToStep structured data — the machine-readable
// counterpart to the on-page copy in data.ts, so answer/generative engines
// (Google AI Overviews, ChatGPT, Perplexity, etc.) can parse the sequence
// directly rather than inferring it from the rendered cards.
const constructionHowToSchema = {
  "@context": "https://schema.org",
  "@type": "HowTo",
  name: "Stages of Home Construction",
  description:
    "The 11 sequential stages of building a home, from planning to handover.",
  step: constructionStages.map((s) => ({
    "@type": "HowToStep",
    position: Number(s.n),
    name: s.title,
    text: s.text,
  })),
};

// A winding road runs down the section, one bulge per stage, and draws
// itself in as the page scrolls — via real scroll position, not ScrollScrub,
// since this section is many viewports tall and ScrollScrub is built for a
// single pass through the viewport. A pin rides the drawn edge of the road
// using the path's own getPointAtLength, so it always sits exactly on the
// curve rather than approximating it.
function ConstructionStages() {
  const roadRef = useRef<HTMLDivElement>(null);
  const pathRef = useRef<SVGPathElement>(null);
  const pinRef = useRef<SVGCircleElement>(null);
  const [activeIndex, setActiveIndex] = useState(-1);
  // The road's viewBox is sized to the container's real pixel width (not a
  // fixed abstract unit stretched with preserveAspectRatio="none") so the
  // SVG scales 1:1 on both axes. A non-uniform scale made the drawn
  // gradient stroke render inconsistently across browsers — Safari in
  // particular doesn't handle vector-effect="non-scaling-stroke" well once
  // x and y are scaled by different factors.
  const [roadWidth, setRoadWidth] = useState(960);

  const totalHeight = constructionStages.length * ROAD_ROW_H;
  const roadCenterX = roadWidth / 2;
  const roadD = buildRoadPath(
    constructionStages.map((_, i) => ({
      x: roadCenterX,
      y: ROAD_ROW_H * (i + 0.5),
    })),
    Math.min(roadWidth * 0.3, 240),
  );

  useEffect(() => {
    const el = roadRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w) setRoadWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = roadRef.current;
    const path = pathRef.current;
    if (!el || !path) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      path.style.strokeDasharray = "none";
      requestAnimationFrame(() =>
        setActiveIndex(constructionStages.length - 1),
      );
      return;
    }

    let raf = 0;
    const onScroll = () => {
      raf = requestAnimationFrame(() => {
        const rect = el.getBoundingClientRect();
        const vh = window.innerHeight;
        const progress = Math.min(
          Math.max((vh * 0.85 - rect.top) / (rect.height + vh * 0.3), 0),
          1,
        );

        // Dash the path using its own real total length rather than the
        // pathLength="1" normalization trick — WebKit/Safari mis-renders
        // that normalization on curved (bezier) paths, drawing straight
        // segments between nodes instead of following the actual curve.
        // Re-measured every tick (cheap, native, rAF-throttled) rather than
        // cached once — the length changes whenever roadWidth does, and a
        // cached value would go stale on resize.

        const len = path.getTotalLength();
        path.style.strokeDasharray = String(len);
        path.style.strokeDashoffset = String(len * (1 - progress));
        const pt = path.getPointAtLength(progress * len);
        pinRef.current?.setAttribute("cx", String(pt.x));
        pinRef.current?.setAttribute("cy", String(pt.y));
        pinRef.current?.style.setProperty(
          "opacity",
          progress > 0.01 && progress < 0.999 ? "1" : "0",
        );
        const idx = Math.min(
          constructionStages.length - 1,
          Math.floor(progress * constructionStages.length),
        );
        setActiveIndex((prev) => (prev !== idx ? idx : prev));
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <section
      style={{
        padding: `${spacing.huge}px 0`,
        background: colors.bg,
        position: "relative",
        overflow: "hidden",
      }}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(constructionHowToSchema),
        }}
      />
      {/* Faint blueprint grid + a few ambient glow blobs so the long scroll through
          this section reads as "on a job site", not a blank page — the ruled dots
          echo a site plan, the blobs give it warmth without competing with cards. */}
      <div
        aria-hidden="true"
        className="road-bg-grid"
        style={{ position: "absolute", inset: 0, zIndex: 0 }}
      />
      <div
        aria-hidden="true"
        className="animate-glow-pulse"
        style={{
          position: "absolute",
          top: "6%",
          left: "4%",
          width: 300,
          height: 300,
          borderRadius: "50%",
          background: colors.accent,
          filter: "blur(80px)",
          opacity: 0.16,
          zIndex: 0,
        }}
      />
      <div
        aria-hidden="true"
        className="animate-glow-pulse"
        style={{
          position: "absolute",
          top: "42%",
          right: "2%",
          width: 340,
          height: 340,
          borderRadius: "50%",
          background: colors.gold,
          filter: "blur(90px)",
          opacity: 0.14,
          zIndex: 0,
          animationDelay: "1.4s",
        }}
      />
      <div
        aria-hidden="true"
        className="animate-glow-pulse"
        style={{
          position: "absolute",
          top: "78%",
          left: "6%",
          width: 280,
          height: 280,
          borderRadius: "50%",
          background: colors.accent,
          filter: "blur(80px)",
          opacity: 0.14,
          zIndex: 0,
          animationDelay: "2.6s",
        }}
      />

      <div style={{ ...wrap, position: "relative", zIndex: 1 }}>
        <SectionHead
          center
          eyebrow="Home construction process"
          title="The 11 stages of home construction, in order"
          subtitle="Every home is built in the same 11 stages, completed one after another: Planning, Foundation, Structure, Brick Work, Plastering, Electrical, Plumbing, Flooring, Painting, Interior and Handover."
        />
      </div>

      {/* Desktop: winding road with alternating cards either side */}
      <div
        className="hidden md:block"
        style={{ ...wrap, position: "relative", zIndex: 1 }}
      >
        <div ref={roadRef} style={{ position: "relative" }}>
          <svg
            aria-hidden="true"
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
            }}
            viewBox={`0 0 ${roadWidth} ${totalHeight}`}
          >
            <defs>
              <linearGradient id="roadGradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={colors.accent} />
                <stop offset="100%" stopColor={colors.gold} />
              </linearGradient>
            </defs>
            <path
              d={roadD}
              fill="none"
              stroke={colors.line}
              strokeWidth={3}
              strokeLinecap="round"
            />
            <path
              ref={pathRef}
              d={roadD}
              fill="none"
              stroke="url(#roadGradient)"
              strokeWidth={3}
              strokeLinecap="round"
              strokeDasharray="0 1"
            />
            <circle
              ref={pinRef}
              r={7}
              fill={colors.accent}
              stroke={colors.white}
              strokeWidth={3}
              style={{ opacity: 0, transition: "opacity 0.2s ease" }}
            />
          </svg>

          {constructionStages.map((s, i) => {
            const onLeft = i % 2 === 0;
            const status =
              i < activeIndex
                ? "done"
                : i === activeIndex
                  ? "current"
                  : "upcoming";
            return (
              <div
                key={s.id}
                style={{
                  position: "relative",
                  zIndex: 1,
                  height: ROAD_ROW_H,
                  display: "flex",
                  alignItems: "center",
                }}
              >
                <div
                  style={{
                    width: "42%",
                    display: "flex",
                    justifyContent: "flex-end",
                    alignItems: "center",
                  }}
                >
                  {onLeft ? (
                    <Reveal
                      style={{ width: "100%", maxWidth: 360 }}
                      delay={(i % 3) * 90}
                    >
                      <StageCard stage={s} />
                    </Reveal>
                  ) : (
                    <StageWatermark icon={s.icon} n={s.n} side="right" />
                  )}
                </div>
                <div
                  style={{
                    width: "16%",
                    display: "grid",
                    placeItems: "center",
                  }}
                >
                  <StageNode stage={s} status={status} />
                </div>
                <div
                  style={{
                    width: "42%",
                    display: "flex",
                    justifyContent: "flex-start",
                    alignItems: "center",
                  }}
                >
                  {!onLeft ? (
                    <Reveal
                      style={{ width: "100%", maxWidth: 360 }}
                      delay={(i % 3) * 90}
                    >
                      <StageCard stage={s} />
                    </Reveal>
                  ) : (
                    <StageWatermark icon={s.icon} n={s.n} side="left" />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Mobile: simple stacked timeline — no room for the road's wiggle */}
      <div
        className="md:hidden"
        style={{ ...wrap, position: "relative", zIndex: 1 }}
      >
        <div
          aria-hidden="true"
          style={{
            position: "absolute",
            left: 27,
            top: 8,
            bottom: 8,
            width: 3,
            borderRadius: radius.full,
            background: `linear-gradient(180deg, ${colors.accent}, ${colors.gold})`,
          }}
        />
        <Reveal
          stagger
          style={{ display: "flex", flexDirection: "column", gap: spacing.xxl }}
        >
          {constructionStages.map((s) => (
            <div key={s.id} style={{ display: "flex", gap: spacing.lg }}>
              <div
                style={{ flex: "0 0 auto", position: "relative", zIndex: 1 }}
              >
                <StageNode stage={s} status="done" />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <StageCard stage={s} full />
              </div>
            </div>
          ))}
        </Reveal>
      </div>
    </section>
  );
}

// Large, near-invisible outline of the stage's own icon, filling the empty
// half of its row so the road doesn't scroll past bare background — a quiet
// echo of the card opposite it rather than a second thing to read.

function StageWatermark({
  icon,
  n,
  side,
}: {
  icon: IconName;
  n: string;
  side: "left" | "right";
}) {
  return (
    <div
      aria-hidden="true"
      style={{ position: "relative", width: 210, height: 210 }}
    >
      <span
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "var(--font-display)",
          fontWeight: 800,
          fontSize: 168,
          lineHeight: 1,
          color: colors.primary,
          opacity: 0.05,
          letterSpacing: "-0.03em",
        }}
      >
        {n}
      </span>
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          opacity: 0.09,
          transform: `rotate(${side === "left" ? -8 : 8}deg)`,
        }}
      >
        <Icon name={icon} size={132} strokeWidth={1.1} color={colors.primary} />
      </div>
    </div>
  );
}

function StageNode({
  stage,
  status,
}: {
  stage: (typeof constructionStages)[number];
  status: "done" | "current" | "upcoming";
}) {
  const done = status === "done";
  const current = status === "current";
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 6,
      }}
    >
      <div
        className={current ? "road-node-current" : undefined}
        style={{
          width: 56,
          height: 56,
          borderRadius: "50%",
          display: "grid",
          placeItems: "center",
          background: done || current ? colors.primary : colors.card,
          border: `2px solid ${done || current ? colors.accent : colors.line}`,
          boxShadow: done || current ? shadow.md : shadow.sm,
          transition:
            "background 0.3s ease, border-color 0.3s ease, box-shadow 0.3s ease",
        }}
      >
        <Icon
          name={stage.icon}
          size={22}
          color={done || current ? colors.white : colors.muted}
        />
      </div>
      <span
        style={{
          fontFamily: "var(--font-display)",
          fontSize: fontSize.xs,
          fontWeight: 700,
          letterSpacing: "0.04em",
          color: done || current ? colors.accent : colors.muted,
        }}
      >
        {stage.n}
      </span>
    </div>
  );
}

function StageCard({
  stage,
  full,
}: {
  stage: (typeof constructionStages)[number];
  full?: boolean;
}) {
  return (
    <div
      className="card-hover"
      style={{
        width: "100%",
        maxWidth: full ? undefined : 360,
        background: colors.card,
        borderRadius: radius.lg,
        overflow: "hidden",
        border: `1px solid ${colors.line}`,
        boxShadow: shadow.sm,
        textAlign: "left",
      }}
    >
      <div style={{ position: "relative", height: 150, overflow: "hidden" }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={stage.image}
          alt={stage.title}
          className="card-hover-img"
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
        <span
          style={{
            position: "absolute",
            top: 10,
            left: 10,
            fontFamily: "var(--font-display)",
            fontSize: fontSize.xs,
            fontWeight: 700,
            letterSpacing: "0.04em",
            color: colors.white,
            background: "rgba(16,28,48,0.55)",
            padding: "3px 9px",
            borderRadius: radius.full,
          }}
        >
          STAGE {stage.n}
        </span>
      </div>
      <div style={{ padding: spacing.lg }}>
        <h3
          style={{
            fontSize: fontSize.md + 1,
            fontWeight: 700,
            marginBottom: 6,
          }}
        >
          {stage.title}
        </h3>
        <p
          style={{
            color: colors.muted,
            fontSize: fontSize.base - 1,
            lineHeight: 1.5,
          }}
        >
          {stage.text}
        </p>
      </div>
    </div>
  );
}

// One continuous, immersive chapter — replaces the old ExploreScroll /
// TrustBanner / AppPromo trio, which were three separate white-gapped cards
// that read as interruptions rather than a continuation of the scroll. A
// single photo-dissolving-to-solid-color backdrop spans the whole section so
// each beat (story intro → trust promise → app promo) flows into the next,
// echoing the immersive full-bleed treatment the Hero section opens with.
function StoryShowcase() {
  const router = useRouter();
  const appFeatures = [
    "Browse 240+ verified properties",
    "Hire 180+ trusted professionals",
    "Real-time chat & instant booking",
  ];

  return (
    <section
      style={{
        position: "relative",
        overflow: "hidden",
        background: colors.primary,
      }}
    >
      <div className="explore-photo" style={{ position: "absolute", inset: 0 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={exploreImage}
          alt=""
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      </div>
      {/* The photo only needs to read clearly behind the opening line — this
          scrim dissolves it into the section's flat --primary from ~55% down,
          so the trust/app beats beneath sit on solid color instead of a
          stretched, half-visible image. */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `linear-gradient(180deg, rgba(10,20,34,0.34) 0%, rgba(10,20,34,0.58) 26%, ${colors.primary} 56%, ${colors.primary} 100%), radial-gradient(65% 40% at 50% 12%, rgba(41,151,255,0.2), transparent 68%)`,
        }}
      />
      <div
        className="animate-glow-pulse"
        aria-hidden="true"
        style={{
          position: "absolute",
          top: "46%",
          right: "-10%",
          width: 460,
          height: 460,
          borderRadius: "50%",
          background:
            "radial-gradient(circle, rgba(41,151,255,0.3), transparent 65%)",
          filter: "blur(30px)",
        }}
      />

      <div
        style={{
          ...wrap,
          position: "relative",
          padding: `${spacing.huge + 20}px ${spacing.xl}px ${spacing.huge}px`,
        }}
      >
        {/* Chapter 1 — story intro */}
        <Reveal
          style={{ textAlign: "center", maxWidth: 760, margin: "0 auto" }}
        >
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              fontSize: fontSize.sm,
              fontWeight: 600,
              color: colors.white,
              background: "rgba(255,255,255,0.16)",
              padding: "6px 13px",
              borderRadius: radius.full,
            }}
          >
            <Icon name="sparkle" size={15} filled color={colors.white} /> Keep
            exploring
          </span>
          <h2
            style={{
              color: colors.white,
              fontFamily: "var(--font-display)",
              fontSize: "clamp(30px, 5vw, 56px)",
              fontWeight: 600,
              lineHeight: 1.08,
              letterSpacing: "-0.02em",
              margin: `${spacing.lg}px 0 ${spacing.md}px`,
            }}
          >
            Every home has a story.
            <br />
            Scroll to find yours.
          </h2>
          <p
            style={{
              color: "rgba(255,255,255,0.82)",
              fontSize: fontSize.md + 1,
              lineHeight: 1.6,
              maxWidth: 480,
              margin: "0 auto",
            }}
          >
            From a first walkthrough to move-in day, HomeDot keeps you moving
            forward — one scroll at a time.
          </p>
        </Reveal>

        {/* Chapter 2 — trust promise */}
        <Reveal
          className="grid grid-cols-1 lg:grid-cols-2"
          style={{
            marginTop: "clamp(56px, 9vw, 112px)",
            gap: spacing.xxl,
            alignItems: "center",
          }}
        >
          <div>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                fontSize: fontSize.sm,
                fontWeight: 600,
                color: colors.white,
                background: "rgba(255,255,255,0.16)",
                padding: "6px 13px",
                borderRadius: radius.full,
              }}
            >
              <Icon name="shield" size={15} /> The HomeDot promise
            </span>
            <h2
              style={{
                color: colors.white,
                fontFamily: "var(--font-display)",
                fontSize: "clamp(24px, 3vw, 34px)",
                fontWeight: 600,
                margin: `${spacing.lg}px 0 ${spacing.md}px`,
              }}
            >
              Verified people. Real reviews. Zero guesswork.
            </h2>
            <p
              style={{
                color: "rgba(255,255,255,0.82)",
                fontSize: fontSize.md,
                lineHeight: 1.6,
                maxWidth: 460,
              }}
            >
              Every professional is manually checked for credentials and past
              work before they appear. You see genuine reviews from real
              projects — never paid placements.
            </p>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: spacing.sm + 2,
                margin: `${spacing.xxl}px 0`,
              }}
            >
              {[
                "ID & license verified",
                "Portfolio reviewed",
                "Reviews from real clients",
              ].map((t) => (
                <span
                  key={t}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: spacing.sm + 2,
                    color: colors.white,
                    fontWeight: 500,
                    fontSize: fontSize.md - 1,
                  }}
                >
                  <Icon name="check" size={18} color={colors.accent} /> {t}
                </span>
              ))}
            </div>
            <Button
              variant="light"
              size="lg"
              icon={<Icon name="arrow" size={18} />}
              onClick={() => router.push("/professionals")}
            >
              Start your search
            </Button>
          </div>
          <div
            style={{
              borderRadius: radius.md,
              background: "rgba(255,255,255,0.06)",
              border: "1px solid rgba(255,255,255,0.14)",
              padding: "clamp(28px, 4vw, 40px)",
              display: "flex",
              flexDirection: "column",
              gap: spacing.xl,
            }}
          >
            {[
              {
                value: "12,000+",
                label: "Verified reviews from real homeowners",
              },
              {
                value: "98%",
                label: "Professionals pass ID & license checks",
              },
              { value: "24 hrs", label: "Average first response time" },
            ].map((stat, i, arr) => (
              <div
                key={stat.value}
                style={{
                  paddingBottom: i < arr.length - 1 ? spacing.xl : 0,
                  borderBottom:
                    i < arr.length - 1
                      ? "1px solid rgba(255,255,255,0.12)"
                      : "none",
                }}
              >
                <b
                  style={{
                    display: "block",
                    fontFamily: "var(--font-display)",
                    fontSize: "clamp(30px, 4vw, 40px)",
                    fontWeight: 600,
                    color: colors.white,
                    lineHeight: 1,
                  }}
                >
                  {stat.value}
                </b>
                <span
                  style={{
                    display: "block",
                    marginTop: spacing.sm,
                    color: "rgba(255,255,255,0.72)",
                    fontSize: fontSize.md - 1,
                  }}
                >
                  {stat.label}
                </span>
              </div>
            ))}
          </div>
        </Reveal>

        {/* Chapter 3 — app promo, the "wow" closer. Wrapped in an id so
            FeatureShowcase's "Get the app" tab can smooth-scroll straight
            here instead of duplicating the store badges up top. */}
        <div id="get-app" />
        <Reveal
          className="grid grid-cols-1 lg:grid-cols-2"
          style={{
            marginTop: "clamp(56px, 9vw, 112px)",
            gap: spacing.xxl,
            alignItems: "center",
          }}
        >
          <div>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 7,
                fontSize: fontSize.sm,
                fontWeight: 600,
                color: colors.white,
                background: "rgba(255,255,255,0.16)",
                padding: "6px 13px",
                borderRadius: radius.full,
              }}
            >
              <Icon name="sparkle" size={15} filled color={colors.white} />{" "}
              HomeDot mobile
            </span>
            <h2
              style={{
                color: colors.white,
                fontFamily: "var(--font-display)",
                fontSize: "clamp(28px, 3.4vw, 42px)",
                fontWeight: 600,
                lineHeight: 1.08,
                margin: `${spacing.lg}px 0 ${spacing.md}px`,
              }}
            >
              Your whole home journey,
              <br />
              right in your pocket.
            </h2>
            <p
              style={{
                color: "rgba(255,255,255,0.78)",
                fontSize: fontSize.md,
                lineHeight: 1.6,
                maxWidth: 440,
              }}
            >
              Search verified pros, browse listings, chat and book — wherever
              you are. Track every project and get instant updates from one
              beautiful app.
            </p>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: spacing.sm + 3,
                margin: `${spacing.xxl}px 0 ${spacing.xl}px`,
              }}
            >
              {appFeatures.map((f) => (
                <span
                  key={f}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: spacing.md,
                    color: "rgba(255,255,255,0.92)",
                    fontWeight: 500,
                    fontSize: fontSize.md - 1,
                  }}
                >
                  <span
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: "50%",
                      background: colors.accent,
                      display: "grid",
                      placeItems: "center",
                      flexShrink: 0,
                    }}
                  >
                    <Icon name="check" size={15} color={colors.white} />
                  </span>
                  {f}
                </span>
              ))}
            </div>
            <StoreButtons />
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: spacing.md - 2,
                marginTop: spacing.lg,
                color: "rgba(255,255,255,0.8)",
                fontSize: fontSize.sm,
              }}
            >
              <Icon name="star" size={16} filled color={colors.gold} />
              <span>4.8 average · 12,000+ ratings</span>
            </div>
          </div>

          <div
            className="hidden lg:flex"
            style={{
              position: "relative",
              justifyContent: "center",
              minHeight: 480,
            }}
          >
            <div
              className="animate-glow-pulse"
              style={{
                position: "absolute",
                width: 430,
                height: 430,
                borderRadius: "50%",
                background:
                  "radial-gradient(circle, rgba(41,151,255,0.48), transparent 62%)",
                filter: "blur(26px)",
              }}
            />
            <Parallax
              speed={0.1}
              className="animate-floaty"
              style={{ position: "relative", zIndex: 1 }}
            >
              <PhoneFrame
                src={appHomeImg}
                alt="HomeDot mobile app home screen"
                width={288}
              />
            </Parallax>
            <PhoneChip
              icon={
                <Icon name="verified" size={16} filled color={colors.white} />
              }
              title="Verified pros"
              subtitle="Manually checked"
              tone="accent"
              style={{ left: 0, top: 64 }}
            />
            <PhoneChip
              icon={<Icon name="star" size={16} filled color={colors.white} />}
              title="4.8 rating"
              subtitle="12k+ reviews"
              tone="green"
              style={{ right: -6, bottom: 92 }}
            />
          </div>
        </Reveal>
      </div>
    </section>
  );
}

function ProCta({
  loginModalRef,
}: {
  loginModalRef: RefObject<LoginModalHandle | null>;
}) {
  const router = useRouter();
  const profile = useProfileStore((s) => s.profile);
  // Deferred to an effect (not read directly during render) so the button
  // doesn't render one label during SSR and flip to another right after
  // hydration — same convention as every other localStorage-derived read in
  // this codebase (see LoginModal's identical comment).
  const [signedIn, setSignedIn] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const token = !!getAuthToken();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- token lives in localStorage, a client-only system; see LoginModal's identical pattern
    setSignedIn(token);
    if (token) useProfileStore.getState().fetch();
  }, []);

  // Mirrors ProfileScreen's hasProfessionalRole/switchRole exactly — an
  // account with a professional profile already set up switches straight
  // into it; one that doesn't goes to Profile to start that flow (its full
  // form — trade, category, skills — belongs there, not duplicated here).
  const hasProfessionalRole = deriveHasProfessionalRole(profile);

  const handleClick = async () => {
    if (!signedIn) {
      loginModalRef.current?.open();
      return;
    }
    if (!hasProfessionalRole) {
      router.push("/profile");
      return;
    }
    setSwitching(true);
    setError(null);
    await useRoleSwitchStore.getState().runSwitch("professional", async () => {
      const res = await SwitchProfessionalService.switchRole();
      if (!res.success || res.data?.status === false) {
        setError(
          res.data?.message ||
            res.message ||
            "Couldn't switch modes. Please try again.",
        );
        return false;
      }
      const pair = res.data?.data?.[0];
      if (pair)
        useAuthStore
          .getState()
          .setTokens({ token: pair.token, refreshToken: pair.reToken });
      setActiveRole("professional");
      // The cached profile was fetched under the user token — clear it so
      // the professional-side screens' mount-time fetch() (guarded to run
      // once per session) re-runs instead of serving stale role data.
      useProfileStore.getState().clear();
      router.push("/professional/dashboard");
      return true;
    });
    setSwitching(false);
  };

  const label = switching
    ? "Switching…"
    : signedIn && hasProfessionalRole
      ? "Switch to Professional"
      : "Become a Professional";

  return (
    <section
      style={{ ...wrap, padding: `0 ${spacing.xl}px ${spacing.huge}px` }}
    >
      <ScrollScrub
        className="scrub-rise flex-col lg:flex-row"
        style={{
          background: colors.card,
          border: `1px solid ${colors.line}`,
          borderRadius: radius.lg,
          padding: "clamp(26px, 4vw, 44px)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: spacing.xxl,
          boxShadow: shadow.sm,
        }}
      >
        <div>
          <h2
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "clamp(22px, 2.6vw, 30px)",
              fontWeight: 600,
            }}
          >
            Are you a home professional?
          </h2>
          <p
            style={{
              color: colors.muted,
              marginTop: spacing.sm,
              fontSize: fontSize.md - 0.5,
              maxWidth: 520,
            }}
          >
            List your services, showcase your portfolio and reach thousands of
            homeowners across Kerala.
          </p>
          {error && (
            <p
              style={{
                color: "#DC2626",
                fontSize: fontSize.xs,
                marginTop: spacing.sm,
              }}
            >
              {error}
            </p>
          )}
        </div>
        <Button
          variant="dark"
          size="lg"
          icon={<Icon name="arrow" size={18} />}
          onClick={handleClick}
          disabled={switching}
        >
          {label}
        </Button>
      </ScrollScrub>
    </section>
  );
}

function LatestInsights({
  posts,
  loginModalRef,
}: {
  posts: BlogPost[];
  loginModalRef: RefObject<LoginModalHandle | null>;
}) {
  const router = useRouter();

  return (
    <section
      style={{ ...wrap, padding: `0 ${spacing.xl}px ${spacing.huge}px` }}
    >
      <ScrollScrub className="scrub-rise">
        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            justifyContent: "space-between",
            gap: spacing.lg,
            flexWrap: "wrap",
          }}
        >
          <SectionHead
            eyebrow="From the blog"
            title="Latest insights"
            subtitle="Tips, guides and stories for every stage of your home journey."
          />
          <Link
            href="/blog"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontSize: fontSize.sm,
              fontWeight: 600,
              color: colors.primary,
              whiteSpace: "nowrap",
              paddingBottom: spacing.sm,
            }}
          >
            View all articles <Icon name="arrow" size={15} />
          </Link>
        </div>
      </ScrollScrub>
      <Reveal
        stagger
        className="grid grid-cols-1 md:grid-cols-3"
        style={{ gap: spacing.xl }}
      >
        {posts.map((post) => (
          <CardWrapper
            key={post.id}
            clickable={!!post.slug}
            onClick={() => {
              if (!post.slug) return;
              // Full-article reading is signed-in only (same gating
              // convention as BlogScreen.openDetail) — guests get the login
              // popup here instead of landing on /blog with nothing to show.
              if (!getAuthToken()) {
                loginModalRef.current?.open();
                return;
              }
              router.push(`/blog?post=${post.slug}`);
            }}
          >
            <article
              className="card-hover"
              style={{
                background: colors.card,
                border: `1px solid ${colors.line}`,
                borderRadius: radius.lg,
                overflow: "hidden",
                boxShadow: shadow.sm,
                display: "flex",
                flexDirection: "column",
                cursor: "pointer",
                height: "100%",
              }}
            >
              <div
                style={{
                  position: "relative",
                  aspectRatio: "16/10",
                  overflow: "hidden",
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={post.image}
                  alt={post.title}
                  loading="lazy"
                  className="card-hover-img"
                  style={{ width: "100%", height: "100%", objectFit: "cover" }}
                />
              </div>
              <div
                style={{
                  padding: spacing.xl,
                  display: "flex",
                  flexDirection: "column",
                  gap: spacing.sm,
                  flex: 1,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    fontSize: fontSize.xs,
                    color: colors.muted,
                  }}
                >
                  <span style={{ fontWeight: 600, color: colors.ink2 }}>
                    {post.author}
                  </span>
                  <span>{post.date}</span>
                </div>
                <h3
                  style={{
                    fontSize: fontSize.lg - 1,
                    fontWeight: 700,
                    fontFamily: "var(--font-display)",
                    lineHeight: 1.3,
                  }}
                >
                  {post.title}
                </h3>
                <p
                  style={{
                    fontSize: fontSize.sm + 1,
                    color: colors.muted,
                    lineHeight: 1.5,
                  }}
                >
                  {post.excerpt}
                </p>
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    fontSize: fontSize.sm,
                    fontWeight: 600,
                    color: colors.primary,
                    marginTop: "auto",
                    paddingTop: spacing.sm,
                  }}
                >
                  Read more <Icon name="arrow" size={15} />
                </span>
              </div>
            </article>
          </CardWrapper>
        ))}
      </Reveal>
    </section>
  );
}

// Wraps a card in a click handler when `clickable`, otherwise renders
// children unwrapped — LatestInsights' fallback mock posts have no slug yet
// (swapped for real ones once /data/home resolves), so they stay inert
// placeholders instead of triggering a login popup or navigating nowhere.
// A plain onClick (not a Link) is used here rather than navigating straight
// away, since guests need to be intercepted with the login popup instead.
function CardWrapper({
  clickable,
  onClick,
  children,
}: {
  clickable: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  if (!clickable) return <>{children}</>;
  return (
    <div
      onClick={onClick}
      style={{ display: "block", height: "100%", cursor: "pointer" }}
    >
      {children}
    </div>
  );
}

function Testimonials({ items }: { items: Testimonial[] }) {
  return (
    <section
      style={{
        background: colors.card,
        borderTop: `1px solid ${colors.line}`,
        borderBottom: `1px solid ${colors.line}`,
      }}
    >
      <div style={{ ...wrap, padding: `${spacing.huge}px ${spacing.xl}px` }}>
        <ScrollScrub className="scrub-rise">
          <SectionHead
            eyebrow="Testimonials"
            title="What our clients say"
            subtitle="Real experiences from homeowners and professionals on HomeDot."
          />
        </ScrollScrub>
        <Reveal
          stagger
          className="grid grid-cols-1 md:grid-cols-3"
          style={{ gap: spacing.xl }}
        >
          {items.map((t) => (
            <div
              key={t.id}
              style={{
                background: colors.bg,
                border: `1px solid ${colors.line}`,
                borderRadius: radius.lg,
                padding: spacing.xl,
                display: "flex",
                flexDirection: "column",
                gap: spacing.lg,
                boxShadow: shadow.sm,
              }}
            >
              <span
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: "50%",
                  background: `linear-gradient(135deg, ${colors.primary}, ${colors.accent})`,
                  color: colors.white,
                  display: "grid",
                  placeItems: "center",
                  fontSize: 22,
                  lineHeight: 1,
                  fontFamily: "Georgia, serif",
                  fontWeight: 700,
                }}
              >
                &ldquo;
              </span>
              <p
                style={{
                  fontStyle: "italic",
                  color: colors.ink2,
                  fontSize: fontSize.md,
                  lineHeight: 1.6,
                  flex: 1,
                }}
              >
                {t.quote}
              </p>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: spacing.md,
                  paddingTop: spacing.md,
                  borderTop: `1px solid ${colors.line}`,
                }}
              >
                {t.avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={t.avatar}
                    alt={t.author}
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: "50%",
                      objectFit: "cover",
                    }}
                  />
                ) : (
                  <span
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: "50%",
                      background: `linear-gradient(135deg, ${colors.primary}, ${colors.accent})`,
                      color: colors.white,
                      display: "grid",
                      placeItems: "center",
                      fontWeight: 700,
                      fontSize: fontSize.md,
                      flexShrink: 0,
                    }}
                  >
                    {t.author.trim().charAt(0).toUpperCase() || "?"}
                  </span>
                )}
                <div>
                  <b
                    style={{
                      display: "block",
                      fontSize: fontSize.sm + 1,
                      fontWeight: 700,
                    }}
                  >
                    {t.author}
                  </b>
                  <span
                    style={{
                      display: "block",
                      fontSize: fontSize.xs,
                      color: colors.muted,
                      marginBottom: 3,
                    }}
                  >
                    {t.role}
                  </span>
                  <span style={{ display: "flex", gap: 2 }}>
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Icon
                        key={i}
                        name="star"
                        size={13}
                        filled
                        color={i < t.rating ? colors.gold : colors.line}
                      />
                    ))}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </Reveal>
      </div>
    </section>
  );
}

type ContactField = "name" | "email" | "message";
type ContactFormValues = Record<ContactField, string>;

const EMPTY_CONTACT_FORM: ContactFormValues = {
  name: "",
  email: "",
  message: "",
};

// Letters (plus space/period/apostrophe/hyphen for names like "Mary-Jane" or
// "O'Brien") only — rejects the digits/symbols-only input the QA report
// flagged ("Enter invalid data in the Name field").
const CONTACT_NAME_PATTERN = /^[A-Za-z][A-Za-z .'-]{1,49}$/;
const CONTACT_MESSAGE_MIN_LENGTH = 10;

function isContactNameValid(name: string): boolean {
  return CONTACT_NAME_PATTERN.test(name.trim());
}

function ContactSection() {
  const [form, setForm] = useState<ContactFormValues>(EMPTY_CONTACT_FORM);
  const [errors, setErrors] = useState<Partial<Record<ContactField, string>>>(
    {},
  );
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const emailFieldRef = useRef<EmailFieldHandle>(null);

  // Format-level check only (the full validation round trip runs on submit,
  // via emailFieldRef) — cheap enough to run on every keystroke so the submit
  // button can stay greyed out until all three fields look valid, matching
  // the CTA pattern in LoginModal/UserFormStep.
  const formValid =
    isContactNameValid(form.name) &&
    isEmailFormatValid(form.email.trim()) &&
    form.message.trim().length >= CONTACT_MESSAGE_MIN_LENGTH;

  const updateField =
    (field: ContactField) =>
    (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setForm((f) => ({ ...f, [field]: e.target.value }));
    };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setResult(null);

    const next: Partial<Record<ContactField, string>> = {};
    if (!isContactNameValid(form.name))
      next.name = "Enter your name using letters only (at least 2 characters).";
    if (form.message.trim().length < CONTACT_MESSAGE_MIN_LENGTH)
      next.message = `Please write a message of at least ${CONTACT_MESSAGE_MIN_LENGTH} characters.`;

    // Email validation round trip (same check the login/signup flows run) —
    // do this even if the fields above already failed, so a resubmit after
    // fixing them doesn't need a second pass to discover a bad email too.
    setSubmitting(true);
    const emailOk = await emailFieldRef.current?.validate();
    if (!emailOk) next.email = "Enter a valid, deliverable email address.";

    setErrors(next);
    if (Object.keys(next).length > 0) {
      setSubmitting(false);
      return;
    }

    const res = await submitContactAction({
      name: form.name.trim(),
      email: form.email.trim(),
      message: form.message.trim(),
    });
    setSubmitting(false);

    if (res.success) {
      setResult({
        ok: true,
        text: "Thanks — we've received your message and will get back to you soon.",
      });
      setForm(EMPTY_CONTACT_FORM);
      setErrors({});
    } else {
      setResult({
        ok: false,
        text: res.message || "Something went wrong. Please try again.",
      });
    }
  };

  return (
    <section
      id="contact"
      style={{ ...wrap, padding: `0 ${spacing.xl}px ${spacing.huge}px` }}
    >
      <ScrollScrub className="scrub-rise">
        <SectionHead
          center
          eyebrow="Contact us"
          title="Get in touch"
          subtitle="Ready to transform your space? Let's discuss your project and bring your vision to life."
        />
      </ScrollScrub>
      <Reveal
        className="grid grid-cols-1 lg:grid-cols-2"
        style={{
          borderRadius: radius.lg,
          overflow: "hidden",
          boxShadow: shadow.lg,
        }}
      >
        <form
          onSubmit={handleSubmit}
          style={{
            background: colors.card,
            padding: "clamp(28px, 4vw, 48px)",
            display: "flex",
            flexDirection: "column",
            gap: spacing.lg,
          }}
        >
          <h3
            style={{
              fontFamily: "var(--font-display)",
              fontSize: fontSize.xl,
              fontWeight: 600,
            }}
          >
            Let&apos;s talk with us!
          </h3>

          <ContactFieldRow label="Full name" error={errors.name}>
            <input
              type="text"
              placeholder="John Doe"
              value={form.name}
              onChange={updateField("name")}
              style={contactInputStyle}
            />
          </ContactFieldRow>

          <ContactFieldRow label="Email address">
            <EmailField
              ref={emailFieldRef}
              value={form.email}
              onChange={(value) =>
                setForm((f) => ({ ...f, email: value }))
              }
              placeholder="john@example.com"
              wrapStyle={contactEmailWrapStyle}
              inputStyle={contactEmailInputStyle}
            />
          </ContactFieldRow>

          <ContactFieldRow label="Your message" error={errors.message}>
            <textarea
              placeholder="Write your message"
              value={form.message}
              onChange={updateField("message")}
              rows={5}
              style={{
                ...contactInputStyle,
                height: "auto",
                padding: "14px 16px",
                resize: "vertical",
              }}
            />
          </ContactFieldRow>

          {result && (
            <p
              style={{
                fontSize: fontSize.sm,
                fontWeight: 600,
                color: result.ok ? "#1F8A5B" : "#C0392B",
              }}
            >
              {result.text}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || !formValid}
            style={{
              ...contactSubmitStyle,
              opacity: formValid && !submitting ? 1 : 0.5,
              cursor: formValid && !submitting ? "pointer" : "not-allowed",
            }}
          >
            {submitting ? "Sending…" : "Send message"}
            {!submitting && (
              <Icon name="arrow" size={18} color={colors.white} />
            )}
          </button>
        </form>

        <div
          style={{
            background: `linear-gradient(135deg, ${colors.primaryDeep}, ${colors.primary})`,
            color: colors.white,
            padding: "clamp(28px, 4vw, 48px)",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            gap: spacing.xxl,
          }}
        >
          <div>
            <h3
              style={{
                fontFamily: "var(--font-display)",
                fontSize: fontSize.xl,
                fontWeight: 600,
                marginBottom: spacing.xl,
              }}
            >
              Connect with us
            </h3>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: spacing.xl,
              }}
            >
              <ConnectRow
                icon="location"
                label="Visit our office"
                lines={[CONTACT_ADDRESS]}
              />
              <ConnectRow
                icon="phone"
                label="Call us"
                lines={[`+91 - ${CONTACT_PHONE}`]}
                href={`tel:${CONTACT_PHONE}`}
              />
              <ConnectRow
                icon="clock"
                label="Office hours"
                lines={CONTACT_HOURS}
              />
            </div>
          </div>
          <div style={{ display: "flex", gap: spacing.md }}>
            {SOCIALS.map((s) => (
              <a
                key={s.name}
                href={s.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={s.label}
                style={contactSocialIconStyle}
              >
                <Icon name={s.name} size={18} color={colors.white} />
              </a>
            ))}
          </div>
        </div>
      </Reveal>
    </section>
  );
}

function ContactFieldRow({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <span
        style={{
          fontSize: fontSize.xs,
          fontWeight: 700,
          letterSpacing: "0.06em",
          textTransform: "uppercase",
          color: colors.muted,
        }}
      >
        {label}
      </span>
      {children}
      {error && (
        <span style={{ fontSize: fontSize.xs, color: "#C0392B" }}>{error}</span>
      )}
    </label>
  );
}

function ConnectRow({
  icon,
  label,
  lines,
  href,
}: {
  icon: IconName;
  label: string;
  lines: string[];
  href?: string;
}) {
  const rowStyle: CSSProperties = {
    display: "flex",
    alignItems: "flex-start",
    gap: spacing.md,
  };
  const content = (
    <>
      <span
        style={{
          width: 44,
          height: 44,
          borderRadius: 13,
          background: "rgba(255,255,255,0.14)",
          display: "grid",
          placeItems: "center",
          flexShrink: 0,
        }}
      >
        <Icon name={icon} size={19} color={colors.white} />
      </span>
      <span>
        <b
          style={{
            display: "block",
            fontSize: fontSize.md - 1,
            fontWeight: 700,
            marginBottom: 3,
          }}
        >
          {label}
        </b>
        {lines.map((line) => (
          <em
            key={line}
            style={{
              fontStyle: "normal",
              display: "block",
              fontSize: fontSize.sm,
              color: "rgba(255,255,255,0.75)",
            }}
          >
            {line}
          </em>
        ))}
      </span>
    </>
  );
  return href ? (
    <a
      href={href}
      style={{ ...rowStyle, color: "inherit", textDecoration: "none" }}
    >
      {content}
    </a>
  ) : (
    <div style={rowStyle}>{content}</div>
  );
}
