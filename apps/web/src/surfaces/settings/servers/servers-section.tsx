import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "@tanstack/react-router";
import type { Server } from "@the-office/contracts";
import { Badge, Card, Icon, PickList, PickListItem } from "@the-office/ui";
import { useEffect, useState, type ReactNode } from "react";
import { serverQueries, testStaleServerConnections } from "../../../api/servers.ts";
import { FullAccessBadge } from "../../../shell/installed-apps/installed-app-parts.tsx";
import { useHasFullAccess } from "../../../shell/installed-apps/use-apps-on-server.ts";
import { usePageHeading } from "../../../shell/page-heading.tsx";
import { SERVER_STATE_BADGES } from "../../../shell/server-words.ts";
import { sshHostName } from "../../../shell/ssh-host-name.ts";
import { SettingsProblem } from "../settings-card-parts.tsx";
import { NewServerForm } from "./new-server-form.tsx";
import { ServerDetail } from "./server-detail.tsx";
import { ADD_A_SERVER, NO_SERVER_YET } from "./server-words.ts";
import "./servers.css";

/**
 * Settings › Servers (spec screens/settings.md, "Servers"): the Servers beside the open one, or
 * the new form (`making`), which is open too while there is none. On a narrow page the list or the
 * open Server shows, with "‹ All Servers" back.
 */
export function ServersSection({ making = false }: { readonly making?: boolean }): ReactNode {
  usePageHeading({ title: "Settings", crumb: "Servers" });
  const { serverId } = useParams({ strict: false });
  const list = useQuery(serverQueries.list());
  const firstOpened = useFirstOpened(list.data);
  useStaleConnectionsTested();
  if (!list.data) return <SettingsProblem title="The Servers can't be read" error={list.error} />;
  const servers = list.data;
  const open = serverId === undefined ? firstOpened : servers.find(({ id }) => id === serverId);
  const listed = servers.length > 0;
  // With none listed the list and the new form show together, one under the other.
  const showingDetail = listed && (making || serverId !== undefined);
  return (
    <div className="servers-settings">
      <div className={showingDetail ? "settings-split showing-detail" : "settings-split"}>
        <div className="library-lists">
          <ServerPickList servers={servers} openId={making ? undefined : open?.id} />
        </div>
        <div className="library-detail">
          {listed && (
            <Link className="settings-back" to="/settings/servers">
              <Icon name="chevron-left" size={14} />
              All Servers
            </Link>
          )}
          {making || !listed ? (
            <NewServerForm listed={listed} />
          ) : open ? (
            // Each Server starts its own draft.
            <ServerDetail key={open.id} server={open} />
          ) : (
            <Card>
              <p className="settings-note">This Server isn't here any more.</p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

/** The first Server, which stays the one open when a rename or an added Server changes the order. */
function useFirstOpened(servers: readonly Server[] = []): Server | undefined {
  const [openedId, setOpenedId] = useState<string>();
  const opened = servers.find(({ id }) => id === openedId) ?? servers[0];
  if (opened?.id !== openedId) setOpenedId(opened?.id);
  return opened;
}

/** Opening the list tests again the Servers whose last connection test is too old (spec §2.18). */
function useStaleConnectionsTested(): void {
  const queryClient = useQueryClient();
  const { mutate } = useMutation({
    mutationFn: testStaleServerConnections,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: serverQueries.list().queryKey }),
  });
  useEffect(() => mutate(), [mutate]);
}

function ServerPickList({
  servers,
  openId,
}: {
  readonly servers: readonly Server[];
  readonly openId: string | undefined;
}): ReactNode {
  return (
    <PickList
      name="Servers"
      count={servers.length}
      action={
        <Link className="link-button server-add" to="/settings/servers/new">
          <Icon name="plus" size={14} />
          {ADD_A_SERVER}
        </Link>
      }
      empty={NO_SERVER_YET}
    >
      {servers.map((server) => (
        <PickListItem
          key={server.id}
          picked={server.id === openId}
          icon={{ glyph: <Icon name="server" size={16} />, label: "Server" }}
          name={server.name}
          line={sshHostName({ host: server.address, port: server.port })}
          aside={<ServerStateBadge server={server} />}
          renderLink={(parts) => (
            <Link to="/settings/servers/$serverId" params={{ serverId: server.id }} {...parts} />
          )}
        />
      ))}
    </PickList>
  );
}

/** A row's badge: what its Server needs of the user, else that an app there has Full access. */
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
