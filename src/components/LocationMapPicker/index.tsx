"use client";

import { useEffect, useRef, useState } from "react";
import { colors } from "@/constants/colors";
import { DEFAULT_MAP_CENTER } from "@/constants/MapConstants";
import { radius, fontSize, spacing } from "@/utils/size";
import Icon from "@/components/Icon";
import {
  loadGoogleMapsScript,
  type GoogleMapsNamespace,
  type GoogleMapsAddressComponent,
  type GoogleMapsPlaceResult,
} from "@/utils/loadGoogleMapsScript";

export interface LocationValue {
  address: string;
  lat: number;
  lng: number;
  // Derived from Google's address_components when available (reverse
  // geocode or a picked autocomplete suggestion) — absent for the rare
  // case a geocode returns no components at all.
  city?: string;
  state?: string;
  country?: string;
}

// City has no single canonical component type across regions — "locality"
// covers most cities, "administrative_area_level_2" catches places Google
// files under district/county instead, and "sublocality_level_1" is the
// fallback for dense metros geocoded at neighborhood granularity.
export function parseAddressComponents(
  components: GoogleMapsAddressComponent[],
) {
  const find = (type: string) =>
    components.find((c) => c.types.includes(type))?.long_name;
  return {
    city:
      find("locality") ||
      find("administrative_area_level_2") ||
      find("sublocality_level_1"),
    state: find("administrative_area_level_1"),
    country: find("country"),
  };
}

// Google's formatted_address is only the postal address, so a building or
// business loses its name ("Abad Inspirations" → "Stadium Link Rd, ...").
// Limited to named places: a road's or city's name is already part of its
// address, sometimes abbreviated ("Road" → "Rd"), and would show up twice.
const NAMED_PLACE_TYPES = [
  "establishment",
  "point_of_interest",
  "premise",
  "subpremise",
];

function getPlaceAddress(place: GoogleMapsPlaceResult) {
  const { name, formatted_address: formatted, types } = place;
  if (!name || !formatted) return formatted;
  if (!types?.some((t) => NAMED_PLACE_TYPES.includes(t))) return formatted;
  const alreadyIncluded = `, ${formatted},`
    .toLowerCase()
    .includes(`, ${name.toLowerCase()},`);
  return alreadyIncluded ? formatted : `${name}, ${formatted}`;
}

/** Search box + draggable-marker map for picking a location. Selecting a
 * place, dragging the marker, or clicking the map all resolve to an
 * address via reverse geocoding. */
