import { StorageFailure } from "../../domain/storage-failure.js";
import type { WriteMode, WriteToken } from "../../ports/files-space-storage.js";

// An S3 write in parts, as its token carries it between calls, from any process and after a
// restart (spec §2.17, "Writing in parts"): plain text by key, kept as JSON by the upload's row.

/** One part goes to a staging object by `PutObject`; more parts make a multipart upload. */
export type S3WriteKind = "single" | "multipart";

export interface S3Write {
  readonly kind: S3WriteKind;
  /** Where the write began, from the root. */
  readonly path: string;
  readonly mode: WriteMode;
  readonly size: number;
  readonly partSize: number;
  /**
   * Where the parts go, from the root: the staging object in `.office/uploads/` of a single part,
   * or the multipart upload's key, which is `path` itself when it was free as the write began.
   */
  readonly uploadPath: string;
  /** The multipart upload's id; empty for a single part. */
  readonly uploadId: string;
}

const KINDS: readonly S3WriteKind[] = ["single", "multipart"];
const WRITE_MODES: readonly WriteMode[] = ["if-free", "replace"];

export function tokenOf(write: S3Write): WriteToken {
  return {
    write: write.kind,
    path: write.path,
    mode: write.mode,
    size: String(write.size),
    partSize: String(write.partSize),
    uploadPath: write.uploadPath,
    uploadId: write.uploadId,
  };
}

export function writeOf(token: WriteToken): S3Write {
  const { write: kind, path, mode, size, partSize, uploadPath, uploadId } = token;
  const sizeNumber = Number(size);
  const partSizeNumber = Number(partSize);
  if (
    !KINDS.includes(kind as S3WriteKind) ||
    path === undefined ||
    !WRITE_MODES.includes(mode as WriteMode) ||
    !isCount(sizeNumber) ||
    !isCount(partSizeNumber) ||
    partSizeNumber === 0 ||
    uploadPath === undefined ||
    uploadId === undefined ||
    (kind === "multipart") === (uploadId === "")
  ) {
    throw new StorageFailure("refused-by-the-storage", "The write's token isn't an S3 storage's.");
  }
  return {
    kind: kind as S3WriteKind,
    path,
    mode: mode as WriteMode,
    size: sizeNumber,
    partSize: partSizeNumber,
    uploadPath,
    uploadId,
  };
}

/** How many parts a write of `size` bytes in parts of `partSize` has; an empty file has one. */
export function partCountOf(size: number, partSize: number): number {
  return Math.max(1, Math.ceil(size / partSize));
}

/** How many bytes part `partNumber` (from 1) of a write holds: `partSize`, the last one the rest. */
export function expectedPartBytes(write: S3Write, partNumber: number): number {
  return Math.min(write.partSize, write.size - (partNumber - 1) * write.partSize);
}

export function isCount(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}
