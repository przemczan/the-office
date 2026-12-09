import { StorageFailure, type StorageFailureKind } from "../../domain/storage-failure.js";

// How a local disk's errors are answered through the port (spec §2.17, "The storage port"): by
// the errno Node gives, keeping its message.

const KIND_BY_CODE: Readonly<Record<string, StorageFailureKind>> = {
  ENOENT: "not-found",
  EEXIST: "already-there",
  ENOTEMPTY: "already-there",
  EACCES: "not-allowed",
  EPERM: "not-allowed",
  EROFS: "not-allowed",
  ENOSPC: "full",
  EDQUOT: "full",
  EIO: "unreachable",
  ENOTCONN: "unreachable",
  ESTALE: "unreachable",
  EHOSTDOWN: "unreachable",
  ENODEV: "unreachable",
  ENXIO: "unreachable",
};

/** A local disk's error as the port's failure; one already a `StorageFailure` as it is. */
export function storageFailureOf(error: unknown): StorageFailure {
  if (error instanceof StorageFailure) return error;
  const code = errorCode(error);
  const message = error instanceof Error ? error.message : String(error);
  return new StorageFailure((code && KIND_BY_CODE[code]) || "refused-by-the-storage", message);
}

/** The errno code of a Node error, such as `ENOENT`. */
export function errorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("code" in error)) return undefined;
  return typeof error.code === "string" ? error.code : undefined;
}
