import type { PublicProfile } from "@/lib/api";
import { avatarUrl } from "@/lib/api";

export function MemberAvatar({ profile, size = 56 }: { profile: PublicProfile; size?: number }) {
  const src = profile.username === null ? null : avatarUrl(profile.username, profile.avatarVersion);
  const letters = profile.displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <span
      className="relative inline-flex shrink-0 overflow-hidden rounded-full border border-border"
      style={{ width: size, height: size }}
    >
      {src === null ? (
        <span
          aria-hidden="true"
          className="flex h-full w-full items-center justify-center bg-primary font-bold text-primary-foreground"
        >
          {letters || "?"}
        </span>
      ) : (
        <img src={src} alt="" className="h-full w-full object-cover" />
      )}
    </span>
  );
}
