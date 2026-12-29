import type { IconName } from "@/components/Icon";

export type ChatMode = "user" | "professional";

/** Things the chat can do rather than just explain. */
export type ActionId =
  | "start-enquiry"
  | "start-listing"
  | "find-property"
  | "find-pro"
  | "my-enquiries"
  | "my-projects"
  | "my-listings"
  | "pro-enquiries"
  | "pro-projects"
  | "pro-profile"
  | "review-response"
  | "edit-enquiry"
  | "delete-enquiry"
  | "complete-project"
  | "rate-project"
  | "sold-listing"
  | "delete-listing"
  | "visit"
  | "respond-enquiry"
  | "decline-enquiry"
  | "start-project"
  | "add-work"
  | "favourites"
  | "notifications"
  | "blogs"
  | "login"
  | "contact";

/** A quick reply. Tapping one with `href` opens that page; otherwise the
 * label is posted as the user's own message and `send` (or the label) is what
 * gets understood. */
export interface Chip {
  label: string;
  send?: string;
  href?: string;
  icon?: IconName;
  primary?: boolean;
  /** A few words under the label on the Explore screen. */
  hint?: string;
}

/** One thing the support chat knows how to answer. `asks` are example
 * phrasings: a message is matched against them by wording overlap, so adding
 * a phrasing here is all it takes to teach the chat a new way to ask. */
export interface Topic {
  id: string;
  asks: string[];
  /** Each entry is one bubble. `**bold**` is supported. */
  answer?: string[];
  /** Numbered steps shown under the answer. */
  steps?: string[];
  chips?: Chip[];
  /** Done straight away when asked for. A topic with an `answer` as well gives
   * that to "how do I…" questions, and offers to do it. */
  action?: ActionId;
  /** Words that stand for this topic in a follow-up ("how long does it take?"). */
  about?: string;
  /** Short label used in "Did you mean…" suggestions. Omit to never suggest. */
  title?: string;
}

export interface StatusRow {
  title: string;
  sub?: string;
  status?: string;
  tone?: "good" | "wait" | "bad" | "info";
  href?: string;
  /** Tapping the row chooses this item instead of opening a page. */
  pick?: string;
}

export interface PropertyResult {
  id: string;
  slug: string;
  purpose: "Buy" | "Rent";
  amount: number;
  title: string;
  location: string;
  price: string;
  meta: string;
  img: string;
  href: string;
}

export interface ProResult {
  name: string;
  profession: string;
  location: string;
  avatar?: string;
  meta: string;
  verified: boolean;
  slug: string;
  userId?: string;
}

export type Block =
  | { type: "welcome"; title: string; text: string }
  | { type: "steps"; items: string[] }
  | { type: "properties"; items: PropertyResult[] }
  | { type: "pros"; items: ProResult[] }
  | { type: "rows"; items: StatusRow[] }
  | { type: "summary"; title: string; rows: [string, string][]; images?: string[] }
  | { type: "contact" }
  | { type: "success"; title: string; text: string };

export interface Message {
  id: number;
  from: "user" | "support";
  text?: string;
  block?: Block;
  at: number;
}

/** What the message box turns into while the chat waits for an answer. */
export type Ask =
  | { kind: "text"; placeholder: string; numeric?: boolean }
  /** `label` heads the search. With `loose`, typed words go to the chat (it may
   * be "anywhere" or something else entirely) and only a pick is a place. */
  | { kind: "location"; placeholder: string; label?: string; loose?: boolean }
  | { kind: "photos"; min?: number }
  | { kind: "amenities" };

export interface PlaceValue {
  address: string;
  lat: number;
  lng: number;
  city?: string;
  state?: string;
  country?: string;
}
