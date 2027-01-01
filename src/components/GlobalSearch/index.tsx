"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Icon, { type IconName } from "@/components/Icon";
import { useListboxNav } from "@/hooks/useListboxNav";
import { formatPriceINR } from "@/services/MarketplaceScreenService";
import GlobalSearchService, {
  MIN_SEARCH_LENGTH,
  type GlobalSearchCounts,
  type GlobalSearchResult,
} from "@/services/GlobalSearchService";
import type {
  PropertyCategoryCard,
  ServiceCategoryCard,
} from "@/services/LandingScreenService";
import { getAuthToken } from "@/utils/authStorage";
import "./global-search.css";

const DEBOUNCE_MS = 350;
const NAV_CLEARANCE = 88; // sticky header plus a gap, in px
const PANEL_SPACE = 550; // search bar plus the results panel at full height
const POPULAR = ["Villa", "Apartment", "Architect", "Interior designer", "Kochi"];
const NO_ITEMS: GlobalSearchResult[] = [];

type Filter = "all" | "professional" | "property";

interface SearchState {
  term: string;
  failed: boolean;
  items: GlobalSearchResult[];
  counts: GlobalSearchCounts;
  page: number;
  totalPages: number;
  more: "idle" | "loading" | "failed";
}

const itemKey = (item: GlobalSearchResult) => `${item.type}-${item.id}`;
const clean = (value?: string | null) => (value ?? "").trim();

const initialsOf = (name: string) =>
  clean(name)
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? "")
    .join("")
    .toUpperCase();

/** Home-page search across professionals and properties, with live results in
 * a dropdown. Opening it empty shows categories to explore instead. Same endpoint and rules as homedot-mobile-app's
 * GlobalSearchResults. */
