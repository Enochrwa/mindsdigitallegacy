import { useCallback, useEffect, useRef, useState } from "react";
import { TURNSTILE_SITE_KEY, loadTurnstile } from "@/lib/turnstile";
import type { HumanAction, TurnstileApi } from "@/lib/turnstile";

export const HUMAN_CHECK_WAIT =
  "Please wait for the security check below to finish, then try again.";

/**
 * One Turnstile widget for one form. Put `widget` above the submit button, send `token()` with the request,
 * and call `reset()` after every attempt (a token works once). `blocked()` is true while the site key is
 * configured and there is no token yet.
 */
export function useTurnstile(action: HumanAction, siteKey: string = TURNSTILE_SITE_KEY) {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [unreachable, setUnreachable] = useState(false);
  const value = useRef<string | undefined>(undefined);
  const current = useRef<{ api: TurnstileApi; id: string } | null>(null);

  useEffect(() => {
    if (node === null || siteKey === "") return;
    let cancelled = false;
    loadTurnstile().then(
      (api) => {
        if (cancelled) return;
        const forget = () => {
          value.current = undefined;
        };
        const id = api.render(node, {
          sitekey: siteKey,
          action,
          theme: "auto",
          size: "flexible",
          callback: (token) => {
            value.current = token;
            setUnreachable(false);
          },
          "expired-callback": forget,
          "error-callback": forget,
        });
        if (id !== undefined) current.current = { api, id };
      },
      () => {
        if (!cancelled) setUnreachable(true);
      },
    );
    return () => {
      cancelled = true;
      value.current = undefined;
      if (current.current) current.current.api.remove(current.current.id);
      current.current = null;
    };
  }, [node, action, siteKey]);

  const token = useCallback(() => value.current, []);
  const blocked = useCallback(() => siteKey !== "" && value.current === undefined, [siteKey]);
  const reset = useCallback(() => {
    value.current = undefined;
    if (current.current) current.current.api.reset(current.current.id);
  }, []);

  const widget =
    siteKey === "" ? null : (
      <div>
        <div ref={setNode} className="min-h-[65px]" />
        {unreachable && (
          <p role="alert" className="text-xs text-destructive">
            The security check could not load. Check your connection or content blocker, then reload
            the page.
          </p>
        )}
      </div>
    );

  return { widget, token, blocked, reset };
}
