import { useState, type FormEvent } from "react";
import { CodeTrace } from "./CodeTrace";
import { Check, LockKeyhole } from "lucide-react";
import { QuestionPrompt } from "@/components/QuestionPrompt";
import { nextDraftRevision } from "@/store/gameStore";
import type { MatchPublicState, PublicQuestion, QuestionAttempt, SavedDraft } from "@/types";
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
  match, question, seatId, onDraft, onLock,
}: {
  match: MatchPublicState;
  question: PublicQuestion;
  seatId: string;
  onDraft: (draft: QuestionAttempt & Pick<SavedDraft, "revision">) => void;
  onLock: (attempt: QuestionAttempt) => void;
}) {
  const [edit, setEdit] = useState<{ value: string; revision: number } | null>(null);
  const saved = match.ownDraft;
  const locked = Boolean(match.submissions[seatId]?.submitted);
  const savedAnswer = saved?.answer == null ? "" : String(saved.answer);
  const value = locked ? savedAnswer : (edit?.value ?? savedAnswer);
  const answer = draftAnswer(question, value);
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
    <section className={`stage-enter challenge ${question.code ? "has-code" : ""}`}>
      <article>
        <div className="problem">
        <p className="mb-4 text-sm text-muted"><span className="text-gold">{topic}</span> · {answerLabels[question.type as keyof typeof answerLabels]}</p>
        <QuestionPrompt className="text-base font-medium leading-relaxed sm:text-[17px]" prompt={question.prompt} />
        {question.code && <CodeTrace code={question.code} />}
        </div>
        <form className="space-y-4" onSubmit={lock}>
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
          <div className="answer-actions">
            <div id="room-draft-status" role="status" className="min-w-0 text-sm text-muted">
              {locked ? "Waiting for reveal" :
              saving ? (answer === "" ? "Clearing saved draft…" : "Saving draft…")
                : savedAnswer !== "" ? <span className="flex items-center gap-1 text-green-300"><Check size={15} aria-hidden="true" />Saved draft<span className="sr-only">: {savedAnswer}</span></span>
                : invalid ? invalidNotice
                : <span>No draft saved yet.</span>}
            </div>
          <button type="submit" className="button button-primary shrink-0" disabled={locked || answer === ""}>
            <LockKeyhole size={15} aria-hidden="true" />
            {locked ? "Answer locked" : "Lock In"}
          </button>
          </div>
          {!locked && <p className="text-xs text-muted">Your saved draft counts when time runs out.</p>}
        </form>
      </article>
    </section>
  );
}
