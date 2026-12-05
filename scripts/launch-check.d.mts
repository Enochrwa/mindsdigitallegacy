export interface GateItem {
  id: string;
  label: string;
  kind: "auto" | "manual";
  ok: boolean | null;
  detail: string;
  owner?: string;
}
export function evaluateGate(read: (path: string) => string | null): GateItem[];
