import { useMutation } from "@tanstack/react-query";
import type { Server, ServerGiven } from "@the-office/contracts";
import { Button, Card } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { changeServer, useTakeAnsweredServer } from "../../../api/servers.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { useToast } from "../../../shell/toasts.tsx";
import { SettingsCardTitle } from "../settings-card-parts.tsx";
import { useConfirmedWords } from "./host-key-cards.tsx";
import { draftChanged, draftOf, editsOf, givenOf, type ServerEdits } from "./server-draft.ts";
import { ServerFields } from "./server-fields.tsx";
import { CONNECTING } from "./server-words.ts";

/**
 * The Connection card of a saved Server: its draft, whose fields follow each read until the user
 * changes them, and its confirmed host key. Not `shown`, it draws nothing and keeps its draft.
 */
export function ConnectionCard({
  server,
  shown,
}: {
  readonly server: Server;
  readonly shown: boolean;
}): ReactNode {
  const [edits, setEdits] = useState<ServerEdits>({});
  const draft = { ...draftOf(server), ...edits };
  const takeAnswered = useTakeAnsweredServer();
  const showToast = useToast();
  const confirmedWords = useConfirmedWords();
  const saving = useMutation({
    mutationFn: (given: ServerGiven) => changeServer(server.id, given),
    onSuccess: async (saved) => {
      await takeAnswered(saved);
      setEdits({});
      showToast(`${saved.name} was saved.`);
    },
  });
  if (!shown) return null;
  const changed = draftChanged(draft, server);
  const checked = givenOf(draft);
  const problem = "problem" in checked ? checked.problem : undefined;
  const { confirmedHostKey } = server;
  return (
    <Card
      title={<SettingsCardTitle icon="server">Connection</SettingsCardTitle>}
      footer="A new address or port asks you to confirm the host key again."
    >
      <div className="server-card-body">
        <ServerFields
          draft={draft}
          change={(next) => setEdits(editsOf(next, server))}
          disabled={saving.isPending}
        />
        {confirmedHostKey && (
          <dl className="server-host-key">
            <dt>Host key</dt>
            <dd>
              <code>{confirmedHostKey.fingerprint}</code>
            </dd>
            <dt>Confirmed</dt>
            <dd>{confirmedWords(confirmedHostKey)}</dd>
          </dl>
        )}
        {saving.error && (
          <RefusalAlert title={`${server.name} wasn't saved`} error={saving.error} />
        )}
        <div className="settings-actions">
          <span className="settings-actions-state" role="status">
            {saving.isPending ? CONNECTING : changed ? (problem ?? "Unsaved changes") : ""}
          </span>
          <Button
            variant="secondary"
            disabled={!changed || saving.isPending}
            title={changed ? undefined : "No changes to discard"}
            onClick={() => {
              setEdits({});
              saving.reset();
            }}
          >
            Discard
          </Button>
          <Button
            loading={saving.isPending}
            disabled={!changed || problem !== undefined}
            title={changed ? problem : "No changes to save"}
            onClick={() => {
              if ("given" in checked) saving.mutate(checked.given);
            }}
          >
            Save
          </Button>
        </div>
      </div>
    </Card>
  );
}
