import type { ActionId, Ask, Block, ChatMode, Chip, Message, PlaceValue, PropertyResult, ProResult, StatusRow, Topic } from "./types";
import { decide, looksLikeQuestion, type ProQuery, type PropertyQuery } from "./engine/brain";
import { parseReference, refinePro, refineProperty, wantsMore } from "./engine/refine";
import { clean } from "./engine/text";
import { formatINR, parseBeds, parseBudget, parseKind, parsePlace, parsePurpose, parseTrade, titleCase } from "./engine/parse";
import { acceptPlace, afterEdit, newFlow, nextStep, stepsFor, type Flow, type FlowData, type Step } from "./flows";
import * as lookups from "./lookups";
import { chooseItem, isTask, parsePosition, TASKS, taskSteps, type TaskContext, type TaskDef, type TaskId, type TaskItem } from "./tasks";
import { buildPropertyPayload, type UploadedImage } from "@/screens/PropertyAddScreen/shared";
import type { CreatePropertyAmenity } from "@/services/MarketplaceScreenService";
import MarketplaceScreenService from "@/services/MarketplaceScreenService";
import EnquiryService from "@/services/EnquiryService";
import ProfessionalsScreenService from "@/services/ProfessionalsScreenService";

export interface ChatState {
  messages: Message[];
  typing: boolean;
  chips: Chip[];
  /** Opening tiles rather than a row of quick replies. */
  menu: boolean;
  ask: Ask;
  /** Id of the last message of the user's that has been read. */
  seen: number;
  /** An enquiry or listing has answers in it that would be lost. */
  drafting: boolean;
  progress: { done: number; total: number; label: string } | null;
}

export interface ChatEnv {
  isLoggedIn: () => boolean;
  firstName: () => string | undefined;
  /** The signed-in user's details, so they needn't be typed again. */
  profile?: () => { name?: string; phone?: string };
  openLogin: () => void;
  go: (href: string) => void;
  /** Multiplies typing pauses. Tests pass 0. */
  pace?: number;
}

const PLACEHOLDER: Ask = { kind: "text", placeholder: "Type your message…" };

const MENU: Record<ChatMode, Chip[]> = {
  user: [
    { label: "Find a property", icon: "search" },
    { label: "Find a professional", icon: "hardhat" },
    { label: "Submit enquiry", icon: "chat" },
    { label: "List my property", icon: "house" },
    { label: "My enquiries", icon: "mail" },
    { label: "My projects", icon: "briefcase" },
    { label: "My favourites", icon: "heart" },
    { label: "Talk to our team", send: "contact support", icon: "phone" },
  ],
  professional: [
    { label: "New enquiries", icon: "mail" },
    { label: "Reply to an enquiry", send: "respond to enquiry", icon: "chat" },
    { label: "Start a project", icon: "hardhat" },
    { label: "My projects", icon: "briefcase" },
    { label: "Am I verified?", icon: "verified" },
    { label: "Get more enquiries", icon: "star" },
    { label: "Add work photos", icon: "camera" },
    { label: "Talk to our team", send: "contact support", icon: "phone" },
  ],
};

const CANCEL = /^(cancel|stop|exit|quit|end|never ?mind|leave it|forget it|cancel (it|this|that|enquiry|listing|the enquiry|the listing))$/;
const BACK = /^(back|go back|previous|undo)$/;

const WHERE: Ask = { kind: "location", label: "Search an area", placeholder: "Type a town or area…", loose: true };
const NOT_NOW = /^(not now|decide later|later|maybe later|no thanks)$/;
const YES = /^(yes|yeah|yep|ok|okay|sure|confirm|go ahead|do it|send|send it|submit|correct|perfect|try again)( please)?$/;
const HOW = /^(how|what|whats|where|when|why|who|which|can i|could i|is it possible|steps|explain)\b/;

const START: ChatState = { messages: [], typing: false, chips: [], menu: false, ask: PLACEHOLDER, seen: 0, drafting: false, progress: null };

type Pending =
  | { type: "property"; query: PropertyQuery; need: "purpose" | "place" }
  | { type: "pro"; query: ProQuery; need: "trade" | "place" }
  | { type: "login"; resume: () => Promise<void> };

/** A job on the user's account that is under way (see tasks.ts). */
interface ActiveTask {
  id: TaskId;
  def: TaskDef;
  items: TaskItem[];
  /** Null while the user is still choosing one. */
  context: TaskContext | null;
  done: string[];
  current: string | "pick" | "confirm";
}

type Shown = { type: "property"; items: PropertyResult[] } | { type: "pro"; items: ProResult[] };

/** The last search, so it can be narrowed or continued. */
type LastSearch = ({ type: "property"; query: PropertyQuery } | { type: "pro"; query: ProQuery }) & { more?: { rest: PropertyResult[] | ProResult[]; nextPage: number | null; seen: Set<string> } };

type Line = string | Block;

/** One chat, start to finish. Everything it knows lives in this object and is
 * never stored: closing the chat destroys it, and with it the history. */
export class Conversation {
  private state: ChatState = START;
  private listeners = new Set<() => void>();
  private env: ChatEnv | null = null;
  // Bumped on destroy, so replies still on their way are dropped.
  private session = 0;
  private queue: Promise<void> = Promise.resolve();
  private nextId = 1;
  private flow: Flow | null = null;
  private editing: string | null = null;
  private pending: Pending | null = null;
  private about: string | undefined;
  private misses = 0;
  private task: ActiveTask | null = null;
  private search: LastSearch | null = null;
  private shown: Shown | null = null;
  /** The property last talked about, for "visit it". */
  private focus: PropertyResult | null = null;
  private previews = new Set<string>();

  constructor(readonly mode: ChatMode) {}

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  getState = () => this.state;

  start(env: ChatEnv) {
    this.env = env;
    this.state = START;
    this.run(() => this.greet());
  }

  destroy() {
    this.session++;
    this.env = null;
    this.queue = Promise.resolve();
    this.flow = null;
    this.editing = null;
    this.pending = null;
    this.about = undefined;
    this.misses = 0;
    this.task = null;
    this.search = null;
    this.shown = null;
    this.focus = null;
    this.previews.forEach((url) => URL.revokeObjectURL(url));
    this.previews.clear();
    this.set(START);
  }

  /** The user's own words, typed or from a quick reply. */
  send(text: string, meaning = text) {
    const shown = text.trim();
    if (!shown || !this.env) return;
    this.addUser(shown);
    this.run(() => this.handle(meaning.trim()));
  }

  tap(chip: Chip) {
    if (chip.href) this.env?.go(chip.href);
    else this.send(chip.label, chip.send ?? chip.label);
  }

  pickPlace(place: PlaceValue) {
    this.addUser(place.address);
    this.run(async () => {
      if (this.task?.context) {
        const step = this.taskStep();
        if (step?.ask.kind !== "location") return;
        this.task.context.place = place;
        return this.taskAnswer(step.key, place.address);
      }
      const pending = this.pending;
      if (!this.flow && pending && pending.type !== "login" && pending.need === "place") {
        this.pending = null;
        const name = lookups.rememberPlace(place);
        return pending.type === "property" ? this.findProperty({ ...pending.query, place: name }, true) : this.findPro({ ...pending.query, place: name }, true);
      }
      const step = this.currentStep();
      if (!this.flow || step?.ask.kind !== "location") return;
      const before = this.flow.data;
      await this.advance(acceptPlace(this.flow.kind, before, place), step.key, before);
    });
  }

  pickAmenities(amenities: CreatePropertyAmenity[]) {
    this.addUser(amenities.map((a) => a.title).join(", "));
    this.run(async () => {
      if (!this.flow || this.currentStep()?.key !== "amenities") return;
      const before = this.flow.data;
      await this.advance({ ...before, form: { ...before.form, amenities } }, "amenities", before);
    });
  }

