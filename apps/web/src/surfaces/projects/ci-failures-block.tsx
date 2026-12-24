import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { CiFailureSettings, Project } from "@the-office/contracts";
import { Alert, Switch } from "@the-office/ui";
import type { ReactNode } from "react";
import { changeCiFailureSettings, projectQueries } from "../../api/projects.ts";
import { ProjectBlock } from "./project-block.tsx";

/**
 * The CI section: whether failed CI runs create Tasks, and whether those have Auto mode on, each
 * change saving both at once. With no code host to read, a switch can only be turned off.
 */
export function CiFailuresBlock({ project }: { readonly project: Project }): ReactNode {
  const { createTasks, autoMode } = project.ciFailureSettings;
  const onCodeHost = project.codeHost !== null;
  const queryClient = useQueryClient();
  const saving = useMutation({
    mutationFn: (settings: CiFailureSettings) => changeCiFailureSettings(project.id, settings),
    onSuccess: (saved) => queryClient.setQueryData(projectQueries.one(saved.id).queryKey, saved),
  });
  return (
    <ProjectBlock icon="activity" title="Failed CI runs">
      {!onCodeHost && (
        <div className="project-ci-no-code-host">
          <Alert tone="info" title="CI runs need a code host The Office reads.">
            This Project&apos;s repository isn&apos;t on one, so no failed CI run creates a Task.
          </Alert>
        </div>
      )}
      <SwitchRow
        name="Failed CI runs create Tasks"
        checked={createTasks}
        disabled={saving.isPending || (!onCodeHost && !createTasks)}
        onChange={(on) => saving.mutate({ createTasks: on, autoMode: on && autoMode })}
      >
        <li>
          A Bug Task opens for a failed run on {project.baseBranch} or a tag, started by a push, a
          schedule, by hand or a release. Pull requests&apos; runs don&apos;t count, nor do runs
          that ended before this was switched on.
        </li>
        <li>
          Each Workflow has at most one open Task for {project.baseBranch} and one for tags; later
          failures join it. After 3 fix Tasks in a row it stops until a run passes.
        </li>
      </SwitchRow>
      <SwitchRow
        name="Those Tasks have Auto mode on"
        checked={autoMode}
        disabled={saving.isPending || !createTasks || (!onCodeHost && !autoMode)}
        onChange={(on) => saving.mutate({ createTasks, autoMode: on })}
      >
        <li>With Auto mode off, each Task waits for you to confirm its Plan.</li>
        {!createTasks && <li>Needs &quot;Failed CI runs create Tasks&quot; on first.</li>}
      </SwitchRow>
      {saving.error && (
        <p className="project-block-error" role="alert">
          {saving.error.message}
        </p>
      )}
    </ProjectBlock>
  );
}

function SwitchRow({
  name,
  checked,
  disabled,
  onChange,
  children,
}: {
  readonly name: string;
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly onChange: (on: boolean) => void;
  /** Its hints, a list item each. */
  readonly children: ReactNode;
}): ReactNode {
  return (
    <div className="project-setting" role="group" aria-label={name}>
      <div className="project-setting-words">
        <span className="project-setting-name">{name}</span>
        <ul className="project-setting-line project-setting-hints">{children}</ul>
      </div>
      <div className="project-setting-control inline">
        <Switch checked={checked} disabled={disabled} onChange={onChange} />
      </div>
    </div>
  );
}
