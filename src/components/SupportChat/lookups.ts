import type { PlaceValue, ProResult, PropertyResult, StatusRow } from "./types";
import type { ProQuery, PropertyQuery } from "./engine/brain";
import { TOWNS, titleCase } from "./engine/parse";
import { resolveKind } from "@/screens/PropertyAddScreen/shared";
import BlogScreenService, { toBlogCard } from "@/services/BlogScreenService";
import EnquiryService, { type EnquiryRecord } from "@/services/EnquiryService";
import LandingScreenService, { toServiceCategoryCard, type ServiceCategoryCard } from "@/services/LandingScreenService";
import MarketplaceScreenService, { toMarketplaceProperty, toMarketplacePropertyDetail, type PropertyRecord, type PropertyTypeRecord } from "@/services/MarketplaceScreenService";
import ProfessionalDashboardService, { type ProfessionalEnquiryRecord, type ProfessionalHomeRecord } from "@/services/ProfessionalDashboardService";
import NotificationService from "@/services/NotificationService";
import ProfessionalsScreenService, { toProfessionalRecord, toProfessionalRecordFromFavorite } from "@/services/ProfessionalsScreenService";
import ProjectsService, { type ProjectRecord } from "@/services/ProjectsService";
import { getPropertyConsultant } from "@/screens/MarketplaceScreen/data";
import type { ProfessionalRecord } from "@/screens/ProfessionalsScreen/data";
import { loadGoogleMapsScript, type GoogleMapsGeocodeResult } from "@/utils/loadGoogleMapsScript";
import { parseAddressComponents } from "@/components/LocationMapPicker";

/** Null means the request failed, which is not the same as "nothing found". */
type Result<T> = Promise<T | null>;

let categories: ServiceCategoryCard[] | null = null;
let propertyTypes: PropertyTypeRecord[] | null = null;

export async function getCategories(): Result<ServiceCategoryCard[]> {
  if (categories) return categories;
  const res = await LandingScreenService.getServiceCategories();
  if (!res.success || !res.data?.status || !res.data.data.length) return null;
  categories = res.data.data.map(toServiceCategoryCard);
  return categories;
}

export async function getPropertyTypes(): Result<PropertyTypeRecord[]> {
  if (propertyTypes) return propertyTypes;
  const res = await MarketplaceScreenService.getPropertyTypes();
  if (!res.success || !res.data?.status || !res.data.data.length) return null;
  propertyTypes = res.data.data;
  return propertyTypes;
}

function toPlace(result: GoogleMapsGeocodeResult): PlaceValue {
  const { lat, lng } = result.geometry.location;
  return { address: result.formatted_address, lat: lat(), lng: lng(), ...parseAddressComponents(result.address_components) };
}

function townPlace(name: string): PlaceValue | null {
  const spot = TOWNS[name.trim().toLowerCase()];
  if (!spot) return null;
  const city = titleCase(name.trim());
  return { address: `${city}, India`, lat: spot[0], lng: spot[1], city, country: "India" };
}

/** Full address for a typed place, via Google; known towns still resolve if
 * Maps can't load. */
export async function geocode(request: { placeId: string } | { address: string } | { location: { lat: number; lng: number } }): Result<PlaceValue> {
  try {
    const google = await loadGoogleMapsScript();
    const query = "address" in request && !/india/i.test(request.address) ? { address: `${request.address}, India` } : request;
    const found = await new Promise<PlaceValue | null>((resolve) => {
      // The callback never fires if the key is refused, so don't wait forever.
      const timer = setTimeout(() => resolve(null), 6000);
      new google.maps.Geocoder().geocode(query, (results, status) => {
        clearTimeout(timer);
        resolve(status === "OK" && results?.[0] ? toPlace(results[0]) : null);
      });
    });
    if (found) return found;
  } catch {
    // Falls through to the built-in towns.
  }
  return "address" in request ? townPlace(request.address) : null;
}

// Places picked from the list, so a search uses the exact spot rather than
// looking the name up again and perhaps finding another one.
const picked = new Map<string, { lat: number; lng: number }>();

/** Remembers a picked place and returns the short name to call it by. */
export function rememberPlace(place: PlaceValue): string {
  const parts = place.address.split(",").map((s) => s.trim()).filter(Boolean);
  // Skips door numbers and map codes such as "28G7+4X".
  const name = (parts.find((s) => !/\d/.test(s)) ?? place.city ?? parts[0] ?? "").toLowerCase();
  picked.set(name, { lat: place.lat, lng: place.lng });
  return name;
}

