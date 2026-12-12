import type { Page } from "../../core/page.js";

/**
 * Impact dashboard (Sprint 10, M2). Proposal section 12 lists seven measures. Every figure the dashboard shows
 * names where it came from and says whether the system measured it or staff typed it in.
 */
export const ENTRY_KINDS = ["time_saved_hours", "cost_saved_rwf"] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];

/** A "time or cost saved" claim. Staff-entered: nothing in the system can measure it, so it is labelled as such. */
export interface ImpactEntry {
  id: string;
  kind: EntryKind;
  amount: number;
  /** What changed for the client or the partner, in a sentence. */
  description: string;
  /** How the number was worked out (for example "3 clerks x 2 hours a day before, now 20 minutes"). */
  basis: string;
  projectId?: string | undefined;
  recordedBy: string;
  recordedAt: Date;
}

export interface NewImpactEntry {
  kind: EntryKind;
  amount: number;
  description: string;
  basis: string;
  projectId?: string | undefined;
  recordedBy: string;
}

export interface ImpactEntryRepository {
  create(input: NewImpactEntry, now: Date): Promise<ImpactEntry>;
  list(query: { page: number; pageSize: number }): Promise<Page<ImpactEntry>>;
  /** Everything, capped, for the totals. */
  all(limit: number): Promise<ImpactEntry[]>;
  remove(id: string): Promise<boolean>;
}

export type FigureUnit = "count" | "percent" | "rating" | "hours" | "rwf";
/** `measured`: counted by the system from records. `staff_entered`: typed in by staff and not verified. */
export type FigureBasis = "measured" | "staff_entered";

export interface Figure {
  key: string;
  label: string;
  /** Null means there is no data yet. It is never shown as zero. */
  value: number | null;
  unit: FigureUnit;
  /** Where the number comes from. Never empty. */
  source: string;
  basis: FigureBasis;
  asOf: string;
  note?: string | undefined;
}

export interface ImpactSection {
  key: string;
  title: string;
  figures: Figure[];
}

export interface ImpactReport {
  generatedAt: string;
  sections: ImpactSection[];
}
