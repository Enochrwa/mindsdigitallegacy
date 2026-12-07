import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Award } from "lucide-react";
import { Button } from "@/components/ui/button";
import { certificatesApi } from "@/lib/academy";
import { failureText } from "@/components/auth/helpers";

/** For a finished course: earn the certificate, or open the one already earned. */
export function CertificateAction({ slug }: { slug: string }) {
  const client = useQueryClient();
  const mine = useQuery({
    queryKey: ["certificates"],
    queryFn: async () => {
      const r = await certificatesApi.mine();
      if (!r.ok) throw new Error(r.reason);
      return r.data.items;
    },
  });
  const claim = useMutation({
    mutationFn: async () => {
      const r = await certificatesApi.claim(slug);
      if (!r.ok) throw new Error(r.reason === "rejected" ? r.code : r.reason);
      return r.data.certificate;
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ["certificates"] }),
  });
  const own = mine.data?.find((c) => c.course.slug === slug);
  if (mine.isPending) return null;
  if (own) {
    return own.revoked ? (
      <p className="mt-3 text-xs text-muted-foreground">
        This certificate is no longer valid. Contact the MDL team if you think this is a mistake.
      </p>
    ) : (
      <Button asChild size="sm" variant="outline" className="mt-3">
        <Link to="/certificate/$id" params={{ id: own.publicId }}>
          <Award className="h-4 w-4" aria-hidden /> View certificate
        </Link>
      </Button>
    );
  }
  return (
    <div className="mt-3">
      <Button size="sm" variant="gold" disabled={claim.isPending} onClick={() => claim.mutate()}>
        <Award className="h-4 w-4" aria-hidden />{" "}
        {claim.isPending ? "Preparing…" : "Get certificate"}
      </Button>
      {claim.isError ? (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {failureText(claim.error.message)}
        </p>
      ) : null}
    </div>
  );
}
