import { DEFAULT_MAP_CENTER } from "@/constants/MapConstants";
import { resolveLatLng } from "@/services/ProfileService";

export interface LatLng {
  lat: number;
  lng: number;
}

// Reads a property's exact pin, or null when it has no trustworthy one.
// DEFAULT_MAP_CENTER counts as "none": the edit form used to save it over
// the real pin, so listings far from Kochi can carry it. Those are better
// located by their address.
export function getPropertyCoords(record: {
  propertyLocationKey?: { coordinates?: (number | string)[] };
}): LatLng | null {
  const raw = record.propertyLocationKey?.coordinates;
  if (!raw || raw.length < 2) return null;
  const a = parseFloat(String(raw[0]));
  const b = parseFloat(String(raw[1]));
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  if (a === 0 && b === 0) return null;
  const coords = resolveLatLng([a, b]);
  if (
    coords.lat === DEFAULT_MAP_CENTER.lat &&
    coords.lng === DEFAULT_MAP_CENTER.lng
  )
    return null;
  return coords;
}

// Google Maps route to a property. Uses the exact pin when there is one: an
// address search can match several places with the same name.
export function getDirectionsUrl(
  coords: LatLng | null | undefined,
  address: string,
): string {
  const destination = coords ? `${coords.lat},${coords.lng}` : address;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}
