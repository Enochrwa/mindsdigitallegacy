import { useState } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCan } from "@/components/admin/meta";
import {
  DataTable,
  EmptyState,
  ErrorState,
  Field,
  PageHeader,
  StatusBadge,
  inputCls,
} from "@/components/admin/ui";
import { adminApi, formatDate, useAdminAction, useAdminQuery } from "@/lib/admin";
import type { Course, Page } from "@/lib/admin";

export const Route = createFileRoute("/admin/organisations/")({ component: OrganisationsPage });

interface OrgRow {
  id: string;
  name: string;
  contactName: string;
  courseSlugs: string[];
  status: "active" | "archived";
  createdAt: string;
}

function OrganisationsPage() {
  const canManage = useCan("organisations:manage");
  const [creating, setCreating] = useState(false);
  const query = useAdminQuery<{ items: OrgRow[] }>("/organisations");
  return (
    <>
      <PageHeader
        title="Organisations"
        description="Schools and companies we train as a group. People join by invitation and choose what their organisation may see."
        actions={
          canManage ? (
            <Button size="sm" onClick={() => setCreating(true)}>
              <Plus className="mr-1 h-4 w-4" aria-hidden /> New organisation
            </Button>
          ) : null
        }
      />
      {query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <DataTable
          caption="Organisations"
          loading={query.isPending}
          rows={query.data?.items}
          rowKey={(o) => o.id}
          empty={
            <EmptyState
              title="No organisations yet"
              text="Add one when a client asks for group training."
            />
          }
          columns={[
            {
              key: "n",
              header: "Organisation",
              cell: (o) => (
                <Link
                  to="/admin/organisations/$id"
                  params={{ id: o.id }}
                  className="font-medium text-primary hover:underline"
                >
                  {o.name}
                </Link>
              ),
            },
            { key: "c", header: "Contact", cell: (o) => o.contactName },
            { key: "k", header: "Courses", cell: (o) => String(o.courseSlugs.length) },
            { key: "s", header: "Status", cell: (o) => <StatusBadge value={o.status} /> },
            { key: "d", header: "Added", cell: (o) => formatDate(o.createdAt) },
          ]}
        />
      )}
      {creating ? <CreateDialog onClose={() => setCreating(false)} /> : null}
    </>
  );
}

function CreateDialog({ onClose }: { onClose: () => void }) {
  const { run, busy } = useAdminAction();
  const navigate = useNavigate();
  const courses = useAdminQuery<Page<Course>>("/courses", { pageSize: 100 });
  const [name, setName] = useState("");
  const [contactName, setContactName] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [slugs, setSlugs] = useState<string[]>([]);
  const toggle = (s: string) =>
    setSlugs((x) => (x.includes(s) ? x.filter((y) => y !== s) : [...x, s]));
  const ready =
    name.trim().length >= 2 &&
    contactName.trim().length >= 2 &&
    /.+@.+\..+/.test(contactEmail) &&
    slugs.length > 0;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New organisation</DialogTitle>
          <DialogDescription>
            Choose the courses its members are enrolled in when they join.
          </DialogDescription>
        </DialogHeader>
        <Field label="Name">
          <input
            className={inputCls}
            value={name}
            maxLength={120}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label="Contact person">
          <input
            className={inputCls}
            value={contactName}
            maxLength={120}
            onChange={(e) => setContactName(e.target.value)}
          />
        </Field>
        <Field label="Contact email">
          <input
            type="email"
            className={inputCls}
            value={contactEmail}
            maxLength={254}
            onChange={(e) => setContactEmail(e.target.value)}
          />
        </Field>
        <fieldset>
          <legend className="text-sm font-medium">Courses</legend>
          <div className="mt-1 space-y-1">
            {(courses.data?.items ?? [])
              .filter((c) => c.status === "published")
              .map((c) => (
                <label key={c.slug} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={slugs.includes(c.slug)}
                    onChange={() => toggle(c.slug)}
                  />
                  {c.title}
                </label>
              ))}
          </div>
        </fieldset>
        <Button
          disabled={busy || !ready}
          onClick={async () => {
            const r = await run(
              () =>
                adminApi.post<{ organisation: { id: string } }>("/organisations", {
                  name: name.trim(),
                  contactName: contactName.trim(),
                  contactEmail: contactEmail.trim(),
                  courseSlugs: slugs,
                }),
              { success: "Organisation created.", refresh: ["/organisations"] },
            );
            if (r.ok) {
              onClose();
              void navigate({
                to: "/admin/organisations/$id",
                params: { id: r.data.organisation.id },
              });
            }
          }}
        >
          Create
        </Button>
      </DialogContent>
    </Dialog>
  );
}
