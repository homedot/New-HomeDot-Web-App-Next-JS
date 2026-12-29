import { create } from "zustand";

type Phase = "closed" | "open" | "minimised" | "closing";

interface SupportChatStore {
  phase: Phase;
  /** Bumped to throw the current chat away and begin a fresh one. */
  round: number;
  open: () => void;
  minimise: () => void;
  /** Ends the chat. Its messages only ever live in the mounted window, so
   * unmounting it is what clears the history. */
  close: () => void;
  reset: () => void;
}

// Matches the scSink animation in support-chat.css.
const CLOSE_MS = 200;

export const useSupportChatStore = create<SupportChatStore>((set, get) => ({
  phase: "closed",
  round: 0,
  open: () => set({ phase: "open" }),
  minimise: () => set({ phase: "minimised" }),
  close: () => {
    set({ phase: "closing" });
    setTimeout(() => {
      if (get().phase === "closing") set((s) => ({ phase: "closed", round: s.round + 1 }));
    }, CLOSE_MS);
  },
  reset: () => set((s) => ({ phase: "closed", round: s.round + 1 })),
}));
