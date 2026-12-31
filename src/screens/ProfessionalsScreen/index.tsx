"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useSearchParams, useRouter, usePathname } from "next/navigation";
import { colors } from "@/constants/colors";
import { spacing, radius, fontSize, shadow, maxWidth } from "@/utils/size";
import Icon from "@/components/Icon";
import { useListboxNav } from "@/hooks/useListboxNav";
import { useBodyScrollLock } from "@/hooks/useBodyScrollLock";
import Button from "@/components/Button";
import ProCard, { type Professional } from "@/components/ProCard";
import SiteNav from "@/components/SiteNav";
import SiteFooter from "@/components/SiteFooter";
import AmbientBackground from "@/components/AmbientBackground";
import ScrollProgress from "@/components/ScrollProgress";
import Reveal from "@/components/Reveal";
import SkeletonGrid from "@/components/SkeletonGrid";
import LoginModal, { type LoginModalHandle } from "@/components/LoginModal";
import StoryBand from "@/components/StoryBand";
import { getAuthToken } from "@/utils/authStorage";
import {
  loadGoogleMapsScript,
  type GoogleMapsNamespace,
  type GoogleMapsPlacePrediction,
} from "@/utils/loadGoogleMapsScript";
import type { ServiceCategoryCard } from "@/services/LandingScreenService";
import ProfessionalsScreenService, {
  toProfessionalRecord,
  toProfessionalRecordFromDetail,
  mergeProfessionalDetail,
  type ProfessionalsFilterQuery,
  type ProfessionalsFilterPayload,
} from "@/services/ProfessionalsScreenService";
import ProfessionalDetail from "./ProfessionalDetail";
import {
  ratingBuckets,
  experienceBuckets,
  budgetBuckets,
  unsplash,
  type ProfessionalRecord,
} from "./data";
import type { ProfessionalsInitialData } from "./getInitialData";

const wrap: CSSProperties = {
  maxWidth,
  margin: "0 auto",
  padding: `0 ${spacing.xl}px`,
};

const SORT_OPTIONS: {
  value: "recommended" | "rating" | "experience";
  label: string;
}[] = [
  { value: "recommended", label: "Recommended" },
  { value: "rating", label: "Highest rated" },
  { value: "experience", label: "Most experienced" },
];

