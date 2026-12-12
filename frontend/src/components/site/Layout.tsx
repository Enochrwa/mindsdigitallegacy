import { CookiePreferencesLink } from "@/components/site/CookiePreferences";
import { Link } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState } from "react";
import { LogOut, Menu, X } from "lucide-react";
import wordmark from "@/assets/mdl-wordmark.png";
import { Pattern } from "@/components/brand/Pattern";
import { Button } from "@/components/ui/button";
import { footerContact } from "@/lib/company";
import { nav } from "@/lib/content";
import { companyName, registrationLine } from "@/lib/legal";
import { LanguageSwitch } from "@/lib/locale";
import { useLocale, useNavLabel } from "@/lib/locale-context";
import { useSession, useSignOut } from "@/lib/session";

export function Logo({ onDark = false }: { onDark?: boolean }) {
  return (
    <Link to="/" className="group flex items-center gap-3" aria-label="Minds Digital Legacy home">
      {/* The navy "L" disappears on a dark background, so on dark the logo sits on a white plate. */}
      <span
        className={onDark ? "rounded-lg bg-white px-2.5 py-1.5 shadow-sm" : "flex items-center"}
      >
        <img
          src={wordmark}
          alt="MDL"
          width={640}
          height={227}
          className="h-9 w-auto transition-transform duration-300 group-hover:scale-105"
        />
      </span>
      <span
        className={`hidden font-display text-[0.8rem] font-semibold leading-tight tracking-tight sm:block ${onDark ? "text-primary-foreground" : "text-primary"}`}
      >
        Minds Digital
        <br />
        <span className={onDark ? "text-accent" : "text-gold-text"}>Legacy</span>
      </span>
    </Link>
  );
}

function AccountLink({ onClick, inMenu = false }: { onClick?: () => void; inMenu?: boolean }) {
  const session = useSession();
  // While loading (and on the server) show the sign-in link, so markup never depends on the cookie.
  const signedIn = session.status === "authenticated";
  return (
    <Link
      to={signedIn ? "/account" : "/login"}
      onClick={onClick}
      className={
        // In the mobile menu this row must look like its neighbours (same size and weight).
        inMenu
          ? "rounded-md px-3 py-2 font-medium hover:bg-muted"
          : "rounded-lg px-3 py-2 text-sm font-semibold text-foreground/80 transition-colors hover:text-primary"
      }
    >
      {signedIn ? "My account" : "Sign in"}
    </Link>
  );
}

/** Last row of the mobile menu for a signed-in person. Says so if the server could not be reached. */
function SignOutButton({ onDone }: { onDone: () => void }) {
  const signOut = useSignOut();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const problem = useRef<HTMLParagraphElement>(null);

  // On a short screen the message sits below the visible part of the scrolling menu; bring it into view.
  useEffect(() => {
    if (failed) problem.current?.scrollIntoView?.({ block: "nearest" });
  }, [failed]);

  const click = async () => {
    setBusy(true);
    setFailed(false);
    const ok = await signOut();
    setBusy(false);
    if (ok) onDone();
    else setFailed(true);
  };

  return (
    <div className="mt-1 border-t border-border/70 pt-1">
      <button
        type="button"
        onClick={() => void click()}
        disabled={busy}
        className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left font-medium hover:bg-muted disabled:opacity-60"
      >
        <LogOut className="h-4 w-4" aria-hidden="true" />
        {busy ? "Signing out…" : "Sign out"}
      </button>
      {failed && (
        <p ref={problem} role="alert" className="px-3 pb-1 text-sm text-destructive">
          We could not sign you out. Check your connection and try again.
        </p>
      )}
    </div>
  );
}

