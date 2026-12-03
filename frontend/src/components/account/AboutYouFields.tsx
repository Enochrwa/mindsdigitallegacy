import { useEffect, useState } from "react";
import { CATEGORY_LABEL, ACCOUNT_CATEGORIES } from "@/lib/api";
import type { AccountCategory } from "@/lib/api";
import { countryOptions } from "@/lib/countries";
import type { CountryOption } from "@/lib/countries";
import { normaliseUsername, useUsernameAvailability } from "@/lib/profile";
import { Field } from "@/components/auth/AuthShell";
import { inputClass } from "@/components/auth/helpers";

export interface AboutYou {
  username: string;
  country: string;
  categories: AccountCategory[];
}

/**
 * Country names come from `Intl`, whose data (and sort order) differ a little between the server's Node and the
 * visitor's browser. Rendering them on the server would not match what the browser draws and React would
 * discard the page and start over. So the first render, on both sides, has only Rwanda, and the full list
 * appears right after the page loads.
 */
const FIRST_PAINT: CountryOption[] = [{ code: "RW", name: "Rwanda" }];

/**
 * The three things an account needs besides a name and sign-in: a username, a country and what the person
 * is here for. Shared by email sign-up and by the "finish signing up" step after a provider such as Google or GitHub. The
 * categories only describe the person; they never give access to anything.
 */
export function AboutYouFields({
  value,
  errors,
  onChange,
  ownUsername,
}: {
  value: AboutYou;
  errors: Partial<Record<keyof AboutYou, string | undefined>>;
  onChange: (next: AboutYou) => void;
  /** The username the person already has, which is of course allowed. */
  ownUsername?: string | null;
}) {
  const status = useUsernameAvailability(value.username, ownUsername);
  const [countries, setCountries] = useState<CountryOption[]>(FIRST_PAINT);
  useEffect(() => setCountries(countryOptions()), []);
  const toggle = (c: AccountCategory) =>
    onChange({
      ...value,
      categories: value.categories.includes(c)
        ? value.categories.filter((x) => x !== c)
        : [...value.categories, c],
    });

  const hint =
    status === "checking"
      ? "Checking…"
      : status === "available"
        ? "That username is free."
        : status === "taken"
          ? "That username is not available. Try another."
          : "Letters, numbers, hyphens and underscores. This is how others find you.";

  return (
    <>
      <Field label="Username" error={errors.username}>
        <input
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={30}
          value={value.username}
          onChange={(e) => onChange({ ...value, username: normaliseUsername(e.target.value) })}
          aria-describedby="username-hint"
          className={inputClass}
        />
        <span
          id="username-hint"
          aria-live="polite"
          className={`mt-1 block text-xs font-normal ${
            status === "taken" ? "text-destructive" : "text-muted-foreground"
          }`}
        >
          {hint}
        </span>
      </Field>

      <Field label="Country" error={errors.country}>
        <select
          value={value.country}
          onChange={(e) => onChange({ ...value, country: e.target.value })}
          autoComplete="country"
          className={inputClass}
        >
          <option value="">Select…</option>
          {countries.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>

      <fieldset>
        <legend className="text-sm font-semibold">What brings you to MDL?</legend>
        <p className="mt-1 text-xs text-muted-foreground">
          Choose all that apply. You can change this later.
        </p>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {ACCOUNT_CATEGORIES.map((c) => (
            <label
              key={c}
              className="flex items-center gap-2.5 rounded-lg border border-border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5"
            >
              <input
                type="checkbox"
                checked={value.categories.includes(c)}
                onChange={() => toggle(c)}
                className="h-4 w-4"
              />
              {CATEGORY_LABEL[c]}
            </label>
          ))}
        </div>
        {errors.categories && (
          <span className="mt-1 block text-xs text-destructive">{errors.categories}</span>
        )}
      </fieldset>
    </>
  );
}
