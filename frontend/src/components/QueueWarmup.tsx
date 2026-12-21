import { useEffect, useRef, useState, type FormEvent } from "react";
import { QuestionPrompt } from "@/components/QuestionPrompt";
import { socket } from "@/lib/socket";
import type { PublicQuestion, RevealedQuestion } from "@/types";

type WarmupReply = { question?: PublicQuestion; error?: string };
type AnswerReply = { correct?: boolean; revealedQuestion?: RevealedQuestion; error?: string };
type Warmup =
  | { phase: "offer" | "loading" }
  | { phase: "question" | "checking"; question: PublicQuestion; error?: string }
  | { phase: "review"; correct: boolean; question: RevealedQuestion }
  | { phase: "unavailable"; message: string };

const ACK_TIMEOUT_MS = 8_000;
const isNumber = (value: string) =>
  /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) && Number.isFinite(Number(value));

const readAnswer = (question: PublicQuestion, value: string) => {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (question.type === "numeric") return isNumber(trimmed) ? Number(trimmed) : null;
  if (question.answerFormat === "numeric-sequence" && !trimmed.split(/\s+/).every(isNumber)) return null;
  if (question.answerFormat === "c-token" && /\s/.test(trimmed)) return null;
  return value;
};

export function QueueWarmup({ available }: { available: boolean }) {
  const [warmup, setWarmup] = useState<Warmup>({ phase: "offer" });
  const [value, setValue] = useState("");
  const active = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const hasQuestion = warmup.phase === "question" || warmup.phase === "checking";

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  useEffect(() => {
    if (hasQuestion) heading.current?.focus();
  }, [hasQuestion]);

  const request = () => {
    if (!available || warmup.phase !== "offer" || !socket.connected) return;
    setWarmup({ phase: "loading" });
    socket.timeout(ACK_TIMEOUT_MS).emit("queue:warmup", {}, (timeout: Error | null, reply?: WarmupReply) => {
      if (!active.current) return;
      const question = reply?.question;
      if (!timeout && !reply?.error && question && ["multiple-choice", "numeric", "short-answer", "code-output"].includes(question.type)) {
        setWarmup({ phase: "question", question });
      } else {
        setWarmup({ phase: "unavailable", message: reply?.error ?? "Warmup unavailable. You’re still in the queue." });
      }
    });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!available || warmup.phase !== "question" || !socket.connected) return;
    const { question } = warmup;
    const answer = readAnswer(question, value);
    if (answer === null) return;
    setWarmup({ phase: "checking", question });
    socket.timeout(ACK_TIMEOUT_MS).emit("queue:answer", { questionId: question.id, answer }, (timeout: Error | null, reply?: AnswerReply) => {
      if (!active.current) return;
      if (typeof reply?.correct === "boolean" && reply.revealedQuestion) {
        setWarmup({ phase: "review", correct: reply.correct, question: reply.revealedQuestion });
      } else if (timeout) {
        setWarmup({ phase: "unavailable", message: "Couldn’t check the warmup. You’re still in the queue." });
      } else {
        setWarmup({ phase: "question", question, error: reply?.error ?? "Couldn’t check that answer." });
      }
    });
  };

  if (warmup.phase === "offer")
    return available ? <button className="button button-primary mt-6" onClick={request}>Try a warmup</button> : null;
  if (warmup.phase === "loading")
    return <p className="mt-6 text-sm text-muted" role="status">Loading warmup…</p>;
  if (warmup.phase === "unavailable")
    return <p className="mt-6 text-sm text-muted" role="status">{warmup.message}</p>;

  if (warmup.phase === "review") {
    const { question, correct } = warmup;
    const solution = question.options?.find(({ id }) => id === question.answer)?.label
      ?? (Array.isArray(question.answer) ? question.answer.join(question.type === "code-output" ? "\n" : " / ") : String(question.answer));
    return (
      <section className="panel mt-6 w-full space-y-3 p-5 text-left sm:p-7" aria-label="Warmup review">
        <h2 className={`font-semibold ${correct ? "text-green-300" : "text-gold"}`} role="status">
          {correct ? "Correct" : "Not quite"}
        </h2>
        <QuestionPrompt as="span" prompt={question.prompt} className="font-semibold" />
        <p className="break-words text-sm">Answer: <span className="whitespace-pre-wrap">{solution}</span></p>
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted">{question.explanation}</p>
      </section>
    );
  }

  if (warmup.phase !== "question" && warmup.phase !== "checking") return null;
  const { question } = warmup;
  const disabled = !available || warmup.phase === "checking";
  return (
    <section className="panel mt-6 w-full p-5 text-left sm:p-7" aria-labelledby="queue-warmup">
      <h2 ref={heading} tabIndex={-1} id="queue-warmup" className="eyebrow text-gold">Warmup</h2>
      <QuestionPrompt as="span" prompt={question.prompt} className="mt-3 block font-semibold leading-relaxed" />
      {question.code && <pre className="code-editor mt-4" aria-label="C code"><code>{question.code}</code></pre>}
      <form className="mt-5 space-y-3" onSubmit={submit}>
        {question.type === "multiple-choice" ? (
          <fieldset className="min-w-0 space-y-2" disabled={disabled}>
            <legend className="mb-2 text-sm">Your answer</legend>
            {question.options?.map((option) => (
              <label className={`answer-option cursor-pointer ${value === option.id ? "answer-option-active" : ""}`} key={option.id}>
                <input
                  type="radio"
                  name="warmup-answer"
                  checked={value === option.id}
                  onChange={() => setValue(option.id)}
                  className="shrink-0"
                />
                <span className="min-w-0 break-words">{option.id.toUpperCase()}. {option.label}</span>
              </label>
            ))}
          </fieldset>
        ) : (
          <>
            <label htmlFor="queue-answer" className="block text-sm">Your answer{question.answerFormat === "numeric-sequence" ? " (space-separated numbers)" : question.unit ? ` (${question.unit})` : ""}</label>
            {question.type === "code-output" ? (
              <textarea id="queue-answer" className="field" rows={3} maxLength={4096} value={value}
                onChange={(event) => setValue(event.target.value)} disabled={disabled} />
            ) : (
              <input id="queue-answer" className="field" inputMode={question.type === "numeric" ? "decimal" : "text"}
                autoComplete="off" maxLength={4096} value={value} onChange={(event) => setValue(event.target.value)} disabled={disabled} />
            )}
          </>
        )}
        {warmup.error && <p className="break-words text-sm text-red-300" role="alert">{warmup.error}</p>}
        <button type="submit" className="button button-primary" disabled={disabled || readAnswer(question, value) === null}>
          {warmup.phase === "checking" ? "Checking…" : "Check answer"}
        </button>
      </form>
    </section>
  );
}
