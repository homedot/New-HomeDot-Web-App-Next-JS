import { useEffect, type CSSProperties, type ReactNode } from "react";
import { useProfileStore } from "@/store/useProfileStore";
import { colors } from "@/constants/colors";
import { radius, spacing, fontSize } from "@/utils/size";
import Icon, { type IconName } from "@/components/Icon";
import type {
  CreatePropertyAmenity,
  CreatePropertyPayload,
  PropertyTypeRecord,
} from "@/services/MarketplaceScreenService";

export type PropertyKind = "villa" | "house" | "flat" | "office" | "plot";

export type ListingPurpose = "Buy" | "Rent";

// An uploaded property photo, lifted from ImagesStep up to index.tsx so the
// Review step can render actual thumbnails instead of just a count — `url`
// is the local blob preview (object URL), `id` the uploaded image's server id.
export interface UploadedImage {
  id: string;
  url: string;
}

export type Step =
  | "purpose"
  | "type"
  | "details"
  | "images"
  | "review"
  | "success";

// Drives both the step header/progress indicator and the URL-free wizard
// navigation in index.tsx. "success" is deliberately excluded — it's a
// terminal screen, not a step you progress toward.
export const FLOW_STEPS: {
  key: Exclude<Step, "success">;
  label: string;
  icon: IconName;
}[] = [
  { key: "purpose", label: "Purpose", icon: "sparkle" },
  { key: "type", label: "Type", icon: "house" },
  { key: "details", label: "Details", icon: "ruler" },
  { key: "images", label: "Photos", icon: "grid" },
  { key: "review", label: "Review", icon: "check" },
];

export type FieldKey =
  | "bedrooms"
  | "bathrooms"
  | "balcony"
  | "furnished"
  | "buildUpArea"
  | "carpetArea"
  | "plotArea"
  | "noOfFloors"
  | "roadWidth"
  | "maintenanceCharge"
  | "garage"
  | "amenities"
  | "length"
  | "breadth";

// Every field DetailsStep can require, common ones included — used to
// figure out which unfilled field to scroll to first when Continue is
// pressed on an incomplete form (see getMissingFields below).
export type AllFieldKey =
  | FieldKey
  | "title"
  | "description"
  | "price"
  | "location"
  | "city"
  | "state"
  | "country";

// Listing title placeholder is an example, so it should read like a listing
// of that kind — "3 BHK Villa…" makes no sense once the user has picked
// Plot, which has no bedrooms/furnishing at all.
export const TITLE_PLACEHOLDER: Record<PropertyKind, string> = {
  villa: "e.g. 3 BHK Villa with private courtyard",
  house: "e.g. 4 BHK Independent House near city center",
  flat: "e.g. 2 BHK Flat with balcony in a gated community",
  office: "e.g. Furnished office space in a prime commercial hub",
  plot: "e.g. 5 Cent residential plot in a gated layout",
};

export const KIND_ICON: Record<PropertyKind, IconName> = {
  villa: "villa",
  house: "house",
  flat: "apartment",
  office: "office",
  plot: "plot",
};

// Mirrors homedot-mobile-app's create_SellProperty_* request bodies — each
// property kind sends the same common fields plus exactly this subset.
export const KIND_FIELDS: Record<PropertyKind, FieldKey[]> = {
  villa: [
    "bedrooms",
    "bathrooms",
    "balcony",
    "furnished",
    "plotArea",
    "buildUpArea",
    "carpetArea",
    "noOfFloors",
    "roadWidth",
    "maintenanceCharge",
    "garage",
    "amenities",
  ],
  flat: [
    "bedrooms",
    "bathrooms",
    "balcony",
    "furnished",
    "buildUpArea",
    "carpetArea",
    "noOfFloors",
    "roadWidth",
    "maintenanceCharge",
    "garage",
    "amenities",
  ],
  house: [
    "bedrooms",
    "bathrooms",
    "balcony",
    "buildUpArea",
    "carpetArea",
    "plotArea",
    "furnished",
    "noOfFloors",
    "garage",
    "roadWidth",
  ],
  office: [
    "buildUpArea",
    "carpetArea",
    "furnished",
    "noOfFloors",
    "maintenanceCharge",
    "garage",
  ],
  plot: ["plotArea", "length", "breadth", "roadWidth"],
};

