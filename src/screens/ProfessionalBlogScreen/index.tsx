"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { colors } from "@/constants/colors";
import { spacing, radius, fontSize, shadow, maxWidth } from "@/utils/size";
import Icon, { type IconName } from "@/components/Icon";
import Button from "@/components/Button";
import AmbientBackground from "@/components/AmbientBackground";
import ProDashboardHero from "@/components/ProDashboardHero";
import ScrollProgress from "@/components/ScrollProgress";
import Reveal from "@/components/Reveal";
import SiteFooter from "@/components/SiteFooter";
import LoginModal, { type LoginModalHandle } from "@/components/LoginModal";
import EmptyState from "@/components/EmptyState";
import SkeletonGrid from "@/components/SkeletonGrid";
import LoadMoreButton from "@/components/LoadMoreButton";
import TabButton from "@/components/TabButton";
import ConfirmModal from "@/components/ConfirmModal";
import ProDashboardSidebar from "@/components/ProDashboardSidebar";
import ProDashboardSkeleton from "@/components/ProDashboardSkeleton";
import ProfessionalBlogCardItem from "@/components/ProfessionalBlog/Card";
import BlogFormModal from "@/components/ProfessionalBlog/FormModal";
import AllBlogsPanel from "@/components/ProfessionalBlog/AllBlogsPanel";
import { useProfessionalBlogs, type BlogTab } from "@/components/ProfessionalBlog/useProfessionalBlogs";
import ProfessionalBlogService, { toProfessionalBlogCard } from "@/services/ProfessionalBlogService";
import BlogScreenService, { toBlogArticle, type BlogArticle } from "@/services/BlogScreenService";
import BlogDetail from "@/screens/BlogScreen/BlogDetail";
import { getAuthToken } from "@/utils/authStorage";
import ProfileService from "@/services/ProfileService";
import { useAuthStore } from "@/store/useAuthStore";
import { useProfileStore } from "@/store/useProfileStore";
import { useProfessionalHomeStore } from "@/store/useProfessionalHomeStore";

const wrap: CSSProperties = { maxWidth, margin: "0 auto", padding: `0 ${spacing.xl}px` };

const TABS: { key: BlogTab; label: string; icon: IconName }[] = [
  { key: "published", label: "Published", icon: "book" },
  { key: "draft", label: "Drafts", icon: "edit" },
];

type ViewMode = "mine" | "all";

const MODES: { key: ViewMode; label: string; icon: IconName }[] = [
  { key: "mine", label: "My Blogs", icon: "book" },
  { key: "all", label: "All Blogs", icon: "compass" },
];

/** Web counterpart of homedot-mobile-app's ProfessionalBlogScreen/AllBlogList
 * — the professional's blog area, as opposed to BlogScreen (the public
 * guest-facing read feed at /blog). Two modes behind an outer pill switcher:
 * "My Blogs" (this account's own posts — Published/Drafts sub-tabs, create/
 * edit/delete, mirrors mobile's ProfessionalBlogScreen) and "All Blogs"
 * (every professional's published blog, browse + favorite — mirrors
 * mobile's AllBlogList "All" tab; delegated to AllBlogsPanel, which reuses
 * the same BlogCard/BlogDetail/BlogScreenService the public /blog page
 * uses). Same full-screen layout as ProfessionalEnquiriesScreen/
 * ProfessionalWorkfolioScreen: ProDashboardHero + ProDashboardSidebar + a
 * single card. */
