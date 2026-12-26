import { Alert } from "@the-office/ui";
import type { ReactNode } from "react";

/** Why an Experiment wasn't saved or started, every reason named. */
export function ExperimentReasons({
  title,
  reasons,
}: {
  readonly title: string;
  readonly reasons: readonly string[];
}): ReactNode {
  return (
    <Alert tone="danger" title={title}>
      <ul className="refusal-reasons">
        {reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
    </Alert>
  );
}
