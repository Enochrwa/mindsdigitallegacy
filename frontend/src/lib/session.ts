import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { api } from "./api";
import type { Profile } from "./api";
import { KEYS as OAUTH_KEYS } from "./oauth";

export type Session =
  { status: "loading" } | { status: "anonymous" } | { status: "authenticated"; user: Profile };

const ME_KEY = ["me"] as const;

/**
 * Current user, read from the API with the httpOnly cookie (the browser never sees the session id).
 * Runs only in the browser: on the server there is no cookie to send, so the first paint is always
 * "loading" and server and client markup match.
 */
export function useSession(): Session {
  const query = useQuery({
    queryKey: ME_KEY,
    enabled: typeof window !== "undefined",
    retry: false,
    staleTime: 60_000,
    queryFn: async (): Promise<Profile | null> => {
      const result = await api.users.me();
      if (result.ok) return result.data.user;
      if (result.reason === "unauthenticated") return null;
      throw new Error(result.reason);
    },
  });
  if (query.isPending) return { status: "loading" };
  if (query.data) return { status: "authenticated", user: query.data };
  return { status: "anonymous" };
}

export function useRefreshSession(): () => Promise<void> {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: ME_KEY });
}

/** Cached answers that are the same for every visitor, so they may survive a sign-out. */
const isPublicQuery = (key: readonly unknown[]): boolean =>
  key[0] === "site" || (key[0] === OAUTH_KEYS.providers[0] && key[1] === OAUTH_KEYS.providers[1]);

/**
 * Marks the browser as signed out and forgets everything that belonged to the person: progress, applications,
 * admin lists, connected accounts. Without this, the next person to sign in on a shared computer without a page
 * reload could briefly see the previous person's cached data.
 */
export function forgetPerson(client: QueryClient): void {
  client.removeQueries({
    predicate: (q) => q.queryKey[0] !== ME_KEY[0] && !isPublicQuery(q.queryKey),
  });
  client.setQueryData(ME_KEY, null);
}

export function useClearSession(): () => void {
  const client = useQueryClient();
  return () => forgetPerson(client);
}

/**
 * Ends the session on the server, leaves the page the person was on, then forgets their data. Resolves to
 * `false` only when the server could not be reached or refused, so the screen can say so and the person is
 * never told they are signed out while the cookie is still valid. "Already signed out" counts as success.
 */
export function useSignOut(): () => Promise<boolean> {
  const client = useQueryClient();
  const navigate = useNavigate();
  return async () => {
    const result = await api.auth.logout();
    if (!result.ok && result.reason !== "unauthenticated") return false;
    // Leave private pages first, so none of them reacts to "signed out" by redirecting somewhere else.
    await navigate({ to: "/" });
    forgetPerson(client);
    return true;
  };
}
