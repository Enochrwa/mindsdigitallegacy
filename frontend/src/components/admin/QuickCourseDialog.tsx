import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  COURSE_LEVELS,
  LANGUAGES,
  adminApi,
  failureMessage,
  humanize,
  useAdminAction,
} from "@/lib/admin";
import type { Category, CourseView, UnlockPolicy } from "@/lib/admin";
import { isReady, toQuickLesson } from "@/lib/video";
import type { DraftLesson } from "@/lib/video";
import { VideoImporter } from "./VideoImporter";
import { Field, Notice, Toggle, inputCls, selectCls } from "./ui";

/**
 * "Course from videos": paste a YouTube playlist or drop video files, pick a category, press one button.
 * The title, summaries, lengths, order and web address are all worked out; the person only reviews.
 */
export function QuickCourseDialog({
  categories,
  onClose,
}: {
  categories: Category[];
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { run, busy } = useAdminAction();
  const [items, setItems] = useState<DraftLesson[]>([]);
  const [title, setTitle] = useState("");
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? "");
  const [level, setLevel] = useState<(typeof COURSE_LEVELS)[number]>("beginner");
  const [language, setLanguage] = useState<(typeof LANGUAGES)[number]>("en");
  const [access, setAccess] = useState<"open" | "referral" | "code">("open");
  const [instructor, setInstructor] = useState("");
  const [publish, setPublish] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const notReady = items.filter((i) => !isReady(i));
  const canCreate =
    items.length > 0 && notReady.length === 0 && title.trim() !== "" && categoryId !== "" && !busy;

  const submit = async () => {
    setError(null);
    const unlockPolicy: UnlockPolicy =
      access === "referral" ? { type: "referral", threshold: 3 } : { type: access };
    const result = await run(
      () =>
        adminApi.post<CourseView>("/courses/quick", {
          title: title.trim(),
          categoryId,
          level,
          language,
          unlockPolicy,
          ...(instructor.trim() === "" ? {} : { instructorName: instructor.trim() }),
          sections: [{ title: "Lessons", lessons: items.map((i) => toQuickLesson(i)) }],
          publish,
        }),
      {
        success: publish ? "Course created and published." : "Course created as a draft.",
        refresh: ["/courses"],
      },
    );
    if (!result.ok) {
      setError(failureMessage(result));
      return;
    }
    onClose();
    void navigate({ to: "/admin/courses/$id", params: { id: result.data.course.id } });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <div className="flex items-start gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary text-accent">
              <Sparkles className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <DialogTitle>Course from videos</DialogTitle>
              <DialogDescription>
                Paste a YouTube playlist or drop video files. Titles, lengths and pictures are
                filled in; you review everything before saving.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-5">
          {error && <Notice kind="error">{error}</Notice>}
          <VideoImporter
            items={items}
            onItems={setItems}
            onSource={(s) => title === "" && setTitle(s.title.slice(0, 100))}
          />

          {items.length > 0 && (
            <section
              aria-label="Course details"
              className="space-y-3 rounded-xl border border-border bg-muted/30 p-4"
            >
              <Field label="Course title">
                <input
                  className={inputCls}
                  value={title}
                  maxLength={100}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Category">
                  <select
                    className={selectCls}
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Instructor (optional)">
                  <input
                    className={inputCls}
                    value={instructor}
                    maxLength={80}
                    onChange={(e) => setInstructor(e.target.value)}
                  />
                </Field>
                <Field label="Level">
                  <select
                    className={selectCls}
                    value={level}
                    onChange={(e) => setLevel(e.target.value as typeof level)}
                  >
                    {COURSE_LEVELS.map((l) => (
                      <option key={l} value={l}>
                        {humanize(l)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Language">
                  <select
                    className={selectCls}
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as typeof language)}
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l} value={l}>
                        {l === "en" ? "English" : l === "rw" ? "Kinyarwanda" : "French"}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label="Who can watch">
                <select
                  className={selectCls}
                  value={access}
                  onChange={(e) => setAccess(e.target.value as typeof access)}
                >
                  <option value="open">Everyone with an account</option>
                  <option value="referral">Unlocked by inviting 3 friends</option>
                  <option value="code">Unlocked with a code</option>
                </select>
              </Field>
              <Toggle
                label="Publish right away"
                checked={publish}
                onChange={setPublish}
                hint="Leave off to review the course first. You can publish with one click later."
              />
            </section>
          )}
        </div>

        <div className="sticky bottom-0 -mx-6 mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-background/95 px-6 py-3 backdrop-blur">
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {notReady.length > 0
              ? `${String(notReady.length)} lesson${notReady.length === 1 ? " needs" : "s need"} attention (still sending, length missing or video unusable).`
              : items.length > 0 && categoryId === ""
                ? "Choose a category."
                : ""}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={() => void submit()} disabled={!canCreate}>
              {busy
                ? "Creating…"
                : `Create course${items.length > 0 ? ` with ${String(items.length)} lessons` : ""}`}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
