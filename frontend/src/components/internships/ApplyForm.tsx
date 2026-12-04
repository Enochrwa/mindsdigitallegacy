import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PRIVACY_NOTICE_VERSION } from "@/lib/api";
import type { Profile } from "@/lib/api";
import { useSession } from "@/lib/session";
import {
  KEYS,
  STATEMENT_MAX,
  answerList,
  applyFailureText,
  dayInput,
  internshipsApi,
  linkProblem,
  parseLinks,
  statementProblem,
  unanswered,
} from "@/lib/internships";
import type { Draft, InternshipProfile, PostingView } from "@/lib/internships";
import { ScreeningFields } from "./ScreeningFields";

const fieldCls =
  "mt-1 w-full rounded-md border border-input bg-background px-3 py-2.5 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-ring/30";

const DRAFT_DELAY_MS = 1500;

function Panel({ children }: { children: React.ReactNode }) {
  return <div className="rounded-xl border border-border bg-card p-6 shadow-card">{children}</div>;
}

/** The application panel. Anyone can read a posting, but applying needs a verified, signed-in account. */
export function ApplyForm({
  posting,
  applied = null,
}: {
  posting: PostingView;
  applied?: { id: string; status: string } | null;
}) {
  const session = useSession();
  const [done, setDone] = useState(false);

  if (session.status === "loading") {
    return (
      <Panel>
        <p role="status" className="text-muted-foreground">
          Loading…
        </p>
      </Panel>
    );
  }

  if (session.status === "anonymous") {
    return (
      <Panel>
        <h2 className="text-xl font-bold text-primary">Sign in to apply</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          You need an MDL account with a verified email address. It is free, and it lets you follow
          your application.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button asChild variant="gold">
            <Link to="/login">Sign in</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/register">Create an account</Link>
          </Button>
        </div>
      </Panel>
    );
  }

  const user = session.user;
  if (!user.emailVerified) {
    return (
      <Panel>
        <h2 className="text-xl font-bold text-primary">Verify your email first</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Open the email we sent you and follow the link, then come back to apply.
        </p>
      </Panel>
    );
  }
  if (user.ageBracket === "under_16") {
    return (
      <Panel>
        <h2 className="text-xl font-bold text-primary">Internships start at 16</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Our internships are for people aged 16 and over. You are welcome to keep learning in the
          free MDL Digital Academy.
        </p>
        <Button asChild variant="outline" className="mt-4">
          <Link to="/courses">Browse courses</Link>
        </Button>
      </Panel>
    );
  }

  if (done) {
    return (
      <Panel>
        <CheckCircle2 className="h-8 w-8 text-success" aria-hidden />
        <h2 className="mt-3 text-xl font-bold text-primary">Application received</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Thank you. We sent a confirmation to your email. Receiving it does not guarantee a place:
          we can only accept interns when we have a suitable project and a supervisor. You can
          follow the status of your application at any time.
        </p>
        <Button asChild variant="gold" className="mt-4">
          <Link to="/account/internships">See my applications</Link>
        </Button>
      </Panel>
    );
  }

  if (applied !== null && applied.status !== "withdrawn") {
    return (
      <Panel>
        <CheckCircle2 className="h-8 w-8 text-success" aria-hidden />
        <h2 className="mt-3 text-xl font-bold text-primary">You have already applied</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Follow your application, and any message from our team, in My internships.
        </p>
        <Button asChild variant="gold" className="mt-4">
          <Link to="/account/internships">See my applications</Link>
        </Button>
      </Panel>
    );
  }

  return <LoadedForm posting={posting} user={user} onDone={() => setDone(true)} />;
}

/** Waits for the saved draft and profile, so the form never overwrites what the person typed earlier. */
function LoadedForm({
  posting,
  user,
  onDone,
}: {
  posting: PostingView;
  user: Profile;
  onDone: () => void;
}) {
  const draft = useQuery({
    queryKey: [...KEYS.draft(posting.slug), user.email],
    retry: false,
    gcTime: 0,
    queryFn: async () => {
      const r = await internshipsApi.draft(posting.slug);
      return r.ok ? r.data.draft : null;
    },
  });
  const profile = useQuery({
    queryKey: [...KEYS.profile, user.email],
    retry: false,
    queryFn: async () => {
      const r = await internshipsApi.profile();
      return r.ok ? r.data.profile : null;
    },
  });
  if (draft.isPending || profile.isPending) {
    return (
      <Panel>
        <p role="status" className="text-muted-foreground">
          Loading your application…
        </p>
      </Panel>
    );
  }
  return (
    <Fields
      posting={posting}
      user={user}
      draft={draft.data ?? null}
      profile={profile.data ?? null}
      onDone={onDone}
    />
  );
}

