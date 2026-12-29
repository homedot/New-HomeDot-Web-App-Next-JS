import type { Ask, Chip, PlaceValue } from "./types";
import { categoryForTrade } from "./lookups";
import { clean, closest } from "./engine/text";
import { formatINR, parseBeds, parseKind, parseMoney, parsePurpose, parseSqft, parseTrade, type Purpose } from "./engine/parse";
import {
  AMENITY_CATALOG,
  BEDROOM_OPTIONS,
  FURNISHING_OPTIONS,
  KIND_FIELDS,
  KIND_ICON,
  TITLE_PLACEHOLDER,
  getMinPrice,
  initialFormState,
  resolveKind,
  type FieldKey,
  type PropertyFormState,
  type UploadedImage,
} from "@/screens/PropertyAddScreen/shared";
import type { ServiceCategoryCard } from "@/services/LandingScreenService";
import type { PropertyTypeRecord } from "@/services/MarketplaceScreenService";

export type FlowKind = "enquiry" | "listing";

/** Everything collected so far, for either flow. */
export interface FlowData {
  // enquiry
  categories: ServiceCategoryCard[];
  category?: ServiceCategoryCard;
  pro?: { name: string; userId: string };
  place?: PlaceValue;
  requirement?: string;
  // listing
  types: PropertyTypeRecord[];
  purpose?: Purpose;
  type?: PropertyTypeRecord;
  form: PropertyFormState;
  images: UploadedImage[];
}

export interface Flow {
  kind: FlowKind;
  data: FlowData;
  /** Steps already answered (or skipped). */
  done: string[];
  current: string | null;
}

export type Accepted = { ok: true; data: FlowData } | { ok: false; error: string; chips?: Chip[] };

export interface Step {
  key: string;
  label: string;
  ask: Ask;
  question: (d: FlowData) => string;
  chips?: (d: FlowData) => Chip[];
  /** Free writing: only an obvious question is treated as an interruption. */
  prose?: boolean;
  optional?: boolean;
  accept: (text: string, d: FlowData) => Accepted;
  /** What the review card shows. */
  value: (d: FlowData) => string;
}

export function newFlow(kind: FlowKind, lists: Partial<Pick<FlowData, "categories" | "types">>): Flow {
  return { kind, data: { categories: [], types: [], form: { ...initialFormState }, images: [], ...lists }, done: [], current: null };
}

const ok = (data: FlowData): Accepted => ({ ok: true, data });
const no = (error: string, chips?: Chip[]): Accepted => ({ ok: false, error, chips });
const withForm = (d: FlowData, patch: Partial<PropertyFormState>) => ok({ ...d, form: { ...d.form, ...patch } });

export function acceptPlace(kind: FlowKind, d: FlowData, place: PlaceValue): FlowData {
  if (kind === "enquiry") return { ...d, place };
  return {
    ...d,
    form: {
      ...d.form,
      location: { address: place.address, lat: place.lat, lng: place.lng },
      city: place.city ?? "",
      state: place.state ?? "",
      country: place.country ?? "India",
    },
  };
}

// ── Enquiry ──────────────────────────────────────────────────────────────

function matchCategory(text: string, list: ServiceCategoryCard[]): ServiceCategoryCard | undefined {
  const t = clean(text);
  const exact = list.find((c) => clean(c.name) === t);
  if (exact) return exact;
  const trade = parseTrade(text);
  const byTrade = trade ? categoryForTrade(list, trade) : undefined;
  if (byTrade) return byTrade;
  if (t.length < 3) return undefined;
  const partial = list.find((c) => clean(c.name).includes(t));
  if (partial) return partial;
  return list.find((c) => clean(c.name).split(" ").some((w) => closest(w, t.split(" ")) !== null));
}