export default function GlobalSearch({
  propertyTypes,
  services,
  onLoginRequired,
}: {
  propertyTypes: PropertyCategoryCard[];
  services: ServiceCategoryCard[];
  /** Professional profiles are signed-in only, so guests get this instead. */
  onLoginRequired: () => void;
}) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<SearchState | null>(null);
  const [openingKey, setOpeningKey] = useState<string | null>(null);
  const [navigating, startNavigation] = useTransition();

  const term = query.trim();
  const canSearch = term.length >= MIN_SEARCH_LENGTH;
  // Previous results stay up (dimmed) until the new term's arrive, so the
  // panel doesn't flicker on every keystroke.
  const searching = canSearch && result?.term !== term;
  const showPanel = open;

  useEffect(() => {
    if (term.length < MIN_SEARCH_LENGTH) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const body = await GlobalSearchService.search(term, 1, controller.signal);
      if (controller.signal.aborted) return;
      setFilter("all");
      setResult({
        term,
        failed: !body,
        items: body?.data ?? [],
        counts: body?.counts ?? {
          professional: 0,
          propertySale: 0,
          propertyRent: 0,
          total: 0,
        },
        page: 1,
        totalPages: body?.totalPages || 1,
        more: "idle",
      });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term, attempt]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const loadMore = useCallback(async () => {
    if (!result || result.more === "loading") return;
    const { term: forTerm, page } = result;
    // Ignores the update if a newer search has replaced these results.
    const patch = (next: (prev: SearchState) => SearchState) =>
      setResult((prev) =>
        prev && prev.term === forTerm && prev.page === page ? next(prev) : prev,
      );
    patch((prev) => ({ ...prev, more: "loading" }));
    const res = await GlobalSearchService.search(forTerm, page + 1);
    if (!res) {
      patch((prev) => ({ ...prev, more: "failed" }));
      return;
    }
    const incoming = res.data ?? [];
    patch((prev) => {
      const seen = new Set(prev.items.map(itemKey));
      return {
        ...prev,
        items: [...prev.items, ...incoming.filter((i) => !seen.has(itemKey(i)))],
        page: page + 1,
        more: "idle",
      };
    });
  }, [result]);

  const items = result?.items ?? NO_ITEMS;
  const visible = useMemo(
    () =>
      filter === "all"
        ? items
        : items.filter(
            (i) => (i.type === "professional") === (filter === "professional"),
          ),
    [items, filter],
  );
  const hasMore = !!result && result.page < result.totalPages;

  // The chosen type may only exist on a later page.
  const needsMore =
    showPanel && !searching && !visible.length && hasMore && result.more === "idle";
  useEffect(() => {
    if (!needsMore) return;
    const timer = setTimeout(loadMore, 0);
    return () => clearTimeout(timer);
  }, [needsMore, loadMore]);

  const openResult = (item: GlobalSearchResult) => {
    const slug = encodeURIComponent(item.slug);
    if (item.type === "professional" && !getAuthToken()) {
      setOpen(false);
      onLoginRequired();
      return;
    }
    setOpeningKey(itemKey(item));
    startNavigation(() => {
      router.push(
        item.type === "professional"
          ? `/professionals?professional=${slug}`
          : `/realty?property=${slug}`,
      );
    });
  };

  const showResults = canSearch && !!result && !result.failed && visible.length > 0;
  const nav = useListboxNav({
    items: showResults ? visible : NO_ITEMS,
    open: showPanel,
    setOpen,
    onSelect: (i) => openResult(visible[i]),
    mode: "combobox",
  });

  const onInputKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    // Tab moves on into the panel's own buttons rather than closing it.
    if (e.key !== "Tab") nav.onKeyDown(e);
  };

  const changeQuery = (value: string) => {
    setQuery(value);
    setOpen(true);
    if (!value.trim()) setResult(null);
  };

  const pickPopular = (value: string) => {
    changeQuery(value);
    inputRef.current?.focus();
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    inputRef.current?.focus();
    setOpen(true);
  };

  const onFocusInput = () => {
    setOpen(true);
    const top = rootRef.current?.getBoundingClientRect().top;
    if (top === undefined) return;
    // Scrolls just far enough to fit the results panel. Phones go all the
    // way, since the on-screen keyboard takes the bottom half.
    const toNav = top - NAV_CLEARANCE;
    const distance = window.matchMedia("(max-width: 640px)").matches
      ? toNav
      : Math.min(toNav, top + PANEL_SPACE - window.innerHeight);
    if (distance <= 0) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollBy({ top: distance, behavior: reduced ? "auto" : "smooth" });
  };

  const counts = result?.counts;
  const propertyCount = counts ? counts.propertySale + counts.propertyRent : 0;
  const tabs: { key: Filter; label: string; count: number }[] = [
    { key: "all", label: "All", count: counts?.total ?? 0 },
    { key: "professional", label: "Professionals", count: counts?.professional ?? 0 },
    { key: "property", label: "Properties", count: propertyCount },
  ];

  let announcement = "";
  if (showPanel && searching) announcement = "Searching";
  else if (showPanel && canSearch && result && !result.failed)
    announcement = `${result.counts.total} results for ${result.term}`;

  let body;
  if (!term) {
    body = <Explore propertyTypes={propertyTypes} services={services} />;
  } else if (!canSearch) {
    body = (
      <Message icon="search" title="Keep typing" text="Enter at least 2 characters to search." />
    );
  } else if (searching && !items.length) {
    body = <Skeleton />;
  } else if (result?.failed) {
    body = (
      <Message icon="alertTriangle" title="Search failed" text="Check your connection and try again.">
        <button
          type="button"
          className="gs-action"
          onClick={() => {
            setResult(null);
            setAttempt((n) => n + 1);
          }}
        >
          Try again
        </button>
      </Message>
    );
  } else if (!items.length) {
    body = (
      <Message
        icon="search"
        title="No results found"
        text={`We couldn't find professionals or properties for “${term}”.`}
      />
    );
  } else {
    body = (
      <>
        <div className="gs-head">
          <div className="gs-tabs" role="group" aria-label="Filter results">
            {tabs
              .filter((t) => t.key === "all" || t.count > 0)
              .map((t) => (
                <button
                  key={t.key}
                  type="button"
                  className="gs-tab"
                  aria-pressed={filter === t.key}
                  onClick={() => setFilter(t.key)}
                >
                  {t.label} <span>{t.count}</span>
                </button>
              ))}
          </div>
        </div>
        <div className={`gs-scroll${searching ? " is-stale" : ""}`}>
          <div {...nav.listboxProps} aria-label="Search results">
            {visible.map((item, i) => (
              <div
                key={itemKey(item)}
                {...nav.optionProps(i)}
                aria-selected={nav.activeIndex === i}
                className="gs-row"
                style={{ animationDelay: `${Math.min(i % 12, 7) * 40}ms` }}
                onClick={() => openResult(item)}
              >
                <ResultRow
                  item={item}
                  term={result?.term ?? ""}
                  opening={navigating && openingKey === itemKey(item)}
                />
              </div>
            ))}
          </div>
          {!visible.length && result?.more !== "failed" && <Skeleton />}
          {hasMore && (visible.length > 0 || result?.more === "failed") && (
            <button
              type="button"
              className="gs-more"
              disabled={result?.more === "loading"}
              onClick={loadMore}
            >
              {result?.more === "loading"
                ? "Loading…"
                : result?.more === "failed"
                  ? "Couldn't load more. Try again"
                  : "Show more results"}
            </button>
          )}
        </div>
      </>
    );
  }

  return (
    <div
      ref={rootRef}
      role="search"
      className="gs"
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))
          setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && showPanel) {
          inputRef.current?.focus();
          setOpen(false);
        }
      }}
    >
      <form className="gs-bar" onSubmit={onSubmit}>
        <span className="gs-bar-icon">
          {searching ? <span className="gs-spinner" /> : <Icon name="search" size={20} />}
        </span>
        <input
          ref={inputRef}
          {...nav.triggerProps}
          onKeyDown={onInputKeyDown}
          aria-label="Search professionals and properties"
          placeholder="Search properties or professionals"
          value={query}
          onChange={(e) => changeQuery(e.target.value)}
          onFocus={onFocusInput}
          onClick={() => setOpen(true)}
          autoComplete="off"
          enterKeyHint="search"
          maxLength={100}
        />
        {query && (
          <button
            type="button"
            className="gs-clear"
            aria-label="Clear search"
            onClick={() => pickPopular("")}
          >
            <Icon name="close" size={16} />
          </button>
        )}
      </form>

      <div className="gs-popular">
        <span>Popular:</span>
        {POPULAR.map((p) => (
          <button key={p} type="button" onClick={() => pickPopular(p)}>
            {p}
          </button>
        ))}
      </div>

      {showPanel && <div className="gs-panel">{body}</div>}
      <span className="sr-only" role="status">
        {announcement}
      </span>
    </div>
  );
}

