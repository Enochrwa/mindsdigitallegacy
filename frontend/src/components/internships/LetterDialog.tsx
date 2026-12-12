import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { BASE_URL } from "@/lib/api";
import { dateText, internshipsApi } from "@/lib/internships";
import type { CompletionLetter } from "@/lib/internships";

/** The intern's completion letter: read it here, print it, or download it as plain text. */
export function LetterButton({ placementId }: { placementId: string }) {
  const [letter, setLetter] = useState<CompletionLetter | null>(null);
  const [busy, setBusy] = useState(false);

  const open = async () => {
    setBusy(true);
    const r = await internshipsApi.myLetter(placementId);
    setBusy(false);
    if (r.ok) setLetter(r.data.letter);
    else toast.error("Your letter is not available right now.");
  };

  const download = async () => {
    const res = await fetch(
      `${BASE_URL}/api/v1/internships/placements/${encodeURIComponent(placementId)}/completion-letter?format=text`,
      { credentials: "include" },
    );
    if (!res.ok) {
      toast.error("The download failed. Please try again.");
      return;
    }
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = "internship-completion-letter.txt";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <Button className="mt-4" variant="outline" disabled={busy} onClick={() => void open()}>
        View completion letter
      </Button>
      <Dialog open={letter !== null} onOpenChange={(o) => !o && setLetter(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          {letter ? (
            <>
              <DialogHeader>
                <DialogTitle>Internship completion letter</DialogTitle>
                <DialogDescription>Minds Digital Legacy</DialogDescription>
              </DialogHeader>
              <article className="space-y-3 text-sm" id="completion-letter">
                <p>
                  <strong>{letter.internName}</strong>
                  <br />
                  {letter.roleTitle}
                  {letter.department ? ` (${letter.department})` : ""}
                  <br />
                  {dateText(letter.startsOn)} to {dateText(letter.endsOn)}
                </p>
                <p>{letter.statement}</p>
                {letter.learningOutcomes.length > 0 ? (
                  <div>
                    <p className="font-semibold">Learning outcomes</p>
                    <ul className="list-disc pl-5">
                      {letter.learningOutcomes.map((o) => (
                        <li key={o}>{o}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {letter.projectLinks.length > 0 ? (
                  <div>
                    <p className="font-semibold">Project work</p>
                    <ul className="list-disc pl-5">
                      {letter.projectLinks.map((u) => (
                        <li key={u}>
                          <a
                            className="underline"
                            href={u}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {u}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {letter.supervisorComments.length > 0 ? (
                  <div>
                    <p className="font-semibold">From the supervisor</p>
                    {letter.supervisorComments.map((c) => (
                      <blockquote key={c} className="border-l-2 border-accent pl-3">
                        {c}
                      </blockquote>
                    ))}
                  </div>
                ) : null}
                {letter.supervisorName ? <p>Supervisor: {letter.supervisorName}</p> : null}
                <p className="text-xs text-muted-foreground">{letter.disclaimer}</p>
              </article>
              <div className="flex gap-2">
                <Button onClick={() => void download()}>Download as text</Button>
                <Button variant="outline" onClick={() => window.print()}>
                  Print
                </Button>
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
