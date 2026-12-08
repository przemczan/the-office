import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { NamedGitStateOperation, Project, Role, TaskSummary } from "@the-office/contracts";
import { Badge } from "@the-office/ui";
import type { ReactNode } from "react";
import { roleQueries } from "../../api/people.ts";
import { projectQueries } from "../../api/projects.ts";
import { taskQueries } from "../../api/work.ts";
import { FoldedList } from "../../shell/folded-list.tsx";
import { namedTimeWords } from "../../shell/time.ts";
import {
  allowedByWords,
  beforeAfterWords,
  GIT_OPERATION_NAMES,
  GIT_OPERATION_OUTCOMES,
  INTERRUPTED_WORDS,
  madeByWords,
  NO_GIT_OPERATIONS,
  pathsOf,
} from "./git-operation-words.ts";
import { ProjectBlock } from "./project-block.tsx";

/**
 * The Project's git operations: the bounded moves Agents made in its repository through The Office
 * (spec §5.5, "Git-state operations"), newest first.
 */
export function GitOperationsBlock({ project }: { readonly project: Project }): ReactNode {
  const operations = useQuery(projectQueries.gitStateOperations(project.id));
  const roles = useQuery(roleQueries.list());
  const tasks = useQuery(taskQueries.list());
  return (
    <ProjectBlock
      icon="git-fork"
      title="Git operations"
      note="Worktrees released, branches fast-forwarded, The Office's clone detached and uncommitted changes discarded through The Office, with who made, asked for and allowed each."
    >
      {operations.error && (
        <p className="project-block-error" role="alert">
          {operations.error.message}
        </p>
      )}
      {operations.data?.length === 0 && <p className="project-block-text">{NO_GIT_OPERATIONS}</p>}
      {operations.data !== undefined && operations.data.length > 0 && (
        <ul className="environment-checks" aria-label="Git operations">
          {operations.data.map((operation) => (
            <OperationLine
              key={operation.id}
              operation={operation}
              roles={roles.data}
              tasks={tasks.data}
            />
          ))}
        </ul>
      )}
    </ProjectBlock>
  );
}

function OperationLine({
  operation,
  roles,
  tasks,
}: {
  readonly operation: NamedGitStateOperation;
  readonly roles: readonly Role[] | undefined;
  readonly tasks: readonly TaskSummary[] | undefined;
}): ReactNode {
  const outcome = GIT_OPERATION_OUTCOMES[operation.outcome];
  const allowed = allowedByWords(operation, roles);
  const paths = pathsOf(operation);
  const { taskId } = operation;
  const taskTitle =
    taskId === null ? undefined : (tasks?.find(({ id }) => id === taskId)?.title ?? "the Task");
  return (
    <li className={`environment-check git-operation ${operation.outcome}`}>
      <span />
      <span className="environment-check-label">
        <span>{GIT_OPERATION_NAMES[operation.operation]}</span>
        <Badge tone={outcome.tone} dot>
          {outcome.label}
        </Badge>
      </span>
      <span className="environment-check-meta">
        <span className="environment-check-detail">
          {[
            namedTimeWords(operation.startedAt),
            `By ${madeByWords(operation, roles)}`,
            ...(operation.askedByName === null ? [] : [`Asked by ${operation.askedByName}`]),
            ...(allowed === undefined ? [] : [allowed]),
          ].join(" · ")}
          {taskId !== null && (
            <>
              {" · "}
              <Link to="/tasks/$taskId" params={{ taskId }}>
                {taskTitle}
              </Link>
            </>
          )}
        </span>
        <span className="environment-check-detail">Why: {operation.why}</span>
        <span className="environment-check-detail">
          {beforeAfterWords(operation)}
          {operation.folder === null ? "" : ` · in ${operation.folder}`}
        </span>
      </span>
      {paths.length > 0 && (
        <div className="git-operation-paths">
          <FoldedList
            className="git-operation-path-list"
            aria-label="Paths"
            items={paths}
            keyOf={(path) => path}
            render={(path) => <code>{path}</code>}
          />
        </div>
      )}
      {operation.outcome === "failed" && operation.detail !== null && (
        <pre className="environment-check-output" aria-label="What git said">
          {operation.detail}
        </pre>
      )}
      {operation.outcome === "interrupted" && (
        <span className="environment-check-meta environment-check-detail">
          {operation.detail ?? INTERRUPTED_WORDS}
        </span>
      )}
    </li>
  );
}
