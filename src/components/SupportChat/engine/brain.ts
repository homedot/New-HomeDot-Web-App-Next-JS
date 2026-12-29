import type { ActionId, ChatMode, Topic } from "../types";
import { PROFESSIONAL_TOPICS } from "../knowledge/professional";
import { USER_TOPICS } from "../knowledge/user";
import { clean } from "./text";
import { createMatcher, MAYBE, SURE, type Matcher } from "./match";
import {
  emi,
  formatINR,
  parseAreaConversion,
  parseBeds,
  parseBudget,
  parseEmi,
  parseKind,
  parsePlace,
  parsePurpose,
  parseTrade,
  type Kind,
  type Purpose,
} from "./parse";

export interface PropertyQuery {
  purpose: Purpose | null;
  kind: Kind | null;
  beds: number | null;
  place: string | null;
  min: number | null;
  max: number | null;
}

export interface ProQuery {
  trade: string | null;
  place: string | null;
  text: string;
}

export type Decision =
  | { type: "say"; text: string[]; chips?: Topic["chips"] }
  | { type: "topics"; topics: Topic[] }
  | { type: "property"; query: PropertyQuery }
  | { type: "pro"; query: ProQuery }
  | { type: "suggest"; topics: Topic[] }
  | { type: "lost" };

const matchers: Record<ChatMode, Matcher> = {
  user: createMatcher(USER_TOPICS),
  professional: createMatcher(PROFESSIONAL_TOPICS),
};

const TOPICS: Record<ChatMode, Topic[]> = { user: USER_TOPICS, professional: PROFESSIONAL_TOPICS };

export function topicByAction(mode: ChatMode, action: ActionId): Topic | undefined {
  return TOPICS[mode].find((t) => t.action === action);
}

const pick = (options: string[]) => options[Math.floor(Math.random() * options.length)];

const QUESTION = /^(how|what|whats|why|when|where|who|which|is|are|am|can|could|do|does|did|will|should|shall|tell me|explain)\b/;

export function looksLikeQuestion(text: string): boolean {
  return text.trim().endsWith("?") || QUESTION.test(clean(text));
}

function smallTalk(text: string, mode: ChatMode): Decision | null {
  const t = clean(text);
  const words = t.split(" ").length;
  const say = (...lines: string[]): Decision => ({ type: "say", text: lines });

  // Asked directly, it says plainly what it is and how to reach a person.
  if (/\b(are|r) (you|u|this) (a |an )?(real |actual )?(human|person|bot|robot|machine|computer|ai|chatbot|automated)\b|\bis (this|it) (a |an )?(real |actual )?(human|person|bot|robot|ai|automated|chatbot)\b|\bam i (talking|chatting|speaking) (to|with) (a |an )?(real |actual )?(human|person|bot|robot|ai)\b/.test(t))
    return {
      type: "say",
      text: [
        "I'm HomeDot's automated support chat, so not a person. I can answer questions, search listings and send enquiries for you.",
        "If you'd rather talk to someone on our team, I'll share their number.",
      ],
      chips: [{ label: "Talk to the team", send: "contact support", icon: "phone" }],
    };
  if (words <= 6 && /\b(who are you|your name|what are you|what can you do|how can you help)\b/.test(t))
    return say(
      mode === "professional"
        ? "I'm HomeDot Pro Support. I can check your enquiries, projects and verification, and help with anything in your workspace."
        : "I'm HomeDot Support. I can find homes and professionals, send an enquiry, list your property, and answer anything about HomeDot.",
    );
  if (words <= 6 && /^(hi+|hey+|hello+|hlo|hai|helo|namaste|namaskaram|good (morning|afternoon|evening)|yo)\b/.test(t) && !/\b(need|want|find|list|sell|how|my)\b/.test(t))
    return say(pick(["Hello! What can I help you with?", "Hi there! What's on your mind?", "Hey! How can I help?"]));
  if (words <= 6 && /\b(how|hw) (are|r) (you|u)\b|\bhows it going\b|\bsukhamano\b/.test(t)) return say("All good here, thanks for asking! What can I help you with today?");
  if (words <= 8 && /\b(thanks?|thank you|thankyou|thx|tnx|ty|nanni)\b/.test(t))
    return say(pick(["You're very welcome! Anything else?", "Happy to help! I'm here if anything else comes up.", "Any time! Is there something else I can do?"]));
  if (words <= 5 && /\b(bye|goodbye|see you|good night|tata)\b/.test(t)) return say("Take care! Open this chat again whenever you need a hand.");
  if (words <= 4 && /^(great|good|nice|super|awesome|perfect|cool|wow|excellent|adipoli|kollam|love it|amazing)( work| job| one| thanks)?$/.test(t)) return say(pick(["Glad to hear it! What's next?", "Lovely! Anything else I can help with?"]));
  if (words <= 3 && /^(ok|okay|k|sure|fine|alright|got it|yes|yeah|yep|no|nope|hmm+|sheri)$/.test(t))
    return say(/^(no|nope)$/.test(t) ? "No problem. I'm here if you need anything." : "Great. Just tell me what you'd like to do next.");
  if (/\b(stupid|idiot|useless|fuck|shit|nonsense|waste)\b/.test(t))
    return { type: "say", text: ["I'm sorry this hasn't been helpful. Tell me the problem in a few words and I'll try again, or our team can take over."], chips: [{ label: "Talk to the team", send: "contact support", icon: "phone" }] };
  return null;
}

