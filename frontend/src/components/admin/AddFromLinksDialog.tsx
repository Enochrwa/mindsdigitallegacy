import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { adminApi, failureMessage, useAdminAction } from "@/lib/admin";
import type { CourseView } from "@/lib/admin";
import { isReady, toQuickLesson } from "@/lib/video";
import type { DraftLesson } from "@/lib/video";
import { VideoImporter } from "./VideoImporter";
import { Notice } from "./ui";

/** Add many lessons to an existing section in one go, from pasted YouTube links, a playlist, or uploaded files. */
export function AddFromLinksDialog({
  courseId,
  sectionId,
  sectionTitle,
  onClose,
}: {
  courseId: string;
  sectionId: string;
  sectionTitle: string;
  onClose: () => void;
}) {
  const { run, busy } = useAdminAction();
  const [items, setItems] = useState<DraftLesson[]>([]);
  const [error, setError] = useState<string | null>(null);
  const ready = items.length > 0 && items.every(isReady);

  const submit = async () => {
    setError(null);
    const result = await run(
      () =>
        adminApi.post<CourseView>(`/courses/${courseId}/lessons/bulk`, {
          sectionId,
          lessons: items.map((i) => toQuickLesson(i)),
        }),
      { success: `${String(items.length)} lessons added as drafts.`, refresh: ["/courses"] },
    );
    if (!result.ok) setError(failureMessage(result));
    else onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-accent" aria-hidden /> Add videos
          </DialogTitle>
          <DialogDescription>
            Lessons are added to “{sectionTitle}” as drafts. Use “Publish everything” when you are
            happy.
          </DialogDescription>
        </DialogHeader>
        {error && <Notice kind="error">{error}</Notice>}
        <VideoImporter items={items} onItems={setItems} />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!ready || busy} onClick={() => void submit()}>
            {busy ? "Adding…" : `Add ${String(items.length)} lessons`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
