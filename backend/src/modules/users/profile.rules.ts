import { z } from "zod";
import { ACCOUNT_CATEGORIES, LANGUAGES, SKILL_LEVELS, VISIBILITIES } from "./users.types.js";

/**
 * Rules for the personal-information fields, shared by sign-up and the profile page so a value that is
 * accepted in one place is accepted in the other. Free text is trimmed and stripped of control characters
 * and angle brackets (the web app escapes everything anyway; this keeps odd text out of the database and
 * out of emails).
 */

const clean = (raw: string): string =>
  [...raw]
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return (code > 31 || ch === "\n") && code !== 127 && ch !== "<" && ch !== ">";
    })
    .join("")
    .replace(/[ \t]+/g, " ")
    .trim();

const text = (max: number, min = 0) =>
  z
    .string()
    .max(max * 2)
    .transform(clean)
    .pipe(z.string().min(min).max(max));

export const USERNAME_PATTERN = /^[a-z0-9][a-z0-9_-]{2,29}$/;

/** Names that could be mistaken for the organisation, its staff or its pages. */
const RESERVED = new Set([
  "admin",
  "administrator",
  "root",
  "support",
  "help",
  "staff",
  "mdl",
  "mindsdigitallegacy",
  "minds",
  "digital",
  "legacy",
  "api",
  "www",
  "mail",
  "email",
  "security",
  "system",
  "official",
  "moderator",
  "team",
  "info",
  "contact",
  "null",
  "undefined",
  "me",
  "account",
  "login",
  "register",
  "academy",
  "internships",
  "careers",
  "billing",
  "privacy",
  "terms",
]);

export const isReservedUsername = (name: string): boolean => RESERVED.has(name);

export const username = z
  .string()
  .max(60)
  .transform((v) => v.trim().toLowerCase())
  .pipe(
    z
      .string()
      .regex(
        USERNAME_PATTERN,
        "Use 3 to 30 letters, numbers, hyphens or underscores, starting with a letter or number.",
      )
      .refine((v) => !isReservedUsername(v), "That username is not available."),
  );

/**
 * ISO 3166-1 alpha-2: the 249 official codes, plus XK (Kosovo), which is widely used though not ISO-assigned.
 * An explicit list, not the runtime's region data, because that data also holds retired and special codes
 * ("UK", "SU", "ZZ", "EU"...) that are not countries a person lives in.
 */
