import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { readPrefs, savePrefs } from "@/lib/cookieConsent";

/** The footer link and the dialog behind it. Easy to reopen and change at any time. */
export function CookiePreferencesLink({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={className}>
        Cookie preferences
      </button>
      {open && <CookiePreferencesDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function CookiePreferencesDialog({ onClose }: { onClose: () => void }) {
  // Read when the dialog opens, so it always shows what is saved now.
  const [initial] = useState(readPrefs);
  const [analytics, setAnalytics] = useState(initial.analytics);
  const [marketing, setMarketing] = useState(initial.marketing);

  const save = (a: boolean, m: boolean) => {
    savePrefs({ analytics: a, marketing: m });
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Cookie preferences</DialogTitle>
          <DialogDescription>
            Choose which optional cookies MDL may use. You can change this whenever you like from
            the footer.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 text-sm">
          <Row
            title="Essential"
            text="Keep you signed in and protect your account. Always on."
            control={<Switch checked disabled aria-label="Essential cookies, always on" />}
          />
          <Row
            title="Analytics"
            text="Help us see which pages are useful so we can improve them."
            control={
              <Switch
                checked={analytics}
                onCheckedChange={setAnalytics}
                aria-label="Analytics cookies"
              />
            }
          />
          <Row
            title="Marketing"
            text="Let us measure and tailor our outreach."
            control={
              <Switch
                checked={marketing}
                onCheckedChange={setMarketing}
                aria-label="Marketing cookies"
              />
            }
          />
          <p className="text-xs text-muted-foreground">
            Right now MDL sets essential cookies only. Your choice is saved in this browser and will
            be respected if optional tools are added.
          </p>
        </div>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" onClick={() => save(false, false)}>
            Essential only
          </Button>
          <Button variant="gold" onClick={() => save(analytics, marketing)}>
            Save choices
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Row({ title, text, control }: { title: string; text: string; control: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-lg border border-border p-3">
      <div>
        <p className="font-semibold">{title}</p>
        <p className="mt-0.5 text-muted-foreground">{text}</p>
      </div>
      {control}
    </div>
  );
}
