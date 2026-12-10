// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { safeJson } from "./serialise.ts";

function named(): void {}

describe("safeJson for a script's value", () => {
  it("marks cycles instead of failing", () => {
    const loop: Record<string, unknown> = { name: "a" };
    loop["self"] = loop;
    expect(safeJson(loop, 1000)).toEqual({ value: '{"name":"a","self":"[Circular]"}', cut: false });
  });

  it("outlines DOM nodes and names functions", () => {
    document.body.innerHTML = `<button id="go" class="a b c d">${"x".repeat(80)}</button>`;
    const button = document.querySelector("button")!;
    const { value } = safeJson({ button, run: named, none: undefined, big: 5n }, 1000);
    expect(value).toContain(`<button#go.a.b.c> \\"${"x".repeat(60)}…\\"`.replace(/\\"/g, '\\"'));
    expect(value).toContain("[Function named]");
    expect(value).toContain('"big":"5"');
  });

  it("says undefined at the top level and serialises Map, Set and Error", () => {
    expect(safeJson(undefined, 100).value).toBe("undefined");
    expect(safeJson(new Map([["k", 1]]), 100).value).toBe('[["k",1]]');
    expect(safeJson(new Set([1, 2]), 100).value).toBe("[1,2]");
    expect(safeJson(new Error("boom"), 100).value).toBe('{"name":"Error","message":"boom"}');
  });

  it("cuts the text at the cap", () => {
    const result = safeJson("y".repeat(100), 20);
    expect(result.cut).toBe(true);
    expect(result.value).toHaveLength(20);
  });
});