export default function ProfessionalsScreen({
  initialData,
}: {
  initialData: ProfessionalsInitialData;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const categoryOptions: ServiceCategoryCard[] = initialData.categoryOptions;
  const [category, setCategory] = useState<string>(initialData.category);
  const [query, setQuery] = useState("");
  const [budget, setBudget] = useState<number | null>(null); // index into budgetBuckets
  const [rating, setRating] = useState<number | null>(null); // exact star value
  const [experience, setExperience] = useState<number | null>(null); // index into experienceBuckets
  const [sort, setSort] = useState<"recommended" | "rating" | "experience">(
    "recommended",
  );
  const [showSortMenu, setShowSortMenu] = useState(false);
  const sortFieldRef = useRef<HTMLDivElement | null>(null);
  const [view, setView] = useState<"grid" | "list">("grid");
  const [saved, setSaved] = useState<string[]>([]);
  const loginModalRef = useRef<LoginModalHandle>(null);

  // `locationText` is purely the input's display value (updates on every
  // keystroke); `appliedLocation` is what actually drives the lat/long query
  // params and is only set when a suggestion from our own dropdown is
  // picked, "use my current location" resolves, or a typed address is
  // geocoded on Enter/Search. Mirrors homedot-mobile-app's own custom
  // suggestion list (GoogleServices.placeAutocomplete →
  // selectedPlaceDetailed) rather than Google's native "pac-container"
  // popup, which can't be restyled to match the rest of this screen.
  const [locationText, setLocationText] = useState("");
  const [appliedLocation, setAppliedLocation] = useState<{
    address: string;
    lat: number;
    long: number;
  } | null>(null);
  const [locatingMe, setLocatingMe] = useState(false);
  const [suggestions, setSuggestions] = useState<GoogleMapsPlacePrediction[]>(
    [],
  );
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [locationError, setLocationError] = useState(false);
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const locationInputRef = useRef<HTMLInputElement | null>(null);
  const locationFieldRef = useRef<HTMLDivElement | null>(null);
  const googleMapsRef = useRef<GoogleMapsNamespace | null>(null);
  const suggestTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Set by onPaste so the next onChange (fired by the paste itself) skips
  // the AutocompleteService predictions lookup — see geocodeQuery below.
  const pasteSkipRef = useRef(false);

  const [apiProfessionals, setApiProfessionals] = useState<
    ProfessionalRecord[]
  >(initialData.professionals);
  const [page, setPage] = useState(1);
  const [totalRows, setTotalRows] = useState(initialData.totalRows);
  // The count a home-page card was showing when the visitor clicked it
  // (carried over via "?count="), shown here until a real fetch resolves.
  // `totalRows` above is always a *guest* SSR total (no auth token exists
  // server-side) and can also trail a few minutes behind the home page's
  // own ISR-cached cards, so without this a click could jump from "71 pros"
  // straight to a same-screen "70 professionals found" — same category,
  // two different numbers, which reads as the count being made up. Cleared
  // the moment any real fetch resolves (see skippedInitialFilterFetch
  // below), after which `totalRows` is authoritative again.
  const [pendingDisplayCount, setPendingDisplayCount] = useState<
    number | null
  >(() => {
    const raw = searchParams.get("count");
    const n = raw !== null ? Number(raw) : NaN;
    return Number.isFinite(n) && n >= 0 ? n : null;
  });
  const [loading, setLoading] = useState(false);
  // True only while a user-driven filter/category change (not the initial
  // mount) is in flight — separate from `loading`, which `loadMore` also
  // sets, so appending a page via "Show more" never triggers the full-grid
  // skeleton this drives below.
  const [filterLoading, setFilterLoading] = useState(false);
  // The results column (heading + list). While a filter fetch is in flight
  // its list area is held at the height it had before the change
  // (`resultsMinHeight`) so swapping a long list for the shorter skeleton
  // doesn't collapse the page and make the browser yank the scroll position.
  const resultsRef = useRef<HTMLElement | null>(null);
  const resultsListRef = useRef<HTMLDivElement | null>(null);
  const [resultsMinHeight, setResultsMinHeight] = useState<number | null>(
    null,
  );
  const [detail, setDetail] = useState<ProfessionalRecord | null>(null);
  const initialSlugHandled = useRef(false);
  const detailRequestId = useRef(0);
  // Set once, from whatever "?professional=<slug>" is in the URL on first
  // render (signed-in only — guests never auto-open a detail, see resolve()
  // below) — shows a loading placeholder instead of the search/filter UI
  // while that link resolves, so a landing-page card click doesn't flash the
  // list screen before landing on the detail it was actually headed for.
  // Cleared by resolve() once it knows the outcome, match or not.
  // Starts null on both server and client so the initial render always
  // matches the SSR HTML — getAuthToken() reads localStorage, which is
  // unavailable on the server and would otherwise mismatch the client's
  // first render for signed-in users (hydration error). The mount effect
  // below fills it in once we're safely client-side.
  const [pendingSlug, setPendingSlug] = useState<string | null>(null);

  useEffect(() => {
    // Syncing from localStorage, which only exists client-side — can't be
    // read during render without reintroducing the hydration mismatch above.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (getAuthToken()) setPendingSlug(searchParams.get("professional"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Drops "?count=" from the address bar right after reading it into
  // `pendingDisplayCount` above, so a later refresh or a bookmarked link
  // can't replay a number that's since gone stale — it only ever applies
  // to the single click that carried it over from the home page.
  useEffect(() => {
    if (searchParams.get("count") === null) return;
    const params = new URLSearchParams(searchParams.toString());
    params.delete("count");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Seeds the saved/favorited set from the backend on load, for signed-in
  // users, so the heart state persists across sessions — mirrors
  // MarketplaceScreen's identical favorites-seeding effect.
  useEffect(() => {
    if (!getAuthToken()) return;
    ProfessionalsScreenService.getFavoriteProfessionals(1).then((res) => {
      const result = res.data?.data?.[0];
      if (res.success && res.data?.status && result) {
        setSaved(result.data.map((r) => r.professionalId));
      }
    });
  }, []);

  // Loads the Maps JS SDK once — used purely for its data services
  // (AutocompleteService + Geocoder), no widget UI attached to the input.
  useEffect(() => {
    let cancelled = false;
    loadGoogleMapsScript()
      .then((google) => {
        if (!cancelled) googleMapsRef.current = google;
      })
      .catch(() => {
        // Silently degrade to a plain text field — the list still loads
        // without location filtering if Maps fails to load.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Closes the suggestion dropdown on an outside click — same behavior as
  // tapping away from homedot-mobile-app's suggestion FlatList.
  useEffect(() => {
    if (!showSuggestions) return;
    const onDocClick = (e: MouseEvent) => {
      if (!locationFieldRef.current?.contains(e.target as Node))
        setShowSuggestions(false);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [showSuggestions]);

  // Closes the Sort menu the same way — outside click or Escape — mirrors
  // MarketplaceScreen's identical property-type/sort menu behavior.
  useEffect(() => {
    if (!showSortMenu) return;
    const onDocClick = (e: MouseEvent) => {
      if (!sortFieldRef.current?.contains(e.target as Node))
        setShowSortMenu(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowSortMenu(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showSortMenu]);

  // Fetches predictions as the user types (debounced) and renders them in
  // our own dropdown below the input — mirrors homedot-mobile-app's
  // GoogleServices.placeAutocomplete + custom suggestion list, just backed
  // by the JS SDK's AutocompleteService instead of the raw REST endpoint
  // (which has no CORS headers and can't be called from a browser — same
  // reason MarketplaceScreen avoids it).
  const onLocationInputChange = (rawValue: string) => {
    // "+" is allowed alongside the rest so Plus Codes (e.g. "28QR+2GF...")
    // survive this filter instead of being geocoded with the + stripped out.
    const value = rawValue.replace(/[^a-zA-Z0-9\s,.'/+-]/g, "");
    setLocationText(value);
    setLocationError(false);
    if (suggestTimer.current) clearTimeout(suggestTimer.current);
    if (pasteSkipRef.current) {
      // A paste triggered this change — geocodeQuery (called from onPaste)
      // resolves it directly, so skip the predictions lookup below.
      pasteSkipRef.current = false;
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }
    const q = value.trim();
    if (q.length < 1) {
      setSuggestions([]);
      setShowSuggestions(false);
      return;
    }
    suggestTimer.current = setTimeout(() => {
      const google = googleMapsRef.current;
      if (!google) return;
      new google.maps.places.AutocompleteService().getPlacePredictions(
        { input: q, componentRestrictions: { country: "in" } },
        (predictions, status) => {
          if (status === "OK" && predictions?.length) {
            setSuggestions(predictions);
            setShowSuggestions(true);
            setLocationError(false);
          } else {
            setSuggestions([]);
            setShowSuggestions(false);
            // ZERO_RESULTS (as opposed to a transient API error) means Google
            // recognizes the query as unmatchable — safe to flag immediately
            // instead of waiting for Enter, so gibberish input is caught
            // while the user is still typing.
            setLocationError(status === "ZERO_RESULTS");
          }
        },
      );
    }, 300);
  };

  // Resolves a picked suggestion's place_id to full coordinates — Geocoder
  // already supports `{ placeId }` requests, so no separate PlacesService
  // (which needs a map/attribution node) is needed just for this.
  const selectSuggestion = (prediction: GoogleMapsPlacePrediction) => {
    setShowSuggestions(false);
    setSuggestions([]);
    const google = googleMapsRef.current;
    if (!google) return;
    new google.maps.Geocoder().geocode(
      { placeId: prediction.place_id },
      (results, status) => {
        if (status === "OK" && results?.[0]) {
          setLocationError(false);
          setLocationText(results[0].formatted_address);
          setAppliedLocation({
            address: results[0].formatted_address,
            lat: results[0].geometry.location.lat(),
            long: results[0].geometry.location.lng(),
          });
        } else {
          setLocationError(true);
        }
      },
    );
  };

  const locateCurrentPosition = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    setShowSuggestions(false);
    setLocatingMe(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const { latitude, longitude } = coords;
        const google = googleMapsRef.current;
        if (!google) {
          setLocatingMe(false);
          setAppliedLocation({
            address: "Current location",
            lat: latitude,
            long: longitude,
          });
          setLocationText("Current location");
          return;
        }
        new google.maps.Geocoder().geocode(
          { location: { lat: latitude, lng: longitude } },
          (results, status) => {
            setLocatingMe(false);
            // The coordinates always come straight from the device GPS fix —
            // reverse geocoding is only used to fill in a readable address,
            // matching homedot-mobile-app's expoLocation (sets lat/long from
            // coords immediately, geocodes only for display text).
            const address =
              status === "OK" && results?.[0]
                ? results[0].formatted_address
                : "Current location";
            setLocationText(address);
            setAppliedLocation({ address, lat: latitude, long: longitude });
          },
        );
      },
      () => setLocatingMe(false),
    );
  };

  const clearLocation = () => {
    setLocationText("");
    setAppliedLocation(null);
    setSuggestions([]);
    setShowSuggestions(false);
    setLocationError(false);
  };

  // Enter/Search picks the top suggestion if the dropdown is open;
  // otherwise geocodes whatever's typed as a fallback so search still
  // works if the user never triggered (or dismissed) the dropdown.

  // Full Geocoding API lookup — resolves addresses (incl. plus codes) that
  // the AutocompleteService predictions endpoint often misses.
  const geocodeQuery = (query: string) => {
    const q = query.trim();
    if (!q) {
      clearLocation();
      return;
    }
    const google = googleMapsRef.current;
    if (!google) return;
    new google.maps.Geocoder().geocode({ address: q }, (results, status) => {
      if (status === "OK" && results?.[0]) {
        setLocationError(false);
        setLocationText(results[0].formatted_address);
        setAppliedLocation({
          address: results[0].formatted_address,
          lat: results[0].geometry.location.lat(),
          long: results[0].geometry.location.lng(),
        });
      } else {
        setLocationError(true);
      }
    });
  };

  const applyTypedLocation = () => {
    if (showSuggestions && suggestions[0]) {
      selectSuggestion(suggestions[0]);
      return;
    }
    const q = locationText.trim();
    if (!q) {
      clearLocation();
      return;
    }
    if (appliedLocation?.address === q) return;
    geocodeQuery(q);
  };

  // Keyboard (ArrowUp/ArrowDown/Enter/Escape) navigation for the dropdowns.
  const locationNav = useListboxNav({
    items: suggestions,
    open: showSuggestions,
    setOpen: setShowSuggestions,
    onSelect: (i) => selectSuggestion(suggestions[i]),
    mode: "combobox",
  });

  const sortNav = useListboxNav({
    items: SORT_OPTIONS,
    open: showSortMenu,
    setOpen: setShowSortMenu,
    onSelect: (i) => {
      setSort(SORT_OPTIONS[i].value);
      setShowSortMenu(false);
    },
    initialIndex: SORT_OPTIONS.findIndex((o) => o.value === sort),
  });

  const filterQuery = useMemo((): ProfessionalsFilterQuery => {
    const b = budget != null ? budgetBuckets[budget] : null;
    return {
      category: category !== "all" ? category : null,
      lat: appliedLocation?.lat ?? null,
      long: appliedLocation?.long ?? null,
      sqMin: b ? b.sqMin : null,
      sqMax: b ? b.sqMax : null,
    };
  }, [category, budget, appliedLocation]);

  const filterPayload = useMemo((): ProfessionalsFilterPayload => {
    const e = experience != null ? experienceBuckets[experience] : null;
    return {
      rating: rating != null ? [rating] : "",
      minExperience: e ? e.min : "",
      maxExperience: e ? e.max : "",
      professionalType: "",
    };
  }, [rating, experience]);

  // Reset to page 1 and refetch whenever a server-side filter changes —
  // mirrors MarketplaceScreen's equivalent effect. Skips its very first run
  // for guests only: page.tsx already fetched this exact default-filter
  // first page server-side (see getInitialData.ts) using the public
  // endpoint (SSR has no access to the browser's auth token), so firing
  // again here on mount would just repeat the same guest request. A
  // signed-in visitor's SSR fetch used that same public endpoint even
  // though they're authed, so it must refetch now with the real auth
  // state — otherwise this screen's count would show the public total
  // while the home page's category cards (which always refetch
  // client-side with the real auth state) show the personalized one.
  const skippedInitialFilterFetch = useRef(false);
  const filterSheetOpenRef = useRef(false);
  const scrollOnSheetCloseRef = useRef(false);
  const scrollToResultsTop = useCallback(() => {
    const el = resultsRef.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 100;
    if (window.scrollY > top) {
      window.scrollTo({ top: Math.max(top, 0), behavior: "smooth" });
    }
  }, []);

  useBodyScrollLock(showMobileFilters);

  useEffect(() => {
    filterSheetOpenRef.current = showMobileFilters;
    if (!showMobileFilters) {
      if (scrollOnSheetCloseRef.current) {
        scrollOnSheetCloseRef.current = false;
        scrollToResultsTop();
      }
      return;
    }
    // The sheet is hidden from `lg` up; close it there (e.g. on rotation) so
    // the page isn't left locked with nothing on screen to dismiss.
    const desktop = window.matchMedia("(min-width: 1024px)");
    const onChange = () => {
      if (desktop.matches) setShowMobileFilters(false);
    };
    desktop.addEventListener("change", onChange);
    return () => desktop.removeEventListener("change", onChange);
  }, [showMobileFilters, scrollToResultsTop]);

  useEffect(() => {
    const isInitialRun = !skippedInitialFilterFetch.current;
    if (isInitialRun) {
      skippedInitialFilterFetch.current = true;
      if (!getAuthToken()) return;
    } else {
      // A real filter/category change — the count carried over from the
      // home-page card no longer describes what's being requested, so stop
      // showing it now rather than leaving it visible under a different
      // selection until this fetch happens to resolve. Also covers the
      // listing itself with a skeleton so switching categories/filters
      // reads as something happening, not a frozen screen.
      setPendingDisplayCount(null);
      setResultsMinHeight(resultsListRef.current?.offsetHeight ?? null);
      setFilterLoading(true);
      // If the visitor had scrolled down into the list, bring the top of the
      // results back into view so they actually see what the new filter
      // returned instead of being left mid-page (or below a now-shorter
      // list). 100px clears the fixed nav.
      // While the mobile sheet is open the page behind it must stay still, so
      // the scroll waits until the sheet closes.
      if (filterSheetOpenRef.current) scrollOnSheetCloseRef.current = true;
      else scrollToResultsTop();
    }
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      const res = await ProfessionalsScreenService.getProfessionalsFilter(
        1,
        filterQuery,
        filterPayload,
      );
      if (cancelled) return;
      setLoading(false);
      setFilterLoading(false);
      setResultsMinHeight(null);
      const result = res.data?.data?.[0];
      if (res.success && res.data?.status) {
        setApiProfessionals(
          result ? result.data.map(toProfessionalRecord) : [],
        );
        setTotalRows(result?.totalCount?.total_rows ?? 0);
        setPage(1);
        setPendingDisplayCount(null);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [filterQuery, filterPayload, scrollToResultsTop]);

  const loadMore = async () => {
    if (loading || apiProfessionals.length >= totalRows) return;
    setLoading(true);
    const res = await ProfessionalsScreenService.getProfessionalsFilter(
      page + 1,
      filterQuery,
      filterPayload,
    );
    setLoading(false);
    const result = res.data?.data?.[0];
    if (res.success && res.data?.status && result) {
      setApiProfessionals((prev) => [
        ...prev,
        ...result.data.map(toProfessionalRecord),
      ]);
      setPage((p) => p + 1);
    }
  };

  const findBySlug = (slug: string | null) =>
    slug ? (apiProfessionals.find((p) => p.slug === slug) ?? null) : null;

  // Layers the genuine professional-details-auth record (full bio, skills,
  // rating, experience, rate, contact, fav) over whatever thin/synthesized
  // record is already showing — called after both openDetail and the
  // shared-link resolve below, guarded by a request id since a fast second
  // click (or slug change) shouldn't let a slower, stale fetch clobber it.
  const loadFullDetail = (slug: string) => {
    const requestId = ++detailRequestId.current;
    ProfessionalsScreenService.getProfessionalDetail(slug).then((res) => {
      if (detailRequestId.current !== requestId) return;
      const record = res.data?.data?.[0];
      if (res.success && res.data?.status && record) {
        setDetail((prev) =>
          prev ? mergeProfessionalDetail(prev, record) : prev,
        );
      }
    });
  };

  // Resolves a shared "?professional=<slug>" link once the first page of
  // results has loaded — best-effort match against the loaded page(s) for
  // the base record (id/gallery/etc. — the detail-auth response below
  // doesn't carry those), then the same full-detail fetch openDetail uses
  // fills in the genuine data. If the slug isn't in whatever page of the
  // (location-filtered) list happens to be loaded — e.g. a link from the
  // landing page's unfiltered "Top rated near you" cards — falls back to
  // building a standalone record straight from the detail-auth response via
  // toProfessionalRecordFromDetail instead of silently giving up. Guests
  // never auto-open it either — the detail screen is signed-in only, same
  // as clicking a card (see openDetail below).
  useEffect(() => {
    const resolve = () => {
      if (initialSlugHandled.current || loading || !getAuthToken()) return;
      const slug = searchParams.get("professional");
      if (!slug) return;
      initialSlugHandled.current = true;
      const match = findBySlug(slug);
      if (match) {
        setDetail(match);
        loadFullDetail(slug);
        setPendingSlug(null);
        return;
      }
      const requestId = ++detailRequestId.current;
      ProfessionalsScreenService.getProfessionalDetail(slug).then((res) => {
        if (detailRequestId.current !== requestId) return;
        const record = res.data?.data?.[0];
        if (res.success && res.data?.status && record) {
          setDetail(toProfessionalRecordFromDetail(slug, record));
          window.scrollTo(0, 0);
        }
        setPendingSlug(null);
      });
    };
    resolve();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiProfessionals, loading]);

  // The open detail lives in local state, so it has to follow the URL: the
  // header's "Professionals" link (or the browser's back button) lands on
  // plain /professionals, which is the same route — Next.js keeps this screen
  // mounted and `detail` would otherwise stay open. Once the
  // "?professional=" param is gone, drop back to the list and discard any
  // detail fetch still in flight.
  // The reverse also holds: a link to a professional followed while this
  // screen is already open (e.g. from the support chat) loads that profile.
  // The first run is left to the shared-link effect above.
  const professionalParam = searchParams.get("professional");
  const openSlug = detail?.slug ?? null;
  const openSlugRef = useRef(openSlug);
  // Declared before the effect below so it's current when that one runs.
  useEffect(() => {
    openSlugRef.current = openSlug;
  }, [openSlug]);
  const firstParam = useRef(professionalParam);
  useEffect(() => {
    if (professionalParam) {
      if (firstParam.current === professionalParam || openSlugRef.current === professionalParam || !getAuthToken()) return;
      firstParam.current = null;
      initialSlugHandled.current = true;
      const requestId = ++detailRequestId.current;
      ProfessionalsScreenService.getProfessionalDetail(professionalParam).then((res) => {
        if (detailRequestId.current !== requestId) return;
        const record = res.data?.data?.[0];
        if (res.success && res.data?.status && record) {
          setDetail(toProfessionalRecordFromDetail(professionalParam, record));
          window.scrollTo(0, 0);
        }
      });
      return;
    }
    firstParam.current = null;
    detailRequestId.current++;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDetail(null);
    setPendingSlug(null);
  }, [professionalParam]);

  const setProfessionalQueryParam = (slug: string | null) => {
    const params = new URLSearchParams(searchParams.toString());
    if (slug) params.set("professional", slug);
    else params.delete("professional");
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  // The professional detail screen is signed-in only — guests get the login
  // popup instead (same gating pattern as toggleSave below). Only the list
  // itself is guest-accessible.
  const openDetail = (p: ProfessionalRecord) => {
    if (!getAuthToken()) {
      loginModalRef.current?.open();
      return;
    }
    initialSlugHandled.current = true;
    setDetail(p);
    window.scrollTo(0, 0);
    setProfessionalQueryParam(p.slug);
    loadFullDetail(p.slug);
  };

  // Real browser-history back rather than clearing the "professional" query
  // param in place — the latter always landed on this screen's own listing,
  // even when the detail was reached via a `router.push` from somewhere else
  // entirely (e.g. FavoritesScreen), which should return there instead. See
  // MarketplaceScreen's closeDetail for the identical reasoning.
  const closeDetail = () => {
    setDetail(null);
    window.scrollTo(0, 0);
    router.back();
  };

  // Mirrors MarketplaceScreen's toggleSave: gate behind login, then flip
  // local state optimistically, fire the call, and revert on failure. The
  // favorite endpoint is keyed on the professional's userId, not the
  // inviteId used as `id` throughout this screen, so it's resolved from
  // wherever that professional is currently visible (open detail, or the
  // loaded grid/list).
  const toggleSave = (id: string) => {
    if (!getAuthToken()) {
      loginModalRef.current?.open();
      return;
    }
    const userId =
      detail?.id === id
        ? detail.userId
        : apiProfessionals.find((p) => p.id === id)?.userId;
    if (!userId) return;
    // `saved` holds userIds (seeded from favorites-list, which is keyed on
    // userId) — not `id` (the inviteId), which is a different id space.
    const wasSaved = saved.includes(userId);
    setSaved((s) =>
      wasSaved ? s.filter((x) => x !== userId) : [...s, userId],
    );
    ProfessionalsScreenService.toggleFavoriteProfessional(userId).then(
      (res) => {
        if (!res.success || !res.data?.status) {
          setSaved((s) =>
            wasSaved ? [...s, userId] : s.filter((x) => x !== userId),
          );
        }
      },
    );
  };

  // Client-side refinements only — the server already applied
  // category/budget/rating/experience. Free-text search has no server param
  // on this endpoint, and sort has none either, so both are applied here
  // over whatever page(s) are loaded.
  const list = useMemo(() => {
    let out = apiProfessionals.slice();
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      out = out.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.profession.toLowerCase().includes(q) ||
          p.tags.some((t) => t.toLowerCase().includes(q)),
      );
    }
    if (sort === "rating") out = [...out].sort((a, b) => b.rating - a.rating);
    if (sort === "experience")
      out = [...out].sort((a, b) => b.experience - a.experience);
    return out;
  }, [apiProfessionals, query, sort]);

  const activeCount =
    (appliedLocation ? 1 : 0) +
    (budget != null ? 1 : 0) +
    (rating != null ? 1 : 0) +
    (experience != null ? 1 : 0);
  const clearAll = () => {
    clearLocation();
    setBudget(null);
    setRating(null);
    setExperience(null);
  };

  const similarFor = (p: ProfessionalRecord) => {
    const sameCat = apiProfessionals.filter(
      (x) => x.id !== p.id && x.category === p.category,
    );
    const fallback = apiProfessionals.filter((x) => x.id !== p.id);
    return (sameCat.length >= 3 ? sameCat : fallback).slice(0, 3);
  };

  const hasMore = apiProfessionals.length < totalRows;

  // Shared between the desktop sidebar and the mobile filter sheet so the
  // two surfaces can't drift out of sync with each other.
  const filterFields = (
    <>
      <FilterGroup title="Budget (₹ / sqft)">
        {budgetBuckets.map((b, i) => (
          <RadioRow
            key={b.label}
            label={b.label}
            checked={budget === i}
            onChange={() => setBudget(budget === i ? null : i)}
          />
        ))}
      </FilterGroup>

      <FilterGroup title="Rating">
        {ratingBuckets.map((r) => (
          <RadioRow
            key={r.value}
            label={r.label}
            checked={rating === r.value}
            onChange={() => setRating(rating === r.value ? null : r.value)}
          />
        ))}
      </FilterGroup>

      <FilterGroup title="Experience" last>
        {experienceBuckets.map((e, i) => (
          <RadioRow
            key={e.label}
            label={e.label}
            checked={experience === i}
            onChange={() => setExperience(experience === i ? null : i)}
          />
        ))}
      </FilterGroup>
    </>
  );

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

      {detail ? (
        <ProfessionalDetail
          pro={detail}
          similar={similarFor(detail)}
          saved={saved}
          onSave={toggleSave}
          onBack={closeDetail}
          onOpen={openDetail}
        />
      ) : pendingSlug ? (
        <div
          style={{
            minHeight: "70vh",
            display: "grid",
            placeItems: "center",
            color: colors.muted,
            fontSize: fontSize.md,
          }}
        >
          Loading profile…
        </div>
      ) : (
        <>
          {/* compact hero + search */}
          <section style={{ ...wrap, paddingTop: spacing.xl }}>
            <div
              style={{
                position: "relative",
                borderRadius: radius.lg,
                overflow: "hidden",
                minHeight: "clamp(180px, 22vw, 260px)",
                display: "flex",
                alignItems: "flex-end",
                boxShadow: shadow.md,
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="https://images.unsplash.com/photo-1503387762-592deb58ef4e?auto=format&fit=crop&w=1600&q=80"
                alt=""
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                }}
              />
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  background: `linear-gradient(95deg, ${colors.primary} 0%, rgba(16,28,48,0.45) 55%, transparent 80%)`,
                }}
              />
              <div
                style={{
                  position: "relative",
                  // In normal flow so a wrapped heading grows the banner.
                  // Bottom padding clears the search card that overlaps the
                  // banner by 30px (same layout as MarketplaceScreen).
                  padding:
                    "40px clamp(22px, 3.5vw, 44px) clamp(48px, 3vw + 24px, 64px)",
                  color: colors.white,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: fontSize.sm,
                    color: "rgba(255,255,255,0.82)",
                  }}
                >
                  <span>Home</span>
                  <Icon name="arrow" size={13} />
                  <span style={{ color: colors.white }}>Professionals</span>
                </div>
                <h1
                  style={{
                    fontFamily: "var(--font-display)",
                    fontSize: "clamp(24px, 3.4vw, 40px)",
                    fontWeight: 600,
                    letterSpacing: "-0.03em",
                    marginTop: spacing.sm + 2,
                  }}
                >
                  Find a verified pro for your home
                </h1>
              </div>
            </div>

            {/* search bar */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: spacing.sm + 2,
                background: colors.card,
                border: `1px solid ${colors.line}`,
                borderRadius: radius.lg,
                padding: spacing.sm + 2,
                margin: "-30px auto 0",
                position: "relative",
                zIndex: 2,
                width: "calc(100% - 40px)",
                boxShadow: shadow.lg,
                flexWrap: "wrap",
              }}
            >
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 9,
                  height: 50,
                  border: `1.5px solid ${colors.line}`,
                  borderRadius: 12,
                  padding: "0 14px",
                  color: colors.muted,
                  flex: "1.4 1 220px",
                  minWidth: 220,
                }}
              >
                <Icon name="search" size={18} />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Interior designer, architect, contractor…"
                  style={{
                    border: "none",
                    outline: "none",
                    background: "none",
                    width: "100%",
                    fontSize: fontSize.base - 0.5,
                    color: colors.ink,
                  }}
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    aria-label="Clear search"
                    style={{
                      display: "flex",
                      flexShrink: 0,
                      color: colors.muted,
                    }}
                  >
                    <Icon name="close" size={14} />
                  </button>
                )}
              </label>
              <div
                ref={locationFieldRef}
                style={{ position: "relative", flexShrink: 0 }}
              >
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 9,
                    height: 50,
                    border: `1.5px solid ${locationError ? "#F5A0A0" : colors.line}`,
                    borderRadius: 12,
                    padding: "0 14px",
                    color: colors.muted,
                    background: locationError ? "#FFF6F6" : "transparent",
                    boxShadow: locationError
                      ? "0 0 0 4px rgba(220,38,38,0.07)"
                      : "none",
                    transition:
                      "border-color 0.2s ease, background 0.2s ease, box-shadow 0.2s ease",
                  }}
                >
                  <Icon
                    name="location"
                    size={18}
                    color={locationError ? "#DC2626" : undefined}
                  />
                  <input
                    ref={locationInputRef}
                    value={locationText}
                    onChange={(e) => onLocationInputChange(e.target.value)}
                    onFocus={() =>
                      suggestions.length > 0 && setShowSuggestions(true)
                    }
                    onPaste={() => {
                      // A pasted address/plus-code often gets ZERO_RESULTS
                      // from AutocompleteService even though the Geocoding
                      // API resolves it fine — skip predictions and geocode
                      // the pasted text directly.
                      pasteSkipRef.current = true;
                      requestAnimationFrame(() => {
                        geocodeQuery(locationInputRef.current?.value ?? "");
                      });
                    }}
                    {...locationNav.triggerProps}
                    onKeyDown={(e) => {
                      locationNav.onKeyDown(e);
                      if (e.defaultPrevented) return;
                      if (e.key === "Enter") {
                        e.preventDefault();
                        applyTypedLocation();
                      } else if (e.key === "Escape") {
                        setShowSuggestions(false);
                      }
                    }}
                    placeholder="Search city or locality"
                    autoComplete="off"
                    style={{
                      border: "none",
                      outline: "none",
                      background: "none",
                      fontSize: fontSize.base - 0.5,
                      color: colors.ink,
                      width: 140,
                    }}
                  />
                  {locationText ? (
                    <button
                      type="button"
                      onClick={clearLocation}
                      aria-label="Clear location"
                      style={{
                        display: "flex",
                        flexShrink: 0,
                        color: colors.muted,
                      }}
                    >
                      <Icon name="close" size={14} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={locateCurrentPosition}
                      disabled={locatingMe}
                      aria-label="Use my current location"
                      style={{
                        display: "flex",
                        flexShrink: 0,
                        color: colors.primary,
                        opacity: locatingMe ? 0.5 : 1,
                      }}
                    >
                      {locatingMe ? <span className="pf-spinner-dark" /> : <Icon name="compass" size={17} />}
                    </button>
                  )}
                </label>

                {locationError && !showSuggestions && (
                  <div
                    role="alert"
                    style={{
                      position: "absolute",
                      top: "calc(100% + 8px)",
                      left: 0,
                      minWidth: 260,
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 10,
                      padding: "12px 14px",
                      background: "linear-gradient(180deg, #FFF8F8, #FFFFFF)",
                      border: "1px solid #FBD5D5",
                      borderRadius: radius.md,
                      boxShadow:
                        "0 10px 24px rgba(220,38,38,0.12), 0 1px 2px rgba(220,38,38,0.06)",
                      zIndex: 20,
                      animation:
                        "warnBannerIn 0.22s cubic-bezier(0.16, 1, 0.3, 1) both",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        width: 26,
                        height: 26,
                        borderRadius: "50%",
                        background: "#FEE2E2",
                        flexShrink: 0,
                        marginTop: 1,
                      }}
                    >
                      <Icon name="alertTriangle" size={14} color="#DC2626" />
                    </div>
                    <div>
                      <p
                        style={{
                          margin: 0,
                          fontSize: fontSize.sm,
                          fontWeight: 600,
                          color: "#B91C1C",
                        }}
                      >
                        Location not found
                      </p>
                      <p
                        style={{
                          margin: "2px 0 0",
                          fontSize: fontSize.xs,
                          color: "#C0392B",
                          lineHeight: 1.4,
                        }}
                      >
                        We couldn&apos;t find that place. Try a city, locality,
                        or landmark near you.
                      </p>
                    </div>
                  </div>
                )}

                {showSuggestions && suggestions.length > 0 && (
                  <div
                    {...locationNav.listboxProps}
                    style={{
                      position: "absolute",
                      top: "calc(100% + 6px)",
                      left: 0,
                      right: 0,
                      minWidth: 280,
                      background: colors.card,
                      border: `1px solid ${colors.line}`,
                      borderRadius: radius.md,
                      boxShadow: shadow.lg,
                      zIndex: 20,
                      overflow: "hidden",
                      maxHeight: 280,
                      overflowY: "auto",
                    }}
                  >
                    {suggestions.map((s, i) => (
                      <button
                        key={s.place_id}
                        type="button"
                        {...locationNav.optionProps(i)}
                        role="option"
                        aria-selected={i === locationNav.activeIndex}
                        onClick={() => selectSuggestion(s)}
                        style={{
                          background:
                            i === locationNav.activeIndex
                              ? colors.primarySoft
                              : "transparent",
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          width: "100%",
                          padding: "11px 14px",
                          textAlign: "left",
                          fontSize: fontSize.sm + 0.5,
                          color: colors.ink2,
                          borderBottom:
                            i < suggestions.length - 1
                              ? `1px solid ${colors.line}`
                              : "none",
                        }}
                      >
                        <Icon name="location" size={16} color={colors.accent} />
                        <span
                          style={{
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {s.description}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* category pills */}
            <CategoryPillRow
              options={categoryOptions}
              selected={category}
              onSelect={setCategory}
            />
          </section>

          {/* listings */}
          <section style={{ ...wrap, paddingTop: spacing.xxl + 6 }}>
            <div
              className="grid grid-cols-1 lg:grid-cols-[262px_1fr]"
              style={{ gap: spacing.xxl, alignItems: "start" }}
            >
              {/* filter sidebar */}
              <aside
                className="hidden lg:block"
                style={{
                  position: "sticky",
                  top: 90,
                  background: colors.card,
                  border: `1px solid ${colors.line}`,
                  borderRadius: radius.md,
                  padding: `4px ${spacing.lg}px ${spacing.md}px`,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "14px 0 4px",
                  }}
                >
                  <span
                    style={{
                      fontSize: fontSize.sm,
                      fontWeight: 600,
                      color: colors.muted,
                    }}
                  >
                    {activeCount > 0
                      ? `${activeCount} active`
                      : "All professionals"}
                  </span>
                  {activeCount > 0 && (
                    <button
                      onClick={clearAll}
                      style={{
                        fontSize: fontSize.sm,
                        fontWeight: 600,
                        color: colors.accent,
                      }}
                    >
                      Clear all
                    </button>
                  )}
                </div>

                {filterFields}
              </aside>

              {/* results */}
              <main ref={resultsRef}>
                <div style={{ marginBottom: spacing.lg }}>
                  <h2
                    style={{
                      fontFamily: "var(--font-display)",
                      fontSize: "clamp(20px, 2.4vw, 28px)",
                      fontWeight: 600,
                    }}
                  >
                    {category === "all"
                      ? "Professionals"
                      : categoryOptions.find((c) => c.id === category)
                          ?.name}
                    {/* Only name a place once the user has actually applied
                        one — no implied default city. */}
                    {appliedLocation
                      ? ` in ${shortPlace(appliedLocation.address)}`
                      : ""}
                  </h2>
                  <p
                    style={{
                      color: colors.muted,
                      fontSize: fontSize.base,
                      marginTop: 5,
                    }}
                  >
                    {(() => {
                      const shown = pendingDisplayCount ?? totalRows;
                      return `${shown} ${shown === 1 ? "professional" : "professionals"} found · sorted by ${sort}`;
                    })()}
                  </p>
                </div>

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: spacing.lg,
                    gap: spacing.md,
                    flexWrap: "wrap",
                  }}
                >
                  <button
                    className="lg:hidden"
                    onClick={() => setShowMobileFilters(true)}
                    style={{
                      fontSize: fontSize.sm,
                      fontWeight: 600,
                      color: activeCount > 0 ? colors.primary : colors.muted,
                      border: `1px solid ${activeCount > 0 ? colors.primary : colors.line}`,
                      borderRadius: 10,
                      padding: "8px 12px",
                      background:
                        activeCount > 0 ? colors.primarySoft : colors.card,
                    }}
                  >
                    {/* the flex layout lives on this inner span, not the
                        button itself — an inline `display` on the button
                        would out-specificity `lg:hidden`'s display:none and
                        make it show up at desktop widths too */}
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <Icon name="filter" size={16} />
                      {activeCount > 0
                        ? `${activeCount} filters active`
                        : "All professionals"}
                    </span>
                  </button>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: spacing.md,
                      marginLeft: "auto",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        background: colors.card,
                        border: `1px solid ${colors.line}`,
                        borderRadius: 10,
                        padding: 3,
                      }}
                    >
                      {(["grid", "list"] as const).map((v) => (
                        <button
                          key={v}
                          onClick={() => setView(v)}
                          aria-label={v}
                          style={{
                            width: 34,
                            height: 30,
                            borderRadius: 7,
                            display: "grid",
                            placeItems: "center",
                            color: view === v ? colors.primary : colors.muted,
                            background:
                              view === v ? colors.primarySoft : "transparent",
                          }}
                        >
                          <Icon
                            name={v === "grid" ? "grid" : "menu"}
                            size={17}
                          />
                        </button>
                      ))}
                    </div>
                    <div
                      ref={sortFieldRef}
                      style={{ position: "relative", flexShrink: 0 }}
                    >
                      <button
                        type="button"
                        onClick={() => setShowSortMenu((v) => !v)}
                        aria-haspopup="listbox"
                        {...sortNav.triggerProps}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          fontSize: fontSize.sm,
                          color: colors.muted,
                          border: `1px solid ${showSortMenu ? colors.primary : colors.line}`,
                          borderRadius: 10,
                          padding: "9px 12px",
                          background: colors.card,
                          boxShadow: showSortMenu
                            ? `0 0 0 4px ${colors.primarySoft}`
                            : "none",
                          transition:
                            "border-color 0.2s ease, box-shadow 0.2s ease",
                        }}
                      >
                        Sort:{" "}
                        <span style={{ fontWeight: 600, color: colors.ink }}>
                          {SORT_OPTIONS.find((o) => o.value === sort)?.label}
                        </span>
                        <span
                          style={{
                            display: "flex",
                            transition: "transform 0.2s ease",
                            transform: showSortMenu ? "rotate(180deg)" : "none",
                          }}
                        >
                          <Icon name="chevronDown" size={14} />
                        </span>
                      </button>

                      {showSortMenu && (
                        <div
                          {...sortNav.listboxProps}
                          style={{
                            position: "absolute",
                            top: "calc(100% + 6px)",
                            right: 0,
                            minWidth: 200,
                            background: colors.card,
                            border: `1px solid ${colors.line}`,
                            borderRadius: radius.md,
                            boxShadow: shadow.lg,
                            zIndex: 20,
                            overflow: "hidden",
                            padding: 6,
                          }}
                        >
                          {SORT_OPTIONS.map((opt, i) => (
                            <SortMenuOption
                              key={opt.value}
                              {...sortNav.optionProps(i)}
                              active={sortNav.activeIndex === i}
                              label={opt.label}
                              selected={sort === opt.value}
                              onClick={() => {
                                setSort(opt.value);
                                setShowSortMenu(false);
                              }}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {activeCount > 0 && (
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: 8,
                      marginBottom: spacing.lg,
                    }}
                  >
                    {appliedLocation && (
                      <Chip
                        label={appliedLocation.address}
                        onRemove={clearLocation}
                      />
                    )}
                    {budget != null && (
                      <Chip
                        label={budgetBuckets[budget].label}
                        onRemove={() => setBudget(null)}
                      />
                    )}
                    {rating != null && (
                      <Chip
                        label={
                          ratingBuckets.find((r) => r.value === rating)!.label
                        }
                        onRemove={() => setRating(null)}
                      />
                    )}
                    {experience != null && (
                      <Chip
                        label={experienceBuckets[experience].label}
                        onRemove={() => setExperience(null)}
                      />
                    )}
                    <button
                      onClick={clearAll}
                      style={{
                        fontSize: fontSize.xs + 0.5,
                        fontWeight: 600,
                        color: colors.accent,
                        textDecoration: "underline",
                      }}
                    >
                      Clear all
                    </button>
                  </div>
                )}

                <div
                  ref={resultsListRef}
                  style={
                    filterLoading && resultsMinHeight != null
                      ? { minHeight: resultsMinHeight }
                      : undefined
                  }
                >
                {filterLoading ? (
                  <SkeletonGrid
                    count={6}
                    className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3"
                  />
                ) : list.length === 0 ? (
                  <div
                    style={{
                      textAlign: "center",
                      padding: "60px 20px",
                      border: `1px dashed ${colors.line}`,
                      borderRadius: radius.lg,
                      background: colors.card,
                    }}
                  >
                    <span
                      style={{
                        width: 60,
                        height: 60,
                        borderRadius: "50%",
                        background: colors.primarySoft,
                        color: colors.primary,
                        display: "grid",
                        placeItems: "center",
                        margin: "0 auto 16px",
                      }}
                    >
                      <Icon name="search" size={26} />
                    </span>
                    <h3 style={{ fontSize: fontSize.lg, marginBottom: 8 }}>
                      No professionals match your filters
                    </h3>
                    <p
                      style={{ color: colors.muted, marginBottom: spacing.lg }}
                    >
                      Try widening your budget or removing a filter.
                    </p>
                    <Button variant="outline" onClick={clearAll}>
                      Clear all filters
                    </Button>
                  </div>
                ) : view === "grid" ? (
                  <Reveal
                    stagger
                    className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3"
                    style={{ gap: spacing.xl }}
                  >
                    {list.map((p) => (
                      <ProCard
                        key={p.id}
                        pro={p}
                        saved={!!p.userId && saved.includes(p.userId)}
                        onSave={toggleSave}
                        onOpen={() => openDetail(p)}
                      />
                    ))}
                  </Reveal>
                ) : (
                  <Reveal
                    stagger
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: spacing.lg,
                    }}
                  >
                    {list.map((p) => (
                      <ProfessionalRow
                        key={p.id}
                        pro={p}
                        saved={!!p.userId && saved.includes(p.userId)}
                        onSave={toggleSave}
                        onOpen={() => openDetail(p)}
                      />
                    ))}
                  </Reveal>
                )}
                </div>

                {!filterLoading && hasMore && list.length > 0 && (
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "center",
                      marginTop: spacing.xxl,
                    }}
                  >
                    <Button variant="outline" size="lg" onClick={loadMore}>
                      {loading ? "Loading…" : "Show more professionals"}
                    </Button>
                  </div>
                )}
              </main>
            </div>
          </section>

          {showMobileFilters && (
            // The fixed-position flex layout lives on the inner div, not
            // here — an inline `display` on this element would
            // out-specificity `lg:hidden`'s display:none (see the filter
            // button above) and leave the sheet stuck open if the viewport
            // is ever resized past the desktop breakpoint.
            <div
              className="lg:hidden"
              role="dialog"
              aria-modal="true"
              aria-label="Filters"
            >
              <div
                style={{
                  position: "fixed",
                  inset: 0,
                  zIndex: 100,
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "flex-end",
                }}
              >
                <div
                  onClick={() => setShowMobileFilters(false)}
                  style={{
                    position: "absolute",
                    inset: 0,
                    background: "rgba(15, 23, 42, 0.45)",
                    touchAction: "none",
                  }}
                />
                <div
                  style={{
                    position: "relative",
                    background: colors.card,
                    borderTopLeftRadius: radius.lg,
                    borderTopRightRadius: radius.lg,
                    maxHeight: "85vh",
                    display: "flex",
                    flexDirection: "column",
                    boxShadow: "0 -10px 30px rgba(0,0,0,0.15)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: `${spacing.lg}px ${spacing.lg}px ${spacing.md}px`,
                      borderBottom: `1px solid ${colors.line}`,
                    }}
                  >
                    <span style={{ fontSize: fontSize.lg, fontWeight: 700 }}>
                      Filters
                    </span>
                    <button
                      onClick={() => setShowMobileFilters(false)}
                      aria-label="Close filters"
                      style={{ display: "flex", color: colors.muted }}
                    >
                      <Icon name="close" size={20} />
                    </button>
                  </div>

                  <div
                    style={{
                      overflowY: "auto",
                      overscrollBehavior: "contain",
                      padding: `0 ${spacing.lg}px`,
                      flex: 1,
                    }}
                  >
                    {filterFields}
                  </div>

                  <div
                    style={{
                      display: "flex",
                      gap: spacing.md,
                      padding: spacing.lg,
                      borderTop: `1px solid ${colors.line}`,
                    }}
                  >
                    <div style={{ flex: 1 }}>
                      <Button variant="outline" full onClick={clearAll}>
                        Clear all
                      </Button>
                    </div>
                    <div style={{ flex: 1 }}>
                      <Button full onClick={() => setShowMobileFilters(false)}>
                        Show {pendingDisplayCount ?? totalRows}{" "}
                        {(pendingDisplayCount ?? totalRows) === 1
                          ? "professional"
                          : "professionals"}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          <StoryBand
            image={unsplash("1618221195710-dd6b41faaea6", 1800)}
            eyebrow="Keep exploring"
            heading={
              <>
                Every professional has a story.
                <br />
                Scroll to find yours.
              </>
            }
            description="From first hello to final handover, HomeDot connects you with people who've done the work before — and can prove it."
            promiseHeading="Vetted experts. Verified work. Zero guesswork."
            promiseDescription="Every professional is manually checked for credentials and past work before they appear on HomeDot. You see genuine reviews from real projects — never paid placements."
            checklist={[
              "ID & license verified",
              "Past work reviewed by our team",
              "Ratings from real clients only",
            ]}
            stats={[
              { value: "180+", label: "Verified professionals ready to hire" },
              { value: "98%", label: "Pass ID & license checks" },
              { value: "24 hrs", label: "Average first response time" },
            ]}
            ctaLabel="Browse the Realty"
            onCta={() => router.push("/realty")}
          />
        </>
      )}

      {/* flush only when the StoryBand branch above actually rendered —
          the detail branch ends on light content, where the footer's
          default top margin is invisible against the same page
          background rather than a stray seam. */}
      <SiteFooter flush={!detail} />
    </div>
  );
}

// Horizontally scrolling category pills. Signals that the row scrolls (edge
// fades + arrow buttons that only show on the side with more content) and
// keeps the selected pill centered whenever the selection changes.
function CategoryPillRow({
  options,
  selected,
  onSelect,
}: {
  options: ServiceCategoryCard[];
  selected: string;
  onSelect: (id: string) => void;
}) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const centeredOnce = useRef(false);

  const updateEdges = () => {
    const el = scrollerRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  };

  useEffect(() => {
    updateEdges();
    const el = scrollerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(updateEdges);
    ro.observe(el);
    return () => ro.disconnect();
  }, [options]);

  // Centers the active pill inside the scroller only (scrollIntoView would
  // also scroll the page vertically). The first run is instant so a
  // "?category=" deep link doesn't animate on load.
  useEffect(() => {
    const el = scrollerRef.current;
    const active = el?.querySelector<HTMLElement>('[data-active="true"]');
    if (!el || !active) return;
    const s = el.getBoundingClientRect();
    const a = active.getBoundingClientRect();
    const left = el.scrollLeft + (a.left - s.left) - (s.width - a.width) / 2;
    el.scrollTo({
      left: Math.max(0, left),
      behavior: centeredOnce.current ? "smooth" : "auto",
    });
    centeredOnce.current = true;
  }, [selected]);

  const scrollByPage = (dir: -1 | 1) =>
    scrollerRef.current?.scrollBy({
      left: dir * scrollerRef.current.clientWidth * 0.6,
      behavior: "smooth",
    });

  const fade = `linear-gradient(to right, ${canScrollLeft ? "transparent 0, #000 44px" : "#000 0"}, ${canScrollRight ? "#000 calc(100% - 44px), transparent 100%" : "#000 100%"})`;

  return (
    <div style={{ position: "relative", marginTop: spacing.xl }}>
      <div
        ref={scrollerRef}
        onScroll={updateEdges}
        className="pill-scroller"
        style={{
          display: "flex",
          gap: 9,
          overflowX: "auto",
          paddingBottom: 2,
          maskImage: fade,
          WebkitMaskImage: fade,
        }}
      >
        <CategoryPill
          label="All"
          active={selected === "all"}
          onClick={() => onSelect("all")}
        />
        {options.map((c) => (
          <CategoryPill
            key={c.id}
            label={c.name}
            icon={c.icon}
            active={selected === c.id}
            onClick={() => onSelect(c.id)}
          />
        ))}
      </div>
      {canScrollLeft && (
        <PillScrollButton dir="left" onClick={() => scrollByPage(-1)} />
      )}
      {canScrollRight && (
        <PillScrollButton dir="right" onClick={() => scrollByPage(1)} />
      )}
    </div>
  );
}

function PillScrollButton({
  dir,
  onClick,
}: {
  dir: "left" | "right";
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={
        dir === "left" ? "Scroll categories left" : "Scroll categories right"
      }
      style={{
        position: "absolute",
        top: "50%",
        transform: "translateY(-50%)",
        [dir]: 0,
        width: 32,
        height: 32,
        borderRadius: radius.full,
        display: "grid",
        placeItems: "center",
        background: colors.card,
        color: colors.ink2,
        border: `1px solid ${colors.line}`,
        boxShadow: shadow.sm,
        zIndex: 1,
      }}
    >
      <Icon name={dir === "left" ? "arrowLeft" : "arrow"} size={15} />
    </button>
  );
}

function CategoryPill({
  label,
  icon,
  active,
  onClick,
}: {
  label: string;
  icon?: Parameters<typeof Icon>[0]["name"];
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      data-active={active}
      aria-pressed={active}
      style={{
        flexShrink: 0,
        display: "inline-flex",
        alignItems: "center",
        gap: 7,
        fontSize: fontSize.sm,
        fontWeight: 600,
        color: active ? colors.white : colors.ink2,
        background: active ? colors.primary : colors.card,
        border: `1px solid ${active ? colors.primary : colors.line}`,
        padding: "9px 16px",
        borderRadius: radius.full,
        boxShadow: shadow.sm,
      }}
    >
      {icon && <Icon name={icon} size={15} />}
      {label}
    </button>
  );
}

function FilterGroup({
  title,
  children,
  last,
}: {
  title: string;
  children: ReactNode;
  last?: boolean;
}) {
  return (
    <div
      style={{
        padding: "16px 0",
        borderBottom: last ? "none" : `1px solid ${colors.line}`,
      }}
    >
      <h4
        style={{
          fontSize: fontSize.sm + 0.5,
          fontWeight: 700,
          marginBottom: spacing.sm + 2,
        }}
      >
        {title}
      </h4>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: spacing.sm + 1,
        }}
      >
        {children}
      </div>
    </div>
  );
}

function RadioRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <label
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        fontSize: fontSize.base - 1,
        color: colors.ink2,
        cursor: "pointer",
      }}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={onChange}
        style={{ position: "absolute", opacity: 0, width: 0, height: 0 }}
      />
      <span
        style={{
          width: 19,
          height: 19,
          borderRadius: "50%",
          border: `${checked ? 5.5 : 1.5}px solid ${checked ? colors.primary : colors.line}`,
          flexShrink: 0,
        }}
      />
      {label}
    </label>
  );
}