  pickPhotos(images: UploadedImage[]) {
    this.addUser(`${images.length} photo${images.length === 1 ? "" : "s"} added`);
    this.run(async () => {
      if (this.task?.context) {
        const step = this.taskStep();
        if (step?.ask.kind !== "photos") return;
        this.task.context.images = images;
        return this.taskAnswer(step.key, `${images.length} photo${images.length === 1 ? "" : "s"}`);
      }
      if (!this.flow || this.currentStep()?.key !== "photos") return;
      const before = this.flow.data;
      await this.advance({ ...before, images }, "photos", before);
    });
  }

  /** Preview URLs are released when the chat closes. */
  trackPreview(url: string) {
    this.previews.add(url);
  }

  currentImages(): UploadedImage[] {
    return this.task?.context?.images ?? this.flow?.data.images ?? [];
  }

  enquireWith(pro: ProResult) {
    if (!pro.userId) return;
    this.addUser(`Send an enquiry to ${pro.name}`);
    const target = { name: pro.name, userId: pro.userId };
    this.run(() => this.unlessBusy(() => this.startEnquiry({ pro: target })));
  }

  saveProperty(property: PropertyResult) {
    this.addUser(`Save ${property.title}`);
    this.run(() => this.save({ property }));
  }

  savePro(pro: ProResult) {
    this.addUser(`Save ${pro.name}`);
    this.run(() => this.save({ pro }));
  }

  visitProperty(property: PropertyResult) {
    this.addUser(`Visit ${property.title}`);
    this.run(() => this.unlessBusy(() => this.startVisit(property)));
  }

  /** Back to everything the chat can do, from the header. */
  explore() {
    this.addUser("Explore");
    this.run(() => this.unlessBusy(() => this.showMenu()));
  }

  /** A row tapped in a "which one?" list. */
  pickRow(id: string, title: string) {
    this.addUser(title);
    this.run(async () => {
      const item = this.task?.current === "pick" ? this.task.items.find((x) => x.id === id) : undefined;
      if (item) return this.beginTask(item);
      await this.say(["We've moved on from that list. Tell me what you'd like to do and I'll bring up a fresh one."]);
    });
  }

  viewPro(pro: ProResult) {
    const href = `/professionals?professional=${encodeURIComponent(pro.slug)}`;
    if (this.env?.isLoggedIn()) {
      this.env.go(href);
      return;
    }
    // Full profiles are for signed-in users only.
    this.addUser(`View ${pro.name}`);
    this.run(() => this.needLogin("You'll need to log in to see full profiles. It takes under a minute.", async () => {
      await this.say([`You're in! Opening ${pro.name}'s profile.`]);
      this.env?.go(href);
    }));
  }

  /** Called once a login finishes anywhere on the page. */
  loggedIn() {
    this.run(async () => {
      if (this.pending?.type !== "login") return;
      const { resume } = this.pending;
      this.pending = null;
      await resume();
    });
  }

  // ── plumbing ───────────────────────────────────────────────────────────

  private set(patch: Partial<ChatState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((fn) => fn());
  }

  private addUser(text: string) {
    this.set({ messages: [...this.state.messages, { id: this.nextId++, from: "user", text, at: Date.now() }], chips: [], menu: false });
  }

  /** Messages are answered one at a time, in the order they were sent. */
  private run(job: () => Promise<void>) {
    const session = this.session;
    this.queue = this.queue.then(async () => {
      if (session !== this.session) return;
      try {
        await job();
      } catch {
        if (session === this.session) await this.say(["Sorry, something went wrong on my side. Could you try that again?"], [{ label: "Talk to our team", send: "contact support", icon: "phone" }]);
      }
    });
  }

  private wait(ms: number) {
    const pace = this.env?.pace ?? 1;
    return new Promise<void>((r) => setTimeout(r, ms * pace));
  }

  /** Types out each line as its own bubble, with a pause that suits its length. */
  private async say(lines: Line[], chips: Chip[] = [], ask: Ask = PLACEHOLDER) {
    const session = this.session;
    const lastUser = this.state.messages.findLast((m) => m.from === "user")?.id ?? 0;
    if (lastUser > this.state.seen) {
      if (!this.state.typing) await this.wait(280);
      if (session !== this.session) return;
      this.set({ seen: lastUser });
    }
    for (const line of lines) {
      this.set({ typing: true });
      await this.wait(typeof line === "string" ? Math.min(1500, 420 + line.length * 8) : 320);
      if (session !== this.session) return;
      const message: Message = typeof line === "string" ? { id: this.nextId++, from: "support", text: line, at: Date.now() } : { id: this.nextId++, from: "support", block: line, at: Date.now() };
      this.set({ messages: [...this.state.messages, message], typing: false });
    }
    // A message sent meanwhile is about to be answered, so its own quick
    // replies should be the ones on show.
    const overtaken = (this.state.messages.findLast((m) => m.from === "user")?.id ?? 0) > lastUser;
    this.set({ typing: false, chips: overtaken ? [] : chips, ask });
  }

  /** Shows typing while something loads. Null when the chat closed meanwhile. */
  private async fetch<T>(work: Promise<T>): Promise<{ value: T } | null> {
    const session = this.session;
    const lastUser = this.state.messages.findLast((m) => m.from === "user")?.id ?? 0;
    this.set({ typing: true, seen: Math.max(this.state.seen, lastUser) });
    const value = await work;
    return session === this.session ? { value } : null;
  }

  private async needLogin(reason: string, resume: () => Promise<void>) {
    this.pending = { type: "login", resume };
    await this.say([reason], [{ label: "Log in or sign up", icon: "user", primary: true }, ...(this.flow || this.task ? [{ label: "Cancel" }] : [])]);
  }

  // ── conversation ───────────────────────────────────────────────────────

  private async greet() {
    const hour = new Date().getHours();
    const time = hour < 5 ? "Hello" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
    const name = this.env?.firstName();
    await this.say([
      {
        type: "welcome",
        title: `${time}${name ? `, ${name}` : ""}! 👋`,
        text: this.mode === "professional" ? "Your enquiries, projects and profile, all in one chat. What shall we do first?" : "Homes, professionals and your account, all in one chat. What are you looking for?",
      },
    ]);
    if (this.state.messages.every((m) => m.from === "support")) this.set({ chips: MENU[this.mode], menu: true });
  }

  private async handle(text: string) {
    const t = clean(text);

    if (/^(log in|login|signin|log in or sign ?up)( or signup)?$/.test(t)) {
      if (this.env?.isLoggedIn()) return this.pending?.type === "login" ? this.resumeLogin() : this.say(["You're already logged in. What would you like to do?"]);
      this.pending ??= { type: "login", resume: () => this.say(["You're logged in. Welcome! What would you like to do?"], MENU[this.mode].slice(0, 4)) };
      this.env?.openLogin();
      return this.say(["I've opened the login window. I'll carry on here as soon as you're in."], [{ label: "Log in or sign up", icon: "user" }]);
    }

    if (this.flow) return this.handleFlow(text, t);
    if (this.task) return this.handleTask(text, t);

    const pending = this.pending;
    this.pending = null;
    if (pending && pending.type !== "login" && !CANCEL.test(t) && (await this.handlePending(pending, text))) return;

    // With nothing under way, "cancel enquiry" means one already sent.
    if (CANCEL.test(t) && !/enquiry|listing/.test(t)) return this.say(["No problem. What else can I help with?"], MENU[this.mode].slice(0, 4));
    if (/^(menu|start|start over|restart|main menu|options|help)$/.test(t)) return this.showMenu();

    await this.respond(text);
  }

  private async showMenu() {
    await this.say(["Here's what I can help with:"], MENU[this.mode]);
    if (this.state.chips.length) this.set({ menu: true });
  }

  private resumeLogin() {
    const p = this.pending;
    this.pending = null;
    return p?.type === "login" ? p.resume() : Promise.resolve();
  }

