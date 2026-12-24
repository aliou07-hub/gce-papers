"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Confetti } from "@/components/space/Confetti";
import { CountUp } from "@/components/space/CountUp";
import { Mola } from "@/components/space/Mola";
import { ACADEMY_CONFIG } from "@/lib/academy/config";
import { ButtonLink } from "@/components/ui/ButtonLink";
import { LEVEL_LABEL } from "@/lib/level";
import { StartSessionButton } from "./StartSessionButton";
import type { SessionView } from "@/lib/academy/sessionService";
import type { AnswerFeedback } from "@/lib/academy/submitAnswer";

type Feedback = SessionView["answered"][string];
type Result = NonNullable<SessionView["result"]>;

const MUTE_KEY = "academy-muted";
const muteListeners = new Set<() => void>();
const muteStore = {
  subscribe(cb: () => void) {
    muteListeners.add(cb);
    return () => muteListeners.delete(cb);
  },
  get: () => localStorage.getItem(MUTE_KEY) === "1",
  set(value: boolean) {
    localStorage.setItem(MUTE_KEY, value ? "1" : "0");
    muteListeners.forEach((cb) => cb());
  },
};

/** Two short tones made in the browser (no audio files to download). */
function playTone(correct: boolean) {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const notes = correct ? [660, 880] : [300, 220];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      osc.type = "sine";
      const start = ctx.currentTime + i * 0.12;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.2);
    });
    setTimeout(() => ctx.close(), 600);
  } catch {
    // Sound is optional.
  }
}

/** On a bad network, offer to try again instead of waiting for ever. Safe: an answer counts once. */
const REQUEST_TIMEOUT_MS = 20_000;

