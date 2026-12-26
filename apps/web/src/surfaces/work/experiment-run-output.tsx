import { useQuery } from "@tanstack/react-query";
import { Alert, Button } from "@the-office/ui";
import { useId, useState, type ReactNode } from "react";
import type { ExperimentOutputQuery } from "../../api/experiments.ts";

/** "Show the output" on a line of a run, with the output under the line once it is asked for. */
export function RunOutputFold({
  output,
  name,
}: {
  readonly output: ExperimentOutputQuery;
  readonly name: string;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const outputId = useId();
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        aria-expanded={open}
        aria-controls={outputId}
        aria-label={`${open ? "Hide" : "Show"} the output of ${name}`}
        onClick={() => setOpen(!open)}
      >
        {open ? "Hide the output" : "Show the output"}
      </Button>
      {open && (
        <div id={outputId} className="experiment-start-output">
          <RunOutput output={output} name={name} />
        </div>
      )}
    </>
  );
}

export function RunOutput({
  output,
  name,
}: {
  readonly output: ExperimentOutputQuery;
  readonly name: string;
}): ReactNode {
  const { data, error } = useQuery(output);
  if (error) return <Alert tone="danger" title={error.message} />;
  if (!data) return null;
  if (data.removed) return <p>It was removed after 30 days.</p>;
  if (data.output.trim() === "") return <p>It printed nothing.</p>;
  return (
    <pre ref={scrolledToItsEnd} tabIndex={0} role="group" aria-label={`Output of ${name}`}>
      {data.output}
    </pre>
  );
}

/** The end of an output says how it went. */
function scrolledToItsEnd(output: HTMLPreElement | null): void {
  if (output) output.scrollTop = output.scrollHeight;
}