  private async respond(text: string) {
    if (await this.followUp(text)) return;
    const d = decide(text, this.mode, this.about);
    if (d.type !== "lost") this.misses = 0;
    switch (d.type) {
      case "say":
        return this.say(d.text, d.chips);
      case "property":
        return this.findProperty(d.query);
      case "pro":
        return this.findPro(d.query);
      case "topics":
        return this.answer(d.topics, text);
      case "suggest":
        return this.say(["I want to be sure I get this right. Did you mean one of these?"], [...d.topics.map((topic): Chip => ({ label: topic.title!, send: topic.asks[0] })), { label: "Something else", send: "contact support" }]);
      case "lost":
        this.misses++;
        if (this.misses >= 2) {
          this.misses = 0;
          return this.say(["I don't want to give you a wrong answer on this one. Our team can help you directly:", { type: "contact" }], MENU[this.mode].slice(0, 4));
        }
        return this.say(
          [this.mode === "professional" ? "I'm not sure about that one. I know the HomeDot workspace best: enquiries, projects, your profile and verification. Could you say it another way?" : "I'm not sure about that one. I know homes, professionals and everything on HomeDot best. Could you say it another way?"],
          MENU[this.mode].slice(0, 4),
        );
    }
  }

  private async answer(topics: Topic[], text: string) {
    const single = topics.length === 1 ? topics[0] : undefined;
    // Asked to do something, it does it. Asked how, it explains and offers.
    if (single?.answer && single.action && single.action !== "contact" && single.action !== "login") {
      this.about = single.about ?? this.about;
      if (!HOW.test(clean(text))) return this.act(single.action, text);
      return this.say([...single.answer, ...(single.steps ? [{ type: "steps" as const, items: single.steps }] : [])], [{ label: "Do it here", send: single.asks[0], icon: "check", primary: true }, ...(single.chips ?? [])]);
    }
    const lines: Line[] = [];
    let chips: Chip[] = [];
    for (const topic of topics) {
      this.about = topic.about ?? this.about;
      lines.push(...(topic.answer ?? []));
      if (topic.steps) lines.push({ type: "steps", items: topic.steps });
      chips = [...chips, ...(topic.chips ?? [])];
    }
    const action = topics.length === 1 ? topics[0].action : undefined;
    if (!action) return this.say(lines, chips);
    if (action === "contact") return this.say([...lines, { type: "contact" }], chips);
    if (action === "login") {
      if (this.env?.isLoggedIn()) return this.say(["You're already logged in, so you're all set."], chips);
      return this.say(lines, [{ label: "Log in or sign up", icon: "user", primary: true }]);
    }
    if (lines.length) await this.say(lines);
    return this.act(action, text);
  }

  private async act(action: ActionId, text: string): Promise<void> {
    if (isTask(action)) return this.startTask(action, text);
    switch (action) {
      case "start-enquiry":
        return this.startEnquiry({ text });
      case "start-listing":
        return this.startListing(text);
      case "find-property":
        return this.findProperty({ purpose: parsePurpose(text), kind: parseKind(text), beds: parseBeds(text), place: parsePlace(text), ...parseBudget(text) });
      case "find-pro":
        return this.findPro({ trade: parseTrade(text), place: parsePlace(text), text });
      case "my-enquiries":
        return this.showMine("enquiries");
      case "my-projects":
        return this.showMine("projects");
      case "my-listings":
        return this.showMine("listings");
      case "pro-enquiries":
        return this.showMine("pro-enquiries");
      case "pro-projects":
        return this.showMine("pro-projects");
      case "pro-profile":
        return this.showVerification();
      case "favourites":
        return this.showFavourites();
      case "notifications":
        return this.showNotifications();
      case "blogs":
        return this.showBlogs();
      default:
        return this.say([{ type: "contact" }]);
    }
  }

  // ── searching ──────────────────────────────────────────────────────────

  /** Answers to "buy or rent?" and "which area?". False when the message was
   * about something else. */
  private async handlePending(p: Exclude<Pending, { type: "login" }>, text: string): Promise<boolean> {
    const anywhere = /\b(any|anywhere|all|skip|no preference|everywhere|doesnt matter)\b/.test(clean(text));
    const typedPlace = parsePlace(text) ?? parsePlace(`in ${text}`);
    if (p.type === "property") {
      const purpose = parsePurpose(text);
      if (p.need === "purpose" && purpose) {
        const budget = parseBudget(text);
        await this.findProperty({ purpose, kind: parseKind(text) ?? p.query.kind, beds: parseBeds(text) ?? p.query.beds, place: parsePlace(text) ?? p.query.place, min: budget.min ?? p.query.min, max: budget.max ?? p.query.max });
        return true;
      }
      if (p.need === "place" && (anywhere || (typedPlace && !looksLikeQuestion(text) && text.split(" ").length <= 5))) {
        await this.findProperty({ ...p.query, place: anywhere ? null : typedPlace }, true);
        return true;
      }
      return false;
    }
    const list = await lookups.getCategories();
    const named = list?.find((c) => clean(c.name) === clean(text));
    if (p.need === "trade" && (named || parseTrade(text))) {
      await this.findPro({ ...p.query, trade: named?.name ?? parseTrade(text), place: parsePlace(text) ?? p.query.place });
      return true;
    }
    if (p.need === "place" && (anywhere || (typedPlace && !looksLikeQuestion(text) && text.split(" ").length <= 5))) {
      await this.findPro({ ...p.query, place: anywhere ? null : typedPlace }, true);
      return true;
    }
    return false;
  }

  private async findProperty(q: PropertyQuery, placeAsked = false) {
    this.about = "property";
    this.search = { type: "property", query: q };
    if (!q.purpose) {
      this.pending = { type: "property", query: q, need: "purpose" };
      return this.say(["Happy to look. Is that to buy or to rent?"], [{ label: "Buy", icon: "house" }, { label: "Rent", icon: "key" }]);
    }
    if (!q.place && !placeAsked) {
      this.pending = { type: "property", query: q, need: "place" };
      return this.say(["Which area should I look in?"], [...["Kochi", "Kakkanad", "Aluva", "Thrissur"].map((label): Chip => ({ label, icon: "location" })), { label: "Anywhere" }], WHERE);
    }
    const found = await this.fetch(lookups.searchProperties(q));
    if (!found) return;
    const r = found.value;
    const kind = { villa: "villas", house: "houses", flat: "flats", office: "office spaces", plot: "plots" }[q.kind ?? "house"];
    const what = [q.beds ? `${q.beds} BHK` : "", q.kind ? kind : "properties", q.purpose === "Rent" ? "for rent" : "for sale", q.place ? `in ${titleCase(q.place)}` : "", q.max ? `up to ${formatINR(q.max)}` : q.min ? `from ${formatINR(q.min)}` : ""].filter(Boolean).join(" ");
    const more: Chip[] = [{ label: "Browse all in Realty", href: "/realty", icon: "house" }, { label: "New search", send: "find a property", icon: "search" }];
    if (!r) return this.say(["I couldn't reach our listings just now. Give it another go in a moment?"], [{ label: "Try again", send: what, icon: "search" }, more[0]]);
    if (r.unknownPlace) {
      this.pending = { type: "property", query: { ...q, place: null }, need: "place" };
      return this.say([`I couldn't find "${titleCase(q.place ?? "")}" on the map. Could you give me a nearby town?`], [{ label: "Anywhere" }], WHERE);
    }
    if (r.items.length === 0) {
      const wider: Chip[] = [];
      if (q.min || q.max) wider.push({ label: "Any budget", send: `${q.beds ? `${q.beds} bhk ` : ""}${q.kind ? kind : "property"} ${q.purpose === "Rent" ? "for rent" : "for sale"}${q.place ? ` in ${q.place}` : ""}` });
      return this.say([`I don't see any ${what} right now. New places are added often, so it's worth another look soon.`], [...wider, ...more]);
    }
    const all = r.items.length >= r.total;
    const intro = r.nearby ? "Nothing exactly there yet, but these are close by:" : r.total === 1 ? `I found one match for ${what}:` : `I found ${r.total.toLocaleString("en-IN")} matches for ${what}. Here ${all ? "they are" : "are the first few"}:`;
    this.show({ type: "property", items: r.items }, r);
    await this.say([intro, { type: "properties", items: r.items }], [...(r.rest.length || r.nextPage ? [{ label: "Show more", icon: "search" as const }] : []), ...(q.max || r.items.length > 1 ? [{ label: "Cheaper ones", send: "cheaper" }] : []), ...more]);
  }

