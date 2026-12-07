import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { academyApi } from "@/lib/academy";
import type { Lesson } from "@/lib/academy";
import { modeShows } from "@/lib/assess";
import { failureText } from "@/components/auth/helpers";

const STATUS_TEXT = {
  submitted: "Submitted. A member of the MDL team will review it and reply here.",
  accepted: "Accepted. This lesson is complete.",
  needs_revision: "Changes requested. Read the feedback, improve your work and send it again.",
} as const;

/** An assignment a person reviews. The learner sends text or an https link and later reads the feedback. */
export function AssignmentPanel({
  slug,
  lessonSlug,
  assignment,
  submission,
}: {
  slug: string;
  lessonSlug: string;
  assignment: NonNullable<Lesson["assignment"]>;
  submission: Lesson["submission"];
}) {
  const client = useQueryClient();
  const [text, setText] = useState(submission?.text ?? "");
  const [link, setLink] = useState(submission?.link ?? "");
  const show = modeShows(assignment.submission);
  const accepted = submission?.status === "accepted";
  const send = useMutation({
    mutationFn: async () => {
      const body: { text?: string; link?: string } = {};
      if (show.text && text.trim() !== "") body.text = text.trim();
      if (show.link && link.trim() !== "") body.link = link.trim();
      const r = await academyApi.submitAssignment(slug, lessonSlug, body);
      if (!r.ok) throw new Error(r.reason === "rejected" ? r.code : r.reason);
      return r.data.submission;
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["lesson", slug, lessonSlug] });
    },
  });
  const empty = text.trim() === "" && link.trim() === "";

  return (
    <section aria-labelledby="asg-h" className="mt-8 rounded-xl border border-border p-5">
      <h2 id="asg-h" className="text-lg font-bold text-primary">
        Your task
      </h2>
      <p className="mt-2 whitespace-pre-line text-sm">{assignment.instructions}</p>

      {submission ? (
        <div role="status" className="mt-4 rounded-lg bg-muted p-3 text-sm">
          <p className="font-medium">{STATUS_TEXT[submission.status]}</p>
          {submission.feedback ? (
            <p className="mt-2">
              <span className="font-medium">Feedback: </span>
              {submission.feedback}
            </p>
          ) : null}
        </div>
      ) : null}

      {!accepted ? (
        <form
          className="mt-4 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            send.mutate();
          }}
        >
          {show.text ? (
            <label className="block text-sm font-medium">
              Your answer
              <textarea
                className="mt-1 min-h-40 w-full rounded-md border border-input bg-background p-2 text-sm font-normal"
                maxLength={5000}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </label>
          ) : null}
          {show.link ? (
            <label className="block text-sm font-medium">
              Link to your work (https)
              <input
                className="mt-1 w-full rounded-md border border-input bg-background p-2 text-sm font-normal"
                inputMode="url"
                maxLength={500}
                placeholder="https://…"
                value={link}
                onChange={(e) => setLink(e.target.value)}
              />
            </label>
          ) : null}
          <p className="text-xs text-muted-foreground">
            Do not include passwords or private details. Only the MDL team can read what you send.
          </p>
          <Button type="submit" variant="gold" disabled={send.isPending || empty}>
            {send.isPending ? "Sending…" : submission ? "Send again" : "Send for review"}
          </Button>
          {send.isError ? (
            <p role="alert" className="text-sm text-destructive">
              {failureText(send.error.message)}
            </p>
          ) : null}
        </form>
      ) : null}
    </section>
  );
}
