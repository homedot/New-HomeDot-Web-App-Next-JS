import { closest, editDistance } from "./text";

export type Purpose = "Buy" | "Rent";
export type Kind = "villa" | "house" | "flat" | "office" | "plot";

// Main towns, so a search by name works instantly and without the Maps
// script. Anywhere else is looked up through Google (see geocode in lookups).
export const TOWNS: Record<string, [number, number]> = {
  kochi: [9.9312, 76.2673], ernakulam: [9.9816, 76.2999], kakkanad: [10.0159, 76.3419], aluva: [10.1076, 76.3516],
  edappally: [10.0261, 76.3125], kaloor: [9.9971, 76.2996], palarivattom: [10.0055, 76.3075], vyttila: [9.9674, 76.3203],
  tripunithura: [9.9439, 76.3494], kalamassery: [10.0522, 76.3158], angamaly: [10.196, 76.386], perumbavoor: [10.1071, 76.4771],
  muvattupuzha: [9.9894, 76.579], kothamangalam: [10.0602, 76.6351], thrissur: [10.5276, 76.2144], guruvayur: [10.5946, 76.0369],
  palakkad: [10.7867, 76.6548], malappuram: [11.051, 76.0711], manjeri: [11.1203, 76.12], kozhikode: [11.2588, 75.7804],
  wayanad: [11.6854, 76.132], kalpetta: [11.6103, 76.0826], kannur: [11.8745, 75.3704], thalassery: [11.7481, 75.4929],
  kasaragod: [12.4996, 74.9869], kottayam: [9.5916, 76.5222], pala: [9.7086, 76.6841], idukki: [9.8494, 76.971],
  thodupuzha: [9.8959, 76.7184], munnar: [10.0889, 77.0595], alappuzha: [9.4981, 76.3388], cherthala: [9.6845, 76.3375],
  pathanamthitta: [9.2648, 76.787], thiruvalla: [9.3835, 76.5741], kollam: [8.8932, 76.6141], thiruvananthapuram: [8.5241, 76.9366],
  bangalore: [12.9716, 77.5946], chennai: [13.0827, 80.2707], coimbatore: [11.0168, 76.9558],
};

const TOWN_ALIASES: Record<string, string> = {
  cochin: "kochi", trivandrum: "thiruvananthapuram", tvm: "thiruvananthapuram", calicut: "kozhikode", trichur: "thrissur",
  alleppey: "alappuzha", quilon: "kollam", cannanore: "kannur", palghat: "palakkad", bengaluru: "bangalore",
  ekm: "ernakulam", thrippunithura: "tripunithura", tellicherry: "thalassery", kasargod: "kasaragod", edapally: "edappally",
};

const MULTIPLIER: [RegExp, number][] = [
  [/^(cr|crore|crores|c)$/, 1e7],
  [/^(l|lac|lacs|lakh|lakhs|lk)$/, 1e5],
  [/^(k|thousand|thousands)$/, 1e3],
];

function scale(unit: string | undefined): number {
  if (!unit) return 1;
  return MULTIPLIER.find(([re]) => re.test(unit))?.[1] ?? 1;
}

/** "85 lakh", "1.2cr", "₹25,000", "25k" → rupees. Null when there's no amount. */
export function parseMoney(text: string): number | null {
  const m = /(\d[\d,]*(?:\.\d+)?)\s*(crores?|cr|lakhs?|lacs?|lk|l|k|thousands?)?\b/i.exec(text.replace(/₹|rs\.?|inr/gi, " "));
  if (!m) return null;
  const value = parseFloat(m[1].replace(/,/g, "")) * scale(m[2]?.toLowerCase());
  return Number.isFinite(value) ? Math.round(value) : null;
}

