import { describe, expect, it } from "vitest";
import { addressWithoutSignIn } from "./repository-address.js";

describe("a repository's address without a sign-in", () => {
  it.each([
    ["https://github.com/a/b.git", "https://github.com/a/b.git"],
    ["https://ann:hunter2@example.com/a/b.git", "https://example.com/a/b.git"],
    ["https://ghp_token@github.com/a/b", "https://github.com/a/b"],
    ["https://github.com/a/b?access_token=1#x", "https://github.com/a/b"],
    ["ssh://git:hunter2@example.com:2222/a/b.git", "ssh://git@example.com:2222/a/b.git"],
    ["git@github.com:a/b.git", "git@github.com:a/b.git"],
    ["ann:hunter2@example.com:a/b.git", "example.com:a/b.git"],
    ["https://ann:hunter2@", null],
  ])("makes %s %s", (address, shown) => {
    expect(addressWithoutSignIn(address)).toBe(shown);
  });
});
