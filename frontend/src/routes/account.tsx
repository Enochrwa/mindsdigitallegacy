import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AuthShell, Notice } from "@/components/auth/AuthShell";
import { authHead } from "@/components/auth/helpers";
import { DataSection } from "@/components/account/DataSection";
import { PrivacySection } from "@/components/account/PrivacySection";
import { ProfileSection } from "@/components/account/ProfileSection";
import { ReauthProvider } from "@/components/account/Reauth";
import { SecuritySection } from "@/components/account/SecuritySection";
import type { Profile } from "@/lib/api";
import { useSession, useSignOut } from "@/lib/session";

const TABS = ["profile", "privacy", "security", "data"] as const;
type Tab = (typeof TABS)[number];

export const Route = createFileRoute("/account")({
  head: authHead("My account"),
  // `tab` keeps people on the right page when they come back from signing in again with a provider.
  validateSearch: (s: Record<string, unknown>): { tab?: Tab } => {
    const tab = s["tab"];
    return TABS.includes(tab as Tab) ? { tab: tab as Tab } : {};
  },
  component: AccountPage,
});

function AccountPage() {
  const session = useSession();
  const navigate = useNavigate();

  useEffect(() => {
    if (session.status === "anonymous") void navigate({ to: "/login", replace: true });
  }, [session.status, navigate]);

  if (session.status !== "authenticated") {
    return (
      <AuthShell eyebrow="Account" title="My account">
        <p className="text-sm text-muted-foreground" role="status">
          Loading your account…
        </p>
      </AuthShell>
    );
  }
  return (
    <ReauthProvider user={session.user}>
      <Signed user={session.user} />
    </ReauthProvider>
  );
}

function Signed({ user }: { user: Profile }) {
  const { tab } = Route.useSearch();
  const navigate = useNavigate();
  const endSession = useSignOut();
  const [signOutError, setSignOutError] = useState(false);
  const current: Tab = tab ?? "profile";

  const signOut = async () => {
    setSignOutError(false);
    // Only reports success once the server has ended the session, so nobody walks away still signed in.
    if (!(await endSession())) setSignOutError(true);
  };

  return (
    <div className="container-mdl max-w-3xl py-10">
      <p className="eyebrow">Account</p>
      <h1 className="mt-2 text-3xl md:text-4xl">My account</h1>
      <p className="mt-2 text-muted-foreground">
        {user.displayName}
        {user.username !== null && <span> · @{user.username}</span>}
      </p>

      <div className="mt-5 flex flex-wrap gap-3">
        <Button asChild variant="gold">
          <Link to="/invite">Invite friends</Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/account/internships">My internships</Link>
        </Button>
        {user.roles.includes("supervisor") && (
          <Button asChild variant="outline">
            <Link to="/supervisor">Supervisor view</Link>
          </Button>
        )}
        {user.roles.some((r) => ["admin", "editor", "support"].includes(r)) && (
          <Button asChild variant="outline">
            <Link to="/admin">Admin console</Link>
          </Button>
        )}
        <Button variant="outline" onClick={() => void signOut()}>
          Sign out
        </Button>
      </div>
      {signOutError && (
        <div className="mt-4">
          <Notice kind="error">
            We could not sign you out. Check your connection and try again.
          </Notice>
        </div>
      )}

      <Tabs
        value={current}
        onValueChange={(v) =>
          void navigate({ to: "/account", search: { tab: v as Tab }, replace: true })
        }
        className="mt-8"
      >
        <TabsList className="flex h-auto w-full flex-wrap justify-start">
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="privacy">Privacy</TabsTrigger>
          <TabsTrigger value="security">Security</TabsTrigger>
          <TabsTrigger value="data">Your data</TabsTrigger>
        </TabsList>
        <TabsContent value="profile" className="mt-6">
          <ProfileSection user={user} />
        </TabsContent>
        <TabsContent value="privacy" className="mt-6">
          <PrivacySection user={user} />
        </TabsContent>
        <TabsContent value="security" className="mt-6">
          <SecuritySection user={user} />
        </TabsContent>
        <TabsContent value="data" className="mt-6">
          <DataSection user={user} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