function Fields({
  posting,
  user,
  draft,
  profile,
  onDone,
}: {
  posting: PostingView;
  user: Profile;
  draft: Draft | null;
  profile: InternshipProfile | null;
  onDone: () => void;
}) {
  const client = useQueryClient();
  const [statement, setStatement] = useState(draft?.statement ?? profile?.about ?? "");
  const [linksText, setLinksText] = useState((draft?.links ?? profile?.links ?? []).join("\n"));
  const [availableFrom, setAvailableFrom] = useState(
    dayInput(draft?.availableFrom ?? profile?.availableFrom),
  );
  const [answers, setAnswers] = useState<Record<string, string>>(() =>
    Object.fromEntries((draft?.answers ?? []).map((a) => [a.questionId, a.answer])),
  );
  const [useProfile, setUseProfile] = useState(profile !== null);
  const [under18, setUnder18] = useState(false);
  const [guardian, setGuardian] = useState({ name: "", relationship: "", contact: "" });
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftState, setDraftState] = useState<"idle" | "saved" | "failed">("idle");

  // Only the person's own typing is saved: opening a posting must not create a draft.
  const dirty = useRef(false);
  const stopped = useRef(false);
  const touch = () => {
    dirty.current = true;
  };

  const saveDraft = useCallback(async () => {
    if (!dirty.current || stopped.current) return;
    // Guardian details are deliberately never part of a draft.
    const r = await internshipsApi.saveDraft(posting.slug, {
      statement,
      links: parseLinks(linksText).slice(0, 5),
      answers: answerList(posting.screeningQuestions, answers),
      ...(availableFrom === "" ? {} : { availableFrom }),
    });
    setDraftState(r.ok ? "saved" : "failed");
  }, [posting, statement, linksText, answers, availableFrom]);

  useEffect(() => {
    const timer = setTimeout(() => void saveDraft(), DRAFT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [saveDraft]);

  const discard = async () => {
    dirty.current = false;
    await internshipsApi.deleteDraft(posting.slug);
    setStatement("");
    setLinksText("");
    setAnswers({});
    setAvailableFrom("");
    setDraftState("idle");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const links = parseLinks(linksText);
    const missing = unanswered(posting.screeningQuestions, answers);
    const problem =
      statementProblem(statement) ??
      linkProblem(links) ??
      (missing === null ? null : `Please answer: ${missing.label}`) ??
      (under18 &&
      (guardian.name.trim().length < 2 ||
        guardian.relationship.trim().length < 2 ||
        guardian.contact.trim().length < 5)
        ? "Please fill in your parent or guardian's name, relationship and contact."
        : null) ??
      (consent ? null : "Please accept the privacy notice to apply.");
    if (problem !== null) {
      setError(problem);
      return;
    }
    setBusy(true);
    stopped.current = true; // a late autosave must not bring the draft back
    const result = await internshipsApi.apply(posting.slug, {
      statement: statement.trim(),
      links,
      ...(availableFrom === "" ? {} : { availableFrom }),
      answers: answerList(posting.screeningQuestions, answers),
      useProfile,
      under18,
      ...(under18
        ? {
            guardian: {
              name: guardian.name.trim(),
              relationship: guardian.relationship.trim(),
              contact: guardian.contact.trim(),
            },
          }
        : {}),
      consent: true,
      privacyNoticeVersion: PRIVACY_NOTICE_VERSION,
    });
    setBusy(false);
    if (result.ok) {
      onDone();
      await Promise.all([
        client.invalidateQueries({ queryKey: KEYS.mine }),
        client.invalidateQueries({ queryKey: KEYS.posting(posting.slug) }),
      ]);
      return;
    }
    stopped.current = false;
    setError(
      applyFailureText(result.reason === "rejected" ? result.code : undefined, result.reason),
    );
  };

  return (
    <form
      onSubmit={(e) => void submit(e)}
      onChange={touch}
      noValidate
      className="rounded-xl border border-border bg-card p-6 shadow-card"
    >
      <h2 className="text-xl font-bold text-primary">Apply for this internship</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Applying as {user.displayName}. Fields marked * are required.
      </p>
      {draft !== null && draft.statement !== "" && (
        <p className="mt-3 rounded-md border border-border bg-muted p-3 text-sm">
          We kept what you wrote last time.{" "}
          <button type="button" className="font-medium underline" onClick={() => void discard()}>
            Start again
          </button>
        </p>
      )}

      <div className="mt-5 space-y-5">
        {profile !== null ? (
          <label className="flex items-start gap-3 rounded-md border border-border p-4 text-sm">
            <input
              type="checkbox"
              className="mt-1 h-4 w-4"
              checked={useProfile}
              onChange={(e) => setUseProfile(e.target.checked)}
            />
            <span>
              <span className="font-medium">Include my internship profile</span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                {profile.headline || "Your education and skills"}. Reviewers see a copy as it is
                today.
              </span>
            </span>
          </label>
        ) : (
          <p className="rounded-md border border-dashed border-border p-4 text-sm">
            Tip:{" "}
            <Link to="/account/internships" className="font-medium text-primary underline">
              fill in your internship profile
            </Link>{" "}
            once and reuse it for every application.
          </p>
        )}

        <label className="block text-sm font-medium">
          Why do you want this internship, and what can you already do? *
          <textarea
            className={`${fieldCls} min-h-40`}
            value={statement}
            onChange={(e) => setStatement(e.target.value)}
            maxLength={STATEMENT_MAX}
            aria-describedby="statement-count"
            required
          />
          <span
            id="statement-count"
            className="mt-1 block text-xs font-normal text-muted-foreground"
          >
            {statement.trim().length} / {STATEMENT_MAX} characters (at least 50)
          </span>
        </label>

        <ScreeningFields
          questions={posting.screeningQuestions}
          answers={answers}
          onChange={(id, value) => {
            touch();
            setAnswers((cur) => ({ ...cur, [id]: value }));
          }}
        />

        <label className="block text-sm font-medium">
          Links to your work (optional, one per line)
          <textarea
            className={`${fieldCls} min-h-24 font-mono`}
            value={linksText}
            onChange={(e) => setLinksText(e.target.value)}
            placeholder="https://github.com/your-name"
            aria-describedby="links-help"
          />
          <span id="links-help" className="mt-1 block text-xs font-normal text-muted-foreground">
            Up to 5 links. They must start with https://
          </span>
        </label>

        <label className="block text-sm font-medium">
          When could you start? (optional)
          <input
            type="date"
            className={fieldCls}
            value={availableFrom}
            onChange={(e) => setAvailableFrom(e.target.value)}
          />
        </label>

        {posting.minAge === 16 && (
          <div className="rounded-md border border-border p-4">
            <label className="flex items-start gap-3 text-sm font-medium">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4"
                checked={under18}
                onChange={(e) => setUnder18(e.target.checked)}
              />
              <span>
                I am under 18
                <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                  We will ask your parent or guardian to confirm before any placement starts.
                </span>
              </span>
            </label>
            {under18 && (
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                <label className="block text-sm font-medium">
                  Parent or guardian name *
                  <input
                    className={fieldCls}
                    value={guardian.name}
                    maxLength={100}
                    onChange={(e) => setGuardian({ ...guardian, name: e.target.value })}
                  />
                </label>
                <label className="block text-sm font-medium">
                  Relationship *
                  <input
                    className={fieldCls}
                    value={guardian.relationship}
                    maxLength={50}
                    onChange={(e) => setGuardian({ ...guardian, relationship: e.target.value })}
                  />
                </label>
                <label className="block text-sm font-medium">
                  Phone or email *
                  <input
                    className={fieldCls}
                    value={guardian.contact}
                    maxLength={150}
                    onChange={(e) => setGuardian({ ...guardian, contact: e.target.value })}
                  />
                </label>
              </div>
            )}
          </div>
        )}

        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
          />
          <span>
            I agree that MDL may store and use my application to consider me for this internship, as
            described in the{" "}
            <Link to="/privacy" className="font-medium text-primary underline">
              privacy notice
            </Link>
            .
          </span>
        </label>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-5 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button type="submit" variant="gold" size="lg" disabled={busy}>
          {busy ? "Sending…" : "Submit application"}
        </Button>
        <p role="status" className="text-xs text-muted-foreground">
          {draftState === "saved" ? "Draft saved" : ""}
          {draftState === "failed" ? "Draft not saved" : ""}
        </p>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">{posting.notice}</p>
    </form>
  );
}
