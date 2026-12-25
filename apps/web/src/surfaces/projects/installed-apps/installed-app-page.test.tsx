import { afterEach, describe, expect, it, vi } from "vitest";
import { serversLookedAfterBy } from "../../../shell/ask-about-server.fixtures.ts";
import { ThreadDraftsProvider } from "../../../shell/conversation/thread-drafts.tsx";
import { PageHeadingProvider } from "../../../shell/page-heading.tsx";
import {
  buttonNamed,
  closePage,
  openPage,
  stubService,
  until,
} from "../../../shell/page.fixtures.tsx";
import { InstalledAppPage } from "./installed-app-page.tsx";
import { APP, APP_ID, APP_PATH } from "./installed-apps.fixtures.tsx";

vi.mock("../project-page.tsx", async () => {
  const { PROJECT } = await import("../overview/overview.fixtures.ts");
  return { useOpenProject: () => PROJECT };
});
// The chat lives in the shell, over the router; asking only opens it.
vi.mock("../../../shell/chat/use-chat.tsx", () => ({
  useChat: () => ({ open: vi.fn<() => void>() }),
}));

afterEach(closePage);

async function shownHeldBy(roleKey: "ops" | null, chat = true): Promise<HTMLElement> {
  stubService({ [`GET ${APP_PATH}`]: () => ({ status: 200, body: APP }) });
  const { page, queryClient } = await openPage(`/projects/shop/installed-apps/${APP_ID}`, {
    "/projects/$projectId/installed-apps/$installedAppId": () => (
      <PageHeadingProvider setPageHeading={() => undefined}>
        <ThreadDraftsProvider>
          <InstalledAppPage />
        </ThreadDraftsProvider>
      </PageHeadingProvider>
    ),
  });
  await until(() => expect(page.querySelector(".installed-app-ask")).not.toBeNull());
  serversLookedAfterBy(queryClient, roleKey, chat);
  return page;
}

describe("asking about an open Installed app", () => {
  it("names the duty's holder in its head", async () => {
    const page = await shownHeldBy("ops");

    await until(() => expect(buttonNamed(page, "Ask Nina")).toBeDefined());
    expect(page.querySelector(".duty-unheld-note")).toBeNull();
  });

  it("says once that nobody holds the duty, with no button", async () => {
    const page = await shownHeldBy(null);

    await until(() => expect(page.querySelectorAll(".duty-unheld-note")).toHaveLength(1));
    expect(page.querySelector(".installed-app-ask")?.childElementCount).toBe(0);
  });

  it("shows no button while the holder's chat is off", async () => {
    const page = await shownHeldBy("ops", false);

    expect(page.querySelector(".installed-app-ask")?.childElementCount).toBe(0);
    expect(page.querySelector(".duty-unheld-note")).toBeNull();
  });
});
