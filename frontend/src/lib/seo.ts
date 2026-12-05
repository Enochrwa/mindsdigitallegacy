/**
 * Link previews (WhatsApp, LinkedIn, Facebook, X). Crawlers need an absolute image address, and the root route
 * deliberately sets no image (every page without its own would inherit it), so each page that wants a preview
 * asks for one here. Without VITE_SITE_URL no image tags are written at all: a broken preview is worse than none.
 */
const SITE: string = ((import.meta.env["VITE_SITE_URL"] as string | undefined) ?? "")
  .trim()
  .replace(/\/+$/, "");

/** Cards in public/og/, made by scripts/make-og-cards.py. A test checks that each file exists and is 1200 x 630. */
export const OG_CARDS = [
  "default",
  "invite",
  "course-introduction-to-computers",
  "course-internet-and-email",
] as const;
export type OgCard = (typeof OG_CARDS)[number];

/** The card for a course, or the general one for a course that has none yet. */
export function courseCard(slug: string): OgCard {
  const name = `course-${slug}`;
  return (OG_CARDS as readonly string[]).includes(name) ? (name as OgCard) : "default";
}

type Meta =
  { title: string } | { name: string; content: string } | { property: string; content: string };

export function previewMeta(
  input: { title: string; description: string; card: OgCard; path?: string },
  site: string = SITE,
): Meta[] {
  const meta: Meta[] = [
    { property: "og:title", content: input.title },
    { property: "og:description", content: input.description },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: input.title },
    { name: "twitter:description", content: input.description },
  ];
  if (site === "") return meta;
  const image = `${site}/og/${input.card}.png`;
  if (input.path !== undefined) meta.push({ property: "og:url", content: `${site}${input.path}` });
  meta.push(
    { property: "og:image", content: image },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
    { property: "og:image:alt", content: input.title },
    { name: "twitter:image", content: image },
  );
  return meta;
}
