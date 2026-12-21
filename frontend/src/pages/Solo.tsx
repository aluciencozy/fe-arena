import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check, RotateCcw } from "lucide-react";
import { AppSettings } from "@/components/AppSettings";
import { QuestionPrompt } from "@/components/QuestionPrompt";
import { connectSocket, scheduleSocketDisconnect, socket, socketUrl } from "@/lib/socket";
import { socketConnectionErrorMessage, socketDisconnectedMessage } from "@/lib/socket-errors";
import { readSoloRetryIds, saveSoloRetryIds, SOLO_RETRY_KEY, updateSoloRetryIds } from "@/lib/solo-retry";
import {
  DEFAULT_ROUND_COUNT,
  topicLabel,
  type PublicAnswer,
  type PublicQuestion,
  type RevealedQuestion,
  type SoloStartSchema,
  type SoloStateSchema,
  type TopicId,
} from "../../../shared/domain";

const PRACTICE_COUNTS = [1, DEFAULT_ROUND_COUNT, 10];

type Topic = { id: TopicId; label: string; questionCount: number };
type SoloStartRequest = ReturnType<typeof SoloStartSchema.parse>;
type SoloState = ReturnType<typeof SoloStateSchema.parse>;
type SoloResult = NonNullable<SoloState["result"]>;

