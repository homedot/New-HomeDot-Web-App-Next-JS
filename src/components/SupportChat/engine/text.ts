// Turns a typed message into comparable words: lower-cased, common spellings
// and everyday synonyms folded together, small typos forgiven.

const STOP = new Set(
  "a an the is are was were be been am do does did to of in on at for from with and or but if so my me i im ive we us our you your u ur it its this that these those there here can could would will shall should may might please pls plz kindly just some any have has had having get got want wanna need like know tell about what whats which who whom how hows when where why as by into up out then than also too very really hi hello hey sir madam bro dear ok okay thing things way let lets give show see hai ente enikku oru ne nte aanu".split(
    " ",
  ),
);

// Everyday words → the word the topics use. Values may hold several words.
const SYNONYMS: Record<string, string> = {
  inquiry: "enquiry", inquiries: "enquiry", enquiries: "enquiry", enquire: "enquiry", inquire: "enquiry",
  query: "enquiry", queries: "enquiry", lead: "enquiry", leads: "enquiry", request: "enquiry", quotation: "quote", estimate: "quote",
  flat: "apartment", flats: "apartment", appartment: "apartment", apartments: "apartment",
  home: "house", homes: "house", houses: "house", veedu: "house", veed: "house", bungalow: "house",
  land: "plot", lands: "plot", plots: "plot", sthalam: "plot", properties: "property", realty: "property", listing: "property", listings: "property",
  villas: "villa", pro: "professional", pros: "professional", professionals: "professional", contractor: "professional", contractors: "professional", worker: "professional", workers: "professional", expert: "professional", experts: "professional",
  hire: "hire", hiring: "hire", book: "hire", booking: "hire",
  submit: "submit", send: "submit", raise: "submit", create: "submit", make: "submit", place: "submit",
  post: "post", add: "post", publish: "post", advertise: "post", upload: "post", list: "post", sell: "sell", selling: "sell", vilkkan: "sell",
  delete: "delete", remove: "delete", erase: "delete", deactivate: "delete", close: "delete",
  edit: "edit", change: "edit", update: "edit", modify: "edit", correct: "edit",
  signup: "register", "sign-up": "register", registration: "register", join: "register", registering: "register",
  signin: "login", "sign-in": "login", logged: "login", log: "login", logging: "login",
  mobile: "phone", number: "phone", contact: "contact", call: "contact", reach: "contact", talk: "contact", speak: "contact",
  mail: "email", gmail: "email", photo: "photo", photos: "photo", picture: "photo", pictures: "photo", pic: "photo", pics: "photo", image: "photo", images: "photo",
  fees: "fee", charge: "fee", charges: "fee", cost: "fee", price: "price", prices: "price", rate: "rate", pay: "payment", payments: "payment", paid: "payment", money: "payment", commission: "fee", free: "fee", subscription: "fee",
  favourites: "favourite", favorite: "favourite", favorites: "favourite", saved: "favourite", save: "favourite", wishlist: "favourite", shortlist: "favourite",
  verified: "verify", verification: "verify", approved: "verify", approval: "verify", approve: "verify", badge: "verify", genuine: "trust", fake: "trust", safe: "trust", scam: "trust", fraud: "trust", trusted: "trust", legit: "trust",
  reply: "respond", replied: "respond", response: "respond", responded: "respond", responses: "respond", replies: "respond", answer: "respond",
  issue: "problem", issues: "problem", error: "problem", bug: "problem", broken: "problem", stuck: "problem", failed: "problem", failing: "problem", trouble: "problem", crash: "problem",
  projects: "project", portfolio: "workfolio", gallery: "workfolio", works: "workfolio", blogs: "blog", article: "blog", articles: "blog",
  ratings: "review", rating: "review", reviews: "review", feedback: "review", stars: "review",
  settings: "setting", switching: "switch", toggle: "switch", homeowner: "owner", customer: "customer", client: "customer", clients: "customer", customers: "customer",
  jobs: "job", career: "job", careers: "job", vacancy: "job", vacancies: "job", opening: "job",
  notifications: "notification", alerts: "notification", alert: "notification", tracking: "track", status: "track", progress: "track", check: "track",
  application: "app", android: "app", iphone: "app", ios: "app", playstore: "app", download: "app",
  complaint: "complaint", complain: "complaint", grievance: "complaint", report: "complaint",
  documents: "document", papers: "document", docs: "document", paperwork: "document", loans: "loan", mortgage: "loan",
  building: "build", construction: "build", construct: "build", constructing: "build", renovation: "renovate", renovating: "renovate", remodel: "renovate", remodelling: "renovate",
  news: "track", cancelled: "cancel", canceled: "cancel", withdraw: "cancel", visiting: "visit", visits: "visit", tour: "visit", inspection: "visit",
  rental: "rent", renting: "rent", lease: "rent", vadaka: "rent", tenants: "tenant", purchase: "buy", buying: "buy", vangan: "buy",
  code: "otp", pin: "pin", password: "password", account: "account", profile: "profile", logo: "logo",
};

function stem(word: string): string {
  if (word.length > 4 && word.endsWith("ies")) return `${word.slice(0, -3)}y`;
  if (word.length > 5 && word.endsWith("ing")) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith("ed")) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

export function clean(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/sign\s*-?\s*up/g, "signup")
    .replace(/(sign|log)\s*-?\s*in\b/g, "signin")
    .replace(/log\s*-?\s*out|sign\s*-?\s*out/g, "logout")
    .replace(/[^\p{L}\p{N}₹%.+\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function fold(word: string): string {
  return SYNONYMS[word] ?? SYNONYMS[stem(word)] ?? stem(word);
}

/** Words that carry meaning, folded onto the topics' vocabulary. */
export function tokens(text: string): string[] {
  const out: string[] = [];
  // "Any update?" asks for news; "update my enquiry" asks for a change.
  const said = clean(text).replace(/\b(any|latest|get|give me|give) updates?\b/g, "status");
  for (const raw of said.split(/[\s.-]+/)) {
    if (!raw || STOP.has(raw)) continue;
    out.push(fold(raw));
  }
  return [...new Set(out)];
}

/** Edit distance (with swaps), giving up once it passes `max`. */
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let before: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1];
      let d = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, before[j - 2] + 1);
      cur[j] = d;
      best = Math.min(best, d);
    }
    if (best > max) return max + 1;
    before = prev;
    prev = cur;
  }
  return prev[b.length];
}

/** Closest known word to a possibly mistyped one, or null. */
export function closest(word: string, known: Iterable<string>): string | null {
  if (word.length < 4 || /\d/.test(word)) return null;
  const max = word.length >= 8 ? 2 : 1;
  let found: string | null = null;
  let best = max + 1;
  for (const k of known) {
    if (k.length < 4 || k[0] !== word[0]) continue;
    const d = editDistance(word, k, max);
    if (d < best) {
      best = d;
      found = k;
    }
  }
  return found;
}

/** Fixes typos against the synonym list too ("enqiury" → "enquiry"). */
export function correct(token: string, vocab: Set<string>): string {
  if (vocab.has(token)) return token;
  const near = closest(token, vocab) ?? closest(token, Object.keys(SYNONYMS));
  return near ? fold(near) : token;
}
