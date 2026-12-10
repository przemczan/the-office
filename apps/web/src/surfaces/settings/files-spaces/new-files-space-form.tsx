import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { NewFilesSpace } from "@the-office/contracts";
import { Button, Card } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { addFilesSpace, filesSpaceQueries } from "../../../api/files.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { useToast } from "../../../shell/toasts.tsx";
import { SettingsCardTitle } from "../settings-card-parts.tsx";
import { STORAGE_CHECK_FAILED } from "./files-space-save.ts";
import {
  draftProblems,
  NEW_FILES_SPACE_DRAFT,
  newFilesSpaceOf,
} from "./files-space-storage-draft.ts";
import { ADD_A_FILES_SPACE, CHECKING_THE_STORAGE } from "./files-space-words.ts";
import { StorageFields } from "./storage-fields.tsx";

/**
 * Add a Files space's form, in the open item's place (spec screens/settings.md, "Files spaces"):
 * its Save runs the connection check and adds it, then opens it. `listed` says whether Discard
 * has a list to go back to.
 */
export function NewFilesSpaceForm({ listed }: { readonly listed: boolean }): ReactNode {
  const [draft, setDraft] = useState(NEW_FILES_SPACE_DRAFT);
  const queryClient = useQueryClient();
  const showToast = useToast();
  const navigate = useNavigate();
  const adding = useMutation({
    mutationFn: (given: NewFilesSpace) => addFilesSpace(given),
    onSuccess: async (added) => {
      queryClient.setQueryData(filesSpaceQueries.one(added.id).queryKey, added);
      await queryClient.invalidateQueries({ queryKey: filesSpaceQueries.list().queryKey });
      showToast(`${added.name} was added.`);
      await navigate({
        to: "/settings/files-spaces/$filesSpaceId",
        params: { filesSpaceId: added.id },
      });
    },
  });
  const problems = draftProblems(draft, undefined);
  const touched = draft !== NEW_FILES_SPACE_DRAFT;
  return (
    <Card title={<SettingsCardTitle icon="plus">{ADD_A_FILES_SPACE}</SettingsCardTitle>}>
      <div className="files-space-storage">
        <StorageFields
          draft={draft}
          saved={undefined}
          change={setDraft}
          disabled={adding.isPending}
        />
        {adding.error && <RefusalAlert title={STORAGE_CHECK_FAILED} error={adding.error} />}
        <div className="settings-actions">
          <span className="settings-actions-state" role="status">
            {adding.isPending ? CHECKING_THE_STORAGE : touched ? (problems[0] ?? "") : ""}
          </span>
          <Button
            variant="secondary"
            disabled={adding.isPending || (!touched && !listed)}
            onClick={() => {
              setDraft(NEW_FILES_SPACE_DRAFT);
              adding.reset();
              if (listed) void navigate({ to: "/settings/files-spaces" });
            }}
          >
            Discard
          </Button>
          <Button
            loading={adding.isPending}
            disabled={problems.length > 0}
            title={problems[0]}
            onClick={() => adding.mutate(newFilesSpaceOf(draft))}
          >
            Save
          </Button>
        </div>
      </div>
    </Card>
  );
}
