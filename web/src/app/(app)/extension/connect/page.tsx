import type { Metadata } from "next";
import { ConnectExtension } from "@/components/app/connect-extension";
import { isAllowedExtensionId } from "@/lib/extension";
import { publicEnv } from "@/lib/env";

export const metadata: Metadata = { title: "Connect extension" };

export default async function ConnectExtensionPage({ searchParams }: PageProps<"/extension/connect">) {
  const { ext } = await searchParams;
  const extId = typeof ext === "string" ? ext : null;
  return <ConnectExtension extensionId={isAllowedExtensionId(extId) ? extId : null} requestedId={extId} apiBase={publicEnv.siteUrl} />;
}
