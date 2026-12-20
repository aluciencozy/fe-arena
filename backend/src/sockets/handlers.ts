import type { Server, Socket } from "socket.io";
import { ClientEventSchemas, PAUSE_SECONDS, ServerEventSchemas, type QuestionAttempt } from "../../../shared/domain.js";
import type { AuthVerifier } from "../services/auth.service.js";
import {
  createRoom,
  createPrivateRoom,
  attachSeat,
  bindSeatAuthIdentity,
  disconnectSocket,
  getMetadata,
  getRoomForSocket,
  getSeatForSocket,
  getSeats,
  joinRoom,
  reconnectRoom,
  removeRoom,
  removeSeat,
} from "../services/room.service.js";
import {
  dequeue,
  enqueue,
  QUEUE_NAME_TAKEN_MESSAGE,
  retainQueueEntry,
  suspend,
  type StoredQueueEntry,
} from "../services/queue.service.js";
import {
  clearMatch,
  ensureMatch,
  getMatchState,
  leaveMatch,
  pauseForDisconnect,
  resumeAfterReconnect,
  saveDraft,
  skipReveal,
  submitAnswer,
  toggleReady,
  requestRematch,
  type MatchPublicState,
} from "../services/match.service.js";
import { clearSolo, soloNext, soloSubmit, startSolo } from "../services/solo.service.js";
import { FixedWindowLimiter } from "../security.js";

const reconnectTimers = new Map<string, ReturnType<typeof setTimeout>>();
const readinessChecks = new Map<string, {
  expiresAt: number;
  timer: ReturnType<typeof setTimeout>;
  entries: ReadonlyMap<string, StoredQueueEntry>;
}>();
const chatTimes = new Map<string, number>();
const ACTIVE_PHASES = new Set(["COUNTDOWN", "QUESTION", "REVEAL", "PAUSED"]);
const WAITING_FOR_READY = new Set(["LOBBY", "READY", "REMATCH"]);

type SafeSeat = { seatId: string; name: string; connected: boolean };
const safeSeats = (roomId: string): SafeSeat[] =>
  getSeats(roomId).map(({ seatId, name, connected }) => ({ seatId, name, connected }));
const output = <T>(schema: { parse: (value: unknown) => T }, value: unknown): T => schema.parse(value);
const emitRoom = (io: Server, roomId: string) => {
  const metadata = getMetadata(roomId);
  if (!metadata) return;
  io.to(roomId).emit("room:state", output(ServerEventSchemas["room:state"], { metadata, seats: safeSeats(roomId) }));
};
const makeEvents = (io: Server, roomId: string) => ({
  emit: (snapshotFor: (seatId: string) => MatchPublicState, onlySeatId?: string) => {
    for (const seat of getSeats(roomId)) {
      if (!seat.socketId || (onlySeatId !== undefined && onlySeatId !== seat.seatId)) continue;
      io.sockets.sockets.get(seat.socketId)?.emit(
        "match:state", output(ServerEventSchemas["match:state"], snapshotFor(seat.seatId)),
      );
    }
  },
  message: (text: string) =>
    io
      .to(roomId)
      .emit(
        "chat:message",
        output(ServerEventSchemas["chat:message"], { type: "system", sender: "FE Arena", text, sentAt: Date.now() }),
      ),
});
const error = (socket: Socket, message: string, code = "BAD_REQUEST") =>
  socket.emit("server:error", output(ServerEventSchemas["server:error"], { code, message }));
