import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Notice } from "@/components/auth/AuthShell";
import { Switch } from "@/components/ui/switch";
import { failureText } from "@/components/auth/helpers";
import { api, SHAREABLE_FIELDS } from "@/lib/api";
import type { Notifications, Privacy, Profile, ShareableField, Visibility } from "@/lib/api";
import { useRefreshSession } from "@/lib/session";

type Message = { kind: "error" | "success"; text: string } | null;

const VISIBILITY: { value: Visibility; title: string; text: string }[] = [
  {
    value: "public",
    title: "Public",
    text: "Anyone can see your profile, even without an account.",
  },
  { value: "members", title: "Signed-in members", text: "Only people who are signed in to MDL." },
  { value: "private", title: "Private", text: "Only you. You will not appear in search." },
];

const FIELD_LABEL: Record<ShareableField, string> = {
  email: "Email address",
  phone: "Phone number",
  bio: "About you",
  organization: "Organization",
  city: "City",
  skills: "Skills",
  interests: "Interests",
};

export function PrivacySection({ user }: { user: Profile }) {
  const refresh = useRefreshSession();
  const [privacy, setPrivacy] = useState<Privacy>(user.privacy);
  const [notes, setNotes] = useState<Notifications>(user.notifications);
  const [message, setMessage] = useState<Message>(null);
  const marketing = user.consents.some((c) => c.type === "marketing" && c.withdrawnAt === null);
  const young = user.ageBracket === "under_16";

  /** Saves straight away and shows what the server kept (it may tighten a choice, for example for under-16s). */
  const savePrivacy = async (change: Parameters<typeof api.users.updatePrivacy>[0]) => {
    setMessage(null);
    const before = privacy;
    setPrivacy({
      ...privacy,
      ...change,
      show: { ...privacy.show, ...(change.show ?? {}) },
    });
    const r = await api.users.updatePrivacy(change);
    if (r.ok) {
      setPrivacy(r.data.privacy);
      await refresh();
    } else {
      setPrivacy(before);
      setMessage({ kind: "error", text: failureText(r.reason) });
    }
  };

  const saveNotes = async (change: Partial<Notifications>) => {
    setMessage(null);
    const before = notes;
    setNotes({ ...notes, ...change });
    const r = await api.users.updateNotifications(change);
    if (r.ok) setNotes(r.data.notifications);
    else {
      setNotes(before);
      setMessage({ kind: "error", text: failureText(r.reason) });
    }
  };

  const toggleMarketing = async (granted: boolean) => {
    setMessage(null);
    const r = await api.users.setMarketingConsent(granted);
    if (r.ok) await refresh();
    else setMessage({ kind: "error", text: failureText(r.reason) });
  };

  return (
    <div className="space-y-10">
      {message && <Notice kind={message.kind}>{message.text}</Notice>}

      <section aria-labelledby="vis-h">
        <h2 id="vis-h" className="font-bold text-primary">
          Who can see your profile
        </h2>
        {young && (
          <p className="mt-2 text-sm text-muted-foreground">
            Because you are under 16, your profile stays private and your contact details are never
            shown.
          </p>
        )}
        <div role="radiogroup" aria-labelledby="vis-h" className="mt-3 grid gap-2 sm:grid-cols-3">
          {VISIBILITY.map((v) => (
            <label
              key={v.value}
              className={`cursor-pointer rounded-lg border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-primary/5 ${
                young && v.value !== "private" ? "opacity-50" : ""
              }`}
            >
              <input
                type="radio"
                name="visibility"
                className="sr-only"
                checked={privacy.visibility === v.value}
                disabled={young && v.value !== "private"}
                onChange={() => void savePrivacy({ visibility: v.value })}
              />
              <span className="block font-semibold">{v.title}</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">{v.text}</span>
            </label>
          ))}
        </div>
        {user.username !== null && privacy.visibility !== "private" && (
          <p className="mt-3 text-sm">
            <Link
              to="/members/$username"
              params={{ username: user.username }}
              className="font-medium text-primary underline"
            >
              See how your profile looks to others
            </Link>
          </p>
        )}
      </section>

      <section aria-labelledby="disc-h">
        <h2 id="disc-h" className="font-bold text-primary">
          Discovery
        </h2>
        <div className="mt-3 space-y-3">
          <Row
            title="Let members find me in search"
            text="Your name and username can appear when someone searches the member directory."
            checked={privacy.discoverable && privacy.visibility !== "private"}
            disabled={privacy.visibility === "private"}
            onChange={(v) => void savePrivacy({ discoverable: v })}
          />
          <Row
            title="Show when I am online"
            text="People who can see your profile can see whether you were recently active."
            checked={privacy.showOnlineStatus}
            disabled={privacy.visibility === "private"}
            onChange={(v) => void savePrivacy({ showOnlineStatus: v })}
          />
        </div>
      </section>

      <section aria-labelledby="fields-h">
        <h2 id="fields-h" className="font-bold text-primary">
          What your profile shows
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Your name, username and country are always part of your profile. Choose which of these to
          add. Email and phone are hidden unless you turn them on.
        </p>
        <div className="mt-3 space-y-3">
          {SHAREABLE_FIELDS.map((f) => (
            <Row
              key={f}
              title={FIELD_LABEL[f]}
              checked={privacy.show[f]}
              disabled={
                privacy.visibility === "private" || (young && (f === "email" || f === "phone"))
              }
              onChange={(v) => void savePrivacy({ show: { [f]: v } })}
            />
          ))}
        </div>
      </section>

      <section aria-labelledby="note-h">
        <h2 id="note-h" className="font-bold text-primary">
          Notifications
        </h2>
        <div className="mt-3 space-y-3">
          <Row
            title="Email"
            text="Updates about your courses, applications and account activity."
            checked={notes.email}
            onChange={(v) => void saveNotes({ email: v })}
          />
          <Row
            title="In the app"
            text="Notices shown here when you are signed in."
            checked={notes.inApp}
            onChange={(v) => void saveNotes({ inApp: v })}
          />
          <Row
            title="Push"
            text="Alerts on your phone or browser, if you install the app."
            checked={notes.push}
            onChange={(v) => void saveNotes({ push: v })}
          />
          <Row
            title="News and offers"
            text="Courses, internships and events. Separate from account messages."
            checked={marketing}
            onChange={(v) => void toggleMarketing(v)}
          />
          <Row
            title="Security alerts"
            text="Password, email, sign-in and device changes. Always on to keep your account safe."
            checked
            disabled
            onChange={() => undefined}
          />
        </div>
      </section>
    </div>
  );
}

function Row({
  title,
  text,
  checked,
  disabled,
  onChange,
}: {
  title: string;
  text?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-border p-3">
      <div className="text-sm">
        <p className="font-semibold">{title}</p>
        {text && <p className="mt-0.5 text-muted-foreground">{text}</p>}
      </div>
      <Switch
        checked={checked}
        disabled={disabled === true}
        onCheckedChange={onChange}
        aria-label={title}
      />
    </div>
  );
}