const COUNTRY_CODES: ReadonlySet<string> = new Set([
  "AD",
  "AE",
  "AF",
  "AG",
  "AI",
  "AL",
  "AM",
  "AO",
  "AQ",
  "AR",
  "AS",
  "AT",
  "AU",
  "AW",
  "AX",
  "AZ",
  "BA",
  "BB",
  "BD",
  "BE",
  "BF",
  "BG",
  "BH",
  "BI",
  "BJ",
  "BL",
  "BM",
  "BN",
  "BO",
  "BQ",
  "BR",
  "BS",
  "BT",
  "BV",
  "BW",
  "BY",
  "BZ",
  "CA",
  "CC",
  "CD",
  "CF",
  "CG",
  "CH",
  "CI",
  "CK",
  "CL",
  "CM",
  "CN",
  "CO",
  "CR",
  "CU",
  "CV",
  "CW",
  "CX",
  "CY",
  "CZ",
  "DE",
  "DJ",
  "DK",
  "DM",
  "DO",
  "DZ",
  "EC",
  "EE",
  "EG",
  "EH",
  "ER",
  "ES",
  "ET",
  "FI",
  "FJ",
  "FK",
  "FM",
  "FO",
  "FR",
  "GA",
  "GB",
  "GD",
  "GE",
  "GF",
  "GG",
  "GH",
  "GI",
  "GL",
  "GM",
  "GN",
  "GP",
  "GQ",
  "GR",
  "GS",
  "GT",
  "GU",
  "GW",
  "GY",
  "HK",
  "HM",
  "HN",
  "HR",
  "HT",
  "HU",
  "ID",
  "IE",
  "IL",
  "IM",
  "IN",
  "IO",
  "IQ",
  "IR",
  "IS",
  "IT",
  "JE",
  "JM",
  "JO",
  "JP",
  "KE",
  "KG",
  "KH",
  "KI",
  "KM",
  "KN",
  "KP",
  "KR",
  "KW",
  "KY",
  "KZ",
  "LA",
  "LB",
  "LC",
  "LI",
  "LK",
  "LR",
  "LS",
  "LT",
  "LU",
  "LV",
  "LY",
  "MA",
  "MC",
  "MD",
  "ME",
  "MF",
  "MG",
  "MH",
  "MK",
  "ML",
  "MM",
  "MN",
  "MO",
  "MP",
  "MQ",
  "MR",
  "MS",
  "MT",
  "MU",
  "MV",
  "MW",
  "MX",
  "MY",
  "MZ",
  "NA",
  "NC",
  "NE",
  "NF",
  "NG",
  "NI",
  "NL",
  "NO",
  "NP",
  "NR",
  "NU",
  "NZ",
  "OM",
  "PA",
  "PE",
  "PF",
  "PG",
  "PH",
  "PK",
  "PL",
  "PM",
  "PN",
  "PR",
  "PS",
  "PT",
  "PW",
  "PY",
  "QA",
  "RE",
  "RO",
  "RS",
  "RU",
  "RW",
  "SA",
  "SB",
  "SC",
  "SD",
  "SE",
  "SG",
  "SH",
  "SI",
  "SJ",
  "SK",
  "SL",
  "SM",
  "SN",
  "SO",
  "SR",
  "SS",
  "ST",
  "SV",
  "SX",
  "SY",
  "SZ",
  "TC",
  "TD",
  "TF",
  "TG",
  "TH",
  "TJ",
  "TK",
  "TL",
  "TM",
  "TN",
  "TO",
  "TR",
  "TT",
  "TV",
  "TW",
  "TZ",
  "UA",
  "UG",
  "UM",
  "US",
  "UY",
  "UZ",
  "VA",
  "VC",
  "VE",
  "VG",
  "VI",
  "VN",
  "VU",
  "WF",
  "WS",
  "XK",
  "YE",
  "YT",
  "ZA",
  "ZM",
  "ZW",
]);
export const isCountryCode = (code: string): boolean => COUNTRY_CODES.has(code);
export const country = z
  .string()
  .max(5)
  .transform((v) => v.trim().toUpperCase())
  .pipe(z.string().refine(isCountryCode, "Choose a country from the list."));

export const isTimeZone = (name: string): boolean => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: name });
    return name.length <= 60;
  } catch {
    return false;
  }
};
export const timeZone = z.string().max(60).refine(isTimeZone, "Choose a time zone from the list.");

export const language = z.enum(LANGUAGES);
export const categories = z
  .array(z.enum(ACCOUNT_CATEGORIES))
  .min(1, "Choose at least one")
  .max(ACCOUNT_CATEGORIES.length)
  .transform((list) => [...new Set(list)]);

/** Digits with an optional leading +; spaces, dots, dashes and brackets are allowed on input and dropped. */
export const phone = z
  .string()
  .max(30)
  .transform((v) => v.replace(/[\s().-]/g, ""))
  .pipe(z.string().regex(/^\+?[0-9]{7,15}$/, "Enter a phone number such as +250 788 000 000."));

export const organization = text(100);
export const city = text(80);
export const bio = text(500);

const tag = text(40, 1);
/** Short labels, de-duplicated without regard to case. */
export const tagList = z
  .array(tag)
  .max(20)
  .transform((list) => {
    const seen = new Set<string>();
    return list.filter((t) => {
      const key = t.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  });

export const displayName = z
  .string()
  .trim()
  .min(2)
  .max(100)
  .transform(clean)
  .pipe(z.string().min(2));

/** Used when a provider or email gives no username: a valid, unreserved starting suggestion. */
export function suggestUsername(...sources: (string | undefined)[]): string {
  for (const source of sources) {
    if (source === undefined) continue;
    const base = source
      .split("@")[0]!
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24);
    if (base.length >= 3 && !isReservedUsername(base)) return base;
  }
  return "";
}

export const visibility = z.enum(VISIBILITIES);

/** The fields a person may change on the Personal Information page. Everything is optional; `null` clears. */
export const profilePatchSchema = z
  .strictObject({
    displayName,
    username,
    phone: phone.nullable(),
    country,
    language,
    timeZone,
    city: city.nullable(),
    organization: organization.nullable(),
    bio: bio.nullable(),
    skills: tagList,
    interests: tagList,
    skillLevel: z.enum(SKILL_LEVELS).nullable(),
    learningGoal: z.string().trim().max(200).nullable(),
    categories,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to change.");

export type ProfilePatch = z.infer<typeof profilePatchSchema>;
