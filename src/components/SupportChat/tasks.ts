import type { ActionId, Ask, Block, Chip, PlaceValue, PropertyResult, StatusRow } from "./types";
import { clean } from "./engine/text";
import { parseDate, parsePhone } from "./engine/parse";
import * as lookups from "./lookups";
import type { UploadedImage } from "@/screens/PropertyAddScreen/shared";
import type { ApiResponse } from "@/services/ApiService";
import EnquiryService, { type EnquiryRecord } from "@/services/EnquiryService";
import MarketplaceScreenService from "@/services/MarketplaceScreenService";
import ProfessionalDashboardService, { type ProfessionalEnquiryRecord } from "@/services/ProfessionalDashboardService";
import ProfessionalGalleryService from "@/services/ProfessionalGalleryService";
import ProjectsService, { type ProjectRecord } from "@/services/ProjectsService";
import { resolveLatLng } from "@/services/ProfileService";

// Jobs the chat does on the user's own account. Each one picks an item, asks
// for what's missing, shows what is about to happen and only then does it.
// The API calls match the ones the full screens make.

export type TaskId = Extract<
  ActionId,
  "review-response" | "edit-enquiry" | "delete-enquiry" | "complete-project" | "rate-project" | "sold-listing" | "delete-listing" | "visit" | "respond-enquiry" | "decline-enquiry" | "start-project" | "add-work"
>;

export interface TaskItem<T = unknown> {
  id: string;
  row: StatusRow;
  data: T;
}

export interface TaskContext<T = unknown> {
  item: TaskItem<T>;
  values: Record<string, string>;
  place?: PlaceValue;
  images: UploadedImage[];
}

export interface TaskEnv {
  /** Properties shown most recently, for "book a visit". */
  properties: PropertyResult[];
  name?: string;
  phone?: string;
}

export interface TaskStep<T = unknown> {
  key: string;
  label: string;
  ask: Ask;
  question: (c: TaskContext<T>) => string;
  chips?: (c: TaskContext<T>) => Chip[];
  when?: (c: TaskContext<T>) => boolean;
  optional?: boolean;
  /** Free writing, which may itself be a question. */
  prose?: boolean;
  parse: (text: string, c: TaskContext<T>) => { value: string } | { error: string };
}

export interface TaskResult {
  ok: boolean;
  statusCode: number;
  message?: string;
}

export interface TaskDef<T = unknown> {
  /** Why a login is needed. Omit when guests may do it too. */
  login?: string;
  pick: string;
  none: { text: string; chips: Chip[] };
  load: (env: TaskEnv) => Promise<TaskItem<T>[] | null>;
  prefill?: (env: TaskEnv) => Record<string, string>;
  /** Shown once an item is chosen. `stop` ends the task there; null means it
   * couldn't be loaded. */
  intro?: (item: TaskItem<T>) => Promise<{ lines: (string | Block)[]; stop?: boolean; chips?: Chip[] } | null>;
  steps: TaskStep<T>[];
  confirm: (c: TaskContext<T>) => { text: string; yes: string };
  run: (c: TaskContext<T>) => Promise<TaskResult>;
  done: (c: TaskContext<T>) => { title: string; text: string; chips: Chip[]; next?: TaskId };
  /** Where to check whether a request that got no reply went through. */
  page?: { label: string; href: string };
}

const define = <T>(def: TaskDef<T>) => def as unknown as TaskDef;

// Property and project routes always send a status; enquiry routes may omit it.
const result = async (work: Promise<ApiResponse<{ status?: boolean; message?: string }>>, strict = false): Promise<TaskResult> => {
  const res = await work;
  return { ok: res.success && (strict ? !!res.data?.status : res.data?.status !== false), statusCode: res.statusCode, message: res.data?.message };
};

const text = (min: number, error: string) => (raw: string) => (raw.trim().length >= min ? { value: raw.trim() } : { error });

const ENQUIRIES: Chip = { label: "Open My Enquiries", href: "/enquiries", icon: "mail" };
const PROJECTS: Chip = { label: "Open My Projects", href: "/projects", icon: "briefcase" };
const LISTINGS: Chip = { label: "Open My Property", href: "/property/my", icon: "house" };
const PRO_ENQUIRIES: Chip = { label: "Open Enquiries", href: "/professional/enquiries", icon: "mail" };