  private async findPro(q: ProQuery, placeAsked = false) {
    this.about = "professional";
    this.search = { type: "pro", query: q };
    if (!q.trade) {
      const list = await this.fetch(lookups.getCategories());
      if (!list) return;
      this.pending = { type: "pro", query: q, need: "trade" };
      return this.say(["Sure! What kind of professional are you looking for?"], (list.value ?? []).map((c) => ({ label: c.name, icon: c.icon })), { kind: "text", placeholder: "e.g. Architect" });
    }
    if (!q.place && !placeAsked) {
      this.pending = { type: "pro", query: q, need: "place" };
      return this.say(["Got it. Which area are you in?"], [...["Kochi", "Kakkanad", "Aluva", "Thrissur"].map((label): Chip => ({ label, icon: "location" })), { label: "Anywhere" }], WHERE);
    }
    const found = await this.fetch(lookups.searchPros(q));
    if (!found) return;
    const r = found.value;
    const browse: Chip = { label: "Browse all", href: "/professionals", icon: "hardhat" };
    const post: Chip = { label: "Submit an enquiry", icon: "chat", primary: true };
    if (!r) return this.say(["I couldn't reach our professionals list just now. Please try again in a moment."], [{ label: "Try again", send: q.text, icon: "search" }, browse]);
    if (r.unknownPlace) {
      this.pending = { type: "pro", query: { ...q, place: null }, need: "place" };
      return this.say([`I couldn't find "${titleCase(q.place ?? "")}" on the map. Is there a bigger town nearby?`], [{ label: "Anywhere" }], WHERE);
    }
    const where = q.place ? ` near ${titleCase(q.place)}` : "";
    if (r.items.length === 0) return this.say([`I couldn't find a match${where} just yet. If you submit an enquiry, professionals who cover your area can come to you instead.`], [post, browse]);
    this.show({ type: "pro", items: r.items }, r);
    await this.say(
      [r.category ? `Here's who I found for **${r.category.name}**${where}:` : `Here ${r.items.length === 1 ? "is a professional" : "are some professionals"}${where}:`, { type: "pros", items: r.items }, "You can message one directly, or submit one enquiry and let several reply."],
      [post, ...(r.rest.length || r.nextPage ? [{ label: "Show more", icon: "search" as const }] : []), browse],
    );
  }

  // ── follow-ups to what's on screen ─────────────────────────────────────

  private show(shown: Shown, found: { rest: PropertyResult[] | ProResult[]; nextPage: number | null }) {
    this.shown = shown;
    this.focus = shown.type === "property" && shown.items.length === 1 ? shown.items[0] : null;
    if (this.search) this.search.more = { rest: found.rest, nextPage: found.nextPage, seen: new Set(shown.items.map((x) => x.slug)) };
  }

  /** "Show more", "the second one", "what about Thrissur?". False when the
   * message stands on its own. */
  private async followUp(text: string): Promise<boolean> {
    const last = this.search;
    if (last && wantsMore(text)) {
      await this.showMore(last);
      return true;
    }
    const ref = this.shown && parseReference(text);
    if (ref && (await this.refer(ref))) return true;
    if (last?.type === "property") {
      const prices = this.shown?.type === "property" ? this.shown.items.map((p) => p.amount).filter((n) => n > 0) : [];
      const query = refineProperty(text, last.query, prices.length ? prices.reduce((a, b) => a + b, 0) / prices.length : null);
      if (query) {
        await this.findProperty(query, query.place !== null || last.more !== undefined);
        return true;
      }
    }
    if (last?.type === "pro") {
      const query = refinePro(text, last.query);
      if (query) {
        await this.findPro(query, query.place !== null || last.more !== undefined);
        return true;
      }
    }
    return false;
  }

  private async showMore(last: LastSearch): Promise<void> {
    const more = last.more;
    const end = () => this.say(["That's everything I have for this search. Try another area or budget, and I'll look again."], [{ label: "Anywhere", icon: "location" }, last.type === "property" ? { label: "New search", send: "find a property", icon: "search" } : { label: "Submit an enquiry", icon: "chat" }]);
    if (!more) return this.say(["Let's finish this search first. Which area should I look in?"], [{ label: "Anywhere" }]);
    let items: (PropertyResult | ProResult)[] = more.rest;
    if (!items.length) {
      if (!more.nextPage) return end();
      const found = await this.fetch<lookups.SearchResult<PropertyResult> | lookups.SearchResult<ProResult> | null>(last.type === "property" ? lookups.searchProperties(last.query, more.nextPage) : lookups.searchPros(last.query, more.nextPage));
      if (!found) return;
      if (!found.value) return this.say(["I couldn't load more just now. Shall I try again?"], [{ label: "Show more", icon: "search" }]);
      items = [...found.value.items, ...found.value.rest];
      more.nextPage = found.value.nextPage;
    }
    const fresh = items.filter((x) => !more.seen.has(x.slug));
    const now = fresh.slice(0, lookups.SHOWN);
    if (!now.length) return end();
    now.forEach((x) => more.seen.add(x.slug));
    more.rest = fresh.slice(lookups.SHOWN) as PropertyResult[] | ProResult[];
    this.focus = null;
    this.shown = last.type === "property" ? { type: "property", items: now as PropertyResult[] } : { type: "pro", items: now as ProResult[] };
    const block: Block = this.shown.type === "property" ? { type: "properties", items: this.shown.items } : { type: "pros", items: this.shown.items };
    await this.say(["Here are some more:", block], [...(more.rest.length || more.nextPage ? [{ label: "Show more", icon: "search" as const }] : []), last.type === "property" ? { label: "Browse all in Realty", href: "/realty", icon: "house" } : { label: "Browse all", href: "/professionals", icon: "hardhat" }]);
  }

  private async refer(ref: NonNullable<ReturnType<typeof parseReference>>): Promise<boolean> {
    const shown = this.shown!;
    const at = ref.which === null ? null : parsePosition(ref.which, shown.items.length);
    if (at === -1) {
      await this.say([`I've only shown ${shown.items.length} there. Which one do you mean?`]);
      return true;
    }
    if (shown.type === "pro") {
      const pro = at === null ? (shown.items.length === 1 ? shown.items[0] : undefined) : shown.items[at];
      if (!pro) return false;
      if (ref.do === "save") await this.save({ pro });
      else if (ref.do === "enquire" && pro.userId) await this.startEnquiry({ pro: { name: pro.name, userId: pro.userId } });
      else await this.openPro(pro);
      return true;
    }
    const property = at === null ? this.focus : shown.items[at];
    if (!property) return false;
    if (ref.do === "save") await this.save({ property });
    else if (ref.do === "visit" || ref.do === "enquire") await this.startVisit(property);
    else if (ref.do === "open") {
      await this.say([`Opening **${property.title}**.`]);
      this.env?.go(property.href);
    } else await this.describe(property);
    return true;
  }

