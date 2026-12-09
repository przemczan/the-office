import { describe, expect, it } from "vitest";
import {
  BIN_PERIOD_DAYS_RANGE,
  DEFAULT_FILES_SPACE_SETTINGS,
  filesSpaceSettingsProblems,
  UPLOAD_SIZE_LIMIT_RANGE,
} from "./files-space-settings.js";

describe("the Files space settings", () => {
  it("default to 5 GB and 30 days, which keep the rule", () => {
    expect(DEFAULT_FILES_SPACE_SETTINGS).toEqual({
      uploadSizeLimit: 5_000_000_000,
      binPeriodDays: 30,
    });
    expect(filesSpaceSettingsProblems(DEFAULT_FILES_SPACE_SETTINGS)).toEqual([]);
  });

  it("take 1 MB to 80 GB and 1 to 365 days, both ends included", () => {
    expect(
      filesSpaceSettingsProblems({
        uploadSizeLimit: UPLOAD_SIZE_LIMIT_RANGE.min,
        binPeriodDays: BIN_PERIOD_DAYS_RANGE.max,
      }),
    ).toEqual([]);
    expect(
      filesSpaceSettingsProblems({
        uploadSizeLimit: UPLOAD_SIZE_LIMIT_RANGE.max,
        binPeriodDays: BIN_PERIOD_DAYS_RANGE.min,
      }),
    ).toEqual([]);
  });

  it("refuse values outside the ranges, or not whole, with every reason", () => {
    expect(
      filesSpaceSettingsProblems({ uploadSizeLimit: 999_999, binPeriodDays: 366 }),
    ).toHaveLength(2);
    expect(
      filesSpaceSettingsProblems({ uploadSizeLimit: 80_000_000_001, binPeriodDays: 0 }),
    ).toHaveLength(2);
    expect(
      filesSpaceSettingsProblems({ uploadSizeLimit: 1_500_000.5, binPeriodDays: 1.5 }),
    ).toHaveLength(2);
  });

  it("keep 80 GB under S3's 10,000 parts of 8 MiB", () => {
    expect(UPLOAD_SIZE_LIMIT_RANGE.max).toBeLessThan(10_000 * 8 * 1024 * 1024);
  });
});
