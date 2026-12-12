import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ARCHIVE_PERIOD_MAX } from "@the-office/contracts";
import { Stepper } from "@the-office/ui";
import type { ReactNode } from "react";
import { archivePeriodQuery, changeArchivePeriod } from "../../../api/work.ts";
import { SettingsProblem } from "../settings-card-parts.tsx";
import { daysWords, FilesSpacesCard } from "./files-spaces-card.tsx";
import { LimitCard, LimitRow } from "./limit-row.tsx";

/** Settings › Office limits › Keeping: how long finished Tasks and deleted files are kept. */
export function KeepingTab(): ReactNode {
  return (
    <div className="limits-body" data-single="">
      <div className="limits-cards">
        <ArchiveCard />
        <FilesSpacesCard />
      </div>
    </div>
  );
}

function ArchiveCard(): ReactNode {
  const queryClient = useQueryClient();
  const period = useQuery(archivePeriodQuery());
  const saving = useMutation({
    mutationFn: changeArchivePeriod,
    onSuccess: (saved) => queryClient.setQueryData(archivePeriodQuery().queryKey, saved),
  });
  return (
    <LimitCard
      icon="archive"
      title="Archive"
      foot="A change applies from the next daily run."
      problems={
        <>
          <SettingsProblem title="The Archive period can't be read" error={period.error} />
          <SettingsProblem title="The Archive period can't be saved" error={saving.error} />
        </>
      }
    >
      <LimitRow
        title="Archive period"
        notes={[
          "Done and Dropped Tasks finished longer ago than this are archived at the next daily run, including those already finished. A restored Task gets a full period again from its Restore.",
        ]}
      >
        {period.data && (
          <Stepper
            label="the Archive period"
            value={period.data.archivePeriod}
            min={1}
            max={ARCHIVE_PERIOD_MAX}
            format={daysWords}
            disabled={saving.isPending}
            onChange={(archivePeriod) => saving.mutate(archivePeriod)}
          />
        )}
      </LimitRow>
    </LimitCard>
  );
}
