import type { Server } from "@the-office/contracts";
import { act, type ReactNode } from "react";
import { afterEach, describe, expect, it } from "vitest";
import {
  buttonNamed,
  closePage,
  openPage,
  stubService,
  typed,
  until,
  type Answers,
  type Sent,
} from "../../../shell/page.fixtures.tsx";
import { PageHeadingProvider } from "../../../shell/page-heading.tsx";
import { ServersSection } from "./servers-section.tsx";

afterEach(closePage);

const ID = "5b0e8a52-6a51-4c1e-9d3f-0f4a4a7f2b11";
const FIRST_KEY = {
  algorithm: "ED25519",
  fingerprint: "SHA256:first",
  fingerprintCommand: "ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub",
};
const REACHABLE: Server = {
  id: ID,
  name: "home-server",
  address: "home-server.lan",
  port: 22,
  state: "reachable",
  unreachableReason: null,
  testedAt: "2026-12-20T14:31:00.000Z",
  confirmedHostKey: {
    ...FIRST_KEY,
    confirmedAt: "2026-12-20T14:30:00.000Z",
    confirmedBy: { userId: "ada", name: "Ada" },
  },
  hostKeyToConfirm: null,
};
const NOT_CONFIRMED: Server = {
  ...REACHABLE,
  state: "host-key-not-confirmed",
  confirmedHostKey: null,
  hostKeyToConfirm: FIRST_KEY,
};
const CHANGED: Server = {
  ...REACHABLE,
  state: "host-key-changed",
  hostKeyToConfirm: { ...FIRST_KEY, fingerprint: "SHA256:second" },
};

const CONFIRMATION = `POST /api/servers/${ID}/host-key-confirmation`;

function Section(): ReactNode {
  return (
    <PageHeadingProvider setPageHeading={() => undefined}>
      <ServersSection />
    </PageHeadingProvider>
  );
}

async function shown(
  servers: readonly Server[],
  answers: Answers = {},
): Promise<{ readonly page: HTMLElement; readonly sent: readonly Sent[] }> {
  const sent = stubService({
    "GET /api/servers": () => ({ status: 200, body: servers }),
    "POST /api/servers/connection-tests": () => ({ status: 200, body: servers }),
    ...answers,
  });
  const { page } = await openPage("/", { "/": Section });
  await until(() => expect(page.querySelector(".library-detail")).not.toBeNull());
  return { page, sent };
}

function press(page: HTMLElement, name: string): void {
  act(() => buttonNamed(page, name)?.click());
}

describe("Settings › Servers", () => {
  it("opens the form with the list's empty words while there is no Server", async () => {
    const { page, sent } = await shown([]);

    expect(page.textContent).toContain("No Server yet. Add a machine The Office can reach");
    expect(buttonNamed(page, "Add and read its host key")?.disabled).toBe(true);
    expect(buttonNamed(page, "Cancel")).toBeUndefined();
    await until(() =>
      expect(sent.map(({ request }) => request)).toContain("POST /api/servers/connection-tests"),
    );
  });

  it("confirms the first host key by the fingerprint shown", async () => {
    const { page, sent } = await shown([NOT_CONFIRMED], {
      [CONFIRMATION]: () => ({ status: 201, body: REACHABLE }),
    });
    expect(page.textContent).toContain("Is this your Server?");
    expect(page.textContent).toContain(FIRST_KEY.fingerprintCommand);
    expect(page.querySelector(".pick-list-item")?.textContent).toContain("Not confirmed");
    expect(buttonNamed(page, "Save")).toBeUndefined();

    press(page, "They are the same");

    await until(() =>
      expect(sent.find(({ request }) => request === CONFIRMATION)?.body).toEqual({
        fingerprint: "SHA256:first",
      }),
    );
  });

  it("They differ confirms nothing and shows the Connection card", async () => {
    const { page, sent } = await shown([NOT_CONFIRMED]);

    press(page, "They differ");

    expect(page.textContent).toContain("Don't confirm this host key");
    expect(page.textContent).not.toContain("Is this your Server?");
    expect(buttonNamed(page, "Save")).toBeDefined();
    expect(sent.some(({ request }) => request === CONFIRMATION)).toBe(false);
    press(page, "Compare again");
    expect(page.textContent).toContain("Is this your Server?");
  });

  it("shows a changed host key beside the confirmed one, and the service's refusal", async () => {
    const { page } = await shown([CHANGED], {
      [CONFIRMATION]: () => ({
        status: 422,
        body: { message: "Another key.", reasons: ["It answers with another host key now."] },
      }),
    });
    const fingerprints = [...page.querySelectorAll(".server-fingerprint code")];
    expect(fingerprints.map(({ textContent }) => textContent)).toEqual([
      "SHA256:first",
      "SHA256:second",
    ]);

    press(page, "Confirm the new host key");

    await until(() => expect(page.textContent).toContain("The host key wasn't confirmed"));
    expect(page.textContent).toContain("It answers with another host key now.");
  });

  it("says why a Server is Unreachable, with the host key that still waits", async () => {
    const { page } = await shown([
      {
        ...NOT_CONFIRMED,
        state: "unreachable",
        unreachableReason: "Nothing answers on port 22.",
      },
    ]);

    expect(page.textContent).toContain("Nothing answers on port 22.");
    expect(page.textContent).toContain("Is this your Server?");
  });

  it("saves a new port whole", async () => {
    const change = `PUT /api/servers/${ID}`;
    const { page, sent } = await shown([REACHABLE], {
      [change]: () => ({ status: 200, body: { ...REACHABLE, port: 2222 } }),
    });
    expect(buttonNamed(page, "Save")?.disabled).toBe(true);

    typed(page, "Port", "2222");
    press(page, "Save");

    await until(() =>
      expect(sent.find(({ request }) => request === change)?.body).toEqual({
        name: "home-server",
        address: "home-server.lan",
        port: 2222,
      }),
    );
  });

  it("lists the Installed apps on it, which hold its Remove", async () => {
    const { page } = await shown([REACHABLE], {
      "GET /api/installed-apps": () => ({
        status: 200,
        body: [
          {
            id: "7b0e8a52-6a51-4c1e-9d3f-0f4a4a7f2b13",
            projectId: "shop",
            projectName: "Shop",
            name: "home",
            mark: "test",
            server: {
              id: ID,
              name: "home-server",
              state: "reachable",
              unreachableReason: null,
            },
            setup: { state: "not-set-up", outOfDate: [], earlierVersion: false, checkedAt: null },
            status: null,
            statusFailure: null,
            runningChange: null,
            operationsWithCommand: [],
            permissions: {
              status: "off",
              logs: "off",
              restart: "off",
              "back-up": "off",
              update: "off",
              "any-command": "off",
            },
            fullAccess: "off",
            reachedWithFullAccessBy: [],
          },
        ],
      }),
    });

    await until(() =>
      expect(page.querySelector(".server-apps")?.textContent).toContain("Shop, home"),
    );
    const remove = buttonNamed(page, "Remove");
    expect(remove?.disabled).toBe(true);
    expect(remove?.title).toBe("1 Installed app is on it: Shop. Remove it first.");
  });
});
