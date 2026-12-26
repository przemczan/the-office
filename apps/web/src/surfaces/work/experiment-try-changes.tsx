import { useQuery } from "@tanstack/react-query";
import type {
  ExperimentTry,
  ExperimentTryChanges as TryChanges,
  ExperimentTryChangesOf,
} from "@the-office/contracts";
import { SegmentedControl } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { experimentQueries } from "../../api/experiments.ts";
import { ChangedFiles, UnfoldAll, useUnfoldedFiles } from "./changed-files.tsx";
import type { TriedExperiment } from "./experiment-try-words.ts";
import { triesWords } from "./experiment-words.ts";

/** What a try changed: alone, or with every try kept before it, which it builds on. */
export function ExperimentTryChanges({
  tried: { experiment, progress },
  shown: { number, change },
}: {
  readonly tried: TriedExperiment;
  readonly shown: ExperimentTry;
}): ReactNode {
  const [of, setOf] = useState<ExperimentTryChangesOf>("try");
  const changes = useQuery(experimentQueries.tryChanges(experiment.id, number, of));
  const keptBefore = progress.finished.filter(
    (each) => each.number < number && each.result === "kept",
  ).length;
  const count = keptBefore === 0 ? "" : `, ${triesWords(keptBefore + 1)}`;
  return (
    <section aria-label="Changes">
      <h4>Changes</h4>
      <div className="experiment-changes-of">
        <SegmentedControl
          size="sm"
          options={[
            { value: "try", label: "This try alone" },
            { value: "all", label: `Everything up to it${count}` },
          ]}
          value={of}
          onChange={(chosen) => setOf(chosen === "all" ? "all" : "try")}
        />
      </div>
      {changes.error && (
        <p className="task-quiet">The changes can&apos;t be read: {changes.error.message}</p>
      )}
      {changes.data && (
        <Files
          key={of}
          changes={changes.data}
          against={of === "try" ? "the best before it" : "the start"}
          isFinished={change !== ""}
        />
      )}
    </section>
  );
}

function Files({
  changes,
  against,
  isFinished,
}: {
  readonly changes: TryChanges;
  readonly against: string;
  /** Whether the Agent finished its change, whose files alone are kept. */
  readonly isFinished: boolean;
}): ReactNode {
  const unfolding = useUnfoldedFiles(changes.files);
  if (changes.files.length === 0) {
    return (
      <p className="task-quiet">
        {isFinished ? "It changed no file." : "No change was finished, so none is kept."}
      </p>
    );
  }
  return (
    <>
      <ChangedFiles changes={changes} against={against} unfolding={unfolding} />
      {changes.files.length > 1 && (
        <span className="changes-actions">
          <UnfoldAll unfolding={unfolding} />
        </span>
      )}
    </>
  );
}
