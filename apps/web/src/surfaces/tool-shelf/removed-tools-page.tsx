import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { RESTORE_SHELF_TOOL_ACTION, type RemovedShelfTool } from "@the-office/contracts";
import { Button, Card, Dialog, EmptyState } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { callOfficeAction } from "../../api/api-client.ts";
import { deleteShelfToolForGood, SHELF_TOOLS, shelfToolQueries } from "../../api/shelf-tools.ts";
import { usePageHeading } from "../../shell/page-heading.tsx";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { dayOf } from "../../shell/time.ts";
import { useToast } from "../../shell/toasts.tsx";
import { ToolMark } from "../../shell/tool-mark.tsx";
import "./tool-shelf.css";

/** Removed tools: each kept for 30 days, to restore or to delete for good. */
export function RemovedToolsPage(): ReactNode {
  const { data, error } = useQuery(shelfToolQueries.removed());
  usePageHeading({
    title: "Tool shelf",
    crumb: "Removed tools",
    back: { label: "Tool shelf", to: "/tools" },
  });
  return (
    <div className="tool-shelf">
      {error && !data && <RefusalAlert title="The tools can't be read" error={error} />}
      {data && (
        <Card
          title="Removed tools"
          padding="none"
          actions={<Link to="/tools">Back to the shelf</Link>}
          footer="Restore brings a tool back with its versions and data, and with no access until you allow it again."
        >
          {data.tools.length === 0 ? (
            <EmptyState compact icon="trash-2" title="No removed tools" />
          ) : (
            <ul className="tool-rows" aria-label="Removed tools">
              {data.tools.map((tool) => (
                <RemovedToolRow key={tool.id} tool={tool} />
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}

function RemovedToolRow({ tool }: { readonly tool: RemovedShelfTool }): ReactNode {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const [deleting, setDeleting] = useState(false);
  const restoring = useMutation({
    mutationFn: () => callOfficeAction(RESTORE_SHELF_TOOL_ACTION, { toolId: tool.id }),
    onSuccess: async () => {
      showToast(`${tool.name} is back on the shelf.`);
      await queryClient.invalidateQueries({ queryKey: SHELF_TOOLS });
    },
  });
  return (
    <li className="tool-row">
      <ToolMark tool={tool} size="head" />
      <span className="tool-row-words">
        <b>{tool.name}</b>
        <small>
          Removed by {tool.removedBy} on {dayOf(tool.removedAt)}, deleted for good on{" "}
          {dayOf(tool.deletedForGoodAt)}
        </small>
        {restoring.error && (
          <RefusalAlert title={`${tool.name} wasn't restored`} error={restoring.error} />
        )}
      </span>
      <span className="tool-row-actions">
        <Button
          size="sm"
          variant="secondary"
          loading={restoring.isPending}
          onClick={() => restoring.mutate()}
        >
          Restore
        </Button>
        <Button size="sm" variant="danger" onClick={() => setDeleting(true)}>
          Delete for good
        </Button>
      </span>
      {deleting && <DeleteForGoodDialog tool={tool} onClose={() => setDeleting(false)} />}
    </li>
  );
}

function DeleteForGoodDialog({
  tool,
  onClose,
}: {
  readonly tool: RemovedShelfTool;
  readonly onClose: () => void;
}): ReactNode {
  const queryClient = useQueryClient();
  const showToast = useToast();
  const deleting = useMutation({
    mutationFn: () => deleteShelfToolForGood(tool.id),
    onSuccess: async () => {
      onClose();
      showToast(`${tool.name} was deleted for good.`);
      await queryClient.invalidateQueries({ queryKey: SHELF_TOOLS });
    },
  });
  return (
    <Dialog
      size="small"
      title={`Delete ${tool.name} for good?`}
      onClose={onClose}
      actions={
        <Button variant="danger" loading={deleting.isPending} onClick={() => deleting.mutate()}>
          Delete for good
        </Button>
      }
    >
      <div className="dialog-stack">
        {deleting.error && (
          <RefusalAlert title={`${tool.name} wasn't deleted`} error={deleting.error} />
        )}
        <p className="dialog-text">
          Its versions, its saved data and the copies are deleted now and can't come back.
        </p>
      </div>
    </Dialog>
  );
}
