/**
 * Cloudflare Turnstile on public forms (ADR-0016). The site key is public; the secret lives only on the API.
 * Without VITE_TURNSTILE_SITE_KEY nothing is loaded and forms behave as before.
 */
export const TURNSTILE_SITE_KEY: string =
  (import.meta.env["VITE_TURNSTILE_SITE_KEY"] as string | undefined)?.trim() ?? "";
export const TURNSTILE_ORIGIN = "https://challenges.cloudflare.com";
const SCRIPT_URL = `${TURNSTILE_ORIGIN}/turnstile/v0/api.js?render=explicit`;

/** Which form a token is for. The API refuses a token made for a different one. */
export type HumanAction = "register" | "login" | "forgot-password" | "resend-verification" | "lead";

export interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      action: HumanAction;
      theme: "auto";
      size: "flexible";
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    },
  ) => string | undefined;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

let loading: Promise<TurnstileApi> | null = null;

/** Loads Cloudflare's script once, only on pages that show a protected form. */
export function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      loading = null; // let the next form try again
      script.remove();
      reject(new Error("Turnstile could not be loaded"));
    };
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => (window.turnstile ? resolve(window.turnstile) : fail());
    script.onerror = fail;
    document.head.append(script);
  });
  return loading;
}
