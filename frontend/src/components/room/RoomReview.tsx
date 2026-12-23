import { useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";
import { readSoloRetryIds, saveSoloRetryIds } from "@/lib/solo-retry";
import { QuestionPrompt } from "@/components/QuestionPrompt";
import type { MatchPublicState, PublicAnswer, RevealedQuestion, SubmissionPublic } from "@/types";
import { CodeTrace } from "./CodeTrace";
import { Knight } from "./Knight";
import "./room-review.css";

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
    <section className="room-review stage-enter">
      <h1 className="sr-only">Review the solution</h1>
      {question && (
        <Solution question={question} submissions={match.submissions} seatId={seatId} selfName={selfName} opponentName={opponentName} />
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-5">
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
  const opponentScore = Object.entries(match.scores).find(([id]) => id !== seatId)?.[1];

  return (
    <section className="room-results stage-enter" aria-label="Match results">
      <header className="result-arena">
        <h1 className="display">{outcome}</h1>
        <div className="result-score">
          <div className="text-gold">
            <strong>{match.scores[seatId]?.correct ?? 0}</strong>
            <span>{selfName} (you)</span>
          </div>
          <span aria-hidden="true">:</span>
          <div className="review-rival">
            <strong>{opponentScore?.correct ?? 0}</strong>
            <span>{opponentName}</span>
          </div>
        </div>
        <div className="result-knights" aria-hidden="true">
          <div><Knight side="left" /></div>
          <div><Knight side="right" /></div>
        </div>
      </header>
      <div className="mt-3 text-center text-sm text-muted">
        <p>One point per correct answer.</p>
        {match.endReason === "forfeit" && <p className="text-muted">A player left the match.</p>}
        {match.endReason === "expired" && <p className="text-muted">A player did not reconnect in time.</p>}
        {match.endReason === "abandoned" && <p className="text-muted">Both players disconnected.</p>}
      </div>
      <div className="mt-5 flex flex-wrap justify-center gap-3 text-center">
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
        <section className="room-review">
          <h2 className="mb-3 text-lg font-semibold">Question recap</h2>
          {match.history.map((round) => (
            <details key={round.round} className="review-round">
              <summary>
                <span className="font-semibold">Question {round.round}</span>
                <span className="truncate text-muted">{round.question.prompt}</span>
                <Verdict submission={round.submissions[seatId]} />
                <ChevronDown size={16} aria-hidden="true" />
              </summary>
              <Solution question={round.question} submissions={round.submissions} seatId={seatId} selfName={selfName} opponentName={opponentName} />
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
    <div className="review-solution">
      <div className="review-answers">
        {Object.entries(submissions).map(([id, submission]) => (
          <div key={id} className={id === seatId ? "text-gold" : "review-rival"}>
            <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
              <span>{id === seatId ? `${selfName} (you)` : opponentName}</span>
              <span className="text-xl">{submission.correct ? "+1" : "+0"}</span>
            </div>
            <Verdict submission={submission} />
            {submission.answer !== null && (
              <p className="mt-2 whitespace-pre-wrap text-cream">{answerText(submission.answer, question)}</p>
            )}
          </div>
        ))}
      </div>
      <div>
        <p className="eyebrow">Correct answer</p>
        <p className="mt-1 whitespace-pre-wrap text-lg font-semibold text-gold">{answerText(question.answer, question)}</p>
      </div>
      <div>
        <p className="eyebrow">Worked reasoning</p>
        <p className="mt-2 whitespace-pre-wrap leading-relaxed">{question.explanation}</p>
      </div>
      <p className="eyebrow border-t pt-5">Original question</p>
      <QuestionPrompt as="span" className="block text-base font-semibold leading-relaxed" prompt={question.prompt} />
      {question.code && <CodeTrace code={question.code} />}
      {question.options && (
        <ul className="space-y-1 text-sm text-muted">
          {question.options.map((option) => (
            <li key={option.id} className="break-words">{option.id.toUpperCase()}. {option.label}</li>
          ))}
        </ul>
      )}
      {question.assumptions.length > 0 && (
        <p className="text-sm text-muted"><strong>Assumptions:</strong> {question.assumptions.join(" · ")}</p>
      )}
      <p className="break-words text-sm text-muted">
        {source.startsWith("https://") ? (
          <a className="text-gold underline" href={source} target="_blank" rel="noreferrer">Official exam source</a>
        ) : source}
        {" — "}{note}
      </p>
    </div>
  );
}

function Verdict({ submission }: { submission?: SubmissionPublic }) {
  const unanswered = !submission || submission.answer === null;
  const Icon = submission?.correct ? Check : X;
  const color = unanswered ? "text-muted" : submission.correct ? "text-green-300" : "text-red-300";
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm ${color}`}>
      <Icon size={16} strokeWidth={2.5} aria-hidden="true" />
      {unanswered ? "Unanswered" : submission.correct ? "Correct" : "Incorrect"}
    </span>
  );
}

function answerText(answer: PublicAnswer, question: RevealedQuestion) {
  if (Array.isArray(answer)) return answer.join(question.type === "code-output" ? "\n" : " → ");
  if (typeof answer === "object") return answer.passed ? "Passed all tests" : "Did not pass";
  const option = question.options?.find((option) => option.id === answer);
  return option ? `${option.id.toUpperCase()}. ${option.label}` : String(answer);
}
