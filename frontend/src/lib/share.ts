/**
 * Ready-made share messages (Sprint 7, P7). The growth rules in doc 10: pre-written, honest, editable, no fake
 * urgency and no pressure. Each message says plainly that using the link also helps the sender unlock courses,
 * so a friend is never surprised by it. Plain links only: no SDKs, no tracking scripts.
 */
export const CHANNELS = [
  { id: "whatsapp", label: "WhatsApp" },
  { id: "linkedin", label: "LinkedIn" },
  { id: "x", label: "X" },
  { id: "facebook", label: "Facebook" },
  { id: "instagram", label: "Instagram" },
  { id: "telegram", label: "Telegram" },
  { id: "email", label: "Email" },
] as const;
export type ChannelId = (typeof CHANNELS)[number]["id"];

const DISCLOSURE = "Using my link also helps me unlock more free courses.";

/** The starting text for a channel. The person can change every word before sharing. */
export function messageFor(channel: ChannelId, url: string): string {
  switch (channel) {
    case "whatsapp":
    case "telegram":
      return `Hi! I'm learning practical digital skills for free with Minds Digital Legacy. If you'd like to learn too, you can join here: ${url}\n${DISCLOSURE}`;
    case "linkedin":
      return `I'm building my digital skills with Minds Digital Legacy, a Rwandan platform with free, practical courses. If you're looking to learn too, you can join here: ${url}\n${DISCLOSURE}`;
    case "x":
      return `I'm learning practical digital skills for free with Minds Digital Legacy. Join me: ${url}`;
    case "facebook":
      return `I'm learning practical digital skills for free with Minds Digital Legacy, and I'd like to learn alongside people I know. You can join here: ${url}\n${DISCLOSURE}`;
    case "instagram":
      return `Learning practical digital skills for free with Minds Digital Legacy. If you want to learn too, the link is here: ${url}\n${DISCLOSURE}`;
    case "email":
      return `Hello,\n\nI'm learning practical digital skills for free with Minds Digital Legacy and thought you might like it too. You can create an account here:\n${url}\n\n${DISCLOSURE}\n`;
  }
}

/** X counts every address as 23 characters whatever its length. */
export const X_LIMIT = 280;
export function xLength(text: string, url: string): number {
  return text.split(url).join("x".repeat(23)).length;
}

/**
 * Where the button goes, or null when the site cannot post for the person (Instagram has no web share, and
 * Facebook ignores any text we send, so for those the text is copied instead).
 */
export function shareHref(channel: ChannelId, text: string, url: string): string | null {
  const t = encodeURIComponent(text);
  const u = encodeURIComponent(url);
  switch (channel) {
    case "whatsapp":
      return `https://wa.me/?text=${t}`;
    case "linkedin":
      return `https://www.linkedin.com/sharing/share-offsite/?url=${u}`;
    case "x":
      return `https://twitter.com/intent/tweet?text=${t}`;
    case "facebook":
      return `https://www.facebook.com/sharer/sharer.php?u=${u}`;
    case "telegram":
      return `https://t.me/share/url?url=${u}&text=${encodeURIComponent(text.replace(url, "").trim())}`;
    case "email":
      return `mailto:?subject=${encodeURIComponent("Free digital skills courses")}&body=${t}`;
    case "instagram":
      return null;
  }
}

/** What to tell the person about a channel that cannot be filled in for them. */
export const CHANNEL_NOTE: Partial<Record<ChannelId, string>> = {
  instagram:
    "Instagram does not let websites post for you. Copy the text, then paste it into a story (with a link sticker), your bio, or a message to a friend.",
  facebook:
    "Facebook shares the link only and ignores our text. Copy the message below if you want to paste it into your post.",
  linkedin:
    "LinkedIn shares the link only and ignores our text. Copy the message below if you want to paste it into your post.",
};
