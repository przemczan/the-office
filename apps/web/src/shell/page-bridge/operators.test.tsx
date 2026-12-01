import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { click } from "./click.ts";
import { goToRoute } from "./go-to-route.ts";
import { parseKeys } from "./press-keys.ts";
import { typeText } from "./type-text.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  document.body.innerHTML = "";
});

function Controlled(): React.JSX.Element {
  const [value, setValue] = useState("");
  return (
    <div>
      <input id="name" value={value} onChange={(event) => setValue(event.target.value)} />
      <output>{value}</output>
    </div>
  );
}

describe("type-text", () => {
  it("updates a React controlled input and never echoes the text", () => {
    const container = document.createElement("div");
    document.body.append(container);
    act(() => createRoot(container).render(<Controlled />));
    let result!: ReturnType<typeof typeText>;
    act(() => {
      result = typeText({ selector: "#name", text: "hunter-secret" });
    });
    expect(container.querySelector("output")?.textContent).toBe("hunter-secret");
    expect(result.characters).toBe(13);
    expect(JSON.stringify(result)).not.toContain("hunter-secret");
  });

  it("refuses a password and anything private, without echoing the text", () => {
    document.body.innerHTML = `<input id="p" type="password"><div data-private><input id="q"></div>`;
    for (const selector of ["#p", "#q"]) {
      expect(() => typeText({ selector, text: "topsecret" })).toThrow(/private/);
      expect(() => typeText({ selector, text: "topsecret" })).not.toThrow(/topsecret/);
    }
  });
});

describe("click", () => {
  it("refuses an ambiguous target and picks by text", () => {
    document.body.innerHTML = `<button>Save</button><button>Cancel</button>`;
    expect(() => click({ selector: "button" })).toThrow(/2 elements match/);
    const clicked = vi.fn<() => void>();
    document.querySelectorAll("button")[1]!.addEventListener("click", clicked);
    expect(click({ selector: "button", text: "cancel" }).matched).toBe(1);
    expect(clicked).toHaveBeenCalledOnce();
    expect(() => click({ selector: "a" })).toThrow(/0 matched/);
    expect(() => click({ selector: "(" })).toThrow(/valid/);
  });
});

describe("go-to-route", () => {
  it("refuses anything but a path of the app", async () => {
    const navigate = vi.fn<(path: string) => Promise<void>>(async () => {});
    for (const path of ["https://evil.test/x", "//evil.test", "/\\evil"])
      await expect(goToRoute({ path }, navigate)).rejects.toThrow(/Only paths of the app/);
    expect(navigate).not.toHaveBeenCalled();
    await expect(goToRoute({ path: "/work?x=1" }, navigate)).resolves.toHaveProperty("route");
    expect(navigate).toHaveBeenCalledWith("/work?x=1");
  });
});

describe("press-keys", () => {
  it("parses combinations", () => {
    expect(parseKeys("Control+k")).toMatchObject({ key: "k", code: "KeyK", ctrlKey: true });
    expect(parseKeys("Shift+Tab")).toMatchObject({ key: "Tab", code: "Tab", shiftKey: true });
  });
});
