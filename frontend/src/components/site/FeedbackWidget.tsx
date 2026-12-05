import { useId, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { MessageSquareHeart, Star } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  FEEDBACK_KINDS,
  MESSAGE_MAX,
  feedbackApi,
  feedbackPath,
  messageIssue,
} from "@/lib/feedback";
import type { FeedbackKind } from "@/lib/feedback";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/utils";

/**
 * A small button at the corner of every page for signed-in people. Feedback goes to the team (name and email
 * are visible to staff so they can reply) and is deleted with the account. Hidden in the admin console, which
 * has its own tools, and on the pages where someone is in the middle of signing in.
 */
export function FeedbackWidget() {
  const session = useSession();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [open, setOpen] = useState(false);
  if (session.status !== "authenticated") return null;
  if (pathname.startsWith("/admin") || pathname.startsWith("/auth")) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-4 right-4 z-30 inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-lg ring-1 ring-black/10 transition hover:-translate-y-0.5 hover:shadow-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <MessageSquareHeart className="h-4 w-4" aria-hidden />
        <span className="hidden sm:inline">Feedback</span>
        <span className="sr-only sm:hidden">Send feedback</span>
      </button>
      {open && <FeedbackDialog path={feedbackPath(pathname)} onClose={() => setOpen(false)} />}
    </>
  );
}

function FeedbackDialog({ path, onClose }: { path: string; onClose: () => void }) {
  const [kind, setKind] = useState<FeedbackKind>("idea");
  const [rating, setRating] = useState(0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textId = useId();
  const issue = messageIssue(message);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (issue !== null) return setError(issue);
    setBusy(true);
    setError(null);
    const r = await feedbackApi.send({
      category: kind,
      message: message.trim(),
      path,
      ...(rating > 0 ? { rating } : {}),
    });
    setBusy(false);
    if (r.ok) {
      toast.success("Thank you. The team reads every message.");
      return onClose();
    }
    setError(
      r.reason === "rate_limited"
        ? "You have sent a lot of feedback in a short time. Please try again later."
        : r.reason === "network"
          ? "We could not reach the server. Check your connection and try again."
          : "We could not send that. Please try again.",
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={(e) => void send(e)} noValidate className="space-y-4">
          <DialogHeader>
            <DialogTitle>Tell us what you think</DialogTitle>
            <DialogDescription>
              The team reads this and sees your name and email so we can reply. We delete it if you
              delete your account.
            </DialogDescription>
          </DialogHeader>

          <fieldset>
            <legend className="mb-2 text-sm font-medium">What is it about?</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {FEEDBACK_KINDS.map((k) => (
                <label
                  key={k.id}
                  className={cn(
                    "cursor-pointer rounded-lg border p-2.5 text-sm transition has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent",
                    kind === k.id
                      ? "border-primary bg-primary/5 ring-1 ring-primary"
                      : "border-border hover:bg-muted",
                  )}
                >
                  <input
                    type="radio"
                    name="kind"
                    value={k.id}
                    checked={kind === k.id}
                    onChange={() => setKind(k.id)}
                    className="sr-only"
                  />
                  <span className="font-medium">{k.label}</span>
                  <span className="block text-xs text-muted-foreground">{k.hint}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div>
            <label htmlFor={textId} className="mb-1 block text-sm font-medium">
              Your message
            </label>
            <textarea
              id={textId}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              maxLength={MESSAGE_MAX}
              rows={5}
              aria-invalid={error !== null && issue !== null}
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            />
            <p className="mt-1 text-right text-xs text-muted-foreground">
              {message.length} of {MESSAGE_MAX}
            </p>
          </div>

          <fieldset>
            <legend className="mb-1 text-sm font-medium">
              How is it going so far?{" "}
              <span className="font-normal text-muted-foreground">(optional)</span>
            </legend>
            <div className="flex gap-1" role="radiogroup" aria-label="Rating out of 5">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={rating === n}
                  aria-label={`${String(n)} out of 5`}
                  onClick={() => setRating(rating === n ? 0 : n)}
                  className="rounded p-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <Star
                    aria-hidden
                    className={cn(
                      "h-6 w-6 transition",
                      n <= rating ? "fill-accent text-accent" : "text-border hover:text-accent/60",
                    )}
                  />
                </button>
              ))}
            </div>
          </fieldset>

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="gold" disabled={busy}>
              {busy ? "Sending…" : "Send feedback"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
