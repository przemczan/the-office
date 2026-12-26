import type { ExperimentFinalCheckRun } from "@the-office/contracts";
import { Badge, Icon } from "@the-office/ui";
import type { ReactNode } from "react";
import { figureWords } from "./experiment-words.ts";

/** The final score of one version with whether it holds up, or how far it is. */
export function FinalRunResult({ run }: { readonly run: ExperimentFinalCheckRun }): ReactNode {
  switch (run.state) {
    case "to-come":
      return <span>Next</span>;
    case "running":
      return (
        <span className="experiment-start-running">
          <Icon name="loader-circle" size={12} />
          Running…
        </span>
      );
    case "failed":
      return (
        <Badge size="sm" tone="danger">
          Failed
        </Badge>
      );
    case "done":
      return (
        <>
          {run.score && <b>{figureWords(run.score)}</b>}
          {/* Null for the start, and for a try with nothing to hold it against. */}
          {run.holdsUp !== null && (
            <Badge size="sm" tone={run.holdsUp ? "success" : "warning"}>
              {run.holdsUp ? "Holds up" : "Doesn't hold up"}
            </Badge>
          )}
        </>
      );
  }
}
