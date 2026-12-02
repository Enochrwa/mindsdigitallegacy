import { useEffect, useState } from "react";
import { CATEGORY_LABEL, api } from "@/lib/api";
import type { PublicProfile } from "@/lib/api";
import { countryName } from "@/lib/countries";

/** Same rule as the API: 3 to 30 letters, numbers, hyphens or underscores, starting with a letter or number. */
export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9_-]{2,29}$/;

export const normaliseUsername = (raw: string): string => raw.trim().toLowerCase();

/** A plain-words problem with a username, or null when it looks fine. The API has the final say. */
export function usernameProblem(raw: string): string | null {
  const value = normaliseUsername(raw);
  if (value === "") return "Choose a username";
  if (!USERNAME_PATTERN.test(value)) {
    return "Use 3 to 30 letters, numbers, hyphens or underscores, starting with a letter or number";
  }
  return null;
}

export type UsernameStatus = "idle" | "checking" | "available" | "taken" | "invalid";

/**
 * Asks the API whether a username is free, a moment after the person stops typing. `own` is the person's
 * current username on the profile page, which is of course allowed.
 */
export function useUsernameAvailability(raw: string, own?: string | null): UsernameStatus {
  const value = normaliseUsername(raw);
  const [status, setStatus] = useState<UsernameStatus>("idle");

  useEffect(() => {
    if (value === "" || value === own) {
      setStatus("idle");
      return;
    }
    if (usernameProblem(value) !== null) {
      setStatus("invalid");
      return;
    }
    setStatus("checking");
    let cancelled = false;
    const timer = setTimeout(() => {
      void api.auth.usernameAvailable(value).then((r) => {
        if (cancelled) return;
        // A failed check says nothing: leave it to the server when the form is sent.
        setStatus(r.ok ? (r.data.available ? "available" : "taken") : "idle");
      });
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [value, own]);

  return status;
}

/** Tidies a comma- or line-separated list into labels: trimmed, de-duplicated without regard to case. */
export function parseTags(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[,\n]/)) {
    const tag = part.trim();
    if (tag === "" || seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    out.push(tag);
  }
  return out;
}

export const LANGUAGE_LABEL = { en: "English", rw: "Kinyarwanda", fr: "Français" } as const;

/** Time zones the browser knows, with Kigali first. Falls back to a short list on very old browsers. */
export function timeZoneOptions(): string[] {
  const all =
    typeof Intl.supportedValuesOf === "function"
      ? Intl.supportedValuesOf("timeZone")
      : ["Africa/Kigali", "Africa/Nairobi", "Africa/Johannesburg", "Europe/London", "UTC"];
  return ["Africa/Kigali", ...all.filter((z) => z !== "Africa/Kigali")];
}

/** "Learner · Professional" */
export function categoryLine(profile: PublicProfile): string {
  return profile.categories.map((c) => CATEGORY_LABEL[c]).join(" · ");
}

export function placeLine(profile: PublicProfile): string {
  return [profile.city, profile.country === null ? null : countryName(profile.country)]
    .filter((x): x is string => x !== null && x !== "")
    .join(", ");
}
