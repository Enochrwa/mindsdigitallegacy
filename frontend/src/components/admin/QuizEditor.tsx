import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { newOption, newQuestion } from "@/lib/admin";
import type { QuizDraft, QuizQuestionDraft } from "@/lib/admin";
import { Field, inputCls } from "./ui";

/**
 * Quiz authoring. Each question has a prompt, two or more options, the correct ones ticked, and an optional
 * explanation that learners see only after they pass or use their last attempt. Ticking one option makes a
 * single-choice question; ticking several makes "select all that apply".
 */
export function QuizEditor({
  value,
  onChange,
}: {
  value: QuizDraft;
  onChange: (next: QuizDraft) => void;
}) {
  const setQuestion = (i: number, q: QuizQuestionDraft) =>
    onChange({ ...value, questions: value.questions.map((x, j) => (j === i ? q : x)) });

  return (
    <fieldset className="space-y-4 rounded-xl border border-border p-4">
      <legend className="px-1 text-sm font-medium">Quiz questions</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Pass mark (%)" hint="Share of questions that must be fully correct.">
          <input
            className={inputCls}
            type="number"
            min={1}
            max={100}
            value={value.passMarkPercent}
            onChange={(e) => onChange({ ...value, passMarkPercent: Number(e.target.value) })}
          />
        </Field>
        <Field label="Attempts allowed" hint="From 1 to 10.">
          <input
            className={inputCls}
            type="number"
            min={1}
            max={10}
            value={value.maxAttempts}
            onChange={(e) => onChange({ ...value, maxAttempts: Number(e.target.value) })}
          />
        </Field>
      </div>

      {value.questions.map((q, i) => (
        <div key={q.id} className="space-y-3 rounded-lg bg-muted/40 p-3">
          <div className="flex items-start gap-2">
            <Field label={`Question ${String(i + 1)}`}>
              <input
                className={inputCls}
                maxLength={400}
                value={q.prompt}
                onChange={(e) => setQuestion(i, { ...q, prompt: e.target.value })}
              />
            </Field>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={`Remove question ${String(i + 1)}`}
              onClick={() =>
                onChange({ ...value, questions: value.questions.filter((_, j) => j !== i) })
              }
            >
              <Trash2 aria-hidden />
            </Button>
          </div>
          {q.options.map((o, k) => (
            <div key={o.id} className="flex items-center gap-2">
              <input
                type="checkbox"
                aria-label={`Option ${String(k + 1)} of question ${String(i + 1)} is correct`}
                checked={q.correctOptionIds.includes(o.id)}
                onChange={(e) =>
                  setQuestion(i, {
                    ...q,
                    correctOptionIds: e.target.checked
                      ? [...q.correctOptionIds, o.id]
                      : q.correctOptionIds.filter((c) => c !== o.id),
                  })
                }
              />
              <input
                aria-label={`Option ${String(k + 1)} text, question ${String(i + 1)}`}
                className={inputCls}
                maxLength={240}
                value={o.text}
                onChange={(e) =>
                  setQuestion(i, {
                    ...q,
                    options: q.options.map((x) =>
                      x.id === o.id ? { ...x, text: e.target.value } : x,
                    ),
                  })
                }
              />
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={`Remove option ${String(k + 1)} of question ${String(i + 1)}`}
                disabled={q.options.length <= 2}
                onClick={() =>
                  setQuestion(i, {
                    ...q,
                    options: q.options.filter((x) => x.id !== o.id),
                    correctOptionIds: q.correctOptionIds.filter((c) => c !== o.id),
                  })
                }
              >
                <Trash2 aria-hidden />
              </Button>
            </div>
          ))}
          {q.options.length < 8 ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setQuestion(i, { ...q, options: [...q.options, newOption(q)] })}
            >
              <Plus aria-hidden /> Add option
            </Button>
          ) : null}
          <Field label="Explanation (shown after a pass or the last attempt)">
            <input
              className={inputCls}
              maxLength={600}
              value={q.explanation ?? ""}
              onChange={(e) => setQuestion(i, { ...q, explanation: e.target.value })}
            />
          </Field>
        </div>
      ))}
      {value.questions.length < 40 ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() =>
            onChange({ ...value, questions: [...value.questions, newQuestion(value.questions)] })
          }
        >
          <Plus aria-hidden /> Add question
        </Button>
      ) : null}
    </fieldset>
  );
}