const enquiryItems = async (keep: (e: EnquiryRecord) => boolean) => {
  const all = await lookups.allEnquiries();
  return all?.filter(keep).map((e): TaskItem<EnquiryRecord> => ({ id: e._id, row: lookups.enquiryRow(e), data: e })) ?? null;
};

const underway = (e: EnquiryRecord) => e.status === "project-initiated" || e.status === "project-completed";

type ProItem = { enquiry: ProfessionalEnquiryRecord; kind: "job" | "direct" };

const proItems = async (state: "waiting" | "accepted") => {
  const all = await lookups.allProEnquiries();
  return (
    all
      ?.filter(({ enquiry }) => lookups.proEnquiryState(enquiry) === state)
      .map((data): TaskItem<ProItem> => ({ id: data.enquiry._id, row: lookups.proEnquiryRow(data.enquiry, data.kind), data })) ?? null
  );
};

const customer = (c: { item: TaskItem<ProItem> }) => c.item.data.enquiry.customerInfo?.[0]?.name || "the customer";

const listingItems = async () => {
  const all = await lookups.allListings();
  // Sold ones can't be changed from here; the full page is the same.
  return all?.filter(({ record }) => record.status !== "Sold Out").map((data): TaskItem<lookups.Listing> => ({ id: `${data.purpose}-${data.record.propertySlug}`, row: lookups.listingRow(data), data })) ?? null;
};

const SAME_PLACE = /^(yes|yeah|yep|ok|okay|same|same place|same location|yes same place|keep it|correct)$/;

