/** The Files space's Office settings (spec §2.17 Defaults, "Upload size limit", "Bin period"). */
export interface FilesSpaceSettings {
  /** The largest file an upload or a save carries, in bytes. */
  readonly uploadSizeLimit: number;
  /** How many days something stays in a bin before it is deleted for good. */
  readonly binPeriodDays: number;
}

/**
 * 1 MB to 80 GB, in decimal bytes: 80 GB stays under S3's 10,000 parts of 8 MiB (about 83.9 GB),
 * so a file at the limit uploads to every storage.
 */
export const UPLOAD_SIZE_LIMIT_RANGE = { min: 1_000_000, max: 80_000_000_000 } as const;

export const BIN_PERIOD_DAYS_RANGE = { min: 1, max: 365 } as const;

export const DEFAULT_FILES_SPACE_SETTINGS: FilesSpaceSettings = {
  uploadSizeLimit: 5_000_000_000,
  binPeriodDays: 30,
};

/** Every problem with the settings, in Settings' words. */
export function filesSpaceSettingsProblems(settings: FilesSpaceSettings): string[] {
  const problems: string[] = [];
  if (!within(settings.uploadSizeLimit, UPLOAD_SIZE_LIMIT_RANGE)) {
    problems.push(
      `The Upload size limit is a whole number of bytes from ${UPLOAD_SIZE_LIMIT_RANGE.min} (1 MB) to ${UPLOAD_SIZE_LIMIT_RANGE.max} (80 GB).`,
    );
  }
  if (!within(settings.binPeriodDays, BIN_PERIOD_DAYS_RANGE)) {
    problems.push(
      `The Bin period is a whole number of days from ${BIN_PERIOD_DAYS_RANGE.min} to ${BIN_PERIOD_DAYS_RANGE.max}.`,
    );
  }
  return problems;
}

function within(value: number, range: { readonly min: number; readonly max: number }): boolean {
  return Number.isInteger(value) && value >= range.min && value <= range.max;
}
