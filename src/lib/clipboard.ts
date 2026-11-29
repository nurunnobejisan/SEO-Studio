/**
 * Clipboard writes can fail (insecure context, denied permission, user abort).
 * Callers must await the result and only report success when it is true.
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
