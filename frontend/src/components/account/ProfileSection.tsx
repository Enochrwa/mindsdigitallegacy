import { useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Field, Notice } from "@/components/auth/AuthShell";
import { failureText, inputClass, problemMap } from "@/components/auth/helpers";
import { SKILL_LEVELS, SKILL_LEVEL_LABEL, api, avatarUrl } from "@/lib/api";
import type { Profile, ProfilePatch, SkillLevel } from "@/lib/api";
import { LANGUAGE_LABEL, parseTags, timeZoneOptions, usernameProblem } from "@/lib/profile";
import { isCountryCode } from "@/lib/countries";
import { useRefreshSession } from "@/lib/session";
import { AboutYouFields } from "./AboutYouFields";
import type { AboutYou } from "./AboutYouFields";

const MAX_PHOTO_BYTES = 256 * 1024;
const PHOTO_TYPES = ["image/png", "image/jpeg", "image/webp"];
const ZONES = timeZoneOptions();

type Message = { kind: "error" | "success"; text: string } | null;

export function ProfileSection({ user }: { user: Profile }) {
  return (
    <div className="space-y-10">
      {!user.profileComplete && (
        <Notice kind="error">
          Finish your profile: add a username, your country and what brings you to MDL.
        </Notice>
      )}
      <PhotoCard user={user} />
      <DetailsForm user={user} />
    </div>
  );
}

function Initials({ name }: { name: string }) {
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <span
      aria-hidden="true"
      className="flex h-full w-full items-center justify-center bg-primary text-xl font-bold text-primary-foreground"
    >
      {letters || "?"}
    </span>
  );
}

function PhotoCard({ user }: { user: Profile }) {
  const refresh = useRefreshSession();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);
  const src = user.username === null ? null : avatarUrl(user.username, user.avatarVersion);

  const choose = async (file: File | undefined) => {
    if (file === undefined) return;
    setMessage(null);
    if (!PHOTO_TYPES.includes(file.type)) {
      return setMessage({ kind: "error", text: "Choose a PNG, JPEG or WebP image." });
    }
    if (file.size > MAX_PHOTO_BYTES) {
      return setMessage({
        kind: "error",
        text: "That photo is too large. Choose one under 256 KB (a small, square picture works best).",
      });
    }
    setBusy(true);
    const r = await api.users.uploadAvatar(file);
    setBusy(false);
    if (input.current) input.current.value = "";
    if (!r.ok) return setMessage({ kind: "error", text: failureText(r.reason) });
    await refresh();
    setMessage({ kind: "success", text: "Photo updated." });
  };

  const remove = async () => {
    setBusy(true);
    setMessage(null);
    const r = await api.users.removeAvatar();
    setBusy(false);
    if (!r.ok) return setMessage({ kind: "error", text: failureText(r.reason) });
    await refresh();
    setMessage({ kind: "success", text: "Photo removed." });
  };

  return (
    <section aria-labelledby="photo-h">
      <h2 id="photo-h" className="font-bold text-primary">
        Profile photo
      </h2>
      <div className="mt-3 flex items-center gap-4">
        <div className="h-20 w-20 shrink-0 overflow-hidden rounded-full border border-border">
          {src === null ? (
            <Initials name={user.displayName} />
          ) : (
            <img src={src} alt="Your profile photo" className="h-full w-full object-cover" />
          )}
        </div>
        <div className="space-y-2">
          <input
            ref={input}
            type="file"
            accept={PHOTO_TYPES.join(",")}
            className="sr-only"
            id="photo-input"
            onChange={(e) => void choose(e.target.files?.[0])}
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" disabled={busy} asChild>
              <label htmlFor="photo-input" className="cursor-pointer">
                {user.avatarVersion === null ? "Upload photo" : "Change photo"}
              </label>
            </Button>
            {user.avatarVersion !== null && (
              <Button variant="outline" size="sm" disabled={busy} onClick={() => void remove()}>
                Remove
              </Button>
            )}
          </div>
          <p className="text-xs text-muted-foreground">PNG, JPEG or WebP, up to 256 KB.</p>
        </div>
      </div>
      {user.username === null && (
        <p className="mt-2 text-xs text-muted-foreground">
          Add a username below and your photo will show on your profile.
        </p>
      )}
      {message && (
        <div className="mt-3">
          <Notice kind={message.kind}>{message.text}</Notice>
        </div>
      )}
    </section>
  );
}