  private async describe(p: PropertyResult): Promise<void> {
    this.focus = p;
    const found = await this.fetch(lookups.propertyDetails(p));
    if (!found) return;
    const chips: Chip[] = [{ label: "Request a visit", send: "visit it", icon: "calendar", primary: true }, { label: "Save it", icon: "heart" }, { label: "See photos", href: p.href, icon: "house" }];
    if (!found.value) return this.say(["I couldn't load its details just now, but you can open the full page."], [{ label: "Open the page", href: p.href, icon: "house" }]);
    await this.say([{ type: "summary", title: p.title, rows: found.value.rows }, ...(found.value.description ? [found.value.description.replace(/\*/g, "")] : [])], chips);
  }

  private async openPro(pro: ProResult): Promise<void> {
    const href = `/professionals?professional=${encodeURIComponent(pro.slug)}`;
    if (!this.env?.isLoggedIn()) return this.needLogin("You'll need to log in to see full profiles. It takes under a minute.", () => this.openPro(pro));
    await this.say([`Opening ${pro.name}'s profile.`]);
    this.env.go(href);
  }

  private async save(target: { property: PropertyResult } | { pro: ProResult }): Promise<void> {
    if (!this.env?.isLoggedIn()) {
      // Mid-form, a login prompt would take the place of the form's own.
      if (this.flow || this.task) return this.say(["Log in first and I can save it for you. Let's finish this one for now."], this.state.chips, this.state.ask);
      return this.needLogin("Log in and I'll save it to your favourites.", () => this.save(target));
    }
    const { chips, ask } = this.state;
    const found = await this.fetch(lookups.save(target));
    if (!found) return;
    const name = "property" in target ? target.property.title : target.pro.name;
    const line = found.value === "saved" ? `Saved! **${name}** is in your favourites.` : found.value === "already" ? `**${name}** is already in your favourites.` : "I couldn't save that just now. Please try again in a moment.";
    if (this.flow || this.task) return this.say([line], chips, ask);
    return this.say([line], [{ label: "My favourites", icon: "heart" }]);
  }

  /** Card buttons stay on screen, so one may be tapped halfway through
   * something else. Its answers shouldn't vanish. */
  private async unlessBusy(job: () => Promise<void>): Promise<void> {
    if (!this.flow?.done.length && !this.task?.done.length) {
      this.setFlow(null);
      this.task = null;
      this.pending = null;
      return job();
    }
    await this.say(["Let's finish what we started first. Say **cancel** if you'd rather leave it."], [{ label: "Cancel" }], this.state.ask);
  }

  private async showFavourites(): Promise<void> {
    if (!this.env?.isLoggedIn()) return this.needLogin("Log in and I'll show what you've saved.", () => this.showFavourites());
    const found = await this.fetch(lookups.favourites());
    if (!found) return;
    const r = found.value;
    const open: Chip = { label: "Open Favourites", href: "/favorites", icon: "heart" };
    if (!r) return this.say(["I couldn't load your favourites just now. Shall I try again?"], [{ label: "Try again", send: "my favourites" }, open]);
    if (!r.properties.length && !r.pros.length) return this.say(["You haven't saved anything yet. Tap the heart on a property or professional and it'll be kept here."], [{ label: "Find a property", icon: "search" }, { label: "Find a professional", icon: "hardhat" }]);
    const properties = r.properties.slice(0, lookups.SHOWN);
    const pros = r.pros.slice(0, lookups.SHOWN);
    this.search = null;
    this.shown = properties.length ? { type: "property", items: properties } : { type: "pro", items: pros };
    this.focus = properties.length === 1 ? properties[0] : null;
    await this.say([...(properties.length ? ["Your saved properties:", { type: "properties" as const, items: properties }] : []), ...(pros.length ? ["Your saved professionals:", { type: "pros" as const, items: pros }] : [])], [open]);
  }

  private async showNotifications(): Promise<void> {
    if (!this.env?.isLoggedIn()) return this.needLogin("Log in and I'll check your notifications.", () => this.showNotifications());
    const found = await this.fetch(lookups.notifications(this.mode));
    if (!found) return;
    if (!found.value) return this.say(["I couldn't load your notifications just now. They're also under the bell at the top of the page."], [{ label: "Try again", send: "my notifications" }]);
    if (!found.value.length) return this.say(["You have no notifications at the moment."], MENU[this.mode].slice(0, 3));
    const mine: Chip = this.mode === "professional" ? { label: "New enquiries", icon: "mail" } : { label: "My enquiries", icon: "mail" };
    await this.say(["Here are your latest notifications:", { type: "rows", items: found.value.slice(0, 5) }], [mine, { label: "My projects", icon: "briefcase" }]);
  }

  private async showBlogs(): Promise<void> {
    const found = await this.fetch(lookups.latestBlogs());
    if (!found) return;
    const all: Chip = { label: "Read all blogs", href: "/blog", icon: "book" };
    if (!found.value?.length) return this.say(["Our Blogs page is full of ideas and advice for your home."], [all]);
    await this.say(["Here's what's new on our blog:", { type: "rows", items: found.value.slice(0, 4) }], [all]);
  }

  // ── jobs on the user's account ─────────────────────────────────────────

  private startVisit(property: PropertyResult): Promise<void> {
    this.focus = property;
    return this.startTask("visit", "", { id: property.id, row: { title: property.title, sub: `${property.location} · ${property.price}` }, data: property });
  }

  private taskEnv() {
    const properties = this.focus ? [this.focus] : this.shown?.type === "property" ? this.shown.items : [];
    return { properties, ...(this.env?.isLoggedIn() ? this.env.profile?.() : {}) };
  }

  private async startTask(id: TaskId, text: string, chosen?: TaskItem): Promise<void> {
    const def = TASKS[id];
    if (def.login && !this.env?.isLoggedIn()) return this.needLogin(def.login, () => this.startTask(id, text, chosen));
    let items = chosen ? [chosen] : [];
    if (!chosen) {
      const found = await this.fetch(def.load(this.taskEnv()));
      if (!found) return;
      if (!found.value) return this.say(["I couldn't load that just now. Shall I try again?"], [{ label: "Try again", send: text || id.replace("-", " ") }, ...(def.page ? [{ label: `Open ${def.page.label}`, href: def.page.href }] : [])]);
      items = found.value;
    }
    if (!items.length) return this.say([def.none.text], def.none.chips);
    this.task = { id, def, items, context: null, done: [], current: "pick" };
    const item = items.length === 1 ? items[0] : chooseItem(text, items);
    if (item) return this.beginTask(item);
    await this.askWhich();
  }

  private async askWhich(lead?: string): Promise<void> {
    const task = this.task!;
    const rows = task.items.slice(0, 8).map((x): StatusRow => ({ ...x.row, href: undefined, pick: x.id }));
    await this.say([lead ?? task.def.pick, { type: "rows", items: rows }], [...(task.items.length > 8 && task.def.page ? [{ label: "See all", href: task.def.page.href }] : []), { label: "Cancel" }], { kind: "text", placeholder: "Tap one, or say e.g. the first" });
  }

  private async beginTask(item: TaskItem): Promise<void> {
    const task = this.task!;
    const values = { ...task.def.prefill?.(this.taskEnv()) };
    task.context = { item, values, images: [] };
    task.done = [];
    const intro = task.def.intro ? await this.fetch(task.def.intro(item)) : { value: undefined };
    if (!intro) return;
    if (intro.value === null) {
      this.task = null;
      return this.say(["I couldn't open that one just now. Please try again in a moment."], task.def.page ? [{ label: `Open ${task.def.page.label}`, href: task.def.page.href }] : []);
    }
    if (intro.value?.stop) {
      this.task = null;
      return this.say(intro.value.lines, intro.value.chips);
    }
    if (intro.value) await this.say(intro.value.lines);
    await this.nextTaskStep();
  }

  private taskStep() {
    const task = this.task;
    return task?.context ? taskSteps(task.def, task.context).find((s) => s.key === task.current) : undefined;
  }