const ENQUIRY_STEPS: Step[] = [
  {
    key: "category",
    label: "Service",
    ask: { kind: "text", placeholder: "e.g. Interior designer" },
    question: () => "What kind of help do you need?",
    chips: (d) => d.categories.map((c) => ({ label: c.name, icon: c.icon })),
    accept: (text, d) => {
      const category = matchCategory(text, d.categories);
      return category ? ok({ ...d, category }) : no("I couldn't match that to a service we have. Which of these is closest?");
    },
    value: (d) => d.category?.name ?? "",
  },
  {
    key: "place",
    label: "Location",
    ask: { kind: "location", label: "Where is the work?", placeholder: "Search your area…" },
    question: (d) => (d.pro ? `Where do you need ${d.pro.name}'s help?` : "Where do you need this done?"),
    accept: () => no("Pick your area from the list so professionals nearby can see it."),
    value: (d) => d.place?.address ?? "",
  },
  {
    key: "requirement",
    label: "Requirement",
    prose: true,
    ask: { kind: "text", placeholder: "Size, scope, budget, when you'd like to start…" },
    question: () => "Now tell me about the work. The size, your budget and when you'd like to start all help you get better replies.",
    accept: (text, d) => (text.trim().length >= 10 ? ok({ ...d, requirement: text.trim() }) : no("Could you tell me a little more? A sentence or two is perfect.")),
    value: (d) => d.requirement ?? "",
  },
];

// ── Listing ──────────────────────────────────────────────────────────────

const YES_NO_NONE = /^(no|none|nil|zero|nope)$/i;

const formStep = (
  key: keyof PropertyFormState & string,
  label: string,
  question: string,
  placeholder: string,
  parse: (text: string, d: FlowData) => string | { error: string },
  extra: Partial<Step> & { suffix?: string } = {},
): Step => {
  const { suffix, ...rest } = extra;
  return {
    key,
    label,
    ask: { kind: "text", placeholder, numeric: true },
    question: () => question,
    accept: (text, d) => {
      const value = parse(text, d);
      return typeof value === "string" ? withForm(d, { [key]: value }) : no(value.error);
    },
    value: (d) => {
      const v = d.form[key];
      return typeof v === "string" && v ? `${v}${suffix ?? ""}` : "";
    },
    ...rest,
  };
};

const count = (max: number, what: string) => (text: string) => {
  if (YES_NO_NONE.test(text.trim())) return "0";
  const m = /\d+/.exec(text);
  if (!m) return { error: `Just a number is fine. How many ${what}?` };
  const n = parseInt(m[0], 10);
  return n > max ? { error: `That seems like a lot of ${what}! The most I can add is ${max}.` } : String(n);
};

const area = (text: string) => {
  const v = parseSqft(text);
  return v ? String(v) : { error: "I need the size as a number, like **1800** (sq ft) or **5 cent**." };
};

const feet = (text: string) => {
  const m = /(\d+(?:\.\d+)?)\s*(m|mtr|meters?|metres?)?\b/i.exec(text);
  if (!m || parseFloat(m[1]) <= 0) return { error: "I need that as a number in feet, like **20**. Metres work too: **6 m**." };
  const v = parseFloat(m[1]) * (m[2] ? 3.28084 : 1);
  return String(Math.round(v * 10) / 10);
};

const numbers = (...n: number[]) => () => n.map((x) => ({ label: String(x) }));

