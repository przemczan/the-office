import type { FilesSpaceAuthor, OnClash } from "./files-space-records.js";

// An upload in parts (spec §2.17, "Uploads", "Writing in parts", Defaults "Upload part size" and
// "Unfinished uploads").

/** Every part but the last, which is smaller or the same: fixed, not a setting. */
export const UPLOAD_PART_BYTES = 8 * 1024 * 1024;

/** How long an unfinished upload is kept before its parts are dropped. */
export const UNFINISHED_UPLOAD_HOURS = 24;

/** How often The Office looks for unfinished uploads past their time. */
export const UNFINISHED_UPLOADS_SWEEP_EVERY_MS = 60 * 60 * 1000;

/** The answer a begin takes to a name already there; Skip uploads nothing, so it isn't begun. */
export type UploadOnClash = Exclude<OnClash, "skip">;

/**
 * An unfinished upload: the file's path as begun, its parts received one after another, and what
 * the storage needs to go on with the write, kept after each part.
 */
export interface FilesSpaceUpload {
  readonly id: string;
  readonly filesSpaceId: string;
  /** The path asked for; completing answers a name already there again, so it may land elsewhere. */
  readonly path: string;
  readonly size: number;
  /** Parts 1 to `partsReceived` are written; the next one to send is `partsReceived + 1`. */
  readonly partsReceived: number;
  /** What the storage's adapter needs to go on with the write, as it answered it last. */
  readonly writeToken: Readonly<Record<string, string>>;
  readonly onClash: UploadOnClash;
  readonly startedBy: FilesSpaceAuthor;
  readonly startedAt: Date;
  readonly expiresAt: Date;
}

/** How many parts a file of `size` bytes goes in; none for an empty file. */
export function partCount(size: number): number {
  return Math.ceil(size / UPLOAD_PART_BYTES);
}

/** How many bytes part `part` (from 1) holds. */
export function partBytes(size: number, part: number): number {
  return Math.min(UPLOAD_PART_BYTES, size - (part - 1) * UPLOAD_PART_BYTES);
}

/** When an upload begun at `startedAt` is past its time. */
export function uploadExpiresAt(startedAt: Date): Date {
  return new Date(startedAt.getTime() + UNFINISHED_UPLOAD_HOURS * 60 * 60 * 1000);
}

/**
 * Why a part can't be taken, or none. Parts go one after another, so `partsReceived` alone says
 * where a broken upload resumes: the next part, or one already received sent again, which replaces
 * it (the storage port's rule), so a part whose answer was lost is simply sent again.
 */
export function partRefusals(
  upload: FilesSpaceUpload,
  name: string,
  part: number,
  bytes: number,
): string[] {
  const count = partCount(upload.size);
  if (part > count) {
    return [`${name} has ${count} ${count === 1 ? "part" : "parts"}; there is no part ${part}.`];
  }
  if (part > upload.partsReceived + 1) {
    return [`Send part ${upload.partsReceived + 1} of ${name} before part ${part}.`];
  }
  const expected = partBytes(upload.size, part);
  if (bytes !== expected) {
    return [`Part ${part} of ${name} holds ${bytes} bytes, not its ${expected}; send it again.`];
  }
  return [];
}

/** Why an upload can't complete yet, or none. */
export function completeRefusals(upload: FilesSpaceUpload, name: string): string[] {
  const count = partCount(upload.size);
  if (upload.partsReceived < count) {
    return [`${name} has ${upload.partsReceived} of its ${count} parts; send the rest first.`];
  }
  return [];
}

/** A size in decimal units, as Settings names the Upload size limit: 5 GB, 1.5 MB, 900 bytes. */
export function readableSize(bytes: number): string {
  const units = [
    { unit: "GB", bytes: 1e9 },
    { unit: "MB", bytes: 1e6 },
    { unit: "kB", bytes: 1e3 },
  ];
  const found = units.find((one) => bytes >= one.bytes);
  if (found === undefined) return `${bytes} ${bytes === 1 ? "byte" : "bytes"}`;
  const value = Math.round((bytes / found.bytes) * 10) / 10;
  return `${value} ${found.unit}`;
}
