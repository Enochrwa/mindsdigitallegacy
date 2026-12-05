import { useState } from "react";
import { Check, Copy, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CHANNELS, CHANNEL_NOTE, X_LIMIT, messageFor, shareHref, xLength } from "@/lib/share";
import type { ChannelId } from "@/lib/share";
import { cn } from "@/lib/utils";

/**
 * Pick a channel, read the message, change it if you like, then share or copy it. Nothing is sent anywhere by
 * this page: the buttons open the person's own app with the text filled in.
 */
export function ShareKit({ url }: { url: string }) {
  const [channel, setChannel] = useState<ChannelId>("whatsapp");
  const [text, setText] = useState(() => messageFor("whatsapp", url));
  const [copied, setCopied] = useState(false);
  const href = shareHref(channel, text, url);
  const canNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const note = CHANNEL_NOTE[channel];
  const over = channel === "x" && xLength(text, url) > X_LIMIT;

  const pick = (id: ChannelId) => {
    setChannel(id);
    setText(messageFor(id, url));
    setCopied(false);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      /* clipboard blocked: the text is visible and selectable above */
    }
  };

  return (
    <div>
      <div
        role="radiogroup"
        aria-label="Where do you want to share?"
        className="flex flex-wrap gap-2"
      >
        {CHANNELS.map((c) => (
          <button
            key={c.id}
            type="button"
            role="radio"
            aria-checked={channel === c.id}
            onClick={() => pick(c.id)}
            className={cn(
              "rounded-full border px-3 py-1.5 text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
              channel === c.id
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-background hover:bg-muted",
            )}
          >
            {c.label}
          </button>
        ))}
      </div>

      <label htmlFor="share-text" className="mt-4 block text-sm font-medium">
        Your message{" "}
        <span className="font-normal text-muted-foreground">(change it if you like)</span>
      </label>
      <textarea
        id="share-text"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={channel === "email" ? 7 : 5}
        className="mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
      />
      {channel === "x" && (
        <p
          className={cn(
            "mt-1 text-right text-xs",
            over ? "text-destructive" : "text-muted-foreground",
          )}
          aria-live="polite"
        >
          {xLength(text, url)} of {X_LIMIT}
        </p>
      )}
      {note && <p className="mt-2 text-xs text-muted-foreground">{note}</p>}

      <div className="mt-3 flex flex-wrap gap-2">
        {href !== null && (
          <Button asChild variant="gold" size="sm" disabled={over}>
            <a href={href} target="_blank" rel="noopener noreferrer">
              Share on {CHANNELS.find((c) => c.id === channel)?.label}
            </a>
          </Button>
        )}
        <Button
          type="button"
          variant={href === null ? "gold" : "outline"}
          size="sm"
          onClick={() => void copy()}
        >
          {copied ? (
            <Check className="h-4 w-4" aria-hidden />
          ) : (
            <Copy className="h-4 w-4" aria-hidden />
          )}
          <span className="ml-2">{copied ? "Copied" : "Copy message"}</span>
        </Button>
        {canNativeShare && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void navigator.share({ text }).catch(() => undefined)}
          >
            <Share2 className="h-4 w-4" aria-hidden />
            <span className="ml-2">More apps…</span>
          </Button>
        )}
      </div>
    </div>
  );
}
