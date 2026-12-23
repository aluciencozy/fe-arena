import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Copy, MessageCircle, Send, Swords, WifiOff, X } from "lucide-react";
import { Knight } from "@/components/room/Knight";
import { useDeadlineSeconds } from "@/lib/deadline";
import "./duel.css";
import { DeadlineTimer } from "@/components/DeadlineTimer";
import { RoomQuestion } from "@/components/room/RoomQuestion";
import { RoomResults, RoomReveal } from "@/components/room/RoomReview";
import { useArenaSocket } from "@/hooks/useSocket";
import { copyTextWithFallback } from "@/lib/clipboard";
import { useGameStore } from "@/store/gameStore";
import type { ChatMessage, MatchPublicState, RoomSeat } from "@/types";

export default function Room() {
  const { id } = useParams();
  const roomId = id?.toUpperCase() ?? "";
  const name = useGameStore((state) => state.playerName);
  const setPlayerName = useGameStore((state) => state.setPlayerName);
  const [guestName, setGuestName] = useState("");

  if (!/^[A-Z0-9]{6}$/.test(roomId)) return <Navigate to="/" replace />;
  if (name) return <JoinedRoom key={roomId} roomId={roomId} name={name} />;

  const join = (event: FormEvent) => {
    event.preventDefault();
    if (guestName.trim()) setPlayerName(guestName);
  };

  return (
    <main className="mx-auto max-w-md px-4 py-10 sm:py-20">
      <Link to="/" className="text-sm text-muted underline">Back to home</Link>
      <section className="invite-scene mt-5 pt-36">
        <p className="eyebrow">Private room · {roomId}</p>
        <h1 className="mt-2 text-3xl font-semibold">You’re invited</h1>
        <p className="mt-3 text-muted">Enter a guest name to join the duel. No account needed.</p>
        <form onSubmit={join} className="mt-6 space-y-3">
          <label htmlFor="invite-guest-name" className="block text-sm">Guest name</label>
          <input
            id="invite-guest-name"
            className="field"
            maxLength={24}
            required
            value={guestName}
            onChange={(event) => setGuestName(event.target.value)}
          />
          <button className="button button-primary w-full" disabled={!guestName.trim()}>Join room</button>
        </form>
      </section>
    </main>
  );
}