const FIELD_STEPS: Partial<Record<FieldKey, Step>> = {
  bedrooms: formStep("bedrooms", "Bedrooms", "How many bedrooms?", "e.g. 3", (text) => {
    const n = parseBeds(text) ?? parseInt(/\d+/.exec(text)?.[0] ?? "", 10);
    if (!n || n < 1) return { error: "How many bedrooms does it have? Tap one or type a number." };
    return n >= 5 ? "5+ BHK" : `${n} BHK`;
  }, { chips: () => BEDROOM_OPTIONS.map((b) => ({ label: `${b} BHK` })) }),
  bathrooms: formStep("bathrooms", "Bathrooms", "And bathrooms?", "e.g. 2", (t) => {
    const v = count(9, "bathrooms")(t);
    return v === "0" ? { error: "There's usually at least one! How many bathrooms?" } : v;
  }, { chips: numbers(1, 2, 3, 4) }),
  balcony: formStep("balcony", "Balconies", "How many balconies? Zero is fine.", "e.g. 1", count(9, "balconies"), { chips: numbers(0, 1, 2, 3) }),
  buildUpArea: formStep("buildUpArea", "Built-up area", "What's the built-up area, in sq ft?", "e.g. 1800", area, { suffix: " sq ft" }),
  carpetArea: formStep("carpetArea", "Carpet area", "And the carpet area? That's the usable space inside the walls.", "e.g. 1500", (t, d) => {
    const v = area(t);
    if (typeof v === "string" && Number(d.form.buildUpArea) > 0 && Number(v) > Number(d.form.buildUpArea))
      return { error: `Carpet area is normally less than the built-up area (${d.form.buildUpArea} sq ft). Could you check it?` };
    return v;
  }, { suffix: " sq ft" }),
  plotArea: formStep("plotArea", "Plot area", "How big is the plot? You can say it in cents, like **5 cent**.", "e.g. 5 cent or 2400 sq ft", (t) => {
    const v = area(t);
    return typeof v === "string" ? String(Math.max(1, Math.round(Number(v)))) : v;
  }, { suffix: " sq ft" }),
  length: formStep("length", "Length", "What's the length of the plot, in feet?", "e.g. 60", feet, { suffix: " ft" }),
  breadth: formStep("breadth", "Breadth", "And the breadth, in feet?", "e.g. 40", feet, { suffix: " ft" }),
  roadWidth: formStep("roadWidth", "Road width", "How wide is the road in front, in feet?", "e.g. 20", feet, { suffix: " ft" }),
  furnished: formStep("furnished", "Furnishing", "Is it furnished?", "Fully, semi or unfurnished", (t) => {
    if (/\b(un|not|no|none)/i.test(t)) return FURNISHING_OPTIONS[2];
    if (/semi|part|half/i.test(t)) return FURNISHING_OPTIONS[1];
    if (/full|yes|furnished/i.test(t)) return FURNISHING_OPTIONS[0];
    return { error: "Is that fully furnished, semi furnished or unfurnished?" };
  }, { ask: { kind: "text", placeholder: "Fully, semi or unfurnished" }, chips: () => [{ label: "Fully furnished" }, { label: "Semi furnished" }, { label: "Unfurnished" }] }),
  noOfFloors: formStep("noOfFloors", "Floors", "How many floors?", "e.g. 2", (t) => {
    const v = count(100, "floors")(t);
    return v === "0" ? { error: "How many floors, counting the ground floor?" } : v;
  }, { chips: numbers(1, 2, 3) }),
  garage: formStep("garage", "Parking", "How many cars can park there?", "e.g. 1", count(100, "parking spaces"), { optional: true, chips: numbers(0, 1, 2) }),
  maintenanceCharge: formStep("maintenanceCharge", "Maintenance", "Is there a monthly maintenance charge?", "e.g. 2000", (t) => {
    if (YES_NO_NONE.test(t.trim())) return "0";
    const v = parseMoney(t);
    return v === null ? { error: "Give me the amount per month, like **2000**, or skip it." } : String(v);
  }, { optional: true, value: (d) => (d.form.maintenanceCharge ? `₹${Number(d.form.maintenanceCharge).toLocaleString("en-IN")} / month` : "") }),
  amenities: {
    key: "amenities",
    label: "Amenities",
    ask: { kind: "amenities" },
    question: () => "Which amenities does it have? Pick at least one, or type your own.",
    accept: (text, d) => {
      const names = text.split(/,|\band\b/i).map((s) => s.trim()).filter(Boolean);
      const amenities = names.map((name, i) => {
        const known = AMENITY_CATALOG.find((a) => a.title !== "Others" && a.title.toLowerCase() === name.toLowerCase());
        return known ?? { id: Date.now() + i, title: name };
      });
      return amenities.length ? withForm(d, { amenities }) : no("Pick at least one amenity, please.");
    },
    value: (d) => d.form.amenities.map((a) => a.title).join(", "),
  },
};

const FIELD_ORDER: FieldKey[] = ["bedrooms", "bathrooms", "balcony", "buildUpArea", "carpetArea", "plotArea", "length", "breadth", "roadWidth", "furnished", "noOfFloors", "garage", "maintenanceCharge", "amenities"];

const kindOf = (d: FlowData) => resolveKind(d.type?.propertyType ?? "house");
const typeLabel = (d: FlowData) => ({ villa: "Villa", house: "House", flat: "Flat", office: "Office space", plot: "Plot" })[kindOf(d)];

export function suggestTitle(d: FlowData): string {
  const { bedrooms, plotArea, city, furnished } = d.form;
  const place = d.form.location?.address.split(",").map((s) => s.trim()).find((s) => s && !/\d/.test(s)) || city;
  const lead =
    kindOf(d) === "plot"
      ? plotArea ? `${+(Number(plotArea) / 435.6).toFixed(1)} Cent Plot` : "Plot"
      : [bedrooms, furnished === FURNISHING_OPTIONS[0] ? "Furnished" : "", typeLabel(d)].filter(Boolean).join(" ");
  return `${lead} for ${d.purpose === "Rent" ? "Rent" : "Sale"}${place ? ` in ${place}` : ""}`;
}