async function coordsFor(place: string): Promise<{ lat: number; lng: number } | null> {
  return picked.get(place.toLowerCase()) ?? townPlace(place) ?? (await geocode({ address: place }));
}

export interface SearchResult<T> {
  items: T[];
  total: number;
  /** True when nothing matched in the place itself and these are close by. */
  nearby: boolean;
  /** The place couldn't be found on the map. */
  unknownPlace?: boolean;
  /** Found but not shown yet, for "show me more". */
  rest: T[];
  /** The next page to ask for, or null when that was the last. */
  nextPage: number | null;
}

/** How many cards are shown at a time. */
export const SHOWN = 6;

const NOWHERE = { items: [], total: 0, nearby: false, unknownPlace: true, rest: [], nextPage: null };

// Some listings were entered with a size like "4 sq ft". Better none than wrong.
const REAL_SQFT = 50;
/** "4_PLUS_BHK" is four or more, not exactly four. */
const bedsLabel = (beds: number, raw?: string) => (/plus/i.test(raw ?? "") ? `${beds}+` : String(beds));

function toPropertyResult(record: PropertyRecord, purpose: "Buy" | "Rent"): PropertyResult {
  const p = toMarketplaceProperty(record, purpose);
  const meta = [p.beds ? `${bedsLabel(p.beds, record.bedrooms)} BHK` : null, p.area >= REAL_SQFT ? `${p.area.toLocaleString("en-IN")} sq ft` : null, p.category !== "Property" ? p.category : null].filter(Boolean).join(" · ");
  return {
    id: p.id,
    slug: p.propertySlug ?? "",
    purpose,
    amount: record.price ?? 0,
    title: p.title,
    location: p.city || p.location,
    price: purpose === "Rent" ? `${p.price} / month` : p.price,
    meta,
    img: p.img,
    href: `/realty?property=${encodeURIComponent(p.propertySlug ?? "")}`,
  };
}

export async function searchProperties(q: PropertyQuery, pageNo = 1): Result<SearchResult<PropertyResult>> {
  const purpose = q.purpose ?? "Buy";
  const [spot, types] = await Promise.all([q.place ? coordsFor(q.place) : null, q.kind ? getPropertyTypes() : null]);
  if (q.place && !spot) return NOWHERE;
  const type = q.kind ? types?.find((t) => resolveKind(t.propertyType) === q.kind) : undefined;
  const res = await MarketplaceScreenService.getPropertiesFilter(
    pageNo,
    {
      // The server ignores `max` unless `min` is above zero.
      min: q.min || (q.max ? 1 : null),
      max: q.max,
      address: null,
      latitude: spot?.lat ?? null,
      longitude: spot?.lng ?? null,
      featured: false,
      bedrooms: q.beds ? (q.beds >= 5 ? "4_PLUS_BHK" : `${q.beds}_BHK`) : null,
      bathrooms: null,
      cities: null,
      propertyType: type?._id ?? null,
    },
    purpose,
  );
  if (!res.success || !res.data?.status) return null;
  const page = res.data.data[0];
  const exact = page?.data ?? [];
  // Nearby ones come back without the budget applied.
  const affordable = (r: PropertyRecord) => (!q.min || r.price >= q.min) && (!q.max || r.price <= q.max);
  const records = exact.length || pageNo > 1 ? exact : (res.data.nearby ?? []).filter(affordable);
  const all = records.map((r) => toPropertyResult(r, purpose));
  return {
    items: all.slice(0, SHOWN),
    rest: all.slice(SHOWN),
    total: exact.length ? (page?.totalCount?.total_rows ?? exact.length) : records.length,
    nearby: exact.length === 0 && records.length > 0,
    nextPage: exact.length > 0 && pageNo < (page?.totalPages ?? 1) ? pageNo + 1 : null,
  };
}

export function categoryForTrade(list: ServiceCategoryCard[], trade: string): ServiceCategoryCard | undefined {
  const t = trade.toLowerCase();
  // "vaastu" is also spelt "vastu" in category names.
  return list.find((c) => c.name.toLowerCase().includes(t)) ?? (t === "vaastu" ? list.find((c) => /vast/i.test(c.name)) : undefined);
}

