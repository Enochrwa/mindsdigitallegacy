import { useState } from "react";
import { Copy, Download, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/** The one-time list of backup codes: copy, download or print them, then confirm they are saved. */
export function RecoveryCodes({
  codes,
  onDone,
  heading = "Your recovery codes",
}: {
  codes: string[];
  onDone: () => void;
  heading?: string;
}) {
  const [saved, setSaved] = useState(false);
  const text = `MDL recovery codes\nEach code works once. Keep them somewhere safe.\n\n${codes.join("\n")}\n`;

  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "mdl-recovery-codes.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  const print = () => {
    const w = window.open("", "_blank", "noopener,noreferrer,width=480,height=640");
    if (w === null) return;
    // The codes are plain text we generated; written as text nodes, never as HTML.
    const pre = w.document.createElement("pre");
    pre.textContent = text;
    pre.style.cssText = "font:16px/1.8 monospace;padding:24px";
    w.document.title = "MDL recovery codes";
    w.document.body.appendChild(pre);
    w.focus();
    w.print();
  };

  return (
    <div
      className="rounded-md border border-accent/50 bg-accent/10 p-4"
      data-testid="recovery-codes"
    >
      <p className="text-sm font-semibold">{heading}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        If you lose your phone, each of these codes lets you in once. We show them only now. Store
        them somewhere safe, such as a password manager.
      </p>
      <ul className="mt-3 grid grid-cols-2 gap-1 font-mono text-sm" aria-label="Recovery codes">
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void navigator.clipboard?.writeText(codes.join("\n"))}
        >
          <Copy aria-hidden /> Copy
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={download}>
          <Download aria-hidden /> Download
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={print}>
          <Printer aria-hidden /> Print
        </Button>
      </div>
      <label className="mt-3 flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={saved}
          onChange={(e) => setSaved(e.target.checked)}
        />
        I have saved these codes somewhere safe.
      </label>
      <Button type="button" className="mt-3" size="sm" disabled={!saved} onClick={onDone}>
        Done
      </Button>
    </div>
  );
}
