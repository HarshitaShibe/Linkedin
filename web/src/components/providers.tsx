"use client";

import type { ReactNode } from "react";
import { ThemeProvider } from "next-themes";
import { Toaster } from "sonner";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      {children}
      <Toaster
        position="bottom-right"
        toastOptions={{
          classNames: {
            toast: "!rounded-xl !border !border-border !bg-surface !text-fg !shadow-md !text-[13px]",
            description: "!text-muted",
            actionButton: "!bg-fg !text-bg",
          },
        }}
      />
    </ThemeProvider>
  );
}