function DetailsForm({ user }: { user: Profile }) {
  const refresh = useRefreshSession();
  const [name, setName] = useState(user.displayName);
  const [about, setAbout] = useState<AboutYou>({
    username: user.username ?? "",
    country: user.country ?? "",
    categories: user.categories,
  });
  const [language, setLanguage] = useState(user.language);
  const [timeZone, setTimeZone] = useState(user.timeZone);
  const [phone, setPhone] = useState(user.phone ?? "");
  const [city, setCity] = useState(user.city ?? "");
  const [organization, setOrganization] = useState(user.organization ?? "");
  const [bio, setBio] = useState(user.bio ?? "");
  const [skills, setSkills] = useState(user.skills.join(", "));
  const [interests, setInterests] = useState(user.interests.join(", "));
  const [skillLevel, setSkillLevel] = useState<SkillLevel | "">(user.skillLevel ?? "");
  const [learningGoal, setLearningGoal] = useState(user.learningGoal ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<Message>(null);

  /** Only what changed, so a save never rewrites fields the person did not touch. */
  const patch = (): ProfilePatch => {
    const out: ProfilePatch = {};
    if (name.trim() !== user.displayName) out.displayName = name.trim();
    const username = about.username.trim().toLowerCase();
    if (username !== (user.username ?? "")) out.username = username;
    if (about.country !== (user.country ?? "")) out.country = about.country;
    if (JSON.stringify(about.categories) !== JSON.stringify(user.categories)) {
      out.categories = about.categories;
    }
    if (language !== user.language) out.language = language;
    if (timeZone !== user.timeZone) out.timeZone = timeZone;
    if (phone.trim() !== (user.phone ?? "")) out.phone = phone.trim() === "" ? null : phone.trim();
    if (city.trim() !== (user.city ?? "")) out.city = city.trim() === "" ? null : city.trim();
    if (organization.trim() !== (user.organization ?? "")) {
      out.organization = organization.trim() === "" ? null : organization.trim();
    }
    if (bio.trim() !== (user.bio ?? "")) out.bio = bio.trim() === "" ? null : bio.trim();
    if (JSON.stringify(parseTags(skills)) !== JSON.stringify(user.skills)) {
      out.skills = parseTags(skills);
    }
    if (JSON.stringify(parseTags(interests)) !== JSON.stringify(user.interests)) {
      out.interests = parseTags(interests);
    }
    if (skillLevel !== (user.skillLevel ?? ""))
      out.skillLevel = skillLevel === "" ? null : skillLevel;
    if (learningGoal.trim() !== (user.learningGoal ?? "")) {
      out.learningGoal = learningGoal.trim() === "" ? null : learningGoal.trim();
    }
    return out;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    const found: Record<string, string> = {};
    if (name.trim().length < 2) found["displayName"] = "Enter your name";
    const problem = usernameProblem(about.username);
    if (problem !== null) found["username"] = problem;
    if (!isCountryCode(about.country)) found["country"] = "Choose your country";
    if (about.categories.length === 0) found["categories"] = "Choose at least one";
    if (parseTags(skills).length > 20) found["skills"] = "Up to 20 skills";
    if (parseTags(interests).length > 20) found["interests"] = "Up to 20 interests";
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    const changes = patch();
    if (Object.keys(changes).length === 0) {
      return setMessage({ kind: "success", text: "Nothing to save: everything is up to date." });
    }
    setBusy(true);
    const r = await api.users.updateProfile(changes);
    setBusy(false);
    if (r.ok) {
      await refresh();
      return setMessage({ kind: "success", text: "Your details were saved." });
    }
    if (r.reason === "validation" || r.reason === "rejected") {
      const mapped = problemMap(r.problems);
      if (Object.keys(mapped).length > 0) {
        setErrors(mapped);
        return setMessage({ kind: "error", text: "Please check the highlighted fields." });
      }
    }
    setMessage({ kind: "error", text: failureText(r.reason) });
  };

  return (
    <form
      onSubmit={(e) => void submit(e)}
      noValidate
      className="space-y-5"
      aria-label="Personal information"
    >
      <h2 className="font-bold text-primary">Personal information</h2>
      <Field label="Full name" error={errors["displayName"]}>
        <input
          autoComplete="name"
          value={name}
          maxLength={100}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
        />
      </Field>

      <div>
        <p className="text-sm font-semibold">Email</p>
        <p className="mt-1 text-sm">{user.email}</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Change your email in the <strong>Security</strong> tab. It needs confirming first.
        </p>
      </div>

      <AboutYouFields
        value={about}
        ownUsername={user.username}
        onChange={setAbout}
        errors={{
          username: errors["username"],
          country: errors["country"],
          categories: errors["categories"],
        }}
      />

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Language">
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value as typeof language)}
            className={inputClass}
          >
            {Object.entries(LANGUAGE_LABEL).map(([code, label]) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Time zone">
          <select
            value={timeZone}
            onChange={(e) => setTimeZone(e.target.value)}
            className={inputClass}
          >
            {(ZONES.includes(timeZone) ? ZONES : [timeZone, ...ZONES]).map((z) => (
              <option key={z} value={z}>
                {z.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Phone number (optional)" error={errors["phone"]}>
          <input
            type="tel"
            autoComplete="tel"
            placeholder="+250 788 000 000"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="City (optional)" error={errors["city"]}>
          <input
            autoComplete="address-level2"
            value={city}
            maxLength={80}
            onChange={(e) => setCity(e.target.value)}
            className={inputClass}
          />
        </Field>
      </div>

      <Field label="Organization (optional)" error={errors["organization"]}>
        <input
          autoComplete="organization"
          value={organization}
          maxLength={100}
          onChange={(e) => setOrganization(e.target.value)}
          className={inputClass}
        />
      </Field>

      <Field label="About you (optional)" error={errors["bio"]}>
        <textarea
          rows={4}
          maxLength={500}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          className={`${inputClass} resize-y`}
        />
        <span className="mt-1 block text-right text-xs font-normal text-muted-foreground">
          {bio.length}/500
        </span>
      </Field>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Skills (optional)" error={errors["skills"]}>
          <input
            value={skills}
            placeholder="Excel, Python, design"
            onChange={(e) => setSkills(e.target.value)}
            className={inputClass}
          />
          <span className="mt-1 block text-xs font-normal text-muted-foreground">
            Separate with commas.
          </span>
        </Field>
        <Field label="Interests (optional)" error={errors["interests"]}>
          <input
            value={interests}
            placeholder="Robotics, farming tech"
            onChange={(e) => setInterests(e.target.value)}
            className={inputClass}
          />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Where are you starting from? (optional)">
          <select
            value={skillLevel}
            onChange={(e) => setSkillLevel(e.target.value as SkillLevel | "")}
            className={inputClass}
          >
            <option value="">Prefer not to say</option>
            {SKILL_LEVELS.map((l) => (
              <option key={l} value={l}>
                {SKILL_LEVEL_LABEL[l]}
              </option>
            ))}
          </select>
          <span className="mt-1 block text-xs font-normal text-muted-foreground">
            We use this only to suggest where to start. Nobody else can see it.
          </span>
        </Field>
        <Field label="What do you want to learn? (optional)">
          <input
            value={learningGoal}
            maxLength={200}
            placeholder="Build a website for my shop"
            onChange={(e) => setLearningGoal(e.target.value)}
            className={inputClass}
          />
        </Field>
      </div>

      {message && <Notice kind={message.kind}>{message.text}</Notice>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="gold" disabled={busy}>
          {busy ? "Saving…" : "Save changes"}
        </Button>
        {user.username !== null && (
          <Button asChild variant="outline">
            <Link to="/members/$username" params={{ username: user.username }}>
              View my profile
            </Link>
          </Button>
        )}
      </div>
    </form>
  );
}