function JoinedRoom({ roomId, name }: { roomId: string; name: string }) {
  const navigate = useNavigate();
  const room = useGameStore((state) => state.room?.metadata.roomId === roomId ? state.room : null);
  const match = useGameStore((state) => state.match?.roomId === roomId ? state.match : null);
  const seatId = useGameStore((state) => state.seatId);
  const clearSession = useGameStore((state) => state.clearSession);
  const api = useArenaSocket(roomId, name);
  const [copyStatus, setCopyStatus] = useState("");
  const [chatOpen, setChatOpen] = useState(false);
  const [chatText, setChatText] = useState("");
  const chatToggle = useRef<HTMLButtonElement>(null);
  const [lastRead, setLastRead] = useState<string>();
  const latest = api.messages.at(-1);
  const closeChat = () => {
    setChatOpen(false);
    setLastRead(latest?.id);
    chatToggle.current?.focus();
  };
  const self = room?.seats.find((seat) => seat.seatId === seatId);
  const opponent = room?.seats.find((seat) => seat.seatId !== seatId);
  const selfName = self?.name ?? name;
  const opponentName = opponent?.name ?? "Opponent";
  const activeMatch = match && ["COUNTDOWN", "QUESTION", "REVEAL", "PAUSED"].includes(match.phase);
  const inLobby = match && ["LOBBY", "SETUP", "READY", "REMATCH"].includes(match.phase);
  const privateRoom = match?.source !== "public";
  const connected = api.connection === "connected";
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [match?.phase, match?.roundIndex]);

  const leave = () => {
    const confirmation = connected
      ? "Leave and forfeit this match?"
      : "A forfeit can’t be sent while you’re disconnected. Your seat may expire if you leave without reconnecting. Leave anyway?";
    if (activeMatch && !window.confirm(confirmation)) return;
    api.leave();
    clearSession();
    navigate("/", { replace: true });
  };

  const copy = async (value: string, label: string) => {
    const copied = await copyTextWithFallback(value);
    setCopyStatus(copied ? `${label} copied.` : `Could not copy the ${label.toLowerCase()}.`);
  };

  const sendChat = (event: FormEvent) => {
    event.preventDefault();
    if (!connected || !chatText.trim()) return;
    api.sendChat(chatText);
    setChatText("");
  };

  return (
    <div className="duel min-h-screen bg-ink text-cream" onKeyDown={(event) => {
      if (event.key === "Escape" && chatOpen) closeChat();
    }}>
      <header className="sticky top-0 z-30 border-b border-line bg-ink">
        <div className="mx-auto flex min-h-16 max-w-[1100px] items-center gap-2 px-3 sm:gap-4 sm:px-6">
          <button className="icon-button shrink-0" onClick={leave} aria-label="Leave room"><ArrowLeft size={17} /></button>
          {activeMatch && seatId && opponent && connected ? (
            <Scoreboard match={match} seatId={seatId} name={selfName} opponent={opponent} />
          ) : (
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <img src="/favicon.svg" width="28" alt="" />
              <strong className="hidden sm:inline">FE Arena</strong>
              <span className="text-sm text-muted">{privateRoom ? "Private duel" : "Public duel"}</span>
            </div>
          )}
          {privateRoom && !activeMatch && (
            <button
              className="code-pill shrink-0"
              type="button"
              onClick={() => void copy(roomId, "Room code")}
              aria-label={`Copy room code ${roomId}`}
            >
              {roomId} <Copy size={14} aria-hidden="true" />
            </button>
          )}
          <button
            ref={chatToggle}
            className="icon-button relative shrink-0"
            onClick={() => chatOpen ? closeChat() : setChatOpen(true)}
            aria-label="Toggle room chat"
            aria-expanded={chatOpen}
          >
            <MessageCircle size={17} />
            {!chatOpen && latest?.type === "user" && lastRead !== latest.id && (
              <span className="absolute -right-1 -top-1 size-2.5 rounded-full bg-gold" role="status" aria-label="Unread chat" />
            )}
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-[1100px] px-4 sm:px-6">
        <p role="status" className={copyStatus && inLobby ? "mb-3 text-sm text-gold" : "sr-only"}>{copyStatus}</p>
        {api.errorNotice && <p className="notice-error mb-4" role="alert">{api.errorNotice}</p>}
        {api.connection === "expired" || (!connected && api.errorNotice) ? (
          <button className="button button-primary" onClick={leave}>Back to home</button>
        ) : match?.phase === "PAUSED" ? (
          <section className="panel space-y-4 p-5 sm:p-8">
            <h1 className="text-2xl font-semibold">Match paused</h1>
            <p className="text-muted">Waiting for {match.pause?.seatName ?? "a guest"} to reconnect. The match clock is paused.</p>
            <DeadlineTimer deadline={match.pause?.expiresAt ?? null} />
          </section>
        ) : !match || !connected || !seatId ? (
          <section className="panel space-y-3 p-5 sm:p-8" role="status">
            <WifiOff size={24} aria-hidden="true" />
            <h1 className="text-2xl font-semibold">{match ? "Reconnecting to your seat" : "Connecting to the room"}</h1>
            <p className="text-muted">{match ? "Waiting to sync the match and your saved answer." : "The server may take a moment to wake up."}</p>
          </section>
        ) : inLobby ? (
          <Lobby
            match={match}
            seatId={seatId}
            selfName={selfName}
            opponent={opponent}
            onReady={api.ready}
            copyInvite={() => void copy(new URL(`/room/${roomId}`, window.location.origin).href, "Invite link")}
          />
        ) : match.phase === "COUNTDOWN" ? (
          <section className="stage-enter grid min-h-[65vh] place-content-center text-center">
            <h1 className="eyebrow">Question {match.roundIndex + 1} of {match.totalRounds}</h1>
            <DeadlineTimer deadline={match.countdownEndsAt} urgentAfter={0} className="count-in" showIcon={false} />
          </section>
        ) : match.phase === "QUESTION" && match.question ? (
          <RoomQuestion
            key={`${api.sessionVersion}:${match.roundIndex}:${match.question.id}`}
            match={match}
            question={match.question}
            seatId={seatId}
            onDraft={api.saveDraft}
            onLock={api.submit}
          />
        ) : match.phase === "REVEAL" ? (
          <RoomReveal match={match} seatId={seatId} selfName={selfName} opponentName={opponentName} onSkip={api.skipReveal} />
        ) : (
          <RoomResults match={match} seatId={seatId} selfName={selfName} opponentName={opponentName} onRematch={api.rematch} onHome={leave} />
        )}
      </main>
      {chatOpen && (
        <RoomChat
          messages={api.messages}
          selfName={selfName}
          value={chatText}
          setValue={setChatText}
          onClose={closeChat}
          onSend={sendChat}
          disabled={!connected}
        />
      )}
    </div>
  );
}

