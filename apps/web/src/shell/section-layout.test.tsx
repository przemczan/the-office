import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, useContext, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  OpensFirstSection,
  SectionBackContext,
  SectionLayout,
  type MenuSection,
} from "./section-layout.tsx";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

async function rendered(address: string, layout: () => ReactNode): Promise<HTMLElement> {
  const root = createRootRoute({ component: layout });
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({ getParentRoute: () => root, path: "projects" }),
      createRoute({ getParentRoute: () => root, path: "projects/$projectId" }),
      createRoute({ getParentRoute: () => root, path: "projects/$projectId/files" }),
    ]),
    history: createMemoryHistory({ initialEntries: [address] }),
  });
  const page = document.createElement("div");
  document.body.append(page);
  await act(async () => {
    createRoot(page).render(<RouterProvider router={router} />);
    await router.load();
  });
  return page;
}

function thing(id: string): MenuSection {
  return {
    key: id,
    to: "/projects/$projectId",
    params: { projectId: id },
    leading: <img className="thing-logo" alt="" />,
    label: `Thing ${id}`,
    trailing: <span className="thing-badge">new</span>,
  };
}

function layoutOf(page: HTMLElement): HTMLElement {
  const layout = page.querySelector<HTMLElement>(".section-layout");
  if (layout === null) throw new Error("No SectionLayout rendered");
  return layout;
}

function BackShown(): ReactNode {
  return <span className="back-shown">{useContext(SectionBackContext)?.label ?? "none"}</span>;
}

/** Lists nothing, so without its menu, until its button is pressed. */
function Listing(): ReactNode {
  const [listed, setListed] = useState(false);
  return (
    <SectionLayout
      label="Things"
      sections={listed ? [thing("a")] : []}
      withoutMenu={!listed}
      foot="foot"
    >
      <button type="button" onClick={() => setListed(true)}>
        The list arrives
      </button>
    </SectionLayout>
  );
}

