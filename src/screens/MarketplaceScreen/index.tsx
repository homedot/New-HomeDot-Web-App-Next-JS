"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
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
import PropertyCard from "@/components/PropertyCard";
import SiteNav from "@/components/SiteNav";
import SiteFooter from "@/components/SiteFooter";
import AmbientBackground from "@/components/AmbientBackground";
import ScrollProgress from "@/components/ScrollProgress";
import Reveal from "@/components/Reveal";
import LoginModal, { type LoginModalHandle } from "@/components/LoginModal";
import StoryBand from "@/components/StoryBand";
import PropertyDetail from "./PropertyDetail";
import MarketplaceScreenService, {
  toMarketplaceProperty,
  toMarketplacePropertyDetail,
  type PropertiesFilterPayload,
  type PropertyRecord,
  type PropertyTypeRecord,
} from "@/services/MarketplaceScreenService";
import { getAuthToken } from "@/utils/authStorage";
import {
  loadGoogleMapsScript,
  type GoogleMapsNamespace,
  type GoogleMapsAddressComponent,
  type GoogleMapsPlacePrediction,
} from "@/utils/loadGoogleMapsScript";
import {
  bedOptions,
  bathOptions,
  priceOptions,
  budgetRanges,
  rentPriceOptions,
  rentBudgetRanges,
  parsePrice,
  unsplash,
  DEV_TEST_PROPERTIES,
  type MarketplaceProperty,
} from "./data";
import type { MarketplaceInitialData } from "./getInitialData";

const wrap: CSSProperties = {
  maxWidth,
  margin: "0 auto",
  padding: `0 ${spacing.xl}px`,
};

// Mirrors homedot-mobile-app's location filter, which only reads the
// "locality" component out of a geocode/place result to drive `cities`.
function cityFromAddressComponents(
  components: GoogleMapsAddressComponent[] | undefined,
): string | null {
  return (
    components?.find((c) => c.types.includes("locality"))?.long_name ?? null
  );
}

// "Kakkanad, Kochi, Kerala 682030, India" → "Kakkanad", so the heading names
// the place that was searched rather than its parent city. Leading segments
// with digits (plus codes, house numbers) fall back to the city.
function shortLocationName(address: string, city: string | null): string {
  const first = address.split(",")[0].trim();
  if (first && !/\d/.test(first)) return first;
  return city || address;
}

// One chip per distinct place in the `nearby` list. The label is the first
// part of propertySubLocation without digits ("Padamughal, Kochi, Kerala,
// India" → "Padamughal"; "14/669, Recca Valley Rd, ..." → "Recca Valley Rd"),
// falling back to the city.
interface NearbyLocation {
  name: string;
  query: string;
  distanceKm: number | null;
  count: number;
}

// A picked address can start with the building or project name
// ("Abad Inspirations, Stadium Link Rd, Kaloor, ..."), see LocationMapPicker.
// That is not a place to search, so it is skipped when it is followed by a
// road or reads like a project name.
const ROAD_RE =
  /\b(rd|road|st|street|ln|lane|ave|avenue|hwy|highway|bypass|nh\s*\d*|marg|salai|path|junction|jn)\.?$/i;
const BUILDING_RE =
  /\b(apartments?|flats?|villas?|residency|residences?|heights|towers?|enclave|homes?|gardens?|court|plaza|complex|mall|arcade|inspirations?|meadows|greens|crest|nest|palace|mansion|block|wing|phase|building|bldg|chambers)\b/i;

function nearbyLocationParts(r: PropertyRecord): string[] {
  const source = (r.propertySubLocation || r.propertyLocation || "").trim();
  const parts = source
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  const first = parts.findIndex((x) => !/\d/.test(x));
  if (first < 0) return [];
  const next = parts[first + 1];
  const isBuilding =
    !!next &&
    !ROAD_RE.test(parts[first]) &&
    (ROAD_RE.test(next) || BUILDING_RE.test(parts[first]));
  return parts.slice(isBuilding ? first + 1 : first);
}

function nearbyLocationName(r: PropertyRecord): string {
  const part = nearbyLocationParts(r).find((x) => !/\d/.test(x));
  return part || r.propertyCity?.trim() || "";
}

// Address the chip searches: the same address without the building name, so
// the search lands on the area rather than one building.
function nearbyLocationQuery(r: PropertyRecord, name: string): string {
  const parts = nearbyLocationParts(r);
  const start = parts.indexOf(name);
  return start >= 0 ? parts.slice(start).join(", ") : name;
}

// Key that treats common spellings of the same place as one
// ("Trippunithura" / "Thrippunithura", "Kakkanad" / "Kakanad",
// "Edappally" / "Edapally"): drops the h in th/dh/kh/bh/gh/ch... pairs,
// merges oo→u, ee→i, w→v, and collapses doubled letters.
function placeKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z]/g, "")
    .replace(/([bcdgkpstj])h/g, "$1")
    .replace(/oo/g, "u")
    .replace(/ee/g, "i")
    .replace(/w/g, "v")
    .replace(/(.)\1+/g, "$1");
}

function groupNearbyLocations(
  records: PropertyRecord[],
  exclude: string,
): NearbyLocation[] {
  const byName = new Map<string, NearbyLocation>();
  for (const r of records) {
    const name = nearbyLocationName(r);
    if (!name) continue;
    const key = placeKey(name);
    if (!key || key === placeKey(exclude)) continue;
    const km = r.calcDistance != null ? r.calcDistance / 1000 : null;
    const existing = byName.get(key);
    if (existing) {
      existing.count += 1;
      if (km != null && (existing.distanceKm == null || km < existing.distanceKm))
        existing.distanceKm = km;
    } else {
      byName.set(key, {
        name,
        query: nearbyLocationQuery(r, name),
        distanceKm: km,
        count: 1,
      });
    }
  }
  return [...byName.values()].sort(
    (a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity),
  );
}

function formatDistance(km: number): string {
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
}

// Office space and plots have no bedroom/bathroom counts server-side, so
// those filters don't apply to them.
const PROPERTY_TYPES_WITHOUT_BED_BATH = new Set(["office-space", "plots"]);