function Scoreboard({ match, seatId, name, opponent }: {
  match: MatchPublicState; seatId: string; name: string; opponent: RoomSeat;
}) {
  const reveal = match.phase === "REVEAL";
  const deadline = reveal ? match.revealEndsAt : match.phase === "QUESTION" ? match.questionEndsAt : null;
  const seconds = useDeadlineSeconds(deadline);
  const duration = reveal ? 60 : match.question?.seconds ?? match.config.questionTimerSeconds;
  const player = (id: string, label: string, side: "left" | "right") => (
    <div className={`duelist ${side}`}>
      <div className="portrait"><Knight side={side} /></div>
      <div className="min-w-0">
        <p className="truncate font-semibold">{label}</p>
        <div className="marks" aria-hidden="true">
          {Array.from({ length: match.totalRounds }, (_, i) => {
            const round = match.history[i];
            return <i key={i} className={round ? round.submissions[id]?.correct ? "hit" : "miss" : i === match.roundIndex ? "current" : ""} />;
          })}
        </div>
        {!reveal && match.submissions[id]?.submitted && <span className="lock-tag">Locked</span>}
      </div>
      <b key={match.scores[id]?.correct}>{match.scores[id]?.correct ?? 0}</b>
    </div>
  );
  return (
    <div className="scoreboard">
      <span className="sr-only" role="status" aria-label="Duel score">You {match.scores[seatId]?.correct ?? 0} : {match.scores[opponent.seatId]?.correct ?? 0} Opponent</span>
      {player(seatId, name, "left")}
      <div className="text-center">
        {seconds !== null && <div role="timer" aria-label={`${seconds <= 10 ? "Urgent: " : ""}${seconds} seconds remaining`} className={`game-time ${seconds <= 10 ? "timer-hot" : ""}`}>
          {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
        </div>}
        <p className="round-count">{reveal ? "Review" : "Round"} {match.roundIndex + 1}/{match.totalRounds}</p>
      </div>
      {player(opponent.seatId, opponent.name, "right")}
      {seconds !== null && <div className="time-line" style={{ transform: `scaleX(${Math.min(1, seconds / duration)})` }} />}
    </div>
  );
}

function Lobby({
  match, seatId, selfName, opponent, onReady, copyInvite,
}: {
  match: MatchPublicState;
  seatId: string;
  selfName: string;
  opponent?: RoomSeat;
  onReady: () => void;
  copyInvite: () => void;
}) {
  const selfReady = Boolean(match.ready[seatId]);
  return (
    <section className="lineup stage-enter">
      <h1 className="display text-3xl sm:text-4xl">{match.phase === "REMATCH" ? "Rematch" : "Standard duel"}</h1>
      <p className="mt-3 text-sm text-muted">Five questions · C, data structures, algorithms and math</p>
      <div className="battlefield">
        <SeatStatus side="left" name={selfName} status={selfReady ? "Ready" : "Not ready"} />
        <strong className="versus">VS</strong>
        <SeatStatus
          side="right"
          name={opponent?.name ?? "Open seat"}
          status={!opponent ? "Waiting for guest" : !opponent.connected ? "Disconnected" : match.ready[opponent.seatId] ? "Ready" : "Not ready"}
        />
      </div>
      {opponent && <button className={`button ${selfReady ? "button-ghost" : "button-primary"} min-w-48`} disabled={!opponent.connected} onClick={onReady}>
        <Swords size={18} aria-hidden="true" />
        {selfReady ? "Unready" : "Ready up"}
      </button>}
      {match.source === "private" && (
        <button className={`button ${opponent ? "button-ghost" : "button-primary min-w-48"}`} onClick={copyInvite}><Copy size={16} /> Copy invite link</button>
      )}
    </section>
  );
}

function SeatStatus({ name, status, side }: { name: string; status: string; side: "left" | "right" }) {
  return (
    <div className={`fighter ${side}`} data-ready={status === "Ready"} data-empty={status === "Waiting for guest"}>
      <div className="sprite"><Knight side={side} /></div>
      <p className="truncate font-semibold" title={name}>{name}{side === "left" && <small> (you)</small>}</p>
      <p role="status">{status}</p>
    </div>
  );
}

function RoomChat({
  messages, selfName, value, setValue, onClose, onSend, disabled,
}: {
  messages: ChatMessage[];
  selfName: string;
  value: string;
  setValue: (value: string) => void;
  onClose: () => void;
  onSend: (event: FormEvent) => void;
  disabled: boolean;
}) {
  const log = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages]);
  return (
    <aside aria-label="Room chat" className="room-chat flex flex-col border-l border-line bg-panel">
      <div className="flex items-center justify-between border-b border-line p-4">
        <h2 className="font-semibold">Room chat</h2>
        <button className="icon-button" onClick={onClose} aria-label="Close chat"><X size={16} /></button>
      </div>
      <div ref={log} className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4" role="log" aria-label="Messages">
        {messages.length === 0 ? <p className="text-sm text-muted">No messages yet.</p> : messages.map((message) => message.type === "system" ? (
          <p className="text-center text-xs leading-relaxed text-muted" key={message.id}>{message.text}</p>
        ) : (
          <div key={message.id} className={message.sender === selfName ? "left" : "right"}>
            <p className="break-words text-xs font-semibold text-[var(--team)]">{message.sender}</p>
            <p className="mt-1 break-words text-sm leading-relaxed">{message.text}</p>
          </div>
        ))}
      </div>
      <form className="flex items-center gap-3 border-t border-line p-4" onSubmit={onSend}>
        <input autoFocus className="field min-w-0" aria-label="Chat message" placeholder="Message…" maxLength={280} value={value} onChange={(event) => setValue(event.target.value)} />
        <button className="button button-primary px-3" aria-label="Send chat message" disabled={disabled || !value.trim()}><Send size={15} /></button>
      </form>
    </aside>
  );
}