export default function LocationMapPicker({
  value,
  onChange,
  height = 220,
}: {
  value?: LocationValue | null;
  onChange: (loc: LocationValue) => void;
  height?: number;
}) {
  const mapDivRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const googleRef = useRef<GoogleMapsNamespace | null>(null);
  const mapRef = useRef<unknown>(null);
  const applyLocationRef = useRef<
    (
      lat: number,
      lng: number,
      knownAddress?: string,
      knownComponents?: GoogleMapsAddressComponent[],
    ) => void
  >(() => {});
  const initialized = useRef(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [address, setAddress] = useState(value?.address ?? "");
  const [locationError, setLocationError] = useState<string | null>(null);
  const [locatingMe, setLocatingMe] = useState(false);

  const NOT_FOUND_ERROR =
    "We couldn't find that place. Try a city, locality, or landmark near you.";
  // GeolocationPositionError.code: 1 = PERMISSION_DENIED, 2 =
  // POSITION_UNAVAILABLE, 3 = TIMEOUT — each needs different user action,
  // so a single generic message isn't actionable enough.
  const GEOLOCATION_ERRORS: Record<number, string> = {
    1: "Location access is blocked for this site. Allow it in your browser's site settings, then try again.",
    2: "We couldn't determine your location right now. Try again, or search for it above.",
    3: "That took too long to respond. Check your connection and try again, or search for it above.",
  };
  const GEOLOCATION_ERROR_FALLBACK =
    "Couldn't get your current location. Check your browser's location permission, or search for it above.";

  useEffect(() => {
    let cancelled = false;
    loadGoogleMapsScript()
      .then((google) => {
        if (cancelled) return;
        googleRef.current = google;
        setLoaded(true);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : "Couldn't load Google Maps",
        );
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!loaded || initialized.current) return;
    const google = googleRef.current;
    if (!google || !mapDivRef.current) return;
    initialized.current = true;

    const center = value
      ? { lat: value.lat, lng: value.lng }
      : DEFAULT_MAP_CENTER;

    const map = new google.maps.Map(mapDivRef.current, {
      center,
      zoom: 13,
      streetViewControl: false,
      fullscreenControl: false,
      mapTypeControl: false,
    });

    mapRef.current = map;

    const marker = new google.maps.Marker({
      position: center,
      map,
      draggable: true,
    });

    const geocoder = new google.maps.Geocoder();

    const applyLocation = (
      lat: number,
      lng: number,
      knownAddress?: string,
      knownComponents?: GoogleMapsAddressComponent[],
    ) => {
      marker.setPosition({ lat, lng });
      if (knownAddress) {
        setAddress(knownAddress);
        onChange({
          address: knownAddress,
          lat,
          lng,
          ...(knownComponents ? parseAddressComponents(knownComponents) : {}),
        });
        return;
      }
      geocoder.geocode({ location: { lat, lng } }, (results, status) => {
        const result = status === "OK" ? results?.[0] : undefined;
        const resolved =
          result?.formatted_address ?? `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
        setAddress(resolved);
        onChange({
          address: resolved,
          lat,
          lng,
          ...(result ? parseAddressComponents(result.address_components) : {}),
        });
      });
    };

    applyLocationRef.current = applyLocation;

    marker.addListener("dragend", () => {
      const pos = marker.getPosition();
      if (pos) applyLocation(pos.lat(), pos.lng());
    });

    const mapEvented = map as unknown as {
      addListener: (
        event: string,
        handler: (e: {
          latLng: { lat: () => number; lng: () => number };
        }) => void,
      ) => void;
    };
    mapEvented.addListener("click", (e) =>
      applyLocation(e.latLng.lat(), e.latLng.lng()),
    );

    if (inputRef.current) {
      const bounds = new google.maps.LatLngBounds(
        {
          lat: DEFAULT_MAP_CENTER.lat - 0.6,
          lng: DEFAULT_MAP_CENTER.lng - 0.6,
        },
        {
          lat: DEFAULT_MAP_CENTER.lat + 0.6,
          lng: DEFAULT_MAP_CENTER.lng + 0.6,
        },
      );
      const autocomplete = new google.maps.places.Autocomplete(
        inputRef.current,
        {
          componentRestrictions: { country: "in" },
          fields: [
            "name",
            "types",
            "formatted_address",
            "geometry",
            "address_components",
          ],
        },
      );
      autocomplete.setBounds(bounds);
      autocomplete.addListener("place_changed", () => {
        const place = autocomplete.getPlace();
        const loc = place.geometry?.location;
        if (!loc) {
          setLocationError(NOT_FOUND_ERROR);
          return;
        }
        setLocationError(null);
        const lat = loc.lat();
        const lng = loc.lng();
        (
          map as unknown as {
            panTo: (pos: { lat: number; lng: number }) => void;
          }
        ).panTo({ lat, lng });
        applyLocation(lat, lng, getPlaceAddress(place), place.address_components);
      });
    }
  }, [loaded, value, onChange]);

  const useCurrentLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    setLocationError(null);
    setLocatingMe(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocatingMe(false);
        const { latitude, longitude } = coords;
        (
          mapRef.current as {
            panTo: (pos: { lat: number; lng: number }) => void;
          } | null
        )?.panTo({ lat: latitude, lng: longitude });
        applyLocationRef.current(latitude, longitude);
      },
      (err) => {
        setLocatingMe(false);
        setLocationError(GEOLOCATION_ERRORS[err.code] ?? GEOLOCATION_ERROR_FALLBACK);
      },
      // enableHighAccuracy is slower (GPS lock) and isn't needed for a
      // city/locality pick. timeout is generous — the browser's native
      // permission prompt counts against it, so a quick clock here fires a
      // false TIMEOUT while the user is still reading that prompt.
      // maximumAge lets a quick second click reuse a recent fix instead of
      // re-triggering the OS permission flow.
      { enableHighAccuracy: false, timeout: 20000, maximumAge: 300000 },
    );
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: spacing.sm }}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: spacing.sm + 2,
          height: 50,
          border: `1.5px solid ${locationError ? "#F5A0A0" : colors.line}`,
          borderRadius: radius.md,
          padding: "0 14px",
          background: locationError ? "#FFF6F6" : colors.white,
          boxShadow: locationError ? "0 0 0 4px rgba(220,38,38,0.07)" : "none",
          transition:
            "border-color 0.2s ease, background 0.2s ease, box-shadow 0.2s ease",
        }}
      >
        <Icon
          name="search"
          size={17}
          color={locationError ? "#DC2626" : colors.muted}
        />
        <input
          ref={inputRef}
          type="text"
          placeholder="Search for your location"
          value={address}
          onChange={(e) => {
            setAddress(e.target.value);
            setLocationError(null);
          }}
          style={{
            border: "none",
            outline: "none",
            background: "none",
            width: "100%",
            fontSize: fontSize.base,
            color: colors.ink,
          }}
        />
        {address ? (
          <button
            type="button"
            onClick={() => {
              setAddress("");
              setLocationError(null);
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
            style={{ display: "flex", flexShrink: 0, color: colors.muted }}
          >
            <Icon name="close" size={14} />
          </button>
        ) : (
          <button
            type="button"
            onClick={useCurrentLocation}
            disabled={!loaded || locatingMe}
            aria-label="Use my current location"
            style={{
              display: "flex",
              flexShrink: 0,
              color: colors.primary,
              opacity: !loaded || locatingMe ? 0.5 : 1,
            }}
          >
            {locatingMe ? (
              <span className="pf-spinner-dark" />
            ) : (
              <Icon name="compass" size={17} />
            )}
          </button>
        )}
      </div>
      {locationError && (
        <div
          role="alert"
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 10,
            padding: "12px 14px",
            background: "linear-gradient(180deg, #FFF8F8, #FFFFFF)",
            border: "1px solid #FBD5D5",
            borderRadius: radius.md,
            boxShadow:
              "0 10px 24px rgba(220,38,38,0.12), 0 1px 2px rgba(220,38,38,0.06)",
            animation: "warnBannerIn 0.22s cubic-bezier(0.16, 1, 0.3, 1) both",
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
              {locationError === NOT_FOUND_ERROR
                ? "Location not found"
                : "Location access failed"}
            </p>
            <p
              style={{
                margin: "2px 0 0",
                fontSize: fontSize.xs,
                color: "#C0392B",
                lineHeight: 1.4,
              }}
            >
              {locationError}
            </p>
          </div>
        </div>
      )}
      <div
        ref={mapDivRef}
        style={{
          width: "100%",
          height,
          borderRadius: radius.md,
          overflow: "hidden",
          background: colors.bg,
          border: `1px solid ${colors.line}`,
        }}
      />
      {error && (
        <p style={{ fontSize: fontSize.xs, color: "#C0392B" }}>{error}</p>
      )}
    </div>
  );
}
