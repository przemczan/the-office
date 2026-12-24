import type { TaskStages } from "@the-office/contracts";
import { Badge, Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import {
  reportedMetCount,
  YOURS_TO_CHECK,
  type DefinitionOfDoneReports,
} from "../../shell/work/work-words.ts";

/** What the Agents reported on the statements, by their numbers from 1. */
export type StatementReports = DefinitionOfDoneReports &
  Pick<TaskStages, "definitionOfDoneOutOfReach">;

/**
 * The statements by their numbers. Once the Task has started, each Reported met is marked, and each
 * of the user's own, with why when it is Out of reach: `reports` is the service's answer, the walk's
 * own rule, and is never worked out here.
 */
export function DefinitionOfDoneStatements({
  statements,
  reports,
}: {
  readonly statements: readonly string[];
  /** Undefined before the Task starts. */
  readonly reports: StatementReports | undefined;
}): ReactNode {
  return (
    <ol className="task-dod">
      {statements.map((statement, index) => {
        const outOfReach = reports?.definitionOfDoneOutOfReach.find(
          (reported) => reported.statement === index + 1,
        );
        return (
          <li key={statement}>
            {reports?.definitionOfDoneMet.includes(index + 1) && (
              <span className="task-dod-met" role="img" aria-label="Reported met">
                <Icon name="check" size={12} />
              </span>
            )}
            {statement}
            {reports?.definitionOfDoneYours.includes(index + 1) && (
              <>
                {" "}
                <Badge size="sm">{YOURS_TO_CHECK}</Badge>
              </>
            )}
            {outOfReach && <span className="task-dod-why">Out of reach: {outOfReach.why}</span>}
          </li>
        );
      })}
    </ol>
  );
}

/** How many statements are Reported met, on the fold's side where a planned Task shows Confirmed. */
export function ReportedMetBadge({
  statements,
  reports,
}: {
  readonly statements: readonly string[];
  readonly reports: DefinitionOfDoneReports;
}): ReactNode {
  const { met, total } = reportedMetCount(statements, reports);
  if (total === 0) return <Badge>{YOURS_TO_CHECK}</Badge>;
  if (met === total) return <Badge tone="success">All Reported met</Badge>;
  return (
    <Badge>
      {met} / {total}
    </Badge>
  );
}