function toProResult(p: ProfessionalRecord): ProResult {
  return {
    name: p.name,
    profession: p.profession,
    location: p.location,
    avatar: p.avatar,
    verified: !!p.verified,
    slug: p.slug,
    userId: p.userId,
    meta: [p.rating ? `★ ${Number(p.rating).toFixed(1)}` : null, p.experience ? `${p.experience} yrs` : null, p.price !== "Contact" ? `${p.price}/${p.priceUnit}` : null].filter(Boolean).join(" · "),
  };
}

export async function searchPros(q: ProQuery, pageNo = 1): Result<SearchResult<ProResult> & { category?: ServiceCategoryCard }> {
  const [list, spot] = await Promise.all([getCategories(), q.place ? coordsFor(q.place) : null]);
  if (q.place && !spot) return NOWHERE;
  const category = q.trade && list ? categoryForTrade(list, q.trade) : undefined;
  // Searching without the trade would return unrelated people.
  if (q.trade && !category) return list ? { ...NOWHERE, unknownPlace: false } : null;
  const res = await ProfessionalsScreenService.getProfessionalsFilter(
    pageNo,
    { category: category?.id, lat: spot?.lat, long: spot?.lng },
    { rating: "", minExperience: "", maxExperience: "", professionalType: "" },
  );
  if (!res.success || !res.data?.status) return null;
  const page = res.data.data[0];
  const all = (page?.data ?? []).map((r) => toProResult(toProfessionalRecord(r)));
  const total = page?.totalCount?.total_rows ?? all.length;
  // This route has no page count, so go by how many a full page holds.
  const more = all.length > 0 && pageNo * all.length < total;
  return { items: all.slice(0, SHOWN), rest: all.slice(SHOWN), total, nearby: false, category, nextPage: more ? pageNo + 1 : null };
}

function shortDate(iso?: string): string {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "";
}

const shorten = (text: string, max = 70) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/** Every page of a list, up to a sensible limit. `load` returns null when the
 * request failed; that only matters for the first page. */
async function everyPage<T>(load: (page: number) => Promise<T[] | null>, idOf: (item: T) => string, pageSize = 1, limit = 6): Result<T[]> {
  const all = new Map<string, T>();
  for (let page = 1; page <= limit; page++) {
    const items = await load(page);
    if (!items) return page === 1 ? null : [...all.values()];
    const before = all.size;
    items.forEach((x) => all.set(idOf(x), x));
    // Some routes repeat their last page for ever.
    if (all.size === before || items.length < pageSize) break;
  }
  return [...all.values()];
}

// ── homeowner's enquiries ─────────────────────────────────────────────────

export const allEnquiries = (): Result<EnquiryRecord[]> =>
  everyPage(
    async (page) => {
      const res = await EnquiryService.getEnquiries(page);
      return res.success && res.data?.status ? (res.data.data?.[0]?.enquires?.[0]?.data ?? []) : null;
    },
    (e) => e._id,
    5,
  );

export function enquiryState(e: EnquiryRecord): "completed" | "project" | "refused" | "declined" | "responded" | "waiting" {
  const response = e.professionalResponse?.[0];
  if (e.status === "project-completed") return "completed";
  if (e.status === "project-initiated") return "project";
  if (response?.responseText === "rejected") return "refused";
  if (response?.userReject) return "declined";
  return response ? "responded" : "waiting";
}

const ENQUIRY_STATUS: Record<ReturnType<typeof enquiryState>, [string, StatusRow["tone"]]> = {
  completed: ["Completed", "good"],
  project: ["In progress", "info"],
  refused: ["Declined by professional", "bad"],
  declined: ["You declined", "bad"],
  responded: ["Response received", "good"],
  waiting: ["Waiting for responses", "wait"],
};

export function enquiryRow(e: EnquiryRecord): StatusRow {
  const [status, tone] = ENQUIRY_STATUS[enquiryState(e)];
  return { title: e.enquiryParentCategoryName || e.enquiryCategoryName || "Direct enquiry", sub: [shortDate(e.enquiryDate), shorten(e.requirement ?? "")].filter(Boolean).join(" · "), status, tone, href: "/enquiries" };
}

