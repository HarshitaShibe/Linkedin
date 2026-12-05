"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Check, Loader2 } from "lucide-react";
import { setNotes } from "@/lib/actions/posts";
import type { ActionResult } from "@/lib/action-result";
import { cn } from "@/lib/utils";

type Status = "idle" | "dirty" | "saving" | "saved" | "error";

const DELAY_MS = 800;
const MAX = 10_000;

/**
 * Notes edited in place and saved automatically, a moment after you stop
 * typing and when you leave the field. Saves never overlap; a failed save keeps
 * the text, says why and offers Retry. Leaving the page with unsaved text asks first.
 */
export function NotesEditor({
  postId,
  initial,
  id = "detail-notes",
  placeholder = "Add your takeaways: why you saved this, what to try, where it's useful…",
  save: saveText = (text) => setNotes(postId, text),
}: {
  postId: string;
  initial: string | null;
  /** Element id, so the page can label it. */
  id?: string;
  placeholder?: string;
  /** Where the text goes; defaults to the post's own notes. */
  save?: (text: string) => Promise<ActionResult<unknown>>;
}) {
  const saver = useRef(saveText);
  useEffect(() => {
    saver.current = saveText;
  });
  const [value, setValue] = useState(initial ?? "");
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(initial ?? "");
  const saved = useRef(initial ?? "");
  const inFlight = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const save = useCallback(async () => {
    clearTimeout(timer.current);
    if (inFlight.current) return; // the running save picks up newer text before it finishes
    inFlight.current = true;
    let didSave = false;
    try {
      while (latest.current !== saved.current) {
        const text = latest.current;
        setStatus("saving");
        const res = await saver.current(text);
        if (!res.ok) {
          setError(res.error);
          setStatus("error");
          return;
        }
        saved.current = text;
        didSave = true;
        setError(null);
      }
      if (didSave) setStatus("saved");
    } finally {
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (latest.current !== saved.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      clearTimeout(timer.current);
    };
  }, []);

  function change(next: string) {
    setValue(next);
    latest.current = next;
    setStatus(next === saved.current ? "saved" : "dirty");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), DELAY_MS);
  }

  return (
    <div>
      <textarea
        id={id}
        aria-describedby={`${id}-status`}
        value={value}
        maxLength={MAX}
        onChange={(e) => change(e.target.value)}
        onBlur={() => void save()}
        placeholder={placeholder}
        className={cn(
          "block min-h-28 w-full resize-y rounded-xl border bg-surface p-4 text-[15px] leading-relaxed shadow-sm outline-none transition-colors [field-sizing:content]",
          "placeholder:text-faint focus-visible:border-border-strong focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
          status === "error" ? "border-[var(--danger)]" : "border-border",
        )}
      />
      <p id={`${id}-status`} aria-live="polite" className="mt-1.5 flex min-h-5 items-center gap-1.5 text-[12px] text-faint">
        {status === "dirty" && "Unsaved changes"}
        {status === "saving" && (
          <>
            <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> Saving…
          </>
        )}
        {status === "saved" && (
          <>
            <Check className="h-3 w-3 text-[var(--success)]" aria-hidden /> Saved
          </>
        )}
        {status === "error" && (
          <span className="flex items-center gap-1.5 text-[var(--danger)]">
            <AlertCircle className="h-3 w-3" aria-hidden /> {error} Your text is still here.
            <button type="button" onClick={() => void save()} className="font-medium underline underline-offset-2 hover:no-underline">
              Retry
            </button>
          </span>
        )}
        {status === "idle" && "Saves automatically as you type."}
      </p>
    </div>
  );
}
