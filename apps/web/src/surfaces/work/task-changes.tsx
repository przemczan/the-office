import { useQuery } from "@tanstack/react-query";
import type { BadgeProps } from "@the-office/ui";
import type { Task, TaskChanges, TestResult, TestResultState } from "@the-office/contracts";
import { Badge } from "@the-office/ui";
import type { ReactNode } from "react";
import { pipelineQueries } from "../../api/pipelines.ts";
import { projectQueries } from "../../api/projects.ts";
import { BlockLoader } from "../../shell/block-loader.tsx";
import { ChangedFiles, UnfoldAll, useUnfoldedFiles } from "./changed-files.tsx";
import { editorLink, TEST_RESULT_WORDS } from "./changes-words.ts";
import { RecordBlock } from "./record-block.tsx";
import { firstLine } from "./stage-words.ts";

const TEST_RESULT_TONES: Readonly<Record<TestResultState, NonNullable<BadgeProps["tone"]>>> = {
  passed: "success",
  failed: "danger",
  skipped: "neutral",
  "not-run": "neutral",
};

/** The Task's Changes tab: what its commits changed, read as it opens and after each Stage. */
export function ChangesTab({ task }: { readonly task: Task }): ReactNode {
  const changes = useQuery(projectQueries.taskChanges(task.projectId, task.id));
  const stages = useQuery(pipelineQueries.taskStages(task.id));
  if (changes.error) {
    return (
      <RecordBlock icon="git-compare" title="Files changed">
        <p className="task-quiet">The changes can't be read: {changes.error.message}</p>
      </RecordBlock>
    );
  }
  if (!changes.data) return <BlockLoader shape="rows" count={4} label="Loading the changes…" />;
  return <ChangesView changes={changes.data} testResults={stages.data?.testResults ?? []} />;
}

/**
 * The files a Task changed with their lines, each folded to its header until a click shows its diff
 * against the base branch, and the latest test results (prototypes/app/task.js, `changesHtml`); a
 * Gate shows the same.
 */
export function ChangesView({
  changes,
  testResults,
}: {
  readonly changes: TaskChanges;
  readonly testResults: readonly TestResult[];
}): ReactNode {
  const unfolding = useUnfoldedFiles(changes.files);
  if (changes.files.length === 0) {
    return (
      <RecordBlock icon="git-compare" title="Files changed">
        <p className="task-quiet">No changes yet.</p>
      </RecordBlock>
    );
  }
  return (
    <RecordBlock
      icon="git-compare"
      title={`Files changed · ${changes.files.length}`}
      actions={
        <span className="changes-actions">
          <UnfoldAll unfolding={unfolding} />
          {changes.worktreePath !== null && (
            <a className="changes-open" href={editorLink(changes.worktreePath)}>
              Open in editor
            </a>
          )}
        </span>
      }
    >
      <ChangedFiles
        changes={changes}
        against="the base branch"
        worktreePath={changes.worktreePath}
        unfolding={unfolding}
      />
      <TestResults results={testResults} />
    </RecordBlock>
  );
}

function TestResults({ results }: { readonly results: readonly TestResult[] }): ReactNode {
  return (
    <div className="changes-tests">
      <span className="task-quiet">Tests:</span>
      {results.length === 0 ? (
        <Badge tone="neutral">{TEST_RESULT_WORDS["not-run"]}</Badge>
      ) : (
        results.map((result) => (
          <span
            key={result.stageKey}
            title={result.detail === null ? undefined : firstLine(result.detail)}
          >
            <Badge tone={TEST_RESULT_TONES[result.state]}>
              {result.name} {TEST_RESULT_WORDS[result.state]}
            </Badge>
          </span>
        ))
      )}
    </div>
  );
}
