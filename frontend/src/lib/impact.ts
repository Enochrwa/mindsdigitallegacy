/** Impact dashboard (Sprint 10, M2). Types mirror backend/src/modules/impact/impact.types.ts. */
export type FigureUnit = "count" | "percent" | "rating" | "hours" | "rwf";

export interface Figure {
  key: string;
  label: string;
  /** Null means there is no data yet. It is shown as "No data yet", never as zero. */
  value: number | null;
  unit: FigureUnit;
  source: string;
  basis: "measured" | "staff_entered";
  asOf: string;
  note?: string;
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

export interface ImpactEntry {
  id: string;
  kind: "time_saved_hours" | "cost_saved_rwf";
  amount: number;
  description: string;
  basis: string;
  recordedAt: string;
}

const nf = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });

/** How a figure reads on screen. A missing value says so plainly. */
export function formatFigure(f: Pick<Figure, "value" | "unit">): string {
  if (f.value === null) return "No data yet";
  switch (f.unit) {
    case "percent":
      return `${nf.format(f.value)}%`;
    case "rating":
      return `${nf.format(f.value)} / 5`;
    case "hours":
      return `${nf.format(f.value)} h`;
    case "rwf":
      return `${nf.format(f.value)} RWF`;
    default:
      return nf.format(f.value);
  }
}
