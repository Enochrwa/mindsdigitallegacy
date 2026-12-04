import type { ScreeningQuestion } from "@/lib/internships";

const cls =
  "mt-1 w-full rounded-md border border-input bg-background px-3 py-2.5 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-ring/30";

/** The questions this posting asks, each rendered by its kind. */
export function ScreeningFields({
  questions,
  answers,
  onChange,
}: {
  questions: readonly ScreeningQuestion[];
  answers: Record<string, string>;
  onChange: (id: string, value: string) => void;
}) {
  return (
    <>
      {questions.map((q) => {
        const label = `${q.label}${q.required ? " *" : " (optional)"}`;
        if (q.kind === "text") {
          return (
            <label key={q.id} className="block text-sm font-medium">
              {label}
              <textarea
                className={`${cls} min-h-20`}
                value={answers[q.id] ?? ""}
                maxLength={500}
                onChange={(e) => onChange(q.id, e.target.value)}
              />
            </label>
          );
        }
        const options =
          q.kind === "yes_no"
            ? [
                { value: "yes", text: "Yes" },
                { value: "no", text: "No" },
              ]
            : (q.options ?? []).map((o) => ({ value: o, text: o }));
        return (
          <fieldset key={q.id} className="text-sm">
            <legend className="font-medium">{label}</legend>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
              {options.map((o) => (
                <label key={o.value} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={`q-${q.id}`}
                    className="h-4 w-4"
                    checked={answers[q.id] === o.value}
                    onChange={() => onChange(q.id, o.value)}
                  />
                  {o.text}
                </label>
              ))}
            </div>
          </fieldset>
        );
      })}
    </>
  );
}
