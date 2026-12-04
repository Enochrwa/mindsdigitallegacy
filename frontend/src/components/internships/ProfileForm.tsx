import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  EDUCATION_LABEL,
  EDUCATION_LEVELS,
  KEYS,
  dayInput,
  internshipsApi,
  linkProblem,
  parseLinks,
  parseSkills,
} from "@/lib/internships";
import type { EducationLevel, InternshipProfile } from "@/lib/internships";

const cls =
  "mt-1 w-full rounded-md border border-input bg-background px-3 py-2.5 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-ring/30";

/** "Apply once, reuse everywhere": these details prefill every application. */
export function ProfileForm({ userId }: { userId: string }) {
  const query = useQuery({
    queryKey: [...KEYS.profile, userId],
    queryFn: async () => {
      const r = await internshipsApi.profile();
      if (!r.ok) throw new Error(r.reason);
      return r.data.profile;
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
        We could not load your profile. Please reload the page.
      </p>
    );
  }
  return <Fields key={query.data === null ? "new" : "saved"} initial={query.data} />;
}

function Fields({ initial }: { initial: InternshipProfile | null }) {
  const client = useQueryClient();
  const [headline, setHeadline] = useState(initial?.headline ?? "");
  const [level, setLevel] = useState<EducationLevel>(initial?.educationLevel ?? "university");
  const [institution, setInstitution] = useState(initial?.institution ?? "");
  const [field, setField] = useState(initial?.field ?? "");
  const [year, setYear] = useState(initial?.graduationYear?.toString() ?? "");
  const [skills, setSkills] = useState((initial?.skills ?? []).join(", "));
  const [links, setLinks] = useState((initial?.links ?? []).join("\n"));
  const [about, setAbout] = useState(initial?.about ?? "");
  const [from, setFrom] = useState(dayInput(initial?.availableFrom));
  const [hours, setHours] = useState(initial?.hoursPerWeek?.toString() ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: KEYS.profile }),
      client.invalidateQueries({ queryKey: KEYS.postings }),
    ]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const list = parseLinks(links);
    const problem =
      linkProblem(list) ??
      (year !== "" && (Number(year) < 1990 || Number(year) > 2100)
        ? "Enter a graduation year between 1990 and 2100."
        : null) ??
      (hours !== "" && (Number(hours) < 1 || Number(hours) > 60)
        ? "Hours per week must be between 1 and 60."
        : null);
    setError(problem);
    if (problem !== null) return;
    setBusy(true);
    const r = await internshipsApi.saveProfile({
      headline: headline.trim(),
      educationLevel: level,
      institution: institution.trim(),
      field: field.trim(),
      ...(year === "" ? {} : { graduationYear: Number(year) }),
      skills: parseSkills(skills, 15),
      links: list,
      about: about.trim(),
      ...(from === "" ? {} : { availableFrom: from }),
      ...(hours === "" ? {} : { hoursPerWeek: Number(hours) }),
    });
    setBusy(false);
    if (!r.ok) {
      setError("We could not save your profile. Check the fields and try again.");
      return;
    }
    toast.success("Profile saved.");
    await refresh();
  };

  const remove = async () => {
    setBusy(true);
    const r = await internshipsApi.deleteProfile();
    setBusy(false);
    if (!r.ok) {
      toast.error("We could not delete your profile.");
      return;
    }
    toast.success("Profile deleted.");
    await refresh();
  };

  return (
    <form onSubmit={(e) => void save(e)} noValidate className="mt-4 grid gap-4 sm:grid-cols-2">
      <label className="block text-sm font-medium sm:col-span-2">
        Headline
        <input
          className={cls}
          value={headline}
          maxLength={100}
          placeholder="Second-year IT student who enjoys building websites"
          onChange={(e) => setHeadline(e.target.value)}
        />
      </label>
      <label className="block text-sm font-medium">
        Education
        <select
          className={cls}
          value={level}
          onChange={(e) => setLevel(e.target.value as EducationLevel)}
        >
          {EDUCATION_LEVELS.map((l) => (
            <option key={l} value={l}>
              {EDUCATION_LABEL[l]}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm font-medium">
        School or university
        <input
          className={cls}
          value={institution}
          maxLength={120}
          onChange={(e) => setInstitution(e.target.value)}
        />
      </label>
      <label className="block text-sm font-medium">
        Field of study
        <input
          className={cls}
          value={field}
          maxLength={120}
          onChange={(e) => setField(e.target.value)}
        />
      </label>
      <label className="block text-sm font-medium">
        Graduation year (optional)
        <input
          type="number"
          min={1990}
          max={2100}
          className={cls}
          value={year}
          onChange={(e) => setYear(e.target.value)}
        />
      </label>
      <label className="block text-sm font-medium sm:col-span-2">
        Skills (separate with commas)
        <input
          className={cls}
          value={skills}
          maxLength={600}
          placeholder="HTML, CSS, Excel"
          onChange={(e) => setSkills(e.target.value)}
        />
      </label>
      <label className="block text-sm font-medium sm:col-span-2">
        About you (prefills your application note)
        <textarea
          className={`${cls} min-h-24`}
          value={about}
          maxLength={1000}
          onChange={(e) => setAbout(e.target.value)}
        />
      </label>
      <label className="block text-sm font-medium sm:col-span-2">
        Links to your work (one per line, https only)
        <textarea
          className={`${cls} min-h-20 font-mono`}
          value={links}
          onChange={(e) => setLinks(e.target.value)}
        />
      </label>
      <label className="block text-sm font-medium">
        Available from (optional)
        <input type="date" className={cls} value={from} onChange={(e) => setFrom(e.target.value)} />
      </label>
      <label className="block text-sm font-medium">
        Hours per week (optional)
        <input
          type="number"
          min={1}
          max={60}
          className={cls}
          value={hours}
          onChange={(e) => setHours(e.target.value)}
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-destructive sm:col-span-2">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-3 sm:col-span-2">
        <Button type="submit" variant="gold" disabled={busy}>
          {busy ? "Saving…" : "Save profile"}
        </Button>
        {initial !== null && (
          <Button type="button" variant="outline" disabled={busy} onClick={() => void remove()}>
            Delete profile
          </Button>
        )}
      </div>
    </form>
  );
}
