import { create } from "zustand";
import type { MatchPublicState, RoomState } from "@/types";

const NAME_KEY = "fe-arena-guest-name";
const TOKEN_KEY = "fe-arena-seat-token";
const DRAFT_REVISION_KEY = "fe-arena-draft-revision";
export const queueTokenKey = (roomId: string) => `fe-arena-queue:${roomId}`;
export const requeueKey = (name: string) => `fe-arena-requeue:${name}`;
const DEFAULT_NAME = "";
const readName = () =>
  typeof window === "undefined" ? DEFAULT_NAME : (window.localStorage.getItem(NAME_KEY) ?? DEFAULT_NAME);

export type AppStore = {
  playerName: string;
  room: RoomState | null;
  match: MatchPublicState | null;
  seatId: string | null;
  reconnectToken: string | null;
  setPlayerName: (name: string) => void;
  setRoom: (room: RoomState) => void;
  setMatch: (match: MatchPublicState) => void;
  setSession: (seatId: string, token: string, roomId: string) => void;
  clearSession: () => void;
};
const tokenFor = (roomId: string) =>
  typeof window === "undefined" ? null : window.sessionStorage.getItem(`${TOKEN_KEY}:${roomId}`);
export const storedTokenForRoom = tokenFor;

export const nextDraftRevision = (roomId: string, savedRevision: number) => {
  // Keep the last sent revision across refreshes even when the server snapshot has no draft.
  const key = `${DRAFT_REVISION_KEY}:${roomId}`;
  const previousRevision = Number(window.sessionStorage.getItem(key));
  const revision = Math.max(savedRevision, Number.isSafeInteger(previousRevision) ? previousRevision : 0) + 1;
  window.sessionStorage.setItem(key, String(revision));
  return revision;
};

export const useGameStore = create<AppStore>((set) => ({
  playerName: readName(),
  room: null,
  match: null,
  seatId: null,
  reconnectToken: null,
  setPlayerName: (name) => {
    const normalized = name.trim().slice(0, 24);
    if (typeof window !== "undefined") window.localStorage.setItem(NAME_KEY, normalized);
    set({ playerName: normalized });
  },
  setRoom: (room) => set({ room }),
  setMatch: (match) => set({ match }),
  setSession: (seatId, token, roomId) => {
    if (typeof window !== "undefined") window.sessionStorage.setItem(`${TOKEN_KEY}:${roomId}`, token);
    set({ seatId, reconnectToken: token });
  },
  clearSession: () => set({ seatId: null, reconnectToken: null, room: null, match: null }),
}));

export const clearStoredToken = (roomId: string) => {
  if (typeof window !== "undefined") {
    window.sessionStorage.removeItem(`${TOKEN_KEY}:${roomId}`);
    window.sessionStorage.removeItem(`${DRAFT_REVISION_KEY}:${roomId}`);
    window.sessionStorage.removeItem(queueTokenKey(roomId));
  }
};