const bindVerifiedIdentity = (socket: Socket, roomId: string, seatId: string) => {
  const authUserId = (socket.data as { authUserId?: unknown }).authUserId;
  bindSeatAuthIdentity(roomId, seatId, typeof authUserId === "string" ? authUserId : undefined);
};
const session = (socket: Socket) => {
  const seat = getSeatForSocket(socket.id);
  const roomId = getRoomForSocket(socket.id);
  return seat && roomId ? { seat, roomId } : null;
};
const enterRoom = (
  io: Server,
  socket: Socket,
  roomId: string,
  seat: { seatId: string; name: string; reconnectToken: string },
) => {
  clearSolo(socket.id);
  socket.join(roomId);
  socket.emit(
    "room:session",
    output(ServerEventSchemas["room:session"], { roomId, seatId: seat.seatId, reconnectToken: seat.reconnectToken }),
  );
  ensureMatch(roomId);
  emitRoom(io, roomId);
  const state = getMatchState(roomId, seat.seatId);
  if (state) socket.emit("match:state", output(ServerEventSchemas["match:state"], state));
};
const clearReadinessTimer = (roomId: string) => {
  const check = readinessChecks.get(roomId);
  if (check) clearTimeout(check.timer);
  readinessChecks.delete(roomId);
};
const cancelPublicPair = (io: Server, roomId: string, leavingSeatId?: string) => {
  const check = readinessChecks.get(roomId);
  clearReadinessTimer(roomId);
  for (const seat of getSeats(roomId)) {
    const entry = check?.entries.get(seat.seatId);
    if (entry) retainQueueEntry(entry, seat.socketId ?? entry.socketId);
    const timer = reconnectTimers.get(seat.reconnectToken);
    if (timer) clearTimeout(timer);
    reconnectTimers.delete(seat.reconnectToken);
    const client = seat.socketId ? io.sockets.sockets.get(seat.socketId) : undefined;
    client?.leave(roomId);
    if (seat.seatId !== leavingSeatId)
      client?.emit("room:reconnect-failed", output(ServerEventSchemas["room:reconnect-failed"], {
        message: "The public match did not start. Return to the queue to find another opponent.",
      }));
  }
  removeRoom(roomId);
  clearMatch(roomId);
};
const startReadinessCheck = (
  io: Server,
  roomId: string,
  entries: ReadonlyMap<string, StoredQueueEntry> = new Map(),
) => {
  const duration = PAUSE_SECONDS * 1000;
  const timer = setTimeout(() => cancelPublicPair(io, roomId), duration);
  timer.unref?.();
  readinessChecks.set(roomId, { expiresAt: Date.now() + duration, timer, entries });
};
const expireDisconnectedSeat = (io: Server, roomId: string, seatId: string, token: string) => {
  reconnectTimers.delete(token);
  const seat = getSeats(roomId).find((candidate) => candidate.seatId === seatId);
  if (!seat || seat.connected) return;
  const state = getMatchState(roomId);
  if (state?.source === "public" && WAITING_FOR_READY.has(state.phase)) {
    cancelPublicPair(io, roomId);
    return;
  }
  const seats = getSeats(roomId);
  const abandoned = seats.length > 0 && seats.every((candidate) => !candidate.connected);
  if (state && ACTIVE_PHASES.has(state.phase))
    leaveMatch(roomId, seatId, abandoned ? "abandoned" : "expired", makeEvents(io, roomId));
  const removal = removeSeat(roomId, seatId);
  if (!removal) return;
  emitRoom(io, roomId);
  if (removal.remaining.length === 0) clearMatch(roomId);
};
const reserveDisconnectedSeat = (io: Server, roomId: string, seatId: string, token: string) => {
  const oldTimer = reconnectTimers.get(token);
  if (oldTimer) clearTimeout(oldTimer);
  const timer = setTimeout(() => expireDisconnectedSeat(io, roomId, seatId, token), PAUSE_SECONDS * 1000);
  timer.unref?.();
  reconnectTimers.set(token, timer);
};

const validate = (socket: Socket, schema: { safeParse: (value: unknown) => any }, value: unknown): any => {
  const result = schema.safeParse(value);
  if (!result.success || result.data === undefined) {
    error(socket, "The request shape is invalid.");
    return null;
  }
  return result.data;
};
type PrivateRoomAck = { ok: true; roomId: string } | { ok: false; error: string };
const respondPrivateRoom = (ack: unknown, response: PrivateRoomAck) => {
  if (typeof ack === "function") (ack as (value: PrivateRoomAck) => void)(response);
};
const validateEmpty = (
  socket: Socket,
  schema: { safeParse: (value: unknown) => { success: boolean } },
  value: unknown,
) => {
  if (schema.safeParse(value).success) return true;
  error(socket, "The request shape is invalid.");
  return false;
};

