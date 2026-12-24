import { Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CheckYourselfList, CheckYourselfStatement, Task } from "@the-office/contracts";
import { Badge, Button, Checkbox } from "@the-office/ui";
import type { ReactNode } from "react";
import { openBugTaskFromStatement, taskQueries, tickCheckYourself } from "../../api/work.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { momentWords } from "../../shell/time.ts";
import { useToast } from "../../shell/toasts.tsx";
import { useUserName } from "../../shell/use-user-name.ts";
import { KindGlyph } from "../../shell/work/task-state-badge.tsx";
import { RecordFold } from "./record-fold.tsx";
import { useFold } from "./record-folds.ts";

/**
 * A Done Task's Check yourself list (spec §2.1.3): the statements left to the user, who ticks them
 * as they check them and opens a Bug Task from one that turned out wrong. Nothing shows for a Task
 * with no list.
 */
export function CheckYourselfBlock({ task }: { readonly task: Task }): ReactNode {
  const done = task.state === "done";
  const { data: list, error } = useQuery({
    ...taskQueries.checkYourself(task.id),
    enabled: done,
  });
  const fold = useFold({ kind: "task", id: task.id }, "check-yourself", true);
  if (!done) return null;
  if (!list) {
    return error && <RefusalAlert title="The Check yourself list wasn't read" error={error} />;
  }
  if (list.statements.length === 0) return null;
  const { checked, statements } = list;
  const checkedWords = `${checked} of ${statements.length} checked`;
  return (
    <RecordFold
      fold={fold}
      icon="list-checks"
      title="Check yourself"
      summary={checkedWords}
      // An open fold hides its summary.
      side={
        fold.isOpen ? (
          <Badge {...(checked === statements.length && { tone: "success" })}>{checkedWords}</Badge>
        ) : undefined
      }
    >
      <ul className="check-yourself">
        {statements.map((statement) => (
          <li key={statement.number}>
            <CheckYourselfRow taskId={task.id} statement={statement} />
          </li>
        ))}
      </ul>
    </RecordFold>
  );
}

function CheckYourselfRow({
  taskId,
  statement,
}: {
  readonly taskId: string;
  readonly statement: CheckYourselfStatement;
}): ReactNode {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const { queryKey } = taskQueries.checkYourself(taskId);
  const ticking = useMutation({
    mutationFn: (ticked: boolean) => tickCheckYourself(taskId, statement.number, ticked),
    onSuccess: (list) => queryClient.setQueryData(queryKey, list),
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
  const openingBug = useMutation({
    mutationFn: () => openBugTaskFromStatement(taskId, statement.number),
    onSuccess: ({ id, title }) => {
      queryClient.setQueryData(
        queryKey,
        (list: CheckYourselfList | undefined) =>
          list && {
            ...list,
            statements: list.statements.map((each) =>
              each.number === statement.number ? { ...each, bugTask: { id, title } } : each,
            ),
          },
      );
      showToast("Bug Task opened in Backlog.");
    },
    // Its Caused bugs list names the new Bug too.
    onSettled: () => queryClient.invalidateQueries(taskQueries.list()),
  });
  const { ticked, bugTask } = statement;
  return (
    // The Checkbox isn't named by its label, so the group names it.
    <div className="check-yourself-row" role="group" aria-label={statement.statement}>
      <div className="check-yourself-statement">
        <Checkbox
          checked={ticked !== null}
          disabled={ticking.isPending}
          onChange={(checked) => ticking.mutate(checked)}
          label={<span className="check-yourself-words">{statement.statement}</span>}
          description={<StatementNotes statement={statement} />}
        />
      </div>
      <div className="check-yourself-bug">
        {bugTask ? (
          <Link to="/tasks/$taskId" params={{ taskId: bugTask.id }} className="check-yourself-link">
            <KindGlyph kind="bug" size={13} />
            {bugTask.title}
          </Link>
        ) : (
          <Button
            size="sm"
            variant="secondary"
            loading={openingBug.isPending}
            disabled={openingBug.isPending}
            onClick={() => openingBug.mutate()}
          >
            Open a Bug Task
          </Button>
        )}
      </div>
      {ticking.error && <RefusalAlert title="The tick wasn't saved" error={ticking.error} />}
      {openingBug.error && (
        <RefusalAlert title="The Bug Task wasn't opened" error={openingBug.error} />
      )}
    </div>
  );
}

/** Why the statement is the user's to check, and who checked it and when once ticked. */
function StatementNotes({ statement }: { readonly statement: CheckYourselfStatement }): ReactNode {
  const userName = useUserName();
  const { reason, ticked } = statement;
  return (
    <span className="check-yourself-notes">
      {reason === "not-reported-met" && (
        <Badge tone="warning" size="sm">
          Not reported met
        </Badge>
      )}
      {outOfReachWords(statement)}
      {ticked && (
        <span>
          Checked by {userName(ticked.by, "you")},{" "}
          <time dateTime={ticked.at}>{momentWords(ticked.at)}</time>
        </span>
      )}
    </span>
  );
}

function outOfReachWords({ reason, why }: CheckYourselfStatement): ReactNode {
  if (why !== null) return <span>Out of reach: {why}</span>;
  return reason === "out-of-reach" ? <span>Out of reach</span> : null;
}
