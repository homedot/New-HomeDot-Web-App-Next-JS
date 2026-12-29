import type { ProQuery, PropertyQuery } from "./brain";
import { parseBeds, parseBudget, parseKind, parsePlace, parsePurpose, parseTrade } from "./parse";
import { clean } from "./text";

// Follow-ups to a search: "what about thrissur?", "under 60 lakh", "cheaper".
// A message only counts as one when nothing is left after taking out the
// search words, so "loan for a flat in kochi" is never mistaken for one.

const FILLER = new Set(
  "a an the and or but what whats about how in at near around on for with only just any some same instead of to is are there do you have show me find please pls ok okay then now also maybe try can i we want need looking look like prefer something ones one options option results result properties property type under below within upto up less than above over more between max maximum minimum min from budget price range area location place bhk bed beds bedroom bedrooms per month monthly make it change good best near by nearby professional professionals see let".split(" "),
);

const strip = (text: string, place: string | null) => {
  let t = ` ${clean(text)} `;
  if (place) t = t.replace(` ${place.toLowerCase()} `, " ");
  return t
    .replace(/₹|\brs\b|\binr\b/g, " ")
    .replace(/\d[\d.]*\s*\+?\s*(crores?|cr|lakhs?|lacs?|lk|l|k|thousands?|bhk)?\b/g, " ")
    .replace(/\b(one|two|three|four|five|six)(?=\s+(bhk|bed))/g, " ")
    .split(/[\s-]+/)
    .filter((w) => w && !FILLER.has(w));
};

const ANYWHERE = /\b(anywhere|any (area|place|location)|everywhere|all areas)\b/;
const ANY_BUDGET = /\b(any|no) (budget|price)( limit)?\b/;
const SELLING = /\b(sell|selling|my|list|post|add)\b/;

export const wantsMore = (text: string) => /^(please )?((show|see|view|load|get|give|any)( me)?( some| any)? )?(more|next|others|other ones|other options|more (options|results|properties|homes|houses|professionals|people))( please)?$/.test(clean(text));

export function refineProperty(text: string, last: PropertyQuery, typicalPrice: number | null): PropertyQuery | null {
  const t = clean(text);
  if (SELLING.test(t) || parseTrade(text)) return null;

  if (/^(show |find |any |anything |something )*(me )?(cheaper|less expensive|lower price|lower budget|low budget)( ones?| options?| properties| homes?| houses?)?$/.test(t)) {
    const from = last.max ?? typicalPrice;
    return from ? { ...last, min: null, max: Math.round(from * 0.8) } : null;
  }
  if (/^(show |find |any |anything |something )*(me )?(bigger|larger)( ones?| options?| homes?| houses?| flats?)?$/.test(t)) return last.beds ? { ...last, beds: last.beds + 1 } : null;

  const place = parsePlace(text);
  const kind = parseKind(text);
  const purpose = parsePurpose(text);
  const beds = parseBeds(text);
  const { min, max } = parseBudget(text);
  const anywhere = ANYWHERE.test(t);
  const anyBudget = ANY_BUDGET.test(t);
  if (!place && !kind && !purpose && !beds && min === null && max === null && !anywhere && !anyBudget) return null;
  // Said in full, it's a new search rather than a change to the last one.
  if (purpose && place && (kind || beds)) return null;

  const left = strip(text, place).filter((w) => !parseKind(w) && !parsePurpose(w) && parsePlace(w) === null && !/^(anywhere|everywhere|no|limit|areas)$/.test(w));
  if (left.length) return null;

  const switched = purpose !== null && purpose !== last.purpose;
  return {
    purpose: purpose ?? last.purpose,
    kind: kind ?? last.kind,
    // A plot has no bedrooms, and a sale budget means nothing for rent.
    beds: kind === "plot" || kind === "office" ? null : (beds ?? last.beds),
    place: anywhere ? null : (place ?? last.place),
    min: min !== null || max !== null ? min : anyBudget || switched ? null : last.min,
    max: min !== null || max !== null ? max : anyBudget || switched ? null : last.max,
  };
}

export function refinePro(text: string, last: ProQuery): ProQuery | null {
  const place = parsePlace(text);
  const trade = parseTrade(text);
  const anywhere = ANYWHERE.test(clean(text));
  if ((!place && !trade && !anywhere) || SELLING.test(clean(text)) || parseKind(text)) return null;
  if (strip(text, place).some((w) => !parseTrade(w) && parsePlace(w) === null && !/^(anywhere|everywhere|areas)$/.test(w))) return null;
  return { text, trade: trade ?? last.trade, place: anywhere ? null : (place ?? last.place) };
}

export type Reference = { do: "save" | "visit" | "enquire" | "open" | "about"; which: string | null };

/** "Save the second one", "tell me about the first", "visit it". `which` is
 * the wording that names the item, or null for "it" and "this one". */
export function parseReference(text: string): Reference | null {
  const t = clean(text);
  if (t.split(" ").length > 9 || /\bmy\b/.test(t)) return null;
  const named = /\b(first|second|third|fourth|fifth|sixth|last)\b|\b[1-6](st|nd|rd|th)\b|\b(number|no|option) ?[1-6]\b/.test(t);
  // "it" alone is too vague: "is it free?" isn't about the last property.
  const it = /\b(it|this|that|this one|that one|this property|that property)( please| now)?$/.test(t);
  if (!named && !it) return null;
  if (/\b(first|last) (time|step|name|payment|week|month|year|response|thing)\b/.test(t)) return null;
  const which = named ? text : null;
  if (/\b(save|shortlist|favou?rite|like)\b/.test(t)) return { do: "save", which };
  if (/\b(visit|see it in person|tour|site visit|book)\b/.test(t)) return { do: "visit", which };
  if (/\b(enquire|enquiry|inquire|contact|message|hire)\b/.test(t)) return { do: "enquire", which };
  if (/\b(open|view|full page)\b/.test(t)) return { do: "open", which };
  if (/\b(tell|more|about|details?|info|describe|show)\b/.test(t) || (named && t.split(" ").length <= 4)) return { do: "about", which };
  return null;
}
