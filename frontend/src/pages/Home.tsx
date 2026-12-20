import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BookOpen, Clock3, Code2 } from "lucide-react";
import AuthPanel from "@/components/AuthPanel";
import { AppSettings } from "@/components/AppSettings";
import { QueueWarmup } from "@/components/QueueWarmup";
import { isPrivateCreateResponseForActiveRequest, privateRequestId } from "@/lib/private-create";
import { connectSocket, socket, socketUrl } from "@/lib/socket";
import { socketConnectionErrorMessage, socketDisconnectedMessage } from "@/lib/socket-errors";
import { queueTokenKey, requeueKey, useGameStore } from "@/store/gameStore";
import {
  DEFAULT_QUESTION_TIMER_SECONDS,
  DEFAULT_ROUND_COUNT,
  PUBLIC_QUEUE_MAX_WAIT_SECONDS,
  TOPICS,
  type MatchConfig,
} from "../../../shared/domain";

const STANDARD_DUEL: MatchConfig = {
  topicIds: TOPICS.map(({ id }) => id),
  roundCount: DEFAULT_ROUND_COUNT,
  questionTimerSeconds: DEFAULT_QUESTION_TIMER_SECONDS,
};
const QUEUE_MAX_WAIT_MS = PUBLIC_QUEUE_MAX_WAIT_SECONDS * 1_000;
const WARMUP_WAIT_MS = 20_000;
const normalizeCode = (value: string) =>
  value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 6);

type Notice = { kind: "error" | "info"; text: string } | null;
type PrivateCreateRequest = { requestId: string; username: string; config: MatchConfig };
type PrivateCreateAck = { ok: boolean; roomId?: string; error?: string };
type ActivePrivateCreate = { requestId: string; attempt: number };
type QueueWaiting = { status: "waiting"; expiresAt: number; queueToken: string };
type QueueState = QueueWaiting | { status: "expired" | "cancelled" };

