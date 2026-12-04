import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, inputCls, selectCls } from "@/components/admin/ui";
import { nextQuestionId } from "@/lib/internships";
import type { QuestionDraft } from "@/lib/internships";

const MAX_QUESTIONS = 5;

export function QuestionEditor({
  questions,
  onChange,
}: {
  questions: QuestionDraft[];
  onChange: (next: QuestionDraft[]) => void;
}) {
  const update = (id: string, patch: Partial<QuestionDraft>) =>
    onChange(questions.map((q) => (q.id === id ? { ...q, ...patch } : q)));

  return (
    <fieldset className="sm:col-span-2">
      <legend className="text-sm font-medium">Questions for applicants (optional)</legend>
      <p className="text-xs text-muted-foreground">
        Up to {MAX_QUESTIONS}. Applicants see them before they apply. Do not ask for sensitive
        personal information.
      </p>
      <div className="mt-2 space-y-3">
        {questions.map((q, i) => (
          <div key={q.id} className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-2">
            <Field label={`Question ${String(i + 1)}`} className="sm:col-span-2">
              <input
                className={inputCls}
                value={q.label}
                maxLength={200}
                onChange={(e) => update(q.id, { label: e.target.value })}
              />
            </Field>
            <Field label="Answer type">
              <select
                className={selectCls}
                value={q.kind}
                onChange={(e) => update(q.id, { kind: e.target.value as QuestionDraft["kind"] })}
              >
                <option value="text">Short text</option>
                <option value="yes_no">Yes or no</option>
                <option value="choice">Pick one</option>
              </select>
            </Field>
            <div className="flex items-end justify-between gap-3">
              <label className="flex items-center gap-2 pb-2 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={q.required}
                  onChange={(e) => update(q.id, { required: e.target.checked })}
                />
                Required
              </label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onChange(questions.filter((x) => x.id !== q.id))}
              >
                <Trash2 aria-hidden /> Remove<span className="sr-only"> question {i + 1}</span>
              </Button>
            </div>
            {q.kind === "choice" && (
              <Field label="Choices" hint="2 to 6, one per line." className="sm:col-span-2">
                <textarea
                  className={`${inputCls} min-h-20`}
                  value={q.options}
                  onChange={(e) => update(q.id, { options: e.target.value })}
                />
              </Field>
            )}
          </div>
        ))}
      </div>
      {questions.length < MAX_QUESTIONS && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="mt-2"
          onClick={() =>
            onChange([
              ...questions,
              {
                id: nextQuestionId(questions),
                label: "",
                kind: "text",
                required: false,
                options: "",
              },
            ])
          }
        >
          <Plus aria-hidden /> Add a question
        </Button>
      )}
    </fieldset>
  );
}
