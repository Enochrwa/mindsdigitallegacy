export interface SmokeCheck {
  name: string;
  ok: boolean;
  detail: string;
}
export function runSmoke(opts: {
  api: string;
  web?: string;
  waitSeconds?: number;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}): Promise<{ ok: boolean; checks: SmokeCheck[] }>;
