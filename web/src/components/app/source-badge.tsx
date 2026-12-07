import { CirclePlay, FileText, GitBranch, Globe } from "lucide-react";
import { SOURCE_BADGE, type Source } from "@/lib/source";
import { cn } from "@/lib/utils";

/** Monochrome glyph for a source (no third-party logos). */
export function SourceIcon({ source, className }: { source: Source; className?: string }) {
  const cls = cn("h-3.5 w-3.5 shrink-0", className);
  switch (source) {
    case "linkedin":
      return (
        <span aria-hidden className={cn("inline-flex items-center justify-center rounded-[3px] bg-current", cls)}>
          <span className="text-[8.5px] font-bold leading-none text-bg">in</span>
        </span>
      );
    case "youtube":
      return <CirclePlay aria-hidden className={cls} />;
    case "github":
      return <GitBranch aria-hidden className={cls} />;
    case "paper":
      return <FileText aria-hidden className={cls} />;
    default:
      return <Globe aria-hidden className={cls} />;
  }
}

/** "LinkedIn", "Paper · arxiv.org", "Link · example.com". */
export function SourceBadge({ source, host, className }: { source: Source; host?: string; className?: string }) {
  const label = SOURCE_BADGE[source];
  const showHost = host && source !== "linkedin" && source !== "github" && source !== "youtube";
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1.5", className)}>
      <SourceIcon source={source} />
      <span className="truncate">{showHost ? host : label}</span>
    </span>
  );
}
