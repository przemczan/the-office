import { describe, expect, it } from "vitest";
import { isInFlow, lineHighlight } from "./flow-line-highlight.ts";

const line = (fromKey: string, to: string | null, routeIndex = 0) => ({ fromKey, to, routeIndex });

describe("lineHighlight", () => {
  it("shows nothing when nothing is hovered", () => {
    expect(lineHighlight(line("a", "b"), undefined)).toBeUndefined();
  });

  it("shows a Stage's routes in red, its routes out blue, the rest dimmed", () => {
    const target = { kind: "stage", key: "b" } as const;
    expect(lineHighlight(line("a", "b"), target)).toBe("into");
    expect(lineHighlight(line("b", "c"), target)).toBe("out");
    expect(lineHighlight(line("b", null), target)).toBe("out");
    expect(lineHighlight(line("a", "c"), target)).toBe("dimmed");
  });

  it("counts a route to its own Stage as out", () => {
    expect(lineHighlight(line("b", "b"), { kind: "stage", key: "b" })).toBe("out");
  });

  it("shows the routes into End in red, the rest dimmed", () => {
    expect(lineHighlight(line("a", null), { kind: "end" })).toBe("into");
    expect(lineHighlight(line("a", "b"), { kind: "end" })).toBe("dimmed");
  });

  it("shows one route alone", () => {
    const target = { kind: "route", key: "a", routeIndex: 1 } as const;
    expect(lineHighlight(line("a", "b", 1), target)).toBe("out");
    expect(lineHighlight(line("a", "b", 0), target)).toBe("dimmed");
    expect(lineHighlight(line("c", "b", 1), target)).toBe("dimmed");
  });
});

describe("isInFlow", () => {
  const stages = [{ key: "a", routes: [{ to: "b", condition: null }] }, { key: "b" }];

  it("keeps End and the Stages and routes the flow has", () => {
    expect(isInFlow({ kind: "end" }, stages)).toBe(true);
    expect(isInFlow({ kind: "stage", key: "b" }, stages)).toBe(true);
    expect(isInFlow({ kind: "route", key: "a", routeIndex: 0 }, stages)).toBe(true);
  });

  it("drops a Stage or a route removed under the pointer or the focus", () => {
    expect(isInFlow({ kind: "stage", key: "c" }, stages)).toBe(false);
    expect(isInFlow({ kind: "route", key: "a", routeIndex: 1 }, stages)).toBe(false);
    expect(isInFlow({ kind: "route", key: "b", routeIndex: 0 }, stages)).toBe(false);
  });
});
