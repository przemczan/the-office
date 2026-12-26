import { Link } from "@tanstack/react-router";
import type { TaskFromTry } from "@the-office/contracts";
import { Icon } from "@the-office/ui";
import type { ReactNode } from "react";

/**
 * "From the Experiment Faster unit tests, try 9", in the Task page's facts line, linking to the
 * try; with no link once the Experiment is removed (spec §2.21, "A Task from a try").
 */
export function ExperimentFact({
  fromTry: { experimentId, experimentTitle, number },
}: {
  readonly fromTry: TaskFromTry;
}): ReactNode {
  const words = `From the Experiment ${experimentTitle}, try ${number}`;
  return (
    <span className="task-head-priority">
      <Icon name="flask-conical" size={12} />
      {experimentId === null ? (
        words
      ) : (
        <Link
          to="/work/experiments/$experimentId/tries/$tryNumber"
          params={{ experimentId, tryNumber: String(number) }}
        >
          {words}
        </Link>
      )}
    </span>
  );
}
