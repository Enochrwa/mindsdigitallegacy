import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { AuthShell, Field, Notice } from "@/components/auth/AuthShell";
import { authHead, failureText, inputClass } from "@/components/auth/helpers";
import { previewReview, submitReview } from "@/lib/delivery";

export const Route = createFileRoute("/review/$token")({
  head: authHead("How did we do?"),
  component: ReviewPage,
});

const LABELS = ["Poor", "Fair", "Good", "Very good", "Excellent"];

function ReviewPage() {
  const { token } = Route.useParams();
  const preview = useQuery({
    queryKey: ["review-link", token],
    retry: false,
    staleTime: Infinity,
    queryFn: async () => {
      const r = await previewReview(token);
      if (!r.ok) throw new Error(r.reason);
      return r.data;
    },
  });
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [recommend, setRecommend] = useState<"" | "yes" | "no">("");
  const [state, setState] = useState<"idle" | "busy" | "done" | "gone" | "error">("idle");
  const [problem, setProblem] = useState("");

  if (preview.isPending)
    return (
      <AuthShell eyebrow="Feedback" title="How did we do?">
        <p className="text-sm text-muted-foreground" role="status">
          Loading…
        </p>
      </AuthShell>
    );
  if (preview.isError || state === "gone")
    return (
      <AuthShell eyebrow="Feedback" title="This link is no longer valid">
        <p className="text-sm text-muted-foreground">
          It may already have been used, or it has expired. If you would still like to tell us how
          the work went, please write to us from the contact page.
        </p>
      </AuthShell>
    );
  if (state === "done")
    return (
      <AuthShell eyebrow="Feedback" title="Thank you">
        <p className="text-sm text-muted-foreground">
          We have your answer. It helps us do better on the next project.
        </p>
      </AuthShell>
    );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rating === 0) {
      setProblem("Please choose a rating from 1 to 5.");
      return;
    }
    setState("busy");
    setProblem("");
    const body: { rating: number; comment?: string; wouldRecommend?: boolean } = { rating };
    if (comment.trim() !== "") body.comment = comment.trim();
    if (recommend !== "") body.wouldRecommend = recommend === "yes";
    const r = await submitReview(token, body);
    if (r.ok) setState("done");
    else if (r.ok === false && r.reason === "rejected" && r.status === 404) setState("gone");
    else {
      setState("error");
      setProblem(failureText(r.reason));
    }
  };

  return (
    <AuthShell
      eyebrow="Feedback"
      title="How did we do?"
      text={`Our work on “${preview.data.projectTitle}” has been handed over. It takes about a minute, and the link works once.`}
    >
      <form onSubmit={(e) => void submit(e)} className="space-y-5" noValidate>
        <fieldset>
          <legend className="text-sm font-medium">
            Overall, how happy are you with the result?
          </legend>
          <div
            className="mt-2 flex flex-wrap gap-2"
            role="radiogroup"
            aria-label="Rating from 1 to 5"
          >
            {LABELS.map((label, i) => (
              <label
                key={label}
                className={`cursor-pointer rounded-md border px-3 py-2 text-sm ${rating === i + 1 ? "border-accent bg-accent/10 font-semibold" : "border-border"}`}
              >
                <input
                  type="radio"
                  name="rating"
                  className="sr-only"
                  checked={rating === i + 1}
                  onChange={() => setRating(i + 1)}
                />
                {i + 1}. {label}
              </label>
            ))}
          </div>
        </fieldset>
        <Field label="Anything you would like to add? (optional)">
          <textarea
            className={inputClass}
            rows={4}
            maxLength={1000}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
        </Field>
        <fieldset>
          <legend className="text-sm font-medium">
            Would you recommend us to others? (optional)
          </legend>
          <div className="mt-2 flex gap-4 text-sm">
            {(["yes", "no"] as const).map((v) => (
              <label key={v} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="recommend"
                  checked={recommend === v}
                  onChange={() => setRecommend(v)}
                />
                {v === "yes" ? "Yes" : "No"}
              </label>
            ))}
          </div>
        </fieldset>
        {problem !== "" ? <Notice kind="error">{problem}</Notice> : null}
        <Button type="submit" disabled={state === "busy"}>
          Send
        </Button>
      </form>
    </AuthShell>
  );
}
