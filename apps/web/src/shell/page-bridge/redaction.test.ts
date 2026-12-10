// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readPage } from "./read-page.ts";
import { redactedRoute, redactedUrl, safeJson } from "./redaction.ts";

describe("redaction", () => {
  it("cuts a query string's values short and drops credentials and the fragment", () => {
    const url = redactedUrl(
      "https://user:secret@example.com/path?token=abcdefghijklmnopqrstuvwxyz&a=1#frag",
      "https://example.com/",
    );
    expect(url).toBe("https://example.com/path?token=abcdefghijk%E2%80%A6&a=1");
    expect(redactedRoute({ pathname: "/tasks", search: "?q=" + "z".repeat(40) })).toContain(
      "%E2%80%A6",
    );
  });

  it("leaves out the values of secret-looking keys in app state", () => {
    expect(safeJson({ user: "ann", password: "hunter2", nested: { apiKey: "k" } }, 500)).toBe(
      '{"user":"ann","password":"[redacted]","nested":{"apiKey":"[redacted]"}}',
    );
  });

  it("never outlines a password's value or anything under data-private", () => {
    document.body.innerHTML = `
      <main id="app"><label>Name <input id="name" value="Ann"></label>
      <input type="password" id="pw" value="hunter2" aria-label="Password">
      <section data-private><p>My secret notes</p></section>
      <p>Public words</p></main>`;
    const result = JSON.stringify(readPage({}, document, { pathname: "/", search: "" }));
    expect(result).not.toContain("hunter2");
    expect(result).not.toContain("My secret notes");
    expect(result).not.toContain("Ann");
    expect(result).toContain("Public words");
    expect(result).toContain("[private]");
    const inside = readPage({ selector: "[data-private] p" }, document, {
      pathname: "/",
      search: "",
    });
    expect(inside.outline).toBeNull();
  });
});
