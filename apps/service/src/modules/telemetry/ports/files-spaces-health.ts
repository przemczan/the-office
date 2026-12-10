/** A Files space's storage kind, as System health names it. */
export type StatsFilesSpaceKind = "local-disk" | "s3-compatible" | "smb";

/** One Files space's state and space left, read from its storage now. */
export interface StatsFilesSpaceHealth {
  readonly id: string;
  readonly name: string;
  readonly kind: StatsFilesSpaceKind;
  /** Null while it is OK; the storage's error, credentials hidden, and since when otherwise. */
  readonly unreachable: { readonly error: string; readonly since: Date } | null;
  /** The last call to its storage that succeeded; null before the first. */
  readonly lastAnsweredAt: Date | null;
  /** In bytes, or `not-reported` where the storage reports none or didn't answer. */
  readonly spaceLeft: number | "not-reported";
}

/**
 * System health's Files spaces block (spec §2.17, "System health"): each Files space read from its
 * storage when asked, so only as the tab asks, never on the Health reading's cadence. The
 * composition root binds it to Files.
 */
export abstract class FilesSpacesHealth {
  /** Every Files space; none when The Office has none. */
  abstract read(): Promise<readonly StatsFilesSpaceHealth[]>;
}