// The property-type taxonomy is fetched from the API and can label things
// singular or plural ("Villa"/"Villas"), so match loosely rather than by
// exact string the way homedot-mobile-app's screens do.
export function resolveKind(propertyType: string): PropertyKind {
  const n = propertyType.toLowerCase();
  if (n.includes("villa")) return "villa";
  if (n.includes("flat") || n.includes("apartment")) return "flat";
  if (n.includes("office")) return "office";
  if (n.includes("plot")) return "plot";
  return "house";
}

export const BEDROOM_OPTIONS = ["1", "2", "3", "4", "5+"];
// Exact strings the backend expects (matches homedot-mobile-app's sell_Furnishing).
export const FURNISHING_OPTIONS = [
  "Fully furnished",
  "Semi furnished",
  "Un furnished",
];

// Matches homedot-mobile-app's hardcoded `sellVillaAmenities` catalog
// (SellOrRentDetailedNextScreen.js) exactly — same ids, same titles, same
// order — since ids are sent to the API as-is (not resolved against any
// server-side catalog). "Others" is a sentinel: selecting it reveals a text
// input instead of toggling a real amenity (see DetailsStep).
export const AMENITY_CATALOG: CreatePropertyAmenity[] = [
  { id: 1, title: "Club House" },
  { id: 2, title: "Individual Garden" },
  { id: 3, title: "Kids Play Area" },
  { id: 4, title: "Open Party Area" },
  { id: 5, title: "Swimming Pool" },
  { id: 6, title: "Health Club" },
  { id: 7, title: "Centralized Security" },
  { id: 8, title: "Gazebo" },
  { id: 9, title: "Yoga & Meditation" },
  { id: 10, title: "Others" },
];

// "5+" has no exact BHK value server-side — same 4_PLUS_BHK convention used
// by MarketplaceScreen's filter payload. `beds` here is whatever the
// Bedrooms <select> stores, which is the display label itself (e.g. "2 BHK",
// from BEDROOM_OPTIONS.map(b => `${b} BHK`) in DetailsStep) — strip that
// suffix back off before building the enum, or bedroomsToApi("2 BHK") would
// otherwise produce the malformed "2 BHK_BHK".
export function bedroomsToApi(beds: string): string {
  const n = beds.replace(/\s*BHK$/i, "").trim();
  return n === "5+" ? "4_PLUS_BHK" : `${n}_BHK`;
}

export const inputWrap: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: spacing.sm + 2,
  height: 50,
  border: `1.5px solid ${colors.line}`,
  borderRadius: radius.md,
  padding: "0 14px",
  background: colors.white,
};

// All numeric fields in this form (price, bathrooms, balcony, areas, etc.)
// are whole-number counts server-side (buildPropertyPayload parses them with
// parseInt). They use type="text" (inputMode="numeric" for the mobile
// keypad) rather than type="number" — a native number input lets the
// browser's own value-sanitization silently swallow "e"/"+"/"-"/"." as valid
// intermediate characters (they're part of exponential/decimal syntax) with
// no reliable onChange to strip them back out, which is exactly the
// behavior a plain text input doesn't have. Stripping everything but
// digits on every keystroke, plus collapsing leading zeros, keeps what's on
// screen always a clean non-negative integer instead of relying on
// after-the-fact validation.
export function sanitizeIntegerInput(raw: string): string {
  const digitsOnly = raw.replace(/[^\d]/g, "");
  return digitsOnly.replace(/^0+(?=\d)/, "");
}

// Same rationale as sanitizeIntegerInput above, but for fields that need
// fractional values and, sometimes, a range — build-up/carpet area and
// road width are occasionally given as "1232.22 - 3000.33" rather than a
// single figure (buildPropertyPayload averages the two sides before
// sending one number to the API, which types these fields as `number`).
// The "-" here is a range separator, not a numeric sign — these
// measurements can't be negative. Only stripping characters outside
// digits/"."/"-"/space, rather than fully normalizing structure (single
// dot, single dash), keeps this simple while the field is being typed.
export function sanitizeDecimalInput(raw: string): string {
  return raw.replace(/[^0-9. -]/g, "");
}

export const fieldInputStyle: CSSProperties = {
  border: "none",
  outline: "none",
  background: "none",
  width: "100%",
  fontSize: fontSize.base,
  color: colors.ink,
};