  private async nextTaskStep(lead?: string): Promise<void> {
    const task = this.task;
    const c = task?.context;
    if (!task || !c) return;
    this.set({ drafting: task.done.length > 0 });
    const steps = taskSteps(task.def, c);
    const step = steps.find((s) => c.values[s.key] === undefined);
    if (step) {
      task.current = step.key;
      return this.say([...(lead ? [lead] : []), step.question(c)], [...(step.chips?.(c) ?? []), ...(step.optional ? [{ label: "Skip" }] : [])], step.ask);
    }
    task.current = "confirm";
    const { text, yes } = task.def.confirm(c);
    const rows = steps.map((s): [string, string] => [s.label, this.showValue(c.values[s.key])]).filter(([, v]) => v);
    const sub = c.item.row.sub;
    await this.say([...(lead ? [lead] : []), { type: "summary", title: c.item.row.title, rows: [...(sub ? [["About", sub] as [string, string]] : []), ...rows] }, text], [{ label: yes, send: "yes", icon: "check", primary: true }, ...(steps.length ? [{ label: "Change something", icon: "edit" as const }] : []), { label: "Cancel" }]);
  }

  private showValue(value: string): string {
    return /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : value;
  }

  private async taskAnswer(key: string, value: string): Promise<void> {
    const task = this.task;
    if (!task?.context) return;
    task.context.values[key] = value;
    task.done = [...task.done.filter((k) => k !== key), key];
    await this.nextTaskStep();
  }

  private async handleTask(text: string, t: string): Promise<void> {
    const task = this.task!;
    const step = this.taskStep();
    // While writing a message, only the plain word "cancel" stops it.
    if (CANCEL.test(t) || (NOT_NOW.test(t) && !step?.prose)) {
      this.endTask();
      return this.say([task.id === "rate-project" ? "No problem. Your project is still marked complete." : "Okay, I've left it as it was."], MENU[this.mode].slice(0, 4));
    }
    if (this.pending?.type === "login") {
      if (this.env?.isLoggedIn()) return this.resumeLogin();
      return this.say(["I just need you to log in first. Your answers are safe here."], [{ label: "Log in or sign up", icon: "user", primary: true }, { label: "Cancel" }]);
    }

    if (task.current === "pick") {
      const item = chooseItem(text, task.items.slice(0, 8));
      if (item) return this.beginTask(item);
      if (await this.leaveFor(text)) return;
      return this.askWhich("I'm not sure which one you mean. Could you tap it?");
    }

    const c = task.context!;
    if (task.current === "confirm") {
      if (YES.test(t) || t === clean(task.def.confirm(c).yes)) return this.runTask();
      if (/^(no|nope|dont|do not)\b/.test(t)) {
        this.endTask();
        return this.say(["Okay, I've left it as it was."], MENU[this.mode].slice(0, 4));
      }
      const steps = taskSteps(task.def, c);
      const named = steps.find((s) => clean(s.label) === t || (/\b(change|edit|update|fix|wrong)\b/.test(t) && t.includes(clean(s.label))));
      const redo = named ?? (steps.length === 1 && /\b(change|edit|back|wrong)\b/.test(t) ? steps[0] : undefined);
      if (redo) {
        // Later answers may hang on this one (which change, which reason).
        for (const s of redo.key === "decision" || redo.key === "what" ? steps : [redo]) delete c.values[s.key];
        return this.nextTaskStep();
      }
      if (steps.length && (/\b(change|edit|update|fix|wrong)\b/.test(t) || BACK.test(t))) return this.say(["Of course. What should I change?"], steps.map((s) => ({ label: s.label })));
      if (await this.leaveFor(text)) return;
      return this.nextTaskStep("I need a clear yes before I do this.");
    }

    if (!step) return this.nextTaskStep();
    if (BACK.test(t)) {
      const last = task.done[task.done.length - 1];
      if (!last) return this.nextTaskStep("We're at the first question already.");
      task.done = task.done.slice(0, -1);
      delete c.values[last];
      return this.nextTaskStep("Sure, let's redo that one.");
    }
    if (step.optional && /^(skip|no|none|nothing|pass)$/.test(t)) return this.taskAnswer(step.key, "");
    if (!step.prose && looksLikeQuestion(text)) {
      const lines = this.aside(text);
      if (lines) {
        await this.say(lines);
        return this.nextTaskStep("Now, back to where we were.");
      }
    }
    const parsed = step.parse(text, c);
    if ("error" in parsed) return this.say([parsed.error], [...(step.chips?.(c) ?? []), ...(step.optional ? [{ label: "Skip" }] : [])], step.ask);
    await this.taskAnswer(step.key, parsed.value);
  }

  /** Drops the job for something clearly different ("find a flat in kochi").
   * Nothing has been changed at this point. */
  private async leaveFor(text: string): Promise<boolean> {
    const d = decide(text, this.mode, undefined);
    if (d.type === "lost" || d.type === "suggest" || (d.type === "topics" && d.topics[0].action === this.task?.id)) return false;
    this.endTask();
    await this.respond(text);
    return true;
  }

  private endTask() {
    this.task = null;
    this.pending = null;
    this.set({ drafting: false });
  }

  private async runTask(): Promise<void> {
    const task = this.task!;
    const c = task.context!;
    if (task.def.login && !this.env?.isLoggedIn()) return this.needLogin("Please log in again so I can finish this. Your answers are safe.", () => this.nextTaskStep());
    const found = await this.fetch(task.def.run(c));
    if (!found) return;
    const res = found.value;
    if (!res.ok) {
      const page = task.def.page;
      const why =
        res.statusCode === 401
          ? "Your login has expired. Please log in again, then try once more."
          : res.statusCode === 0
            ? `The connection dropped before I got a reply.${page ? ` Check **${page.label}** first in case it went through, or try again.` : " Please try again, or call us if it's urgent."}`
            : `That didn't go through${res.message ? `: ${res.message.replace(/[.\s]+$/, "")}.` : "."} Nothing you typed is lost.`;
      return this.say([why], [{ label: "Try again", icon: "check", primary: true }, ...(res.statusCode === 401 ? [{ label: "Log in or sign up", icon: "user" as const }] : page ? [{ label: `Open ${page.label}`, href: page.href }] : []), { label: "Cancel" }]);
    }
    this.endTask();
    const { title, text, chips, next } = task.def.done(c);
    await this.say([{ type: "success", title, text }], next ? [] : chips);
    if (next) await this.startTask(next, "", c.item);
  }

  // ── the user's own things ──────────────────────────────────────────────

