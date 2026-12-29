import { act, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  Button,
  ChartBlock,
  ChartKey,
  ChartPanel,
  ChartRead,
  DotsChart,
  LanesChart,
  type DotsChartDot,
  type LanesChartBar,
} from "../index.ts";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const MINUTE = 60_000;
const START = new Date(2026, 11, 22, 9, 0).getTime();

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
// The design system's Button holds a <style> after its words.
const button = (name: string): HTMLButtonElement =>
  [...page.querySelectorAll("button")].find((one) =>
    (one.getAttribute("aria-label") ?? one.textContent).startsWith(name),
  )!;
const press = (name: string): void => act(() => button(name).click());

function bar(
  id: string,
  laneId: string,
  from: number,
  to: number,
  foldable = false,
): LanesChartBar {
  return {
    id,
    laneId,
    look: foldable ? "dashed" : "solid",
    from: START + from * MINUTE,
    to: START + to * MINUTE,
    foldable,
    length: `${to - from} min`,
    name: id,
  };
}

const BARS = [bar("wash", "a", 0, 60), bar("rest", "b", 60, 400, true), bar("dry", "a", 400, 430)];

function Lanes({ foldsOver }: { readonly foldsOver?: number }): ReactNode {
  const [picked, setPicked] = useState(1);
  return (
    <LanesChart
      label="Laundry"
      bars={BARS}
      whole={{ name: "All of it", note: "" }}
      lanes={[
        { id: "a", name: "Machine", note: "" },
        { id: "b", name: "Line", note: "" },
      ]}
      picked={picked}
      onPick={setPicked}
      foldsOver={foldsOver}
      foldedNote="Not to scale."
    />
  );
}

const chart = (): HTMLElement => page.querySelector<HTMLElement>('[aria-label="Laundry"]')!;
const pickedBar = (): string | undefined =>
  page.querySelector<HTMLElement>(".lanes-chart-bar.picked")?.title;

const key = (name: string): void =>
  act(() => {
    chart().dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true }));
  });

describe("LanesChart", () => {
  it("draws every bar in the first lane and each in its own", () => {
    show(<Lanes />);

    const lanes = [...page.querySelectorAll(".lanes-chart-lane")].map((lane) => [
      lane.getAttribute("aria-label"),
      [...lane.querySelectorAll("button")].map(({ title }) => title),
    ]);
    expect(lanes).toEqual([
      ["All of it", ["wash", "rest", "dry"]],
      ["Machine", ["wash", "dry"]],
      ["Line", ["rest"]],
    ]);
  });

  it("is one tab stop whose arrow keys go through the bars and stop at the ends", () => {
    show(<Lanes />);

    expect(chart().tabIndex).toBe(0);
    expect([...page.querySelectorAll("button")].every(({ tabIndex }) => tabIndex === -1)).toBe(
      true,
    );
    key("ArrowRight");
    expect(pickedBar()).toBe("dry");
    key("ArrowRight");
    expect(pickedBar()).toBe("dry");
    key("Home");
    expect(pickedBar()).toBe("wash");
    key("End");
    key("ArrowLeft");
    expect(pickedBar()).toBe("rest");
  });

  it("folds a long bar with its length on it, and says it isn't to scale", () => {
    show(<Lanes />);
    expect(page.querySelector(".folded")).toBeNull();
    expect(page.textContent).not.toContain("Not to scale.");

    show(<Lanes foldsOver={60 * MINUTE} />);
    const folded = [...page.querySelectorAll<HTMLElement>(".folded")];
    expect(folded.map(({ title, textContent }) => [title, textContent])).toEqual([
      ["rest", "340 min"],
      ["rest", "340 min"],
    ]);
    expect(page.textContent).toContain("Not to scale.");
  });
});

const DOTS: readonly DotsChartDot[] = [
  { id: "sock", shape: "diamond", across: 100, up: 0, name: "Sock" },
  { id: "shirt", shape: "disc", across: 200, up: 400, name: "Shirt" },
  { id: "sheet", shape: "disc", across: 900, up: 900, name: "Sheet" },
];

function Dots({ dots = DOTS }: { readonly dots?: readonly DotsChartDot[] }): ReactNode {
  const [picked, setPicked] = useState(1);
  return (
    <DotsChart
      label="Laundry"
      dots={dots}
      picked={picked}
      onPick={setPicked}
      covers={{ from: 100, to: 1_000 }}
      acrossLabel="Guessed"
      upLabel="Took"
      valueWords={(value) => `${value} s`}
      aboveWords="Longer"
      belowWords="Shorter"
      bandFactor={2}
      note="The dashed line is as guessed."
    />
  );
}

