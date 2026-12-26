import type { ShelfToolsReadingApp } from "@the-office/contracts";
import { afterEach, describe, expect, it } from "vitest";
import { closePage, until } from "../../../shell/page.fixtures.tsx";
import { APP, APP_PATH, openTab } from "./installed-apps.fixtures.tsx";
import { ToolsReadingCard } from "./tools-reading-card.tsx";

afterEach(closePage);

const TOOL_ID = "5b0e8a52-6a51-4c1e-9d3f-0f4a4a7f2b13";

async function shown(tools: ShelfToolsReadingApp["tools"]): Promise<HTMLElement> {
  const { page } = await openTab(() => <ToolsReadingCard app={APP} />, APP, {
    [`GET ${APP_PATH}/shelf-tools`]: () => ({ status: 200, body: { tools } }),
  });
  await until(() => expect(page.textContent).toContain("Tools that may read it"));
  return page;
}

describe("the tools that may read an Installed app", () => {
  it("are named with what each reads, and lead to their access", async () => {
    const watch = {
      id: TOOL_ID,
      name: "App watch",
      whatItDoes: "Watches the apps.",
      icon: "receipt",
      colour: "teal",
      state: "on",
      status: true,
      logs: true,
    } as const;
    const page = await shown([
      watch,
      { ...watch, id: APP.id, name: "Old watch", state: "switched-off", logs: false },
    ]);

    const lines = [...page.querySelectorAll(".installed-app-tools li")];
    expect(lines.map(({ textContent }) => textContent)).toEqual([
      "App watchStatus and logs",
      "Old watchStatus · switched off",
    ]);
    expect(lines[0]?.querySelector("a")?.getAttribute("href")).toBe(`/tools/${TOOL_ID}/access`);
  });

  it("say so when there are none", async () => {
    const page = await shown([]);
    expect(page.textContent).toContain("None. You pick it for a tool on the tool's Access tab.");
  });
});
