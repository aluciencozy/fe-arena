import { useLayoutEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Copy, MessageCircle, Send, WifiOff, X } from "lucide-react";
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
      <section className="panel mt-5 p-5 sm:p-8">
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
    <div className="min-h-screen bg-ink text-cream">
      <header className="sticky top-0 z-30 border-b border-line bg-ink">
        <div className="mx-auto flex h-16 max-w-4xl items-center gap-2 px-4 sm:gap-4 sm:px-6">
          <button className="icon-button shrink-0" onClick={leave} aria-label="Leave room"><ArrowLeft size={17} /></button>
          <div className="min-w-0 flex-1">
            {activeMatch && seatId && opponent ? (
              <p className="text-sm font-semibold text-gold" aria-label="Duel score" role="status">
                You {match.scores[seatId]?.correct ?? 0} : {match.scores[opponent.seatId]?.correct ?? 0} Opponent
              </p>
            ) : <p className="eyebrow">{privateRoom ? "Private duel" : "Public duel"}</p>}
            <p className="truncate text-sm text-muted">{selfName} vs {opponent?.name ?? "open seat"}</p>
          </div>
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
            className="icon-button shrink-0"
            onClick={() => setChatOpen((open) => !open)}
            aria-label="Toggle room chat"
            aria-expanded={chatOpen}
          >
            <MessageCircle size={17} />
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-5 sm:px-6 sm:py-10">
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
          <section className="stage-enter space-y-4 py-16 text-center">
            <h1 className="text-xl font-semibold">Question {match.roundIndex + 1} of {match.totalRounds}</h1>
            <DeadlineTimer deadline={match.countdownEndsAt} urgentAfter={0} className="text-4xl font-bold text-gold" showIcon={false} />
          </section>
        ) : match.phase === "QUESTION" && match.question ? (
          <RoomQuestion
            key={`${api.sessionVersion}:${match.roundIndex}:${match.question.id}`}
            match={match}
            question={match.question}
            seatId={seatId}
            opponent={opponent}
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
          value={chatText}
          setValue={setChatText}
          onClose={() => setChatOpen(false)}
          onSend={sendChat}
          disabled={!connected}
        />
      )}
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
    <section className="panel stage-enter p-5 sm:p-8">
      <p className="eyebrow">{match.phase === "REMATCH" ? "Rematch" : "Lobby"}</p>
      <h1 className="mt-2 text-2xl font-semibold">Standard duel</h1>
      <p className="mt-3 text-sm text-muted">Five questions · C, data structures, algorithms and math</p>
      {match.source === "private" && (
        <button className="button button-ghost mt-4" onClick={copyInvite}><Copy size={16} /> Copy invite link</button>
      )}
      <div className="my-6 grid gap-3 sm:grid-cols-2">
        <SeatStatus name={`${selfName} (you)`} status={selfReady ? "Ready" : "Not ready"} />
        <SeatStatus
          name={opponent?.name ?? "Open seat"}
          status={!opponent ? "Waiting for a guest" : !opponent.connected ? "Disconnected" : match.ready[opponent.seatId] ? "Ready" : "Not ready"}
        />
      </div>
      <button className="button button-primary w-full sm:w-auto" disabled={!opponent?.connected} onClick={onReady}>
        {selfReady ? "Unready" : "Ready up"}
      </button>
    </section>
  );
}

function SeatStatus({ name, status }: { name: string; status: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-ink px-4 py-3">
      <p className="break-words font-medium">{name}</p>
      <p className={status === "Ready" ? "stage-enter text-sm text-green-300" : "text-sm text-muted"}>{status}</p>
    </div>
  );
}

function RoomChat({
  messages, value, setValue, onClose, onSend, disabled,
}: {
  messages: ChatMessage[];
  value: string;
  setValue: (value: string) => void;
  onClose: () => void;
  onSend: (event: FormEvent) => void;
  disabled: boolean;
}) {
  return (
    <aside aria-label="Room chat" className="fixed bottom-0 right-0 top-16 z-40 flex w-[min(24rem,94vw)] flex-col border-l border-line bg-panel shadow-2xl">
      <div className="flex items-center justify-between border-b border-line p-4">
        <h2 className="font-semibold">Room chat</h2>
        <button className="icon-button" onClick={onClose} aria-label="Close chat"><X size={16} /></button>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
        {messages.length === 0 ? <p className="text-sm text-muted">No messages yet.</p> : messages.map((message) => (
          <div key={message.id}>
            <p className="eyebrow break-words">{message.sender}</p>
            <p className="mt-1 break-words rounded border border-line bg-ink p-3 text-sm">{message.text}</p>
          </div>
        ))}
      </div>
      <form className="flex gap-2 border-t border-line p-3" onSubmit={onSend}>
        <input className="field min-w-0" aria-label="Chat message" maxLength={280} value={value} onChange={(event) => setValue(event.target.value)} />
        <button className="button button-primary px-3" aria-label="Send chat message" disabled={disabled || !value.trim()}><Send size={15} /></button>
      </form>
    </aside>
  );
}
