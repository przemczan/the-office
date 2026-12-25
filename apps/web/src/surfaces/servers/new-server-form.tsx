import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { ServerGiven } from "@the-office/contracts";
import { Button, Card } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { addServer, serverQueries } from "../../api/servers.ts";
import { RefusalAlert } from "../../shell/refusal-alert.tsx";
import { useToast } from "../../shell/toasts.tsx";
import { CardTitle } from "../../shell/card-parts.tsx";
import { givenOf, NEW_SERVER_DRAFT } from "./server-draft.ts";
import { ServerFields } from "./server-fields.tsx";
import { ADD_A_SERVER, CONNECTING } from "./server-words.ts";

/**
 * Add a Server's form, in the open Server's place (spec screens/servers.md): it adds the Server,
 * reads its host key and opens it.
 */
export function NewServerForm(): ReactNode {
  const [draft, setDraft] = useState(NEW_SERVER_DRAFT);
  const queryClient = useQueryClient();
  const showToast = useToast();
  const navigate = useNavigate();
  const adding = useMutation({
    mutationFn: (given: ServerGiven) => addServer(given),
    onSuccess: async (added) => {
      await queryClient.invalidateQueries({ queryKey: serverQueries.list().queryKey });
      showToast(`${added.name} was added.`);
      await navigate({ to: "/servers/$serverId", params: { serverId: added.id } });
    },
  });
  const checked = givenOf(draft);
  const problem = "problem" in checked ? checked.problem : undefined;
  const touched = draft !== NEW_SERVER_DRAFT;
  return (
    <Card
      title={<CardTitle icon="server">{ADD_A_SERVER}</CardTitle>}
      footer="Adding a Server lets nothing in: The Office signs in only as an Installed app, once you run its setup."
    >
      <div className="server-card-body">
        <ServerFields draft={draft} change={setDraft} disabled={adding.isPending} />
        {adding.error && <RefusalAlert title="The Server wasn't added" error={adding.error} />}
        <div className="server-form-actions">
          <span className="server-form-actions-state" role="status">
            {adding.isPending ? CONNECTING : touched ? (problem ?? "") : ""}
          </span>
          <Button
            variant="secondary"
            disabled={adding.isPending}
            onClick={() => void navigate({ to: "/servers" })}
          >
            Cancel
          </Button>
          <Button
            loading={adding.isPending}
            disabled={problem !== undefined}
            title={problem}
            onClick={() => {
              if ("given" in checked) adding.mutate(checked.given);
            }}
          >
            Add and read its host key
          </Button>
        </div>
      </div>
    </Card>
  );
}
