import { describe, expect, it } from "vitest";
import { secretMask } from "./secret-mask.js";

const VALUE = 'a+b/c "d"=é$&9';
const mask = secretMask([{ name: "Key", value: VALUE }]);

function escaped(text: string, characters: RegExp): string {
  return text.replaceAll(
    characters,
    (each) => `\\u${each.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
}

describe("the mask of a secret", () => {
  it.each([
    ["as it is", VALUE],
    ["in URL form", encodeURIComponent(VALUE)],
    ["as a form sends it", new URLSearchParams({ k: VALUE }).toString().slice(2)],
    ["in JSON", JSON.stringify(VALUE).slice(1, -1)],
    ["in JSON with / escaped too", JSON.stringify(VALUE).slice(1, -1).replaceAll("/", "\\/")],
    ["in JSON of ASCII alone", escaped(JSON.stringify(VALUE).slice(1, -1), /[é&]/g)],
    ["in Base64", Buffer.from(VALUE).toString("base64")],
    ["in Base64 for URLs", Buffer.from(VALUE).toString("base64url")],
    ["in lower case", VALUE.toLowerCase()],
  ])("hides it %s", (_form, repeated) => {
    expect(mask.text(`<${repeated}>`)).toMatch(/^<\[secret Key\]=*>$/);
    expect(Buffer.from(mask.bytes(Buffer.from(`<${repeated}>`))).toString()).toMatch(
      /^<\[secret Key\]=*>$/,
    );
  });

  it.each(["u:", "me:", "user:"])("hides it in Base64 after %s", (before) => {
    const masked = mask.text(Buffer.from(`${before}${VALUE}`).toString("base64"));
    expect(masked).toContain("[secret Key]");
    expect(masked.replace("[secret Key]", "").length).toBeLessThan(12);
  });

  it("hides it as the Latin-1 bytes its header was sent as", () => {
    const masked = mask.bytes(Buffer.from(`<${VALUE}>`, "latin1"));
    expect(Buffer.from(masked).toString()).toBe("<[secret Key]>");
    expect(mask.header(`<${VALUE}>`)).toBe("<[secret Key]>");
  });

  it("hides it in Base64 whose / JSON escapes", () => {
    const inBase64 = Buffer.from("key???").toString("base64").replaceAll("/", "\\/");
    expect(inBase64).toContain("\\/");
    expect(secretMask([{ name: "Key", value: "key???" }]).text(inBase64)).toBe("[secret Key]");
  });

  it("gives a header's value the bytes of the name", () => {
    const named = secretMask([{ name: "Hasło", value: "s3cret" }]);
    expect(Buffer.from(named.header("s3cret"), "latin1").toString()).toBe("[secret Hasło]");
  });

  it("hides one that holds another whole", () => {
    const both = secretMask([
      { name: "Short", value: "abc" },
      { name: "Long", value: "xabcx" },
    ]);
    expect(both.text("xabcx abc")).toBe("[secret Long] [secret Short]");
  });

  it("gives up at once on what only starts as one", () => {
    const longest = secretMask([{ name: "Key", value: "\\%/é".repeat(1000) }]);
    const start = "\\%/é".repeat(999);
    for (const text of [start, encodeURIComponent(start), JSON.stringify(start)]) {
      expect(longest.text(text)).toBe(text);
    }
  });

  it("leaves other bytes as they are", () => {
    const bytes = new Uint8Array([0, 255, 200, 13, 10]);
    expect(mask.bytes(bytes)).toBe(bytes);
  });
});
