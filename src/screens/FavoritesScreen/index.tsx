"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { colors } from "@/constants/colors";
import { spacing, radius, fontSize, shadow, maxWidth } from "@/utils/size";
import Icon from "@/components/Icon";
import Button from "@/components/Button";
import PropertyCard from "@/components/PropertyCard";
import ProCard from "@/components/ProCard";
import BlogCard from "@/components/BlogCard";
import SiteNav from "@/components/SiteNav";
import SiteFooter from "@/components/SiteFooter";
import AmbientBackground from "@/components/AmbientBackground";
import ScrollProgress from "@/components/ScrollProgress";
import Reveal from "@/components/Reveal";
import LoginModal, { type LoginModalHandle } from "@/components/LoginModal";
import MarketplaceScreenService, {
  toMarketplaceProperty,
} from "@/services/MarketplaceScreenService";
import ProfessionalsScreenService, {
  toProfessionalRecordFromFavorite,
} from "@/services/ProfessionalsScreenService";
import BlogScreenService, {
  toBlogCard,
  type BlogCard as BlogCardData,
} from "@/services/BlogScreenService";
import { getAuthToken } from "@/utils/authStorage";
import type { MarketplaceProperty } from "@/screens/MarketplaceScreen/data";
import type { ProfessionalRecord } from "@/screens/ProfessionalsScreen/data";

const wrap: CSSProperties = {
  maxWidth,
  margin: "0 auto",
  padding: `0 ${spacing.xl}px`,
};

type LoadState = "signed-out" | "loading" | "ready" | "error";
type Tab = "properties" | "professionals" | "blogs";

// homedot-mobile-app's favorites screen also has a portfolio photos tab
// (FavoriteScreenTabNavigator's "Photos" route) — still scoped out until
// that gets its turn. Properties, professionals and blogs are covered here.
const TABS: Tab[] = ["properties", "professionals", "blogs"];

