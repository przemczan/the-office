import type { Account } from "@the-office/contracts";
import { act } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { ChatProvider } from "./chat/use-chat.tsx";
import { MoreSheet } from "./more-sheet.tsx";
import { buttonNamed, closePage, openPage, stubService, until } from "./page.fixtures.tsx";

const ADA: Account = {
  id: "5d1c2b3a-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
  name: "Ada",
  email: "ada@x.io",
  appearance: { palette: null, density: null },
  authenticator: { state: "off" },
};

function sheet(): HTMLElement {
  const shown = document.querySelector<HTMLElement>('[role="dialog"]');
  if (!shown) throw new Error("The More sheet isn't open.");
  return shown;
}

afterEach(closePage);

async function openedSheet(onClose = (): void => {}): Promise<void> {
  stubService({ "GET /api/account": () => ({ status: 200, body: ADA }) });
  await openPage("/now", {
    now: () => (
      <ChatProvider>
        <MoreSheet open onClose={onClose} />
      </ChatProvider>
    ),
    projects: () => <p>The Projects</p>,
    account: () => <p>The account</p>,
  });
  await until(() => expect(sheet().textContent).toContain("ada@x.io"));
}

describe("the More sheet", () => {
  it("shows the user, the rail's other surfaces, Settings, the theme and the account", async () => {
    await openedSheet();

    expect(sheet().textContent).toContain("Ada");
    const links = [...sheet().querySelectorAll("a")].map((link) => link.textContent);
    expect(links).toEqual([
      "Projects",
      "Servers",
      "Files spaces",
      "Tool shelf",
      "People",
      "Stats",
      "Live view",
      "Settings",
    ]);
    expect(sheet().textContent).toContain("Palette");
    expect(sheet().textContent).toContain("Density");
    expect(buttonNamed(sheet(), "Account")).toBeDefined();
    expect(buttonNamed(sheet(), "Sign out")).toBeDefined();
    expect(sheet().querySelector('[role="menu"], [role="menuitem"]')).toBeNull();
  });

  it("closes as an item is chosen", async () => {
    let closed = 0;
    await openedSheet(() => (closed += 1));
    act(() => sheet().querySelector("a")?.click());

    expect(closed).toBe(1);
  });
});
