import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  INSTALLED_APP_NAME_LIMIT,
  type InstalledAppMark,
  type NewInstalledApp,
  type Project,
} from "@the-office/contracts";
import { Alert, Button, Dialog, Input, RadioList, Select } from "@the-office/ui";
import { useId, useState, type ReactNode } from "react";
import { addInstalledApp, useTakeAnsweredInstalledApp } from "../../../api/installed-apps.ts";
import { serverQueries } from "../../../api/servers.ts";
import { appOfProjectWords } from "../../../shell/installed-apps/installed-app-words.ts";
import { useAppsOnServer } from "../../../shell/installed-apps/use-apps-on-server.ts";
import { RefusalAlert } from "../../../shell/refusal-alert.tsx";
import { ADD_AN_INSTALLED_APP } from "./installed-app-words.ts";

/** Adds a Server to the Project; the new app opens on its first steps. */
export function AddInstalledAppDialog({
  project,
  onClose,
}: {
  readonly project: Project;
  readonly onClose: () => void;
}): ReactNode {
  const servers = useQuery(serverQueries.list());
  const [pickedId, setPickedId] = useState<string>();
  // Follows the Server's name until the user types one.
  const [typedName, setTypedName] = useState<string>();
  const [mark, setMark] = useState<InstalledAppMark>("production");
  const takeAnswered = useTakeAnsweredInstalledApp();
  const navigate = useNavigate();
  const server = servers.data?.find(({ id }) => id === pickedId) ?? servers.data?.[0];
  const reachedBy = useAppsOnServer(server?.id)?.filter(({ fullAccess }) => fullAccess === "on");
  const name = typedName ?? server?.name ?? "";
  const adding = useMutation({
    mutationFn: (given: NewInstalledApp) => addInstalledApp(project.id, given),
    onSuccess: async (added) => {
      onClose();
      await navigate({
        to: "/projects/$projectId/installed-apps/$installedAppId",
        params: { projectId: project.id, installedAppId: added.id },
      });
      await takeAnswered(added);
    },
  });
  const noServer = servers.data?.length === 0;
  return (
    <Dialog
      size="medium"
      title={ADD_AN_INSTALLED_APP}
      onClose={onClose}
      actions={
        <>
          <Button
            loading={adding.isPending}
            disabled={server === undefined || name.trim() === ""}
            onClick={() => {
              if (server) adding.mutate({ serverId: server.id, name: name.trim(), mark });
            }}
          >
            Add it
          </Button>
          <span className="installed-app-bar-note">
            Agents may do Nothing on it until you say so.
          </span>
        </>
      }
    >
      <div className="dialog-stack">
        {servers.error && <RefusalAlert title="The Servers can't be read" error={servers.error} />}
        {adding.error && <RefusalAlert title={`${name} wasn't added`} error={adding.error} />}
        <div className="installed-app-server-field">
          {noServer ? (
            <p className="dialog-text">No Server yet.</p>
          ) : (
            <Select
              label="Server"
              options={(servers.data ?? []).map((listed) => ({
                value: listed.id,
                label: listed.name,
              }))}
              value={server?.id ?? ""}
              onChange={setPickedId}
            />
          )}
          <Link to="/settings/servers/new">Add a Server</Link>
        </div>
        {reachedBy?.map((app) => (
          <Alert
            key={app.id}
            tone="warning"
            title={`${appOfProjectWords(app)} has Full access to this Server`}
          >
            Its Agents will reach this app too, whatever its own permissions say.
          </Alert>
        ))}
        <Input
          label="Name"
          hint={`At first the Server's name. Unique in ${project.name}.`}
          maxLength={INSTALLED_APP_NAME_LIMIT}
          value={name}
          onChange={({ target }) => setTypedName(target.value)}
        />
        <MarkField mark={mark} change={setMark} />
      </div>
    </Dialog>
  );
}

const MARK_OPTIONS = [
  {
    value: "production",
    name: "Production",
    line: "People rely on it. An update backs up first.",
  },
  { value: "test", name: "Test", line: "Nobody does. An update backs up only when you ask." },
] as const;

/** "It is": Production or Test, each with what it comes to. */
export function MarkField({
  mark,
  change,
}: {
  readonly mark: InstalledAppMark;
  readonly change: (mark: InstalledAppMark) => void;
}): ReactNode {
  const group = useId();
  return (
    <div className="installed-app-mark-field">
      <span className="installed-app-label">It is</span>
      <RadioList
        label="It is"
        name={group}
        options={MARK_OPTIONS.map(({ value, name, line }) => ({
          value,
          label: (
            <span className="installed-app-choice">
              <span>{name}</span>
              <small>{line}</small>
            </span>
          ),
        }))}
        value={mark}
        onChange={(value) => change(value === "test" ? "test" : "production")}
      />
    </div>
  );
}
