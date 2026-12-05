import type { ColorName } from "./validation";

/** Static class maps so Tailwind can see every class at build time. */
export const COLOR_DOT: Record<ColorName, string> = {
  slate: "bg-slate-400",
  red: "bg-red-500",
  orange: "bg-orange-500",
  amber: "bg-amber-500",
  green: "bg-emerald-500",
  teal: "bg-teal-500",
  blue: "bg-sky-500",
  indigo: "bg-indigo-500",
  violet: "bg-violet-500",
  pink: "bg-pink-500",
};

export const COLOR_CHIP: Record<ColorName, string> = {
  slate: "bg-slate-500/10 text-slate-700 dark:text-slate-300",
  red: "bg-red-500/10 text-red-700 dark:text-red-300",
  orange: "bg-orange-500/10 text-orange-700 dark:text-orange-300",
  amber: "bg-amber-500/12 text-amber-800 dark:text-amber-300",
  green: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  teal: "bg-teal-500/10 text-teal-700 dark:text-teal-300",
  blue: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
  indigo: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300",
  violet: "bg-violet-500/10 text-violet-700 dark:text-violet-300",
  pink: "bg-pink-500/10 text-pink-700 dark:text-pink-300",
};

export function asColor(c: string | null | undefined): ColorName {
  return (c && c in COLOR_DOT ? c : "slate") as ColorName;
}
