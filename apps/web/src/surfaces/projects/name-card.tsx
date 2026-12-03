import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Project } from "@the-office/contracts";
import { Button, Input } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { projectQueries, renameProject } from "../../api/projects.ts";
import { useToast } from "../../shell/toasts.tsx";
import { ProjectBlock } from "./project-block.tsx";

/**
 * The Project's name, saved by a button rather than at once, as a name is briefly empty while it
 * is typed. Without a draft the field shows the Project's, so a rename from another tab shows here.
 */
export function NameCard({ project }: { readonly project: Project }): ReactNode {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const [draft, setDraft] = useState<string>();
  const changed = draft !== undefined && draft.trim() !== project.name;
  const saving = useMutation({
    mutationFn: (name: string) => renameProject(project.id, name),
    onSuccess: (saved, sent) => {
      queryClient.setQueryData(projectQueries.one(saved.id).queryKey, saved);
      // An edit made while the save ran is a newer draft, and stays.
      setDraft((current) => (current === sent ? undefined : current));
      showToast(`Renamed to ${saved.name}.`);
    },
  });
  return (
    <ProjectBlock icon="pencil" title="Name">
      <form
        aria-label="Name"
        onSubmit={(event) => {
          event.preventDefault();
          if (changed && !saving.isPending) saving.mutate(draft);
        }}
      >
        <Input
          label="Name"
          value={draft ?? project.name}
          onChange={(event) => {
            if (saving.isError) saving.reset();
            setDraft(event.target.value);
          }}
        />
        {saving.error && (
          <p className="project-block-error" role="alert">
            {saving.error.message}
          </p>
        )}
        <div className="project-row">
          <Button
            type="submit"
            size="sm"
            loading={saving.isPending}
            disabled={!changed}
            title={changed ? undefined : "Change the name to save."}
          >
            Save
          </Button>
          {changed && (
            <Button
              variant="secondary"
              size="sm"
              disabled={saving.isPending}
              title={saving.isPending ? "The name is being saved." : undefined}
              onClick={() => {
                saving.reset();
                setDraft(undefined);
              }}
            >
              Discard
            </Button>
          )}
        </div>
      </form>
    </ProjectBlock>
  );
}