/** Budget limits in a sentence: "under 50 lakh", "between 40 and 60 lakh". */
export function parseBudget(text: string): { min: number | null; max: number | null } {
  const t = text.toLowerCase().replace(/₹|rs\.?\s/g, " ");
  const num = "(\\d[\\d,]*(?:\\.\\d+)?)\\s*(crores?|cr|lakhs?|lacs?|lk|l|k|thousands?)?\\b";
  const range = new RegExp(`${num}\\s*(?:-|to|and|–)\\s*${num}`).exec(t);
  if (range && (range[2] || range[4] || Number(range[3].replace(/,/g, "")) >= 1000)) {
    const unit = range[4] ?? range[2];
    return { min: parseMoney(`${range[1]} ${range[2] ?? unit ?? ""}`), max: parseMoney(`${range[3]} ${unit ?? ""}`) };
  }
  const max = new RegExp(`(?:under|below|within|upto|up to|less than|max(?:imum)?|budget(?: is| of|:)?|around|about)\\s*${num}`).exec(t);
  if (max) return { min: null, max: parseMoney(`${max[1]} ${max[2] ?? ""}`) };
  const min = new RegExp(`(?:above|over|more than|min(?:imum)?|starting|from)\\s*${num}`).exec(t);
  if (min) return { min: parseMoney(`${min[1]} ${min[2] ?? ""}`), max: null };
  // A bare amount only counts with a unit: "50 lakh house", not "3 bhk".
  const bare = /(\d[\d,]*(?:\.\d+)?)\s*(crores?|cr|lakhs?|lacs?|l|k)\b/.exec(t);
  return { min: null, max: bare ? parseMoney(bare[0]) : null };
}

export function parsePurpose(text: string): Purpose | null {
  if (/\b(rent|rental|lease|tenant|vadaka|monthly)\b/i.test(text)) return "Rent";
  if (/\b(buy|buying|purchase|sale|sell|selling|own|vangan)\b/i.test(text)) return "Buy";
  return null;
}

export function parseKind(text: string): Kind | null {
  if (/\bvillas?\b/i.test(text)) return "villa";
  if (/\b(flats?|app?art?ments?)\b/i.test(text)) return "flat";
  if (/\b(offices?|commercial|shops?)\b/i.test(text)) return "office";
  if (/\b(plots?|lands?|cents?|sthalam)\b/i.test(text)) return "plot";
  if (/\b(houses?|homes?|veedu|bungalows?)\b/i.test(text)) return "house";
  return null;
}

export function parseBeds(text: string): number | null {
  const words = ["one", "two", "three", "four", "five", "six"];
  const digits = text.replace(/\b(one|two|three|four|five|six)(?=[\s-]*(?:bhk|bed))/gi, (w) => String(words.indexOf(w.toLowerCase()) + 1));
  const m = /(\d+)\s*\+?\s*-?\s*(?:bhk|bed(?:room)?s?\b)/i.exec(digits);
  return m ? parseInt(m[1], 10) : null;
}

/** The place in a message: a known town (typos allowed), or whatever follows
 * "in"/"near"/"at". */
export function parsePlace(text: string): string | null {
  const words = text.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter(Boolean);
  for (const w of words) {
    if (TOWNS[w]) return w;
    if (TOWN_ALIASES[w]) return TOWN_ALIASES[w];
  }
  for (const w of words) {
    if (w.length < 6) continue;
    const near = Object.keys(TOWNS).find((t) => t.length >= 6 && t[0] === w[0] && editDistance(w, t, 1) <= 1);
    if (near) return near;
  }
  const m = /\b(?:in|near|at|around)\s+([a-z][a-z\s]{2,30}?)(?=\s+(?:under|below|within|for|with|to|budget|above|between|and|from|is|my|please|area)\b|[^a-z\s]|\s*$)/i.exec(text);
  const place = m?.[1].trim();
  if (!place || /^(my|the|a|an|this|your|it|me|homedot|general|advance|future|person|chat|app|any)\b/i.test(place)) return null;
  return place;
}