function calculators(text: string): Decision | null {
  const loan = parseEmi(text);
  if (loan) {
    const rate = loan.rate ?? 8.5;
    const years = loan.years ?? 20;
    if (rate > 40 || years < 1 || years > 40) return { type: "say", text: ["Those numbers look a little off. Try something like **EMI for 50 lakh at 8.5% for 20 years**."] };
    const monthly = emi(loan.principal, rate, years);
    const total = monthly * years * 12;
    const assumed = loan.rate === null || loan.years === null ? ` I've assumed ${[loan.rate === null && `${rate}% interest`, loan.years === null && `${years} years`].filter(Boolean).join(" and ")}.` : "";
    return {
      type: "say",
      text: [
        `For ${formatINR(loan.principal)} at ${rate}% over ${years} years, the EMI is about **₹${Math.round(monthly).toLocaleString("en-IN")} a month**.${assumed}`,
        `You'd pay about ${formatINR(total - loan.principal)} in interest, ${formatINR(total)} in all. Your bank will confirm the exact figures.`,
      ],
    };
  }
  const area = parseAreaConversion(text);
  if (area) {
    const result = area.result >= 100 ? Math.round(area.result).toLocaleString("en-IN") : String(+area.result.toFixed(2));
    return { type: "say", text: [`**${area.value} ${area.from}** is about **${result} ${area.to}**.`] };
  }
  return null;
}

function search(text: string): Decision | null {
  const t = clean(text);
  if (/^(how|why|what|when|is|are|can i|do i|does|should|which documents)\b/.test(t) && !/\b(available|show|find|any)\b/.test(t)) return null;
  // "my house" is the user's own property, not one they're looking for.
  if (/\b(sell|selling|vilkkan|rent out|give .*rent|my (house|home|flat|villa|plot|land|property|apartment)|(list|post|add|advertise) (a |my |the )?(property|house|flat|villa|plot|land))\b/.test(t)) {
    if (!parseTrade(text)) return null;
  }
  const place = parsePlace(text);
  const trade = parseTrade(text);
  if (trade && (place || /\b(find|need|want|looking|search|hire|show|best|good|near|venam|veno)\b/.test(t) || t.split(" ").length <= 3)) {
    if (!/\b(cost|price|fee|charge|join|register|i am an?|im an?)\b/.test(t)) return { type: "pro", query: { trade, place, text } };
  }
  const kind = parseKind(text);
  const beds = parseBeds(text);
  const { min, max } = parseBudget(text);
  const purpose = parsePurpose(text);
  const details = [place, beds, min ?? max, purpose].filter((x) => x !== null).length;
  const subject = kind || beds || /\bpropert(y|ies)\b/.test(t);
  if (subject && details >= 1 && !/\b(build|construct|construction|renovat\w*|loan|emi|documents?|cost|clean\w*|repair|visit|verified|before)\b/.test(t))
    return { type: "property", query: { purpose, kind, beds, place, min, max } };
  return null;
}

/** Works out what a message is asking for. `about` is the subject of the last
 * answer, so "how long does it take?" is read in that light. */
export function decide(text: string, mode: ChatMode, about?: string): Decision {
  const direct = smallTalk(text, mode) ?? calculators(text) ?? (mode === "user" ? search(text) : null);
  if (direct) return direct;

  const { rank } = matchers[mode];

  // Two questions in one message get two answers.
  const parts = text.split(/[?!.\n]+|\b(?:and also|also)\b/i).map((p) => p.trim()).filter((p) => p.length > 5);
  if (parts.length > 1 && parts.length <= 4) {
    const found = parts.map((p) => rank(p)[0]).filter((m) => m && m.score >= SURE);
    const topics = [...new Set(found.map((m) => m.topic))];
    if (topics.length > 1 && topics.every((t) => t.answer)) return { type: "topics", topics: topics.slice(0, 2) };
  }

  let ranked = rank(text);
  if ((ranked[0]?.score ?? 0) < SURE && about) {
    const inContext = rank(`${text} ${about}`);
    if ((inContext[0]?.score ?? 0) >= SURE) ranked = inContext;
  }
  const best = ranked[0];
  if (best && best.score >= SURE) {
    // "How do I list my property?" wants the steps, not to be dropped into
    // the form. The steps end with a button that starts it.
    const steps = /^(how|what (is|are) the (steps|process)|steps|process|where)\b/.test(clean(text)) && ranked.find((m) => m.topic.id === `how-${best.topic.id.replace("start-", "")}`);
    return { type: "topics", topics: [steps ? steps.topic : best.topic] };
  }
  const guesses = ranked.filter((m) => m.score >= MAYBE && m.topic.title).slice(0, 3);
  if (guesses.length > 0) return { type: "suggest", topics: guesses.map((m) => m.topic) };
  return { type: "lost" };
}