export function suggestDescription(d: FlowData): string {
  const f = d.form;
  const kind = kindOf(d);
  const lines: string[] = [];
  const size = kind === "plot" ? f.plotArea : f.buildUpArea;
  lines.push(
    `${[f.bedrooms, typeLabel(d)].filter(Boolean).join(" ")} available for ${d.purpose === "Rent" ? "rent" : "sale"} in ${f.city || "a good location"}${size ? `, with ${kind === "plot" ? "a plot" : "a built-up"} area of ${Number(size).toLocaleString("en-IN")} sq ft` : ""}.`,
  );
  const rooms = [
    Number(f.bathrooms) > 0 && `${f.bathrooms} bathroom${f.bathrooms === "1" ? "" : "s"}`,
    Number(f.balcony) > 0 && `${f.balcony} balcon${f.balcony === "1" ? "y" : "ies"}`,
    Number(f.garage) > 0 && `parking for ${f.garage}`,
  ].filter(Boolean);
  if (rooms.length) lines.push(`It has ${rooms.join(", ").replace(/, ([^,]*)$/, " and $1")}.`);
  if (f.furnished) lines.push(`${{ "Fully furnished": "Fully furnished", "Semi furnished": "Semi furnished", "Un furnished": "Unfurnished" }[f.furnished] ?? f.furnished}.`);
  if (f.length && f.breadth) lines.push(`The plot measures ${f.length} ft by ${f.breadth} ft.`);
  if (f.roadWidth) lines.push(`Road access of ${f.roadWidth} ft.`);
  if (f.amenities.length) lines.push(`Amenities include ${f.amenities.map((a) => a.title).join(", ")}.`);
  return lines.join(" ");
}

export const WRITE_FOR_ME = "Write it for me";

const LISTING_START: Step[] = [
  {
    key: "purpose",
    label: "Listing for",
    ask: { kind: "text", placeholder: "Sell or rent" },
    question: () => "Are you selling it, or renting it out?",
    chips: () => [{ label: "Sell", icon: "house" }, { label: "Rent out", icon: "key" }],
    accept: (text, d) => {
      const purpose = parsePurpose(text);
      return purpose ? ok({ ...d, purpose }) : no("Would you like to sell it, or rent it out?");
    },
    value: (d) => (d.purpose === "Rent" ? "Rent" : "Sale"),
  },
  {
    key: "type",
    label: "Type",
    ask: { kind: "text", placeholder: "e.g. Villa" },
    question: () => "What type of property is it?",
    chips: (d) => d.types.map((t) => ({ label: t.propertyType, icon: KIND_ICON[resolveKind(t.propertyType)] })),
    accept: (text, d) => {
      const t = clean(text);
      const kind = parseKind(text);
      const type = d.types.find((x) => clean(x.propertyType) === t) ?? (kind ? d.types.find((x) => resolveKind(x.propertyType) === kind) : undefined);
      return type ? ok({ ...d, type }) : no("Which of these fits best?");
    },
    value: (d) => d.type?.propertyType ?? "",
  },
  {
    key: "price",
    label: "Price",
    ask: { kind: "text", placeholder: "e.g. 85 lakh" },
    question: (d) => (d.purpose === "Rent" ? "What's the monthly rent?" : "What price are you asking? You can write it like **85 lakh** or **1.2 crore**."),
    accept: (text, d) => {
      const price = parseMoney(text);
      const min = getMinPrice(d.purpose ?? "Buy");
      if (price === null) return no(d.purpose === "Rent" ? "I need an amount, like **15000**." : "I need an amount, like **85 lakh**.");
      if (price < min) {
        // "85" for a sale almost always means 85 lakh.
        const guess = d.purpose === "Rent" ? price * 1000 : price * 1e5;
        const chips = price > 0 && guess >= min && price < 1000 ? [{ label: d.purpose === "Rent" ? `Yes, ₹${guess.toLocaleString("en-IN")}` : `Yes, ${formatINR(guess)}`, send: String(guess) }] : undefined;
        return no(chips ? `Did you mean ${formatINR(guess)}?` : `The lowest I can list is ₹${min.toLocaleString("en-IN")}${d.purpose === "Rent" ? " a month" : ""}. What's the full amount?`, chips);
      }
      return withForm(d, { price: String(price) });
    },
    value: (d) => (d.form.price ? `₹${Number(d.form.price).toLocaleString("en-IN")}${d.purpose === "Rent" ? " / month" : ""}` : ""),
  },
  {
    key: "location",
    label: "Location",
    ask: { kind: "location", label: "Property location", placeholder: "Search the address or area…" },
    question: () => "Where is it? Start typing and pick the right place from the list.",
    accept: () => no("Pick the place from the list, so buyers see it in the right spot."),
    value: (d) => d.form.location?.address ?? "",
  },
];

