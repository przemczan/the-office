import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ADD_EXAMPLE_SHELF_TOOL_ACTION, type ExampleShelfTool } from "@the-office/contracts";
import { Button } from "@the-office/ui";
import { useId, type ReactNode } from "react";
import { callOfficeAction } from "../../api/api-client.ts";
import { SHELF_TOOLS } from "../../api/shelf-tools.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { ToolMark } from "../../shell/tool-mark.tsx";

/** The example tools not on the shelf, each of which Add to the shelf makes a tool of the user's own. */
export function Examples({
  examples,
}: {
  readonly examples: readonly ExampleShelfTool[];
}): ReactNode {
  const heading = useId();
  return (
    <section className="tool-examples" aria-labelledby={heading}>
      <div className="tool-examples-head">
        <h2 id={heading}>Examples</h2>
        <span>Adding one makes a tool of your own.</span>
      </div>
      <ul aria-labelledby={heading}>
        {examples.map((example) => (
          <Example key={example.key} example={example} />
        ))}
      </ul>
    </section>
  );
}

function Example({ example }: { readonly example: ExampleShelfTool }): ReactNode {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const adding = useMutation({
    mutationFn: () => callOfficeAction(ADD_EXAMPLE_SHELF_TOOL_ACTION, { example: example.key }),
    onSuccess: async ({ id, waitingVersion }) => {
      await navigate({
        to: "/tools/$toolId",
        params: { toolId: id },
        search: { review: waitingVersion ?? undefined },
      });
      await queryClient.invalidateQueries({ queryKey: SHELF_TOOLS });
    },
  });
  return (
    <li className="tool-example">
      <ToolMark tool={example} />
      <span className="tool-example-words">
        <b>{example.name}</b>
        <span>{example.whatItDoes}</span>
      </span>
      <Button variant="secondary" loading={adding.isPending} onClick={() => adding.mutate()}>
        Add to the shelf
      </Button>
      {adding.error && <RefusalAlert title={`${example.name} wasn't added`} error={adding.error} />}
    </li>
  );
}