const dot = (name: string): SVGGElement =>
  page.querySelector<SVGGElement>(`.dots-chart-dot[aria-label="${name}"]`)!;
const pressed = (): string | null | undefined =>
  page.querySelector('.dots-chart-dot[aria-pressed="true"]')?.getAttribute("aria-label");
const ring = (): readonly (string | null)[] => {
  const drawn = page.querySelector(".dots-chart-ring")!;
  return [drawn.getAttribute("cx"), drawn.getAttribute("cy")];
};

describe("DotsChart", () => {
  it("draws a dot for each, in the shape of its kind, with the axes' words", () => {
    show(<Dots />);

    expect(dot("Sock").querySelector(".chart-dot-diamond")).not.toBeNull();
    expect(dot("Shirt").querySelector(".chart-dot-disc")).not.toBeNull();
    for (const words of ["Guessed", "Took", "Longer", "Shorter", "100 s", "1000 s"]) {
      expect(page.textContent).toContain(words);
    }
    expect(page.textContent).toContain("The dashed line is as guessed.");
  });

  it("rings the dot picked, by a press or by the arrow keys, as one tab stop", () => {
    show(<Dots />);
    expect(chart().tabIndex).toBe(0);
    expect(pressed()).toBe("Shirt");
    const before = ring();

    key("ArrowRight");
    expect(pressed()).toBe("Sheet");
    expect(ring()).not.toEqual(before);
    key("ArrowRight");
    expect(pressed()).toBe("Sheet");
    key("Home");
    expect(pressed()).toBe("Sock");

    act(() => dot("Shirt").dispatchEvent(new MouseEvent("click", { bubbles: true })));
    expect(pressed()).toBe("Shirt");
    expect(ring()).toEqual(before);
  });

  it("stands a dot of 0 on the chart's floor", () => {
    show(<Dots />);
    key("Home");

    const [x, y] = ring().map(Number);
    // The start of both axes, where the line of equal values begins.
    expect(page.querySelector(".dots-chart-equal")?.getAttribute("d")).toMatch(
      new RegExp(`^M${x} ${y}L`),
    );
  });
});

describe("the parts around a chart", () => {
  it("swaps the chart for its table", () => {
    const onAsTable = vi.fn<(asTable: boolean) => void>();
    const block = (asTable: boolean): ReactNode => (
      <ChartBlock
        heading="Laundry took a day"
        chart={<p>chart</p>}
        table={<p>table</p>}
        asTable={asTable}
        onAsTable={onAsTable}
      />
    );
    show(block(false));
    expect(page.textContent).toContain("chart");
    press("Show as a table");
    expect(onAsTable).toHaveBeenLastCalledWith(true);

    show(block(true));
    expect(page.querySelector("p")?.textContent).toBe("table");
    press("Show as a chart");
    expect(onAsTable).toHaveBeenLastCalledWith(false);
  });

  it("shows the loader until the figures are read, and a way to try again when they can't be", () => {
    show(<ChartRead failure={undefined} loader={<p>loading</p>} />);
    expect(page.textContent).toBe("loading");

    const onTryAgain = vi.fn<() => void>();
    show(
      <ChartRead
        failure={{ title: "Couldn't read it", words: "No answer.", trying: false, onTryAgain }}
        loader={<p>loading</p>}
      />,
    );
    expect(page.textContent).toContain("Couldn't read it");
    press("Try again");
    expect(onTryAgain).toHaveBeenCalledOnce();
  });

  it("picks a look by its total and lets it go again", () => {
    const onPick = vi.fn<(id: string | undefined) => void>();
    const items = [{ id: "wet", look: "solid", name: "Wet", figure: "1 h", aside: "20%" }] as const;
    show(<ChartKey label="Totals" items={items} picked={undefined} onPick={onPick} />);
    act(() => page.querySelector("button")!.click());
    expect(onPick).toHaveBeenLastCalledWith("wet");

    show(<ChartKey label="Totals" items={items} picked="wet" onPick={onPick} />);
    act(() => page.querySelector("button")!.click());
    expect(onPick).toHaveBeenLastCalledWith(undefined);
  });

  it("steps from the panel, and not past the ends", () => {
    const onPick = vi.fn<(index: number) => void>();
    show(
      <ChartPanel
        label="Picked"
        title="Wet"
        steps={{ index: 0, count: 2, earlierLabel: "Earlier", laterLabel: "Later", onPick }}
        facts={[{ name: "When", value: "09:00" }]}
        action={<Button>Open</Button>}
      />,
    );
    expect(page.textContent).toContain("1 of 2");
    expect(button("Earlier").disabled).toBe(true);
    press("Later");
    expect(onPick).toHaveBeenLastCalledWith(1);
  });
});