export function Field({
  id,
  label,
  hint,
  invalid,
  error,
  children,
}: {
  id?: string;
  label: string;
  hint?: string;
  // Set once the user has clicked Continue with this field still empty —
  // turns the label red, adds an "· Required" flag, and pulses the
  // field's border so it's easy to spot when DetailsStep scrolls to it.
  invalid?: boolean;
  // A specific validation message (e.g. "Price can't be ₹0…") shown right
  // under the field instead of the generic hint — takes priority over hint
  // whenever both are present.
  error?: string;
  children: ReactNode;
}) {
  return (
    // A `<div>`, not a `<label>` — Field wraps arbitrary children (chip
    // buttons, maps, custom inputs), not a single form control, and has no
    // `htmlFor`. A bare `<label>` here has no associated control, so the
    // browser falls back to forwarding any click inside it (including empty
    // padding/whitespace) to the first labelable descendant — e.g. clicking
    // blank space in the Amenities field was silently "clicking" the first
    // amenity chip button ("Club House").
    <div
      id={id}
      className={invalid ? "pa-field-invalid" : undefined}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: spacing.xs,
        borderRadius: radius.md,
      }}
    >
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          fontSize: fontSize.sm,
          fontWeight: 600,
          color: invalid ? "#C0392B" : colors.ink,
        }}
      >
        {label}
        {invalid && (
          <span style={{ fontSize: fontSize.xs, fontWeight: 700 }}>
            · Required
          </span>
        )}
      </span>
      {children}
      {error ? (
        <span style={{ fontSize: fontSize.xs, fontWeight: 600, color: "#C0392B" }}>
          {error}
        </span>
      ) : (
        hint && (
          <span style={{ fontSize: fontSize.xs, color: colors.muted }}>
            {hint}
          </span>
        )
      )}
    </div>
  );
}

export function SelectField({
  value,
  onChange,
  placeholder,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  options: string[];
}) {
  return (
    <div style={{ ...inputWrap, position: "relative", paddingRight: 38 }}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ ...fieldInputStyle, appearance: "none", cursor: "pointer" }}
      >
        <option value="" disabled>
          {placeholder}
        </option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
      <span
        style={{
          position: "absolute",
          right: 14,
          top: "50%",
          transform: "translateY(-50%)",
          pointerEvents: "none",
          color: colors.muted,
          fontSize: 11,
        }}
      >
        ▾
      </span>
    </div>
  );
}

export interface PropertyFormState {
  title: string;
  description: string;
  price: string;
  location: { address: string; lat: number; lng: number } | null;
  city: string;
  state: string;
  country: string;
  bedrooms: string;
  bathrooms: string;
  balcony: string;
  furnished: string;
  buildUpArea: string;
  carpetArea: string;
  plotArea: string;
  noOfFloors: string;
  roadWidth: string;
  maintenanceCharge: string;
  garage: string;
  amenities: CreatePropertyAmenity[];
  length: string;
  breadth: string;
  propertyConsultant: string;
}

export const initialFormState: PropertyFormState = {
  title: "",
  description: "",
  price: "",
  location: null,
  city: "",
  state: "",
  country: "India",
  bedrooms: "",
  bathrooms: "",
  balcony: "",
  furnished: "",
  buildUpArea: "",
  carpetArea: "",
  plotArea: "",
  noOfFloors: "",
  roadWidth: "",
  maintenanceCharge: "",
  garage: "",
  amenities: [],
  length: "",
  breadth: "",
  propertyConsultant: "",
};

// Kind-specific fields in the order they appear in DetailsStep's DOM, so
// getMissingFields below reports them in the same order the user reads the
// form top-to-bottom. maintenanceCharge and garage are excluded — they're
// left optional, mirroring homedot-mobile-app, which doesn't hard-require
// them either.
const KIND_FIELD_ORDER: FieldKey[] = [
  "bedrooms",
  "bathrooms",
  "balcony",
  "buildUpArea",
  "carpetArea",
  "plotArea",
  "length",
  "breadth",
  "roadWidth",
  "furnished",
  "noOfFloors",
  "amenities",
];

// Lowest price a listing can be posted at — ₹1 lakh for a sale, ₹1,000/month
// for a rental. Below this it's almost certainly a typo (a missing digit or
// two), so it's rejected the same way an empty price is rather than accepted
// as a legitimately cheap listing.
export function getMinPrice(purpose: ListingPurpose): number {
  return purpose === "Rent" ? 1000 : 100000;
}