export const registerHandlers = (io: Server, socket: Socket, authVerifier: AuthVerifier) => {
  const packetLimiter = new FixedWindowLimiter(120, 10_000);
  const eventLimiters = new Map<string, FixedWindowLimiter>([
    ["match:submit", new FixedWindowLimiter(12, 60_000)],
    ["solo:submit", new FixedWindowLimiter(20, 60_000)],
    ["solo:start", new FixedWindowLimiter(12, 60_000)],
    ["chat:send", new FixedWindowLimiter(10, 10_000)],
    ["room:create-private", new FixedWindowLimiter(10, 60_000)],
    ["queue:join", new FixedWindowLimiter(10, 60_000)],
  ]);
  socket.use(([event], next) => {
    const name = typeof event === "string" ? event : "unknown";
    const decision = packetLimiter.check("packet");
    const specific = eventLimiters.get(name)?.check("event");
    if (!decision.allowed || (specific && !specific.allowed)) {
      error(socket, "Too many requests. Please try again shortly.", "SOCKET_RATE_LIMIT");
      next(new Error("SOCKET_RATE_LIMIT"));
      return;
    }
    next();
  });
  socket.on("auth:update", async (payload: unknown) => {
    const input = validate(socket, ClientEventSchemas["auth:update"], payload);
    if (!input) return;
    let authUserId: string | undefined;
    if (input.accessToken) {
      try {
        authUserId = (await authVerifier.verifyAccessToken(input.accessToken))?.id;
      } catch {
        authUserId = undefined;
      }
    }
    socket.data.authUserId = authUserId;
    const current = session(socket);
    if (current) bindSeatAuthIdentity(current.roomId, current.seat.seatId, authUserId);
  });

  socket.on("room:create-private", (payload: unknown, ack?: (response: PrivateRoomAck) => void) => {
    const input = validate(socket, ClientEventSchemas["room:create-private"], payload);
    if (!input) {
      respondPrivateRoom(ack, { ok: false, error: "The request shape is invalid." });
      return;
    }
    const current = session(socket);
    const result = createPrivateRoom(input.requestId, input.username, current?.roomId);
    if (!result.ok) {
      error(socket, result.error, "ROOM_CREATE_REPLAY");
      respondPrivateRoom(ack, { ok: false, error: result.error });
      return;
    }
    const created = result.created;
    if (!attachSeat(created.metadata.roomId, created.seat, socket.id)) {
      const message = "That guest seat is unavailable.";
      error(socket, message, "ALREADY_SEATED");
      respondPrivateRoom(ack, { ok: false, error: message });
      return;
    }
    dequeue(socket.id);
    bindVerifiedIdentity(socket, created.metadata.roomId, created.seat.seatId);
    enterRoom(io, socket, created.metadata.roomId, created.seat);
    respondPrivateRoom(ack, { ok: true, roomId: created.metadata.roomId });
    socket.emit(
      "room:created",
      output(ServerEventSchemas["room:created"], {
        requestId: input.requestId,
        roomId: created.metadata.roomId,
        metadata: created.metadata,
        seatId: created.seat.seatId,
        reconnectToken: created.seat.reconnectToken,
      }),
    );
  });

  socket.on("room:join", (payload: unknown) => {
    const input = validate(socket, ClientEventSchemas["room:join"], payload);
    if (!input) return;
    if (getMetadata(input.roomId)?.source === "public")
      return error(socket, "Join public matches through the queue.", "PUBLIC_ROOM");
    const result = joinRoom(input.roomId, input.username, socket.id);
    if (!result.ok) {
      error(socket, result.error, "ROOM_NOT_FOUND");
      return;
    }
    dequeue(socket.id);
    bindVerifiedIdentity(socket, result.metadata.roomId, result.seat.seatId);
    enterRoom(io, socket, result.metadata.roomId, result.seat);
    io.to(result.metadata.roomId).emit(
      "chat:message",
      output(ServerEventSchemas["chat:message"], {
        type: "system",
        sender: "FE Arena",
        text: `${result.seat.name} joined the study room.`,
        sentAt: Date.now(),
      }),
    );
  });

  socket.on("queue:join", (payload: unknown) => {
    const input = validate(socket, ClientEventSchemas["queue:join"], payload);
    if (!input) return;
    if (session(socket)) return error(socket, "Leave the current match before joining the queue.", "ALREADY_SEATED");
    const notifyExpired = () => socket.emit("queue:state", output(ServerEventSchemas["queue:state"], { status: "expired" }));
    let result = enqueue(
      {
        socketId: socket.id,
        username: input.username,
        queueToken: input.queueToken,
        queuedAt: Date.now(),
      },
      notifyExpired,
    );
    let opponentSocket: Socket | undefined;
    while (result.status === "matched") {
      opponentSocket = io.sockets.sockets.get(result.opponent.socketId);
      if (opponentSocket?.connected && !session(opponentSocket)) break;
      const { socketId, username, queuedAt, warmupId } = result.entry;
      result = enqueue({ socketId, username, queuedAt, ...(warmupId ? { warmupId } : {}) }, notifyExpired);
    }
    if (result.status === "expired") {
      socket.emit("queue:state", output(ServerEventSchemas["queue:state"], { status: "expired" }));
      return;
    }
    if (result.status === "name-taken") {
      error(socket, QUEUE_NAME_TAKEN_MESSAGE, "QUEUE_NAME_TAKEN");
      return;
    }
    if (result.status === "waiting") {
      socket.emit(
        "queue:state",
        output(ServerEventSchemas["queue:state"], {
          status: "waiting",
          expiresAt: result.expiresAt,
          queueToken: result.queueToken,
        }),
      );
      return;
    }
    if (!opponentSocket) return;
    const created = createRoom("public", result.opponent.username);
    attachSeat(created.metadata.roomId, created.seat, result.opponent.socketId);
    bindVerifiedIdentity(opponentSocket, created.metadata.roomId, created.seat.seatId);
    const joined = joinRoom(created.metadata.roomId, result.entry.username, socket.id);
    if (!joined.ok) {
      cancelPublicPair(io, created.metadata.roomId);
      error(socket, "The public match could not be seated. Try again.", "QUEUE_RETRY");
      return;
    }
    const roomId = created.metadata.roomId;
    ensureMatch(roomId, [result.opponent.warmupId, result.entry.warmupId].filter((id) => id !== undefined));
    startReadinessCheck(io, roomId, new Map([
      [created.seat.seatId, result.opponent], [joined.seat.seatId, result.entry],
    ]));
    bindVerifiedIdentity(socket, created.metadata.roomId, joined.seat.seatId);
    enterRoom(io, opponentSocket, created.metadata.roomId, created.seat);
    enterRoom(io, socket, created.metadata.roomId, joined.seat);
    io.to(created.metadata.roomId).emit(
      "queue:matched",
      output(ServerEventSchemas["queue:matched"], { roomId: created.metadata.roomId, metadata: created.metadata }),
    );
    opponentSocket.emit(
      "queue:seat",
      output(ServerEventSchemas["queue:seat"], {
        roomId: created.metadata.roomId,
        seatId: created.seat.seatId,
        reconnectToken: created.seat.reconnectToken,
      }),
    );
    socket.emit(
      "queue:seat",
      output(ServerEventSchemas["queue:seat"], {
        roomId: created.metadata.roomId,
        seatId: joined.seat.seatId,
        reconnectToken: joined.seat.reconnectToken,
      }),
    );
  });
  socket.on("queue:leave", (payload?: unknown) => {
    if (!validateEmpty(socket, ClientEventSchemas["queue:leave"], payload)) return;
    if (dequeue(socket.id))
      socket.emit("queue:state", output(ServerEventSchemas["queue:state"], { status: "cancelled" }));
    const current = session(socket);
    if (current && readinessChecks.has(current.roomId)) {
      cancelPublicPair(io, current.roomId, current.seat.seatId);
      socket.emit("queue:state", output(ServerEventSchemas["queue:state"], { status: "cancelled" }));
    }
  });

  socket.on("room:reconnect", (payload: unknown) => {
    const input = validate(socket, ClientEventSchemas["room:reconnect"], payload);
    if (!input) return;
    const result = reconnectRoom(input.roomId, input.reconnectToken, socket.id);
    if (!result.ok) {
      socket.emit(
        "room:reconnect-failed",
        output(ServerEventSchemas["room:reconnect-failed"], { message: result.error }),
      );
      return;
    }
    const timer = reconnectTimers.get(result.seat.reconnectToken);
    if (timer) clearTimeout(timer);
    reconnectTimers.delete(result.seat.reconnectToken);
    dequeue(socket.id);
    bindVerifiedIdentity(socket, result.metadata.roomId, result.seat.seatId);
    enterRoom(io, socket, result.metadata.roomId, result.seat);
    resumeAfterReconnect(result.metadata.roomId, makeEvents(io, result.metadata.roomId));
  });

  socket.on("room:state-request", (payload?: unknown) => {
    if (!validateEmpty(socket, ClientEventSchemas["room:state-request"], payload)) return;
    const current = session(socket);
    if (!current) return error(socket, "Join a room first.", "NOT_SEATED");
    emitRoom(io, current.roomId);
    const state = getMatchState(current.roomId, current.seat.seatId);
    if (state) socket.emit("match:state", output(ServerEventSchemas["match:state"], state));
  });

  socket.on("match:configure", (payload: unknown) => {
    const current = session(socket);
    if (!current) return error(socket, "Join a room first.", "NOT_SEATED");
    const input = validate(socket, ClientEventSchemas["match:configure"], payload);
    if (!input) return;
    error(socket, "Standard duel settings are fixed by the server.", "CONFIGURATION_ERROR");
  });
  socket.on("match:ready", (payload?: unknown) => {
    if (!validateEmpty(socket, ClientEventSchemas["match:ready"], payload)) return;
    const current = session(socket);
    if (!current) return error(socket, "Join a room first.", "NOT_SEATED");
    const check = readinessChecks.get(current.roomId);
    if (check && check.expiresAt <= Date.now()) return cancelPublicPair(io, current.roomId);
    const result = toggleReady(current.roomId, current.seat.seatId, makeEvents(io, current.roomId));
    if (!result.ok) error(socket, result.error, "READY_ERROR");
    else if (result.started) clearReadinessTimer(current.roomId);
  });
  socket.on("match:draft", (payload: unknown) => {
    const current = session(socket);
    if (!current) return error(socket, "Join a room first.", "NOT_SEATED");
    const input = validate(socket, ClientEventSchemas["match:draft"], payload);
    if (!input) return;
    const result = saveDraft(current.roomId, current.seat.seatId, input, makeEvents(io, current.roomId));
    if (!result.ok) error(socket, result.error, "DRAFT_ERROR");
  });
  socket.on("match:submit", (payload: unknown) => {
    const current = session(socket);
    if (!current) return error(socket, "Join a room first.", "NOT_SEATED");
    const input = validate(socket, ClientEventSchemas["match:submit"], payload) as QuestionAttempt | null;
    if (!input) return;
    const result = submitAnswer(current.roomId, current.seat.seatId, input, makeEvents(io, current.roomId));
    if (!result.ok) error(socket, result.error, "SUBMISSION_ERROR");
  });
  socket.on("match:reveal-skip", (payload?: unknown) => {
    if (!validateEmpty(socket, ClientEventSchemas["match:reveal-skip"], payload)) return;
    const current = session(socket);
    if (!current) return error(socket, "Join a room first.", "NOT_SEATED");
    const result = skipReveal(current.roomId, current.seat.seatId, makeEvents(io, current.roomId));
    if (!result.ok) error(socket, result.error, "REVEAL_SKIP_ERROR");
  });
  socket.on("match:rematch", (payload?: unknown) => {
    if (!validateEmpty(socket, ClientEventSchemas["match:rematch"], payload)) return;
    const current = session(socket);
    if (!current) return error(socket, "Join a room first.", "NOT_SEATED");
    const result = requestRematch(current.roomId, current.seat.seatId, makeEvents(io, current.roomId));
    if (!result.ok) error(socket, result.error, "REMATCH_ERROR");
    else if (getMetadata(current.roomId)?.source === "public" && getMatchState(current.roomId)?.phase === "REMATCH")
      startReadinessCheck(io, current.roomId);
  });

  socket.on("chat:send", (payload: unknown) => {
    const current = session(socket);
    if (!current) return error(socket, "Join a room first.", "NOT_SEATED");
    const input = validate(socket, ClientEventSchemas["chat:send"], payload);
    if (!input) return;
    const now = Date.now();
    if (now - (chatTimes.get(socket.id) ?? 0) < 1000)
      return error(socket, "Chat is limited to one message per second.", "CHAT_RATE_LIMIT");
    chatTimes.set(socket.id, now);
    io.to(current.roomId).emit(
      "chat:message",
      output(ServerEventSchemas["chat:message"], {
        type: "user",
        sender: current.seat.name,
        text: input.message,
        sentAt: now,
      }),
    );
  });

  socket.on("solo:start", (payload: unknown) => {
    const input = validate(socket, ClientEventSchemas["solo:start"], payload);
    if (!input) return;
    if (session(socket)) return error(socket, "Leave the room before starting practice.", "SOLO_START_ERROR");
    const result = startSolo(socket.id, input, (state) =>
      socket.emit("solo:state", output(ServerEventSchemas["solo:state"], state)));
    if (!result.ok) error(socket, result.error, "SOLO_START_ERROR");
  });
  socket.on("solo:submit", (payload: unknown) => {
    const input = validate(socket, ClientEventSchemas["solo:submit"], payload) as QuestionAttempt | null;
    if (!input) return;
    const result = soloSubmit(socket.id, input, (state) =>
      socket.emit("solo:state", output(ServerEventSchemas["solo:state"], state)),
    );
    if (!result.ok) error(socket, result.error, "SOLO_SUBMISSION_ERROR");
  });
  socket.on("solo:next", (payload?: unknown) => {
    if (!validateEmpty(socket, ClientEventSchemas["solo:next"], payload)) return;
    if (!soloNext(socket.id, (state) => socket.emit("solo:state", output(ServerEventSchemas["solo:state"], state))))
      error(socket, "Finish the current practice result first.", "SOLO_STATE_ERROR");
  });

  socket.on("room:leave", (payload?: unknown) => {
    if (!validateEmpty(socket, ClientEventSchemas["room:leave"], payload)) return;
    const current = session(socket);
    if (!current) return;
    const state = getMatchState(current.roomId);
    if (state?.source === "public" && WAITING_FOR_READY.has(state.phase)) {
      cancelPublicPair(io, current.roomId, current.seat.seatId);
      return;
    }
    if (state && ACTIVE_PHASES.has(state.phase))
      leaveMatch(current.roomId, current.seat.seatId, "forfeit", makeEvents(io, current.roomId));
    const removal = removeSeat(current.roomId, current.seat.seatId);
    socket.leave(current.roomId);
    if (removal) {
      emitRoom(io, current.roomId);
      if (!removal.remaining.length) clearMatch(current.roomId);
    }
  });

  socket.on("disconnect", () => {
    clearSolo(socket.id);
    suspend(socket.id);
    chatTimes.delete(socket.id);
    const current = session(socket);
    if (!current) return;
    const detached = disconnectSocket(socket.id);
    if (!detached) return;
    const state = getMatchState(current.roomId);
    if (state && ACTIVE_PHASES.has(state.phase))
      pauseForDisconnect(current.roomId, current.seat.seatId, makeEvents(io, current.roomId));
    emitRoom(io, current.roomId);
    reserveDisconnectedSeat(io, current.roomId, current.seat.seatId, current.seat.reconnectToken);
  });
};