  private async showMine(what: "enquiries" | "projects" | "listings" | "pro-enquiries" | "pro-projects"): Promise<void> {
    if (!this.env?.isLoggedIn()) return this.needLogin("I can check that for you once you're logged in.", () => this.showMine(what));
    const failed = (label: string, send: string, href: string) => this.say(["I couldn't load that just now. Shall I try again?"], [{ label: "Try again", send, icon: "search" }, { label, href }]);
    const show = (intro: string, rows: StatusRow[], chips: Chip[]) => this.say([intro, { type: "rows", items: rows.slice(0, 4) }], chips);

    if (what === "enquiries") {
      const found = await this.fetch(lookups.myEnquiries());
      if (!found) return;
      const open: Chip = { label: "Open My Enquiries", href: "/enquiries", icon: "mail" };
      const r = found.value;
      if (!r) return failed(open.label, "my enquiries", "/enquiries");
      if (!r.rows.length) return this.say(["You haven't sent any enquiries yet. Shall we do one now? It takes about a minute."], [{ label: "Submit an enquiry", icon: "chat", primary: true }]);
      return show(r.responses ? `Good news: ${r.responses === 1 ? "one of your enquiries has" : `${r.responses} of your enquiries have`} a response waiting for you.` : "Here are your latest enquiries:", r.rows, [...(r.responses ? [{ label: "Read the response", send: "review response", icon: "mail" as const, primary: true }] : []), open, { label: "New enquiry", send: "submit enquiry", icon: "chat" }]);
    }
    if (what === "projects") {
      const found = await this.fetch(lookups.myProjects());
      if (!found) return;
      const r = found.value;
      if (!r) return failed("Open My Projects", "my projects", "/projects");
      if (!r.rows.length) return this.say(["No projects yet. One starts when you accept a professional's response to your enquiry and they set it up."], [{ label: "My enquiries", icon: "mail" }, { label: "Submit an enquiry", icon: "chat" }]);
      return show("Here's where your projects stand:", r.rows, [...(r.ongoing ? [{ label: "Mark one complete", send: "mark project as complete", icon: "check" as const }] : []), { label: "Open My Projects", href: "/projects", icon: "briefcase" }]);
    }
    if (what === "listings") {
      const found = await this.fetch(lookups.myListings());
      if (!found) return;
      const r = found.value;
      if (!r) return failed("Open My Property", "my property", "/property/my");
      if (!r.length) return this.say(["You don't have any listings yet. Want to add one? It's free, and we can do it right here."], [{ label: "List my property", icon: "house", primary: true }]);
      return show("Here are your listings:", r, [{ label: "Open My Property", href: "/property/my", icon: "house" }, { label: "Mark one as sold", send: "mark property as sold" }, { label: "Add another", send: "list my property" }]);
    }
    if (what === "pro-enquiries") {
      const found = await this.fetch(lookups.proEnquiries());
      if (!found) return;
      const r = found.value;
      if (!r) return failed("Open Enquiries", "new enquiries", "/professional/enquiries");
      if (!r.rows.length) return this.say(["No enquiries yet. A complete profile and recent work photos make the biggest difference here."], [{ label: "How to get more", send: "how to get more enquiries", primary: true }, { label: "Check my profile", send: "am I verified" }]);
      const news = [r.accepted && `${r.accepted} accepted and ready to start`, r.waiting && `${r.waiting} waiting for your reply`].filter(Boolean).join(", and ");
      return show(news ? `You have ${news}.` : "You're all caught up! Here they are:", r.rows, [...(r.accepted ? [{ label: "Start the project", send: "initiate project", icon: "hardhat" as const, primary: true }] : []), ...(r.waiting ? [{ label: "Reply now", send: "respond to enquiry", icon: "chat" as const, primary: !r.accepted }] : []), { label: "Open Enquiries", href: "/professional/enquiries", icon: "mail" }]);
    }
    const found = await this.fetch(lookups.proProjects());
    if (!found) return;
    const r = found.value;
    if (!r) return failed("Open Dashboard", "my projects", "/professional/dashboard");
    if (!r.length) return this.say(["No projects yet. Once a customer accepts your response, you can start one from that enquiry."], [{ label: "New enquiries", icon: "mail" }]);
    return show("Here are your projects:", r, [{ label: "Open Dashboard", href: "/professional/dashboard", icon: "grid" }]);
  }

  private async showVerification(): Promise<void> {
    if (!this.env?.isLoggedIn()) return this.needLogin("Log in and I'll check your verification for you.", () => this.showVerification());
    const found = await this.fetch(lookups.proProfile());
    if (!found) return;
    const r = found.value;
    const open: Chip = { label: "Open Profile", href: "/professional/profile", icon: "user", primary: true };
    if (!r) return this.say(["I couldn't load your profile just now. You can see your status on the dashboard, or try again."], [{ label: "Try again", send: "am I verified" }, { ...open, primary: false }]);
    const first = r.verified ? "Yes, you're **verified**! ✅ Customers see the badge on your profile." : "Your verification is **pending**. Our team reviews each profile by hand, and you'll be notified the moment it's approved.";
    if (!r.missing.length) return this.say([first, r.verified ? "Your profile is complete too. Nicely done." : "Your profile is complete, so there's nothing more you need to do."], r.verified ? [{ label: "Get more enquiries" }] : [{ label: "Ask our team", send: "contact support", icon: "phone" }]);
    return this.say([first, r.verified ? "A few things would make your profile stronger:" : "In the meantime, these would strengthen your profile:", { type: "steps", items: r.missing }], [open]);
  }

  // ── guided enquiry / listing ───────────────────────────────────────────

  private currentStep(): Step | undefined {
    const flow = this.flow;
    return flow ? stepsFor(flow).find((s) => s.key === flow.current) : undefined;
  }

  private setFlow(flow: Flow | null) {
    this.flow = flow;
    if (!flow) {
      this.editing = null;
      this.set({ drafting: false, progress: null });
      return;
    }
    const steps = stepsFor(flow);
    this.set({ drafting: flow.done.length > 0, progress: { done: steps.filter((s) => flow.done.includes(s.key)).length, total: steps.length, label: flow.kind === "enquiry" ? "Your enquiry" : "Your listing" } });
  }

  private async startEnquiry({ text = "", pro }: { text?: string; pro?: FlowData["pro"] }) {
    this.about = "enquiry";
    const found = await this.fetch(lookups.getCategories());
    if (!found) return;
    if (!found.value && !pro) return this.say(["I couldn't load our services just now. Please try again in a moment."], [{ label: "Try again", send: "submit enquiry" }]);
    const flow = newFlow("enquiry", { categories: found.value ?? [] });
    if (pro) flow.data.pro = pro;
    // Anything already said isn't asked again.
    const trade = pro ? null : parseTrade(text);
    const category = trade && found.value ? lookups.categoryForTrade(found.value, trade) : undefined;
    if (category) {
      flow.data.category = category;
      flow.done.push("category");
    }
    this.setFlow(flow);
    await this.say([pro ? `Great choice. This goes straight to **${pro.name}**, and only to them.` : category ? `Let's find you help with **${category.name}**. Just a couple of quick questions.` : "Let's get you some help. Three quick questions and it's on its way to professionals near you."]);
    await this.askNext();
  }

  private async startListing(text: string): Promise<void> {
    this.about = "property listing";
    // Photos can only be uploaded when signed in, so sort that out first
    // rather than fifteen questions later.
    if (!this.env?.isLoggedIn()) return this.needLogin("I'd love to help you list it, and it's free. Log in first so the listing is saved to your account.", () => this.startListing(text));
    const found = await this.fetch(lookups.getPropertyTypes());
    if (!found) return;
    if (!found.value) return this.say(["I couldn't load the listing form just now. Try again, or use the full form."], [{ label: "Try again", send: "list my property" }, { label: "Full form", href: "/property/add" }]);
    const flow = newFlow("listing", { types: found.value });
    for (const step of stepsFor(flow).slice(0, 2)) {
      const known = step.key === "purpose" ? parsePurpose(text.replace(/for rent and sale/i, "")) : parseKind(text);
      if (!known) continue;
      const accepted = step.accept(text, flow.data);
      if (!accepted.ok) continue;
      flow.data = accepted.data;
      flow.done.push(step.key);
    }
    this.setFlow(flow);
    await this.say(["Let's list it together. I'll ask one thing at a time. You can say **back** to change your last answer, or **cancel** to stop.", "It's free, and you'll see everything before it's published."], [{ label: "Use the full form instead", href: "/property/add" }]);
    await this.askNext();
  }

  private stepChips(step: Step, flow: Flow): Chip[] {
    return [...(step.chips?.(flow.data) ?? []), ...(step.optional ? [{ label: "Skip" }] : [])];
  }

  private async askNext(lead?: string) {
    const flow = this.flow;
    if (!flow) return;
    const step = nextStep(flow);
    if (!step) return this.review(lead);
    this.setFlow({ ...flow, current: step.key });
    await this.say([...(lead ? [lead] : []), step.question(flow.data)], this.stepChips(step, flow), step.ask);
  }

