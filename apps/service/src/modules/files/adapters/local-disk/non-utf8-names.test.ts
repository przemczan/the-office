import { describe, expect, it } from "vitest";
import { bytesFromName, nameFromBytes } from "./non-utf8-names.js";

describe("non-UTF-8 names", () => {
  it("reads valid UTF-8 as it is", () => {
    const bytes = Buffer.from("Zdjęcia 日本 🎉.txt");

    expect(nameFromBytes(bytes)).toEqual({ name: "Zdjęcia 日本 🎉.txt", notUtf8: false });
    expect(bytesFromName("Zdjęcia 日本 🎉.txt").equals(bytes)).toBe(true);
  });

  it("reads each byte that isn't UTF-8 as a private-use stand-in, and back", () => {
    const bytes = Buffer.concat([
      Buffer.from("caf"),
      Buffer.of(0xe9, 0x80, 0xff),
      Buffer.from("é"),
    ]);

    const read = nameFromBytes(bytes);

    expect(read).toEqual({ name: "caf\uf7e9\uf780\uf7ffé", notUtf8: true });
    expect(bytesFromName(read.name).equals(bytes)).toBe(true);
  });

  it.each([
    ["an overlong form", [0xc0, 0xaf]],
    ["a surrogate", [0xed, 0xa0, 0x80]],
    ["a sequence cut short", [0xe6, 0x97]],
    ["past U+10FFFF", [0xf4, 0x90, 0x80, 0x80]],
    ["a stray continuation byte", [0x80]],
  ])("reads %s byte by byte, and back", (_case, raw) => {
    const bytes = Buffer.of(0x61, ...raw, 0x62);

    const read = nameFromBytes(bytes);

    expect(read.notUtf8).toBe(true);
    expect([...read.name].length).toBe(raw.length + 2);
    expect(bytesFromName(read.name).equals(bytes)).toBe(true);
  });

  it("reads a stand-in held as valid UTF-8 byte by byte, so every name maps back to its bytes", () => {
    const bytes = Buffer.from("a\uf7e9b");

    const read = nameFromBytes(bytes);

    expect(read).toEqual({ name: "a\uf7ef\uf79f\uf7a9b", notUtf8: true });
    expect(bytesFromName(read.name).equals(bytes)).toBe(true);
  });
});