export async function myEnquiries(): Result<{ rows: StatusRow[]; responses: number }> {
  const list = await allEnquiries();
  if (!list) return null;
  // The list says there's a response, but not whether it was accepted already.
  const accepted = new Set<string>();
  await Promise.all(
    list
      .filter((e) => enquiryState(e) === "responded")
      .slice(0, 8)
      .map(async (e) => {
        const res = await EnquiryService.getResponseDetail(e._id);
        if (res.data?.data?.[0]?.userAccepted) accepted.add(e._id);
      }),
  );
  const open = (e: EnquiryRecord) => enquiryState(e) === "responded" && !accepted.has(e._id);
  const rows = [...list].sort((a, b) => Number(open(b)) - Number(open(a))).map((e): StatusRow => (accepted.has(e._id) ? { ...enquiryRow(e), status: "Accepted, starting soon", tone: "info" } : enquiryRow(e)));
  return { rows, responses: list.filter(open).length };
}

// ── projects ──────────────────────────────────────────────────────────────

export async function allProjects(): Result<{ ongoing: ProjectRecord[]; completed: ProjectRecord[] }> {
  const all = await everyPage<{ done: boolean; project: ProjectRecord }>(
    async (page) => {
      const res = await ProjectsService.getMyProjects(page);
      if (!res.success || !res.data?.status) return null;
      const g = res.data.data?.[0];
      return [...(g?.ongoing ?? []).map((project) => ({ done: false, project })), ...(g?.completed ?? []).map((project) => ({ done: true, project }))];
    },
    (x) => x.project._id,
  );
  return all && { ongoing: all.filter((x) => !x.done).map((x) => x.project), completed: all.filter((x) => x.done).map((x) => x.project) };
}

export function projectRow(p: ProjectRecord): StatusRow {
  return {
    title: p.projectName,
    sub: [p.location && shorten(p.location, 50), p.endDate && `ends ${shortDate(p.endDate)}`].filter(Boolean).join(" · "),
    status: p.projectStatus,
    tone: /complete/i.test(p.projectStatus) ? "good" : "info",
    href: `/projects?project=${encodeURIComponent(p.projectSlug)}`,
  };
}

export async function myProjects(): Result<{ rows: StatusRow[]; ongoing: number }> {
  const all = await allProjects();
  return all && { rows: [...all.ongoing, ...all.completed].map(projectRow), ongoing: all.ongoing.length };
}

// ── listings ──────────────────────────────────────────────────────────────

export interface Listing {
  record: PropertyRecord;
  purpose: "Buy" | "Rent";
}

export async function allListings(): Result<Listing[]> {
  const load = (purpose: "Buy" | "Rent") =>
    everyPage(
      async (page) => {
        const res = await MarketplaceScreenService.getMyProperties(purpose, page);
        return res.success && res.data?.status ? (res.data.data?.[0]?.data ?? []) : null;
      },
      (r) => r.propertySlug,
    );
  const [buy, rent] = await Promise.all([load("Buy"), load("Rent")]);
  if (!buy && !rent) return null;
  return [...(buy ?? []).map((record): Listing => ({ record, purpose: "Buy" })), ...(rent ?? []).map((record): Listing => ({ record, purpose: "Rent" }))];
}

export function listingRow({ record, purpose }: Listing): StatusRow {
  const p = toMarketplaceProperty(record, purpose);
  const sold = record.status === "Sold Out";
  const live = record.status === "Listed";
  return {
    title: p.title,
    sub: `${purpose === "Rent" ? "For rent" : "For sale"} · ${p.price}`,
    status: sold ? "Sold out" : live ? "Live" : "Pending approval",
    tone: sold ? "bad" : live ? "good" : "wait",
    href: `/property/my?property=${encodeURIComponent(record.propertySlug)}&purpose=${purpose}`,
  };
}

export const myListings = async (): Result<StatusRow[]> => (await allListings())?.map(listingRow) ?? null;

// ── professional's enquiries and projects ─────────────────────────────────

export type ProEnquiry = { enquiry: ProfessionalEnquiryRecord; kind: "job" | "direct" };

export const allProEnquiries = (): Result<ProEnquiry[]> =>
  everyPage(
    async (page) => {
      const res = await ProfessionalDashboardService.getEnquiries(page);
      if (!res.success || !res.data?.status) return null;
      const g = res.data.data?.[0];
      return [...(g?.directEnquires?.[0]?.data ?? []).map((enquiry): ProEnquiry => ({ enquiry, kind: "direct" })), ...(g?.jobEnquiries?.[0]?.data ?? []).map((enquiry): ProEnquiry => ({ enquiry, kind: "job" }))];
    },
    (x) => x.enquiry._id,
  );

