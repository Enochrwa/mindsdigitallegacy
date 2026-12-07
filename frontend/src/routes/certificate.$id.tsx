import { Link, createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { certificatesApi } from "@/lib/academy";
import { formatIssued } from "@/lib/assess";
import { useSession } from "@/lib/session";

export const Route = createFileRoute("/certificate/$id")({
  head: () => ({
    meta: [
      { title: "Certificate | Minds Digital Legacy" },
      // A certificate belongs to a person: keep it out of search results.
      { name: "robots", content: "noindex" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: CertificatePage,
});

function CertificatePage() {
  const { id } = Route.useParams();
  const session = useSession();
  const client = useQueryClient();
  const cert = useQuery({
    queryKey: ["certificate", id],
    retry: false,
    queryFn: async () => {
      const r = await certificatesApi.verify(id);
      return r.ok ? r.data.certificate : null;
    },
  });
  // The owner can switch the public page off. Their own list says whether this is theirs.
  const mine = useQuery({
    queryKey: ["certificates"],
    enabled: session.status === "authenticated",
    queryFn: async () => {
      const r = await certificatesApi.mine();
      if (!r.ok) throw new Error(r.reason);
      return r.data.items;
    },
  });
  const own = mine.data?.find((c) => c.publicId === id);
  const toggle = useMutation({
    mutationFn: async (hidden: boolean) => {
      if (!own) return;
      await certificatesApi.setHidden(own.id, hidden);
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ["certificates"] });
      await client.invalidateQueries({ queryKey: ["certificate", id] });
    },
  });

  if (cert.isPending)
    return (
      <p role="status" className="container-mdl py-16 text-muted-foreground">
        Checking…
      </p>
    );

  return (
    <div className="container-mdl max-w-3xl py-10">
      {cert.data ? (
        <article
          aria-label="Certificate of completion"
          className="rounded-2xl border-4 border-double border-accent bg-card p-8 text-center shadow-card print:border-black print:shadow-none sm:p-12"
        >
          <Award className="mx-auto h-10 w-10 text-accent" aria-hidden />
          <p className="mt-3 text-xs font-semibold uppercase tracking-widest text-primary">
            Minds Digital Legacy · Digital Academy
          </p>
          <h1 className="mt-6 text-sm font-medium uppercase tracking-wide text-muted-foreground">
            Certificate of completion
          </h1>
          <p className="mt-6 text-3xl font-bold text-primary sm:text-4xl">{cert.data.name}</p>
          <p className="mt-6 text-sm">has completed the course</p>
          <p className="mt-2 text-2xl font-semibold">{cert.data.course}</p>
          {cert.data.competencies.length > 0 ? (
            <div className="mx-auto mt-6 max-w-md text-left">
              <p className="text-sm font-semibold">Skills shown</p>
              <ul className="mt-1 list-disc pl-5 text-sm text-muted-foreground">
                {cert.data.competencies.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <p className="mt-8 text-sm">Issued on {formatIssued(cert.data.issuedOn)}</p>
          <p className="mt-4 break-all text-xs text-muted-foreground">
            Verify at this address with the code <span className="font-mono">{id}</span>
          </p>
        </article>
      ) : (
        <div className="rounded-xl border border-border p-8 text-center">
          <h1 className="text-2xl font-bold text-primary">Certificate not verified</h1>
          <p className="mt-2 text-muted-foreground">
            This certificate could not be verified. Check the address, or ask the person who shared
            it to send it again.
          </p>
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3 print:hidden">
        {cert.data ? (
          <Button variant="outline" onClick={() => window.print()}>
            <Printer className="h-4 w-4" aria-hidden /> Print or save as PDF
          </Button>
        ) : null}
        {own ? (
          <Button
            variant="outline"
            disabled={toggle.isPending}
            onClick={() => toggle.mutate(!own.hidden)}
          >
            {own.hidden ? "Make this page public" : "Hide this page from the public"}
          </Button>
        ) : null}
        <Button asChild variant="ghost">
          <Link to="/courses">Browse courses</Link>
        </Button>
      </div>
      {own?.hidden ? (
        <p className="mt-3 text-center text-sm text-muted-foreground print:hidden">
          This page is hidden. Only you can see your certificate; other people will see “not
          verified”.
        </p>
      ) : null}
    </div>
  );
}