function Explore({
  propertyTypes,
  services,
}: {
  propertyTypes: PropertyCategoryCard[];
  services: ServiceCategoryCard[];
}) {
  return (
    <div className="gs-explore">
      <ExploreGroup
        title="Explore properties"
        allHref="/realty"
        items={propertyTypes.map((t) => ({
          ...t,
          href: `/realty?propertyType=${encodeURIComponent(t.id)}`,
        }))}
      />
      <ExploreGroup
        title="Find a professional"
        allHref="/professionals"
        items={services.map((s) => ({
          ...s,
          href: `/professionals?category=${encodeURIComponent(s.id)}`,
        }))}
      />
    </div>
  );
}

function ExploreGroup({
  title,
  allHref,
  items,
}: {
  title: string;
  allHref: string;
  items: { id: string; name: string; icon: IconName; href: string }[];
}) {
  return (
    <section>
      <div className="gs-explore-head">
        <b>{title}</b>
        <Link href={allHref}>
          View all <Icon name="arrow" size={14} strokeWidth={2} />
        </Link>
      </div>
      <div className="gs-tiles">
        {items.slice(0, 6).map((item, i) => (
          <Link
            key={item.id}
            href={item.href}
            className="gs-tile"
            style={{ animationDelay: `${i * 40}ms` }}
          >
            <span>
              <Icon name={item.icon} size={18} />
            </span>
            {item.name.replace(/\s*\|\s*/g, ", ")}
          </Link>
        ))}
      </div>
    </section>
  );
}

