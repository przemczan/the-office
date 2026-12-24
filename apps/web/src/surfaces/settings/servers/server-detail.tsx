import { useMutation } from "@tanstack/react-query";
import type { Server } from "@the-office/contracts";
import { Alert, Badge, Button, Card, Icon } from "@the-office/ui";
import { useState, type ReactNode } from "react";
import { testServerConnection, useTakeAnsweredServer } from "../../../api/servers.ts";
import { FullAccessBadge } from "../../../shell/installed-apps/installed-app-parts.tsx";
import {
  useAppsOnServer,
  useHasFullAccess,
} from "../../../shell/installed-apps/use-apps-on-server.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { SERVER_STATE_BADGES, testedWords } from "../../../shell/server-words.ts";
import { momentWords } from "../../../shell/time.ts";
import { useToast } from "../../../shell/toasts.tsx";
import { ConnectionCard } from "./connection-card.tsx";
import { ConfirmHostKeyCard, HostKeyChangedCard } from "./host-key-cards.tsx";
import { InstalledAppsHereCard } from "./installed-apps-here-card.tsx";
import { RemoveServerDialog } from "./remove-server-dialog.tsx";
import { appsOnItWords } from "./server-words.ts";

/** An open Server in Settings (spec screens/settings.md, "Servers"). */
export function ServerDetail({ server }: { readonly server: Server }): ReactNode {
  const [removing, setRemoving] = useState(false);
  return (
    <>
      <ServerHead server={server} remove={() => setRemoving(true)} />
      {server.unreachableReason !== null && (
        <Alert tone="danger" title="Unreachable">
          {server.unreachableReason}
        </Alert>
      )}
      <ServerConnection server={server} />
      <InstalledAppsHereCard server={server} />
      {removing && <RemoveServerDialog server={server} onClose={() => setRemoving(false)} />}
    </>
  );
}

function ServerHead({
  server,
  remove,
}: {
  readonly server: Server;
  readonly remove: () => void;
}): ReactNode {
  const takeAnswered = useTakeAnsweredServer();
  const showToast = useToast();
  const testing = useMutation({
    mutationFn: () => testServerConnection(server.id),
    onSuccess: async (tested) => {
      await takeAnswered(tested);
      showToast(testedWords(tested));
    },
  });
  const apps = useAppsOnServer(server.id) ?? [];
  const hasFullAccess = useHasFullAccess(server.id);
  const appsOnIt = appsOnItWords(apps.map(({ projectName }) => projectName));
  const { tone, label } = SERVER_STATE_BADGES[server.state];
  return (
    <Card>
      <header className="server-head">
        <div className="server-head-words">
          <div className="server-head-title">
            <h2 className="server-head-name">{server.name}</h2>
            <Badge size="sm" tone={tone}>
              {label}
            </Badge>
            {hasFullAccess && <FullAccessBadge app={{ fullAccess: "on" }} />}
          </div>
          <div className="server-head-facts">
            <code>
              {server.address}:{server.port}
            </code>
            <span>Tested {momentWords(server.testedAt)}</span>
          </div>
        </div>
        <div className="server-head-actions">
          <Button
            variant="secondary"
            iconLeft={<Icon name="refresh-cw" size={15} />}
            loading={testing.isPending}
            onClick={() => testing.mutate()}
          >
            Test the connection
          </Button>
          <Button
            variant="danger-ghost"
            iconLeft={<Icon name="trash-2" size={15} />}
            disabled={appsOnIt !== undefined}
            title={appsOnIt}
            onClick={remove}
          >
            Remove
          </Button>
        </div>
      </header>
      {testing.error && <RefusalAlert title="The connection wasn't tested" error={testing.error} />}
    </Card>
  );
}

/**
 * The host key that waits for the user, and the Connection card. A first host key takes the
 * card's place until the user says the fingerprints differ: the address may be the mistake.
 */
function ServerConnection({ server }: { readonly server: Server }): ReactNode {
  const { confirmedHostKey: confirmed, hostKeyToConfirm: hostKey } = server;
  // What was compared, so another address or another host key is asked about afresh.
  const compared = `${server.address} ${server.port} ${hostKey?.fingerprint}`;
  const [foundToDiffer, setFoundToDiffer] = useState<string>();
  if (hostKey === null) return <ConnectionCard server={server} />;
  if (confirmed !== null) {
    return (
      <>
        <HostKeyChangedCard server={server} confirmed={confirmed} hostKey={hostKey} />
        <ConnectionCard server={server} />
      </>
    );
  }
  if (foundToDiffer !== compared) {
    return (
      <ConfirmHostKeyCard
        server={server}
        hostKey={hostKey}
        theyDiffer={() => setFoundToDiffer(compared)}
      />
    );
  }
  return (
    <>
      <Alert
        tone="warning"
        title="Don't confirm this host key"
        action={
          <Button variant="secondary" size="sm" onClick={() => setFoundToDiffer(undefined)}>
            Compare again
          </Button>
        }
      >
        Another machine answered in your Server's place. Check the address and the port below.
      </Alert>
      <ConnectionCard server={server} />
    </>
  );
}
