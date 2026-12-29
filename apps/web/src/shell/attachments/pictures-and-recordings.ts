import { isRecording, type Attachment } from "@the-office/contracts";

/**
 * Whether an Attachment is something to look at, an image or a recording, which the gallery shows
 * as a thumbnail that opens the viewer; any other is a chip.
 */
export function isPictureOrRecording(attachment: Attachment): boolean {
  return attachment.kind === "image" || isRecording(attachment);
}

/** A recording's length as a player shows it, such as "0:42"; undefined while it isn't known. */
export function recordingLength(seconds: number): string | undefined {
  if (!Number.isFinite(seconds) || seconds <= 0) return undefined;
  const whole = Math.max(1, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