export default function Solo() {
  const [topics, setTopics] = useState<Topic[] | null>(null);
  const [topicId, setTopicId] = useState<TopicId | "">("");
  const [preferredCount, setPreferredCount] = useState(DEFAULT_ROUND_COUNT);
  const [topicLoadAttempt, setTopicLoadAttempt] = useState(0);
  const [topicError, setTopicError] = useState(false);
  const [state, setState] = useState<SoloState | null>(null);
  const [retryIds, setRetryIds] = useState(readSoloRetryIds);
  const savedIds = useRef(retryIds);
  const activeRun = useRef(false);
  const stage = useRef<HTMLElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [connection, setConnection] = useState<"connecting" | "connected" | "disconnected">(
    socket.connected ? "connected" : "connecting",
  );

  useEffect(() => {
    const controller = new AbortController();
    const loadTopics = async () => {
      try {
        const response = await fetch(new URL("/api/topics", socketUrl), { signal: controller.signal });
        if (!response.ok) throw new Error("Could not load practice topics.");
        const { topics }: { topics: Topic[] } = await response.json();
        setTopics(topics);
      } catch {
        if (!controller.signal.aborted) setTopicError(true);
      }
    };
    void loadTopics();
    return () => controller.abort();
  }, [topicLoadAttempt]);

  useEffect(() => {
    const onState = (next: SoloState) => {
      activeRun.current = next.phase !== "COMPLETE";
      const result = next.revealedQuestion && next.result
        ? { id: next.revealedQuestion.id, correct: next.result.correct }
        : undefined;
      if (result || next.unavailableRetryIds.length) {
        const ids = updateSoloRetryIds(savedIds.current, next.unavailableRetryIds, result);
        savedIds.current = ids;
        saveSoloRetryIds(ids);
        setRetryIds(ids);
      }
      setState(next);
      setPending(false);
      setError("");
    };
    const onConnect = () => {
      setConnection("connected");
      if (activeRun.current) {
        activeRun.current = false;
        setState(null);
        setError("Connection restored. Start a new run to continue.");
      } else {
        setError("");
      }
    };
    const onDisconnect = () => {
      setConnection("disconnected");
      setPending(false);
      setError(socketDisconnectedMessage(socketUrl));
    };
    const onConnectError = (reason: unknown) => {
      setConnection("disconnected");
      setPending(false);
      setError(socketConnectionErrorMessage(reason, socketUrl));
    };
    const onError = (payload: { message?: string } | string) => {
      setPending(false);
      setError(typeof payload === "string" ? payload : (payload.message ?? "Something went wrong."));
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key !== SOLO_RETRY_KEY && event.key !== null) return;
      savedIds.current = readSoloRetryIds();
      setRetryIds(savedIds.current);
    };
    window.addEventListener("storage", onStorage);
    socket.on("solo:state", onState);
    socket.on("connect", onConnect);
    socket.on("disconnect", onDisconnect);
    socket.on("connect_error", onConnectError);
    socket.on("server:error", onError);
    connectSocket();
    return () => {
      window.removeEventListener("storage", onStorage);
      socket.off("solo:state", onState);
      socket.off("connect", onConnect);
      socket.off("disconnect", onDisconnect);
      socket.off("connect_error", onConnectError);
      socket.off("server:error", onError);
      scheduleSocketDisconnect();
    };
  }, []);

  useEffect(() => {
    if (state) stage.current?.focus();
  }, [state]);

  const send = (emit: () => void) => {
    if (!socket.connected || pending) return;
    setError("");
    setPending(true);
    emit();
  };
  const startRun = (request: SoloStartRequest) => send(() => socket.emit("solo:start", request));
  const startTopics = (topicIds: TopicId[], count = DEFAULT_ROUND_COUNT) => startRun({ topicIds, count });
  const busy = pending || connection !== "connected";
  const question = state?.question;
  const revealed = state?.revealedQuestion;
  const stageTopic = (question ?? revealed)?.topicId;
  const selectedTopics = topics?.filter(({ id }) => !topicId || id === topicId) ?? [];
  const available = selectedTopics.reduce((total, topic) => total + topic.questionCount, 0);
  const selectedCount = Math.min(preferredCount, available);

  return (
    <div className="min-h-screen bg-ink text-cream">
      <header className="mx-auto flex max-w-7xl items-center justify-between border-b border-line px-5 py-4 sm:px-8">
        <Link to="/" className="inline-flex items-center gap-2 font-mono text-sm hover:text-gold">
          <ArrowLeft size={15} aria-hidden="true" /> Home
        </Link>
        <AppSettings />
      </header>
      <main className="mx-auto max-w-3xl px-5 py-8 sm:px-8 sm:py-12">
        {connection === "connecting" && (
          <p className="mb-4 text-sm text-muted" role="status">
            Connecting to the study server. It may take a minute to wake up.
          </p>
        )}
        {error && <p className="notice-error mb-4 text-sm" role="alert">{error}</p>}
        {connection === "disconnected" && (
          <button className="button button-ghost mb-4" onClick={() => {
            setConnection("connecting");
            setError("");
            connectSocket();
          }}>
            Reconnect
          </button>
        )}

        {!state && (
          <section aria-labelledby="solo-title">
            <h1 id="solo-title" className="text-2xl font-semibold">Solo practice</h1>
            <form className="panel mt-6 p-5 sm:p-6" onSubmit={(event) => {
              event.preventDefault();
              if (selectedCount > 0) startTopics(selectedTopics.map(({ id }) => id), selectedCount);
            }}>
              <div className="grid gap-5 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] sm:gap-6">
                <div>
                  <label className="field-label mb-2 block" htmlFor="solo-topic">Topic</label>
                  <select
                    id="solo-topic"
                    className="field font-mono text-sm"
                    value={topicId}
                    onChange={(event) => setTopicId(topics?.find(({ id }) => id === event.target.value)?.id ?? "")}
                    disabled={!topics?.length}
                    aria-describedby={available > 0 ? "solo-topic-availability" : undefined}
                  >
                    <option value="">All topics</option>
                    {topics?.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                  </select>
                  {available > 0 && (
                    <p id="solo-topic-availability" className="mt-2 text-xs text-muted">
                      {available} {available === 1 ? "question" : "questions"} available
                    </p>
                  )}
                </div>
                {available > 0 && (
                  <fieldset className="min-w-0">
                    <legend className="field-label mb-2">Questions</legend>
                    <div className="grid grid-cols-3 gap-2">
                      {PRACTICE_COUNTS.map((preset, index) => {
                        // Keep the first preset that reaches the whole topic; larger ones would duplicate it.
                        if (index > 0 && PRACTICE_COUNTS[index - 1] >= available) return null;
                        const count = Math.min(preset, available);
                        return (
                          <label key={preset} className="relative cursor-pointer">
                            <input className="peer sr-only" type="radio" name="solo-count" value={count}
                              checked={count === selectedCount} onChange={() => setPreferredCount(preset)} />
                            <span className="flex min-h-11 items-center justify-center rounded-md border bg-ink px-2 font-mono text-sm text-cream/75 tabular-nums hover:bg-gold/5 hover:text-cream peer-checked:border-gold! peer-checked:bg-gold/10 peer-checked:font-semibold peer-checked:text-gold peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-gold">
                              {count}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                )}
              </div>
              {topicError ? (
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <p className="text-sm text-muted" role="alert">Practice topics could not load.</p>
                  <button className="button button-ghost" type="button" onClick={() => {
                    setTopicError(false);
                    setTopicLoadAttempt((previous) => previous + 1);
                  }}>Reload topics</button>
                </div>
              ) : topics === null ? (
                <p className="mt-3 text-sm text-muted" role="status">Loading topics…</p>
              ) : topics.length === 0 ? (
                <p className="mt-3 text-sm text-muted">No practice topics are available.</p>
              ) : null}
              <button
                className="button button-primary mt-5 w-full sm:w-auto"
                type="submit"
                disabled={busy || !selectedCount}
              >
                Start practice <ArrowRight size={16} aria-hidden="true" />
              </button>
            </form>
          </section>
        )}

        {state?.phase === "COMPLETE" && (
          <section ref={stage} tabIndex={-1} className="outline-none" aria-labelledby="solo-complete">
            <h1 id="solo-complete" className="text-2xl font-semibold">
              {state.totalQuestions ? "Practice complete" : "No questions to retry"}
            </h1>
            {state.totalQuestions ? (
              <p className="mt-3 font-mono text-gold">{state.runCorrect} / {state.runTotal} correct</p>
            ) : (
              <p className="mt-3 text-sm text-muted">The saved questions are no longer available.</p>
            )}
            {state.runTotal > 0 && (
              <ul className="mt-6 grid gap-2">
                {Object.entries(state.topicSummary).map(([id, result]) => {
                  const topic = topics?.find((item) => item.id === id);
                  if (!topic) return null;
                  return (
                    <li key={id} className="panel flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <span className="text-sm">{topic.label} · {result.correct}/{result.attempted} correct</span>
                      <button className="button button-ghost" disabled={busy} onClick={() => startTopics([topic.id])}>
                        Practice topic
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            <button className="button button-primary mt-5" onClick={() => setState(null)} disabled={pending}>
              Choose a topic <ArrowRight size={16} aria-hidden="true" />
            </button>
          </section>
        )}

        {state && stageTopic && (
          <section ref={stage} tabIndex={-1} className="outline-none" aria-label="Practice question">
            <p className="eyebrow mb-3">
              {topicLabel(stageTopic)} · {state.runTotal + (question ? 1 : 0)} / {state.totalQuestions}
            </p>
            {question && (
              <QuestionForm
                key={question.id}
                question={question}
                busy={busy}
                submit={(answer) => send(() => socket.emit("solo:submit", { questionId: question.id, answer }))}
              />
            )}
            {revealed && state.result && (
              <Reveal
                question={revealed}
                result={state.result}
                busy={busy}
                final={state.runTotal === state.totalQuestions}
                next={() => send(() => socket.emit("solo:next"))}
              />
            )}
          </section>
        )}

        {(!state || state.phase === "COMPLETE") && (
          <section className="mt-6 border-t border-line pt-5" aria-labelledby="solo-retry">
            <h2 id="solo-retry" className="eyebrow">Retry list</h2>
            <p className="mt-2 text-sm text-muted">
              {retryIds.length ? `${retryIds.length} missed on this device.` : "Missed questions are saved on this device."}
            </p>
            {retryIds.length > 0 && (
              <button className="button button-ghost mt-3" disabled={busy} onClick={() => startRun({ retryIds })}>
                <RotateCcw size={15} aria-hidden="true" /> Retry missed ({retryIds.length})
              </button>
            )}
          </section>
        )}
      </main>
    </div>
  );
}

const QuestionBody = ({ question, inReveal = false }: { question: PublicQuestion; inReveal?: boolean }) => (
  <>
    <QuestionPrompt
      as={inReveal ? "span" : "h1"}
      className={inReveal ? "block text-sm" : "text-base leading-relaxed sm:text-[17px]"}
      prompt={question.prompt}
    />
    {question.code && <pre className="code-editor mt-4" aria-label="C code" tabIndex={0}><code>{question.code}</code></pre>}
  </>
);

const QuestionForm = ({ question, busy, submit }: {
  question: PublicQuestion;
  busy: boolean;
  submit: (answer: string) => void;
}) => {
  const [answer, setAnswer] = useState("");
  const answerLabel = question.answerFormat === "numeric-sequence" ? "Your answer (space-separated numbers)"
    : question.unit ? `Answer (${question.unit})` : "Your answer";

  return (
    <article className="panel p-4 sm:p-7">
      <QuestionBody question={question} />
      <form className="mt-5" onSubmit={(event) => {
        event.preventDefault();
        if (!busy && answer.trim()) submit(answer);
      }}>
        <fieldset disabled={busy}>
          <legend className="field-label mb-2">{answerLabel}</legend>
          {question.type === "multiple-choice" ? (
            <div className="grid gap-2">
              {question.options?.map(({ id, label }) => (
                <label
                  key={id}
                  className={`answer-option cursor-pointer focus-within:outline focus-within:outline-gold ${
                    answer === id ? "answer-option-active" : ""
                  }`}
                >
                  <input type="radio" name="solo-answer" value={id} checked={answer === id}
                    onChange={() => setAnswer(id)} className="accent-gold" />
                  <span className="whitespace-pre-wrap break-words text-sm">{id.toUpperCase()}. {label}</span>
                </label>
              ))}
            </div>
          ) : question.type === "code-output" ? (
            <textarea className="field font-mono" aria-label={answerLabel} rows={3}
              value={answer} onChange={(event) => setAnswer(event.target.value)} maxLength={4096}
              autoCapitalize="off" spellCheck={false} />
          ) : (
            <input className="field font-mono" aria-label={answerLabel} value={answer}
              onChange={(event) => setAnswer(event.target.value)} maxLength={4096}
              inputMode={question.type === "numeric" ? "decimal" : undefined}
              autoCapitalize="off" spellCheck={false} />
          )}
        </fieldset>
        <button className="button button-primary mt-4" type="submit" disabled={busy || !answer.trim()}>
          <Check size={16} aria-hidden="true" /> Check answer
        </button>
      </form>
    </article>
  );
};

const formatAnswer = (question: PublicQuestion, answer: PublicAnswer) => {
  if (Array.isArray(answer)) return answer.join(question.type === "code-output" ? "\n" : " or ");
  if (question.type === "multiple-choice") return question.options?.find(({ id }) => id === answer)?.label ?? String(answer);
  return String(answer);
};

const Reveal = ({ question, result, busy, final, next }: {
  question: RevealedQuestion;
  result: SoloResult;
  busy: boolean;
  final: boolean;
  next: () => void;
}) => (
  <article className="panel p-4 sm:p-7">
    <h1 className="display text-3xl">{result.correct ? "Correct" : "Not quite"}</h1>
    <dl className="mt-4 grid gap-3 sm:grid-cols-2">
      <div className="min-w-0 rounded border border-line bg-ink p-3">
        <dt className="field-label">Your answer</dt>
        <dd className="mt-2 whitespace-pre-wrap break-words font-mono text-sm">{formatAnswer(question, result.answer)}</dd>
      </div>
      <div className="min-w-0 rounded border border-line bg-ink p-3">
        <dt className="field-label">Expected answer</dt>
        <dd className="mt-2 whitespace-pre-wrap break-words font-mono text-sm">{formatAnswer(question, question.answer)}</dd>
      </div>
    </dl>
    <h2 className="mt-5 font-mono text-sm font-bold">Worked solution</h2>
    <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted">{question.explanation}</p>
    <p className="mt-3 text-sm text-muted">Assumptions: {question.assumptions.join(" ")}</p>
    <p className="mt-3 text-sm text-muted">
      {/^https?:\/\//i.test(question.provenance.source) ? (
        <a className="text-gold underline" href={question.provenance.source} target="_blank" rel="noreferrer">
          Source
        </a>
      ) : question.provenance.source}: {question.provenance.note}
    </p>
    <details className="mt-4 text-sm">
      <summary className="cursor-pointer text-muted">Review question</summary>
      <div className="mt-2"><QuestionBody question={question} inReveal /></div>
    </details>
    <button className="button button-primary mt-5" disabled={busy} onClick={next}>
      {final ? "Finish practice" : "Next question"} <ArrowRight size={16} aria-hidden="true" />
    </button>
  </article>
);
