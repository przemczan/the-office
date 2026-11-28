import { mkdir, mkdtemp, readdir, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { moveWhenFree, type RenamePath } from "./move-when-free.js";

let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "office-move-when-free-"));
});

afterEach(async () => {
  vi.useRealTimers();
  await rm(folder, { recursive: true, force: true });
});

function failure(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(code), { code });
}

/** The real rename, unless a test makes it fail first. */
function renameSpy() {
  return vi.fn<RenamePath>(rename);
}

describe("moveWhenFree", () => {
  it("tries again while the folder is busy, then renames it", async () => {
    await mkdir(join(folder, "from"));
    const renamePath = renameSpy()
      .mockRejectedValueOnce(failure("EPERM"))
      .mockRejectedValueOnce(failure("EBUSY"));

    await moveWhenFree(join(folder, "from"), join(folder, "to"), renamePath);

    expect(await readdir(folder)).toEqual(["to"]);
  });

  it("gives up on a folder still busy after its last try", async () => {
    vi.useFakeTimers();
    const renamePath = renameSpy().mockRejectedValue(failure("EACCES"));

    const moved = moveWhenFree(join(folder, "from"), join(folder, "to"), renamePath);
    const refusal = moved.catch((error: unknown) => error);
    await vi.runAllTimersAsync();

    expect(await refusal).toMatchObject({ code: "EACCES" });
    expect(renamePath).toHaveBeenCalledTimes(5);
  });

  it("fails at once for anything but a busy folder", async () => {
    await expect(moveWhenFree(join(folder, "missing"), join(folder, "to"))).rejects.toThrow(
      "ENOENT",
    );
  });
});
