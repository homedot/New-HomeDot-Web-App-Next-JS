import type { Topic } from "../types";
import { correct, tokens } from "./text";

export interface Match {
  topic: Topic;
  score: number;
}

export interface Matcher {
  rank: (text: string) => Match[];
}

// An answer is given at SURE; between MAYBE and SURE the chat offers its best
// guesses instead of risking a wrong answer.
export const SURE = 0.56;
export const MAYBE = 0.34;

/** Scores a message against every topic's example phrasings. Rare words count
 * for more than common ones, so "refund" matters more than "property". */
export function createMatcher(topics: Topic[]): Matcher {
  const examples = topics.flatMap((topic) => topic.asks.map((ask) => ({ topic, words: tokens(ask) })));
  const seenIn = new Map<string, Set<string>>();
  for (const { topic, words } of examples) {
    for (const w of words) {
      if (!seenIn.has(w)) seenIn.set(w, new Set());
      seenIn.get(w)!.add(topic.id);
    }
  }
  const vocab = new Set(seenIn.keys());
  const weight = (w: string) => Math.log(1 + topics.length / (seenIn.get(w)?.size ?? 1));
  // A word no topic uses still counts against a match, or "capital of
  // France" would match anything that shares one word with it.
  const unknownWeight = Math.log(1 + topics.length / 3);

  return {
    rank: (text) => {
      const words = [...new Set(tokens(text).map((w) => correct(w, vocab)))];
      if (words.length === 0) return [];
      const total = words.reduce((sum, w) => sum + (vocab.has(w) ? weight(w) : unknownWeight), 0);
      const best = new Map<string, Match>();
      for (const { topic, words: ask } of examples) {
        if (ask.length === 0) continue;
        const askTotal = ask.reduce((sum, w) => sum + weight(w), 0);
        const shared = ask.reduce((sum, w) => sum + (words.includes(w) ? weight(w) : 0), 0);
        if (shared === 0) continue;
        const overlap = (2 * shared) / (total + askTotal);
        const covered = shared / askTotal;
        // Longer messages carry extra detail, so covering a whole example
        // counts for a lot, unless that example is a single word.
        const score = ask.length > 1 ? overlap * 0.55 + covered * 0.45 : overlap * 0.8 + covered * 0.2;
        if (score > (best.get(topic.id)?.score ?? 0)) best.set(topic.id, { topic, score });
      }
      return [...best.values()].sort((a, b) => b.score - a.score);
    },
  };
}
