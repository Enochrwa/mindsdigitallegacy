import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  COMPENSATION,
  COMPENSATION_LABEL,
  DEPARTMENTS,
  DEPARTMENT_LABEL,
  MODE_LABEL,
  SORTS,
  SORT_LABEL,
  WORK_MODES,
} from "@/lib/internships";
import type { Filters, SearchResponse } from "@/lib/internships";

const cls =
  "mt-1 w-full rounded-md border border-input bg-background px-3 py-2.5 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-ring/30";

/** "Software and web development (3)" once we know how many there are. */
const counted = (label: string, n: number | undefined): string =>
  n === undefined ? label : `${label} (${String(n)})`;

export function SearchFilters({
  filters,
  facets,
  signedIn,
  onChange,
}: {
  filters: Filters;
  facets: SearchResponse["facets"] | undefined;
  signedIn: boolean;
  onChange: (next: Filters) => void;
}) {
  const [text, setText] = useState(filters.q ?? "");
  useEffect(() => setText(filters.q ?? ""), [filters.q]);

  // An empty choice removes the key, so the address stays short.
  const set = <K extends keyof Filters>(key: K, value: Filters[K] | "" | false) => {
    const next: Filters = { ...filters };
    if (value === "" || value === false || value === undefined) delete next[key];
    else next[key] = value as Filters[K];
    onChange(next);
  };
  const active = Object.keys(filters).length > 0;

  return (
    <form
      role="search"
      aria-label="Search internships"
      className="rounded-xl border border-border bg-card p-4 shadow-card sm:p-5"
      onSubmit={(e) => {
        e.preventDefault();
        set("q", text.trim());
      }}
    >
      <div className="flex gap-2">
        <label className="min-w-0 flex-1 text-sm font-medium">
          <span className="sr-only">Search by title, skill or keyword</span>
          <input
            type="search"
            className={`${cls} mt-0`}
            placeholder="Search by title, skill or keyword"
            value={text}
            maxLength={80}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <Button type="submit" variant="gold">
          <Search aria-hidden /> Search
        </Button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="block text-sm font-medium">
          Department
          <select
            className={cls}
            value={filters.department ?? ""}
            onChange={(e) => set("department", e.target.value as Filters["department"])}
          >
            <option value="">All departments</option>
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>
                {counted(DEPARTMENT_LABEL[d], facets?.department[d])}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Where
          <select
            className={cls}
            value={filters.mode ?? ""}
            onChange={(e) => set("mode", e.target.value as Filters["mode"])}
          >
            <option value="">Anywhere</option>
            {WORK_MODES.map((m) => (
              <option key={m} value={m}>
                {counted(MODE_LABEL[m], facets?.mode[m])}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Pay
          <select
            className={cls}
            value={filters.compensation ?? ""}
            onChange={(e) => set("compensation", e.target.value as Filters["compensation"])}
          >
            <option value="">Any</option>
            {COMPENSATION.map((c) => (
              <option key={c} value={c}>
                {counted(COMPENSATION_LABEL[c], facets?.compensation[c])}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Sort by
          <select
            className={cls}
            value={filters.sort ?? "newest"}
            onChange={(e) =>
              set("sort", e.target.value === "newest" ? "" : (e.target.value as Filters["sort"]))
            }
          >
            {SORTS.filter((s) => signedIn || s !== "best_match").map((s) => (
              <option key={s} value={s}>
                {SORT_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={filters.under18 ?? false}
            onChange={(e) => set("under18", e.target.checked)}
          />
          Open to 16 and 17 year olds
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={filters.closingSoon ?? false}
            onChange={(e) => set("closingSoon", e.target.checked)}
          />
          Closing soon
        </label>
        {active && (
          <button
            type="button"
            className="ml-auto font-medium text-primary underline"
            onClick={() => onChange({})}
          >
            Clear all
          </button>
        )}
      </div>
    </form>
  );
}
