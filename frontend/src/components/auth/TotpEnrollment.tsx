import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { groupKey } from "@/lib/qr";
import { QrCode } from "./QrCode";

/**
 * What a person needs to add the account to an authenticator app: a QR code to scan with the phone, the same
 * secret as a setup key for when scanning is not possible (the app is on the same device, no camera), and a link
 * that opens the app directly on a phone. Used by both the account page and the staff console.
 */
export function TotpEnrollment({ secret, otpauthUri }: { secret: string; otpauthUri: string }) {
  const [copied, setCopied] = useState(false);
  const [showKey, setShowKey] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setShowKey(true);
    }
  };

  return (
    <div className="space-y-4">
      <ol className="list-decimal space-y-3 pl-5 text-sm">
        <li>
          Open your authenticator app (Google Authenticator, Microsoft Authenticator, Authy,
          1Password…) and choose <strong>Add account</strong> or <strong>Scan a QR code</strong>.
        </li>
        <li>
          Point your phone at this code.
          <div className="mt-3 inline-block rounded-md bg-white p-2">
            <QrCode value={otpauthUri} label="QR code for your authenticator app" />
          </div>
        </li>
        <li>Enter the 6-digit code your app shows to confirm.</li>
      </ol>

      <details
        className="rounded-md border border-border bg-muted/40 p-3 text-sm"
        open={showKey}
        onToggle={(e) => setShowKey(e.currentTarget.open)}
      >
        <summary className="cursor-pointer font-medium">Can&apos;t scan? Enter a setup key</summary>
        <p className="mt-2 text-xs text-muted-foreground">
          In your app choose <strong>Enter a setup key</strong>, type this key and pick{" "}
          <strong>time-based</strong>.
        </p>
        <p className="mt-2 break-all font-mono text-base tracking-wider" data-testid="totp-secret">
          {groupKey(secret)}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" size="sm" onClick={() => void copy()}>
            {copied ? <Check aria-hidden /> : <Copy aria-hidden />} {copied ? "Copied" : "Copy key"}
          </Button>
          <a href={otpauthUri} className="text-xs font-medium text-primary underline">
            Open in my authenticator app (on this phone)
          </a>
        </div>
      </details>
    </div>
  );
}