export default function FavoritesScreen() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // Mirrored into the URL (?tab=) rather than kept as plain useState so that
  // navigating to a favorited card's detail screen and pressing back restores
  // the tab the user was on, instead of remounting this screen back to its
  // "properties" default.
  const initialTab = searchParams.get("tab");
  const [tab, setTabState] = useState<Tab>(
    TABS.includes(initialTab as Tab) ? (initialTab as Tab) : "properties",
  );
  const setTab = (next: Tab) => {
    setTabState(next);
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", next);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };
  // Always starts at "loading" — getAuthToken() reads localStorage, which
  // doesn't exist during SSR, so seeding this from it directly would render
  // "signed-out" on the server but "loading" (or "ready") on the client and
  // trigger a hydration mismatch. This effect corrects it after mount instead,
  // which is a real client-only-system read (not a value derivable from
  // props/state during render), hence the lint suppression below.
  const [state, setState] = useState<LoadState>("loading");
  const [favorites, setFavorites] = useState<MarketplaceProperty[]>([]);
  const [removing, setRemoving] = useState<string[]>([]);

  const [professionalsState, setProfessionalsState] =
    useState<LoadState>("loading");
  const [professionals, setProfessionals] = useState<ProfessionalRecord[]>([]);
  const [removingProfessional, setRemovingProfessional] = useState<string[]>(
    [],
  );

  const [blogsState, setBlogsState] = useState<LoadState>("loading");
  const [blogs, setBlogs] = useState<BlogCardData[]>([]);
  const [removingBlog, setRemovingBlog] = useState<string[]>([]);

  const loginModalRef = useRef<LoginModalHandle>(null);

  useEffect(() => {
    if (!getAuthToken()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- see comment above the state declaration
      setState("signed-out");
      setProfessionalsState("signed-out");
      setBlogsState("signed-out");
      return;
    }
    // Buy and Rent favorites are separate endpoints server-side — fetch
    // both and merge, tagging each with the purpose it actually came from
    // (rather than defaulting everything to "Buy", which used to hide
    // favorited Rent listings from this screen entirely).
    Promise.all([
      MarketplaceScreenService.getFavoriteProperties("Buy"),
      MarketplaceScreenService.getFavoriteProperties("Rent"),
    ]).then(([buyRes, rentRes]) => {
      const buyOk = buyRes.success && buyRes.data?.status;
      const rentOk = rentRes.success && rentRes.data?.status;
      if (buyOk || rentOk) {
        setFavorites([
          ...(buyOk
            ? (buyRes.data?.data ?? []).map((r) =>
                toMarketplaceProperty(r, "Buy"),
              )
            : []),
          ...(rentOk
            ? (rentRes.data?.data ?? []).map((r) =>
                toMarketplaceProperty(r, "Rent"),
              )
            : []),
        ]);
        setState("ready");
      } else {
        setState("error");
      }
    });

    ProfessionalsScreenService.getFavoriteProfessionals(1).then((res) => {
      const result = res.data?.data?.[0];
      if (res.success && res.data?.status) {
        setProfessionals(
          (result?.data ?? []).map(toProfessionalRecordFromFavorite),
        );
        setProfessionalsState("ready");
      } else {
        setProfessionalsState("error");
      }
    });

    // FAVORITE_BLOG ("user/favorite-blogs") returns a flat array under
    // `data`, same shape BlogScreen already reads for seeding its saved set.
    BlogScreenService.getFavoriteBlogs().then((res) => {
      if (res.success && res.data?.status) {
        setBlogs((res.data.data ?? []).map(toBlogCard));
        setBlogsState("ready");
      } else {
        setBlogsState("error");
      }
    });
  }, []);

  // Mirrors MarketplaceScreen's toggleSave: optimistic removal, revert on
  // failure. Every card on this screen is already favorited, so "save" here
  // only ever means "un-favorite and drop it from the list."
  const unfavorite = (id: string) => {
    const target = favorites.find((p) => p.id === id);
    if (!target || removing.includes(id)) return;
    setRemoving((r) => [...r, id]);
    MarketplaceScreenService.toggleFavoriteProperty(id, target.purpose).then(
      (res) => {
        setRemoving((r) => r.filter((x) => x !== id));
        if (res.success && res.data?.status) {
          setFavorites((f) => f.filter((p) => p.id !== id));
        }
      },
    );
  };

  // Same optimistic-removal pattern, keyed on the professional's userId
  // (toggleFavoriteProfessional's target) rather than the `id` used as the
  // React key/display id.
  const unfavoriteProfessional = (id: string) => {
    const target = professionals.find((p) => p.id === id);
    if (!target?.userId || removingProfessional.includes(id)) return;
    setRemovingProfessional((r) => [...r, id]);
    ProfessionalsScreenService.toggleFavoriteProfessional(target.userId).then(
      (res) => {
        setRemovingProfessional((r) => r.filter((x) => x !== id));
        if (res.success && res.data?.status) {
          setProfessionals((list) => list.filter((p) => p.id !== id));
        }
      },
    );
  };

  // Same optimistic-removal pattern as unfavorite/unfavoriteProfessional —
  // toggling the same favorite endpoint again un-favorites it. Checked on
  // res.success alone (HTTP status), not a nested data.status flag — see
  // the matching comment in BlogScreen's toggleSave for why.
  const unfavoriteBlog = (id: string) => {
    if (removingBlog.includes(id)) return;
    setRemovingBlog((r) => [...r, id]);
    BlogScreenService.toggleFavoriteBlog(id).then((res) => {
      setRemovingBlog((r) => r.filter((x) => x !== id));
      if (res.success) {
        setBlogs((b) => b.filter((p) => p.id !== id));
      }
    });
  };

  const activeState =
    tab === "properties"
      ? state
      : tab === "professionals"
        ? professionalsState
        : blogsState;
  const activeCount =
    tab === "properties"
      ? favorites.length
      : tab === "professionals"
        ? professionals.length
        : blogs.length;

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
      <SiteNav />
      <LoginModal ref={loginModalRef} hideTrigger />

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
            marginBottom: spacing.xl,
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
              gap: spacing.md,
              color: colors.white,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                fontSize: fontSize.sm,
                color: "rgba(255,255,255,0.75)",
              }}
            >
              <span>Home</span>
              <Icon name="arrow" size={13} />
              <span style={{ color: colors.white }}>Favorites</span>
            </div>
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
            Your favorites
          </h1>
          <p
            style={{
              position: "relative",
              color: "rgba(255,255,255,0.82)",
              fontSize: fontSize.base,
              marginTop: 6,
            }}
          >
            {activeState === "ready"
              ? tab === "properties"
                ? `${activeCount} ${activeCount === 1 ? "property" : "properties"} saved for later`
                : tab === "professionals"
                  ? `${activeCount} ${activeCount === 1 ? "professional" : "professionals"} saved for later`
                  : `${activeCount} ${activeCount === 1 ? "article" : "articles"} saved for later`
              : "Properties, professionals and articles you save show up here for quick access."}
          </p>
        </Reveal>

        {/* tabs */}
        <div
          className="fav-tabs-row"
          style={{
            display: "flex",
            gap: 8,
            marginBottom: spacing.xl,
            overflowX: "auto",
            WebkitOverflowScrolling: "touch",
          }}
        >
          {[
            {
              key: "properties" as const,
              label: "Properties",
              icon: "house" as const,
            },
            {
              key: "professionals" as const,
              label: "Professionals",
              icon: "hardhat" as const,
            },
            { key: "blogs" as const, label: "Blogs", icon: "book" as const },
          ].map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                flexShrink: 0,
                gap: 7,
                fontSize: fontSize.sm,
                fontWeight: 600,
                padding: "10px 18px",
                borderRadius: radius.full,
                background: tab === t.key ? colors.primary : colors.card,
                color: tab === t.key ? colors.white : colors.ink2,
                border: `1px solid ${tab === t.key ? colors.primary : colors.line}`,
              }}
            >
              <Icon name={t.icon} size={16} /> {t.label}
            </button>
          ))}
        </div>

        {activeState === "loading" && (
          <div
            style={{
              minHeight: "40vh",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: spacing.md,
            }}
          >
            <span
              className="animate-glow-pulse"
              style={{
                width: 60,
                height: 60,
                borderRadius: "50%",
                background: colors.primarySoft,
                color: colors.primary,
                display: "grid",
                placeItems: "center",
              }}
            >
              <Icon name="heart" size={26} />
            </span>
            <p style={{ color: colors.muted, fontSize: fontSize.base }}>
              Loading your favorites…
            </p>
          </div>
        )}

        {activeState === "signed-out" && (
          <EmptyState
            icon="heart"
            title="Sign in to see your favorites"
            subtitle={
              tab === "properties"
                ? "Properties you save while signed in are stored to your account, so they're waiting for you next time."
                : tab === "professionals"
                  ? "Professionals you save while signed in are stored to your account, so they're waiting for you next time."
                  : "Articles you save while signed in are stored to your account, so they're waiting for you next time."
            }
            action={
              <Button
                variant="primary"
                size="lg"
                icon={<Icon name="check" size={18} />}
                onClick={() => loginModalRef.current?.open()}
              >
                Log in
              </Button>
            }
          />
        )}

        {activeState === "error" && (
          <EmptyState
            icon="close"
            title="Couldn't load your favorites"
            subtitle="Something went wrong on our end. Please try again in a moment."
          />
        )}

        {tab === "properties" &&
          state === "ready" &&
          favorites.length === 0 && (
            <EmptyState
              icon="heart"
              title="No favorite properties yet"
              subtitle="Tap the heart on any listing to save it here for quick access later."
              action={
                <Button
                  variant="primary"
                  size="lg"
                  icon={<Icon name="search" size={18} />}
                  onClick={() => router.push("/realty")}
                >
                  Browse realty
                </Button>
              }
            />
          )}

        {tab === "properties" && state === "ready" && favorites.length > 0 && (
          <Reveal
            stagger
            className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3"
            style={{ gap: spacing.xl }}
          >
            {favorites.map((p) => (
              <div
                key={p.id}
                style={{
                  opacity: removing.includes(p.id) ? 0.5 : 1,
                  transition: "opacity 0.2s ease",
                }}
              >
                <PropertyCard
                  property={p}
                  saved
                  onSave={unfavorite}
                  onOpen={() =>
                    router.push(
                      p.propertySlug
                        ? `/realty?property=${p.propertySlug}`
                        : "/realty",
                    )
                  }
                />
              </div>
            ))}
          </Reveal>
        )}

        {tab === "professionals" &&
          professionalsState === "ready" &&
          professionals.length === 0 && (
            <EmptyState
              icon="heart"
              title="No favorite professionals yet"
              subtitle="Tap the heart on any professional to save them here for quick access later."
              action={
                <Button
                  variant="primary"
                  size="lg"
                  icon={<Icon name="search" size={18} />}
                  onClick={() => router.push("/professionals")}
                >
                  Browse professionals
                </Button>
              }
            />
          )}

        {tab === "professionals" &&
          professionalsState === "ready" &&
          professionals.length > 0 && (
            <Reveal
              stagger
              className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3"
              style={{ gap: spacing.xl }}
            >
              {professionals.map((p) => (
                <div
                  key={p.id}
                  style={{
                    opacity: removingProfessional.includes(p.id) ? 0.5 : 1,
                    transition: "opacity 0.2s ease",
                  }}
                >
                  <ProCard
                    pro={p}
                    saved
                    onSave={unfavoriteProfessional}
                    onOpen={() =>
                      router.push(`/professionals?professional=${p.slug}`)
                    }
                  />
                </div>
              ))}
            </Reveal>
          )}

        {tab === "blogs" && blogsState === "ready" && blogs.length === 0 && (
          <EmptyState
            icon="heart"
            title="No favorite blogs yet"
            subtitle="Tap the heart on any article to save it here for quick access later."
            action={
              <Button
                variant="primary"
                size="lg"
                icon={<Icon name="search" size={18} />}
                onClick={() => router.push("/blog")}
              >
                Browse blog
              </Button>
            }
          />
        )}

        {tab === "blogs" && blogsState === "ready" && blogs.length > 0 && (
          <Reveal
            stagger
            className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3"
            style={{ gap: spacing.xl }}
          >
            {blogs.map((b) => (
              <div
                key={b.id}
                style={{
                  opacity: removingBlog.includes(b.id) ? 0.5 : 1,
                  transition: "opacity 0.2s ease",
                }}
              >
                <BlogCard
                  post={b}
                  saved
                  onSave={unfavoriteBlog}
                  onOpen={() =>
                    router.push(b.slug ? `/blog?post=${b.slug}` : "/blog")
                  }
                />
              </div>
            ))}
          </Reveal>
        )}
      </section>

      <SiteFooter />
    </div>
  );
}

function EmptyState({
  icon,
  title,
  subtitle,
  action,
}: {
  icon: "heart" | "close";
  title: string;
  subtitle: string;
  action?: ReactNode;
}) {
  return (
    <div
      style={{
        textAlign: "center",
        padding: "70px 20px",
        border: `1px dashed ${colors.line}`,
        borderRadius: radius.lg,
        background: colors.card,
      }}
    >
      <span
        style={{
          width: 64,
          height: 64,
          borderRadius: "50%",
          background: colors.primarySoft,
          color: colors.primary,
          display: "grid",
          placeItems: "center",
          margin: "0 auto 18px",
        }}
      >
        <Icon name={icon} size={28} />
      </span>
      <h3 style={{ fontSize: fontSize.lg, marginBottom: 8 }}>{title}</h3>
      <p
        style={{
          color: colors.muted,
          marginBottom: spacing.lg,
          maxWidth: 420,
          marginInline: "auto",
        }}
      >
        {subtitle}
      </p>
      {action}
    </div>
  );
}
