import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DataTable, type DataTableColumn } from "./index.ts";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

interface Row {
  readonly id: string;
  readonly name: string;
  readonly month: string;
}

const COLUMNS: DataTableColumn<Row>[] = [
  { key: "name", header: "Initiative" },
  { key: "restore", header: "", align: "right", render: () => "Restore" },
];

const ROWS: Row[] = [
  { id: "1", name: "Offline sync", month: "November 2026" },
  { id: "2", name: "Usage exports", month: "November 2026" },
  { id: "3", name: "Slack notifications", month: "October 2026" },
];

let page: HTMLDivElement;
let root: Root;

beforeEach(() => {
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
});

afterEach(() => {
  act(() => root.unmount());
  page.remove();
  vi.restoreAllMocks();
});

/** Lays the table out `width` pixels wide, as jsdom lays out nothing. */
function laidOutAt(width: number): void {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
}

function render(): void {
  act(() => root.render(<DataTable columns={COLUMNS} rows={ROWS} groupOf={(row) => row.month} />));
}

function stubPhone(matches: boolean): void {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: matches && query.includes("max-width"),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

describe("DataTable", () => {
  it("draws a line above each run of rows in one group", () => {
    render();

    const lines = [...page.querySelectorAll("tbody tr")].map((row) => row.textContent);
    expect(lines).toEqual([
      "November 2026",
      "Offline syncRestore",
      "Usage exportsRestore",
      "October 2026",
      "Slack notificationsRestore",
    ]);
  });

  it("is a table with its head on a wide page", () => {
    laidOutAt(900);
    render();

    expect(page.querySelector<HTMLElement>("thead")?.style.display).toBe("");
    expect(page.querySelector<HTMLElement>("tbody tr:nth-child(2)")?.style.display).toBe("");
  });

  it("makes each row a block under 640px, the first column on a line of its own", () => {
    laidOutAt(390);
    render();

    expect(page.querySelector<HTMLElement>("thead")?.style.display).toBe("none");
    const row = page.querySelector<HTMLElement>("tbody tr:nth-child(2)");
    expect(row?.style.display).toBe("flex");
    const [name, restore] = [...(row?.querySelectorAll<HTMLElement>("td") ?? [])];
    expect(name?.style.flexBasis).toBe("100%");
    expect(restore?.style.marginLeft).toBe("auto");
  });

  describe("narrow", () => {
    const LABELLED: DataTableColumn<Row>[] = [
      { key: "name", header: "Initiative" },
      { key: "month", header: "Month" },
      { key: "restore", header: "", render: () => "Restore" },
    ];

    function renderNarrow(narrow?: "stacked-rows" | "own-box"): void {
      act(() => root.render(<DataTable columns={LABELLED} rows={ROWS} narrow={narrow} />));
    }

    afterEach(() => vi.unstubAllGlobals());

    it("renders as before without it", () => {
      stubPhone(true);
      renderNarrow();

      expect(
        page.querySelector(".data-table-stack, .data-table-box, .data-table-stack-label"),
      ).toBeNull();
    });

    it("with stacked-rows, leads each value after the first with its column's name", () => {
      renderNarrow("stacked-rows");

      expect(page.querySelector(".data-table-stack")).not.toBeNull();
      const row = page.querySelector("tbody tr");
      // The column with no header has no name to show.
      expect(
        [...(row?.querySelectorAll(".data-table-stack-label") ?? [])].map(
          (each) => each.textContent,
        ),
      ).toEqual(["Month"]);
      expect(row?.querySelector("td")?.querySelector(".data-table-stack-label")).toBeNull();
    });

    it("with own-box on a phone, keeps its width in a box of its own and never stacks", () => {
      stubPhone(true);
      renderNarrow("own-box");

      const box = page.querySelector(".data-table-box");
      expect(box).not.toBeNull();
      expect(box?.querySelector<HTMLElement>("div")?.style.minWidth).toBe("640px");
      expect(page.querySelector<HTMLElement>("thead")?.style.display).toBe("");
    });

    it("with own-box on a wide window, draws no box", () => {
      stubPhone(false);
      renderNarrow("own-box");

      expect(page.querySelector(".data-table-box")).toBeNull();
    });
  });
});