export default function Home() {
  const navigate = useNavigate();
  const playerName = useGameStore((state) => state.playerName);
  const setPlayerName = useGameStore((state) => state.setPlayerName);
  const [name, setName] = useState(playerName);
  const [roomCode, setRoomCode] = useState("");
  const [inQueue, setInQueue] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [queue, setQueue] = useState<QueueWaiting | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [privateRequestState, setPrivateRequestState] = useState<"idle" | "waiting" | "timed-out">("idle");
  const [connection, setConnection] = useState<"connecting" | "connected" | "disconnected">(
    socket.connected ? "connected" : "disconnected",
  );
  const queueAdmission = useRef<{ username: string; queueToken?: string } | null>(null);
  const pendingPrivateCreate = useRef<PrivateCreateRequest | null>(null);
  const activePrivateCreate = useRef<ActivePrivateCreate | null>(null);
  const privateCreateAttempt = useRef(0);
  const privateAckTimer = useRef<number | null>(null);
  const validName = name.trim().length > 0;
  const clearPrivateAckTimer = useCallback(() => {
    if (privateAckTimer.current !== null) {
      window.clearTimeout(privateAckTimer.current);
      privateAckTimer.current = null;
    }
  }, []);
  const cancelQueueAdmission = useCallback(() => {
    if (!queueAdmission.current) return;
    queueAdmission.current = null;
    if (socket.connected) socket.emit("queue:leave");
  }, []);
  const emitPrivateCreate = useCallback(
    (request: PrivateCreateRequest) => {
      const attempt = privateCreateAttempt.current + 1;
      privateCreateAttempt.current = attempt;
      activePrivateCreate.current = { requestId: request.requestId, attempt };
      clearPrivateAckTimer();
      setBusy(true);
      setPrivateRequestState("waiting");
      privateAckTimer.current = window.setTimeout(() => {
        if (activePrivateCreate.current?.attempt !== attempt) return;
        privateAckTimer.current = null;
        activePrivateCreate.current = null;
        setBusy(false);
        setPrivateRequestState("timed-out");
        setNotice({ kind: "error", text: "Private room creation timed out. Retry with the same request." });
      }, 8_000);
      socket
        .timeout(8_000)
        .emit("room:create-private", request, (timeoutError: Error | null, response: PrivateCreateAck) => {
          if (activePrivateCreate.current?.attempt !== attempt) return;
          clearPrivateAckTimer();
          if (timeoutError) {
            activePrivateCreate.current = null;
            setBusy(false);
            setPrivateRequestState("timed-out");
            setNotice({ kind: "error", text: "Private room creation timed out. Retry with the same request." });
            return;
          }
          if (!response?.ok) {
            activePrivateCreate.current = null;
            pendingPrivateCreate.current = null;
            setBusy(false);
            setPrivateRequestState("idle");
            setNotice({ kind: "error", text: response?.error ?? "The private room could not be created." });
          }
        });
    },
    [clearPrivateAckTimer],
  );
  useEffect(() => {
    const created = (payload: { requestId: string; roomId: string; seatId: string; reconnectToken: string }) => {
      if (!isPrivateCreateResponseForActiveRequest(activePrivateCreate.current?.requestId ?? null, payload.requestId))
        return;
      activePrivateCreate.current = null;
      useGameStore.getState().setSession(payload.seatId, payload.reconnectToken, payload.roomId);
      clearPrivateAckTimer();
      pendingPrivateCreate.current = null;
      setBusy(false);
      setPrivateRequestState("idle");
      navigate(`/room/${payload.roomId}`);
    };
    const queueSeat = (payload: { roomId: string; seatId: string; reconnectToken: string }) => {
      if (!queueAdmission.current) {
        // Pairing may have completed on the server just before the player left the queue.
        socket.emit("room:leave");
        return;
      }
      const token = queueAdmission.current.queueToken;
      if (token) sessionStorage.setItem(queueTokenKey(payload.roomId), token);
      queueAdmission.current = null;
      useGameStore.getState().setSession(payload.seatId, payload.reconnectToken, payload.roomId);
      navigate(`/room/${payload.roomId}`);
    };
    const waiting = (payload: QueueState) => {
      // Cancellation is applied locally; its server reply can arrive after a new join.
      if (!queueAdmission.current || payload.status === "cancelled") return;
      if (payload.status === "waiting") {
        queueAdmission.current.queueToken = payload.queueToken;
        setNotice(null);
        setNow(Date.now());
        setQueue(payload);
      } else {
        queueAdmission.current = null;
        setInQueue(false);
        setQueue(null);
        setNotice({ kind: "info", text: "Queue expired. Join again to retry." });
      }
    };
    const onConnect = () => {
      setConnection("connected");
      if (pendingPrivateCreate.current) emitPrivateCreate(pendingPrivateCreate.current);
      if (queueAdmission.current) socket.emit("queue:join", queueAdmission.current);
    };
    const onDisconnect = () => {
      setConnection("disconnected");
      if (pendingPrivateCreate.current || queueAdmission.current) {
        setNotice({ kind: "error", text: socketDisconnectedMessage(socketUrl) });
      }
    };
    const onConnectError = (reason: unknown) => {
      setConnection("disconnected");
      if (pendingPrivateCreate.current) {
        clearPrivateAckTimer();
        activePrivateCreate.current = null;
        setBusy(false);
        setPrivateRequestState("timed-out");
      } else {
        setBusy(false);
      }
      setNotice({ kind: "error", text: socketConnectionErrorMessage(reason, socketUrl) });
    };
    const failed = (payload: { code?: string; message?: string } | string) => {
      clearPrivateAckTimer();
      if (pendingPrivateCreate.current) {
        activePrivateCreate.current = null;
        pendingPrivateCreate.current = null;
        setBusy(false);
        setPrivateRequestState("idle");
      }
      if (typeof payload !== "string" && (payload.code === "QUEUE_NAME_TAKEN" || payload.code === "QUEUE_RETRY")) {
        queueAdmission.current = null;
        setInQueue(false);
        setQueue(null);
      }
      setNotice({
        kind: "error",
        text: typeof payload === "string" ? payload : (payload.message ?? "Request failed."),
      });
    };
    socket.on("room:created", created);
    socket.on("queue:seat", queueSeat);
    socket.on("queue:state", waiting);
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onConnectError);
    socket.on("server:error", failed);
    return () => {
      clearPrivateAckTimer();
      cancelQueueAdmission();
      socket.off("room:created", created);
      socket.off("queue:seat", queueSeat);
      socket.off("queue:state", waiting);
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("connect_error", onConnectError);
      socket.off("server:error", failed);
    };
  }, [cancelQueueAdmission, clearPrivateAckTimer, emitPrivateCreate, navigate]);
  const expiresAt = queue?.expiresAt;
  const warmupAt = expiresAt === undefined ? undefined : expiresAt - QUEUE_MAX_WAIT_MS + WARMUP_WAIT_MS;
  useEffect(() => {
    if (warmupAt === undefined) return;
    const tick = () => setNow(Date.now());
    const countdown = window.setInterval(tick, 1_000);
    const warmup = window.setTimeout(tick, Math.max(0, warmupAt - Date.now()));
    return () => {
      window.clearInterval(countdown);
      window.clearTimeout(warmup);
    };
  }, [warmupAt]);

  const saveGuest = () => {
    if (!validName) {
      setNotice({ kind: "error", text: "Choose a guest name first." });
      return false;
    }
    setPlayerName(name);
    setNotice(null);
    return true;
  };
  const createPrivate = () => {
    if (!saveGuest()) return;
    const request = {
      requestId: privateRequestId(),
      username: name.trim(),
      config: STANDARD_DUEL,
    } satisfies PrivateCreateRequest;
    activePrivateCreate.current = null;
    pendingPrivateCreate.current = request;
    setBusy(true);
    setPrivateRequestState("waiting");
    if (socket.connected) emitPrivateCreate(request);
    else {
      setConnection("connecting");
      connectSocket();
    }
  };
  const retryPrivateCreate = () => {
    if (!pendingPrivateCreate.current) return;
    setNotice(null);
    setConnection("connecting");
    connectSocket();
    if (socket.connected) emitPrivateCreate(pendingPrivateCreate.current);
  };
  const joinPrivate = (event: React.FormEvent) => {
    event.preventDefault();
    if (roomCode.length !== 6) {
      setNotice({ kind: "error", text: "Enter a six-character room code." });
      return;
    }
    if (validName) setPlayerName(name);
    navigate(`/room/${roomCode}`);
  };
  const joinQueue = () => {
    if (queueAdmission.current || !saveGuest()) return;
    const username = name.trim();
    const queueToken = sessionStorage.getItem(requeueKey(username));
    sessionStorage.removeItem(requeueKey(username));
    const admission = queueToken ? { username, queueToken } : { username };
    queueAdmission.current = admission;
    setInQueue(true);
    if (socket.connected) socket.emit("queue:join", admission);
    else {
      setConnection("connecting");
      connectSocket();
    }
  };
  const retryQueue = () => {
    if (!queueAdmission.current || socket.connected) return;
    setConnection("connecting");
    connectSocket();
  };
  const leaveQueue = () => {
    cancelQueueAdmission();
    setInQueue(false);
    setQueue(null);
    setNotice(null);
  };

  if (inQueue) {
    const queueSeconds = expiresAt === undefined ? null : Math.max(0, Math.ceil((expiresAt - now) / 1_000));
    return (
      <Shell>
        <main className="mx-auto flex max-w-xl flex-col items-center px-5 py-12 text-center sm:py-20">
          <p className="eyebrow">public study queue</p>
          <h1 className="mt-3 text-2xl font-semibold sm:text-3xl">Finding a study partner</h1>
          {notice && (
            <p className="mt-5 max-w-xl text-sm text-red-300" role="alert">
              {notice.text}
            </p>
          )}
          {connection === "connecting" && (
            <p className="mt-3 text-sm text-muted" role="status">
              Connecting to the study server. The server may take a minute to wake up.
            </p>
          )}
          {connection === "disconnected" && (
            <button className="button button-ghost mt-5" onClick={retryQueue}>
              Retry connection
            </button>
          )}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
            {queueSeconds !== null && (
              <p className="flex items-center gap-2 font-mono text-sm text-muted">
                <Clock3 size={16} /> {Math.floor(queueSeconds / 60)}:{String(queueSeconds % 60).padStart(2, "0")} left
              </p>
            )}
            <button className="button button-ghost" onClick={leaveQueue}>
              Leave queue
            </button>
          </div>
          {queue && warmupAt !== undefined && now >= warmupAt && (
            <QueueWarmup
              key={queue.queueToken}
              available={connection === "connected" && notice === null && now < queue.expiresAt}
            />
          )}
        </main>
      </Shell>
    );
  }

  return (
    <Shell>
      <main className="mx-auto max-w-4xl px-5 py-7 sm:px-8 sm:py-12">
        <h1 className="text-xl font-semibold leading-tight sm:text-3xl">Foundation Exam practice</h1>
        <div className="mt-6 grid gap-4 sm:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          <section className="panel p-3 sm:p-6">
            <label className="block text-sm text-muted" htmlFor="name">Guest name</label>
            <input
              id="name"
              className="field mt-2"
              maxLength={24}
              autoComplete="nickname"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                className="button button-primary"
                onClick={joinQueue}
                disabled={busy}
              >
                public queue
              </button>
              <button className="button button-ghost" disabled={busy} onClick={createPrivate}>
                {busy ? "creating private room…" : "create private room"}
              </button>
              {privateRequestState === "timed-out" && (
                <button className="button button-ghost" onClick={retryPrivateCreate}>Retry room creation</button>
              )}
            </div>
          </section>
          <form className="panel p-3 sm:p-6" onSubmit={joinPrivate}>
            <label className="block text-sm text-muted" htmlFor="code">Room code</label>
            <input
              id="code"
              className="field mt-2 font-mono uppercase tracking-widest"
              maxLength={6}
              value={roomCode}
              onChange={(event) => setRoomCode(normalizeCode(event.target.value))}
              placeholder="ABC123"
            />
            <button className="button button-ghost mt-4" disabled={busy}>
              join private room
            </button>
          </form>
        </div>
        {notice ? (
          <p className={`mt-3 text-sm ${notice.kind === "error" ? "text-red-300" : "text-muted"}`} role="status">
            {notice.text}
          </p>
        ) : privateRequestState === "waiting" && connection === "connecting" ? (
          <p className="mt-3 text-sm text-muted" role="status">
            Connecting to the study server. The server may take a minute to wake up.
          </p>
        ) : null}
        <nav className="mt-5 flex flex-wrap gap-2" aria-label="Solo study">
          <Link to="/solo" className="button button-ghost">
            <BookOpen size={16} /> solo practice
          </Link>
          <Link to="/practice/c" className="button button-ghost">
            <Code2 size={16} /> C sandbox
          </Link>
        </nav>
        <footer className="mt-8 border-t border-line pt-4 text-xs text-muted">
          Not affiliated with or endorsed by UCF.
        </footer>
      </main>
    </Shell>
  );
}

const Shell = ({ children }: { children: React.ReactNode }) => (
  <div className="min-h-screen bg-ink text-cream">
    <header className="mx-auto flex max-w-7xl items-center justify-between border-b border-line px-5 py-5 sm:px-8">
      <Link to="/" className="flex items-center gap-3">
        <span className="grid size-8 place-items-center rounded bg-gold font-black text-ink">FE</span>
        <span className="font-mono text-sm font-bold tracking-[.18em]">ARENA</span>
      </Link>
      <div className="flex items-center gap-5">
        <AuthPanel />
        <AppSettings />
      </div>
    </header>
    {children}
  </div>
);