export function SessionPlayer({ view }: { view: SessionView }) {
  const total = view.questions.length;
  const [answered, setAnswered] = useState<Record<string, Feedback>>(view.answered);
  // Resume at the first unanswered question.
  const firstOpen = view.questions.findIndex((q) => !view.answered[q.id]);
  const [index, setIndex] = useState(firstOpen === -1 ? Math.max(0, total - 1) : firstOpen);
  const [selected, setSelected] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(view.result);
  const [finishing, setFinishing] = useState(false);
  // Sound preference is remembered on the device.
  const muted = useSyncExternalStore(muteStore.subscribe, muteStore.get, () => false);

  const question = view.questions[index];
  const feedback = question ? answered[question.id] : undefined;
  const doneCount = useMemo(() => view.questions.filter((q) => answered[q.id]).length, [answered, view.questions]);

  function toggleMute() {
    muteStore.set(!muted);
  }

  async function submit(answer: { kind: "option"; optionId: string } | { kind: "numeric"; value: string } | { kind: "self_check" }) {
    if (!question || sending) return;
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`/api/academy/sessions/${view.id}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId: question.id, answer }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const data = await res.json();
      if (res.status === 409 && /already answered/i.test(data.error ?? "")) {
        // Answered from another tab: reload the real state.
        window.location.reload();
        return;
      }
      if (!res.ok) {
        setError(data.error ?? "Something went wrong");
        return;
      }
      const fb = data as AnswerFeedback;
      setAnswered((a) => ({
        ...a,
        [question.id]: {
          ...fb,
          selectedOptionId: answer.kind === "option" ? answer.optionId : null,
          numericAnswer: answer.kind === "numeric" ? Number(answer.value.replace(",", ".")) : null,
        },
      }));
      if (!muted && fb.correct !== null) playTone(fb.correct);
    } catch {
      setError("No connection. Check your internet and try again.");
    } finally {
      setSending(false);
    }
  }

  async function finish() {
    setFinishing(true);
    setError(null);
    try {
      const res = await fetch(`/api/academy/sessions/${view.id}/complete`, {
        method: "POST",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not finish the session");
        return;
      }
      setResult(data as Result);
    } catch {
      setError("No connection. Check your internet and try again.");
    } finally {
      setFinishing(false);
    }
  }

  function next() {
    setSelected(null);
    setTyped("");
    setError(null);
    if (index < total - 1) setIndex(index + 1);
    else finish();
  }

  if (result) return <ResultScreen view={view} result={result} />;

  if (!question) {
    return (
      <Shell view={view} progress={0} muted={muted} onToggleMute={toggleMute}>
        <p className="mt-10 text-center text-ink-dim">This session has no questions available.</p>
        <Link href="/academy" className="mt-6 block text-center font-semibold text-accent-b">
          Back to Academy
        </Link>
      </Shell>
    );
  }

  const progress = Math.round((doneCount / total) * 100);

  return (
    <Shell view={view} progress={progress} muted={muted} onToggleMute={toggleMute}>
      <p className="mt-5 text-xs font-semibold uppercase tracking-wide text-ink-faint">
        Question {index + 1} of {total}
        {view.mode === "review_mistakes" && " · Retry mistakes"}
      </p>
      <h1 key={question.id} className="slide-in mt-2 whitespace-pre-line text-lg font-semibold leading-snug text-ink">{question.text}</h1>

      {/* Answer area */}
      <div key={`answers-${question.id}`} className="slide-in mt-5 flex flex-col gap-2.5">
        {(question.type === "mcq_single" || question.type === "true_false") &&
          question.options.map((o) => {
            const isPicked = (feedback?.selectedOptionId ?? selected) === o.id;
            const isRight = feedback?.correctOptionId === o.id;
            let style = "border-glass-border bg-white text-ink";
            if (!feedback && isPicked) style = "border-accent-b bg-accent-b/10 text-ink";
            if (feedback && isRight) style = "pop border-accent-o bg-accent-o/10 text-ink";
            if (feedback && isPicked && !isRight) style = "shake border-danger bg-danger/10 text-ink";
            return (
              <button
                key={o.id}
                type="button"
                disabled={!!feedback || sending}
                onClick={() => setSelected(o.id)}
                className={`flex min-h-[52px] items-center gap-3 rounded-2xl border-2 px-4 py-3 text-left text-[15px] transition-colors ${style}`}
              >
                {question.type === "mcq_single" && (
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-glass-border text-sm font-bold text-ink-dim">
                    {o.label}
                  </span>
                )}
                <span className="flex-1">{o.text}</span>
                {feedback && isRight && (
                  <span className="text-xl font-bold text-accent-o" aria-label="Right answer">
                    ✓
                  </span>
                )}
                {feedback && isPicked && !isRight && (
                  <span className="text-xl font-bold text-danger" aria-label="Your answer, wrong">
                    ✗
                  </span>
                )}
              </button>
            );
          })}

        {question.type === "numeric_input" && (
          <label className="flex items-center gap-2">
            <input
              inputMode="decimal"
              autoComplete="off"
              value={feedback ? String(feedback.numericAnswer ?? "") : typed}
              disabled={!!feedback || sending}
              onChange={(e) => setTyped(e.target.value)}
              placeholder="Your answer"
              className="min-h-[52px] w-full rounded-2xl border-2 border-glass-border bg-white px-4 text-lg text-ink outline-none focus:border-accent-b"
            />
            {question.unit && <span className="shrink-0 text-ink-dim">{question.unit}</span>}
          </label>
        )}

        {question.type === "written" && !feedback && (
          <p className="rounded-2xl bg-bg-mid p-4 text-sm leading-relaxed text-ink-dim">
            Write your answer on paper first. Then check it against the official solution.
          </p>
        )}
      </div>

      {error && <p className="mt-4 text-sm text-danger">{error}</p>}

      {/* Feedback panel */}
      {feedback && <FeedbackPanel feedback={feedback} />}

      <div className="sticky bottom-0 -mx-5 mt-6 border-t border-glass-border bg-white/95 px-5 py-4 backdrop-blur">
        {!feedback ? (
          question.type === "written" ? (
            <Button className="w-full py-3.5 text-base" onClick={() => submit({ kind: "self_check" })} disabled={sending}>
              {sending ? "Loading…" : "Show the solution"}
            </Button>
          ) : question.type === "numeric_input" ? (
            <Button
              className="w-full py-3.5 text-base"
              disabled={sending || typed.trim() === ""}
              onClick={() => submit({ kind: "numeric", value: typed })}
            >
              {sending ? "Checking…" : "Check"}
            </Button>
          ) : (
            <Button
              className="w-full py-3.5 text-base"
              disabled={sending || !selected}
              onClick={() => selected && submit({ kind: "option", optionId: selected })}
            >
              {sending ? "Checking…" : selected ? "Check" : "Tap an answer"}
            </Button>
          )
        ) : (
          <Button
            variant={feedback.correct === false ? "ghost" : "primary"}
            className="w-full py-3.5 text-base"
            onClick={next}
            disabled={finishing}
          >
            {finishing ? "Saving…" : index < total - 1 ? "Continue" : "See my results"}
          </Button>
        )}
      </div>
    </Shell>
  );
}

function Shell({
  view,
  progress,
  muted,
  onToggleMute,
  children,
}: {
  view: SessionView;
  progress: number;
  muted: boolean;
  onToggleMute: () => void;
  children: React.ReactNode;
}) {
  return (
    <main className="flex min-h-dvh flex-col bg-white px-5 pt-4">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col">
        <div className="flex items-center gap-3">
          <Link
            href={`/academy/subjects/${view.subjectId}`}
            aria-label="Leave the session"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xl text-ink-faint"
          >
            ×
          </Link>
          <div
            className="h-3 flex-1 overflow-hidden rounded-full bg-bg-mid"
            role="progressbar"
            aria-valuenow={progress}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div className="h-full rounded-full bg-accent-o transition-[width] duration-500" style={{ width: `${progress}%` }} />
          </div>
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? "Turn sound on" : "Turn sound off"}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-lg"
          >
            {muted ? "🔇" : "🔊"}
          </button>
        </div>
        {view.isPreview && (
          <p className="mt-3 rounded-xl bg-accent-b/10 px-3 py-2 text-xs font-semibold text-accent-b">
            Admin preview — draft questions, not visible to students
          </p>
        )}
        <div className="flex flex-1 flex-col">{children}</div>
      </div>
    </main>
  );
}

function FeedbackPanel({ feedback }: { feedback: Feedback }) {
  const selfCheck = feedback.correct === null;
  const tone = selfCheck
    ? "border-accent-b/30 bg-accent-b/5"
    : feedback.correct
      ? "border-accent-o/40 bg-accent-o/10"
      : "border-danger/30 bg-danger/5";
  return (
    <div className={`slide-in relative mt-5 rounded-2xl border-2 p-4 pr-20 ${tone}`} role="status">
      {!selfCheck && (
        <Mola size={58} mood={feedback.correct ? "cheer" : "sad"} className="absolute right-3 top-2" />
      )}
      <p className={`text-lg font-bold ${selfCheck ? "text-accent-b" : feedback.correct ? "text-accent-o" : "text-danger"}`}>
        {selfCheck ? "Official solution" : feedback.correct ? "Correct!" : "Not quite. Look at the green answer."}
      </p>
      {!selfCheck && !feedback.correct && feedback.correctValue !== null && (
        <p className="mt-1 text-sm text-ink">
          Correct answer: <strong>{feedback.correctValue}</strong> {feedback.unit ?? ""}
        </p>
      )}
      {feedback.officialSolution && (
        <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink">{feedback.officialSolution}</p>
      )}
      {feedback.explanation && (
        <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-dim">{feedback.explanation}</p>
      )}
      {selfCheck && <p className="mt-2 text-xs text-ink-faint">Compare with what you wrote. This question is not scored.</p>}
    </div>
  );
}

function ResultScreen({ view, result }: { view: SessionView; result: Result }) {
  const pct = result.graded > 0 ? Math.round((result.correct / result.graded) * 100) : 0;
  const message = pct === 100 ? "Perfect score!" : pct >= 70 ? "Great work!" : pct >= 40 ? "Good effort, keep going!" : "Every mistake is a lesson.";
  return (
    <main className="flex min-h-dvh flex-col bg-white px-5 pb-10 pt-8">
      {(pct >= 70 || result.progress?.report) && <Confetti />}
      <div className="stagger mx-auto w-full max-w-md text-center">
        <Mola size={120} mood={pct >= 40 ? "cheer" : "happy"} className="mx-auto" />
        <p className="text-sm font-semibold uppercase tracking-wide text-ink-faint">{view.subjectName}</p>
        <h1 className="mt-2 text-3xl font-bold text-ink">{message}</h1>

        <div className="mt-8 grid grid-cols-3 gap-3">
          <Stat label="Score" value={result.graded > 0 ? <><CountUp to={result.correct} delay={300} />/{result.graded}</> : "—"} />
          <Stat label="Points" value={<>+<CountUp to={result.xp} delay={500} /></>} />
          <Stat label="Days in a row" value={`🔥 ${result.streak}`} />
        </div>
        {result.newStreakDay && (
          <p className="mt-4 text-sm font-semibold text-accent-a-soft">Today is done: {result.streak} {result.streak === 1 ? "day" : "days"} in a row!</p>
        )}
        {result.selfChecked > 0 && (
          <p className="mt-3 text-xs text-ink-faint">
            {result.selfChecked} long question{result.selfChecked > 1 ? "s" : ""} self-checked (not scored).
          </p>
        )}

        {result.progress && !view.isFree && <SeriesTrail progress={result.progress} />}

        <div className="mt-6 flex flex-col gap-3">
          {result.progress?.report && (
            <Link
              href={`/academy/subjects/${view.subjectId}/report/${result.progress.report}`}
              className="nudge flex items-center justify-center rounded-2xl bg-accent-o py-4 text-lg font-bold text-white"
            >
              🏆 See my {ACADEMY_CONFIG.session.reportEvery}-question result
            </Link>
          )}
          {view.isFree && <AfterFreeQuiz level={view.level} left={view.freeLeft} />}
          {!view.isFree && <StartSessionButton
            subjectId={view.subjectId}
            level={view.level}
            label={`Next ${ACADEMY_CONFIG.session.size} questions`}
            className="w-full py-3.5 text-base"
          />}
          {!view.isFree && result.mistakes.length > 0 && (
            <StartSessionButton
              subjectId={view.subjectId}
              level={view.level}
              retryFromSessionId={view.id}
              label={`Retry my ${result.mistakes.length} mistake${result.mistakes.length > 1 ? "s" : ""}`}
              variant="ghost"
              className="w-full py-3.5 text-base"
            />
          )}
          <Link href="/space" className="mt-2 py-2 text-base font-semibold text-accent-b">
            Back to my space
          </Link>
        </div>
      </div>
    </main>
  );
}

/** After a free quiz: how many are left, or the plans when there are none. */
function AfterFreeQuiz({ level, left }: { level: SessionView["level"]; left: number }) {
  return (
    <div className="rounded-3xl border-2 border-accent-a/30 bg-accent-a/5 p-5">
      <p className="text-lg font-bold text-ink">
        {left > 0 ? `🎁 ${left} free ${left === 1 ? "quiz" : "quizzes"} left` : "Your free quizzes are finished"}
      </p>
      <p className="mt-1 text-sm leading-relaxed text-ink-dim">
        {left > 0
          ? "Choose the same subject or another one."
          : `Subscribe to open every ${LEVEL_LABEL[level]} subject, from ${ACADEMY_CONFIG.plans.month1.priceFcfa[level].toLocaleString("en-US")} FCFA a month.`}
      </p>
      <ButtonLink href={left > 0 ? "/academy" : `/academy/subscribe?level=${level}`} tint={left > 0 ? "green" : "orange"} className="mt-4 w-full py-3.5 text-base">
        {left > 0 ? "Choose a subject" : "See the plans"}
      </ButtonLink>
    </div>
  );
}

/** Five steps to the 50-question result, and how much of the subject is done. */
function SeriesTrail({ progress }: { progress: NonNullable<Result["progress"]> }) {
  const { size, reportEvery } = ACADEMY_CONFIG.session;
  const steps = reportEvery / size;
  const filled = progress.report ? steps : Math.floor(progress.answeredInBlock / size);
  return (
    <div className="mt-6 rounded-2xl bg-bg-mid p-4">
      <p className="text-sm font-semibold text-ink">
        {progress.report
          ? `${reportEvery} questions done!`
          : `${reportEvery - progress.answeredInBlock} more to your ${reportEvery}-question result`}
      </p>
      <div className="mt-3 flex items-center gap-2" aria-hidden="true">
        {Array.from({ length: steps }, (_, i) => (
          <span key={i} className={`h-3 flex-1 rounded-full ${i < filled ? "grow-bar bg-accent-o" : "bg-white"}`} />
        ))}
        <span className="text-xl">🏆</span>
      </div>
      <p className="mt-2 text-xs text-ink-dim">
        {progress.done} of {progress.total} questions of this subject done
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-glass-border bg-white p-3">
      <p className="text-xl font-bold text-ink">{value}</p>
      <p className="mt-0.5 text-xs text-ink-dim">{label}</p>
    </div>
  );
}