function hidesBedBath(type: PropertyTypeRecord | null): boolean {
  if (!type) return false;
  if (
    type.propertyTypeSlug &&
    PROPERTY_TYPES_WITHOUT_BED_BATH.has(type.propertyTypeSlug)
  )
    return true;
  return /office|plot/i.test(type.propertyType);
}

const SORT_OPTIONS: {
  value: "recommended" | "low" | "high" | "area";
  label: string;
}[] = [
  { value: "recommended", label: "Recommended" },
  { value: "low", label: "Price: low to high" },
  { value: "high", label: "Price: high to low" },
  { value: "area", label: "Largest area" },
];

export default function MarketplaceScreen({
  initialData,
}: {
  initialData: MarketplaceInitialData;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const [purpose, setPurpose] = useState<"Buy" | "Rent">("Buy");
  // Rent prices are monthly rupee amounts, not lakhs/crores, so Rent gets its
  // own bucket list (mirrors homedot-mobile-app's rent min/max breakpoints).
  const activePriceOptions =
    purpose === "Rent" ? rentPriceOptions : priceOptions;
  const activeBudgetRanges =
    purpose === "Rent" ? rentBudgetRanges : budgetRanges;
  const [propertyTypeOptions, setPropertyTypeOptions] = useState<
    PropertyTypeRecord[]
  >(initialData.propertyTypeOptions);
  const [selectedPropertyType, setSelectedPropertyType] =
    useState<PropertyTypeRecord | null>(initialData.selectedPropertyType);
  // `locationText` is purely the input's display value (updates on every
  // keystroke); `appliedLocation` is what actually drives the API filter and
  // is only set when a Places suggestion is picked or "use my current
  // location" resolves — mirrors homedot-mobile-app's searchText/location split.
  const [locationText, setLocationText] = useState("");
  const [appliedLocation, setAppliedLocation] = useState<{
    address: string;
    city: string | null;
    latitude: number;
    longitude: number;
  } | null>(null);
  const [locatingMe, setLocatingMe] = useState(false);
  const [locationError, setLocationError] = useState(false);
  const [suggestions, setSuggestions] = useState<GoogleMapsPlacePrediction[]>(
    [],
  );
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [showTypeMenu, setShowTypeMenu] = useState(false);
  const [showSortMenu, setShowSortMenu] = useState(false);
  const [showMobileFilters, setShowMobileFilters] = useState(false);
  const locationInputRef = useRef<HTMLInputElement | null>(null);
  const locationFieldRef = useRef<HTMLDivElement | null>(null);
  const typeFieldRef = useRef<HTMLDivElement | null>(null);
  const sortFieldRef = useRef<HTMLDivElement | null>(null);
  const googleMapsRef = useRef<GoogleMapsNamespace | null>(null);
  const resultsRef = useRef<HTMLElement | null>(null);
  // The listing area (cards / empty state / load more). Its last rendered
  // height is tracked so a filter change can hold it there until the new
  // page arrives — see the layout effect next to the listing fetch.
  const resultsListRef = useRef<HTMLDivElement | null>(null);
  const lastResultsListHeight = useRef(0);
  const [resultsMinHeight, setResultsMinHeight] = useState<number | null>(
    null,
  );
  const suggestTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Set by onPaste so the next onChange (fired by the paste itself) skips
  // the AutocompleteService predictions lookup — see geocodeQuery below.
  const pasteSkipRef = useRef(false);
  const [beds, setBeds] = useState("");
  const [baths, setBaths] = useState("");
  const [budget, setBudget] = useState("");
  const [sort, setSort] = useState<"recommended" | "low" | "high" | "area">(
    "recommended",
  );
  const [view, setView] = useState<"grid" | "list">("grid");
  const [saved, setSaved] = useState<string[]>([]);
  const loginModalRef = useRef<LoginModalHandle>(null);
  const [detail, setDetail] = useState<MarketplaceProperty | null>(
    initialData.detail,
  );
  const [detailSimilar, setDetailSimilar] = useState<
    MarketplaceProperty[] | null
  >(initialData.detailSimilar);
  const detailRequestId = useRef(0);

  const [apiProperties, setApiProperties] = useState<MarketplaceProperty[]>(
    initialData.apiProperties,
  );
  const [page, setPage] = useState(initialData.page);
  const [totalPages, setTotalPages] = useState(initialData.totalPages);
  // Total matches for the current search across every page (the API's
  // totalCount.total_rows), so the heading shows the full count straight
  // away instead of only the 12-per-page results loaded so far.
  const [totalCount, setTotalCount] = useState(initialData.totalCount);
  const [loading, setLoading] = useState(false);
  // The response's `nearby` list for the current location search (empty
  // when no location is applied).
  const [nearbyRecords, setNearbyRecords] = useState<PropertyRecord[]>([]);

  const propertyTypeIdsRef = useRef<string[]>(
    initialData.propertyTypeOptions.map((t) => t._id),
  );

  // The property-types endpoint above returns one fixed, purpose-agnostic
  // count per type (confirmed against the live API — identical response
  // regardless of any purpose/type query param), so it never reflected Buy
  // vs Rent and looked "stuck" when switching tabs. Re-derive each type's
  // count from the same properties-filter endpoint the listing grid itself
  // uses, scoped to that type + the active purpose, which *does* differ
  // between Buy and Rent. Skips its very first run — page.tsx already fetched
  // these exact "Buy" counts server-side (see getInitialData.ts) and seeded
  // propertyTypeOptions from them, so firing again here on mount would just
  // repeat the same requests from the browser.
  const skippedInitialTypeCounts = useRef(false);
  useEffect(() => {
    if (!skippedInitialTypeCounts.current) {
      skippedInitialTypeCounts.current = true;
      return;
    }
    if (propertyTypeIdsRef.current.length === 0) return;
    let cancelled = false;
    const neutralFilters: PropertiesFilterPayload = {
      min: null,
      max: null,
      address: null,
      latitude: null,
      longitude: null,
      featured: false,
      bedrooms: null,
      bathrooms: null,
      cities: null,
      propertyType: null,
    };
    Promise.all(
      propertyTypeIdsRef.current.map((id) =>
        MarketplaceScreenService.getPropertiesFilter(
          1,
          { ...neutralFilters, propertyType: id },
          purpose,
        ).then(
          (res) =>
            [
              id,
              res.success && res.data?.status
                ? (res.data.data[0]?.totalCount?.total_rows ?? 0)
                : null,
            ] as const,
        ),
      ),
    ).then((results) => {
      if (cancelled) return;
      const counts = new Map(results);
      setPropertyTypeOptions((prev) =>
        prev.map((t) => {
          const count = counts.get(t._id);
          return count == null ? t : { ...t, propertyCount: count };
        }),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [purpose, propertyTypeOptions.length]);

  // Seeds the saved/favorited set from the backend on load, for signed-in
  // users, so the heart state persists across sessions instead of resetting
  // on every page load (guests have nothing to seed — toggleSave prompts
  // login before ever calling the favorite API for them).
  useEffect(() => {
    if (!getAuthToken()) return;
    // Buy and Rent favorites are separate endpoints server-side — fetch
    // both so a heart shows filled regardless of which tab is active.
    Promise.all([
      MarketplaceScreenService.getFavoriteProperties("Buy"),
      MarketplaceScreenService.getFavoriteProperties("Rent"),
    ]).then(([buyRes, rentRes]) => {
      const ids = [
        ...(buyRes.success && buyRes.data?.status
          ? (buyRes.data.data ?? [])
          : []),
        ...(rentRes.success && rentRes.data?.status
          ? (rentRes.data.data ?? [])
          : []),
      ].map((r) => r._id);
      setSaved(ids);
    });
  }, []);

  // Loads the Maps JS SDK for the hero location input, matching
  // homedot-mobile-app's location search (search box + "use my current
  // location"). Predictions are fetched via AutocompleteService and
  // rendered in our own dropdown below the input (same as
  // ProfessionalsScreen) rather than Google's native "pac-container"
  // widget, which can't be restyled to match the rest of this screen.
  useEffect(() => {
    let cancelled = false;
    loadGoogleMapsScript()
      .then((google) => {
        if (!cancelled) googleMapsRef.current = google;
      })
      .catch(() => {
        // Silently degrade to a plain text field — listings still load
        // without location search if Maps fails to load.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!showSuggestions) return;
    const onDocClick = (e: MouseEvent) => {
      if (!locationFieldRef.current?.contains(e.target as Node))
        setShowSuggestions(false);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [showSuggestions]);

  useEffect(() => {
    if (!showTypeMenu) return;
    const onDocClick = (e: MouseEvent) => {
      if (!typeFieldRef.current?.contains(e.target as Node))
        setShowTypeMenu(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowTypeMenu(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [showTypeMenu]);

  // Mirrors the property-type menu's close behavior above.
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
  // our own dropdown below the input — mirrors ProfessionalsScreen's
  // AutocompleteService-backed location search.
  const onLocationInputChange = (value: string) => {
    setLocationText(value);
    setAppliedLocation(null);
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
            setLocationError(status === "ZERO_RESULTS");
          }
        },
      );
    }, 300);
  };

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
            city: cityFromAddressComponents(results[0].address_components),
            latitude: results[0].geometry.location.lat(),
            longitude: results[0].geometry.location.lng(),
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
        const google = googleMapsRef.current;
        if (!google) {
          setLocatingMe(false);
          return;
        }
        new google.maps.Geocoder().geocode(
          { location: { lat: coords.latitude, lng: coords.longitude } },
          (results, status) => {
            setLocatingMe(false);
            if (status === "OK" && results?.[0]) {
              setLocationText(results[0].formatted_address);
              setAppliedLocation({
                address: results[0].formatted_address,
                city: cityFromAddressComponents(results[0].address_components),
                latitude: coords.latitude,
                longitude: coords.longitude,
              });
            }
          },
        );
      },
      () => setLocatingMe(false),
    );
  };

  // Follows the applied filter, not the input's text, so it doesn't change on
  // every keystroke. Empty until a location is searched (and again once it
  // is cleared or retyped), since results aren't limited to any place then.
  const headingLocation = appliedLocation
    ? shortLocationName(appliedLocation.address, appliedLocation.city)
    : "";

  const nearbyLocations = useMemo(
    () => (appliedLocation ? groupNearbyLocations(nearbyRecords, headingLocation) : []),
    [nearbyRecords, appliedLocation, headingLocation],
  );

  // Skip any nearby listing already shown in the main results.
  const nearbyProperties = useMemo(() => {
    if (!appliedLocation) return [];
    const shown = new Set(apiProperties.map((p) => p.id));
    return nearbyRecords
      .filter((r) => !shown.has(r._id))
      .map((r) => toMarketplaceProperty(r, purpose));
  }, [nearbyRecords, appliedLocation, apiProperties, purpose]);

  const clearLocation = () => {
    setLocationText("");
    setAppliedLocation(null);
    setSuggestions([]);
    setShowSuggestions(false);
    setLocationError(false);
  };

  // Full Geocoding API lookup — resolves addresses (incl. plus codes) that
  // the AutocompleteService predictions endpoint often misses.
  const geocodeQuery = (query: string) => {
    const trimmed = query.trim();
    if (!trimmed) {
      clearLocation();
      return;
    }
    const google = googleMapsRef.current;
    if (!google) return;
    new google.maps.Geocoder().geocode(
      { address: trimmed },
      (results, status) => {
        if (status === "OK" && results?.[0]) {
          setLocationError(false);
          setLocationText(results[0].formatted_address);
          setAppliedLocation({
            address: results[0].formatted_address,
            city: cityFromAddressComponents(results[0].address_components),
            latitude: results[0].geometry.location.lat(),
            longitude: results[0].geometry.location.lng(),
          });
        } else {
          setLocationError(true);
        }
      },
    );
  };

  // Enter/Search picks the top suggestion if the dropdown is open;
  // otherwise geocodes whatever's typed as a fallback so search still
  // works if the user never triggered (or dismissed) the dropdown.
  const applyTypedLocation = () => {
    if (showSuggestions && suggestions[0]) {
      selectSuggestion(suggestions[0]);
      return;
    }
    const query = locationText.trim();
    if (!query) {
      clearLocation();
      return;
    }
    if (appliedLocation?.address === query) return;
    geocodeQuery(query);
  };

  // Sets the property type and clears Bedrooms/Bathrooms whenever the new
  // type hides them (office space, plots) — otherwise a stale "3 BHK"
  // selection silently zeroes out every result for a type that has no beds.
  const selectPropertyType = (next: PropertyTypeRecord | null) => {
    setSelectedPropertyType(next);
    if (hidesBedBath(next)) {
      setBeds("");
      setBaths("");
    }
  };

  // Keyboard (ArrowUp/ArrowDown/Enter/Escape) navigation for the dropdowns.
  const locationNav = useListboxNav({
    items: suggestions,
    open: showSuggestions,
    setOpen: setShowSuggestions,
    onSelect: (i) => selectSuggestion(suggestions[i]),
    mode: "combobox",
  });

  // "All property types" (null) first, then each type — same order as rendered.
  const typeMenuItems = useMemo(
    () => [null, ...propertyTypeOptions],
    [propertyTypeOptions],
  );
  const typeNav = useListboxNav({
    items: typeMenuItems,
    open: showTypeMenu,
    setOpen: setShowTypeMenu,
    onSelect: (i) => {
      selectPropertyType(typeMenuItems[i]);
      setShowTypeMenu(false);
    },
    initialIndex: selectedPropertyType
      ? typeMenuItems.findIndex((t) => t?._id === selectedPropertyType._id)
      : 0,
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

  // "5+" has no exact BHK value server-side — the real API's enum tops out
  // at 4_PLUS_BHK (matches the mobile app's filter payload).
  const filterPayload = useMemo((): PropertiesFilterPayload => {
    const range = budget ? activeBudgetRanges[budget] : undefined;
    const max = range?.[1];
    return {
      min: range?.[0] ?? null,
      max: max === undefined || max === Infinity ? null : max,
      address: null,
      latitude: appliedLocation ? appliedLocation.latitude : null,
      longitude: appliedLocation ? appliedLocation.longitude : null,
      featured: false,
      bedrooms: beds ? (beds === "5+" ? "4_PLUS_BHK" : `${beds}_BHK`) : null,
      bathrooms: baths ? parseInt(baths, 10) : null,
      cities: null,
      propertyType: selectedPropertyType?._id ?? null,
    };
  }, [
    budget,
    activeBudgetRanges,
    beds,
    baths,
    selectedPropertyType,
    appliedLocation,
  ]);

  // Skips its very first run — page.tsx already fetched this exact
  // default-filter first page server-side (see getInitialData.ts) and seeded
  // apiProperties/page/totalPages from it, so firing again here on mount
  // would just repeat the same request from the browser.
  const skippedInitialListingFetch = useRef(false);
  useEffect(() => {
    if (!skippedInitialListingFetch.current) {
      skippedInitialListingFetch.current = true;
      return;
    }
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      const res = await MarketplaceScreenService.getPropertiesFilter(
        1,
        filterPayload,
        purpose,
      );
      if (cancelled) return;
      setLoading(false);
      setResultsMinHeight(null);
      // An empty `data` array (no page entry at all) means zero matches for
      // this search — must still clear stale results from a previous search,
      // not just leave them on screen.
      if (res.success && res.data?.status) {
        const result = res.data.data[0];
        setApiProperties(
          result
            ? result.data.map((r) => toMarketplaceProperty(r, purpose))
            : [],
        );
        setPage(result?.currentPage ?? 1);
        setTotalPages(result?.totalPages ?? 1);
        setTotalCount(
          result?.totalCount?.total_rows ?? result?.data.length ?? 0,
        );
        setNearbyRecords(
          filterPayload.latitude != null ? (res.data.nearby ?? []) : [],
        );
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [filterPayload, purpose]);

  // Records the listing's height after every resize. ResizeObserver
  // callbacks run after layout effects, so when a filter changes, the
  // layout effect below still sees the height from *before* the change.
  useEffect(() => {
    const el = resultsListRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      lastResultsListHeight.current = el.offsetHeight;
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // `list` is filtered client-side the moment a filter changes, so the grid
  // shrinks in the same render — before the server's new page arrives. That
  // collapsed the page, the browser clamped the scroll position (the window
  // jumped), and the smooth scroll below then dragged it back. Pin the
  // listing to its previous height before the browser lays out the shorter
  // list; the listing fetch clears the pin once results land.
  const skippedInitialResultsPin = useRef(false);
  useLayoutEffect(() => {
    if (!skippedInitialResultsPin.current) {
      skippedInitialResultsPin.current = true;
      return;
    }
    if (lastResultsListHeight.current > 0) {
      setResultsMinHeight(lastResultsListHeight.current);
    }
  }, [filterPayload, purpose]);

  // Brings the results heading back into view after a filter change — but
  // only when the visitor has scrolled down past it (changing a filter from
  // the hero shouldn't yank the page down), and offset so it lands below
  // the fixed nav rather than underneath it.
  const scrollToResultsTop = useCallback(() => {
    const el = resultsRef.current;
    if (!el) return;
    const top =
      el.getBoundingClientRect().top + window.scrollY + spacing.xxl + 6 - 100;
    if (window.scrollY > top) {
      window.scrollTo({ top: Math.max(top, 0), behavior: "smooth" });
    }
  }, []);

  const skippedInitialScrollToResults = useRef(false);
  const filterSheetOpenRef = useRef(false);
  const scrollOnSheetCloseRef = useRef(false);
  useEffect(() => {
    if (!skippedInitialScrollToResults.current) {
      skippedInitialScrollToResults.current = true;
      return;
    }
    // While the mobile sheet is open the page behind it must stay still, so
    // the scroll waits until the sheet closes.
    if (filterSheetOpenRef.current) scrollOnSheetCloseRef.current = true;
    else scrollToResultsTop();
  }, [filterPayload, purpose, scrollToResultsTop]);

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

  const loadMore = async () => {
    if (loading || page >= totalPages) return;
    setLoading(true);
    const res = await MarketplaceScreenService.getPropertiesFilter(
      page + 1,
      filterPayload,
      purpose,
    );
    setLoading(false);
    const result = res.data?.data?.[0];
    if (res.success && res.data?.status && result) {
      setApiProperties((prev) => [
        ...prev,
        ...result.data.map((r) => toMarketplaceProperty(r, purpose)),
      ]);
      setPage(result.currentPage);
      setTotalPages(result.totalPages);
      if (result.totalCount?.total_rows != null)
        setTotalCount(result.totalCount.total_rows);
    }
  };

  // Resolves which purpose (Buy/Rent) a property belongs to for the
  // favorite API call — checks wherever that property might currently be
  // visible (open detail view, its similar-properties list, the loaded
  // grid) and falls back to the active Buy/Rent tab.
  const purposeForId = (id: string): "Buy" | "Rent" => {
    if (detail?.id === id) return detail.purpose;
    const fromDetailSimilar = detailSimilar?.find((p) => p.id === id);
    if (fromDetailSimilar) return fromDetailSimilar.purpose;
    const fromList = apiProperties.find((p) => p.id === id);
    if (fromList) return fromList.purpose;
    const fromNearby = nearbyProperties.find((p) => p.id === id);
    if (fromNearby) return fromNearby.purpose;
    return purpose;
  };

  // Mirrors homedot-mobile-app's add_Fav_Sell: a single endpoint toggles
  // favorite/unfavorite for a property, so the UI just flips its local
  // state optimistically, fires the call, and reverts on failure. Guests
  // are prompted to log in rather than silently no-op-ing — favoriting
  // requires an auth token server-side.
  const toggleSave = (id: string) => {
    if (!getAuthToken()) {
      loginModalRef.current?.open();
      return;
    }
    const wasSaved = saved.includes(id);
    setSaved((s) => (wasSaved ? s.filter((x) => x !== id) : [...s, id]));
    MarketplaceScreenService.toggleFavoriteProperty(id, purposeForId(id)).then(
      (res) => {
        if (!res.success || !res.data?.status) {
          setSaved((s) => (wasSaved ? [...s, id] : s.filter((x) => x !== id)));
        }
      },
    );
  };

  const list = useMemo(() => {
    // Dev builds only: test listings (consultant "Surabhi") first in Buy
    // results, for checking the consultant section (see data.ts).
    const source =
      process.env.NODE_ENV !== "production"
        ? [...DEV_TEST_PROPERTIES, ...apiProperties]
        : apiProperties;
    let out = source.filter((p) => p.purpose === purpose);
    // propertyType is applied server-side via filterPayload. It isn't
    // re-checked here because rent listings don't come back with a
    // `propertyType` field (only sale ones do), so re-matching on it would
    // wrongly drop every rent result whenever a property type is selected.
    if (beds)
      out = out.filter((p) =>
        beds === "5+" ? p.beds >= 5 : p.beds === parseInt(beds),
      );
    if (baths) out = out.filter((p) => p.baths >= parseInt(baths));
    if (budget && activeBudgetRanges[budget]) {
      const [lo, hi] = activeBudgetRanges[budget];
      out = out.filter((p) => {
        const v = parsePrice(p.price);
        return v >= lo && v < hi;
      });
    }
    if (sort === "low")
      out = [...out].sort((a, b) => parsePrice(a.price) - parsePrice(b.price));
    if (sort === "high")
      out = [...out].sort((a, b) => parsePrice(b.price) - parsePrice(a.price));
    if (sort === "area") out = [...out].sort((a, b) => b.area - a.area);
    return out;
  }, [apiProperties, purpose, beds, baths, budget, activeBudgetRanges, sort]);

  const activeCount =
    (selectedPropertyType ? 1 : 0) +
    (appliedLocation ? 1 : 0) +
    (beds ? 1 : 0) +
    (baths ? 1 : 0) +
    (budget ? 1 : 0);
  const clearAll = () => {
    setSelectedPropertyType(null);
    clearLocation();
    setBeds("");
    setBaths("");
    setBudget("");
  };

  // Keeps the URL in sync with whichever property is open (or closed) —
  // this is what lets the Share button on the detail screen copy a link
  // that reopens the same property when pasted elsewhere. Only the
  // "property" param changes; any other query params (e.g. ?propertyType=)
  // are preserved. `scroll: false` since we already handle scroll ourselves.
  const setPropertyQueryParam = (slug: string | null) => {
    const params = new URLSearchParams(searchParams.toString());
    if (slug) params.set("property", slug);
    else params.delete("property");
    const qs = params.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const openDetail = (p: MarketplaceProperty) => {
    setDetail(p);
    setDetailSimilar(null);
    window.scrollTo(0, 0);

    const slug = p.propertySlug;
    if (!slug) return;
    setPropertyQueryParam(slug);
    const requestId = ++detailRequestId.current;
    MarketplaceScreenService.getPropertyBySlug(slug, p.purpose).then((res) => {
      if (detailRequestId.current !== requestId) return; // superseded by a newer click
      const entry = res.data?.data?.[0];
      const record = entry?.propertyDetails?.[0];
      if (record) setDetail(toMarketplacePropertyDetail(record, p.purpose));
      if (entry?.similarProperties?.length) {
        setDetailSimilar(
          entry.similarProperties.map((r) =>
            toMarketplaceProperty(r, p.purpose),
          ),
        );
      }
    });
  };

  // Real browser-history back rather than clearing the "property" query
  // param in place — the latter always landed on this screen's own listing,
  // even when the detail was reached via a `router.push` from somewhere
  // else entirely (e.g. FavoritesScreen), which should return there instead.
  // router.push'ing the detail's URL (openDetail/the shared-link effect
  // below) put it on top of wherever the user actually came from, so
  // history.back() naturally resolves to the right place either way.
  const closeDetail = () => {
    setDetail(null);
    setDetailSimilar(null);
    window.scrollTo(0, 0);
    router.back();
  };

  // The open detail lives in local state, so it has to follow the URL: the
  // header's "Realty" link (or the browser's back button) lands on plain
  // /realty, which is the same route — Next.js keeps this screen mounted and
  // `detail` would otherwise stay open. Once the "?property=" param is gone,
  // drop back to the list and discard any detail fetch still in flight.
  // The reverse also holds: browser back/forward onto a "?property=" URL
  // with nothing open (or another property open) loads that property, trying
  // the sale route first and then rent, like getInitialData does.
  const propertyParam = searchParams.get("property");
  const openSlug = detail?.propertySlug ?? null;
  const openSlugRef = useRef(openSlug);
  // Declared before the effect below so it's current when that one runs.
  useEffect(() => {
    openSlugRef.current = openSlug;
  }, [openSlug]);
  useEffect(() => {
    if (!propertyParam) {
      detailRequestId.current++;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDetail(null);
      setDetailSimilar(null);
      return;
    }
    if (openSlugRef.current === propertyParam) return;
    const requestId = ++detailRequestId.current;
    (async () => {
      for (const purpose of ["Buy", "Rent"] as const) {
        const res = await MarketplaceScreenService.getPropertyBySlug(
          propertyParam,
          purpose,
        );
        if (detailRequestId.current !== requestId) return;
        const entry = res.data?.data?.[0];
        const record = entry?.propertyDetails?.[0];
        if (!record) continue;
        setDetail(toMarketplacePropertyDetail(record, purpose));
        setDetailSimilar(
          entry?.similarProperties?.length
            ? entry.similarProperties.map((r) =>
                toMarketplaceProperty(r, purpose),
              )
            : null,
        );
        window.scrollTo(0, 0);
        return;
      }
    })();
  }, [propertyParam]);

  // A shared "?property=<slug>" link is resolved server-side now (see
  // getInitialData.ts), which already seeds `detail`/`detailSimilar` above —
  // no client-side resolution effect needed for it.

  const similar = useMemo(() => {
    if (!detail) return [];
    if (detailSimilar)
      return detailSimilar.filter((p) => p.id !== detail.id).slice(0, 3);
    const sameCat = apiProperties.filter(
      (p) => p.id !== detail.id && p.category === detail.category,
    );
    const fallback = apiProperties.filter((p) => p.id !== detail.id);
    return (sameCat.length >= 3 ? sameCat : fallback).slice(0, 3);
  }, [detail, detailSimilar, apiProperties]);

  // Shared between the desktop sidebar and the mobile filter sheet so the
  // two surfaces can't drift out of sync with each other.
  const filterFields = (
    <>
      <FilterGroup title="Property type">
        {propertyTypeOptions.map((t) => (
          <RadioRow
            key={t._id}
            label={
              t.propertyCount != null
                ? `${t.propertyType} (${t.propertyCount})`
                : t.propertyType
            }
            checked={selectedPropertyType?._id === t._id}
            onChange={() =>
              selectPropertyType(selectedPropertyType?._id === t._id ? null : t)
            }
          />
        ))}
      </FilterGroup>

      <FilterGroup title="Budget" last={hidesBedBath(selectedPropertyType)}>
        {activePriceOptions.map((b) => (
          <RadioRow
            key={b}
            label={b}
            checked={budget === b}
            onChange={() => setBudget(budget === b ? "" : b)}
          />
        ))}
      </FilterGroup>

      {!hidesBedBath(selectedPropertyType) && (
        <>
          <FilterGroup title="Bedrooms">
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {bedOptions.map((b) => (
                <SegPill
                  key={b}
                  label={`${b} BHK`}
                  active={beds === b}
                  onClick={() => setBeds(beds === b ? "" : b)}
                />
              ))}
            </div>
          </FilterGroup>

          <FilterGroup title="Bathrooms" last>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {bathOptions.map((b) => (
                <SegPill
                  key={b}
                  label={`${b}+`}
                  active={baths === b}
                  onClick={() => setBaths(baths === b ? "" : b)}
                />
              ))}
            </div>
          </FilterGroup>
        </>
      )}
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
        <PropertyDetail
          prop={detail}
          similar={similar}
          saved={saved}
          onSave={toggleSave}
          onBack={closeDetail}
          onOpen={openDetail}
        />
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
                src="https://images.unsplash.com/photo-1564013799919-ab600027ffc6?auto=format&fit=crop&w=1600&q=80"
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
                  // Text sits in normal flow (not pinned to the bottom edge) so a
                  // wrapped heading grows the banner instead of being pushed
                  // against its top edge. Bottom padding clears the search card
                  // that overlaps the banner by 30px.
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
                  <span style={{ color: colors.white }}>Realty</span>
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
                  Find an exclusive property for you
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
              <div
                style={{
                  display: "flex",
                  background: "#EFEFF2",
                  borderRadius: 12,
                  padding: 4,
                  flexShrink: 0,
                }}
              >
                {(["Buy", "Rent"] as const).map((o) => (
                  <button
                    key={o}
                    onClick={() => {
                      setPurpose(o);
                      setBudget("");
                    }}
                    style={{
                      fontSize: fontSize.sm + 0.5,
                      fontWeight: 600,
                      padding: "9px 15px",
                      borderRadius: 9,
                      color: purpose === o ? colors.primary : colors.muted,
                      background: purpose === o ? colors.white : "transparent",
                      boxShadow: purpose === o ? shadow.sm : "none",
                    }}
                  >
                    {o}
                  </button>
                ))}
              </div>
              <div
                ref={locationFieldRef}
                style={{
                  position: "relative",
                  flex: "1.4 1 200px",
                  minWidth: 200,
                }}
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
                    placeholder="Search city, locality or project"
                    autoComplete="off"
                    style={{
                      border: "none",
                      outline: "none",
                      background: "none",
                      width: "100%",
                      fontSize: fontSize.base - 0.5,
                      color: colors.ink,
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
                      right: 0,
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
              <div
                ref={typeFieldRef}
                style={{ position: "relative", flexShrink: 0 }}
              >
                <button
                  type="button"
                  onClick={() => setShowTypeMenu((v) => !v)}
                  aria-haspopup="listbox"
                  {...typeNav.triggerProps}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 9,
                    height: 50,
                    minWidth: 190,
                    border: `1.5px solid ${showTypeMenu ? colors.primary : colors.line}`,
                    borderRadius: 12,
                    padding: "0 12px 0 14px",
                    background: colors.card,
                    boxShadow: showTypeMenu
                      ? `0 0 0 4px ${colors.primarySoft}`
                      : "none",
                    transition: "border-color 0.2s ease, box-shadow 0.2s ease",
                  }}
                >
                  <Icon name="house" size={18} color={colors.muted} />
                  <span
                    style={{
                      flex: 1,
                      textAlign: "left",
                      fontSize: fontSize.base - 0.5,
                      fontWeight: selectedPropertyType ? 600 : 400,
                      color: selectedPropertyType ? colors.ink : colors.muted,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {selectedPropertyType?.propertyType ?? "All property types"}
                  </span>
                  <span
                    style={{
                      display: "flex",
                      flexShrink: 0,
                      transition: "transform 0.2s ease",
                      transform: showTypeMenu ? "rotate(180deg)" : "none",
                    }}
                  >
                    <Icon name="chevronDown" size={16} color={colors.muted} />
                  </span>
                </button>

                {showTypeMenu && (
                  <div
                    {...typeNav.listboxProps}
                    style={{
                      position: "absolute",
                      top: "calc(100% + 6px)",
                      left: 0,
                      minWidth: 240,
                      background: colors.card,
                      border: `1px solid ${colors.line}`,
                      borderRadius: radius.md,
                      boxShadow: shadow.lg,
                      zIndex: 20,
                      overflow: "hidden",
                      maxHeight: 320,
                      overflowY: "auto",
                      padding: 6,
                    }}
                  >
                    <TypeMenuOption
                      {...typeNav.optionProps(0)}
                      active={typeNav.activeIndex === 0}
                      label="All property types"
                      selected={!selectedPropertyType}
                      onClick={() => {
                        selectPropertyType(null);
                        setShowTypeMenu(false);
                      }}
                    />
                    {propertyTypeOptions.map((t, i) => (
                      <TypeMenuOption
                        key={t._id}
                        {...typeNav.optionProps(i + 1)}
                        active={typeNav.activeIndex === i + 1}
                        label={t.propertyType}
                        count={t.propertyCount ?? undefined}
                        selected={selectedPropertyType?._id === t._id}
                        onClick={() => {
                          selectPropertyType(t);
                          setShowTypeMenu(false);
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* listings */}
          <section
            ref={resultsRef}
            style={{ ...wrap, paddingTop: spacing.xxl + 6 }}
          >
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
                      : "All properties"}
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
              <main>
                <div style={{ marginBottom: spacing.lg }}>
                  <h2
                    style={{
                      fontFamily: "var(--font-display)",
                      fontSize: "clamp(20px, 2.4vw, 28px)",
                      fontWeight: 600,
                    }}
                  >
                    Properties for {purpose === "Rent" ? "rent" : "sale"}
                    {headingLocation ? ` in ${headingLocation}` : ""}
                  </h2>
                  <p
                    style={{
                      color: colors.muted,
                      fontSize: fontSize.base,
                      marginTop: 5,
                    }}
                  >
                    {/* The server's total, not `list.length` (only the pages
                        loaded so far). Never below what's on screen. */}
                    {(() => {
                      const count = Math.max(totalCount, list.length);
                      return `${count} ${count === 1 ? "property" : "properties"} found `;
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
                        : "All properties"}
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
                            <TypeMenuOption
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
                    {selectedPropertyType && (
                      <Chip
                        label={selectedPropertyType.propertyType}
                        onRemove={() => setSelectedPropertyType(null)}
                      />
                    )}
                    {appliedLocation && (
                      <Chip
                        label={headingLocation || appliedLocation.address}
                        onRemove={clearLocation}
                      />
                    )}
                    {beds && (
                      <Chip
                        label={`${beds} BHK`}
                        onRemove={() => setBeds("")}
                      />
                    )}
                    {baths && (
                      <Chip
                        label={`${baths}+ Bath`}
                        onRemove={() => setBaths("")}
                      />
                    )}
                    {budget && (
                      <Chip label={budget} onRemove={() => setBudget("")} />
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

                {nearbyLocations.length > 0 && (
                  <div style={{ marginBottom: spacing.lg }}>
                    <p
                      style={{
                        fontSize: fontSize.sm,
                        fontWeight: 600,
                        color: colors.muted,
                        marginBottom: 8,
                      }}
                    >
                      Nearby locations
                    </p>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                      {nearbyLocations.map((loc) => (
                        <NearbyLocationChip
                          key={loc.name}
                          location={loc}
                          onClick={() => geocodeQuery(loc.query)}
                        />
                      ))}
                    </div>
                  </div>
                )}

                <div
                  ref={resultsListRef}
                  style={
                    resultsMinHeight != null
                      ? { minHeight: resultsMinHeight }
                      : undefined
                  }
                >
                {list.length === 0 ? (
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
                      No properties match your filters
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
                ) : (
                  <>
                    {view === "grid" ? (
                      <Reveal
                        stagger
                        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3"
                        style={{ gap: spacing.xl }}
                      >
                        {list.map((p) => (
                          <PropertyCard
                            key={p.id}
                            property={p}
                            saved={saved.includes(p.id)}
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
                          <PropertyRow
                            key={p.id}
                            property={p}
                            saved={saved.includes(p.id)}
                            onSave={toggleSave}
                            onOpen={() => openDetail(p)}
                          />
                        ))}
                      </Reveal>
                    )}

                    {page < totalPages && (
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "center",
                          marginTop: spacing.xxl,
                        }}
                      >
                        <Button variant="outline" size="lg" onClick={loadMore}>
                          {loading ? "Loading…" : "Load more properties"}
                        </Button>
                      </div>
                    )}
                  </>
                )}
                </div>

                {nearbyProperties.length > 0 && (
                  <div style={{ marginTop: spacing.xxl + 6 }}>
                    {/* "Showing N Similar Properties Nearby <place>": the
                        whole `nearby` list arrives in one response (no
                        paging), so its length is the full count. */}
                    <h3
                      style={{
                        fontFamily: "var(--font-display)",
                        fontSize: "clamp(20px, 2.4vw, 28px)",
                        fontWeight: 600,
                        textAlign: "left",
                        marginBottom: spacing.lg,
                        overflowWrap: "anywhere",
                      }}
                    >
                      Showing{" "}
                      <span style={{ color: colors.accent }}>
                        {nearbyProperties.length} Similar{" "}
                        {nearbyProperties.length === 1
                          ? "Property"
                          : "Properties"}
                      </span>{" "}
                      Nearby {headingLocation || "your search"}
                    </h3>
                    <div
                      className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3"
                      style={{ gap: spacing.xl }}
                    >
                      {nearbyProperties.map((p) => (
                        <PropertyCard
                          key={p.id}
                          property={p}
                          saved={saved.includes(p.id)}
                          onSave={toggleSave}
                          onOpen={() => openDetail(p)}
                        />
                      ))}
                    </div>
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
                        Show {list.length}{" "}
                        {list.length === 1 ? "property" : "properties"}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          <StoryBand
            image={unsplash("1512917774080-9991f1c4c750", 1800)}
            eyebrow="Keep exploring"
            heading={
              <>
                Every property has a story.
                <br />
                Scroll to find yours.
              </>
            }
            description="From the first photo to move-in day, HomeDot helps you find a place that truly feels like home."
            promiseHeading="Verified listings. Real photos. Zero guesswork."
            promiseDescription="Every listing is checked against ownership documents before it goes live. What you see in the photos is exactly what you'll find at the door."
            checklist={[
              "Ownership documents verified",
              "Photos matched to the property",
              "Genuine reviews from real visits",
            ]}
            stats={[
              { value: "1,200+", label: "Verified listings across Kerala" },
              { value: "100%", label: "Listings checked before going live" },
              { value: "24 hrs", label: "Average time to first response" },
            ]}
            ctaLabel="Find a professional next"
            onCta={() => router.push("/professionals")}
          />
        </>
      )}

      {/* flush only when the StoryBand branch above actually rendered —
          the detail/loading branches end on light content, where the
          footer's default top margin is invisible against the same
          page background rather than a stray seam. */}
      <SiteFooter flush={!detail} />
    </div>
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

function TypeMenuOption({
  label,
  count,
  selected,
  active = false,
  onClick,
  ...optionProps
}: {
  label: string;
  count?: number;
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
      {typeof count === "number" && (
        <span
          style={{
            fontSize: fontSize.xs,
            fontWeight: 500,
            color: colors.muted,
            flexShrink: 0,
          }}
        >
          {count.toLocaleString()}
        </span>
      )}
      {selected && <Icon name="check" size={14} color={colors.primary} />}
    </button>
  );
}

function SegPill({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        fontSize: fontSize.xs + 1,
        fontWeight: 600,
        color: active ? colors.white : colors.ink2,
        background: active ? colors.primary : colors.card,
        border: `1.5px solid ${active ? colors.primary : colors.line}`,
        padding: "8px 13px",
        borderRadius: 10,
      }}
    >
      {label}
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

function NearbyLocationChip({
  location,
  onClick,
}: {
  location: NearbyLocation;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={`Search properties in ${location.name}`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontSize: fontSize.xs + 0.5,
        fontWeight: 600,
        color: colors.ink2,
        background: colors.card,
        border: `1px solid ${colors.line}`,
        padding: "7px 12px",
        borderRadius: radius.full,
      }}
    >
      <span style={{ display: "flex", color: colors.primary }}>
        <Icon name="location" size={13} />
      </span>
      {location.name}
      {location.distanceKm != null && (
        <span style={{ fontWeight: 500, color: colors.muted }}>
          · {formatDistance(location.distanceKm)}
        </span>
      )}
    </button>
  );
}

function PropertyRow({
  property,
  saved,
  onSave,
  onOpen,
}: {
  property: MarketplaceProperty;
  saved: boolean;
  onSave: (id: string) => void;
  onOpen: () => void;
}) {
  return (
    <article
      onClick={onOpen}
      className="grid grid-cols-1 sm:grid-cols-[280px_1fr]"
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
          minHeight: 200,
          background: colors.primarySoft,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={property.img}
          alt={property.title}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
        <span
          style={{
            position: "absolute",
            left: spacing.md,
            top: spacing.md,
            background: colors.primary,
            color: colors.white,
            fontSize: fontSize.xs,
            fontWeight: 600,
            padding: "6px 14px",
            borderRadius: radius.full,
          }}
        >
          {property.status}
        </span>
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
            <span
              style={{
                fontSize: fontSize.xs,
                fontWeight: 600,
                color: colors.accent,
                background: "rgba(41,151,255,0.12)",
                padding: "5px 12px",
                borderRadius: 8,
              }}
            >
              {property.category}
            </span>
            <h3
              style={{
                fontSize: fontSize.lg - 1,
                fontWeight: 700,
                margin: "8px 0 4px",
                lineHeight: 1.3,
              }}
            >
              {property.title}
            </h3>
            <p
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                fontSize: fontSize.sm,
                color: colors.muted,
              }}
            >
              <Icon name="location" size={15} /> {property.location},{" "}
              {property.city}
            </p>
          </div>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onSave(property.id);
            }}
            aria-label="Save"
            style={{ color: saved ? "#E5484D" : colors.muted, flexShrink: 0 }}
          >
            <Icon name="heart" size={19} filled={saved} />
          </button>
        </div>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "8px 16px",
            color: colors.ink2,
            fontSize: 13.5,
          }}
        >
          {property.beds > 0 && <span>{property.beds} Beds</span>}
          {property.baths > 0 && <span>{property.baths} Baths</span>}
          <span>
            {property.area.toLocaleString()} {property.areaUnit ?? "sqft"}
          </span>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginTop: "auto",
            paddingTop: spacing.md,
            borderTop: `1px solid ${colors.line}`,
          }}
        >
          <b
            style={{
              fontFamily: "var(--font-display)",
              fontSize: fontSize.xl,
              fontWeight: 700,
              color: colors.price,
            }}
          >
            {property.price}
          </b>
          <button
            style={{
              background: colors.primary,
              color: colors.white,
              fontWeight: 600,
              fontSize: 13.5,
              padding: "10px 16px",
              borderRadius: 10,
            }}
          >
            View Detail
          </button>
        </div>
      </div>
    </article>
  );
}