function ResultRow({
  item,
  term,
  opening,
}: {
  item: GlobalSearchResult;
  term: string;
  opening: boolean;
}) {
  const isPro = item.type === "professional";
  const title = clean(item.title);
  const place = clean(item.city) || clean(item.location);
  const meta: string[] = [];
  if (isPro) {
    meta.push(clean(item.subCategory) || clean(item.category));
    const years = Number(item.experience) || 0;
    if (years > 0) meta.push(`${years} ${years === 1 ? "yr" : "yrs"} exp`);
  } else {
    const beds = clean(item.bedrooms).replace("4_PLUS", "4+").replace(/_/g, " ");
    meta.push(beds, item.bathrooms ? `${item.bathrooms} Bath` : "");
    if (!beds) meta.push(clean(item.furnished));
  }
  meta.push(place);
  const rating = isPro ? Number(item.rating) || 0 : 0;

  return (
    <>
      <Thumb
        src={isPro ? item.image : item.images?.[0]}
        initials={isPro ? initialsOf(title) : ""}
      />
      <span className="gs-info">
        <span className="gs-title">
          <b>
            <Highlight text={title} term={term} />
          </b>
          {item.featured && <em className="gs-featured">Featured</em>}
        </span>
        <span className="gs-meta">{meta.filter(Boolean).join(" · ")}</span>
      </span>
      <span className="gs-side">
        {opening ? (
          <span className="gs-spinner" />
        ) : isPro ? (
          <>
            {rating > 0 && (
              <span className="gs-rating">
                <Icon name="star" size={13} filled /> {rating.toFixed(1)}
              </span>
            )}
            <span className="gs-badge is-pro">Professional</span>
          </>
        ) : (
          <>
            <span className="gs-price">
              {item.price ? formatPriceINR(item.price) : "On request"}
              {!!item.price && item.type === "property-rent" && <small>/mo</small>}
            </span>
            <span
              className={`gs-badge ${item.type === "property-rent" ? "is-rent" : "is-sale"}`}
            >
              {item.type === "property-rent" ? "For rent" : "For sale"}
            </span>
          </>
        )}
      </span>
    </>
  );
}

function Thumb({ src, initials }: { src?: string | null; initials: string }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className="gs-thumb">
      {initials || <Icon name="house" size={24} />}
      {src && !failed && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} />
      )}
    </span>
  );
}

function Highlight({ text, term }: { text: string; term: string }) {
  const at = text.toLowerCase().indexOf(term.toLowerCase());
  if (!term || at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + term.length)}</mark>
      {text.slice(at + term.length)}
    </>
  );
}

function Message({
  icon,
  title,
  text,
  children,
}: {
  icon: "search" | "alertTriangle";
  title: string;
  text: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="gs-message">
      <span className="gs-message-icon">
        <Icon name={icon} size={24} />
      </span>
      <b>{title}</b>
      <p>{text}</p>
      {children}
    </div>
  );
}

function Skeleton() {
  return (
    <div aria-hidden>
      {[62, 48, 70, 55].map((width) => (
        <div key={width} className="gs-bone-row">
          <span className="gs-thumb skeleton-shimmer" />
          <span className="gs-info">
            <span className="gs-bone skeleton-shimmer" style={{ width: `${width}%` }} />
            <span className="gs-bone skeleton-shimmer" style={{ width: `${width - 18}%` }} />
          </span>
        </div>
      ))}
    </div>
  );
}
