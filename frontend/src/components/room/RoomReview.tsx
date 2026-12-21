import { useState } from "react";
import { readSoloRetryIds, saveSoloRetryIds } from "@/lib/solo-retry";
import { DeadlineTimer } from "@/components/DeadlineTimer";
import { QuestionPrompt } from "@/components/QuestionPrompt";
import type { MatchPublicState, PublicAnswer, RevealedQuestion, SubmissionPublic } from "@/types";

type ReviewProps = {
  match: MatchPublicState;
  seatId: string;
  selfName: string;
  opponentName: string;
};

export function RoomReveal({ match, seatId, selfName, opponentName, onSkip }: ReviewProps & { onSkip: () => void }) {
  const skipped = Boolean(match.revealSkips[seatId]);
  const question = match.revealedQuestion;

  return (
    <section className="stage-enter space-y-4">
      <div className="sticky top-16 z-10 flex flex-wrap items-center justify-between gap-3 bg-ink py-2">
        <div>
          <p className="eyebrow">Question {match.roundIndex + 1} / {match.totalRounds}</p>
          <h1 className="mt-1 text-lg font-semibold">Review the solution</h1>
        </div>
        <DeadlineTimer deadline={match.revealEndsAt} />
      </div>
      {question && (
        <article className="panel p-4 sm:p-8">
          <Solution question={question} submissions={match.submissions} seatId={seatId} selfName={selfName} opponentName={opponentName} />
        </article>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {skipped ? "Waiting for your opponent to finish reviewing." : "Review ends when both players skip or the timer runs out."}
        </p>
        <button className="button button-primary" onClick={onSkip} disabled={skipped}>
          {skipped ? "Review skipped" : "Skip review"}
        </button>
      </div>
    </section>
  );
}

export function RoomResults({
  match, seatId, selfName, opponentName, onRematch, onHome,
}: ReviewProps & { onRematch: () => void; onHome: () => void }) {
  const rematchRequested = Boolean(match.rematchRequests[seatId]);
  const [saved, setSaved] = useState(false);
  const missed = match.history.filter((round) => !round.submissions[seatId]?.correct).map((round) => round.question.id);
  const [saveError, setSaveError] = useState(false);
  const saveMissed = () => {
    saveSoloRetryIds([...new Set([...readSoloRetryIds(), ...missed])]);
    const stored = readSoloRetryIds();
    const success = missed.every((id) => stored.includes(id));
    setSaved(success);
    setSaveError(!success);
  };
  const winner = match.winnerSeatId;
  const outcome = winner ? (winner === seatId ? "You win" : "Opponent wins") : match.endReason === "completed" ? "Draw" : "Match ended";

  return (
    <section className="stage-enter space-y-5">
      <div>
        <p className="eyebrow">Match results</p>
        <h1 className="mt-2 text-4xl font-semibold">{outcome}</h1>
        <p className="mt-2 text-muted">One point per correct answer.</p>
        {match.endReason === "forfeit" && <p className="text-muted">A player left the match.</p>}
        {match.endReason === "expired" && <p className="text-muted">A player did not reconnect in time.</p>}
        {match.endReason === "abandoned" && <p className="text-muted">Both players disconnected.</p>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {Object.entries(match.scores).map(([id, score]) => (
          <article key={id} className="panel min-w-0 p-4">
            <p className="break-words font-medium">{id === seatId ? `${selfName} (you)` : opponentName}</p>
            <p className="mt-2 font-mono text-2xl text-gold">{score.correct} / {match.totalRounds}</p>
          </article>
        ))}
      </div>
      <div className="flex flex-wrap gap-3">
        <button className="button button-primary" onClick={onRematch} disabled={rematchRequested}>
          {rematchRequested ? "Rematch requested" : "Rematch"}
        </button>
        {missed.length > 0 && (
          <button className="button button-ghost" onClick={saveMissed} disabled={saved}>
            {saved ? "Saved for solo practice" : `Save ${missed.length} missed for solo`}
          </button>
        )}
        <button className="button button-ghost" onClick={onHome}>Leave room</button>
        {saveError && <p role="alert">Enable browser storage to save missed questions.</p>}
        {rematchRequested && <p className="w-full text-sm text-muted">Waiting for your opponent to accept.</p>}
      </div>
      {match.history.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">Question recap</h2>
          {match.history.map((round) => (
            <details key={round.round} className="panel p-4 sm:p-5">
              <summary className="cursor-pointer break-words font-medium">Question {round.round} · {recapStatus(round.submissions[seatId])}</summary>
              <div className="mt-4 border-t border-line pt-4">
                <Solution question={round.question} submissions={round.submissions} seatId={seatId} selfName={selfName} opponentName={opponentName} />
              </div>
            </details>
          ))}
        </section>
      )}
    </section>
  );
}

function Solution({
  question, submissions, seatId, selfName, opponentName,
}: Omit<ReviewProps, "match"> & { question: RevealedQuestion; submissions: Record<string, SubmissionPublic> }) {
  const { source, note } = question.provenance;
  return (
    <div className="space-y-4">
      <QuestionPrompt as="span" className="block text-base font-semibold leading-relaxed" prompt={question.prompt} />
      {question.code && <pre className="code-editor" aria-label="C code"><code>{question.code}</code></pre>}
      {question.options && (
        <ul className="space-y-1 text-sm text-muted">
          {question.options.map((option) => (
            <li key={option.id} className="break-words">{option.id.toUpperCase()}. {option.label}</li>
          ))}
        </ul>
      )}
      <div>
        <p className="eyebrow">Correct answer</p>
        <p className="mt-1 whitespace-pre-wrap break-words font-mono text-lg text-gold">{answerText(question.answer, question)}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {Object.entries(submissions).map(([id, submission]) => (
          <div key={id} className="min-w-0 rounded-lg border border-line bg-ink p-3">
            <p className="break-words font-medium">{id === seatId ? `${selfName} (you)` : opponentName}</p>
            <p className="text-sm text-muted">{recapStatus(submission)}</p>
            {submission.answer !== null && (
              <p className="mt-2 whitespace-pre-wrap break-words font-mono text-sm">{answerText(submission.answer, question)}</p>
            )}
          </div>
        ))}
      </div>
      <div>
        <p className="eyebrow">Worked reasoning</p>
        <p className="mt-1 whitespace-pre-wrap break-words leading-relaxed">{question.explanation}</p>
      </div>
      <p className="break-words text-sm text-muted"><strong>Assumptions:</strong> {question.assumptions.join(" · ")}</p>
      <p className="break-words text-sm text-muted">
        {source.startsWith("https://") ? (
          <a className="text-gold underline" href={source} target="_blank" rel="noreferrer">Official exam source</a>
        ) : source}
        {" — "}{note}
      </p>
    </div>
  );
}

function recapStatus(submission?: SubmissionPublic) {
  if (!submission || submission.answer === null) return "Unanswered";
  return submission.correct ? "Correct" : "Incorrect";
}

function answerText(answer: PublicAnswer, question: RevealedQuestion) {
  if (Array.isArray(answer)) return answer.join(question.type === "code-output" ? "\n" : " → ");
  if (typeof answer === "object") return answer.passed ? "Passed all tests" : "Did not pass";
  const option = question.options?.find((option) => option.id === answer);
  return option ? `${option.id.toUpperCase()}. ${option.label}` : String(answer);
}
