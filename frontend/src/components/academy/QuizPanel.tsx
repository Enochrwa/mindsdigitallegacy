import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, CircleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { academyApi, newAttemptKey } from "@/lib/academy";
import type { LearnerQuiz, QuizState } from "@/lib/academy";
import { toggleAnswer, unanswered } from "@/lib/assess";
import { failureText } from "@/components/auth/helpers";

type Answers = Record<string, string[]>;

/**
 * A quiz the server grades (ADR-0012). The browser never holds the answers: it sends the chosen options with a fresh
 * key and shows the verdict. Correct answers and explanations appear only once the server sends them, after a pass
 * or the last attempt.
 */
export function QuizPanel({
  slug,
  lessonSlug,
  quiz,
  state,
}: {
  slug: string;
  lessonSlug: string;
  quiz: LearnerQuiz;
  state: QuizState;
}) {
  const client = useQueryClient();
  const [answers, setAnswers] = useState<Answers>({});
  // One key per press of Submit, kept while a request is in flight so a retry is recognised as the same attempt.
  const [key, setKey] = useState(newAttemptKey);
  const submit = useMutation({
    mutationFn: async () => {
      const r = await academyApi.submitQuiz(slug, lessonSlug, { idempotencyKey: key, answers });
      if (!r.ok) throw new Error(r.reason === "rejected" ? r.code : r.reason);
      return r.data;
    },
    onSuccess: async (data) => {
      setKey(newAttemptKey());
      setAnswers({});
      await client.invalidateQueries({ queryKey: ["lesson", slug, lessonSlug] });
      await client.invalidateQueries({ queryKey: ["enrolment", slug] });
      await client.invalidateQueries({ queryKey: ["learning"] });
      return data;
    },
  });

  const missing = unanswered(quiz, answers);
  const locked = state.passed || state.attemptsLeft === 0;
  const review = new Map((state.review ?? []).map((r) => [r.questionId, r]));
  const wrong = new Set(state.last?.incorrectQuestionIds ?? []);

  return (
    <section aria-labelledby="quiz-h" className="mt-8 rounded-xl border border-border p-5">
      <h2 id="quiz-h" className="text-lg font-bold text-primary">
        Quiz
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Pass mark {quiz.passMarkPercent}%. Attempts used: {state.attemptsUsed} of {quiz.maxAttempts}
        .
      </p>

      {state.passed ? (
        <p
          role="status"
          className="mt-4 flex items-center gap-2 rounded-lg bg-accent/15 p-3 text-sm font-medium"
        >
          <CheckCircle2 className="h-5 w-5 text-accent" aria-hidden /> You passed with{" "}
          {state.bestScorePercent}%.
        </p>
      ) : state.last ? (
        <p role="status" className="mt-4 flex items-center gap-2 rounded-lg bg-muted p-3 text-sm">
          <CircleAlert className="h-5 w-5" aria-hidden /> Your last score was{" "}
          {state.last.scorePercent}
          %.{" "}
          {state.attemptsLeft > 0
            ? `Review the marked questions and try again. ${String(state.attemptsLeft)} attempt${state.attemptsLeft === 1 ? "" : "s"} left.`
            : "You have used every attempt. The answers are shown below."}
        </p>
      ) : null}

      <ol className="mt-4 space-y-6">
        {quiz.questions.map((q, i) => {
          const chosen = answers[q.id] ?? [];
          const shown = review.get(q.id);
          return (
            <li key={q.id}>
              <fieldset>
                <legend className="font-medium">
                  {i + 1}. {q.prompt}{" "}
                  {q.multiple ? (
                    <span className="text-xs font-normal text-muted-foreground">
                      (select all that apply)
                    </span>
                  ) : null}
                </legend>
                {!locked && wrong.has(q.id) && state.last ? (
                  <p className="mt-1 text-xs font-medium text-destructive">Check this one again.</p>
                ) : null}
                <div className="mt-2 space-y-2">
                  {q.options.map((o) => {
                    const correct = shown?.correctOptionIds.includes(o.id) ?? false;
                    return (
                      <label
                        key={o.id}
                        className={`flex items-start gap-2 rounded-lg border p-2 text-sm ${
                          shown && correct ? "border-accent bg-accent/10" : "border-border"
                        }`}
                      >
                        <input
                          className="mt-1"
                          type={q.multiple ? "checkbox" : "radio"}
                          name={q.id}
                          value={o.id}
                          disabled={locked}
                          checked={chosen.includes(o.id)}
                          onChange={() =>
                            setAnswers({
                              ...answers,
                              [q.id]: toggleAnswer(q.multiple, chosen, o.id),
                            })
                          }
                        />
                        <span>
                          {o.text}
                          {shown && correct ? (
                            <span className="ml-2 text-xs font-semibold text-accent">
                              Correct answer
                            </span>
                          ) : null}
                        </span>
                      </label>
                    );
                  })}
                </div>
                {shown?.explanation ? (
                  <p className="mt-2 text-sm text-muted-foreground">{shown.explanation}</p>
                ) : null}
              </fieldset>
            </li>
          );
        })}
      </ol>

      {!locked ? (
        <div className="mt-6">
          <Button
            variant="gold"
            disabled={submit.isPending || missing.length > 0}
            onClick={() => submit.mutate()}
          >
            {submit.isPending ? "Checking…" : "Submit answers"}
          </Button>
          {missing.length > 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Answer every question to submit ({missing.length} left).
            </p>
          ) : null}
        </div>
      ) : null}
      {submit.isError ? (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {failureText(submit.error.message)}
        </p>
      ) : null}
    </section>
  );
}