export function SiteHeader() {
  const label = useNavLabel();
  const [open, setOpen] = useState(false);
  const session = useSession();
  const menuId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);

  // Escape closes the menu and puts the focus back on its button, as people using a keyboard expect.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      toggleRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <header className="print:hidden sticky top-0 z-40 border-b border-border/70 bg-background/90 backdrop-blur-md">
      <div className="container-mdl flex h-16 items-center justify-between gap-4">
        <Logo />
        <nav className="hidden items-center gap-1 lg:flex">
          {nav.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              className="rounded-lg px-2.5 py-2 text-sm font-medium text-foreground/75 transition-colors hover:text-primary"
              activeProps={{
                className:
                  "text-primary font-semibold underline decoration-accent decoration-2 underline-offset-[10px]",
              }}
            >
              {label(n.to, n.label)}
            </Link>
          ))}
        </nav>
        <div className="hidden items-center gap-2 lg:flex">
          <LanguageSwitch />
          <AccountLink />
          <Button asChild variant="gold">
            <Link to="/contact">{label("/contact", "Contact us")}</Link>
          </Button>
        </div>
        <button
          ref={toggleRef}
          type="button"
          className="-mr-2 p-2 lg:hidden"
          onClick={() => setOpen(!open)}
          aria-label="Toggle menu"
          aria-expanded={open}
          aria-controls={menuId}
        >
          {open ? <X /> : <Menu />}
        </button>
      </div>
      {open && (
        // The header is sticky, so a menu taller than the screen could not be scrolled. Cap it and let it scroll.
        <nav
          id={menuId}
          aria-label="Menu"
          className="container-mdl flex max-h-[calc(100dvh-4rem)] flex-col gap-1 overflow-y-auto overscroll-contain pb-4 lg:hidden"
        >
          {[...nav, { to: "/contact", label: "Contact" } as const].map((n) => (
            <Link
              key={n.to}
              to={n.to}
              onClick={() => setOpen(false)}
              className="rounded-md px-3 py-2 font-medium hover:bg-muted"
            >
              {label(n.to, n.label)}
            </Link>
          ))}
          <LanguageSwitch className="px-3 py-2" />
          <AccountLink inMenu onClick={() => setOpen(false)} />
          {session.status === "authenticated" && <SignOutButton onDone={() => setOpen(false)} />}
        </nav>
      )}
    </header>
  );
}

export function SiteFooter() {
  const label = useNavLabel();
  return (
    <footer className="print:hidden bg-primary text-primary-foreground">
      <div className="zigzag-edge rotate-180 text-primary" aria-hidden="true" />
      <div className="container-mdl grid gap-10 py-14 md:grid-cols-4">
        <div className="md:col-span-2">
          <Logo onDark />
          <p className="mt-5 max-w-sm text-primary-foreground/70">
            Empowering Digital Skills, Simplifying Your Daily Work.
          </p>
        </div>
        <div>
          <p className="font-display text-sm font-semibold text-accent">Explore</p>
          <ul className="mt-4 space-y-2.5 text-sm text-primary-foreground/80">
            {nav.slice(0, 4).map((n) => (
              <li key={n.to}>
                <Link to={n.to} className="hover:text-accent">
                  {label(n.to, n.label)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="font-display text-sm font-semibold text-accent">Get involved</p>
          <ul className="mt-4 space-y-2.5 text-sm text-primary-foreground/80">
            {nav.slice(4).map((n) => (
              <li key={n.to}>
                <Link to={n.to} className="hover:text-accent">
                  {label(n.to, n.label)}
                </Link>
              </li>
            ))}
            <li>
              <Link to="/partners" className="hover:text-accent">
                Partner with us
              </Link>
            </li>
            <li>
              <Link to="/contact" className="hover:text-accent">
                Contact
              </Link>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-primary-foreground/10 py-5 text-center text-xs text-primary-foreground/60">
        © {new Date().getFullYear()} {companyName()}.{" "}
        {registrationLine() ? `${registrationLine()}. ` : ""}
        {footerContact()}.{" "}
        <Link to="/privacy" className="underline hover:text-accent">
          Privacy notice
        </Link>
        {" · "}
        <Link to="/terms" className="underline hover:text-accent">
          Terms of Service
        </Link>
        {" · "}
        <Link to="/support" className="underline hover:text-accent">
          Help
        </Link>
        {" · "}
        <Link to="/status" className="underline hover:text-accent">
          Status
        </Link>
        {" · "}
        <CookiePreferencesLink className="underline hover:text-accent" />
      </div>
    </footer>
  );
}

export function PageHero({
  eyebrow,
  title,
  text,
}: {
  eyebrow: string;
  title: string;
  text: string;
}) {
  return (
    <section className="relative overflow-hidden bg-primary text-primary-foreground">
      <div
        className="absolute inset-y-0 right-0 hidden w-1/2 md:block"
        style={{
          maskImage: "linear-gradient(to right, transparent, black 70%)",
          WebkitMaskImage: "linear-gradient(to right, transparent, black 70%)",
        }}
        aria-hidden="true"
      >
        <Pattern interactive cell={44} progress={0.22} />
      </div>
      <div className="container-mdl relative py-16 md:py-24">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="animate-rise mt-4 max-w-3xl text-4xl md:text-5xl">{title}</h1>
        <p className="mt-5 max-w-2xl text-lg text-primary-foreground/75">{text}</p>
      </div>
    </section>
  );
}

export function SectionTitle({
  eyebrow,
  title,
  text,
}: {
  eyebrow: string;
  title: string;
  text?: string;
}) {
  return (
    <div className="mb-10 max-w-2xl">
      <p className="eyebrow">{eyebrow}</p>
      <h2 className="mt-3 text-3xl text-primary md:text-4xl">{title}</h2>
      {text && <p className="mt-4 text-muted-foreground">{text}</p>}
    </div>
  );
}
