import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  FILES_SPACE_BIN_PERIOD_DAYS,
  FILES_SPACE_UPLOAD_SIZE_LIMIT,
  type FilesSpaceSettings,
} from "@the-office/contracts";
import { Card, Input, Stepper } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { filesSpaceQueries, setFilesSpaceSettings } from "../../../api/files.ts";
import { SettingsCardTitle, SettingsProblem } from "../settings-card-parts.tsx";

/** The Upload size limit is typed in decimal GB, as the spec states it (2.17 Defaults). */
const BYTES_A_GB = 1_000_000_000;

const UPLOAD_SIZE_LIMIT_HINT =
  "The largest file one upload, or an Agent's copy, may write into a Files space; a larger one is refused before it is sent.";
const BIN_PERIOD_HINT =
  "What is deleted in a Files space stays in its bin this long, then is deleted for good.";
const FILES_SPACES_FOOT =
  "A change applies to what is deleted from now on; what is in a bin already keeps its date.";

/** "5", "0.5", "80": a number of bytes in GB, without trailing zeros. */
export function gbWords(bytes: number): string {
  return String(Number((bytes / BYTES_A_GB).toFixed(3)));
}

/** The bytes a typed number of GB is, or the words saying why it can't be saved. */
export function uploadSizeLimitOf(
  typed: string,
): { readonly bytes: number } | { readonly why: string } {
  const why = `The Upload size limit is from ${gbWords(FILES_SPACE_UPLOAD_SIZE_LIMIT.min)} GB to ${gbWords(FILES_SPACE_UPLOAD_SIZE_LIMIT.max)} GB.`;
  const gb = Number(typed.trim().replace(",", "."));
  if (typed.trim() === "" || !Number.isFinite(gb)) return { why };
  const bytes = Math.round(gb * BYTES_A_GB);
  if (bytes < FILES_SPACE_UPLOAD_SIZE_LIMIT.min || bytes > FILES_SPACE_UPLOAD_SIZE_LIMIT.max) {
    return { why };
  }
  return { bytes };
}

function daysWords(days: number): string {
  return days === 1 ? "1 day" : `${days} days`;
}

/**
 * Settings › Office limits' Files spaces card (screens/settings.md, "Office limits"): the Upload
 * size limit, in GB, saved when its field loses focus or on Enter, and the Bin period, saved at each
 * step; each change sends both.
 */
export function FilesSpacesCard(): ReactNode {
  const queryClient = useQueryClient();
  const read = useQuery(filesSpaceQueries.settings());
  // The limit as typed, until saved; undefined follows what the service has.
  const [typed, setTyped] = useState<string>();
  const [refusal, setRefusal] = useState<Error | null>(null);
  const saving = useMutation({
    mutationFn: setFilesSpaceSettings,
    onSuccess: (saved) => {
      queryClient.setQueryData(filesSpaceQueries.settings().queryKey, saved);
      setTyped(undefined);
      setRefusal(null);
    },
    onError: (error) => setRefusal(error),
  });
  const shown = read.data;
  const save = (settings: FilesSpaceSettings): void => {
    if (!saving.isPending) saving.mutate(settings);
  };
  const saveLimit = (): void => {
    if (shown === undefined || typed === undefined) return;
    const asked = uploadSizeLimitOf(typed);
    if ("why" in asked) {
      setRefusal(new Error(asked.why));
    } else if (asked.bytes === shown.uploadSizeLimit) {
      setTyped(undefined);
      setRefusal(null);
    } else {
      save({ ...shown, uploadSizeLimit: asked.bytes });
    }
  };
  return (
    <Card title={<SettingsCardTitle icon="folder">Files spaces</SettingsCardTitle>}>
      <div className="stepper-row">
        <div className="stepper-row-words">
          <b>Upload size limit</b>
          <p className="settings-note">{UPLOAD_SIZE_LIMIT_HINT}</p>
        </div>
        {shown && (
          <span className="upload-size-limit" onBlur={saveLimit}>
            <Input
              size="sm"
              inputMode="decimal"
              aria-label="Upload size limit in GB"
              aria-invalid={refusal !== null && typed !== undefined}
              value={typed ?? gbWords(shown.uploadSizeLimit)}
              disabled={saving.isPending}
              style={{ width: 84 }}
              onChange={(event) => setTyped(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") saveLimit();
              }}
            />
            <span>GB</span>
          </span>
        )}
      </div>
      <div className="stepper-row">
        <div className="stepper-row-words">
          <b>Bin period</b>
          <p className="settings-note">{BIN_PERIOD_HINT}</p>
        </div>
        {shown && (
          <Stepper
            label="the Bin period"
            value={shown.binPeriodDays}
            min={FILES_SPACE_BIN_PERIOD_DAYS.min}
            max={FILES_SPACE_BIN_PERIOD_DAYS.max}
            format={daysWords}
            disabled={saving.isPending}
            onChange={(binPeriodDays) => save({ ...shown, binPeriodDays })}
          />
        )}
      </div>
      <p className="settings-note stepper-note">{FILES_SPACES_FOOT}</p>
      <SettingsProblem title="The Files space settings can't be read" error={read.error} />
      <SettingsProblem title="The Files space settings can't be saved" error={refusal} />
    </Card>
  );
}
