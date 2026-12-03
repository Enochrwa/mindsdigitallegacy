import { createContext, useContext } from "react";
import type { ApiResult } from "@/lib/api";

export type Guard = <T>(action: () => Promise<ApiResult<T>>) => Promise<ApiResult<T>>;

export const GuardContext = createContext<Guard | null>(null);

/**
 * Runs an account action and, if the API says "confirm it's you first" (a sign-in or confirmation within the
 * last ten minutes is needed for sensitive changes), asks for the password, or an authenticator code, and then
 * runs the action once more. Cancelling gives back the original refusal. See ReauthProvider.
 */
export function useGuard(): Guard {
  const guard = useContext(GuardContext);
  if (guard === null) throw new Error("useGuard needs a ReauthProvider");
  return guard;
}