// Mirrors MarketplaceScreen's TypeMenuOption — same row styling/hover, just
// without the property-count badge that screen's "All property types" menu
// needs and this one doesn't.
function SortMenuOption({
  label,
  selected,
  active = false,
  onClick,
  ...optionProps
}: {
  label: string;
  selected: boolean;
  /** Highlighted by keyboard navigation (or hover). */
  active?: boolean;
  onClick: () => void;
  id?: string;
  tabIndex?: number;
  onMouseEnter?: () => void;
}) {
  return (
    <button
      type="button"
      {...optionProps}
      role="option"
      aria-selected={selected}
      onClick={onClick}
      className="dropdown-option"
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        width: "100%",
        padding: "10px 10px",
        borderRadius: radius.sm,
        textAlign: "left",
        fontSize: fontSize.sm + 0.5,
        fontWeight: selected ? 600 : 500,
        color: selected ? colors.primary : colors.ink2,
        background: selected
          ? colors.primarySoft
          : active
            ? "#F5F5F7"
            : "transparent",
        // The selected row is already tinted — ring it so the keyboard
        // highlight stays visible when it lands there.
        boxShadow:
          active && selected ? `inset 0 0 0 1.5px ${colors.primary}` : "none",
      }}
    >
      <span
        style={{
          flex: 1,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
      >
        {label}
      </span>
      {selected && <Icon name="check" size={14} color={colors.primary} />}
    </button>
  );
}