// Every required field still empty, in top-to-bottom DOM order — drives both
// the "Continue" button's enabled state and, when the user clicks it while
// the form is incomplete, which field DetailsStep scrolls to and highlights.
export function getMissingFields(
  kind: PropertyKind,
  f: PropertyFormState,
  purpose: ListingPurpose,
): AllFieldKey[] {
  const missing: AllFieldKey[] = [];
  if (!f.title.trim()) missing.push("title");
  if (!f.description.trim()) missing.push("description");
  if (!f.price.trim() || Number(f.price) < getMinPrice(purpose)) missing.push("price");
  if (!f.location) missing.push("location");
  if (!f.city.trim()) missing.push("city");
  if (!f.state.trim()) missing.push("state");
  if (!f.country.trim()) missing.push("country");

  const fields = KIND_FIELDS[kind];
  for (const key of KIND_FIELD_ORDER) {
    if (!fields.includes(key)) continue;
    // Amenities is an array, so a generic truthy check can't gate it (an
    // empty array is still truthy) — mirrors homedot-mobile-app's
    // validation(), which requires at least one amenity for Villas/Flat &
    // Apartment specifically (not House, Office Space or Plots).
    if (key === "amenities") {
      if (f.amenities.length === 0) missing.push("amenities");
      continue;
    }
    if (!f[key as keyof PropertyFormState]) missing.push(key);
  }
  return missing;
}

// True once every field KIND_FIELDS[kind] requires (plus the always-common
// ones) has a value — gates the "Continue" button on the details step.
export function isDetailsComplete(
  kind: PropertyKind,
  f: PropertyFormState,
  purpose: ListingPurpose,
): boolean {
  return getMissingFields(kind, f, purpose).length === 0;
}

// The "Property consultant" field is internal — only these HomeDot accounts
// (matched on the signed-in user's profile mobile number or email) see it,
// on both the Add Property form and the My Property edit form.
const CONSULTANT_FIELD_MOBILES = ["7012303017"];
const CONSULTANT_FIELD_EMAILS = [
  "mail@homedotapp.com",
  "homedotofficial@gmail.com",
];

export function canSetPropertyConsultant(
  profile: { mobile?: string; email?: string } | null | undefined,
): boolean {
  if (!profile) return false;
  // Digits only, compared on the ending, so "+91 70123 03017" /
  // "917012303017" still match.
  const mobile = (profile.mobile ?? "").replace(/\D/g, "");
  const email = (profile.email ?? "").trim().toLowerCase();
  return (
    (mobile !== "" &&
      CONSULTANT_FIELD_MOBILES.some((m) => mobile.endsWith(m))) ||
    (email !== "" && CONSULTANT_FIELD_EMAILS.includes(email))
  );
}

/** Whether the signed-in user may see/set the Property consultant field.
 * Loads the profile if it isn't yet (e.g. /property/add opened directly);
 * false until it has loaded. */
export function useCanSetPropertyConsultant(): boolean {
  useEffect(() => {
    useProfileStore.getState().fetch();
  }, []);
  return useProfileStore((s) => canSetPropertyConsultant(s.profile));
}

// Builds the wire payload for both property/create and property/update-info
// (and their rent equivalents) — homedot-mobile-app sends byte-for-byte the
// same shape for create and edit, just against a different endpoint. Shared
// by PropertyAddScreen (create) and MyPropertyScreen's edit flow.

