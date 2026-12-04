import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Bookmark } from "lucide-react";
import { toast } from "sonner";
import { KEYS, internshipsApi } from "@/lib/internships";
import { useSession } from "@/lib/session";

const base =
  "relative z-10 inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold outline-none transition focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60";

/** Bookmark an internship. Signed-out visitors are sent to sign in instead of being refused silently. */
export function SaveButton({
  slug,
  title,
  saved,
}: {
  slug: string;
  title: string;
  saved: boolean;
}) {
  const session = useSession();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [value, setValue] = useState<boolean | null>(null);
  const isSaved = value ?? saved;

  if (session.status !== "authenticated") {
    return (
      <Link to="/login" className={`${base} border-border text-muted-foreground`}>
        <Bookmark className="h-4 w-4" aria-hidden />
        Save<span className="sr-only"> {title} (sign in first)</span>
      </Link>
    );
  }

  const toggle = async () => {
    setBusy(true);
    const result = await (isSaved ? internshipsApi.unsave(slug) : internshipsApi.save(slug));
    setBusy(false);
    if (!result.ok) {
      toast.error(
        result.reason === "rejected" && result.code === "TOO_MANY_SAVED"
          ? "Your saved list is full. Remove one first."
          : "We could not update your saved list. Please try again.",
      );
      return;
    }
    setValue(!isSaved);
    await Promise.all([
      client.invalidateQueries({ queryKey: KEYS.postings }),
      client.invalidateQueries({ queryKey: KEYS.saved }),
      client.invalidateQueries({ queryKey: KEYS.posting(slug) }),
    ]);
  };

  return (
    <button
      type="button"
      aria-pressed={isSaved}
      disabled={busy}
      onClick={() => void toggle()}
      className={`${base} ${isSaved ? "border-accent bg-accent/15 text-primary" : "border-border text-muted-foreground hover:border-accent"}`}
    >
      <Bookmark className={`h-4 w-4 ${isSaved ? "fill-current" : ""}`} aria-hidden />
      {isSaved ? "Saved" : "Save"}
      <span className="sr-only"> {title}</span>
    </button>
  );
}
