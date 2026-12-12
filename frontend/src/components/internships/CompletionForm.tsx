import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { completionProblems, parseLines } from "@/lib/internships";
import type { CompletionInput, CompletionRecord } from "@/lib/internships";

const fieldCls =
  "mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-ring/30";

/**
 * Completion record for a placement that ended as completed (Sprint 10, M3). Used by the supervisor and by staff.
 * It holds what the intern learned and built, and which of the supervisor's feedback may appear in the letter.
 * Scores and staff-only remarks never reach the letter; only entries already shared with the intern can be picked.
 */
export function CompletionForm({
  feedback,
  completion,
  save,
}: {
  feedback: { at: string; text: string; visibleToIntern: boolean }[];
  completion: CompletionRecord | null;
  save: (input: CompletionInput) => Promise<boolean>;
}) {
  const [outcomes, setOutcomes] = useState((completion?.learningOutcomes ?? []).join("\n"));
  const [links, setLinks] = useState((completion?.projectLinks ?? []).join("\n"));
  const [picked, setPicked] = useState<string[]>(completion?.letterFeedbackAt ?? []);
  const [shareable, setShareable] = useState(completion?.letterShareable ?? false);
  const [busy, setBusy] = useState(false);
  const shareableFeedback = feedback.filter((f) => f.visibleToIntern);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const o = parseLines(outcomes);
    const l = parseLines(links);
    const problems = completionProblems({ outcomes: o, links: l });
    if (problems.length > 0) {
      toast.error(problems[0] ?? "Check the form.");
      return;
    }
    setBusy(true);
    const ok = await save({
      learningOutcomes: o,
      projectLinks: l,
      letterFeedbackAt: picked,
      letterShareable: shareable,
    });
    setBusy(false);
    toast[ok ? "success" : "error"](
      ok ? "Completion record saved." : "We could not save the record.",
    );
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="mt-4 space-y-3 border-t border-border pt-4">
      <h3 className="text-sm font-semibold">Completion record and letter</h3>
      <label className="block text-sm font-medium">
        What the intern learned or did (one per line)
        <textarea
          className={`${fieldCls} min-h-24`}
          value={outcomes}
          maxLength={1800}
          onChange={(e) => setOutcomes(e.target.value)}
        />
      </label>
      <label className="block text-sm font-medium">
        Links to project work (one per line, https only, optional)
        <textarea
          className={`${fieldCls} min-h-16`}
          value={links}
          maxLength={1600}
          onChange={(e) => setLinks(e.target.value)}
        />
      </label>
      {shareableFeedback.length > 0 ? (
        <fieldset className="space-y-1 text-sm">
          <legend className="font-medium">Feedback to quote in the letter</legend>
          {shareableFeedback.map((f) => (
            <label key={f.at} className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-1"
                checked={picked.includes(f.at)}
                onChange={(e) =>
                  setPicked((p) => (e.target.checked ? [...p, f.at] : p.filter((x) => x !== f.at)))
                }
              />
              <span>{f.text}</span>
            </label>
          ))}
          <p className="text-xs text-muted-foreground">
            Only feedback already shared with the intern can be quoted. Ratings are never included.
          </p>
        </fieldset>
      ) : null}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={shareable}
          onChange={(e) => setShareable(e.target.checked)}
        />
        The intern may download their completion letter
      </label>
      <Button type="submit" disabled={busy}>
        {completion ? "Update record" : "Save record"}
      </Button>
    </form>
  );
}
