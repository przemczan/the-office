import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Project } from "@the-office/contracts";
import { Button, Dialog, Icon } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { buildCacheQuery, clearBuildCache } from "../../api/build-caches.ts";
import { testInstanceQueries } from "../../api/test-instances.ts";
import { sizeWords } from "../../shell/files-spaces/files-space-words.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { useToast } from "../../shell/toasts.tsx";
import { ProjectBlock } from "./project-block.tsx";

/**
 * The Project's build cache volume (spec §5.5, "The build cache volume"): its size and Clear. Only
 * a Project that has one shows it; that it couldn't be read shows only where a build would make one.
 */
export function BuildCacheBlock({ project }: { readonly project: Project }): ReactNode {
  const buildCache = useQuery(buildCacheQuery(project.id));
  const testInstances = useQuery(testInstanceQueries.ofProject(project.id));
  const [clearing, setClearing] = useState(false);
  const buildsHere =
    project.runEnvironment === "on" &&
    testInstances.data?.targets.some(({ kind }) => kind === "build-to-install") === true;
  const unread = buildCache.data === undefined && buildCache.error !== null && buildsHere;
  if (!unread && buildCache.data?.exists !== true) return null;
  return (
    <ProjectBlock icon="database" title="Build cache volume">
      <p className="project-block-text">
        What Build to install builds in the run environment keep between them: the build tools&apos;
        caches and the Android debug signing key.
      </p>
      {unread && (
        <RefusalAlert title="The build cache volume wasn't read" error={buildCache.error} />
      )}
      {buildCache.data && (
        <>
          <div className="project-row">
            <span className="project-row-label">Size</span>
            <span className="project-cache-line">
              {buildCacheSizeWords(buildCache.data.sizeBytes)}
            </span>
          </div>
          <div className="run-environment-actions">
            <Button
              variant="secondary"
              size="sm"
              iconLeft={<Icon name="trash-2" size={14} />}
              onClick={() => setClearing(true)}
            >
              Clear
            </Button>
          </div>
        </>
      )}
      {clearing && <ClearDialog project={project} onClose={() => setClearing(false)} />}
    </ProjectBlock>
  );
}

function buildCacheSizeWords(sizeBytes: number | null): string {
  return sizeBytes === null
    ? "Can't be read until the Project's run environment image is built again."
    : sizeWords(sizeBytes);
}

function ClearDialog({
  project,
  onClose,
}: {
  readonly project: Project;
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const clearing = useMutation({
    mutationFn: () => clearBuildCache(project.id),
    onSuccess: (now) => {
      showToast(`Build cache volume of ${project.name} cleared.`);
      onClose();
      queryClient.setQueryData(buildCacheQuery(project.id).queryKey, now);
    },
  });
  return (
    <Dialog
      size="small"
      title="Clear the build cache volume?"
      onClose={onClose}
      actions={
        <Button variant="danger" loading={clearing.isPending} onClick={() => clearing.mutate()}>
          Clear
        </Button>
      }
    >
      <div className="dialog-stack">
        {clearing.error && <RefusalAlert title="It wasn't cleared" error={clearing.error} />}
        <p className="dialog-text">
          The Android debug signing key goes with it, for good. The next build makes a new one, so
          an app of {project.name} installed from an earlier build must be uninstalled, with its
          data, before a new build installs.
        </p>
        <p className="dialog-text">The next build also downloads its dependencies again.</p>
      </div>
    </Dialog>
  );
}
