import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Outlet, useMatchRoute, useNavigate, useParams } from "@tanstack/react-router";
import type { Server } from "@the-office/contracts";
import { Alert, Badge, Button, Card, EmptyState, Icon } from "@the-office/ui";
import { useEffect, type ReactNode } from "react";
import { serverQueries, testStaleServerConnections } from "../../api/servers.ts";
import { FullAccessBadge } from "../../shell/installed-apps/installed-app-parts.tsx";
import { useHasFullAccess } from "../../shell/installed-apps/use-apps-on-server.ts";
import { usePageHeading } from "../../shell/page-heading.tsx";
import { SectionLayout, type MenuSection } from "../../shell/section-layout.tsx";
import { SERVER_STATE_BADGES } from "../../shell/server-words.ts";
import { sshHostName } from "../../shell/ssh-host-name.ts";
import { NewServerForm } from "./new-server-form.tsx";
import { ServerDetail } from "./server-detail.tsx";
import { ADD_A_SERVER, NO_SERVER_YET, OPEN_A_SERVER, REACHED_OVER_SSH } from "./server-words.ts";
import "./servers.css";

/**
 * The Servers The Office can reach: an item each, with adding one at the list's foot, beside the
 * open Server or the new form (spec screens/servers.md).
 */
export function ServersPage(): ReactNode {
  const servers = useQuery(serverQueries.list());
  const { serverId } = useParams({ strict: false });
  const matchRoute = useMatchRoute();
  const adding = matchRoute({ to: "/servers/new" }) !== false;
  useStaleConnectionsTested();
  return (
    <div className="servers-page">
      <SectionLayout
        label="Servers"
        sections={(servers.data ?? []).map(serverItem)}
        size="large"
        look="side-column"
        openMark="accent-bar"
        narrow="list-or-open"
        showingOpen={serverId !== undefined || adding}
        back={{ label: "All Servers", to: "/servers" }}
        foot={
          <>
            {servers.data?.length === 0 && <p className="card-note">{NO_SERVER_YET}</p>}
            <AddServerButton />
          </>
        }
        notice={
          servers.error && (
            <Alert tone="danger" title="The Servers can't be read">
              {servers.error.message}
            </Alert>
          )
        }
      >
        <Outlet />
      </SectionLayout>
    </div>
  );
}

/** Opening the page tests again the Servers whose last connection test is too old (spec §2.18). */
function useStaleConnectionsTested(): void {
  const queryClient = useQueryClient();
  const { mutate } = useMutation({
    mutationFn: testStaleServerConnections,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: serverQueries.list().queryKey }),
  });
  useEffect(() => mutate(), [mutate]);
}

function serverItem(server: Server): MenuSection {
  return {
    key: server.id,
    to: "/servers/$serverId",
    params: { serverId: server.id },
    icon: "server",
    label: server.name,
    description: sshHostName({ host: server.address, port: server.port }),
    trailing: <ServerStateBadge server={server} />,
  };
}

/** An item's badge: what its Server needs of the user, else that an app there has Full access. */
function ServerStateBadge({ server }: { readonly server: Server }): ReactNode {
  const hasFullAccess = useHasFullAccess(server.id);
  if (server.state === "reachable") {
    return hasFullAccess && <FullAccessBadge app={{ fullAccess: "on" }} />;
  }
  const { tone, label, rowLabel = label } = SERVER_STATE_BADGES[server.state];
  return (
    <Badge size="sm" tone={tone}>
      {rowLabel}
    </Badge>
  );
}

function AddServerButton(): ReactNode {
  const navigate = useNavigate();
  return (
    <Button
      variant="secondary"
      iconLeft={<Icon name="plus" size={14} />}
      onClick={() => void navigate({ to: "/servers/new" })}
    >
      {ADD_A_SERVER}
    </Button>
  );
}

/** The pane beside the list at the bare /servers, inviting to open a Server or add one. */
export function NoServerOpen(): ReactNode {
  const servers = useQuery(serverQueries.list()).data;
  usePageHeading({ title: "Servers", crumb: servers && countOf(servers) });
  return (
    <div className="servers-empty-pane">
      <EmptyState
        icon="server"
        title={OPEN_A_SERVER}
        description={REACHED_OVER_SSH}
        action={<AddServerButton />}
      />
    </div>
  );
}

function countOf(servers: readonly Server[]): string {
  return servers.length === 1 ? "1 Server" : `${servers.length} Servers`;
}

export function NewServerPage(): ReactNode {
  usePageHeading({ title: "Servers", crumb: ADD_A_SERVER });
  return (
    <div className="server-pane">
      <NewServerForm />
    </div>
  );
}

/** The open Server; nothing until the Servers are read. */
export function ServerPage(): ReactNode {
  const { serverId } = useParams({ strict: false });
  const servers = useQuery(serverQueries.list()).data;
  const server = servers?.find(({ id }) => id === serverId);
  usePageHeading({ title: "Servers", crumb: server?.name });
  if (!servers) return null;
  return (
    <div className="server-pane">
      {server ? (
        // Each Server starts its own draft.
        <ServerDetail key={server.id} server={server} />
      ) : (
        <Card>
          <p className="card-note">This Server isn't here any more.</p>
        </Card>
      )}
    </div>
  );
}
