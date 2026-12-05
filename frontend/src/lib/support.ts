import { request } from "./api";

/**
 * What the support page promises. One place, so the page, the docs (doc 20) and the launch check agree.
 * A proposed target, to be confirmed by the founders before launch.
 */
export const SUPPORT = {
  firstReplyWorkingDays: 2,
  hours: "Monday to Friday, Kigali time",
} as const;

export type ServiceState = "operational" | "degraded" | "unreachable";

export interface StatusReport {
  state: ServiceState;
  /** When the server answered, or null when it could not be reached. */
  checkedAt: string | null;
}

/** Maps the API's one-word answer, and "could not ask" (the API is down or the network is), to a state. */
export function stateFrom(
  result: { ok: true; data: { status: string; checkedAt: string } } | { ok: false },
): StatusReport {
  if (!result.ok) return { state: "unreachable", checkedAt: null };
  return {
    state: result.data.status === "operational" ? "operational" : "degraded",
    checkedAt: result.data.checkedAt,
  };
}

export const statusApi = {
  get: async (): Promise<StatusReport> =>
    stateFrom(await request<{ status: string; checkedAt: string }>("GET", "/status")),
};

export const STATE_COPY: Record<ServiceState, { title: string; text: string }> = {
  operational: {
    title: "Everything is working",
    text: "Sign-in, courses and your account are running normally.",
  },
  degraded: {
    title: "Some things are not working",
    text: "You may not be able to sign in or open lessons right now. We are looking into it. Nothing you already did is lost.",
  },
  unreachable: {
    title: "We cannot reach our servers",
    text: "Either our service is down or your connection is. Try another page or network. If other sites work for you, it is on our side and we are working on it.",
  },
};