export default function ProfessionalBlogScreen() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const loginModalRef = useRef<LoginModalHandle>(null);

  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [mode, setMode] = useState<ViewMode>("mine");

  const blog = useProfessionalBlogs();

  // "View" on a My Blogs card opens the post inline (same self-contained-
  // dashboard pattern as AllBlogsPanel/ProfessionalFavoritesScreen) instead
  // of linking out to the public /blog page — that used to bounce a
  // professional-mode account straight back to the dashboard, since RoleGate
  // (localStorage-backed active role, shared across tabs) redirects any
  // non-/professional route for them.
  const [detail, setDetail] = useState<BlogArticle | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const autoOpenHandled = useRef(false);
  // Seeds the heart button in the inline detail view below — a professional
  // can favorite their own post same as any other, so this isn't a no-op.
  const [savedIds, setSavedIds] = useState<string[]>([]);

  // Own query param ("myBlog", not "post") — AllBlogsPanel reads/writes
  // "post" for its own inline detail view, and both panels live under this
  // same route (behind the mine/all mode switch), so sharing one param name
  // would make switching modes with a detail open re-trigger AllBlogsPanel's
  // auto-open effect for whatever slug this one had set.
  
  const setMyBlogQueryParam = (slug: string | null) => {
    const params = new URLSearchParams(searchParams.toString());
    if (slug) params.set("myBlog", slug);
    else params.delete("myBlog");
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const openDetail = (slug: string) => {
    autoOpenHandled.current = true;
    setDetailLoading(true);
    setDetail(null);
    setMyBlogQueryParam(slug);
    BlogScreenService.getBlogDetail(slug).then((res) => {
      setDetailLoading(false);
      if (res.success && res.data?.status && res.data.data) {
        setDetail(toBlogArticle(res.data.data));
      }
    });
  };

  const closeDetail = () => {
    setDetail(null);
    setDetailLoading(false);
    setMyBlogQueryParam(null);
  };

  // Resolves a shared "?myBlog=<slug>" link once — same best-effort-once
  // pattern as AllBlogsPanel/BlogScreen's identical effect.
  useEffect(() => {
    if (autoOpenHandled.current) return;
    const slug = searchParams.get("myBlog");
    if (!slug) return;
    autoOpenHandled.current = true;
    // `mode` already defaults to "mine" — no need to set it explicitly.
    const timer = setTimeout(() => openDetail(slug), 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const modeRefs = useRef<Partial<Record<ViewMode, HTMLButtonElement | null>>>({});
  const [modeIndicator, setModeIndicator] = useState({ left: 0, width: 0 });
  useEffect(() => {
    const measure = () => {
      const el = modeRefs.current[mode];
      if (el) setModeIndicator({ left: el.offsetLeft, width: el.offsetWidth });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [mode, signedIn]);

  const tabRefs = useRef<Partial<Record<BlogTab, HTMLButtonElement | null>>>({});
  const [indicator, setIndicator] = useState({ left: 0, width: 0 });
  useEffect(() => {
    const measure = () => {
      const el = tabRefs.current[blog.tab];
      if (el) setIndicator({ left: el.offsetLeft, width: el.offsetWidth });
    };
    measure();
    window.addEventListener("resize", measure);
    // The tab buttons change width after this first measurement — count
    // badges appear once the blog lists load, and the web font swaps in — so
    // watch the buttons themselves, otherwise the thumb keeps its stale
    // left/width and sits misaligned behind the labels.
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    Object.values(tabRefs.current).forEach((el) => el && ro?.observe(el));
    return () => {
      window.removeEventListener("resize", measure);
      ro?.disconnect();
    };
    // `signedIn` matters too — see ProfessionalEnquiriesScreen's identical effect comment.
  }, [blog.tab, signedIn, mode, blog.loading, blog.publishedCount, blog.drafts.length]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- token lives in localStorage, a client-only system; see LoginModal's identical pattern
    setSignedIn(!!getAuthToken());
    if (!getAuthToken()) return;
    ProfessionalBlogService.getFavoriteBlogs().then((res) => {
      if (res.success && res.data?.status && res.data.data) {
        setSavedIds(res.data.data.map((b) => b.blogId || b._id || ""));
      }
    });
  }, []);

  const toggleDetailSave = () => {
    if (!detail) return;
    const wasSaved = savedIds.includes(detail.id);
    setSavedIds((s) => (wasSaved ? s.filter((x) => x !== detail.id) : [...s, detail.id]));
    BlogScreenService.toggleFavoriteBlog(detail.id).then((res) => {
      if (!res.success) {
        setSavedIds((s) => (wasSaved ? [...s, detail.id] : s.filter((x) => x !== detail.id)));
      }
    });
  };

  const logout = async () => {
    setLoggingOut(true);
    await ProfileService.logout().catch(() => null);
    useAuthStore.getState().clearTokens();
    useProfileStore.getState().clear();
    useProfessionalHomeStore.getState().clear();
    router.push("/");
  };

  const activeRecords = blog.tab === "published" ? blog.published : blog.drafts;
  const activeCards = activeRecords.map(toProfessionalBlogCard);
  const totalBlogs = blog.publishedCount + blog.drafts.length;

  return (
    <div style={{ background: colors.bg, color: colors.ink, position: "relative", zIndex: 0 }}>
      <AmbientBackground />
      <ScrollProgress />
      {/* No SiteNav — same self-contained professional area as
          ProfessionalDashboardScreen (see its own comment on this).
          SiteFooter is still shown, variant="professional". */}
      <LoginModal ref={loginModalRef} hideTrigger />

      {signedIn && (
        <ProDashboardHero minHeight="clamp(220px, 22vw, 280px)">
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: fontSize.sm, color: "rgba(255,255,255,0.75)" }}>
            <span>Dashboard</span>
            <Icon name="arrow" size={13} />
            <span style={{ color: colors.white }}>Blogs</span>
          </div>
          <h1 style={{ fontFamily: "var(--font-display)", fontSize: "clamp(28px, 4.2vw, 44px)", fontWeight: 600, color: colors.white, letterSpacing: "-0.02em" }}>
            {mode === "mine" ? "My Blogs" : "All Blogs"}
          </h1>
          <p style={{ color: "rgba(255,255,255,0.82)", fontSize: fontSize.md, maxWidth: 480 }}>
            {mode === "all"
              ? "Browse blogs from every HomeDot professional for ideas and inspiration."
              : totalBlogs > 0
                ? `${totalBlogs} blog${totalBlogs === 1 ? "" : "s"} — share tips and projects with home owners.`
                : "Share tips, projects and advice to reach home owners."}
          </p>
        </ProDashboardHero>
      )}

      <section style={{ ...wrap, paddingTop: spacing.xl, paddingBottom: spacing.huge }}>
        {signedIn === false ? (
          <EmptyState
            icon="hardhat"
            title="Sign in to manage your blogs"
            subtitle="Write and publish blogs to home owners once you're signed in."
            action={
              <Button variant="primary" size="lg" icon={<Icon name="check" size={18} />} onClick={() => loginModalRef.current?.open()}>
                Log in
              </Button>
            }
          />
        ) : signedIn === null ? (
          <ProDashboardSkeleton />
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-[264px_1fr]" style={{ gap: spacing.xl, alignItems: "start" }}>
            <ProDashboardSidebar onLogout={logout} loggingOut={loggingOut} />

            <main style={{ minWidth: 0 }}>
              <Reveal
                style={{
                  background: colors.card,
                  border: `1px solid ${colors.line}`,
                  borderRadius: radius.lg,
                  padding: "clamp(18px, 2.4vw, 26px)",
                  boxShadow: shadow.sm,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "flex-end",
                    flexWrap: "wrap",
                    gap: spacing.md,
                    borderBottom: `1px solid ${colors.line}`,
                  }}
                >
                  <div style={{ position: "relative", display: "flex", gap: "clamp(18px, 3vw, 32px)" }}>
                    {MODES.map((m) => (
                      <button
                        key={m.key}
                        ref={(el) => {
                          modeRefs.current[m.key] = el;
                        }}
                        onClick={() => setMode(m.key)}
                        className="pf-section-tab"
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 8,
                          paddingBottom: 14,
                          fontSize: fontSize.md,
                          fontWeight: 700,
                          color: mode === m.key ? colors.ink : colors.muted,
                          whiteSpace: "nowrap",
                        }}
                      >
                        <Icon name={m.icon} size={17} color={mode === m.key ? colors.primary : colors.muted} />
                        {m.label}
                        {m.key === "mine" && totalBlogs > 0 && (
                          <span
                            style={{
                              fontSize: 10.5,
                              fontWeight: 700,
                              color: mode === m.key ? colors.primary : colors.muted,
                              background: mode === m.key ? colors.primarySoft : colors.bg,
                              padding: "2px 8px",
                              borderRadius: radius.full,
                            }}
                          >
                            {totalBlogs}
                          </span>
                        )}
                      </button>
                    ))}
                    <span
                      className="pf-tab-thumb"
                      style={{
                        position: "absolute",
                        bottom: -1,
                        left: modeIndicator.left,
                        width: modeIndicator.width,
                        height: 2.5,
                        background: colors.primary,
                        borderRadius: radius.full,
                      }}
                    />
                  </div>

                  {mode === "mine" && (
                    <button
                      onClick={blog.openCreate}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 7,
                        height: 38,
                        marginBottom: 10,
                        padding: "0 16px",
                        borderRadius: radius.full,
                        background: colors.primary,
                        color: "#fff",
                        fontSize: fontSize.sm,
                        fontWeight: 700,
                        flexShrink: 0,
                      }}
                    >
                      <Icon name="book" size={15} color="#fff" /> New blog
                    </button>
                  )}
                </div>

                {mode === "all" ? (
                  <div style={{ marginTop: spacing.lg }}>
                    <AllBlogsPanel />
                  </div>
                ) : detail || detailLoading ? (
                  <div style={{ marginTop: spacing.lg }}>
                    <BlogDetail
                      article={detail}
                      loading={detailLoading}
                      saved={!!detail && savedIds.includes(detail.id)}
                      onSave={toggleDetailSave}
                      onBack={closeDetail}
                      onOpenRelated={openDetail}
                    />
                  </div>
                ) : (
                  <>
                    <div style={{ marginTop: spacing.lg, marginBottom: spacing.lg }}>
                      <div
                        className="pdash-tabbar"
                        style={{
                          position: "relative",
                          display: "inline-flex",
                          gap: 2,
                          padding: 5,
                          background: colors.bg,
                          border: `1px solid ${colors.line}`,
                          borderRadius: radius.full,
                        }}
                      >
                        <span
                          className="pf-tab-thumb"
                          style={{
                            position: "absolute",
                            top: 5,
                            bottom: 5,
                            left: indicator.left,
                            width: indicator.width,
                            background: colors.primary,
                            borderRadius: radius.full,
                            zIndex: 0,
                          }}
                        />
                        {TABS.map((t) => (
                          <TabButton
                            key={t.key}
                            ref={(el) => {
                              tabRefs.current[t.key] = el;
                            }}
                            active={blog.tab === t.key}
                            icon={t.icon}
                            label={t.label}
                            count={t.key === "published" ? blog.publishedCount : blog.drafts.length}
                            onClick={() => blog.setTab(t.key)}
                          />
                        ))}
                      </div>
                    </div>

                    {blog.loading ? (
                      <SkeletonGrid />
                    ) : activeCards.length === 0 ? (
                      <EmptyState
                        icon={blog.tab === "published" ? "book" : "edit"}
                        title={blog.tab === "published" ? "No blogs published yet" : "No drafts saved"}
                        subtitle={
                          blog.tab === "published"
                            ? "Publish your first blog to reach home owners browsing HomeDot."
                            : "Save a blog as a draft to keep working on it later."
                        }
                        action={
                          blog.tab === "published" ? (
                            <Button variant="primary" size="lg" icon={<Icon name="book" size={18} />} onClick={blog.openCreate}>
                              Write a blog
                            </Button>
                          ) : undefined
                        }
                      />
                    ) : (
                      <>
                        <Reveal stagger className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3" style={{ gap: spacing.lg }}>
                          {activeCards.map((card, i) => (
                            <ProfessionalBlogCardItem
                              key={card.id}
                              blog={card}
                              onEdit={() => blog.openEdit(activeRecords[i])}
                              onDelete={() => blog.requestDelete(card.id)}
                              onView={() => card.slug && openDetail(card.slug)}
                            />
                          ))}
                        </Reveal>
                        {blog.tab === "published" && activeCards.length < blog.publishedCount && (
                          <LoadMoreButton onClick={blog.loadMore} loading={blog.loadingMore} label="Show more blogs" />
                        )}
                      </>
                    )}
                  </>
                )}
              </Reveal>
            </main>
          </div>
        )}
      </section>

      {blog.formTarget && (
        <BlogFormModal target={blog.formTarget} loading={blog.saving} onClose={blog.closeForm} onSubmit={blog.submitForm} />
      )}

      {blog.deletingId && (
        <ConfirmModal
          icon="trash"
          title="Delete this blog?"
          message="This blog will be permanently removed and won't be visible to home owners anymore."
          confirmLabel="Yes, delete it"
          loading={blog.deleting}
          onClose={blog.cancelDelete}
          onConfirm={blog.confirmDelete}
        />
      )}

      {blog.toast && (
        <div
          style={{
            position: "fixed",
            bottom: 24,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 1100,
            background: colors.ink,
            color: colors.white,
            padding: "12px 20px",
            borderRadius: radius.full,
            fontSize: fontSize.sm,
            fontWeight: 600,
            boxShadow: "0 20px 40px -14px rgba(0,0,0,0.35)",
          }}
        >
          {blog.toast}
        </div>
      )}

      <SiteFooter variant="professional" />
    </div>
  );
}
