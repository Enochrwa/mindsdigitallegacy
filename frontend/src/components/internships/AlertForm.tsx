import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DEPARTMENTS,
  DEPARTMENT_LABEL,
  KEYS,
  MODE_LABEL,
  WORK_MODES,
  internshipsApi,
} from "@/lib/internships";
import type { AlertSettings } from "@/lib/internships";

const toggle = <T,>(list: T[], value: T, on: boolean): T[] =>
  on ? [...list, value] : list.filter((x) => x !== value);

/** Email me when a new internship matches. */
export function AlertForm({ userId, verified }: { userId: string; verified: boolean }) {
  const query = useQuery({
    queryKey: [...KEYS.alert, userId],
    queryFn: async () => {
      const r = await internshipsApi.alert();
      if (!r.ok) throw new Error(r.reason);
      return r.data.alert;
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
        We could not load your alert. Please reload the page.
      </p>
    );
  }
  return (
    <Fields key={query.data === null ? "new" : "saved"} initial={query.data} verified={verified} />
  );
}

function Fields({ initial, verified }: { initial: AlertSettings | null; verified: boolean }) {
  const client = useQueryClient();
  const [departments, setDepartments] = useState(initial?.departments ?? []);
  const [modes, setModes] = useState(initial?.modes ?? []);
  const [keywords, setKeywords] = useState(initial?.keywords ?? "");
  const [active, setActive] = useState(initial?.active ?? true);
  const [busy, setBusy] = useState(false);

  const refresh = () => client.invalidateQueries({ queryKey: KEYS.alert });

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await internshipsApi.saveAlert({
      departments,
      modes,
      keywords: keywords.trim(),
      active,
    });
    setBusy(false);
    if (!r.ok) {
      toast.error("We could not save your alert.");
      return;
    }
    toast.success("Alert saved.");
    await refresh();
  };

  const remove = async () => {
    setBusy(true);
    const r = await internshipsApi.deleteAlert();
    setBusy(false);
    if (!r.ok) {
      toast.error("We could not delete your alert.");
      return;
    }
    toast.success("Alert deleted.");
    await refresh();
  };

  return (
    <form onSubmit={(e) => void save(e)} className="mt-4 space-y-5 text-sm">
      {!verified && (
        <p className="rounded-md border border-border bg-muted p-3">
          Verify your email address first, otherwise we cannot send you alerts.
        </p>
      )}
      <fieldset>
        <legend className="font-medium">Departments (none selected means all)</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {DEPARTMENTS.map((d) => (
            <label key={d} className="flex items-center gap-2">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={departments.includes(d)}
                onChange={(e) => setDepartments(toggle(departments, d, e.target.checked))}
              />
              {DEPARTMENT_LABEL[d]}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="font-medium">Where (none selected means anywhere)</legend>
        <div className="mt-2 flex flex-wrap gap-4">
          {WORK_MODES.map((m) => (
            <label key={m} className="flex items-center gap-2">
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={modes.includes(m)}
                onChange={(e) => setModes(toggle(modes, m, e.target.checked))}
              />
              {MODE_LABEL[m]}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block font-medium">
        Words that must appear (optional)
        <input
          className="mt-1 w-full max-w-md rounded-md border border-input bg-background px-3 py-2.5 outline-none focus:border-accent focus:ring-2 focus:ring-ring/30"
          value={keywords}
          maxLength={60}
          onChange={(e) => setKeywords(e.target.value)}
        />
      </label>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          className="h-4 w-4"
          checked={active}
          onChange={(e) => setActive(e.target.checked)}
        />
        Email me when a new internship matches
      </label>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="gold" disabled={busy}>
          {busy ? "Saving…" : "Save alert"}
        </Button>
        {initial !== null && (
          <Button type="button" variant="outline" disabled={busy} onClick={() => void remove()}>
            Delete alert
          </Button>
        )}
      </div>
    </form>
  );
}
