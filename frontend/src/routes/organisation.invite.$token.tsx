import { useState } from "react";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { AuthShell, Notice } from "@/components/auth/AuthShell";
import { authHead, failureText } from "@/components/auth/helpers";
import { acceptInvitation, previewInvitation } from "@/lib/delivery";
import { useSession } from "@/lib/session";

export const Route = createFileRoute("/organisation/invite/$token")({
  head: authHead("Join your group"),
  component: InvitePage,
});

function InvitePage() {
  const { token } = Route.useParams();
  const session = useSession();
  const preview = useQuery({
    queryKey: ["organisation-invite", token],
    retry: false,
    staleTime: Infinity,
    queryFn: async () => {
      const r = await previewInvitation(token);
      if (!r.ok) throw new Error(r.reason);
      return r.data;
    },
  });
  const [choice, setChoice] = useState<"" | "share" | "private">("");
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [problem, setProblem] = useState("");

  if (preview.isPending || session.status === "loading")
    return (
      <AuthShell eyebrow="Group training" title="Join your group">
        <p className="text-sm text-muted-foreground" role="status">
          Loading…
        </p>
      </AuthShell>
    );
  if (preview.isError)
    return (
      <AuthShell eyebrow="Group training" title="This invitation is no longer valid">
        <p className="text-sm text-muted-foreground">
          It may have been withdrawn, already used, or expired. Please ask the person who invited
          you to send a new one.
        </p>
      </AuthShell>
    );
  const { organisationName, courses } = preview.data;

  if (state === "done")
    return (
      <AuthShell eyebrow="Group training" title={`Welcome to ${organisationName}`}>
        <p className="text-sm text-muted-foreground">
          You are in. {courses.length > 0 ? "Your courses are ready in My learning. " : ""}You can
          change what {organisationName} may see, or leave the group, at any time from your account.
        </p>
        <div className="mt-4 flex gap-3">
          <Button asChild>
            <Link to="/learning">Go to my learning</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/account/organisations">My groups</Link>
          </Button>
        </div>
      </AuthShell>
    );

  const intro = (
    <p className="text-sm text-muted-foreground">
      {organisationName} has asked Minds Digital Legacy to train its team
      {courses.length > 0 ? ` in: ${courses.join(", ")}` : ""}.
    </p>
  );

  if (session.status !== "authenticated")
    return (
      <AuthShell eyebrow="Group training" title={`Join ${organisationName}`}>
        {intro}
        <p className="mt-3 text-sm">
          Sign in, or create an account, using the email address this invitation was sent to. Then
          open the link in your email again.
        </p>
        <div className="mt-4 flex gap-3">
          <Button asChild>
            <Link to="/login">Sign in</Link>
          </Button>
          <Button asChild variant="outline">
            <Link to="/register">Create an account</Link>
          </Button>
        </div>
      </AuthShell>
    );

  const accept = async () => {
    if (choice === "") return;
    setState("busy");
    setProblem("");
    const r = await acceptInvitation(token, choice === "share");
    if (r.ok) setState("done");
    else {
      setState("idle");
      setProblem(
        r.reason === "rejected" && r.status === 404
          ? "This invitation is not for the account you are signed in with, or it is no longer valid."
          : r.reason === "rejected" && r.code === "EMAIL_NOT_VERIFIED"
            ? "Please confirm your email address first, then try again."
            : failureText(r.reason),
      );
    }
  };

  return (
    <AuthShell eyebrow="Group training" title={`Join ${organisationName}`}>
      {intro}
      <fieldset className="mt-5">
        <legend className="text-sm font-medium">May {organisationName} see your progress?</legend>
        <p className="mt-1 text-xs text-muted-foreground">
          If you say yes, they can see your name, the courses you take, your quiz results and your
          certificates. If you say no, they only know that you joined. You can change this later.
        </p>
        <div className="mt-3 space-y-2 text-sm">
          <label className="flex items-start gap-2">
            <input
              type="radio"
              name="share"
              className="mt-1"
              checked={choice === "share"}
              onChange={() => setChoice("share")}
            />
            Yes, share my progress with {organisationName}
          </label>
          <label className="flex items-start gap-2">
            <input
              type="radio"
              name="share"
              className="mt-1"
              checked={choice === "private"}
              onChange={() => setChoice("private")}
            />
            No, keep my progress private
          </label>
        </div>
      </fieldset>
      {problem !== "" ? (
        <div className="mt-4">
          <Notice kind="error">{problem}</Notice>
        </div>
      ) : null}
      <Button
        className="mt-5"
        disabled={choice === "" || state === "busy"}
        onClick={() => void accept()}
      >
        Join the group
      </Button>
    </AuthShell>
  );
}