/** Same rules as the enquiry card in the workspace, in the same order. */
export function proEnquiryState(e: ProfessionalEnquiryRecord): "accepted" | "waiting" | "replied" | "project" | "refused" | "declined" {
  const r = e.professionalResponse?.[0];
  if (r?.userReject) return "refused";
  if (e.projectInfo?.length) return "project";
  if (r?.userAccepted) return "accepted";
  if (r?.responseText === "rejected" || r?.response === false || r?.response === "false") return "declined";
  return r?.responseText || r?.response ? "replied" : "waiting";
}

const PRO_STATUS: Record<ReturnType<typeof proEnquiryState>, [string, StatusRow["tone"]]> = {
  accepted: ["Accepted: start the project", "good"],
  waiting: ["Waiting for your reply", "wait"],
  replied: ["Replied, awaiting customer", "info"],
  project: ["Project started", "info"],
  refused: ["Customer declined", "bad"],
  declined: ["You declined", "bad"],
};
const PRO_ORDER = Object.keys(PRO_STATUS);

export function proEnquiryRow(e: ProfessionalEnquiryRecord, kind: "job" | "direct"): StatusRow {
  const state = proEnquiryState(e);
  const [status, tone] = PRO_STATUS[state];
  return {
    title: `${e.customerInfo?.[0]?.name || "Customer"} · ${e.enquiryCategoryName || (kind === "job" ? "Job enquiry" : "Direct enquiry")}`,
    sub: [shortDate(e.createdAt), shorten(e.requirement ?? "")].filter(Boolean).join(" · "),
    status: (state === "project" && e.projectInfo?.[0]?.projectStatus) || status,
    tone,
    href: `/professional/enquiries${kind === "direct" ? "?tab=direct" : ""}`,
  };
}

export async function proEnquiries(): Result<{ rows: StatusRow[]; waiting: number; accepted: number }> {
  const list = await allProEnquiries();
  if (!list) return null;
  const states = list.map((x) => proEnquiryState(x.enquiry));
  const rows = [...list].sort((a, b) => PRO_ORDER.indexOf(proEnquiryState(a.enquiry)) - PRO_ORDER.indexOf(proEnquiryState(b.enquiry))).map((x) => proEnquiryRow(x.enquiry, x.kind));
  return { rows, waiting: states.filter((x) => x === "waiting").length, accepted: states.filter((x) => x === "accepted").length };
}

export async function proProjects(): Result<StatusRow[]> {
  const res = await ProfessionalDashboardService.getProjects();
  if (!res.success || !res.data?.status) return null;
  const g = res.data.data?.[0];
  return [...(g?.ongoing ?? []), ...(g?.completed ?? [])].map((p) => ({
    title: p.projectName,
    sub: [p.customerInfo?.[0]?.name, p.endDate && `ends ${shortDate(p.endDate)}`].filter(Boolean).join(" · "),
    status: p.projectStatus,
    tone: /complete/i.test(p.projectStatus) ? "good" : "info",
    href: "/professional/dashboard",
  }));
}

// ── favourites, notifications, blogs, property details ────────────────────

export async function favourites(): Result<{ properties: PropertyResult[]; pros: ProResult[] }> {
  const [buy, rent, pros] = await Promise.all([MarketplaceScreenService.getFavoriteProperties("Buy"), MarketplaceScreenService.getFavoriteProperties("Rent"), ProfessionalsScreenService.getFavoriteProfessionals(1)]);
  const good = (r: { success: boolean; data: { status: boolean } | null }) => r.success && !!r.data?.status;
  if (![buy, rent, pros].every(good)) return null;
  return {
    properties: [...(buy.data?.data ?? []).map((r) => toPropertyResult(r, "Buy")), ...(rent.data?.data ?? []).map((r) => toPropertyResult(r, "Rent"))],
    pros: (pros.data?.data?.[0]?.data ?? []).map((r) => toProResult(toProfessionalRecordFromFavorite(r))),
  };
}

/** The server only offers a toggle, so look first: saving something twice
 * would quietly remove it. */
