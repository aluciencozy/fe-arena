import { useState, type FormEvent } from "react";
import { DeadlineTimer } from "@/components/DeadlineTimer";
import { QuestionPrompt } from "@/components/QuestionPrompt";
import { nextDraftRevision } from "@/store/gameStore";
import type { MatchPublicState, PublicQuestion, QuestionAttempt, RoomSeat, SavedDraft } from "@/types";
import { TOPICS } from "../../../../shared/domain";

const answerLabels = {
  "code-output": "C output",
  "multiple-choice": "Multiple choice",
  numeric: "Numeric answer",
  "short-answer": "Short answer",
};

const readNumber = (value: string) => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) ? Number(value) : NaN;

function draftAnswer(question: PublicQuestion, value: string): string | number {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (question.type === "numeric") {
    const number = readNumber(trimmed);
    return Number.isFinite(number) ? number : "";
  }
  if (question.answerFormat === "numeric-sequence" && !trimmed.split(/\s+/).every((token) => Number.isFinite(readNumber(token)))) return "";
  if (question.answerFormat === "c-token" && /\s/.test(trimmed)) return "";
  return value;
}

export function RoomQuestion({
  match, question, seatId, opponent, onDraft, onLock,
}: {
  match: MatchPublicState;
  question: PublicQuestion;
  seatId: string;
  opponent?: RoomSeat;
  onDraft: (draft: QuestionAttempt & Pick<SavedDraft, "revision">) => void;
  onLock: (attempt: QuestionAttempt) => void;
}) {
  const [edit, setEdit] = useState<{ value: string; revision: number } | null>(null);
  const saved = match.ownDraft;
  const locked = Boolean(match.submissions[seatId]?.submitted);
  const savedAnswer = saved?.answer == null ? "" : String(saved.answer);
  const value = locked ? savedAnswer : (edit?.value ?? savedAnswer);
  const answer = draftAnswer(question, value);
  const opponentLocked = Boolean(opponent && match.submissions[opponent.seatId]?.submitted);
  const invalid = answer === "" && value.trim() !== "";
  const saving = edit && edit.revision > (saved?.revision ?? 0) && (answer !== "" || savedAnswer !== "");
  const topic = TOPICS.find((item) => item.id === question.topicId)?.label ?? question.topicId;
  const invalidNotice = question.type === "numeric" ? "Enter a valid number to save a draft."
    : question.answerFormat === "numeric-sequence" ? "Enter numbers separated by spaces to save a draft."
    : "Enter one C token without spaces to save a draft.";

  const change = (next: string) => {
    const revision = nextDraftRevision(match.roomId, saved?.revision ?? 0);
    setEdit({ value: next, revision });
    onDraft({ questionId: question.id, answer: draftAnswer(question, next), revision });
  };

  const lock = (event: FormEvent) => {
    event.preventDefault();
    if (!locked && answer !== "") onLock({ questionId: question.id, answer });
  };

  if (!(question.type in answerLabels)) {
    return <p className="notice-error">This question type is unavailable in a standard duel.</p>;
  }

  return (
    <section className="stage-enter space-y-4">
      <div className="sticky top-16 z-10 flex flex-wrap items-center justify-between gap-3 bg-ink py-2">
        <div>
          <p className="eyebrow text-gold">Question {match.roundIndex + 1} / {match.totalRounds}</p>
          <p className="mt-1 text-sm text-muted">{topic} · {answerLabels[question.type as keyof typeof answerLabels]}</p>
        </div>
        <DeadlineTimer deadline={match.questionEndsAt} />
      </div>
      <article className="panel p-4 sm:p-8">
        <QuestionPrompt className="text-base font-medium leading-relaxed sm:text-[17px]" prompt={question.prompt} />
        {question.code && <pre className="code-editor mt-5" aria-label="C code"><code>{question.code}</code></pre>}
        <form className="mt-6 space-y-4" onSubmit={lock}>
          {question.type === "multiple-choice" ? (
            <fieldset className="min-w-0 space-y-2" disabled={locked}>
              <legend className="mb-2 text-sm font-semibold">Your answer</legend>
              {question.options?.map((option) => (
                <label className={`answer-option cursor-pointer break-words ${value === option.id ? "answer-option-active" : ""}`} key={option.id}>
                  <input
                    type="radio"
                    name="answer"
                    value={option.id}
                    checked={value === option.id}
                    onChange={() => change(option.id)}
                    className="shrink-0"
                  />
                  <span className="shrink-0 font-semibold text-gold">{option.id.toUpperCase()}.</span>
                  <span className="min-w-0">{option.label}</span>
                </label>
              ))}
              {value && !locked && (
                <button className="mt-2 px-1 py-2 text-sm text-muted underline" type="button" onClick={() => change("")}>
                  Clear answer
                </button>
              )}
            </fieldset>
          ) : (
            <div>
              <label htmlFor="room-answer" className="mb-2 block text-sm font-semibold">
                Your answer{question.answerFormat === "numeric-sequence" ? " (space-separated numbers)" : question.unit ? ` (${question.unit})` : ""}
              </label>
              {question.type === "code-output" ? (
                <textarea
                  id="room-answer"
                  rows={3}
                  className="field font-mono"
                  maxLength={4096}
                  value={value}
                  onChange={(event) => change(event.target.value)}
                  disabled={locked}
                  aria-describedby={locked ? undefined : "room-draft-status"}
                />
              ) : (
                <input
                  id="room-answer"
                  className="field"
                  inputMode={question.type === "numeric" ? "decimal" : "text"}
                  autoComplete="off"
                  maxLength={4096}
                  value={value}
                  onChange={(event) => change(event.target.value)}
                  disabled={locked}
                  aria-invalid={invalid || undefined}
                  aria-describedby={locked ? undefined : "room-draft-status"}
                />
              )}
            </div>
          )}
          {!locked && (
            <p id="room-draft-status" role="status" className="break-words text-sm text-muted">
              {saving ? (answer === "" ? "Clearing saved draft…" : "Saving draft…")
                : savedAnswer !== "" ? <>Saved draft: <span className="whitespace-pre-wrap font-mono">{question.options?.find((option) => option.id === savedAnswer)?.label ?? savedAnswer}</span></>
                : invalid ? invalidNotice
                : "No draft saved yet."}
            </p>
          )}
          <button type="submit" className="button button-primary w-full sm:w-auto" disabled={locked || answer === ""}>
            {locked ? "Answer locked" : "Lock In"}
          </button>
        </form>
      </article>
      <div className="flex flex-wrap justify-between gap-2 text-sm text-muted">
        <p>{opponentLocked ? "Opponent locked in." : "Opponent is answering."}</p>
        <p>When time runs out, the last saved draft counts.</p>
      </div>
    </section>
  );
}
