import { describe, expect, it } from "vitest";
import { searchedQuery } from "./searched-query.js";

const ID = "5b0e8a52-6a51-4c1e-9d3f-0f4a4a7f2b11";

describe("searchedQuery", () => {
  it("reads a pasted Task link as its ID", () => {
    expect(searchedQuery(` /tasks/${ID} `)).toBe(ID);
  });

  it.each([`/servers/${ID}`, `/projects/shop/installed-apps/${ID}`])(
    "leaves %s as typed, since search finds neither Servers nor Installed apps",
    (link) => {
      expect(searchedQuery(link)).toBe(link);
    },
  );
});
