import { expect, type APIRequestContext } from "@playwright/test";
import {
  installedAppSchema,
  serverSchema,
  type ChangeOperation,
  type InstalledApp,
} from "@the-office/contracts";

// Installed apps made through the API. A Server whose address starts "set-up" has the setup of the
// app's commands as they are, one starting "unreachable" never answers, and any other has no setup
// (apps/service/src/modules/installed-apps/adapters/ssh/scripted-server-connections.ts).

export const LONG_COMMAND =
  'systemctl is-active nothomealone; echo "Version: $(cat /opt/nothomealone/current/VERSION)"; curl -fsS http://127.0.0.1:8470/api/v1/health';

/** A Server at `address`, its host key confirmed, added to the Project under its own name. */
export async function addInstalledApp(
  request: APIRequestContext,
  projectId: string,
  name: string,
  address: string,
): Promise<InstalledApp> {
  const added = await request.post("/api/servers", { data: { name, address, port: 22 } });
  expect(added.ok(), await added.text()).toBe(true);
  const server = serverSchema.parse(await added.json());
  if (server.hostKeyToConfirm !== null) {
    const { fingerprint } = server.hostKeyToConfirm;
    const confirmed = await request.post(`/api/servers/${server.id}/host-key-confirmation`, {
      data: { fingerprint },
    });
    expect(confirmed.ok(), await confirmed.text()).toBe(true);
  }
  const app = await request.post(`/api/projects/${projectId}/installed-apps`, {
    data: { serverId: server.id, name },
  });
  expect(app.ok(), await app.text()).toBe(true);
  return installedAppSchema.parse(await app.json());
}

/**
 * Sets the commands of an app on a "set-up" Server and checks its setup, so they can run. A change
 * whose line holds "fail" exits with 1; one that holds "drop" loses the connection as it runs, and
 * ends well once The Office follows it again.
 */
export async function setChangeCommands(
  request: APIRequestContext,
  id: string,
  lines: Partial<Record<ChangeOperation, string>>,
): Promise<void> {
  const app = `/api/installed-apps/${id}`;
  for (const [operation, line] of Object.entries(lines)) {
    const saved = await request.put(`${app}/commands/${operation}`, {
      data: { command: { line, runAs: "root", timeLimitSeconds: 600 } },
    });
    expect(saved.ok(), await saved.text()).toBe(true);
  }
  const checked = await request.post(`${app}/setup-check`, { data: {} });
  expect(checked.ok(), await checked.text()).toBe(true);
}

/**
 * An app that is set up, with Status and Logs read and Notes written; answers its id. A Logs line
 * that holds "with-an-error" prints an error too.
 */
export async function addInstalledAppRead(
  request: APIRequestContext,
  projectId: string,
  name: string,
  logsLine = "journalctl -u nothomealone -n 500 --no-pager",
): Promise<string> {
  const { id } = await addInstalledApp(request, projectId, name, "set-up.lan");
  const app = `/api/installed-apps/${id}`;
  const steps = [
    () =>
      request.put(`${app}/commands/status`, {
        data: {
          command: { line: LONG_COMMAND, runAs: "root", timeLimitSeconds: 30 },
          statusFields: {
            versionFollows: "Version:",
            healthyTexts: ["healthy"],
            unhealthyTexts: ["failed"],
          },
        },
      }),
    () =>
      request.put(`${app}/commands/logs`, {
        data: {
          command: {
            line: logsLine,
            runAs: "root",
            timeLimitSeconds: 30,
          },
        },
      }),
    () =>
      request.put(`${app}/notes`, {
        data: {
          text: "## Where things are\n\n- Settings: `/etc/nothomealone/config.env`\n- Data and snapshots: `/var/lib/nothomealone`\n\n## Quirks\n\n- An update takes a snapshot first and doesn't go back by itself.",
        },
      }),
    () => request.post(`${app}/setup-check`, { data: {} }),
    () => request.post(`${app}/readings/status`, { data: {} }),
    () => request.post(`${app}/readings/logs`, { data: {} }),
  ];
  for (const step of steps) {
    const answered = await step();
    expect(answered.ok(), await answered.text()).toBe(true);
  }
  return id;
}
