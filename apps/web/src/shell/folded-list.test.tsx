import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { HeldCallCard } from "./conversation/held-call-card.tsx";
import { FoldedList } from "./folded-list.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => document.body.replaceChildren());

async function rendered(node: ReactNode): Promise<HTMLElement> {
  const page = document.createElement("div");
  document.body.append(page);
  await act(async () => createRoot(page).render(node));
  return page;
}

const PATHS = Array.from({ length: 25 }, (_, index) => `src/file-${index + 1}.ts`);

describe("FoldedList", () => {
  it("shows the first 20 items, and the rest behind 'and 5 more'", async () => {
    const page = await rendered(
      <FoldedList items={PATHS} render={(path) => path} aria-label="Paths" />,
    );

    const shown = page.querySelector("ul[aria-label='Paths']");
    expect(shown?.querySelectorAll("li")).toHaveLength(20);
    expect(shown?.textContent).toContain("src/file-20.ts");
    expect(shown?.textContent).not.toContain("src/file-21.ts");
    const fold = page.querySelector("details");
    expect(fold?.open).toBe(false);
    expect(fold?.querySelector("summary")?.textContent).toBe("and 5 more");
    expect([...(fold?.querySelectorAll("li") ?? [])].map((item) => item.textContent)).toEqual(
      PATHS.slice(20),
    );
  });

  it("has no fold for 20 items or fewer", async () => {
    const page = await rendered(<FoldedList items={PATHS.slice(0, 20)} render={(path) => path} />);

    expect(page.querySelectorAll("li")).toHaveLength(20);
    expect(page.querySelector("details")).toBeNull();
  });

  it("folds a held call's list over 20 items", async () => {
    const page = await rendered(
      <HeldCallCard
        heldCall={{
          action: "Discard uncommitted changes in a Task's worktree",
          description: null,
          subject: null,
          input: { paths: PATHS },
          callAsSent: { paths: PATHS },
          facts: [],
          warning: null,
        }}
      />,
    );

    const fold = [...page.querySelectorAll("details")].find(
      (details) => details.querySelector("summary")?.textContent === "and 5 more",
    );
    expect(fold).toBeDefined();
    expect(fold?.textContent).toContain("src/file-25.ts");
  });
});
