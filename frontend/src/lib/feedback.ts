import { request } from "./api";

/** Kinds of feedback, in the words a learner would use. The values match the API. */
export const FEEDBACK_KINDS = [
  { id: "bug", label: "Something is broken", hint: "A page, a video or a button did not work." },
  { id: "idea", label: "I have an idea", hint: "Something that would make this better." },
  { id: "content", label: "About a lesson", hint: "A lesson was unclear, wrong or too hard." },
  { id: "praise", label: "Something went well", hint: "Tell us what to keep doing." },
  { id: "other", label: "Something else", hint: "Anything that does not fit above." },
] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number]["id"];

export const MESSAGE_MIN = 5;
export const MESSAGE_MAX = 2000;

/** Why the message cannot be sent yet, or null when it can. Mirrors the API's limits. */
export function messageIssue(message: string): string | null {
  const text = message.trim();
  if (text.length < MESSAGE_MIN) return "Tell us a little more (at least a few words).";
  if (text.length > MESSAGE_MAX) return `Please keep it under ${String(MESSAGE_MAX)} characters.`;
  return null;
}

/**
 * The page path to send with feedback: this site's path only. Query strings are dropped (they can hold
 * tokens or codes) and anything the API would refuse falls back to "/".
 */
export function feedbackPath(pathname: string): string {
  const path = pathname.split(/[?#]/)[0] ?? "/";
  return /^\/(?!\/)[A-Za-z0-9/_\-.$]{0,150}$/.test(path) ? path : "/";
}

export interface FeedbackInput {
  category: FeedbackKind;
  rating?: number;
  message: string;
  path: string;
}

export const feedbackApi = {
  send: (input: FeedbackInput) => request<{ status: string }>("POST", "/feedback", input),
};