describe("SectionLayout", () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  it("by default draws icon items in a menu that folds into a row, with no foot or back link", async () => {
    const page = await rendered("/projects", () => (
      <SectionLayout label="Things" sections={[{ to: "/projects", icon: "box", label: "All" }]}>
        open
      </SectionLayout>
    ));
    expect(layoutOf(page).className).toBe("section-layout");
    expect(page.querySelector('nav[aria-label="Things"] a svg')).not.toBeNull();
    expect(page.querySelector(".section-foot")).toBeNull();
    expect(page.querySelector(".section-back")).toBeNull();
    expect(page.querySelector(".section-body")?.textContent).toBe("open");
  });

  it("links each item to its own params, marking the open one on its sub-addresses too", async () => {
    const page = await rendered("/projects/b/files", () => (
      <SectionLayout label="Things" sections={[thing("a"), thing("b")]}>
        open
      </SectionLayout>
    ));
    const links = [...page.querySelectorAll<HTMLAnchorElement>(".section-menu a")];
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/projects/a", "/projects/b"]);
    expect(links.map((link) => link.classList.contains("active"))).toEqual([false, true]);
  });

  it("draws the leading element in place of an icon, and the trailing one after the label", async () => {
    const page = await rendered("/projects", () => (
      <SectionLayout label="Things" sections={[thing("a")]}>
        open
      </SectionLayout>
    ));
    const link = page.querySelector(".section-menu a");
    // The one drawing is the chevron a phone's row ends in.
    expect(link?.querySelectorAll("svg")).toHaveLength(1);
    expect([...(link?.children ?? [])].map((child) => child.className)).toEqual([
      "thing-logo",
      "section-menu-words",
      "section-menu-trailing",
      "section-menu-chevron",
    ]);
    expect(link?.querySelector(".section-menu-description")).toBeNull();
    expect(link?.querySelector(".section-menu-label")?.getAttribute("title")).toBeNull();
  });

  it("with size large, draws the description under the label and names the item whole on hover", async () => {
    const page = await rendered("/projects", () => (
      <SectionLayout
        label="Things"
        sections={[{ ...thing("a"), description: "acme/thing · main" }]}
        size="large"
      >
        open
      </SectionLayout>
    ));
    const words = page.querySelector(".section-menu a .section-menu-words");
    expect([...(words?.children ?? [])].map((child) => child.textContent)).toEqual([
      "Thing a",
      "acme/thing · main",
    ]);
    const label = words?.querySelector(".section-menu-label");
    expect(label?.getAttribute("title")).toBe("Thing a");
    // Named by its label alone, described by the line under it.
    const link = page.querySelector(".section-menu a");
    expect(label?.id).toMatch(/-label$/);
    expect(link?.getAttribute("aria-labelledby")).toBe(label?.id);
    expect(link?.getAttribute("aria-describedby")?.split(" ")[0]).toBe(
      words?.querySelector(".section-menu-description")?.id,
    );
  });

  it("with size large, a foot and list-or-open, marks the layout and draws the foot and back link", async () => {
    const page = await rendered("/projects/a", () => (
      <SectionLayout
        label="Things"
        sections={[thing("a")]}
        size="large"
        narrow="list-or-open"
        showingOpen
        back={{ label: "All Things", to: "/projects" }}
        foot={<button type="button">Add a Thing</button>}
      >
        open
      </SectionLayout>
    ));
    expect(layoutOf(page).classList.value).toBe(
      "section-layout size-large narrow-list-or-open showing-open",
    );
    expect(page.querySelector(".section-side > .section-foot")?.textContent).toBe("Add a Thing");
    const back = page.querySelector<HTMLAnchorElement>(".section-body > .section-back");
    expect(back?.textContent).toBe("‹ All Things");
    expect(back?.getAttribute("href")).toBe("/projects");
  });

  it("with list-or-open and nothing open, leaves the menu to show alone on a narrow page", async () => {
    const page = await rendered("/projects", () => (
      <SectionLayout label="Things" sections={[thing("a")]} narrow="list-or-open">
        empty
      </SectionLayout>
    ));
    expect(layoutOf(page).classList.contains("showing-open")).toBe(false);
  });

  it("marks the open item in the row mode too, and gives its back only then", async () => {
    const back = { label: "Things", to: "/projects" } as const;
    const open = await rendered("/projects/a", () => (
      <SectionLayout label="Things" sections={[thing("a")]} showingOpen back={back}>
        <BackShown />
      </SectionLayout>
    ));
    expect(layoutOf(open).classList.contains("showing-open")).toBe(true);
    expect(open.querySelector(".back-shown")?.textContent).toBe("Things");
    // A row-mode layout draws no link of its own: the phone's top bar has Back.
    expect(open.querySelector(".section-back")).toBeNull();

    const menuAlone = await rendered("/projects", () => (
      <SectionLayout label="Things" sections={[thing("a")]} back={back}>
        <BackShown />
      </SectionLayout>
    ));
    expect(layoutOf(menuAlone).classList.contains("showing-open")).toBe(false);
    expect(menuAlone.querySelector(".back-shown")?.textContent).toBe("none");
  });

  it("draws groups under their headings, with words for an empty one", async () => {
    const page = await rendered("/projects", () => (
      <SectionLayout
        label="Things"
        groups={[
          { heading: "Big things", sections: [thing("a"), thing("b")] },
          { heading: "Small things", sections: [], emptyWords: "No small thing yet." },
        ]}
      >
        open
      </SectionLayout>
    ));
    const groups = [...page.querySelectorAll('nav[aria-label="Things"] > [role="group"]')];
    expect(
      groups.map(
        (group) =>
          document.getElementById(group.getAttribute("aria-labelledby") ?? "")?.textContent,
      ),
    ).toEqual(["Big things", "Small things"]);
    expect(groups.map((group) => group.querySelectorAll("a").length)).toEqual([2, 0]);
    expect(groups[0]?.querySelector("p")).toBeNull();
    expect(groups[1]?.querySelector("p")?.textContent).toBe("No small thing yet.");
  });

  it("marks the item the page says is open, whatever the address says", async () => {
    const page = await rendered("/projects/a", () => (
      <SectionLayout
        label="Things"
        sections={[
          { ...thing("a"), open: false },
          { ...thing("b"), open: true },
        ]}
      >
        open
      </SectionLayout>
    ));
    const links = [...page.querySelectorAll<HTMLAnchorElement>(".section-menu a")];
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["/projects/a", "/projects/b"]);
    expect(links.map((link) => link.classList.contains("active"))).toEqual([false, true]);
    expect(links.map((link) => link.getAttribute("aria-current"))).toEqual([null, "page"]);
  });

  it("describes an item by its second line and by what stands at its end", async () => {
    const page = await rendered("/projects", () => (
      <SectionLayout label="Things" sections={[{ ...thing("a"), description: "acme/thing" }]}>
        open
      </SectionLayout>
    ));
    const link = page.querySelector(".section-menu a");
    const describedBy = link?.getAttribute("aria-describedby")?.split(" ") ?? [];
    expect(describedBy.map((id) => document.getElementById(id)?.textContent)).toEqual([
      "acme/thing",
      "new",
    ]);
  });

  it("as a side column marks the layout, and draws no link when the page has its own way", async () => {
    const page = await rendered("/projects/a", () => (
      <SectionLayout
        label="Things"
        sections={[thing("a")]}
        look="side-column"
        openMark="accent-bar"
        narrow="list-or-open"
        showingOpen
        back={{ label: "Things", to: "/projects" }}
        backLink={false}
      >
        <BackShown />
      </SectionLayout>
    ));
    expect(layoutOf(page).classList.value).toBe(
      "section-layout side-column accent-bar narrow-list-or-open showing-open",
    );
    expect(page.querySelector(".section-back")).toBeNull();
    // The phone's top bar still has its Back.
    expect(page.querySelector(".back-shown")?.textContent).toBe("Things");
  });

  it("leaves the menu and its foot out with nothing to list, keeping the open side as the list arrives", async () => {
    const page = await rendered("/projects", Listing);
    expect(page.querySelector(".section-side")).toBeNull();
    expect(layoutOf(page).classList.contains("without-menu")).toBe(true);
    const openSide = page.querySelector("button");
    act(() => openSide?.click());
    expect(page.querySelectorAll(".section-side a")).toHaveLength(1);
    expect(page.querySelector("button")).toBe(openSide);
  });

  it("draws a notice at the top of the open side", async () => {
    const page = await rendered("/projects", () => (
      <SectionLayout label="Things" sections={[]} notice="The Things can't be read">
        open
      </SectionLayout>
    ));
    const body = page.querySelector(".section-body");
    expect(body?.firstElementChild?.className).toBe("section-notice");
    expect(body?.firstElementChild?.textContent).toBe("The Things can't be read");
  });

  it("draws a chevron at the end of each item", async () => {
    const page = await rendered("/projects", () => (
      <SectionLayout label="Things" sections={[thing("a"), thing("b")]}>
        open
      </SectionLayout>
    ));
    expect(page.querySelectorAll(".section-menu a > .section-menu-chevron svg")).toHaveLength(2);
  });
});

async function renderedAt(phone: boolean): Promise<string> {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: phone && query.includes("max-width"),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  const root = createRootRoute({ component: Outlet });
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: "projects",
        component: () => <OpensFirstSection to="/account/profile" />,
      }),
      createRoute({ getParentRoute: () => root, path: "account/profile" }),
    ]),
    history: createMemoryHistory({ initialEntries: ["/projects"] }),
  });
  const page = document.createElement("div");
  document.body.append(page);
  await act(async () => {
    createRoot(page).render(<RouterProvider router={router} />);
    await router.load();
  });
  return router.state.location.pathname;
}

describe("OpensFirstSection", () => {
  afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  it("goes to the first section when the window is wide", async () => {
    expect(await renderedAt(false)).toBe("/account/profile");
  });

  it("stays put on a phone, where the menu shows alone", async () => {
    expect(await renderedAt(true)).toBe("/projects");
  });
});
