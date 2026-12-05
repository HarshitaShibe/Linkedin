/** Extension IDs allowed to receive API tokens from the connect page. */
export const DEV_EXTENSION_ID = "hgmnbcinbnelkpfdpckjbmmckgcflgmh";

export function allowedExtensionIds(): string[] {
  const configured = (process.env.NEXT_PUBLIC_EXTENSION_IDS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => /^[a-p]{32}$/.test(s));
  return configured.length ? configured : [DEV_EXTENSION_ID];
}

export function isAllowedExtensionId(id: string | null | undefined): id is string {
  return Boolean(id && /^[a-p]{32}$/.test(id) && allowedExtensionIds().includes(id));
}
