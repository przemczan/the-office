import { Alert } from "@the-office/ui";
import type { ReactNode } from "react";
import { ApiError } from "../api/api-client.ts";
import { timeMarkWords } from "./time.ts";

/**
 * Every reason the service refused a change, or what went wrong on the way; a refused Start names
 * the waits beside it, their resets in the reader's time zone.
 */
export function RefusalAlert({
  title,
  error,
  action,
}: {
  readonly title: string;
  readonly error: Error;
  /** A button on its right, such as Try again. */
  readonly action?: ReactNode;
}): ReactNode {
  const reasons = refusalReasons(error);
  return (
    <Alert tone="danger" title={title} action={action}>
      <ul className="refusal-reasons">
        {reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
    </Alert>
  );
}

/** Every reason the service gave for refusing, or what went wrong on the way, in the reader's time. */
export function refusalReasons(error: Error): string[] {
  return (error instanceof ApiError ? error.reasons : [error.message]).map((reason) =>
    timeMarkWords(reason),
  );
}