export async function save(target: { property: PropertyResult } | { pro: ProResult }): Result<"saved" | "already"> {
  if ("property" in target) {
    const { id, purpose } = target.property;
    const list = await MarketplaceScreenService.getFavoriteProperties(purpose);
    if (!list.success || !list.data?.status) return null;
    if (list.data.data?.some((r) => r._id === id)) return "already";
    const res = await MarketplaceScreenService.toggleFavoriteProperty(id, purpose);
    return res.success && res.data?.status ? "saved" : null;
  }
  const userId = target.pro.userId;
  if (!userId) return null;
  const list = await everyPage(
    async (page) => {
      const res = await ProfessionalsScreenService.getFavoriteProfessionals(page);
      return res.success && res.data?.status ? (res.data.data?.[0]?.data ?? []) : null;
    },
    (r) => r.professionalId,
  );
  if (!list) return null;
  if (list.some((r) => r.professionalId === userId)) return "already";
  const res = await ProfessionalsScreenService.toggleFavoriteProfessional(userId);
  return res.success && res.data?.status ? "saved" : null;
}

export async function notifications(mode: "user" | "professional"): Result<StatusRow[]> {
  const res = await (mode === "professional" ? NotificationService.getProfessionalNotifications() : NotificationService.getUserNotifications());
  if (!res.success || !res.data?.status) return null;
  return (res.data.data ?? []).map((n) => ({ title: n.message, sub: shortDate(n.createdAt) }));
}

export async function latestBlogs(): Result<StatusRow[]> {
  const res = await BlogScreenService.getBlogList(1);
  if (!res.success || !res.data?.status) return null;
  return (res.data.data?.[0]?.data ?? []).map((r) => {
    const card = toBlogCard(r);
    return { title: card.title, sub: shorten(card.excerpt ?? "", 90), href: `/blog?post=${encodeURIComponent(r.slug)}` };
  });
}

export async function propertyDetails(p: PropertyResult): Result<{ rows: [string, string][]; description: string }> {
  const res = await MarketplaceScreenService.getPropertyBySlug(p.slug, p.purpose);
  const record = res.success && res.data?.status ? res.data.data?.[0]?.propertyDetails?.[0] : undefined;
  if (!record) return null;
  const d = toMarketplacePropertyDetail(record, p.purpose);
  const consultant = getPropertyConsultant(d.propertyConsultant);
  const sqft = (n?: number) => (n && n >= REAL_SQFT ? `${n.toLocaleString("en-IN")} sq ft` : "");
  const rows: [string, string][] = [
    ["Price", p.purpose === "Rent" ? `${d.price} / month` : d.price],
    ["Location", d.location.toLowerCase().includes(d.city.toLowerCase()) ? d.location : [d.location, d.city].filter(Boolean).join(", ")],
    ["Type", d.category === "Property" ? "" : d.category],
    ["Rooms", [d.beds && `${bedsLabel(d.beds, record.bedrooms)} bedroom${d.beds === 1 ? "" : "s"}`, d.baths && `${d.baths} bathroom${d.baths === 1 ? "" : "s"}`].filter(Boolean).join(", ")],
    ["Built-up area", sqft(record.buildUpArea)],
    ["Plot area", sqft(d.plotArea)],
    ["Furnishing", d.furnished ?? ""],
    ["Parking", d.garage ? String(d.garage) : ""],
    ["Road width", d.roadWidth ? `${d.roadWidth} ft` : ""],
    ["Maintenance", d.maintenanceCharge ? `₹${d.maintenanceCharge.toLocaleString("en-IN")} / month` : ""],
    ["Amenities", d.amenities.join(", ")],
    ["Consultant", `${consultant.name}, ${consultant.phone}`],
  ];
  return { rows: rows.filter(([, v]) => v), description: shorten(d.desc, 280) };
}

export async function proProfile(): Result<{ home: ProfessionalHomeRecord; verified: boolean; missing: string[] }> {
  const res = await ProfessionalDashboardService.getHome();
  const home = res.data?.data?.[0];
  if (!res.success || !res.data?.status || !home) return null;
  const info = home.professionalInfo?.[0];
  // Same checks as the dashboard's onboarding card.
  const missing = [
    !home.profileImage && "Add a profile photo",
    !info?.description?.trim() && "Write a short description of your work",
    !info?.skills?.length && "List your skills",
    !(info?.workingArea?.trim() && Number(info?.squareFeetRate ?? 0) > 0) && "Set your working area and rate",
  ].filter((x): x is string => !!x);
  return { home, verified: !!info?.verified, missing };
}
