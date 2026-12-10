import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PageHero } from "@/components/site/Layout";
import { Notice } from "@/components/auth/AuthShell";
import { authHead, failureText } from "@/components/auth/helpers";
import { ReportView } from "@/components/organisations/ReportView";
import { BASE_URL } from "@/lib/api";
import { managedOrganisations, organisationReport, reportCsvUrl } from "@/lib/delivery";
import { useSession } from "@/lib/session";

export const Route = createFileRoute("/organisation")({
  head: authHead("Training report"),
  component: ManagerPage,
});

function ManagerPage() {
  const session = useSession();
  const navigate = useNavigate();
  const [picked, setPicked] = useState("");
  useEffect(() => {
    if (session.status === "anonymous") void navigate({ to: "/login", replace: true });
  }, [session.status, navigate]);

  const orgs = useQuery({
    queryKey: ["managed-organisations"],
    enabled: session.status === "authenticated",
    queryFn: async () => {
      const r = await managedOrganisations();
      if (!r.ok) throw new Error(r.reason);
      return r.data.items;
    },
  });
  const selected = picked || orgs.data?.[0]?.id || "";
  const report = useQuery({
    queryKey: ["organisation-report", selected],
    enabled: selected !== "",
    retry: false,
    queryFn: async () => {
      const r = await organisationReport(selected);
      if (!r.ok) throw new Error(r.reason);
      return r.data.report;
    },
  });

  const download = async () => {
    const response = await fetch(reportCsvUrl(BASE_URL, selected), { credentials: "include" });
    if (!response.ok) {
      toast.error("The download failed. Please try again.");
      return;
    }
    const url = URL.createObjectURL(await response.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = "training-report.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <PageHero
        eyebrow="Group training"
        title="Training report"
        text="Progress of the people in your organisation who chose to share it with you."
      />
      <div className="container-mdl max-w-5xl space-y-5 py-12">
        {orgs.isPending ? (
          <p className="text-sm text-muted-foreground" role="status">
            Loading…
          </p>
        ) : null}
        {orgs.isError ? <Notice kind="error">{failureText(orgs.error.message)}</Notice> : null}
        {orgs.data?.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            You are not set up to view an organisation's report. If you should be, ask the Minds
            Digital Legacy team to add this account as a manager.
          </p>
        ) : null}
        {orgs.data && orgs.data.length > 1 ? (
          <label className="block text-sm font-medium">
            Organisation
            <select
              className="auth-input mt-1.5 max-w-sm"
              value={selected}
              onChange={(e) => setPicked(e.target.value)}
            >
              {orgs.data.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {report.isError ? <Notice kind="error">{failureText(report.error.message)}</Notice> : null}
        {report.data ? (
          <>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-xl font-bold text-primary">{report.data.organisation.name}</h2>
              <Button variant="outline" size="sm" onClick={() => void download()}>
                <Download className="mr-1 h-4 w-4" aria-hidden /> Download CSV
              </Button>
            </div>
            <ReportView report={report.data} />
          </>
        ) : null}
      </div>
    </>
  );
}