export function buildPropertyPayload(
  propertyType: PropertyTypeRecord,
  form: PropertyFormState,
  imageIds: string[],
  // Edit flow only: fields outside this kind's KIND_FIELDS that the listing
  // already has a saved value for (see MyPropertyDetail's startEdit) — sent
  // too, so an edit never silently drops previously saved data.
  extraFields: FieldKey[] = [],
): CreatePropertyPayload {
  const kind = resolveKind(propertyType.propertyType);
  const fields: FieldKey[] = [...KIND_FIELDS[kind], ...extraFields];
  const has = (key: FieldKey) => fields.includes(key);
  const num = (v: string) => (v.trim() ? parseInt(v, 10) : undefined);
  // buildUpArea/carpetArea/roadWidth allow a decimal point and, sometimes, a
  // range like "1232.22 - 3000.33" (see sanitizeDecimalInput). The API field
  // is a single `number`, so a range is sent as the average of its parts;
  // a plain value like "1800.5" has one part, so it's just itself.
  const numFloat = (v: string) => {
    const parts = v
      .split("-")
      .map((part) => parseFloat(part.trim()))
      .filter((n) => !Number.isNaN(n));
    if (parts.length === 0) return undefined;
    return parts.reduce((sum, n) => sum + n, 0) / parts.length;
  };
  const location = form.location;

  return {
    property_name: form.title.trim(),
    property_ad_title: form.title.trim(),
    description: form.description.trim(),
    property_state: form.state.trim(),
    property_district: form.city.trim(),
    listed_by: "owner",
    property_location: location?.address ?? "",
    property_sub_location: location?.address ?? "",
    property_city: form.city.trim(),
    property_country: form.country.trim(),
    google_address_string: location?.address ?? "",
    latitude: location?.lat ?? 0,
    longitude: location?.lng ?? 0,
    property_type: propertyType._id,
    price: num(form.price) ?? 0,
    property_images: imageIds,
    propertyConsultant: form.propertyConsultant.trim(),
    bedrooms:
      has("bedrooms") && form.bedrooms
        ? bedroomsToApi(form.bedrooms)
        : undefined,
    bathrooms: has("bathrooms") ? num(form.bathrooms) : undefined,
    balcony: has("balcony") ? num(form.balcony) : undefined,
    furnished: has("furnished") ? form.furnished || undefined : undefined,
    build_up_area: has("buildUpArea") ? numFloat(form.buildUpArea) : undefined,
    carpet_area: has("carpetArea") ? numFloat(form.carpetArea) : undefined,
    plot_area: has("plotArea") ? num(form.plotArea) : undefined,
    no_of_floors: has("noOfFloors") ? num(form.noOfFloors) : undefined,
    road_width: has("roadWidth") ? numFloat(form.roadWidth) : undefined,
    maintenanceCharge: has("maintenanceCharge")
      ? num(form.maintenanceCharge)
      : undefined,
    garage: has("garage") ? num(form.garage) : undefined,
    amenities:
      has("amenities") && form.amenities.length ? form.amenities : undefined,
    length: has("length") ? num(form.length) : undefined,
    breadth: has("breadth") ? num(form.breadth) : undefined,
  };
}

// Horizontal step indicator shown above every step but the success screen —
// filled dots + connecting lines animate as the wizard progresses, so
// filling out the listing reads as working through a real, trackable form
// rather than a series of disconnected screens.
export function StepProgress({ currentIndex }: { currentIndex: number }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "flex-start",
        marginBottom: spacing.xxl,
      }}
    >
      {FLOW_STEPS.map((s, i) => (
        <div
          key={s.key}
          style={{
            display: "flex",
            alignItems: "flex-start",
            flex: i < FLOW_STEPS.length - 1 ? 1 : undefined,
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 7,
              flexShrink: 0,
            }}
          >
            <span
              className="pa-step-dot"
              style={{
                width: 36,
                height: 36,
                borderRadius: "50%",
                display: "grid",
                placeItems: "center",
                background: i <= currentIndex ? colors.primary : colors.card,
                color: i <= currentIndex ? colors.white : colors.muted,
                border: `2px solid ${i <= currentIndex ? colors.primary : colors.line}`,
                transform: i === currentIndex ? "scale(1.12)" : "scale(1)",
                boxShadow:
                  i === currentIndex
                    ? `0 0 0 4px ${colors.primarySoft}`
                    : "none",
              }}
            >
              {i < currentIndex ? (
                <Icon name="check" size={16} />
              ) : (
                <Icon name={s.icon} size={15} />
              )}
            </span>
            <span
              style={{
                fontSize: fontSize.xs,
                fontWeight: 600,
                color: i <= currentIndex ? colors.ink : colors.muted,
                whiteSpace: "nowrap",
              }}
            >
              {s.label}
            </span>
          </div>
          {i < FLOW_STEPS.length - 1 && (
            <div
              style={{
                flex: 1,
                height: 2,
                marginTop: 17,
                marginInline: 6,
                background: colors.line,
                position: "relative",
                overflow: "hidden",
                borderRadius: 2,
              }}
            >
              <span
                className="pa-step-line-fill"
                style={{
                  position: "absolute",
                  inset: 0,
                  background: colors.primary,
                  transform: `scaleX(${i < currentIndex ? 1 : 0})`,
                }}
              />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