const plainText = (key: "city" | "state", label: string, question: string, placeholder: string): Step => ({
  key,
  label,
  ask: { kind: "text", placeholder },
  question: () => question,
  accept: (text, d) => (text.trim().length >= 2 ? withForm(d, { [key]: text.trim() }) : no(question)),
  value: (d) => d.form[key],
});
const CITY = plainText("city", "City", "Which city or town is that in?", "e.g. Kochi");
const STATE = plainText("state", "State", "And which state?", "e.g. Kerala");

const LISTING_END: Step[] = [
  {
    key: "title",
    label: "Title",
    prose: true,
    ask: { kind: "text", placeholder: "e.g. 3 BHK Villa with private courtyard" },
    question: (d) => `Let's give it a title. How about "**${suggestTitle(d)}**"? Use that, or type your own.`,
    chips: () => [{ label: "Use that title", icon: "check", primary: true }],
    accept: (text, d) => {
      const title = /^use (that|this)( title)?$/i.test(text.trim()) ? suggestTitle(d) : text.trim();
      return title.length >= 3 ? withForm(d, { title }) : no(`A few words will do, like "${TITLE_PLACEHOLDER[kindOf(d)].replace(/^e\.g\. /, "")}".`);
    },
    value: (d) => d.form.title,
  },
  {
    key: "description",
    label: "Description",
    prose: true,
    ask: { kind: "text", placeholder: "Layout, condition, nearby landmarks…" },
    question: () => "Almost there. Describe the property in a few lines: its condition, what's nearby, what you love about it. Or I can draft it from what you've told me.",
    chips: () => [{ label: WRITE_FOR_ME, icon: "edit" }],
    accept: (text, d) => {
      const description = text === WRITE_FOR_ME ? suggestDescription(d) : text.trim();
      return description.length >= 10 ? withForm(d, { description }) : no("Could you add a little more? One or two sentences is plenty.");
    },
    value: (d) => d.form.description,
  },
  {
    key: "photos",
    label: "Photos",
    ask: { kind: "photos" },
    question: () => "Last thing: photos! Add at least 4. The first one becomes your cover, so make it the best.",
    accept: () => no("Use the button below to add at least 4 photos."),
    value: (d) => `${d.images.length} photos`,
  },
];

/** The steps that apply given what's been answered so far. */
export function stepsFor(flow: Flow): Step[] {
  const d = flow.data;
  if (flow.kind === "enquiry") return d.pro ? ENQUIRY_STEPS.filter((s) => s.key !== "category") : ENQUIRY_STEPS;
  const fields = d.type ? KIND_FIELDS[kindOf(d)] : [];
  const middle = FIELD_ORDER.filter((k) => fields.includes(k)).map((k) => FIELD_STEPS[k]!);
  const gaps = [flow.done.includes("location") && !d.form.city && CITY, flow.done.includes("location") && !d.form.state && STATE].filter((s): s is Step => !!s);
  return [...LISTING_START, ...gaps, ...middle, ...LISTING_END];
}

export function nextStep(flow: Flow): Step | null {
  return stepsFor(flow).find((s) => !flow.done.includes(s.key)) ?? null;
}

/** Changing the property type changes which details apply, so those are asked
 * again. */
export function afterEdit(flow: Flow, key: string, before: FlowData): Flow {
  if (key === "type" && before.type && resolveKind(before.type.propertyType) !== kindOf(flow.data)) {
    const keep = flow.data.form;
    const form: PropertyFormState = { ...initialFormState, price: keep.price, location: keep.location, city: keep.city, state: keep.state, country: keep.country, title: "", description: "" };
    return { ...flow, data: { ...flow.data, form }, done: flow.done.filter((k) => ["purpose", "type", "price", "location", "photos"].includes(k)) };
  }
  // A sale price makes no sense as a monthly rent, and the other way round.
  if (key === "purpose" && before.purpose && before.purpose !== flow.data.purpose)
    return { ...flow, data: { ...flow.data, form: { ...flow.data.form, price: "", title: "", description: "" } }, done: flow.done.filter((k) => !["price", "title", "description"].includes(k)) };
  return flow;
}
