import { useEffect, useState } from "react";
import { connectSocket, scheduleSocketDisconnect, socket } from "@/lib/socket";
import { clearStoredToken, queueTokenKey, requeueKey, storedTokenForRoom, useGameStore } from "@/store/gameStore";
import type { ChatMessage, MatchPublicState, QuestionAttempt, RoomState, SavedDraft } from "@/types";

export const useArenaSocket = (roomId: string, playerName: string) => {
  const setRoom = useGameStore((state) => state.setRoom);
  const setMatch = useGameStore((state) => state.setMatch);
  const setSession = useGameStore((state) => state.setSession);
  const clearSession = useGameStore((state) => state.clearSession);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [errorNotice, setErrorNotice] = useState("");
  const [connection, setConnection] = useState<"connecting" | "connected" | "disconnected" | "expired">("connecting");
  const [sessionVersion, setSessionVersion] = useState(0);

  useEffect(() => {
    if (!roomId || !playerName) return;
    let seated = false;
    let expired = false;
    let active = true;
    let retries = 0;
    let retryTimer: number | undefined;
    const addMessage = (incoming: Omit<ChatMessage, "id">) =>
      setMessages((current) => [...current, { ...incoming, id: `${incoming.sentAt}-${Math.random()}` }].slice(-80));
    const join = () => {
      if (expired) return;
      seated = false;
      setConnection("connecting");
      const token = storedTokenForRoom(roomId);
      if (token) socket.emit("room:reconnect", { roomId, reconnectToken: token });
      else socket.emit("room:join", { roomId, username: playerName });
    };
    const onConnect = () => join();
    const onDisconnect = () => {
      window.clearTimeout(retryTimer);
      seated = false;
      setConnection((current) => (current === "expired" ? current : "disconnected"));
    };
    const onSession = (payload: { roomId: string; seatId: string; reconnectToken: string }) => {
      if (payload.roomId === roomId) {
        window.clearTimeout(retryTimer);
        retries = 0;
        seated = true;
        setSession(payload.seatId, payload.reconnectToken, roomId);
        setSessionVersion((version) => version + 1);
        setErrorNotice("");
      }
    };
    const onRoom = (state: RoomState) => {
      if (seated && state.metadata.roomId === roomId) setRoom(state);
    };
    const onMatch = (state: MatchPublicState) => {
      if (!seated || state.roomId !== roomId) return;
      if (state.phase === "COUNTDOWN" || state.phase === "QUESTION")
        sessionStorage.removeItem(queueTokenKey(roomId));
      setMatch(state);
      setConnection("connected");
    };
    const onChat = (message: Omit<ChatMessage, "id">) => addMessage(message);
    const onError = (payload: { message?: string } | string) =>
      setErrorNotice(typeof payload === "string" ? payload : (payload.message ?? "Something went wrong."));
    const onReconnectFailed = (payload?: { message?: string }) => {
      seated = false;
      // On refresh the new socket can reach the server before the old one closes.
      if (payload?.message === "That guest seat is connected elsewhere." && retries < 10 && storedTokenForRoom(roomId)) {
        window.clearTimeout(retryTimer);
        retryTimer = window.setTimeout(() => {
          if (active && socket.connected && !seated) join();
        }, Math.min(500 * ++retries, 2000));
        return;
      }
      expired = true;
      const queueToken = sessionStorage.getItem(queueTokenKey(roomId));
      if (queueToken) sessionStorage.setItem(requeueKey(playerName), queueToken);
      clearStoredToken(roomId);
      clearSession();
      setErrorNotice(payload?.message ?? "The guest seat expired. The match ended safely.");
      setConnection("expired");
    };
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("room:session", onSession);
    socket.on("room:state", onRoom);
    socket.on("match:state", onMatch);
    socket.on("chat:message", onChat);
    socket.on("server:error", onError);
    socket.on("room:reconnect-failed", onReconnectFailed);
    connectSocket();
    if (socket.connected) {
      queueMicrotask(() => {
        if (active && socket.connected) join();
      });
    }
    return () => {
      active = false;
      window.clearTimeout(retryTimer);
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("room:session", onSession);
      socket.off("room:state", onRoom);
      socket.off("match:state", onMatch);
      socket.off("chat:message", onChat);
      socket.off("server:error", onError);
      socket.off("room:reconnect-failed", onReconnectFailed);
      scheduleSocketDisconnect();
    };
  }, [clearSession, playerName, roomId, setMatch, setRoom, setSession]);

  return {
    messages,
    errorNotice,
    connection,
    sessionVersion,
    sendChat: (message: string) => {
      if (socket.connected && message.trim()) socket.emit("chat:send", { message });
    },
    ready: () => socket.connected && socket.emit("match:ready"),
    saveDraft: (draft: QuestionAttempt & Pick<SavedDraft, "revision">) => {
      if (socket.connected) socket.emit("match:draft", draft);
    },
    submit: (attempt: QuestionAttempt) => {
      if (socket.connected) socket.emit("match:submit", attempt);
    },
    skipReveal: () => socket.connected && socket.emit("match:reveal-skip"),
    rematch: () => socket.connected && socket.emit("match:rematch"),
    leave: () => {
      clearStoredToken(roomId);
      if (socket.connected) socket.emit("room:leave");
    },
  };
};
