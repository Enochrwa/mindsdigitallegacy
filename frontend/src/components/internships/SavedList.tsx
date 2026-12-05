import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { KEYS, internshipsApi } from "@/lib/internships";
import { PostingCard } from "./PostingCard";

export function SavedList({ userId }: { userId: string }) {
  const query = useQuery({
    queryKey: [...KEYS.saved, userId],
    queryFn: async () => {
      const r = await internshipsApi.saved();
      if (!r.ok) throw new Error(r.reason);
      return r.data.items;
    },
  });
  if (query.isPending) {
    return (
      <p role="status" className="mt-4 text-muted-foreground">
        Loading…
      </p>
    );
  }
  if (query.isError) {
    return (
      <p role="alert" className="mt-4 text-sm text-destructive">
        We could not load your saved internships. Please reload the page.
      </p>
    );
  }
  if (query.data.length === 0) {
    return (
      <p className="mt-4 text-muted-foreground">
        Nothing saved yet. Use the Save button on any{" "}
        <Link to="/internships" className="font-medium text-primary underline">
          internship
        </Link>
        .
      </p>
    );
  }
  return (
    <div className="mt-4 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
      {query.data.map((p) => (
        <PostingCard key={p.id} posting={p} closed={!p.open} />
      ))}
    </div>
  );
}
