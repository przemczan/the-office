import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FiguresChart, SharesChart } from "../index.ts";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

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
});

const show = (content: ReactNode): void => act(() => root.render(content));
const texts = (selector: string): string[] =>
  [...page.querySelectorAll(selector)].map(({ textContent }) => textContent);
const looks = (selector: string): (string | undefined)[] =>
  [...page.querySelectorAll(selector)].map(
    ({ className }) => /chart-look-\w+/.exec(className)?.[0],
  );
const showTable = (): void => act(() => page.querySelector("button")!.click());
const tableRows = (): string[][] =>
  [...page.querySelectorAll("tr")].map((row) =>
    [...row.querySelectorAll("th, td")].map(({ textContent }) => textContent),
  );

const SERIES = [
  { name: "In", values: [30, 20] },
  { name: "Out", values: [-10, -25] },
];

describe("FiguresChart", () => {
  it("shows its title, legend, axis and figures, and says what it draws", () => {
    show(<FiguresChart kind="bar" title="Money" labels={["May", "June"]} series={SERIES} />);

    expect(texts(".chart-block-heading")).toEqual(["Money"]);
    expect(texts(".figures-legend li")).toEqual(["In", "Out"]);
    expect(texts(".figures-axis span")).toEqual(["-40", "-20", "0", "20", "40"]);
    expect(texts(".figures-figure")).toEqual(["30", "-10", "20", "-25"]);
    expect(page.querySelector('[role="img"]')?.getAttribute("aria-label")).toBe(
      "Bar chart, Money. May to June. In: from 20 to 30; Out: from -25 to -10.",
    );
  });

  it("gives the same figures as a table with its headers", () => {
    show(<FiguresChart kind="line" title="Money" labels={["May", "June"]} series={SERIES} />);
    showTable();

    expect(tableRows()).toEqual([
      ["Label", "In", "Out"],
      ["May", "30", "-10"],
      ["June", "20", "-25"],
    ]);
    expect(page.querySelector('[role="region"]')?.getAttribute("tabindex")).toBe("0");
  });

  it("stacks what is under zero down from the zero line", () => {
    show(
      <FiguresChart
        kind="stacked-bar"
        title="Money"
        labels={["May"]}
        series={[
          ...SERIES.map(({ name, values }) => ({ name, values: values.slice(0, 1) })),
          { name: "Fees", values: [-5] },
        ]}
      />,
    );

    const zero = Number.parseFloat(
      page.querySelector<HTMLElement>(".figures-grid.zero")!.style.top,
    );
    const [up, down, further] = [...page.querySelectorAll<HTMLElement>(".figures-bar")].map(
      ({ style }) => ({
        top: Number.parseFloat(style.top),
        height: Number.parseFloat(style.height),
      }),
    );
    expect(up!.top + up!.height).toBeCloseTo(zero - 1);
    expect(down!.top).toBeCloseTo(zero);
    expect(further!.top).toBeCloseTo(down!.top + down!.height + 1);
  });

  it("draws lines apart by their marker, and names one series without a legend", () => {
    show(<FiguresChart kind="line" title="Money" labels={["May", "June"]} series={SERIES} />);
    const markers = [...page.querySelectorAll(".figures-area .figures-line")].map((line) =>
      line.querySelector(".figures-line-marker")?.getAttribute("d"),
    );
    expect(new Set(markers).size).toBe(2);

    show(
      <FiguresChart
        kind="line"
        title="Money"
        labels={["May", "June"]}
        series={SERIES.slice(0, 1)}
      />,
    );
    expect(page.querySelector(".figures-legend")).toBeNull();
    expect(texts(".chart-quiet")).toEqual(["In"]);
  });

  it("draws figures that are all zero", () => {
    for (const kind of ["bar", "stacked-bar", "line"] as const) {
      show(
        <FiguresChart
          kind={kind}
          title="None"
          labels={["May"]}
          series={[{ name: "In", values: [0] }]}
        />,
      );
      expect(page.innerHTML).not.toContain("NaN");
    }
  });
});

describe("SharesChart", () => {
  it("ties every slice to its row by number past six slices", () => {
    const shares = Array.from({ length: 9 }, (_, index) => ({
      label: `Part ${index + 1}`,
      value: 1,
    }));
    show(<SharesChart title="Parts" shares={shares} />);

    const numbers = Array.from({ length: 9 }, (_, index) => `${index + 1}`);
    expect(texts(".shares-ring text")).toEqual(numbers);
    expect(texts(".shares-legend-number")).toEqual(numbers);
    expect(texts(".shares-legend-figures")).toEqual(shares.map(() => "1 11.1%"));
    expect(looks(".shares-slice i")).toEqual(looks(".shares-legend .chart-swatch"));
  });

  it("keeps a row's number when one before it has no slice", () => {
    show(
      <SharesChart
        title="Parts"
        shares={[
          { label: "None", value: 0 },
          { label: "Most", value: 3 },
          { label: "Some", value: 1 },
        ]}
      />,
    );
    expect(texts(".shares-ring text")).toEqual(["2", "3"]);
    showTable();
    expect(tableRows().slice(1)).toEqual([
      ["None", "0", "0%"],
      ["Most", "3", "75%"],
      ["Some", "1", "25%"],
    ]);
  });

  it("shows an empty ring when every share is zero", () => {
    show(<SharesChart title="Parts" shares={[{ label: "None", value: 0 }]} />);
    expect(page.querySelector(".shares-ring-empty")).not.toBeNull();
    expect(page.innerHTML).not.toContain("NaN");
  });
});