function Chip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <button
      onClick={onRemove}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontSize: fontSize.xs + 0.5,
        fontWeight: 600,
        color: colors.ink2,
        background: colors.primarySoft,
        padding: "7px 12px",
        borderRadius: radius.full,
      }}
    >
      {label} <Icon name="close" size={13} />
    </button>
  );
}

function ProfessionalRow({
  pro,
  saved,
  onSave,
  onOpen,
}: {
  pro: Professional & {
    category: string;
    tags: string[];
    experience: number;
    projects: number;
  };
  saved: boolean;
  onSave: (id: string) => void;
  onOpen: () => void;
}) {
  return (
    <article
      onClick={onOpen}
      className="grid grid-cols-1 sm:grid-cols-[220px_1fr]"
      style={{
        background: colors.card,
        border: `1px solid ${colors.line}`,
        borderRadius: radius.lg,
        overflow: "hidden",
        cursor: "pointer",
        boxShadow: shadow.sm,
      }}
    >
      <div
        style={{
          position: "relative",
          minHeight: 180,
          background: colors.primarySoft,
        }}
      >
        {pro.cover && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={pro.cover}
            alt={pro.name}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        )}
        {pro.verified && (
          <span
            style={{
              position: "absolute",
              left: spacing.md,
              bottom: spacing.md,
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              fontSize: fontSize.xs,
              fontWeight: 700,
              color: colors.white,
              background: "rgba(16,28,48,0.72)",
              padding: "5px 11px",
              borderRadius: radius.full,
            }}
          >
            <Icon name="verified" size={13} filled color={colors.white} />
            Verified
          </span>
        )}
      </div>
      <div
        style={{
          padding: spacing.lg + 2,
          display: "flex",
          flexDirection: "column",
          gap: spacing.sm + 1,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            gap: spacing.md,
          }}
        >
          <div>
            <h3
              style={{
                fontSize: fontSize.lg - 1,
                fontWeight: 700,
                margin: "0 0 4px",
              }}
            >
              {pro.name}
            </h3>
            <p style={{ fontSize: fontSize.sm, color: colors.muted }}>
              {pro.profession} · {pro.location.split(",")[0]}
            </p>
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onSave(pro.id);
            }}
            aria-label="Save"
            style={{ color: saved ? "#E5484D" : colors.muted, flexShrink: 0 }}
          >
            <Icon name="heart" size={19} filled={saved} />
          </button>
        </div>
        <p
          style={{
            fontSize: fontSize.sm + 1,
            color: colors.ink2,
            lineHeight: 1.5,
          }}
        >
          {pro.tagline}
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
          {pro.tags.map((t) => (
            <span
              key={t}
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: colors.ink2,
                background: "#EFEFF2",
                padding: "5px 11px",
                borderRadius: radius.full,
              }}
            >
              {t}
            </span>
          ))}
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 13.5,
            marginTop: "auto",
            paddingTop: spacing.sm,
          }}
        >
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              fontWeight: 700,
            }}
          >
            <Icon name="star" size={14} filled color={colors.gold} />
            {pro.rating.toFixed(1)}
          </span>
          <span style={{ color: colors.line }}>·</span>
          <span style={{ color: colors.muted }}>{pro.experience} yrs</span>
          {pro.projects > 0 && (
            <>
              <span style={{ color: colors.line }}>·</span>
              <span style={{ color: colors.muted }}>
                {pro.projects} projects
              </span>
            </>
          )}
          <span
            style={{
              marginLeft: "auto",
              display: "flex",
              alignItems: "baseline",
              gap: 4,
            }}
          >
            <b style={{ fontSize: fontSize.lg - 1 }}>
              {pro.price === "₹0" ? "Free" : pro.price}
            </b>
            {pro.priceUnit && (
              <em
                style={{
                  fontStyle: "normal",
                  fontSize: fontSize.xs,
                  color: colors.muted,
                }}
              >
                / {pro.priceUnit}
              </em>
            )}
          </span>
        </div>
      </div>
    </article>
  );
}

// "Kakkanad, Kochi, Kerala 682030, India" → "Kakkanad". "Current location"
// and other single-part labels pass through unchanged.
function shortPlace(address: string): string {
  return address.split(",")[0].trim() || address;
}