  private async advance(data: FlowData, key: string, before: FlowData) {
    if (!this.flow) return;
    const edited = this.editing === key;
    let flow: Flow = { ...this.flow, data, done: [...this.flow.done.filter((k) => k !== key), key], current: null };
    if (edited) flow = afterEdit(flow, key, before);
    this.editing = null;
    this.setFlow(flow);
    await this.askNext(edited ? "Updated." : this.encourage(flow));
  }

  private encourage(flow: Flow): string | undefined {
    if (flow.kind !== "listing") return undefined;
    const total = stepsFor(flow).length;
    if (total > 10 && flow.done.length === Math.floor(total / 2)) return "You're halfway there. Going great!";
    return undefined;
  }

  private async review(lead?: string): Promise<void> {
    const flow = this.flow;
    if (!flow) return;
    if (!this.env?.isLoggedIn()) return this.needLogin(flow.kind === "enquiry" ? "That's everything I need! Log in so professionals can reply to you, and I'll pick up right here." : "Please log in again so I can publish this. Your answers are safe.", () => this.review());
    this.pending = null;
    this.setFlow({ ...flow, current: "review" });
    const listing = flow.kind === "listing";
    const rows = stepsFor(flow).filter((s) => s.key !== "photos").map((s): [string, string] => [s.label, s.value(flow.data)]).filter(([, v]) => v);
    if (flow.data.pro) rows.unshift(["To", flow.data.pro.name]);
    await this.say(
      [...(lead ? [lead] : []), listing ? "Here's your listing. Does everything look right?" : "Here's your enquiry. Shall I send it?", { type: "summary", title: listing ? flow.data.form.title : flow.data.pro ? "Direct enquiry" : "New enquiry", rows, images: listing ? flow.data.images.map((i) => i.url) : undefined }],
      [{ label: listing ? "Publish listing" : "Send enquiry", icon: "check", primary: true }, { label: "Change something", icon: "edit" }, { label: "Cancel" }],
    );
  }

  private async handleFlow(text: string, t: string): Promise<void> {
    const flow = this.flow!;
    if (CANCEL.test(t)) {
      this.pending = null;
      this.setFlow(null);
      return this.say([`Okay, I've dropped that ${flow.kind === "listing" ? "listing" : "enquiry"}. Nothing was sent.`], MENU[this.mode].slice(0, 4));
    }
    if (this.pending?.type === "login") {
      if (this.env?.isLoggedIn()) return this.resumeLogin();
      return this.say(["I just need you to log in first. Your answers are safe here."], [{ label: "Log in or sign up", icon: "user", primary: true }, { label: "Cancel" }]);
    }

    if (flow.current === "review") return this.handleReview(text, t, flow);

    if (BACK.test(t)) {
      const last = flow.done[flow.done.length - 1];
      if (!last) return this.askNext("We're at the first question already.");
      this.setFlow({ ...flow, done: flow.done.slice(0, -1), current: null });
      return this.askNext("Sure, let's redo that one.");
    }

    const step = this.currentStep();
    if (!step) return this.askNext();
    if (step.optional && /^(skip|no|none|not sure|pass|later)$/.test(t)) return this.advance(flow.data, step.key, flow.data);

    // Questions get answered, then we pick up where we left off.
    if (step.prose ? text.trim().endsWith("?") : looksLikeQuestion(text)) {
      const lines = this.aside(text);
      if (lines) {
        await this.say(lines);
        return this.askNext("Now, back to where we were.");
      }
    }

    const accepted = step.accept(text, flow.data);
    if (!accepted.ok) return this.say([accepted.error], accepted.chips ?? this.stepChips(step, flow), step.ask);
    await this.advance(accepted.data, step.key, flow.data);
  }

  /** An answer to a question asked in the middle of something else. */
  private aside(text: string): Line[] | null {
    const d = decide(text, this.mode, this.about);
    if (d.type === "say") return d.text;
    if (d.type !== "topics" || !d.topics.every((x) => x.answer)) return null;
    return d.topics.flatMap((x): Line[] => [...x.answer!, ...(x.steps ? [{ type: "steps" as const, items: x.steps }] : []), ...(x.action === "contact" ? [{ type: "contact" as const }] : [])]);
  }

  private async handleReview(text: string, t: string, flow: Flow): Promise<void> {
    const steps = stepsFor(flow);
    const named = steps.find((s) => clean(s.label) === t) ?? (/\b(change|edit|update|fix|wrong)\b/.test(t) ? steps.find((s) => t.includes(clean(s.label))) : undefined);
    if (named) {
      this.editing = named.key;
      this.setFlow({ ...flow, done: flow.done.filter((k) => k !== named.key), current: named.key });
      return this.say([named.question(flow.data)], this.stepChips(named, flow), named.ask);
    }
    if (/^(yes|yeah|yep|ok|okay|sure|send|send it|send enquiry|submit|submit it|publish|publish it|publish listing|confirm|looks good|go ahead|correct|perfect|done|try again)$/.test(t)) return this.submit(flow);
    if (/\b(change|edit|update|fix|wrong|no)\b/.test(t)) return this.say(["Of course. What should I change?"], steps.map((s) => ({ label: s.label })));
    if (looksLikeQuestion(text)) {
      const d = decide(text, this.mode, this.about);
      if (d.type === "say") await this.say(d.text);
      else if (d.type === "topics" && d.topics.every((x) => x.answer)) await this.say(d.topics.flatMap((x) => x.answer!));
    }
    return this.review();
  }

  private async submit(flow: Flow): Promise<void> {
    const d = flow.data;
    if (!this.env?.isLoggedIn()) return this.review();
    const listing = flow.kind === "listing";
    let work;
    if (listing) {
      if (!d.type || !d.purpose) return this.askNext();
      work = MarketplaceScreenService.createProperty(buildPropertyPayload(d.type, d.form, d.images.map((i) => i.id)), d.purpose);
    } else {
      if (!d.place || !d.requirement) return this.askNext();
      const common = { latitude: d.place.lat, longitude: d.place.lng, location: d.place.address, requirement: d.requirement, terms: true as const };
      if (d.pro) work = ProfessionalsScreenService.submitDirectEnquiry({ professional: d.pro.userId, ...common });
      else if (d.category) work = EnquiryService.submitEnquiry({ levelOneId: d.category.id, levelOneName: d.category.name, ...common });
      else return this.askNext();
    }
    const found = await this.fetch<{ success: boolean; statusCode: number; data: { status: boolean; message: string } | null }>(work);
    if (!found) return;
    const res = found.value;
    if (!res.success || !res.data?.status) {
      // The session ran out: log in again and carry on, with the draft intact.
      if (res.statusCode === 401) return this.review();
      const place = listing ? "My Property" : "My Enquiries";
      // No reply at all may still have gone through, so avoid sending twice.
      const why = res.statusCode === 0 ? `The connection dropped before I got a reply. Check **${place}** first in case it went through, or try again.` : `That didn't go through${res.data?.message ? `: ${res.data.message}` : "."} Nothing is lost, so you can try again.`;
      return this.say([why], [{ label: "Try again", icon: "check", primary: true }, { label: "Change something", icon: "edit" }, { label: place, href: listing ? "/property/my" : "/enquiries" }]);
    }
    this.setFlow(null);
    if (listing) return this.say([{ type: "success", title: "Listing submitted!", text: `${d.form.title} has been added to HomeDot.` }, "You can follow its status, edit it or mark it sold any time in My Property."], [{ label: "Open My Property", href: "/property/my", icon: "house", primary: true }, { label: "List another", send: "list my property" }]);
    return this.say([{ type: "success", title: "Enquiry sent!", text: d.pro ? `${d.pro.name} will see it right away.` : "Verified professionals near you can see it now." }, "Replies will show up in My Enquiries. You can ask me for an update any time."], [{ label: "Open My Enquiries", href: "/enquiries", icon: "mail", primary: true }, { label: "Submit another", send: "submit enquiry" }]);
  }
}
