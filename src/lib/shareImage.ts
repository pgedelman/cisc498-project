/**
 * Hands a rendered share card to the system: the share sheet with a PNG file
 * on the phone; on the web the browser's own share when it takes files,
 * otherwise a download. The plain-text share is always available beside it.
 */

import { Platform, Share } from "react-native";

export type ShareOutcome = "shared" | "saved" | "unavailable";

/** What the image button does on this platform, for its label. */
export function imageShareVerb(os: string = Platform.OS, canShareFiles = false): "Share image" | "Save image" {
  return os === "web" && !canShareFiles ? "Save image" : "Share image";
}

/** True when this browser can pass a file to its share sheet (most phones; few desktops). */
export function webCanShareFiles(): boolean {
  if (Platform.OS !== "web" || typeof navigator === "undefined" || typeof File === "undefined") return false;
  try {
    const probe = new File([new Uint8Array(1)], "probe.png", { type: "image/png" });
    return typeof navigator.canShare === "function" && navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

async function shareOnWeb(bytes: Uint8Array, fileName: string, message: string): Promise<ShareOutcome> {
  const blob = new Blob([bytes as BlobPart], { type: "image/png" });
  if (webCanShareFiles()) {
    try {
      await navigator.share({ files: [new File([blob], fileName, { type: "image/png" })], text: message });
      return "shared";
    } catch (error) {
      // Closing the browser's sheet is not a failure; anything else falls through to a download.
      if ((error as { name?: string })?.name === "AbortError") return "shared";
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "saved";
}

/** Shares the card as a PNG. Resolves "unavailable" when the phone cannot share files, so the caller can offer text instead. */
export async function shareCardImage(bytes: Uint8Array, fileName: string, message: string): Promise<ShareOutcome> {
  if (Platform.OS === "web") return shareOnWeb(bytes, fileName, message);
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Sharing = require("expo-sharing") as typeof import("expo-sharing");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { File: CacheFile, Paths } = require("expo-file-system") as typeof import("expo-file-system");
  if (!(await Sharing.isAvailableAsync())) return "unavailable";
  const file = new CacheFile(Paths.cache, fileName);
  file.create({ overwrite: true });
  file.write(bytes);
  await Sharing.shareAsync(file.uri, { mimeType: "image/png", UTI: "public.png", dialogTitle: "Share" });
  return "shared";
}

/** The story as plain text through the system share sheet (as before the cards existed). */
export async function shareCardText(message: string): Promise<void> {
  await Share.share({ message }).catch(() => {});
}