export const TASKS: Record<TaskId, TaskDef> = {
  "review-response": define<EnquiryRecord>({
    login: "Log in and I'll open the responses to your enquiries.",
    pick: "Which one would you like to read?",
    none: { text: "There's no response waiting for you right now. I'll show it here as soon as you ask again and one has come in.", chips: [{ label: "My enquiries", icon: "mail" }, { label: "Find a professional", icon: "hardhat" }] },
    load: () => enquiryItems((e) => lookups.enquiryState(e) === "responded"),
    intro: async (item) => {
      const res = await EnquiryService.getResponseDetail(item.id);
      const detail = res.success && res.data?.status ? res.data.data?.[0] : undefined;
      if (!detail) return null;
      const from = detail.professionalInfo?.professionalCategoryName;
      const lines = [
        { type: "summary" as const, title: from ? `Response from a professional (${from})` : "Response from a professional", rows: [["Your enquiry", item.data.requirement], ["Their message", detail.responseText || "No message was added."], ...(detail.location ? [["Location", detail.location]] : [])] as [string, string][] },
      ];
      if (detail.userAccepted) return { lines: [...lines, "You've already accepted this one. It becomes a project as soon as the professional sets it up."], stop: true, chips: [{ label: "My projects", icon: "briefcase" }, ENQUIRIES] };
      return { lines };
    },
    steps: [
      {
        key: "decision",
        label: "Decision",
        ask: { kind: "text", placeholder: "Accept or decline" },
        question: () => "Would you like to accept or decline?",
        chips: () => [{ label: "Accept", icon: "check", primary: true }, { label: "Decline", icon: "close" }, { label: "Decide later" }],
        parse: (raw) => {
          const t = clean(raw);
          if (/\b(decline|reject|refuse|no|not|dont)\b/.test(t)) return { value: "Decline" };
          if (/\b(accept|yes|approve|agree|go ahead)\b/.test(t)) return { value: "Accept" };
          return { error: "Shall I **accept** or **decline** it? You can also decide later." };
        },
      },
      {
        key: "reason",
        label: "Reason",
        prose: true,
        when: (c) => c.values.decision === "Decline",
        ask: { kind: "text", placeholder: "e.g. Over my budget" },
        question: () => "What should I tell them as the reason?",
        chips: () => [{ label: "Over my budget" }, { label: "I've chosen someone else" }, { label: "My plans have changed" }],
        parse: text(3, "A short reason is needed, so they know why."),
      },
    ],
    confirm: (c) => (c.values.decision === "Accept" ? { text: "Shall I accept this response? The professional can then start the project.", yes: "Yes, accept" } : { text: "Shall I decline this response? The professional will be told.", yes: "Yes, decline" }),
    run: async (c) => {
      const pro = c.item.data.professionalResponse[0]?.professional;
      if (!pro) return { ok: false, statusCode: 400 };
      return result(c.values.decision === "Accept" ? EnquiryService.acceptResponse(c.item.id, pro) : EnquiryService.rejectResponse(c.item.id, pro, c.values.reason));
    },
    done: (c) =>
      c.values.decision === "Accept"
        ? { title: "Response accepted!", text: "The professional can now set up your project. You'll find it in My Projects.", chips: [PROJECTS] }
        : { title: "Response declined", text: "They've been told, along with your reason.", chips: [{ label: "Find a professional", icon: "hardhat" }, ENQUIRIES] },
    page: { label: "My Enquiries", href: "/enquiries" },
  }),

  "edit-enquiry": define<EnquiryRecord>({
    login: "Log in and I can change your enquiry for you.",
    pick: "Which enquiry should I change?",
    none: { text: "There's no enquiry that can be changed right now. Ones that already became a project are fixed.", chips: [{ label: "Submit an enquiry", icon: "chat" }] },
    load: () => enquiryItems((e) => !underway(e)),
    steps: [
      {
        key: "what",
        label: "Change",
        ask: { kind: "text", placeholder: "Requirement or location" },
        question: () => "What would you like to change?",
        chips: () => [{ label: "Requirement", icon: "edit" }, { label: "Location", icon: "location" }],
        parse: (raw) => (/\b(location|place|area|address)\b/i.test(raw) ? { value: "Location" } : /\b(requirement|details?|description|text|message|budget|size|work)\b/i.test(raw) ? { value: "Requirement" } : { error: "I can change the **requirement** or the **location**. Which one?" }),
      },
      {
        key: "requirement",
        label: "Requirement",
        prose: true,
        when: (c) => c.values.what === "Requirement",
        ask: { kind: "text", placeholder: "Write the new requirement…" },
        question: (c) => `It currently says: "${c.item.data.requirement}". What should it say instead?`,
        parse: text(10, "Could you write a little more? A sentence or two is perfect."),
      },
      {
        key: "place",
        label: "Location",
        when: (c) => c.values.what === "Location",
        ask: { kind: "location", label: "New location", placeholder: "Search the new area…" },
        question: (c) => `It's currently set to ${c.item.data.location}. Where should it be?`,
        parse: () => ({ error: "Pick the new place from the list, please." }),
      },
    ],
    confirm: () => ({ text: "Shall I save this change?", yes: "Yes, save it" }),
    run: async (c) => {
      const e = c.item.data;
      let spot = c.place && { lat: c.place.lat, lng: c.place.lng };
      if (!spot) {
        // The list doesn't carry coordinates. Without them the save would move
        // the enquiry, so stop rather than guess.
        const detail = await EnquiryService.getEnquiryDetail(e._id);
        const coords = detail.data?.data?.locationKey?.coordinates;
        if (!detail.success || !coords) return { ok: false, statusCode: detail.success ? 500 : detail.statusCode, message: "I couldn't load its saved location" };
        spot = resolveLatLng(coords);
      }
      return result(
        EnquiryService.updateEnquiry(e._id, {
          professional: e.professionalInfo?.[0]?._id ?? "",
          levelOneId: e.enquiryParentCategoryId || e.enquiryCategory || "",
          levelOneName: e.enquiryParentCategoryName || e.enquiryCategoryName,
          latitude: spot.lat,
          longitude: spot.lng,
          location: c.place?.address ?? e.location,
          requirement: c.values.requirement ?? e.requirement,
          terms: true,
        }),
      );
    },
    done: () => ({ title: "Enquiry updated!", text: "Professionals will see the new details.", chips: [ENQUIRIES] }),
    page: { label: "My Enquiries", href: "/enquiries" },
  }),

  "delete-enquiry": define<EnquiryRecord>({
    login: "Log in and I can delete it for you.",
    pick: "Which enquiry should I delete?",
    none: { text: "You don't have an enquiry that can be deleted. Ones that already became a project stay with that project.", chips: [{ label: "My enquiries", icon: "mail" }] },
    load: () => enquiryItems((e) => !underway(e)),
    steps: [],
    confirm: () => ({ text: "Delete this enquiry? This can't be undone.", yes: "Yes, delete it" }),
    run: (c) => result(EnquiryService.deleteEnquiry(c.item.id)),
    done: () => ({ title: "Enquiry deleted", text: "Professionals won't see it any more.", chips: [{ label: "Submit an enquiry", icon: "chat" }, ENQUIRIES] }),
    page: { label: "My Enquiries", href: "/enquiries" },
  }),

  "complete-project": define<ProjectRecord>({
    login: "Log in and I'll find your project.",
    pick: "Which project is finished?",
    none: { text: "You don't have an ongoing project to complete. You're asked for a review at the moment a project is marked complete.", chips: [{ label: "My projects", icon: "briefcase" }] },
    load: async () => (await lookups.allProjects())?.ongoing.map((data) => ({ id: data._id, row: lookups.projectRow(data), data })) ?? null,
    steps: [],
    confirm: () => ({ text: "Mark this project as complete? Only do this once all the work is finished, as it can't be undone.", yes: "Yes, it's complete" }),
    run: (c) => result(ProjectsService.completeProject(c.item.id, new Date().toISOString().slice(0, 10)), true),
    done: (c) => ({ title: "Project completed!", text: `Congratulations on finishing ${c.item.row.title}.`, chips: [PROJECTS], next: "rate-project" }),
    page: { label: "My Projects", href: "/projects" },
  }),

  "rate-project": define<ProjectRecord>({
    login: "Log in to leave your review.",
    pick: "Which project is the review for?",
    none: { text: "You can review a professional when you mark their project complete.", chips: [PROJECTS] },
    load: async () => [],
    steps: [
      {
        key: "rating",
        label: "Rating",
        ask: { kind: "text", placeholder: "1 to 5" },
        question: () => "How was the professional's work, out of 5 stars?",
        chips: () => [...["5 stars", "4 stars", "3 stars", "2 stars", "1 star"].map((label): Chip => ({ label, icon: "star" })), { label: "Not now" }],
        parse: (raw) => {
          const stars = /^[★⭐\s]+$/.test(raw) ? String([...raw].filter((ch) => ch === "★" || ch === "⭐").length) : /^(?:.*\s)?([1-5])(?:\s*(?:\/|out of)\s*5)?\s*(?:stars?)?[.!]?$/i.exec(raw.trim())?.[1];
          return stars && Number(stars) >= 1 && Number(stars) <= 5 ? { value: stars } : { error: "I need a whole number from **1** to **5**." };
        },
      },
      {
        key: "review",
        label: "Review",
        prose: true,
        ask: { kind: "text", placeholder: "How did it go?" },
        question: () => "And a few words about how it went? This helps the next homeowner.",
        parse: text(3, "Just a few words is enough."),
      },
    ],
    confirm: () => ({ text: "Shall I post this review?", yes: "Yes, post it" }),
    run: (c) => result(ProjectsService.addProjectRating(c.item.id, Number(c.values.rating), c.values.review), true),
    done: () => ({ title: "Review posted!", text: "Thank you. It really helps other homeowners choose.", chips: [PROJECTS] }),
    page: { label: "My Projects", href: "/projects" },
  }),

  "sold-listing": define<lookups.Listing>({
    login: "Log in and I'll find your listing.",
    pick: "Which listing is sold or rented out?",
    none: { text: "You don't have an active listing to mark as sold out.", chips: [{ label: "My property", icon: "house" }] },
    load: listingItems,
    steps: [],
    confirm: () => ({ text: "Mark this as Sold Out? You can't undo this yourself. Our team would have to reverse it.", yes: "Yes, mark as sold out" }),
    run: (c) => result(MarketplaceScreenService.markPropertySoldOut(c.item.data.record.propertySlug, c.item.data.purpose), true),
    done: (c) => ({ title: "Marked as Sold Out", text: `Well done! ${c.item.row.title} now shows as sold out.`, chips: [LISTINGS, { label: "List another", send: "list my property" }] }),
    page: { label: "My Property", href: "/property/my" },
  }),

  "delete-listing": define<lookups.Listing>({
    login: "Log in and I'll find your listing.",
    pick: "Which listing should I delete?",
    none: { text: "You don't have an active listing to delete.", chips: [{ label: "My property", icon: "house" }] },
    load: listingItems,
    steps: [],
    confirm: () => ({ text: "Delete this listing? This can't be undone. If it has been sold, you can mark it as sold out instead.", yes: "Yes, delete it" }),
    run: (c) => result(MarketplaceScreenService.deleteProperty(c.item.data.record.propertySlug, c.item.data.purpose), true),
    done: () => ({ title: "Listing deleted", text: "It's no longer on HomeDot.", chips: [LISTINGS, { label: "List my property", icon: "house" }] }),
    page: { label: "My Property", href: "/property/my" },
  }),

  visit: define<PropertyResult>({
    pick: "Which property would you like to visit?",
    none: { text: "Happy to arrange that. Let's find the property first, and then I can request the visit for you here.", chips: [{ label: "Find a property", icon: "search", primary: true }, { label: "Browse Realty", href: "/realty", icon: "house" }] },
    load: async (env) => env.properties.map((data) => ({ id: data.id, row: { title: data.title, sub: `${data.location} · ${data.price}` }, data })),
    prefill: (env) => {
      const phone = env.phone && parsePhone(env.phone);
      return { ...(env.name ? { name: env.name } : {}), ...(phone ? { phone } : {}) };
    },
    steps: [
      { key: "name", label: "Name", prose: true, ask: { kind: "text", placeholder: "Your name" }, question: () => "What's your name?", parse: (raw) => (/\p{L}{2,}/u.test(raw) && raw.trim().length <= 60 && !/\d/.test(raw) ? { value: raw.trim().replace(/^(my name is|i am|i'm|this is)\s+/i, "") } : { error: "What name should the consultant ask for?" }) },
      {
        key: "phone",
        label: "Phone",
        ask: { kind: "text", placeholder: "10-digit mobile number", numeric: true },
        question: () => "Which number should the consultant call?",
        parse: (raw) => {
          const value = parsePhone(raw);
          return value ? { value } : { error: "That doesn't look like a full mobile number. I need 10 digits, like **98765 43210**." };
        },
      },
      { key: "message", label: "Note", prose: true, optional: true, ask: { kind: "text", placeholder: "e.g. Saturday morning" }, question: () => "When would suit you? You can add any question too.", chips: () => [{ label: "This weekend" }, { label: "A weekday" }, { label: "Any time" }], parse: text(2, "When would suit you? Or skip this.") },
    ],
    confirm: () => ({ text: "Shall I send this visit request? The consultant will call to fix the time.", yes: "Yes, request the visit" }),
    run: async (c) => {
      const p = c.item.data;
      try {
        const res = await fetch("/api/schedule-visit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: c.values.name, phone: c.values.phone, message: c.values.message ?? "", propertyId: p.id, propertyTitle: p.title, pageUrl: `${window.location.origin}${p.href}` }),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        return { ok: res.ok && !!data.ok, statusCode: res.status, message: data.error };
      } catch {
        return { ok: false, statusCode: 0 };
      }
    },
    done: (c) => ({ title: "Visit requested!", text: `The consultant will call you on ${c.values.phone}.`, chips: [{ label: "Documents to check", send: "what documents to check before buying property" }, { label: "Find a property", icon: "search" }] }),
  }),

  "respond-enquiry": define<ProItem>({
    login: "Log in and I'll open your enquiries.",
    pick: "Which enquiry would you like to reply to?",
    none: { text: "Nothing is waiting for your reply. You're all caught up!", chips: [{ label: "My enquiries", icon: "mail" }, { label: "Get more enquiries", icon: "star" }] },
    load: () => proItems("waiting"),
    intro: async (item) => ({ lines: [{ type: "summary", title: item.row.title, rows: [["They need", item.data.enquiry.requirement], ["Location", item.data.enquiry.location]] }] }),
    steps: [
      {
        key: "message",
        label: "Your reply",
        prose: true,
        ask: { kind: "text", placeholder: "Write your reply…" },
        question: (c) => `What would you like to say to ${customer(c)}? Mentioning when you can visit helps a lot.`,
        parse: text(10, "Could you write a little more? One or two sentences makes a better first impression."),
      },
    ],
    confirm: (c) => ({ text: `Shall I send this to ${customer(c)}?`, yes: "Yes, send it" }),
    run: (c) => result(ProfessionalDashboardService.respondToEnquiry(c.item.id, c.values.message)),
    done: (c) => ({ title: "Reply sent!", text: `If ${customer(c)} accepts, you can start the project.`, chips: [{ label: "Reply to another", send: "respond to enquiry" }, PRO_ENQUIRIES] }),
    page: { label: "Enquiries", href: "/professional/enquiries" },
  }),

  "decline-enquiry": define<ProItem>({
    login: "Log in and I'll open your enquiries.",
    pick: "Which enquiry isn't right for you?",
    none: { text: "There's no open enquiry to decline.", chips: [{ label: "My enquiries", icon: "mail" }] },
    load: () => proItems("waiting"),
    steps: [],
    confirm: (c) => (c.item.data.kind === "job" ? { text: "Ignore this enquiry? The customer isn't told.", yes: "Yes, ignore it" } : { text: `Decline this enquiry? ${customer(c)} will be told, so they can look elsewhere.`, yes: "Yes, decline it" }),
    run: (c) => result(c.item.data.kind === "job" ? ProfessionalDashboardService.ignoreJobEnquiry(c.item.id) : ProfessionalDashboardService.rejectDirectEnquiry(c.item.id)),
    done: (c) => ({ title: c.item.data.kind === "job" ? "Enquiry ignored" : "Enquiry declined", text: "It's off your waiting list.", chips: [{ label: "New enquiries", icon: "mail" }] }),
    page: { label: "Enquiries", href: "/professional/enquiries" },
  }),

  "start-project": define<ProItem>({
    login: "Log in and I'll find the enquiries that were accepted.",
    pick: "Which one shall we start?",
    none: { text: "No accepted enquiry is waiting to be started. Once a customer accepts your reply, you can start the project here.", chips: [{ label: "New enquiries", icon: "mail" }] },
    load: () => proItems("accepted"),
    steps: [
      { key: "name", label: "Project name", prose: true, ask: { kind: "text", placeholder: "e.g. Kitchen for Anil" }, question: () => "What should we call the project?", parse: text(2, "What should we call it?") },
      {
        key: "place",
        label: "Location",
        ask: { kind: "location", label: "Project location", placeholder: "Or search another place…" },
        question: (c) => (c.item.data.enquiry.location ? `Is the work at ${c.item.data.enquiry.location}?` : "Where is the work?"),
        chips: (c) => (c.item.data.enquiry.location ? [{ label: "Yes, same place", icon: "check" }] : []),
        parse: (raw, c) => (SAME_PLACE.test(clean(raw)) && c.item.data.enquiry.location ? { value: c.item.data.enquiry.location } : { error: "Pick the place from the list, please." }),
      },
      {
        key: "start",
        label: "Start date",
        ask: { kind: "text", placeholder: "e.g. 15 January" },
        question: () => "When does the work start?",
        chips: () => [{ label: "Today" }, { label: "Tomorrow" }, { label: "Next week" }],
        parse: (raw) => {
          const value = parseDate(raw);
          if (!value) return { error: "I need a date, like **15 January** or **15/01/2027**." };
          return value < parseDate("today")! ? { error: "The start date can't be in the past. Which date shall I use?" } : { value };
        },
      },
      {
        key: "end",
        label: "End date",
        ask: { kind: "text", placeholder: "e.g. 3 months" },
        question: () => "And when should it be finished? A date, or a length like **3 months**.",
        chips: () => [{ label: "1 month" }, { label: "3 months" }, { label: "6 months" }],
        parse: (raw, c) => {
          const value = parseDate(raw, c.values.start);
          if (!value) return { error: "I need a date or a length, like **30 April** or **3 months**." };
          return value < c.values.start ? { error: "That's before the start date. When should it finish?" } : { value };
        },
      },
      { key: "photos", label: "Photos", ask: { kind: "photos", min: 1 }, question: () => "Last thing: add at least one photo of the site or your work.", parse: () => ({ error: "Use the button below to add at least one photo." }) },
    ],
    confirm: () => ({ text: "Shall I create this project?", yes: "Yes, start the project" }),
    run: (c) => result(ProfessionalDashboardService.initiateProject(c.item.id, { projectName: c.values.name, location: c.values.place, startDate: c.values.start, endDate: c.values.end, projectImages: c.images.map((i) => i.id) })),
    done: (c) => ({ title: "Project started!", text: `${c.values.name} is now on your dashboard.`, chips: [{ label: "My projects", icon: "briefcase" }, { label: "Open Dashboard", href: "/professional/dashboard", icon: "grid" }] }),
    page: { label: "Dashboard", href: "/professional/dashboard" },
  }),

  "add-work": define<null>({
    login: "Log in and I can add it to your Workfolio.",
    pick: "",
    none: { text: "", chips: [] },
    load: async () => [{ id: "new", row: { title: "New work" }, data: null }],
    steps: [
      { key: "place", label: "Location", ask: { kind: "location", label: "Where was the work?", placeholder: "Search the area…" }, question: () => "Where was the work done?", parse: () => ({ error: "Pick the place from the list, please." }) },
      { key: "photos", label: "Photos", ask: { kind: "photos", min: 1 }, question: () => "Now add your photos. One is enough, but more tell a better story.", parse: () => ({ error: "Use the button below to add at least one photo." }) },
    ],
    confirm: () => ({ text: "Shall I add this to your Workfolio?", yes: "Yes, add it" }),
    // The gallery has no separate location: the address is stored as its name.
    run: (c) => result(ProfessionalGalleryService.addProject({ projectName: c.values.place, projectImages: c.images.map((i) => i.id) })),
    done: () => ({ title: "Added to your Workfolio!", text: "Customers can see it on your profile.", chips: [{ label: "Open Workfolio", href: "/professional/workfolio", icon: "briefcase" }, { label: "Add more", send: "add work photos" }] }),
    page: { label: "Workfolio", href: "/professional/workfolio" },
  }),
};

export const isTask = (action: ActionId): action is TaskId => action in TASKS;

export const taskSteps = (def: TaskDef, c: TaskContext) => def.steps.filter((s) => !s.when || s.when(c));

const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth"];

/** "the second one", "2", "#3", "last" → a position in a list of `length`.
 * Null when none is named, -1 when it's past the end. */
export function parsePosition(raw: string, length: number): number | null {
  const t = clean(raw);
  if (/\blast( one)?\b/.test(t)) return length - 1;
  const word = ORDINALS.findIndex((o) => new RegExp(`\\b${o}\\b`).test(t));
  const digit = /\b(\d)(?:st|nd|rd|th)\b/.exec(t) ?? /\b(?:number|no|option)\.? ?(\d)\b/.exec(t) ?? /^(\d)$/.exec(t);
  const at = word >= 0 ? word : digit ? Number(digit[1]) - 1 : null;
  return at === null ? null : at >= 0 && at < length ? at : -1;
}

const IGNORED = new Set("the a an my for in of and to at on enquiry enquiries project property listing delete remove edit change mark sold out complete finish finished reply respond response accept decline reject ignore visit book schedule one that this please want sale rent with".split(" "));

/** The one item a message names, by position or by its words. Null when it
 * could be more than one: the chat asks instead of guessing. */
export function chooseItem(raw: string, items: TaskItem[]): TaskItem | null {
  const at = parsePosition(raw, items.length);
  if (at !== null) return items[at] ?? null;
  const words = clean(raw).split(" ").filter((w) => w.length > 2 && !IGNORED.has(w));
  if (!words.length) return null;
  const scored = items.map((item) => {
    const own = clean(`${item.row.title} ${item.row.sub ?? ""}`).split(/[\s.-]+/);
    return { item, hits: words.filter((w) => own.some((o) => o === w || (w.length >= 4 && o.startsWith(w)))).length };
  });
  const best = Math.max(...scored.map((s) => s.hits));
  const top = scored.filter((s) => s.hits === best);
  return best > 0 && top.length === 1 ? top[0].item : null;
}