export function titleCase(text: string): string {
  return text.replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

export function formatINR(amount: number): string {
  if (amount >= 1e7) return `₹${+(amount / 1e7).toFixed(2)} Cr`;
  if (amount >= 1e5) return `₹${+(amount / 1e5).toFixed(2)} L`;
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

/** "EMI for 50 lakh at 8.5% for 20 years" → the worked-out numbers. */
export function parseEmi(text: string): { principal: number; rate: number | null; years: number | null } | null {
  if (!/\b(emi|instal?lments?|monthly payment)\b/i.test(text)) return null;
  const rate = /(\d+(?:\.\d+)?)\s*(?:%|percent)/i.exec(text);
  const years = /(\d+)\s*(?:years?|yrs?|y\b)/i.exec(text);
  const rest = text.replace(rate?.[0] ?? "\0", " ").replace(years?.[0] ?? "\0", " ");
  const principal = parseMoney(rest);
  if (!principal || principal < 10000) return null;
  return { principal, rate: rate ? parseFloat(rate[1]) : null, years: years ? parseInt(years[1], 10) : null };
}

export function emi(principal: number, ratePct: number, years: number): number {
  const r = ratePct / 1200;
  const n = years * 12;
  if (r === 0) return principal / n;
  const f = Math.pow(1 + r, n);
  return (principal * r * f) / (f - 1);
}

// Square feet in each land unit used in Kerala listings.
const AREA_UNITS: { re: RegExp; name: string; sqft: number }[] = [
  { re: /^cents?$/, name: "cent", sqft: 435.6 },
  { re: /^acres?$/, name: "acre", sqft: 43560 },
  { re: /^ares?$/, name: "are", sqft: 1076.391 },
  { re: /^hectares?$/, name: "hectare", sqft: 107639.1 },
  { re: /^(sq\.?\s*m(?:t|tr|eter|etre)?s?|square met(?:er|re)s?|sqm)$/, name: "sq m", sqft: 10.7639 },
  { re: /^(sq\.?\s*ya?r?ds?|square yards?|gaj)$/, name: "sq yard", sqft: 9 },
  { re: /^(sq\.?\s*f(?:ee)?t|square f(?:ee|oo)t|sqft)$/, name: "sq ft", sqft: 1 },
];
const UNIT_RE = "(cents?|acres?|hectares?|ares?|sq\\.?\\s*m(?:t|tr|eter|etre)?s?|square met(?:er|re)s?|sqm|sq\\.?\\s*ya?r?ds?|square yards?|gaj|sq\\.?\\s*f(?:ee)?t|square f(?:ee|oo)t|sqft)";

const unitOf = (s: string) => AREA_UNITS.find((u) => u.re.test(s.toLowerCase().trim()));

/** "5 cent in sqft", "how many sq ft is 10 cents". */
export function parseAreaConversion(text: string): { value: number; from: string; to: string; result: number } | null {
  const amount = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*${UNIT_RE}\\b`, "i").exec(text);
  if (!amount) return null;
  const from = unitOf(amount[2]);
  const other = new RegExp(`\\b${UNIT_RE}\\b`, "i").exec(text.replace(amount[0], " "));
  const to = other ? unitOf(other[1]) : undefined;
  if (!from || !to || from === to) return null;
  const value = parseFloat(amount[1]);
  return { value, from: from.name, to: to.name, result: (value * from.sqft) / to.sqft };
}

/** Area typed into the listing chat → square feet ("5 cent" → 2178). A bare
 * number is already in square feet. */
export function parseSqft(text: string): number | null {
  const m = new RegExp(`(\\d[\\d,]*(?:\\.\\d+)?)\\s*${UNIT_RE}?`, "i").exec(text);
  if (!m) return null;
  const value = parseFloat(m[1].replace(/,/g, "")) * (m[2] ? (unitOf(m[2])?.sqft ?? 1) : 1);
  return Number.isFinite(value) && value > 0 ? Math.round(value * 100) / 100 : null;
}

const TRADES: [RegExp, string][] = [
  [/\binteriors?\b|\bmodular kitchen\b|\bwardrobe|\bfalse ceiling\b|\bgypsum\b/i, "interior"],
  [/\barchitects?\b|\barchitecture\b|\bhouse plan\b/i, "architect"],
  [/\bplumb(?:er|ers|ing)\b|\bpipe\b|\btap\b|\bleak/i, "plumb"],
  [/\belectric(?:ian|ians|al)?\b|\bwiring\b/i, "electric"],
  [/\bcarpent(?:er|ers|ry)\b|\bfurniture\b/i, "carpent"],
  [/\bpaint(?:er|ers|ing)?\b/i, "paint"],
  [/\bclean(?:er|ers|ing)\b/i, "clean"],
  [/\blandscap(?:e|er|ing)\b|\bgarden(?:er|ing)?\b/i, "landscap"],
  [/\bcontractors?\b|\bbuilders?\b|\bmasons?\b|\btil(?:e|es|ing) work\b|\bwaterproofing\b/i, "contractor"],
  [/\bengineers?\b|\bstructural\b/i, "engineer"],
  [/\bvaa?st(?:h)?u\b/i, "vaastu"],
  [/\blegal\b|\blawyers?\b|\badvocates?\b/i, "legal"],
  [/\bautomation\b|\bsmart home\b/i, "automation"],
];

const TRADE_WORDS = ["interior", "architect", "plumber", "electrician", "carpenter", "painter", "contractor", "engineer", "landscaping"];

/** Which trade a message is about, as a fragment to look for in the live
 * category names. */
export function parseTrade(text: string): string | null {
  const exact = TRADES.find(([re]) => re.test(text));
  if (exact) return exact[1];
  // "plumbr", "architech"
  for (const word of text.toLowerCase().split(/[^a-z]+/)) {
    const near = word.length >= 6 ? closest(word, TRADE_WORDS) : null;
    if (near) return parseTrade(near);
  }
  return null;
}

/** A mobile number as the visit form sends it ("+91 9876543210"). Numbers
 * from abroad need their country code. */
export function parsePhone(text: string): string | null {
  const m = /\+?\d[\d\s()-]{6,}\d/.exec(text);
  if (!m) return null;
  const digits = m[0].replace(/\D/g, "");
  const indian = /^(?:91|0)?([6-9]\d{9})$/.exec(digits);
  if (indian) return `+91 ${indian[1]}`;
  return m[0].startsWith("+") && !digits.startsWith("91") && digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** "tomorrow", "15 Jan", "15/01/2027", "in 3 months" → YYYY-MM-DD. Lengths of
 * time count from `from`, or today. Day comes before month, as in India. */
export function parseDate(text: string, from?: string): string | null {
  const t = text.toLowerCase().replace(/,/g, " ").replace(/\s+/g, " ").trim();
  const now = new Date();
  const base = from ? new Date(`${from}T00:00:00`) : new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const make = (y: number, m: number, d: number) => {
    const date = new Date(y, m, d);
    return date.getMonth() === m && date.getDate() === d ? iso(date) : null;
  };
  const addMonths = (n: number) => {
    const last = new Date(base.getFullYear(), base.getMonth() + n + 1, 0).getDate();
    return iso(new Date(base.getFullYear(), base.getMonth() + n, Math.min(base.getDate(), last)));
  };
  const addDays = (n: number) => iso(new Date(base.getFullYear(), base.getMonth(), base.getDate() + n));

  if (/\btoday\b|\bnow\b/.test(t)) return iso(now);
  if (/\btomorrow\b/.test(t)) return iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  if (/\bnext week\b/.test(t)) return addDays(7);
  if (/\bnext month\b/.test(t)) return addMonths(1);

  let m = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(t);
  if (m) return make(+m[1], +m[2] - 1, +m[3]);
  m = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/.exec(t);
  if (m) return make(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[2] - 1, +m[1]);

  const month = `(${MONTHS.join("|")})[a-z]*`;
  const dayFirst = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${month}(?: (\\d{4}))?\\b`).exec(t);
  const monthFirst = new RegExp(`\\b${month} (\\d{1,2})(?:st|nd|rd|th)?(?: (\\d{4}))?\\b`).exec(t);
  const named = dayFirst ? { d: +dayFirst[1], m: MONTHS.indexOf(dayFirst[2]), y: dayFirst[3] } : monthFirst ? { d: +monthFirst[2], m: MONTHS.indexOf(monthFirst[1]), y: monthFirst[3] } : null;
  if (named) {
    if (named.y) return make(+named.y, named.m, named.d);
    // Without a year it means the next time that date comes round.
    const soon = make(base.getFullYear(), named.m, named.d);
    return soon && soon < iso(base) ? make(base.getFullYear() + 1, named.m, named.d) : soon;
  }

  const length = /\b(\d+|a|an|one|two|three|six) (day|week|month|year)s?\b/.exec(t);
  if (length) {
    const n = { a: 1, an: 1, one: 1, two: 2, three: 3, six: 6 }[length[1]] ?? Number(length[1]);
    if (n > 1000) return null;
    return { day: () => addDays(n), week: () => addDays(n * 7), month: () => addMonths(n), year: () => addMonths(n * 12) }[length[2]]!();
  }
  const weekday = new RegExp(`^(?:on |this |next |coming )?(${DAYS.join("|")})(?:day|sday|nesday|rsday|urday)?$`).exec(t);
  if (weekday) return addDays((DAYS.indexOf(weekday[1]) - base.getDay() + 7) % 7 || 7);
  return null;
}
